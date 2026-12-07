const FORMATS = ['ns-onnx-web/2', 'ns-onnx-web/3'];
const CACHE = 'nslm-web-v1';
const N_CTX = 4096;
const CPU_KV_STEP = 1024;
const CPU_SCORE_CELLS = 1 << 21;
const SNAP_EVERY = 32;
const SNAP_MAX = 48;
const SNAP_TAIL = 1;
const STEP = 0;
const ERRLEN = 3;
const STEP_DONE = 2;
const STEP_FAILED = 3;
const VENDORS = { nvidia: 'NVIDIA', amd: 'AMD', intel: 'Intel', apple: 'Apple', qualcomm: 'Qualcomm', arm: 'Arm' };
const GPU_RUN_MAX_TOKENS = { qualcomm: 31 };

class GpuRunFailed extends Error {}

let ort = null;
let model = null;
let engine = null;
let link = null;
let queue = Promise.resolve();

const post = (msg) => self.postMessage(msg);
const now = () => performance.now();
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const keyOf = (base, name, sha) => `${base}${name}?sha256=${sha}`;

function serial(task) {
  const run = queue.then(task);
  queue = run.catch(() => {});
  return run;
}

async function sha256(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function openCache() {
  return caches.open(CACHE).catch(() => null);
}

async function store(key, bytes) {
  const cache = await openCache();
  if (!cache) return;
  const path = key.split('?')[0];
  for (const req of await cache.keys()) if (req.url.split('?')[0] === path && req.url !== key) await cache.delete(req);
  await cache.put(key, new Response(bytes)).catch(() => {});
}

async function readCached(key) {
  const cache = await openCache();
  const hit = cache && await cache.match(key);
  return hit ? new Uint8Array(await hit.arrayBuffer()) : null;
}

async function download(url, onProgress) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`下載失敗（HTTP ${res.status}）：${url}`);
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress(loaded);
  }
  const bytes = new Uint8Array(loaded);
  let at = 0;
  for (const c of chunks) { bytes.set(c, at); at += c.length; }
  return bytes;
}

async function readMeta(base) {
  const key = `${base}ns_web.json`;
  const cache = await openCache();
  let meta = null;
  try {
    const res = await fetch(key, { cache: 'no-cache' });
    if (res.ok) {
      meta = await res.clone().json();
      await cache?.put(key, res);
    }
  } catch {
    meta = null;
  }
  if (!meta) {
    const hit = cache && await cache.match(key);
    if (!hit) throw new Error('讀不到模型說明檔（ns_web.json）：確認網路連線');
    meta = await hit.json();
  }
  if (!FORMATS.includes(meta.format)) throw new Error(`模型格式不對：${meta.format}`);
  return meta;
}

const graphOf = (meta, backend) => meta.graphs?.[backend]
  || { prefill: meta.prefill, decode: meta.decode, states: meta.states, bytes: meta.bytes };
const pickBackend = (device, gpu) => (device !== 'cpu' && gpu.ok ? 'webgpu' : 'wasm');

async function gpuInfo(meta) {
  const adapter = await navigator.gpu?.requestAdapter?.().catch(() => null);
  if (!adapter) return { ok: false, reason: '這個瀏覽器沒有 WebGPU' };
  if (meta.precision !== 'fp32' && !adapter.features.has('shader-f16')) return { ok: false, reason: '顯示卡不支援 WebGPU 的 fp16' };
  const info = adapter.info || {};
  const vendor = VENDORS[info.vendor] || capitalize(info.vendor || '');
  const name = info.description || [vendor, capitalize(info.architecture || '')].filter(Boolean).join(' ') || 'WebGPU';
  return { ok: true, name, integrated: /intel|integrated|apple|adreno|mali/i.test(`${info.vendor} ${info.description}`),
    maxRunTokens: GPU_RUN_MAX_TOKENS[info.vendor] || 0 };
}

async function probe({ base, device }) {
  const meta = await readMeta(base);
  const gpu = await gpuInfo(meta);
  const graph = graphOf(meta, pickBackend(device, gpu));
  const cache = await openCache();
  let cached = !!cache;
  for (const name of [meta.data, graph.prefill, graph.decode]) {
    if (!cached) break;
    cached = !!(await cache.match(keyOf(base, name, meta.files[name].sha256)));
  }
  return { meta, gpu, cached, bytes: graph.bytes, loaded: !!engine, backend: engine?.backend || null };
}

async function fetchFiles(base, meta, graph) {
  const names = [meta.data, graph.prefill, graph.decode];
  const done = new Map();
  const files = {};
  const total = names.reduce((a, n) => a + meta.files[n].bytes, 0);
  const report = (stage, file) => post({ type: 'progress', stage, file,
    done_bytes: [...done.values()].reduce((a, b) => a + b, 0), all_bytes: total });
  let fresh = false;
  for (const name of names) {
    const info = meta.files[name];
    const key = keyOf(base, name, info.sha256);
    let bytes = await readCached(key);
    if (!bytes) {
      bytes = await download(`${base}${name}`, (loaded) => { done.set(name, loaded); report('download', name); });
      report('verify', name);
      if (await sha256(bytes) !== info.sha256) throw new Error(`下載的 ${name} 損毀（SHA-256 不符），請重新整理再試一次`);
      await store(key, bytes);
      fresh = true;
    }
    done.set(name, info.bytes);
    report('load', name);
    files[name] = bytes;
  }
  return { files, fresh };
}

function emptyStates(states, nCtx) {
  const kv = {};
  for (const s of states) {
    const dims = s.shape.map((d) => (d < 0 ? nCtx : d));
    const size = dims.reduce((a, b) => a * b, 1);
    kv[s.name] = s.dtype === 'float16'
      ? new ort.Tensor('float16', new Uint16Array(size), dims)
      : new ort.Tensor('float32', new Float32Array(size), dims);
  }
  return kv;
}

function growStates(kv, states, len) {
  const next = {};
  for (const s of states) {
    const t = kv[s.name];
    const axis = s.shape.findIndex((d) => d < 0);
    if (axis < 0) { next[s.name] = t; continue; }
    const dims = t.dims.slice(), old = dims[axis];
    const inner = dims.slice(axis + 1).reduce((a, b) => a * b, 1);
    const outer = dims.slice(0, axis).reduce((a, b) => a * b, 1);
    dims[axis] = len;
    const data = new t.data.constructor(outer * len * inner);
    for (let o = 0; o < outer; o++) data.set(t.data.subarray(o * old * inner, (o + 1) * old * inner), o * len * inner);
    next[s.name] = new ort.Tensor(t.type, data, dims);
  }
  return next;
}

const startLen = (backend, nCtx) => (backend === 'wasm' ? Math.min(CPU_KV_STEP, nCtx) : nCtx);

const gpuBuffers = (kv) => new Set(Object.values(kv).map((t) => t.location === 'gpu-buffer' && t.gpuBuffer).filter(Boolean));

function release(old, keep) {
  const live = gpuBuffers(keep);
  for (const t of Object.values(old)) if (t.location === 'gpu-buffer' && !live.has(t.gpuBuffer) && !engine?.held.has(t.gpuBuffer)) t.dispose();
}

function keepSnaps(wanted) {
  const live = gpuBuffers(engine.kv);
  const kept = [];
  for (const snap of engine.snaps) {
    if (wanted(snap)) { kept.push(snap); continue; }
    for (const t of Object.values(snap.kv)) {
      if (t.location !== 'gpu-buffer') continue;
      engine.held.delete(t.gpuBuffer);
      if (!live.has(t.gpuBuffer)) t.dispose();
    }
  }
  engine.snaps = kept;
}

function snapshot() {
  const kv = {};
  for (const s of engine.states) {
    if (!s.window) continue;
    kv[s.name] = engine.kv[s.name];
    if (kv[s.name].location === 'gpu-buffer') engine.held.add(kv[s.name].gpuBuffer);
  }
  engine.snaps.push({ pos: engine.pos, kv });
  if (engine.snaps.length > SNAP_MAX) keepSnaps((snap) => snap !== engine.snaps[0]);
}

function resetStates(nCtx) {
  if (!engine) return;
  if (nCtx) engine.nCtx = Math.min(nCtx, engine.meta.max_len);
  keepSnaps(() => false);
  release(engine.kv, {});
  engine.kvLen = startLen(engine.backend, engine.nCtx);
  engine.kv = emptyStates(engine.states, engine.kvLen);
  engine.pos = 0;
  engine.fed = [];
  engine.pending = [];
}

function truncate(target) {
  const fed = engine.fed.concat(engine.pending);
  if (target > fed.length) throw new Error(`截斷位置 ${target} 超過目前的 ${fed.length}`);
  if (target === fed.length) return;
  if (!engine.windowed) {
    engine.pos = target;
    engine.fed = fed.slice(0, target);
    engine.pending = [];
    return;
  }
  const snap = engine.snaps.findLast((s) => s.pos <= target);
  if (!snap) {
    resetStates();
    engine.pending = fed.slice(0, target);
    return;
  }
  keepSnaps((s) => s.pos <= snap.pos);
  const old = engine.kv;
  engine.kv = { ...old, ...snap.kv };
  release(old, engine.kv);
  engine.pos = snap.pos;
  engine.fed = fed.slice(0, snap.pos);
  engine.pending = fed.slice(snap.pos, target);
}

async function unload() {
  if (!engine) return;
  keepSnaps(() => false);
  release(engine.kv, {});
  await engine.prefill.release().catch(() => {});
  await engine.decode.release().catch(() => {});
  engine = null;
}

async function ensureOrt(vendor) {
  if (ort) return;
  ort = await import(`${vendor}onnxruntime-web/ort.webgpu.min.mjs`);
  ort.env.wasm.wasmPaths = `${vendor}onnxruntime-web/`;
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = 'error';
}

async function load({ base, vendor, device }) {
  const t0 = now();
  const meta = await readMeta(base);
  const gpu = await gpuInfo(meta);
  const backend = pickBackend(device, gpu);
  const graph = graphOf(meta, backend);
  await ensureOrt(vendor);
  if (engine && engine.base === base && engine.backend === backend) return { ...summary(t0, false), reused: true };
  await unload();
  const { files, fresh } = await fetchFiles(base, meta, graph);
  post({ type: 'progress', stage: 'compile', backend });
  const options = { executionProviders: [backend], graphOptimizationLevel: 'all', logSeverityLevel: 3, externalData: [{ path: meta.data, data: files[meta.data] }] };
  if (backend === 'webgpu') options.preferredOutputLocation = Object.fromEntries(graph.states.map((s) => [`out.${s.name}`, 'gpu-buffer']));
  const prefill = await ort.InferenceSession.create(files[graph.prefill], options);
  const decode = await ort.InferenceSession.create(files[graph.decode], options);
  const nCtx = Math.min(N_CTX, meta.max_len), kvLen = startLen(backend, nCtx);
  engine = { base, vendor, meta, bytes: graph.bytes, states: graph.states, windowed: graph.states.some((s) => s.window), prefill, decode, nCtx, backend, gpu,
    kvLen, kv: emptyStates(graph.states, kvLen), pos: 0, fed: [], pending: [], snaps: [], held: new Set() };
  return summary(t0, fresh);
}

function summary(t0, fresh) {
  return { backend: engine.backend, gpu: engine.gpu, nCtx: engine.nCtx, vocab: engine.meta.vocab_size,
    precision: engine.meta.precision, bytes: engine.bytes, fresh, loadMs: Math.round(now() - t0) };
}

async function step(ids, pos) {
  if (!engine) throw new Error('模型還沒載入');
  const at = engine.pos + engine.pending.length;
  if (pos === 0 && at !== 0) resetStates();
  else if (pos !== at) throw new Error(`推理狀態不同步：核心在 ${pos}，模型在 ${at}`);
  if (pos + ids.length > engine.nCtx) throw new Error(`上下文已滿：${pos} + ${ids.length} > ${engine.nCtx}`);
  const feed = engine.pending.concat(ids);
  engine.pending = [];
  const from = engine.pos;
  if (engine.backend === 'wasm' && from + feed.length > engine.kvLen) {
    engine.kvLen = Math.min(engine.nCtx, Math.ceil((from + feed.length) / CPU_KV_STEP) * CPU_KV_STEP);
    engine.kv = growStates(engine.kv, engine.states, engine.kvLen);
  }
  let logits, done = 0;
  for (const end of runEnds(feed.length)) {
    logits = await run(feed.slice(done, end), from + done);
    done = end;
    if (engine.windowed && (feed.length > 1 || engine.pos % SNAP_EVERY === 0)) snapshot();
  }
  return logits;
}

function runEnds(n) {
  const chunk = engine.backend === 'wasm' ? Math.max(1, Math.floor(CPU_SCORE_CELLS / engine.kvLen)) : engine.gpu.maxRunTokens || n;
  const ends = new Set([n]);
  for (let at = chunk; at < n; at += chunk) ends.add(at);
  if (n > 2 * SNAP_TAIL) ends.add(n - SNAP_TAIL);
  return [...ends].sort((a, b) => a - b);
}

async function run(ids, pos) {
  const { states } = engine;
  const session = ids.length === 1 ? engine.decode : engine.prefill;
  const feeds = {
    input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    total_len: new ort.Tensor('int64', BigInt64Array.of(BigInt(pos + ids.length)), [1]),
  };
  for (const s of states) feeds[`in.${s.name}`] = engine.kv[s.name];
  const out = await session.run(feeds).catch((err) => {
    throw engine.backend === 'webgpu' ? new GpuRunFailed(String(err?.message || err)) : err;
  });
  const old = engine.kv;
  engine.kv = {};
  for (const s of states) engine.kv[s.name] = out[`out.${s.name}`];
  release(old, engine.kv);
  engine.pos = pos + ids.length;
  for (const id of ids) engine.fed.push(id);
  return out.logits.data;
}

async function moveToCpu(reason) {
  const { base, vendor, nCtx } = engine;
  const info = await load({ base, vendor, device: 'cpu' });
  if (engine.nCtx !== nCtx) resetStates(nCtx);
  post({ type: 'fallback', reason, info });
}

async function stepOrMoveToCpu(ids, pos) {
  const fed = engine?.fed || [], kept = fed.length, pending = engine?.pending || [];
  try {
    return await step(ids, pos);
  } catch (err) {
    if (!(err instanceof GpuRunFailed)) throw err;
    await moveToCpu(err.message);
    if (pos > 0) engine.pending = fed.slice(0, kept).concat(pending);
    return step(ids, pos);
  }
}

function answer(ok, error) {
  const { ctrl, errbuf } = link;
  if (!ok) {
    const bytes = new TextEncoder().encode(String(error?.message || error)).slice(0, errbuf.length);
    errbuf.set(bytes);
    Atomics.store(ctrl, ERRLEN, bytes.length);
  }
  Atomics.store(ctrl, STEP, ok ? STEP_DONE : STEP_FAILED);
  Atomics.notify(ctrl, STEP);
}

function onCore(e) {
  const msg = e.data;
  serial(async () => {
    try {
      if (msg.type === 'step') {
        const logits = await stepOrMoveToCpu(msg.ids, msg.pos);
        link.logits.set(logits.subarray(0, link.logits.length));
      } else if (msg.type === 'reset') {
        resetStates(msg.nCtx);
      } else if (msg.type === 'truncate') {
        truncate(msg.pos);
      }
      answer(true);
    } catch (err) {
      answer(false, err);
    }
  });
}

async function selftest({ url }) {
  const ref = await (await fetch(url, { cache: 'no-cache' })).json();
  const argmax = (a) => { let best = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[best]) best = i; return best; };
  const chats = [];
  for (const c of ref.chats) {
    resetStates();
    const t0 = now();
    let logits = await step(c.ids, 0);
    const t1 = now();
    const got = [argmax(logits)];
    for (let i = 0; i + 1 < c.ref_top1.length; i++) {
      logits = await step([c.continuation[i]], engine.pos);
      got.push(argmax(logits));
    }
    const t2 = now();
    chats.push({ positions: got.length, agree: got.filter((v, i) => v === c.ref_top1[i]).length,
      prefillTokens: c.ids.length, prefillMs: t1 - t0, decodeSteps: got.length - 1, decodeMs: t2 - t1 });
  }
  resetStates();
  const sum = (k) => chats.reduce((a, c) => a + c[k], 0);
  return { backend: engine.backend, positions: sum('positions'), top1Agree: sum('agree') / sum('positions'),
    decodeTokPerSec: sum('decodeSteps') / (sum('decodeMs') / 1000), prefillTokPerSec: sum('prefillTokens') / (sum('prefillMs') / 1000) };
}

async function forget({ base }) {
  await unload();
  const cache = await openCache();
  if (!cache) return false;
  let removed = false;
  for (const req of await cache.keys()) {
    if (req.url.startsWith(base)) removed = (await cache.delete(req)) || removed;
  }
  return removed;
}

const handlers = {
  link: async (msg) => {
    link = { ctrl: new Int32Array(msg.ctrl), logits: new Float32Array(msg.logits), errbuf: new Uint8Array(msg.errbuf) };
    msg.port.onmessage = onCore;
    return true;
  },
  probe,
  load,
  selftest,
  forget,
};

self.onmessage = (e) => {
  const msg = e.data;
  const run = handlers[msg.type];
  if (!run) return;
  serial(async () => {
    try {
      post({ type: 'result', id: msg.id, value: await run(msg) });
    } catch (err) {
      post({ type: 'result', id: msg.id, error: String(err?.message || err) });
    }
  });
};
