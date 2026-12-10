const STEP = 0;
const CANCEL = 1;
const DECIDE = 2;
const ERRLEN = 3;
const STEP_PENDING = 1;
const STEP_DONE = 2;
const DENY = 1;
const STEP_TIMEOUT_MS = 180000;
const CONFIRM_TIMEOUT_MS = 120000;
const FETCH_TIMEOUT_MS = 8000;
const DB = 'nslm-web';
const STORE = 'fs';
const SESSIONS = 'sessions';
const ENV = ['NSLM_WEB_KEYLESS=0', 'NSLM_WEB_BROWSER=0', 'TOKENIZERS_PARALLELISM=false', 'RAYON_NUM_THREADS=1'];
const MUTATING = new Set(['chat', 'session_op', 'session_delete']);

const enc = new TextEncoder();
const dec = new TextDecoder();

let shim = null;
let boot = null;
let link = null;
let ex = null;
let sessionsDir = null;
let current = null;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function dbGet(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).finally(() => db.close());
}

async function dbPut(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  }).finally(() => db.close());
}

function memory() {
  return ex.memory.buffer;
}

function readText(ptr, len) {
  return dec.decode(new Uint8Array(memory(), ptr, len).slice());
}

function put(bytes) {
  const ptr = ex.nslm_alloc(bytes.length);
  new Uint8Array(memory(), ptr, bytes.length).set(bytes);
  return ptr;
}

function writeOut(outPtr, bytes) {
  const ptr = bytes.length ? put(bytes) : 0;
  new Uint32Array(memory(), outPtr, 2).set([ptr, bytes.length]);
}

function takeReply(packed) {
  const ptr = Number(packed >> 32n);
  const len = Number(packed & 0xffffffffn);
  const text = readText(ptr, len);
  ex.nslm_free(ptr, len);
  return JSON.parse(text);
}

function callWith(fn, ...buffers) {
  const ptrs = buffers.map((b) => [b.length ? put(b) : 0, b.length]);
  try {
    return takeReply(fn(...ptrs.flat()));
  } finally {
    for (const [ptr, len] of ptrs) if (len) ex.nslm_free(ptr, len);
  }
}

function waitStep(message) {
  const { ctrl } = link;
  Atomics.store(ctrl, STEP, STEP_PENDING);
  link.port.postMessage(message);
  const deadline = performance.now() + STEP_TIMEOUT_MS;
  while (Atomics.load(ctrl, STEP) === STEP_PENDING) {
    if (performance.now() > deadline) {
      Atomics.store(ctrl, STEP, 0);
      return '推理逾時：瀏覽器的推理端沒有回應';
    }
    Atomics.wait(ctrl, STEP, STEP_PENDING, 1000);
  }
  const state = Atomics.exchange(ctrl, STEP, 0);
  if (state === STEP_DONE) return null;
  return dec.decode(link.errbuf.slice(0, Atomics.load(ctrl, ERRLEN))) || '推理失敗';
}

function httpGet(raw) {
  const url = new URL(raw);
  if (url.protocol !== 'https:') throw new Error('只連 HTTPS');
  if (url.hostname.endsWith('.wikipedia.org') && url.pathname.endsWith('/api.php') && !url.searchParams.has('origin')) {
    url.searchParams.set('origin', '*');
  }
  const xhr = new XMLHttpRequest();
  xhr.open('GET', url.href, false);
  xhr.responseType = 'arraybuffer';
  xhr.timeout = FETCH_TIMEOUT_MS;
  xhr.send();
  if (xhr.status < 200 || xhr.status >= 300) throw new Error(`HTTP ${xhr.status}`);
  return new Uint8Array(xhr.response);
}

const imports = {
  engine_step(pos, idsPtr, n, logitsPtr, vocab, errPtr) {
    const ids = Array.from(new Uint32Array(memory(), idsPtr, n));
    const error = waitStep({ type: 'step', pos, ids });
    if (error) {
      writeOut(errPtr, enc.encode(error));
      return 1;
    }
    new Float32Array(memory(), logitsPtr, vocab).set(link.logits.subarray(0, vocab));
    return 0;
  },
  engine_reset(nCtx) {
    waitStep({ type: 'reset', nCtx });
  },
  engine_truncate(pos, errPtr) {
    const error = waitStep({ type: 'truncate', pos });
    if (!error) return 0;
    writeOut(errPtr, enc.encode(error));
    return 1;
  },
  emit(ptr, len) {
    self.postMessage({ type: 'event', call: current, text: readText(ptr, len) });
  },
  cancelled() {
    return Atomics.load(link.ctrl, CANCEL);
  },
  confirm(ptr, len) {
    const { ctrl } = link;
    const id = readText(ptr, len);
    Atomics.store(ctrl, DECIDE, 0);
    self.postMessage({ type: 'confirm', call: current, id });
    const deadline = performance.now() + CONFIRM_TIMEOUT_MS;
    while (performance.now() < deadline) {
      const decision = Atomics.exchange(ctrl, DECIDE, 0);
      if (decision) return decision;
      if (Atomics.load(ctrl, CANCEL)) return DENY;
      Atomics.wait(ctrl, DECIDE, 0, 200);
    }
    return DENY;
  },
  fetch(urlPtr, len, outPtr) {
    try {
      writeOut(outPtr, httpGet(readText(urlPtr, len)));
      return 0;
    } catch (err) {
      writeOut(outPtr, enc.encode(String(err?.message || err) || '連不上'));
      return 1;
    }
  },
  fail(ptr, len) {
    self.postMessage({ type: 'panic', message: readText(ptr, len) });
  },
};

function snapshot(dir = sessionsDir, prefix = '', files = {}) {
  for (const [name, entry] of dir.contents) {
    if (entry instanceof shim.File) files[prefix + name] = entry.data.slice();
    else if (entry instanceof shim.Directory) snapshot(entry, `${prefix}${name}/`, files);
  }
  return files;
}

function subdir(dir, name) {
  let next = dir.contents.get(name);
  if (!(next instanceof shim.Directory)) {
    next = new shim.Directory(new Map());
    next.parent = dir;
    dir.contents.set(name, next);
  }
  return next;
}

async function restore() {
  const saved = await dbGet(SESSIONS).catch(() => null);
  sessionsDir = new shim.Directory(new Map());
  for (const [path, data] of Object.entries(saved || {})) {
    const parts = path.split('/');
    const dir = parts.slice(0, -1).reduce(subdir, sessionsDir);
    dir.contents.set(parts.at(-1), new shim.File(data));
  }
  return new shim.PreopenDirectory('/data', new Map([[SESSIONS, sessionsDir]]));
}

async function instantiate() {
  const { wasm, config, tokenizer } = boot;
  const fds = [
    new shim.OpenFile(new shim.File([])),
    shim.ConsoleStdout.lineBuffered((line) => console.log('[nslm]', line)),
    shim.ConsoleStdout.lineBuffered((line) => console.warn('[nslm]', line)),
    await restore(),
  ];
  const wasi = new shim.WASI([], ENV, fds);
  const instance = await WebAssembly.instantiate(wasm, { wasi_snapshot_preview1: wasi.wasiImport, nslm: imports });
  ex = instance.exports;
  wasi.initialize(instance);
  const reply = callWith(ex.nslm_init, enc.encode(JSON.stringify({ ...config, sessions: `/data/${SESSIONS}` })), new Uint8Array(tokenizer));
  if (!reply.ok) throw new Error(reply.error);
}

async function call(req) {
  if (!ex) await instantiate();
  try {
    return callWith(ex.nslm_call, enc.encode(JSON.stringify(req)));
  } catch (err) {
    ex = null;
    return { ok: false, error: `核心當掉了，已重新啟動：${err?.message || err}` };
  } finally {
    if (MUTATING.has(req.op) && sessionsDir) await dbPut(SESSIONS, snapshot()).catch(() => {});
  }
}

const handlers = {
  async init(msg) {
    shim = await import(msg.shim);
    link = { port: msg.port, ctrl: new Int32Array(msg.ctrl), logits: new Float32Array(msg.logits), errbuf: new Uint8Array(msg.errbuf) };
    boot = { wasm: await WebAssembly.compile(msg.wasm), config: msg.config, tokenizer: msg.tokenizer };
    await instantiate();
    return { ok: true };
  },
  call: (msg) => call(msg.req),
};

let queue = Promise.resolve();
self.onmessage = (e) => {
  const msg = e.data;
  const run = handlers[msg.type];
  if (!run) return;
  queue = queue.then(async () => {
    current = msg.id;
    try {
      self.postMessage({ type: 'result', id: msg.id, value: await run(msg) });
    } catch (err) {
      self.postMessage({ type: 'result', id: msg.id, value: { ok: false, error: String(err?.message || err) } });
    } finally {
      current = null;
    }
  });
};
