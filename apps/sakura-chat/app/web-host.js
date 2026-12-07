(() => {
  "use strict";
  const script = document.currentScript;
  const here = new URL(".", script.src).href;
  const params = new URLSearchParams(location.search);
  const onLocalhost = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const option = (name, fallback) => (onLocalhost && params.get(name)) || fallback;
  const MODEL = new URL(option("model", script.dataset.model), location.href).href;
  const CAPS = new URL(option("caps", script.dataset.caps || "../capabilities.json"), MODEL).href;
  const VENDOR = new URL(script.dataset.vendor || "/assets/vendor/", location.href).href;
  const MODEL_NAME = script.dataset.name || "NSLM-2-90M-1206";
  const VERSION = script.dataset.version || "2.0";
  const HOME = script.dataset.home || "/";
  const embedder = (() => { try { return window.parent !== window ? window.parent.document.documentElement : null; } catch { return null; } })();
  const SELFTEST = onLocalhost ? params.get("selftest") : null;
  const CACHE = "nslm-web-v1";
  const CONSENT_KEY = "nslmweb.consent.v1";
  const DEVICE_KEY = "nslmweb.device.v1";
  const GPU_FAILED_KEY = "nslmweb.gpufailed.v1";
  const COI_KEY = "nslmweb.coi";
  const ABORTED = "__aborted__";
  const STEP = 0, CANCEL = 1, DECIDE = 2;
  const ERRBUF_BYTES = 4096;
  const DEFAULT_CTX = 4096;
  const TITLE_FLASH_MS = 1200;

  const abortError = () => new DOMException("已停止", "AbortError");
  const message = (err) => String(err?.message || err);
  const pad = (n) => String(n).padStart(2, "0");
  const localNow = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const fmtSize = (n) => (n >= 1e9 ? (n / 1e9).toFixed(2) + " GB" : Math.max(1, Math.round(n / 1e6)) + " MB");

  function rpc(worker, onOther) {
    let seq = 0;
    const waiting = new Map();
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.type !== "result") { onOther(m); return; }
      const w = waiting.get(m.id);
      if (!w) return;
      waiting.delete(m.id);
      if (m.error !== undefined) w.reject(new Error(m.error)); else w.resolve(m.value);
    };
    worker.onerror = (e) => {
      for (const w of waiting.values()) w.reject(new Error(e.message || "背景執行緒失敗"));
      waiting.clear();
    };
    return (type, payload = {}, transfer = []) => {
      const id = ++seq;
      const promise = new Promise((resolve, reject) => waiting.set(id, { resolve, reject }));
      worker.postMessage({ type, id, ...payload }, transfer);
      return { id, promise };
    };
  }

  async function cachedBytes(url, key) {
    const cache = await caches.open(CACHE).catch(() => null);
    const hit = cache && await cache.match(key);
    if (hit) return hit.arrayBuffer();
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`下載失敗（HTTP ${res.status}）：${url}`);
    const bytes = await res.arrayBuffer();
    if (cache) {
      const path = key.split("?")[0];
      for (const req of await cache.keys()) if (req.url.split("?")[0] === path && req.url !== key) await cache.delete(req);
      await cache.put(key, new Response(bytes.slice(0))).catch(() => {});
    }
    return bytes;
  }

  async function isolate() {
    if (self.crossOriginIsolated) { sessionStorage.removeItem(COI_KEY); return true; }
    if (!("serviceWorker" in navigator) || sessionStorage.getItem(COI_KEY)) return false;
    await navigator.serviceWorker.register(new URL("coi-sw.js", here), { scope: here });
    await navigator.serviceWorker.ready;
    sessionStorage.setItem(COI_KEY, "1");
    location.reload();
    return new Promise(() => {});
  }

  const gate = (() => {
    const el = document.createElement("div");
    el.className = "nslm-gate";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-labelledby", "nslmGateTitle");
    el.innerHTML = `<div class="nslm-gate-card">
        <img class="nslm-gate-logo" src="${here}static/logo-256.png" alt="" width="72" height="72">
        <h1 id="nslmGateTitle">和長門櫻聊天</h1>
        <p class="nslm-gate-lede">${MODEL_NAME} 直接在你的瀏覽器裡執行。對話、記憶與提醒只存在這個瀏覽器，不會送到任何伺服器；用到網路搜尋時才會連維基百科。</p>
        <p class="nslm-gate-support" data-gate="support">檢查這個瀏覽器…</p>
        <div class="nslm-gate-actions"><button class="nslm-gate-load" data-gate="load" disabled>載入模型</button>${embedder ? "" : `<a class="nslm-gate-home" href="${HOME}">回網站</a>`}</div>
        <div class="nslm-gate-progress" data-gate="progress" hidden><i></i><span></span></div>
        <p class="nslm-gate-err" data-gate="err" role="alert" hidden></p>
      </div>`;
    document.body.appendChild(el);
    const part = (k) => el.querySelector(`[data-gate="${k}"]`);
    const bar = part("progress");
    return {
      support(text) { part("support").textContent = text; },
      offer(label, onClick) {
        const b = part("load");
        b.textContent = label;
        b.disabled = false;
        b.onclick = onClick;
      },
      busy() { part("load").disabled = true; part("err").hidden = true; bar.hidden = false; },
      progress(ratio, text) {
        bar.hidden = false;
        bar.querySelector("i").style.transform = `scaleX(${Math.max(0, Math.min(1, ratio))})`;
        bar.querySelector("span").textContent = text;
      },
      error(text) { const e = part("err"); e.textContent = text; e.hidden = false; part("load").disabled = false; },
      fatal(text) { const e = part("err"); e.textContent = text; e.hidden = false; part("load").hidden = true; bar.hidden = true; },
      hide() { el.classList.add("done"); setTimeout(() => el.remove(), 400); },
    };
  })();

  const listeners = new Map();
  const decisions = new Map();
  let waitingConfirm = null;
  let ctrl = null;
  let core = null;
  let infer = null;
  let probe = null;
  let device = localStorage.getItem(DEVICE_KEY) || "auto";
  let model = { info: null, loading: null };
  let busy = 0;
  let storeError = "";
  const lastGet = new Map();

  function decide(code) {
    Atomics.store(ctrl, DECIDE, code);
    Atomics.notify(ctrl, DECIDE);
  }

  function onCore(m) {
    if (m.type === "confirm") {
      if (decisions.has(m.id)) { decide(decisions.get(m.id)); decisions.delete(m.id); } else waitingConfirm = m.id;
      return;
    }
    if (m.type === "panic") { console.error("[nslm] 核心錯誤", m.message); return; }
    listeners.get(m.call)?.(m);
  }

  const gpuMark = () => `${probe.gpu.name} ${probe.meta.files[probe.meta.data].sha256}`;
  const gpuFailed = () => !!probe?.gpu?.ok && localStorage.getItem(GPU_FAILED_KEY) === gpuMark();
  const autoBackend = () => (probe?.gpu?.ok && !gpuFailed() ? "webgpu" : "wasm");
  const wantedBackend = () => (device === "cpu" || !probe?.gpu?.ok ? "wasm" : device === "auto" ? autoBackend() : "webgpu");

  function onFallback(m) {
    console.warn("[nslm] 顯示卡執行失敗，這則回覆改用 CPU 完成", m.reason);
    localStorage.setItem(GPU_FAILED_KEY, gpuMark());
    model.info = m.info;
    coreOp({ op: "device", device: deviceLabel(m.info), gpu: false }).catch(() => {});
  }

  function onInfer(m) {
    if (m.type === "fallback") { onFallback(m); return; }
    if (m.type !== "progress") return;
    if (m.stage === "compile") { gate.progress(1, m.backend === "webgpu" ? "準備 WebGPU…" : "準備 CPU 推理…"); return; }
    const what = { download: "下載", verify: "校驗", load: "讀取" }[m.stage] || "讀取";
    gate.progress(m.all_bytes ? m.done_bytes / m.all_bytes : 0, `${what}中 · ${fmtSize(m.done_bytes)}／${fmtSize(m.all_bytes)}`);
  }

  async function coreOp(req) {
    busy++;
    try {
      const r = await core("call", { req }).promise;
      if (!r.ok) throw new Error(r.error);
      return r.value;
    } finally {
      busy--;
    }
  }

  function deviceLabel(info) {
    return info.backend === "webgpu" ? `WebGPU · ${info.gpu?.name || "顯示卡"}` : "CPU（WebAssembly）";
  }

  function loadModel() {
    if (model.loading) return model.loading;
    gate.busy();
    model.loading = (async () => {
      const info = await infer("load", { base: MODEL, vendor: VENDOR, device: wantedBackend() === "wasm" ? "cpu" : device }).promise;
      if (!info.reused) await coreOp({ op: "reset" });
      await coreOp({ op: "device", device: deviceLabel(info), gpu: info.backend === "webgpu" });
      model.info = info;
      localStorage.setItem(CONSENT_KEY, "1");
      gate.hide();
      if (SELFTEST) selftest().catch((err) => console.error("selftest", err));
      return info;
    })();
    model.loading.catch((err) => gate.error(`載入失敗：${message(err)}`)).finally(() => { model.loading = null; });
    return model.loading;
  }

  async function ensureModel() {
    if (model.loading) await model.loading;
    if (model.info && model.info.backend === wantedBackend()) return;
    if (!model.info && !localStorage.getItem(CONSENT_KEY) && !probe?.cached) throw new Error("模型還沒載入：先按畫面上的「載入模型」");
    await loadModel();
  }

  async function selftest() {
    const ref = await (await fetch(SELFTEST, { cache: "no-cache" })).json();
    const mismatches = [];
    for (const c of ref.tokenizer) {
      const ids = await coreOp({ op: "encode", text: c.text });
      if (JSON.stringify(ids) !== JSON.stringify(c.ids)) mismatches.push(c.text);
    }
    const parity = await infer("selftest", { url: SELFTEST }).promise;
    await coreOp({ op: "reset" });
    window.nslmSelftest = { tokenizerMismatches: mismatches, tokenizerCases: ref.tokenizer.length, ...parity };
    console.log("nslmSelftest", window.nslmSelftest);
  }

  const storage = {
    getItem: (k) => localStorage.getItem(k),
    setItem(k, v) {
      try { localStorage.setItem(k, String(v)); storeError = ""; } catch (err) { storeError = message(err); }
    },
    removeItem: (k) => localStorage.removeItem(k),
  };

  function stt() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return null;
    let rec = null;
    return {
      label: "瀏覽器的語音辨識（會把聲音送到瀏覽器廠商的雲端處理）",
      available: () => true,
      start(opts = {}) {
        rec?.abort();
        rec = new Recognition();
        rec.lang = opts.lang || "zh-TW";
        rec.interimResults = true;
        let finalText = "";
        rec.onresult = (e) => {
          let partial = "";
          for (let i = e.resultIndex; i < e.results.length; i++) {
            if (e.results[i].isFinal) finalText += e.results[i][0].transcript; else partial += e.results[i][0].transcript;
          }
          if (partial) opts.onPartial?.(finalText + partial);
        };
        rec.onerror = (e) => { const cb = opts; rec = null; cb.onError?.(e.error === "not-allowed" ? "沒有麥克風權限" : `語音辨識失敗（${e.error}）`, e.error === "not-allowed"); };
        rec.onend = () => { if (rec) { rec = null; opts.onFinal?.(finalText); } };
        rec.start();
      },
      stop() { const r = rec; rec = null; r?.stop(); },
    };
  }

  function flashTitle() {
    if (!document.hidden) return;
    const original = document.title;
    const timer = setInterval(() => { document.title = document.title === original ? "💬 新訊息" : original; }, TITLE_FLASH_MS);
    document.addEventListener("visibilitychange", () => { clearInterval(timer); document.title = original; }, { once: true });
  }

  const host = {
    app: true,
    web: true,
    ...(embedder ? { theme: () => (embedder.dataset.theme === "light" ? "light" : "dark") } : {}),
    info: { version: VERSION, platform: "web", mobile: !!navigator.userAgentData?.mobile || /Android|iPhone|iPad/i.test(navigator.userAgent),
      data_dir: "這個瀏覽器（localStorage、IndexedDB 與快取）" },
    recovered: [],
    storage,
    storeError: () => storeError,
    origin: () => "",
    server: () => "",
    async setServer() { throw new Error("網頁版只在瀏覽器裡推理"); },
    local: () => true,
    harness: () => true,
    setEngine() {},
    async get(path) {
      if (busy && lastGet.has(path)) return lastGet.get(path);
      const r = await coreOp({ op: "get", path });
      const reply = { ok: r.status >= 200 && r.status < 300, status: r.status, json: r.json };
      lastGet.set(path, reply);
      return reply;
    },
    async *chat(body, key, signal) {
      await ensureModel();
      if (signal?.aborted) throw abortError();
      Atomics.store(ctrl, CANCEL, 0);
      const queue = [];
      let wake = null, settled = false, failure = null;
      const poke = () => { if (wake) { wake(); wake = null; } };
      busy++;
      const { id, promise } = core("call", { req: { op: "chat", body: { ...body, now: body.now || localNow() } } });
      listeners.set(id, (m) => { queue.push(m); poke(); });
      const cancel = () => Atomics.store(ctrl, CANCEL, 1);
      signal?.addEventListener("abort", cancel, { once: true });
      promise.then((r) => { if (!r.ok) failure = r.error; }, (err) => { failure = message(err); })
        .finally(() => { settled = true; busy--; poke(); });
      try {
        for (;;) {
          while (queue.length) yield JSON.parse(queue.shift().text);
          if (settled) break;
          await new Promise((r) => { wake = r; });
        }
        if (failure !== null) throw (failure === ABORTED || signal?.aborted ? abortError() : new Error(failure));
      } finally {
        listeners.delete(id);
        signal?.removeEventListener("abort", cancel);
        if (!settled) cancel();
      }
    },
    async saveFile(name, text) {
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return `瀏覽器的下載資料夾（${name}）`;
    },
    async device(set) {
      if (set) { device = set; localStorage.setItem(DEVICE_KEY, set); }
      const gpu = probe?.gpu || { ok: false, reason: "還在檢查" };
      return {
        device,
        auto: autoBackend() === "webgpu" ? "webgpu" : "cpu",
        gpus: gpu.ok ? [{ id: "webgpu", name: gpu.name, integrated: !!gpu.integrated }] : [],
        cpu: "WebAssembly",
        gpu_error: gpu.ok ? "" : `沒辦法用顯示卡：${gpu.reason}`,
      };
    },
    async preload() {
      if (model.info || localStorage.getItem(CONSENT_KEY) || probe?.cached) await ensureModel();
    },
    reminders: (op, store, args, now) => coreOp({ op: "reminders", name: op, store, args: args || {}, now }),
    async toolDecide(id, allow, always) {
      const code = allow ? (always ? 3 : 2) : 1;
      if (waitingConfirm === id) { waitingConfirm = null; decide(code); } else decisions.set(id, code);
      return true;
    },
    session: {
      get: (id) => coreOp({ op: "session_get", id }),
      op: (id, op, to) => coreOp({ op: "session_op", id, op_name: op, to: to || null }),
      remove: (id) => coreOp({ op: "session_delete", id }),
    },
    attention: flashTitle,
    engine: () => (model.info ? { ...model.info } : null),
  };
  const recognition = stt();
  if (recognition) host.speech = { stt: recognition };

  host.ready = (async () => {
    const missing = [!("Worker" in window) && "Web Worker", !window.WebAssembly && "WebAssembly", !window.caches && "Cache Storage"].filter(Boolean);
    if (missing.length) { gate.fatal(`這個瀏覽器不支援 ${missing.join("、")}，沒辦法在本機執行模型。`); return; }
    if (!(await isolate()) || typeof SharedArrayBuffer === "undefined") {
      gate.fatal("這個瀏覽器沒有開啟跨來源隔離（SharedArrayBuffer），沒辦法執行模型。請用最新版的 Chrome、Edge、Firefox 或 Safari 重新整理一次。");
      return;
    }
    ctrl = new Int32Array(new SharedArrayBuffer(16));
    infer = rpc(new Worker(new URL("infer-worker.js", here), { type: "module" }), onInfer);
    core = rpc(new Worker(new URL("core-worker.js", here), { type: "module" }), onCore);
    probe = await infer("probe", { base: MODEL, device }).promise;
    const meta = probe.meta;
    const tokenizerKey = `${MODEL}tokenizer.json?sha256=${meta.files[meta.data].sha256}`;
    const [tokenizer, caps, wasm] = await Promise.all([
      cachedBytes(`${MODEL}tokenizer.json`, tokenizerKey),
      fetch(CAPS).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      fetch(new URL("nslm_web.wasm", here)).then((r) => { if (!r.ok) throw new Error(`讀不到 nslm_web.wasm（HTTP ${r.status}）`); return r.arrayBuffer(); }),
    ]);
    const logits = new SharedArrayBuffer(meta.vocab_size * 4);
    const errbuf = new SharedArrayBuffer(ERRBUF_BYTES);
    const channel = new MessageChannel();
    await infer("link", { port: channel.port1, ctrl: ctrl.buffer, logits, errbuf }, [channel.port1]).promise;
    const gpuOn = wantedBackend() === "webgpu";
    const config = { model: MODEL_NAME, n_ctx: Math.min(DEFAULT_CTX, meta.max_len), ctx_max: meta.max_len, vocab: meta.vocab_size, caps, web: true,
      device: gpuOn ? `WebGPU · ${probe.gpu.name}` : "CPU（WebAssembly）", gpu: gpuOn };
    const booted = await core("init", { shim: `${VENDOR}browser_wasi_shim/index.js`, port: channel.port2, ctrl: ctrl.buffer, logits, errbuf,
      wasm, config, tokenizer }, [channel.port2, wasm, tokenizer]).promise;
    if (!booted.ok) throw new Error(booted.error);
    gate.support(!probe.gpu.ok ? `沒辦法用顯示卡（${probe.gpu.reason}），會改用 CPU，回覆會慢很多。`
      : device === "auto" && gpuFailed() ? `${probe.gpu.name} 之前在這裡執行失敗，這次自動用 CPU；要再試，到「推理裝置」選顯示卡。`
        : `可以用顯示卡推理：${probe.gpu.name}`);
    const label = probe.cached ? "開始聊天" : `載入模型（約 ${fmtSize(probe.bytes)}）`;
    gate.offer(label, () => loadModel());
    if (probe.cached || localStorage.getItem(CONSENT_KEY)) loadModel();
  })().catch((err) => gate.fatal(`啟動失敗：${message(err)}`));

  window.NSLM_HOST = host;
})();
