(() => {
  "use strict";
  if (window.__VDL_LOADED__) return;
  window.__VDL_LOADED__ = true;

  const MAX_ITEMS = 30;
  const YT_STREAM_CHUNK = 4 * 1024 * 1024;
  const YT_PARALLEL = 3;
  const MEDIA_RE = /\.(mp4|m4v|webm|ogv|ogg|oga|m3u8|mpd|ts|m4s|mov)(\?|#|$)/i;

  const VdlCSS = `
:host { all: initial; color-scheme: light dark; }
* { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
:host {
  --vdl-bg: #1b1b1d; --vdl-card: #232328; --vdl-raise: #2a2a30; --vdl-raise2: #34343c;
  --vdl-border: #2c2c30; --vdl-text: #e7e7ea; --vdl-sub: #b6b6bd; --vdl-mute: #8a8a90; --vdl-faint: #6a6a70;
  --vdl-accent: #2f6df6; --vdl-accent2: #3b78ff; --vdl-ring: rgba(47,109,246,0.5);
  --vdl-badge-fg: #9ec5ff; --vdl-badge-bd: #35507a; --vdl-badge-bg: #16243a;
  --vdl-badge2-fg: #b6b6bd; --vdl-badge2-bd: #3a3a42; --vdl-badge2-bg: #26262b;
  --vdl-badge3-fg: #a5d6a7; --vdl-badge3-bd: #2e4d33; --vdl-badge3-bg: #16241a;
  --vdl-foot: #17171a; --vdl-thumb: #0f0f11; --vdl-modal: #1f1f23; --vdl-backdrop: rgba(0,0,0,0.45);
  --vdl-shadow: 0 18px 50px rgba(0,0,0,0.55); --vdl-menushadow: 0 10px 30px rgba(0,0,0,0.5);
  --vdl-scrollbar: #34343a; --vdl-fieldbd: #2a2a30; --vdl-toastbd: #3a3a42; --vdl-toastbg: #2a2a30;
  --vdl-grad1: #232327; --vdl-dragbar: #3a3a40;
}
@media (prefers-color-scheme: light) {
  :host {
    --vdl-bg: #ffffff; --vdl-card: #f5f5f7; --vdl-raise: #e9e9ee; --vdl-raise2: #dcdce3;
    --vdl-border: #d9d9e0; --vdl-text: #1c1c1e; --vdl-sub: #55555c; --vdl-mute: #75757d; --vdl-faint: #9a9aa2;
    --vdl-accent: #2f6df6; --vdl-accent2: #2563d8; --vdl-ring: rgba(47,109,246,0.35);
    --vdl-badge-fg: #1d4ed8; --vdl-badge-bd: #b9cdf5; --vdl-badge-bg: #e8f0fe;
    --vdl-badge2-fg: #55555c; --vdl-badge2-bd: #d0d0d8; --vdl-badge2-bg: #ececf1;
    --vdl-badge3-fg: #1e7b34; --vdl-badge3-bd: #bfe3c8; --vdl-badge3-bg: #e6f4ea;
    --vdl-foot: #f0f0f3; --vdl-thumb: #e6e6eb; --vdl-modal: #ffffff; --vdl-backdrop: rgba(0,0,0,0.30);
    --vdl-shadow: 0 18px 50px rgba(0,0,0,0.22); --vdl-menushadow: 0 10px 30px rgba(0,0,0,0.18);
    --vdl-scrollbar: #c6c6cf; --vdl-fieldbd: #e2e2e8; --vdl-toastbd: #d9d9e0; --vdl-toastbg: #ffffff;
    --vdl-grad1: #ececf1; --vdl-dragbar: #c6c6cf;
  }
}
.vdl-root { position: fixed; top: 72px; right: 20px; width: 460px; max-width: calc(100vw - 40px); max-height: calc(100vh - 96px); background: var(--vdl-bg); color: var(--vdl-text); border: 1px solid var(--vdl-border); border-radius: 14px; box-shadow: var(--vdl-shadow); z-index: 2147483647; display: none; flex-direction: column; overflow: hidden; font-size: 14px; line-height: 1.45; cursor: default; }
.vdl-root.open { display: flex; }
.vdl-drag { height: 14px; flex: 0 0 auto; cursor: move; background: linear-gradient(var(--vdl-grad1), var(--vdl-bg)); border-bottom: 1px solid var(--vdl-border); display: flex; align-items: center; justify-content: center; color: var(--vdl-faint); }
.vdl-drag::before { content: ""; width: 40px; height: 4px; border-radius: 4px; background: var(--vdl-dragbar); }
.vdl-scroll { overflow-y: auto; overflow-x: hidden; padding: 14px; display: flex; flex-direction: column; gap: 12px; }
.vdl-scroll::-webkit-scrollbar { width: 10px; }
.vdl-scroll::-webkit-scrollbar-thumb { background: var(--vdl-scrollbar); border-radius: 8px; }
.vdl-premium { background: var(--vdl-card); border: 1px solid var(--vdl-border); border-radius: 12px; padding: 14px; position: relative; }
.vdl-premium h3 { margin: 0 0 8px; font-size: 15px; display: flex; align-items: center; gap: 8px; }
.vdl-premium p { margin: 0; color: var(--vdl-sub); font-size: 13px; }
.vdl-premium .vdl-gem { color: #4dabf7; }
.vdl-x { position: absolute; top: 10px; right: 10px; background: none; border: none; color: var(--vdl-mute); cursor: pointer; font-size: 16px; line-height: 1; }
.vdl-x:hover { color: var(--vdl-text); }
.vdl-empty { text-align: center; color: var(--vdl-mute); padding: 28px 12px; font-size: 13px; }
.vdl-media { background: var(--vdl-card); border: 1px solid var(--vdl-border); border-radius: 12px; overflow: hidden; flex: 0 0 auto; }
.vdl-media-body { display: flex; gap: 12px; padding: 12px 12px 8px; }
.vdl-thumb { position: relative; width: 168px; height: 94px; flex: 0 0 auto; border-radius: 8px; background: var(--vdl-thumb) center/cover no-repeat; overflow: hidden; }
.vdl-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.vdl-thumb .vdl-play { position: absolute; left: 8px; bottom: 8px; width: 22px; height: 22px; border-radius: 6px; background: rgba(220,53,69,0.9); color: #fff; display: flex; align-items: center; justify-content: center; font-size: 11px; }
.vdl-thumb .vdl-dur { position: absolute; right: 8px; bottom: 8px; background: rgba(0,0,0,0.75); color: #fff; font-size: 11px; padding: 1px 6px; border-radius: 5px; }
.vdl-thumb .vdl-star { position: absolute; left: 8px; top: 8px; color: #ffd43b; font-size: 14px; }
.vdl-media-info { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.vdl-media-title { font-size: 13.5px; color: var(--vdl-text); margin: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.vdl-badge { display: inline-block; font-size: 10px; font-weight: 700; letter-spacing: 0.4px; color: var(--vdl-badge-fg); border: 1px solid var(--vdl-badge-bd); background: var(--vdl-badge-bg); border-radius: 4px; padding: 1px 5px; margin-right: 6px; vertical-align: middle; }
.vdl-badge2 { color: var(--vdl-badge2-fg); border-color: var(--vdl-badge2-bd); background: var(--vdl-badge2-bg); font-weight: 600; }
.vdl-badge3 { color: var(--vdl-badge3-fg); border-color: var(--vdl-badge3-bd); background: var(--vdl-badge3-bg); }
.vdl-media-bar { display: flex; align-items: center; gap: 8px; padding: 2px 12px 12px; flex-wrap: nowrap; }
.vdl-select { background: var(--vdl-raise); color: var(--vdl-text); border: 1px solid var(--vdl-border); border-radius: 8px; padding: 6px 8px; font-size: 12px; cursor: pointer; max-width: 96px; }
.vdl-select:disabled { opacity: 0.55; cursor: default; }
.vdl-iconbtn { background: var(--vdl-raise); border: 1px solid var(--vdl-border); color: var(--vdl-sub); border-radius: 8px; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; cursor: pointer; font-size: 15px; flex: 0 0 auto; }
.vdl-iconbtn:hover { background: var(--vdl-raise2); }
.vdl-download { background: var(--vdl-accent); color: #fff; border: none; border-radius: 8px 0 0 8px; padding: 8px 16px; font-size: 13px; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 6px; flex: 0 0 auto; }
.vdl-download:hover { background: var(--vdl-accent2); }
.vdl-download:disabled { opacity: 0.6; cursor: default; }
.vdl-chev { margin-left: -6px; background: var(--vdl-accent); color: #fff; border: none; border-radius: 0 8px 8px 0; width: 28px; cursor: pointer; font-size: 12px; flex: 0 0 auto; }
.vdl-chev:hover { background: var(--vdl-accent2); }
.vdl-menu-wrap { margin-left: auto; position: relative; display: flex; align-items: center; }
.vdl-progress { height: 4px; background: var(--vdl-raise); border-radius: 4px; overflow: hidden; margin: 0 12px 12px; display: none; }
.vdl-progress.on { display: block; }
.vdl-progress > i { display: block; height: 100%; width: 0%; background: var(--vdl-accent); transition: width 0.2s; }
.vdl-progress-label { display: none; font-size: 11px; color: var(--vdl-sub); padding: 0 12px 10px; }
.vdl-progress-label.on { display: block; }
.vdl-progress-row { display: none; align-items: center; gap: 8px; padding: 0 12px 12px; }
.vdl-progress-row.on { display: flex; }
.vdl-progress-row .vdl-progress { flex: 1; margin: 0; }
.vdl-progress-row .vdl-progress-label { padding: 0; flex: 0 0 auto; }
.vdl-cancel { background: var(--vdl-raise); color: var(--vdl-text); border: 1px solid var(--vdl-border); border-radius: 8px; padding: 4px 10px; font-size: 12px; cursor: pointer; flex: 0 0 auto; }
.vdl-cancel:hover { background: #b23b4b; border-color: #b23b4b; color: #fff; }
.vdl-help { background: var(--vdl-card); border: 1px solid var(--vdl-border); border-radius: 12px; padding: 14px; position: relative; }
.vdl-help h4 { margin: 0 0 6px; font-size: 14px; }
.vdl-help p { margin: 0 0 12px; color: var(--vdl-sub); font-size: 13px; }
.vdl-help-actions { display: flex; gap: 10px; justify-content: flex-end; }
.vdl-btn { background: var(--vdl-raise); border: 1px solid var(--vdl-border); color: var(--vdl-text); border-radius: 8px; padding: 8px 14px; font-size: 13px; cursor: pointer; }
.vdl-btn:hover { background: var(--vdl-raise2); }
.vdl-footer { flex: 0 0 auto; display: flex; align-items: center; gap: 6px; padding: 10px 12px; border-top: 1px solid var(--vdl-border); background: var(--vdl-foot); }
.vdl-footer .vdl-spacer { flex: 1 1 auto; }
.vdl-menu { position: absolute; bottom: 42px; right: 0; background: var(--vdl-raise); border: 1px solid var(--vdl-border); border-radius: 10px; box-shadow: var(--vdl-menushadow); min-width: 180px; padding: 6px; display: none; z-index: 10; }
.vdl-menu.open { display: block; }
.vdl-menu button { display: block; width: 100%; text-align: left; background: none; border: none; color: var(--vdl-text); padding: 8px 10px; border-radius: 7px; cursor: pointer; font-size: 13px; }
.vdl-menu button:hover { background: var(--vdl-raise2); }
.vdl-modal-backdrop { position: fixed; inset: 0; background: var(--vdl-backdrop); display: none; align-items: center; justify-content: center; z-index: 2147483648; }
.vdl-modal-backdrop.open { display: flex; }
.vdl-modal { background: var(--vdl-modal); color: var(--vdl-text); border: 1px solid var(--vdl-border); border-radius: 14px; width: 340px; max-width: calc(100vw - 40px); padding: 18px; }
.vdl-modal h3 { margin: 0 0 14px; font-size: 15px; }
.vdl-field { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--vdl-fieldbd); font-size: 13px; }
.vdl-field:last-of-type { border-bottom: none; }
.vdl-check { width: 18px; height: 18px; accent-color: var(--vdl-accent); }
.vdl-modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; }
.vdl-toast { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%) translateY(20px); background: var(--vdl-toastbg); color: var(--vdl-text); border: 1px solid var(--vdl-toastbd); padding: 10px 16px; border-radius: 10px; font-size: 13px; opacity: 0; pointer-events: none; transition: opacity 0.2s, transform 0.2s; z-index: 2147483648; max-width: 80vw; }
.vdl-toast.on { opacity: 1; transform: translateX(-50%) translateY(0); }
.vdl-toast.err { border-color: #b23b4b; }
`;

  let items = [];
  let settings = { saveAs: false, filenameStyle: "title" };
  let premiumDismissed = false;
  let root = null;
  let shadow = null;
  let scrollEl = null;
  let pollTimer = null;
  let open = false;

  // ---- diagnostics: hidden log (auto-redacts signed query values) ----
  function redactUrl(u) {
    try {
      if (u && String(u).indexOf("blob:") === 0) return String(u).split("?")[0];
      const x = new URL(u);
      const keys = [];
      x.searchParams.forEach((v, k) => keys.push(k));
      keys.forEach((k) => x.searchParams.set(k, "…"));
      return x.origin + x.pathname + (keys.length ? "?(redacted)" : "");
    } catch (e) {
      return String(u).replace(/[?&][^=&]+=[^&]*/g, (m) => m.replace(/=.*$/, "=…"));
    }
  }
  function diag(event, data) {
    try {
      const rec = { t: new Date().toISOString(), event, page: location.href.split(/[?#]/)[0], data: data || null };
      console.info("[VDL-DIAG]", event, JSON.stringify(data || {}));
      try { chrome.runtime.sendMessage({ type: "vdl:diag", rec }); } catch (e) {}
    } catch (e) {}
  }
  function diagText() {
    return [
      "Video Downloader diagnostics",
      "exported: " + new Date().toISOString(),
      "page: " + location.href.split(/[?#]/)[0],
      "userAgent: " + navigator.userAgent,
      // v1.1.17: mark hidden cards + shown count — this line used to list
      // hidden ones bare (diag #16: user read 3 kantv cards; the UI actually
      // showed 1 — isHiddenCard filters render only, not diagText).
      "items: " + items.map((i) => [i.tag || i.kind || "?", i.ytStream ? "YT" : "", i.segGroup ? "SEGx" + (i.segCount || 0) : "", isHiddenCard(i) ? "hidden" : "", i.title].filter(Boolean).join(" ")).join(" | ") +
      " (" + items.filter((i) => !isHiddenCard(i)).length + "/" + items.length + " shown)"
    ].join("\n");
  }
  function exportDiag(copyOnly) {
    sendBg({ type: "vdl:diag-get" }).then((r) => {
      const stored = (r && r.lines) || [];
      const text = diagText() + "\n\n--- stored log (" + stored.length + ") ---\n" + stored.join("\n");
      if (copyOnly) {
        if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast("診斷 Log 已複製，貼回給我即可"), () => toast("複製失敗，請用匯出 .txt", true));
        else toast("此瀏覽器不支援複製，請用匯出 .txt", true);
      } else {
        saveBlob(new Blob([text], { type: "text/plain" }), "vdl-diagnostics-" + Date.now() + ".txt");
        toast("已匯出 vdl-diagnostics-*.txt，貼回來給我");
      }
    });
  }

  function sendBg(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
          else resolve(res || { ok: false, error: "no response" });
        });
      } catch (e) {
        resolve({ ok: false, error: String(e) });
      }
    });
  }

  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesToText(bytes) {
    return new TextDecoder().decode(bytes);
  }
  function hexToBytes(hex) {
    let h = String(hex).replace(/^0x/i, "").trim();
    if (h.length < 16) h = "0".repeat(16 - h.length) + h;
    h = h.slice(-16);
    const out = new Uint8Array(16);
    for (let i = 0; i < 16; i++) out[i] = parseInt(h.substr(i * 2, 2), 16) || 0;
    return out;
  }
  function resolveUrl(base, rel) {
    try { return new URL(rel, base).href; } catch (e) { return rel; }
  }
  function hashStr(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }
  function fmtDur(sec) {
    if (!isFinite(sec) || sec <= 0) return "";
    sec = Math.round(sec);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const p = (n) => (n < 10 ? "0" + n : "" + n);
    return h > 0 ? h + ":" + p(m) + ":" + p(s) : m + ":" + p(s);
  }

  function guessKind(url) {
    if (!url) return "unknown";
    if (url.indexOf("blob:") === 0) return "blob";
    const u = url.split(/[?#]/)[0].toLowerCase();
    if (u.endsWith(".m3u8")) return "hls";
    if (u.endsWith(".mp4") || u.endsWith(".m4v") || u.endsWith(".mov")) return "mp4";
    if (u.endsWith(".webm")) return "webm";
    if (u.endsWith(".mpd")) return "dash";
    if (u.endsWith(".ogv") || u.endsWith(".ogg") || u.endsWith(".oga")) return "ogg";
    if (u.endsWith(".m4s")) return "m4s";
    if (u.endsWith(".ts")) return "ts";
    return "unknown";
  }
  function kindLabel(k) {
    return { hls: "HLS", mp4: "MP4", webm: "WEBM", dash: "DASH", ogg: "OGG", m4s: "FMP4", ts: "TS", blob: "MSE" }[k] || "MEDIA";
  }
  function extFor(k) {
    return { hls: "ts", mp4: "mp4", webm: "webm", dash: "mpd", ogg: "ogg", m4s: "mp4", ts: "ts" }[k] || "mp4";
  }

  function mediaTitle(el, url) {
    const grab = (node) => (node && node.textContent ? node.textContent.trim() : "");
    const cand = [
      el ? el.getAttribute("title") : null,
      el ? el.getAttribute("aria-label") : null,
      el ? (el.closest("[data-title]") || {}).getAttribute ? (el.closest("[data-title]").getAttribute("data-title") || null) : null : null,
      el ? grab((el.closest("figure") || {}).querySelector ? el.closest("figure").querySelector("figcaption") : null) : null,
      el ? grab((el.closest("article") || {}).querySelector ? el.closest("article").querySelector("h1,h2,h3") : null) : null
    ];
    for (const c of cand) if (c && c.trim()) return c.trim().slice(0, 180);
    const h = document.querySelector("h1,h2");
    if (h && h.textContent.trim()) return h.textContent.trim().slice(0, 180);
    if (url && url.indexOf("blob:") === 0) return (document.title || "video").trim().slice(0, 180);
    let base = "";
    try { base = decodeURIComponent((url || "").split("/").pop() || ""); } catch (e) { base = (url || "").split("/").pop() || ""; }
    return base.replace(/\.[a-z0-9]{2,5}$/i, "") || document.title || "media";
  }

  function captureThumb(el) {
    try {
      const w = el.videoWidth, h = el.videoHeight;
      if (!w || !h) return el.poster || null;
      const c = document.createElement("canvas");
      c.width = 168; c.height = 94;
      const ctx = c.getContext("2d");
      const scale = Math.max(c.width / w, c.height / h);
      const dw = w * scale, dh = h * scale;
      ctx.drawImage(el, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
      return c.toDataURL("image/jpeg", 0.6);
    } catch (e) {
      return el.poster || null;
    }
  }

  function makeItem(url, el, source) {
    const kind = guessKind(url);
    const id = hashStr(url);
    const existing = items.find((i) => i.id === id);
    if (existing) {
      existing.el = el || existing.el;
      existing.source = source || existing.source;
      if (el && el.duration && isFinite(el.duration)) existing.duration = el.duration;
      existing.title = mediaTitle(el, url);
      return existing;
    }
    const item = {
      id,
      url,
      kind,
      el,
      source,
      title: mediaTitle(el, url),
      duration: el && isFinite(el.duration) ? el.duration : 0,
      thumb: null,
      variants: null,
      quality: "auto",
      format: null,
      added: Date.now()
    };
    if (el) {
      item.thumb = captureThumb(el);
      if (el.videoWidth && el.videoHeight) item.res = el.videoWidth + "x" + el.videoHeight;
    }
    // v1.1.13: one card per source. The player captures the master playlist
    // first, then the variant(s) — same title, same kind, same episode
    // (diag #13: index.m3u8 + 3000k/hls/mixed.m3u8 → two identical HLS
    // cards). Keep the FIRST (the master: it powers the quality dropdown
    // and loadHls resolves it to the best variant anyway) and skip the
    // duplicate. Only when the title is known — empty titles would
    // otherwise collapse unrelated streams.
    if (kind === "hls" && item.title) {
      const dup = items.find((i) => i.kind === "hls" && i.title === item.title);
      if (dup) return dup;
    }
    items.unshift(item);
    if (items.length > MAX_ITEMS) items.length = MAX_ITEMS;
    return item;
  }

  function scanDom() {
    const els = document.querySelectorAll("video, audio");
    els.forEach((el) => {
      const urls = [];
      if (el.currentSrc) urls.push(el.currentSrc);
      if (el.src) urls.push(el.src);
      (el.querySelectorAll ? el.querySelectorAll("source") : []).forEach((s) => {
        if (s.src) urls.push(s.src);
      });
      urls.forEach((u) => { if (u) makeItem(u, el, "dom"); });
    });
  }

  function scanNetwork() {
    try {
      const entries = performance.getEntriesByType("resource");
      for (const e of entries) {
        const u = e.name;
        if (!u || !MEDIA_RE.test(u)) continue;
        if (u.indexOf("blob:") === 0) continue;
        const kind = guessKind(u);
        if (kind === "m4s" || kind === "ts") continue;
        makeItem(u, null, "network");
      }
    } catch (e) {}
    return false;
  }

  // ---------- YouTube: player response sources, env relay, stream URL pool ----------
  let ytMeta = { title: null, duration: 0, loaded: false, key: "" };
  let ytStreamSeen = new Map(); // full url -> card id (pool dedupe)
  let ytSigState = { key: "", pending: false, lastTry: 0, done: false };
  let ytMetaRunning = false;
  let ytITLastTry = 0;
  let ytEnvCache = { key: "", env: null, pending: null, pendingKey: "" };
  let ytRespCache = { key: "", resp: null };
  let ytLastSession = ""; // X-Playback-Session-Id seen on captured player requests
  let ytVisState = { key: "", pending: false, lastTry: 0 }; // VISIONOS innertube retry gate

  // Drop any old ytStream items when the watch video changes (SPA nav) or
  // when a same-type stream supersedes them: YouTube rotates signed URLs
  // and issues many itags, so naive dedupe by URL/itag leaves a pile.
  let ytVideoKey = "";
  function currentYtVideoKey() {
    try { return new URLSearchParams(location.search).get("v") || ""; } catch (e) { return ""; }
  }
  function pruneYtStreams(keepId, keepTag) {
    if (currentYtVideoKey() !== ytVideoKey) {
      ytVideoKey = currentYtVideoKey();
      ytStreamSeen = new Map();
      for (let i = items.length - 1; i >= 0; i--) if (items[i].ytStream) items.splice(i, 1);
    }
    if (keepId) {
      for (let i = items.length - 1; i >= 0; i--) {
        if (items[i].ytStream && items[i].id !== keepId && items[i].tag === keepTag) items.splice(i, 1);
      }
    }
  }

  function isYouTubeWatchPage() {
    const h = location.hostname;
    if (!/(^|\.)youtube(-nocookie)?\.com$/.test(h)) return false;
    return /\/(watch(\?|$)|embed\/|shorts\/)/.test(location.href);
  }

  function matchBrace(text, start) {
    let depth = 0, inStr = false, esc = false;
    for (let j = start; j < text.length; j++) {
      const c = text[j];
      if (inStr) {
        if (esc) esc = false;
        else if (c === "\\") esc = true;
        else if (c === '"') inStr = false;
      } else {
        if (c === '"') inStr = true;
        else if (c === "{") depth++;
        else if (c === "}") { depth--; if (depth === 0) return j; }
      }
    }
    return -1;
  }

  function collectYtPlayerResponses() {
    const out = [];
    let scripts;
    try { scripts = document.querySelectorAll("script"); } catch (e) { return out; }
    for (const s of scripts) {
      const t = s.textContent || "";
      const idx = t.indexOf("ytInitialPlayerResponse");
      if (idx === -1) continue;
      const eq = t.indexOf("=", idx);
      if (eq === -1) continue;
      const start = t.indexOf("{", eq);
      if (start === -1) continue;
      const end = matchBrace(t, start);
      if (end === -1) continue;
      try {
        const v = JSON.parse(t.slice(start, end + 1));
        if (v) out.push(v);
      } catch (e) {}
    }
    return out;
  }
  // ---- MAIN-world env relay: live window.ytInitialPlayerResponse + ytcfg ----
  // The isolated-world script scan can pick a consent/stub response with no
  // streamingData (2026-12 diag: resp:true, fmt:false). The live window
  // property and ytcfg are authoritative; the innertube API is the last resort.
  function requestYtEnv() {
    return new Promise((resolve) => {
      const id = "vdlcfg" + Math.random().toString(36).slice(2);
      let done = false;
      const timer = setTimeout(() => finish(null), 2000);
      function handler(ev) {
        if (ev.data && ev.data.type === "vdl:yt-cfg" && ev.data.id === id) finish(ev.data);
      }
      function finish(env) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener("message", handler);
        resolve(env);
      }
      window.addEventListener("message", handler);
      try { window.postMessage({ type: "vdl:yt-cfg-get", id }, "*"); } catch (e) { finish(null); }
    });
  }
  function ytEnv() {
    const k = currentYtVideoKey();
    if (ytEnvCache.key === k && ytEnvCache.env) return Promise.resolve(ytEnvCache.env);
    if (ytEnvCache.pendingKey === k && ytEnvCache.pending) return ytEnvCache.pending;
    ytEnvCache.pendingKey = k;
    ytEnvCache.pending = requestYtEnv().then((env) => {
      ytEnvCache.env = env || {};
      ytEnvCache.key = k;
      ytEnvCache.pending = null;
      return ytEnvCache.env;
    });
    return ytEnvCache.pending;
  }

  function respHasFormats(r) {
    const sd = r && r.streamingData;
    if (!sd) return false;
    return ((sd.formats || []).length + (sd.adaptiveFormats || []).length) > 0;
  }

  // Innertube player API fallback: same-origin POST from the page carries the
  // session cookies, so unlike a bare CLI request this usually returns full
  // streamingData. Best-effort (diags recorded when it degrades).
  async function innertubePlayer(env, videoId) {
    if (!env || !env.context || !env.apiKey || !videoId) return null;
    const qs = "prettyPrint=false&" + new URLSearchParams({ key: env.apiKey }).toString();
    const res = await fetch("https://www.youtube.com/youtubei/v1/player?" + qs, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "X-Youtube-Client-Name": "1",
        "X-Youtube-Client-Version": (env.context.client && env.context.client.clientVersion) || env.clientVersion || ""
      },
      body: JSON.stringify({ context: env.context, videoId: videoId, contentCheckOk: true, racyCheckOk: true })
    });
    if (!res.ok) throw new Error("innertube HTTP " + res.status);
    return res.json();
  }

  // Ladder: live window property (MAIN-world relay) -> script-tag scan ->
  // innertube POST. Result cached per video id.
  async function fetchYtPlayerResponse(force) {
    const k = currentYtVideoKey();
    if (!force && ytRespCache.key === k && respHasFormats(ytRespCache.resp)) return ytRespCache.resp;
    const env = await ytEnv();
    let resp = null, via = "none";
    // v1.1.22: when forced (download-time harvest), prefer the innertube POST
    // over the window IPR — the SSR window IPR can carry stale bui/spc tokens
    // that 403 on replay.  No rate-limit for forced calls.
    if (force && env && env.context && env.apiKey) {
      try {
        const it = await innertubePlayer(env, k);
        if (it && respHasFormats(it)) { resp = it; via = "innertube"; }
      } catch (e) { diag("yt-innertube-failed", { error: String(e && e.message || e) }); }
    }
    if (!resp && env && env.ipr) { resp = env.ipr; via = "window"; }
    if (!respHasFormats(resp)) {
      const list = collectYtPlayerResponses();
      const scanned = list.find((v) => v.videoDetails && respHasFormats(v)) || list.find((v) => v.videoDetails) || list[0] || null;
      if (scanned && (!resp || respHasFormats(scanned))) { resp = scanned; via = "script"; }
    }
    if (!respHasFormats(resp) && env && env.context && env.apiKey && Date.now() - ytITLastTry > 10000) {
      ytITLastTry = Date.now();
      try {
        const it = await innertubePlayer(env, k);
        if (it && respHasFormats(it)) { resp = it; via = "innertube"; }
      } catch (e) { diag("yt-innertube-failed", { error: String(e && e.message || e) }); }
    }
    if (resp) {
      ytRespCache = { key: k, resp };
      const sd = resp.streamingData || {};
      const all = (sd.formats || []).concat(sd.adaptiveFormats || []);
      diag("yt-player-response", {
        via,
        sd: !!resp.streamingData,
        fmtN: all.length,
        urlN: all.filter((x) => x.url).length,
        cipherN: all.filter((x) => x.signatureCipher).length,
        title: resp.videoDetails ? resp.videoDetails.title : null
      });
    }
    return resp;
  }

  // Exact byte size of a format when the player response knows it (adaptive
  // formats carry contentLength) — used for progress while total is unknown.
  function ytContentLength(itag) {
    try {
      const sd = (ytRespCache.resp && ytRespCache.resp.streamingData) || {};
      const f = (sd.formats || []).concat(sd.adaptiveFormats || []).find((x) => String(x.itag) === String(itag));
      const n = f && parseInt(f.contentLength, 10);
      return isFinite(n) && n > 0 ? n : 0;
    } catch (e) { return 0; }
  }

  function findPlayerScriptSrc() {
    const scripts = document.querySelectorAll("script[src]");
    for (const s of scripts) { const src = s.getAttribute("src") || ""; if (/\/s\/player\/.*base\.js/.test(src)) return src; }
    return null;
  }
  async function fetchText(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error("fetch failed " + url + " status=" + r.status);
    return r.text();
  }
  let playerSrcPromise = null;
  function fetchPlayerSrc() {
    // The player base.js is ~3 MB; cache it across sig-solve retries.
    if (playerSrcPromise) return playerSrcPromise;
    const src = findPlayerScriptSrc();
    if (!src) return Promise.reject(new Error("player js not found"));
    playerSrcPromise = fetchText(new URL(src, location.href).href).catch((e) => { playerSrcPromise = null; throw e; });
    return playerSrcPromise;
  }
  async function resolveYtSignatureCipher(cipherStr) {
    const q = new URLSearchParams(cipherStr);
    const s = q.get("s");
    if (!s) throw new Error("cipher missing s");
    const url = q.get("url");
    if (!url) throw new Error("cipher missing url");
    const nParam = new URL(url).searchParams.get("n");
    const player = await fetchPlayerSrc();
    const id = "vdlys" + Math.random().toString(36).slice(2);
    diag("yt-sig-solve-start", { n: nParam ? nParam.length : 0 });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        window.removeEventListener("message", handler);
        reject(new Error("yt solver timeout (boot not ready?)"));
      }, 20000);
      const handler = (ev) => {
        if (ev.data && ev.data.type === "vdl:yt-solve-result" && ev.data.id === id) {
          clearTimeout(timer);
          window.removeEventListener("message", handler);
          if (ev.data.ok) { diag("yt-solver-loaded", { ok: true }); resolve(ev.data.url); }
          else reject(new Error(ev.data.error || "solve failed"));
        }
      };
      window.addEventListener("message", handler);
      window.postMessage({ type: "vdl:yt-solve", id, player, cipher: cipherStr }, "*");
    });
  }

  function captureYtThumb() {
    let v = null;
    try { v = document.querySelector("video"); } catch (e) {}
    if (v) { try { return captureThumb(v); } catch (e) { return v.poster || null; } }
    return null;
  }

  function findCipherFormat(resp) {
    // Prefer itag=18 (progressive, single file); fall back to any ciphered format.
    const sd = (resp && resp.streamingData) || {};
    const all = (sd.formats || []).concat(sd.adaptiveFormats || []);
    return all.find((x) => x.itag === 18 && x.signatureCipher) || all.find((x) => x.signatureCipher) || null;
  }

  function ytPlainUrlFormats(resp) {
    // 2026-12 watch pages often embed a URL-STRIPPED response (fmtN>0,
    // urlN=0, cipherN=0 — urls only exist at runtime). The LIVE window
    // property can hold the refreshed response WITH plain urls; harvest
    // those directly instead of waiting for net captures.
    // v1.1.21: mark progressive formats (_prog) so harvest can prefer them
    // over DASH — a DASH url returns an fMP4 init segment (stbl empty,
    // samples in moof/mdat) that verifyGate (correctly) rejects.
    const sd = (resp && resp.streamingData) || {};
    const mark = (arr, p) => { for (let i = 0; i < arr.length; i++) arr[i]._prog = p; return arr; };
    return mark(sd.formats || [], true).concat(mark(sd.adaptiveFormats || [], false))
      .filter((x) => x.url && String(x.url).indexOf("googlevideo") !== -1
        && String(x.url).indexOf("manifest.googlevideo.com") === -1);
  }

  // One card per tag survives pruning, so harvest picks the best video and
  // the best audio; runner-ups join the matching card's pool as replay seeds.
  function harvestYtPlainUrls(resp, src) {
    const plain = ytPlainUrlFormats(resp);
    if (!plain.length) { diag("yt-harvest", { src, plain: 0, vid: currentYtVideoKey() || "(none)" }); return 0; }
    diag("yt-plain-urls", { src, n: plain.length, itags: plain.slice(0, 12).map((x) => x.itag).join(",") });
    const vids = plain.filter((f) => /^video\//.test(f.mimeType || ""))
      .sort((a, b) => (b._prog ? 1 : 0) - (a._prog ? 1 : 0) || (b.height || 0) - (a.height || 0) || (b.bitrate || 0) - (a.bitrate || 0));
    const auds = plain.filter((f) => /^audio\//.test(f.mimeType || ""))
      .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
    const pushSeed = (f, tag) => {
      const card = items.find((i) => i.ytStream && i.tag === tag);
      if (card && card.pool && card.pool.indexOf(f.url) === -1) card.pool.push(f.url);
    };
    // v1.1.11: container-consistent pair. Diag #10: the VID card saved a
    // perfect 105 MB itag 299 mp4 — video-only ("no sound") — because 299
    // is DASH and the best audio (251 opus) lives in the OTHER container.
    // The VID card muxes with its AUD companion at download time, so pick
    // the best audio IN THE BEST VIDEO'S container (fallback: any audio).
    const famOf = (f) => (/webm/i.test(f.mimeType || "") ? "webm" : "mp4");
    const v0 = vids[0] || null;
    let a0 = auds[0] || null;
    if (v0 && auds.length) {
      const same = auds.find((a) => famOf(a) === famOf(v0));
      if (same) a0 = same;
    }
    // v1.1.9: crash-proof card creation — diag #8 proved addYtStreamUrl can
    // throw (the ext TDZ) and the exception ate the yt-harvest diag, leaving
    // items=[blob] with zero visibility into the failure.
    try {
      if (v0) {
        addYtStreamUrl(v0.url, { meta: { itag: String(v0.itag || ""), mime: v0.mimeType || "", hasSig: true } });
        vids.slice(1, 3).forEach((f) => pushSeed(f, "VID"));
      }
      if (a0) {
        addYtStreamUrl(a0.url, { meta: { itag: String(a0.itag || ""), mime: a0.mimeType || "", hasSig: true } });
        auds.slice(1, 3).forEach((f) => pushSeed(f, "AUD"));
      }
    } catch (e) {
      diag("yt-harvest-failed", { src, error: String((e && e.message) || e) });
    }
    diag("yt-harvest", { src, plain: plain.length, vids: vids.length, auds: auds.length,
      vid: currentYtVideoKey() || "(none)",
      vidItag: v0 ? String(v0.itag || "") : "", audItag: a0 ? String(a0.itag || "") : "",
      vidMime: v0 ? (v0.mimeType || "") : "", audMime: a0 ? (a0.mimeType || "") : "",
      fam: v0 ? famOf(v0) : "" });
    return plain.length;
  }

  // Download-time ytStream harvest (v1.1.20/v1.1.21): when a blob card is
  // clicked on a YT watch page, force a player-response refresh and harvest
  // plain URLs so the download can route through fetchYtStreamBytes (MP4)
  // instead of MSE mux (WebM).  v1.1.21: no early-return guard — ALWAYS
  // check the window IPR first (itag 18 progressive has a plain url there),
  // and MERGE into an existing VID card's pool so the progressive URL wins
  // over a VISIONOS DASH url that would return an fMP4 init segment.
  async function harvestYtStreamForDownload() {
    // 1. Force-refresh player response (window relay -> script scan -> innertube)
    let resp = null;
    try { resp = await fetchYtPlayerResponse(true); } catch (e) {
      diag("dl-harvest-resp-failed", { error: String(e.message || e) });
    }
    if (resp) {
      const plain = ytPlainUrlFormats(resp);
      if (plain.length) {
        const existing = items.find((i) => i.ytStream && i.tag === "VID");
        if (existing) {
          // Merge: front-insert progressive URLs, update card to prefer itag 18
          const prog = plain.filter((f) => f._prog);
          const rest = plain.filter((f) => !f._prog);
          for (const f of prog.concat(rest)) {
            if (existing.pool.indexOf(f.url) === -1) existing.pool.unshift(f.url);
          }
          if (prog.length) {
            existing.url = prog[0].url;
            existing.itag = String(prog[0].itag || "");
            existing.mime = prog[0].mimeType || "";
            diag("dl-harvest-merge-prog", { itag: prog[0].itag, poolN: existing.pool.length });
          }
        } else {
          harvestYtPlainUrls(resp, "dl-harvest");
        }
        return;
      }
    }
    // 2. VISIONOS innertube fallback (full DASH ladder with plain urls) —
    //    only when the window IPR had no plain urls AND no VID card exists.
    if (!items.some((i) => i.ytStream && i.tag === "VID" && i.pool && i.pool.length)) {
      try {
        const vid = currentYtVideoKey();
        if (!vid) return;
        const vd = (ytEnvCache.env && ytEnvCache.env.visitorData) || "";
        const r = await fetchYtVisionosResponse(vid, vd);
        if (r && r.urlN > 0) harvestYtPlainUrls(r.resp, "dl-visionos");
      } catch (e) {
        diag("dl-harvest-visionos-failed", { error: String(e.message || e) });
      }
    }
  }

  // VISIONOS innertube player request — yt-dlp's JS-less default client.
  // Verified offline (2026-12): returns the full DASH ladder WITH plain urls,
  // and those urls replay with ZERO headers (no session binding, no PO
  // token) — the exact opposite of player-session-issued urls, which 403.
  async function fetchYtVisionosResponse(videoId, visitorData) {
    const env = ytEnvCache.env || {};
    const hl = (env.context && env.context.hl) || document.documentElement.lang || "en";
    const gl = (env.context && env.context.gl) || "TW";
    const headers = {
      "Content-Type": "application/json",
      "X-YouTube-Client-Name": "101",
      "X-YouTube-Client-Version": "1.02",
    };
    if (visitorData) headers["X-Goog-Visitor-Id"] = visitorData;
    const client = {
      clientName: "VISIONOS",
      clientVersion: "1.02",
      deviceMake: "Apple",
      deviceModel: "RealityDevice17,1",
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
      osName: "visionOS",
      osVersion: "26.5.23O471",
      hl, gl,
    };
    if (visitorData) client.visitorData = visitorData;
    const t0 = Date.now();
    const res = await fetch("https://www.youtube.com/youtubei/v1/player?key=***&prettyPrint=false", {
      method: "POST",
      headers,
      credentials: "include",
      cache: "no-store",
      body: JSON.stringify({ context: { client, hl, gl }, videoId, contentCheckOk: true, racyCheckOk: true }),
    });
    if (!res.ok) throw new Error("visionos HTTP " + res.status);
    const j = await res.json();
    const sd = j.streamingData || {};
    const all = (sd.formats || []).concat(sd.adaptiveFormats || []);
    const out = {
      status: res.status,
      ms: Date.now() - t0,
      play: (j.playabilityStatus && j.playabilityStatus.status) || "?",
      reason: (j.playabilityStatus && j.playabilityStatus.reason) || "",
      fmtN: all.length,
      urlN: all.filter((x) => x.url).length,
      hls: sd.hlsManifestUrl || "",
      resp: j,
    };
    diag("yt-visionos", { status: out.status, ms: out.ms, play: out.play, reason: out.reason, fmtN: out.fmtN, urlN: out.urlN, hls: out.hls ? "Y" : "" });
    return out;
  }

  async function trySolveSignatureCipher(resp) {
    diag("yt-solve", { vid: currentYtVideoKey() || "(none)", resp: !!(resp && resp.videoDetails),
      fmtN: resp && resp.streamingData ? ((resp.streamingData.formats || []).length + (resp.streamingData.adaptiveFormats || []).length) : 0 });
    // VISIONOS FIRST: the window response may carry only a player-issued url
    // (diag #3: itag 18, WEB-bound -> 403 on replay), while visionos issues
    // the full ladder with freely replayable urls. Page harvest is the
    // fallback when visionos is unavailable (e.g. made-for-kids videos).
    const vid = currentYtVideoKey();
    if (vid && !ytVisState.pending && (ytVisState.key !== vid || Date.now() - ytVisState.lastTry >= 15000)) {
      ytVisState.key = vid;
      ytVisState.pending = true;
      ytVisState.lastTry = Date.now();
      let r = null;
      try {
        const vd = (ytEnvCache.env && ytEnvCache.env.visitorData) || (resp && resp.responseContext && resp.responseContext.visitorData) || "";
        r = await fetchYtVisionosResponse(vid, vd);
      } catch (e) {
        diag("yt-visionos-failed", { error: String(e && e.message || e) });
      } finally {
        ytVisState.pending = false;
      }
      if (r && r.urlN > 0) {
        ytSigState.done = true;
        if (r.hls) ytMeta.hls = r.hls;
        harvestYtPlainUrls(r.resp, "visionos");
        if (open) render();
        return;
      }
      ytVisState.lastTry = 0; // allow a retry on a later cycle
    }
    const list = resp ? [resp] : collectYtPlayerResponses();
    for (const v of list) {
      if (harvestYtPlainUrls(v, "page")) { ytSigState.done = true; return; }
    }
    let fmt = null;
    for (const v of list) { fmt = findCipherFormat(v); if (fmt) break; }
    if (!fmt || !fmt.signatureCipher) return;
    ytSigState.pending = true;
    ytSigState.lastTry = Date.now();
    try {
      const url = await resolveYtSignatureCipher(fmt.signatureCipher);
      ytSigState.done = true;
      diag("yt-sig-solve-done", { itag: fmt.itag || "" });
      addYtStreamUrl(url, { solved: true, itag: String(fmt.itag || "") });
    } catch (e) {
      diag("yt-sig-solve-failed", { error: e.message });
    } finally {
      ytSigState.pending = false;
    }
  }

  // Metadata + no-playback sig-solve driver. Sources now ladder through
  // fetchYtPlayerResponse (window property -> script scan -> innertube).
  async function refreshYtMeta() {
    if (!isYouTubeWatchPage()) return;
    if (ytMetaRunning) return;
    const k = currentYtVideoKey();
    if (ytSigState.key !== k) ytSigState = { key: k, pending: false, lastTry: 0, done: false };
    pruneYtStreams(); // drops stale cards on SPA navigation
    const hasSolved = items.some((i) => i.ytStream && i.sigSolved);
    if (ytMeta.loaded && ytMeta.key === k) {
      // Metadata done; still allow the sig-solve path to (re)try every 15s
      // until a solved URL exists.
      if (hasSolved || ytSigState.pending || ytSigState.done) return;
      if (Date.now() - ytSigState.lastTry < 15000) return;
      ytMetaRunning = true;
      try { await trySolveSignatureCipher(ytRespCache.resp); } finally { ytMetaRunning = false; }
      return;
    }
    ytMetaRunning = true;
    try {
      const resp = await fetchYtPlayerResponse();
      if (resp && resp.videoDetails) {
        ytMeta.title = resp.videoDetails.title || document.title;
        ytMeta.duration = resp.videoDetails.lengthSeconds ? parseFloat(resp.videoDetails.lengthSeconds) : 0;
        ytMeta.loaded = true;
        ytMeta.key = k;
        items.forEach((i) => { if (i.ytStream) { i.title = ytMeta.title; i.duration = ytMeta.duration; } });
        if (open) render();
      }
      if (!hasSolved && !ytSigState.pending && !ytSigState.done && Date.now() - ytSigState.lastTry >= 15000) {
        await trySolveSignatureCipher(resp);
      }
    } finally {
      ytMetaRunning = false;
    }
  }

  function ytStreamDownloadUrl(base) {
    if (!base) return base;
    // Strip sq (segment index) and any existing range; the background will
    // issue explicit Range requests for the chunks we want.
    let u = base.replace(/[?&]sq=[^&]*/, "").replace(/[?&]range=[^&]*/, "");
    if (u.indexOf("?") === -1) u += "?";
    return u;
  }

  // Seed ranking for replay: signed URLs first, then ones starting at byte 0.
  function ytSeedScore(u) {
    let s = 0;
    if (/[?&]sig=[^&]/.test(u)) s += 6;
    const range = (u.match(/[?&]range=([^&]*)/) || [])[1] || "";
    const sq = (u.match(/[?&]sq=([^&]*)/) || [])[1] || "";
    if (range === "" || range === "0-" || /^0-\d+$/.test(range)) s += 3;
    if (sq === "" || sq === "0") s += 1;
    return s;
  }
  function ytSeedOrder(item) {
    const pool = (item.pool && item.pool.length ? item.pool : [item.url]).filter(Boolean);
    // v1.1.22: +10 bonus for the card's primary URL (set to progressive
    // itag 18 by harvestYtStreamForDownload) so it's tried before DASH seeds.
    return pool.slice().sort((a, b) => {
      const sa = ytSeedScore(a) + (a === item.url ? 10 : 0);
      const sb = ytSeedScore(b) + (b === item.url ? 10 : 0);
      return sb - sa;
    }).slice(0, 8);
  }

  // Captured from the MAIN-world net hook (or the sig-solver). Keeps a URL
  // POOL per card: every distinct signed chunk URL is a replay candidate,
  // ranked by ytSeedScore. `range` is not part of sparams, so any seed can
  // be replayed with an explicit range override.
  function addYtStreamUrl(fullUrl, opts) {
    if (typeof opts === "boolean") opts = { solved: opts }; // legacy call shape
    opts = opts || {};
    if (!fullUrl || typeof fullUrl !== "string" || fullUrl.indexOf("googlevideo") === -1) return;
    if (/[?&]sabr=1(?:&|$)/.test(fullUrl)) return; // S-ABR control endpoint, not a media URL
    if (fullUrl.indexOf("manifest.googlevideo.com") !== -1) return; // HLS manifest endpoint, not media
    const meta = opts.meta || {};
    if (meta.session) ytLastSession = meta.session;
    let itag = meta.itag || "", mime = meta.mime || "", ms = meta.ms || "", mm = meta.mm || "";
    if (!itag || !mime) {
      try {
        const q = fullUrl.slice(fullUrl.indexOf("?") + 1);
        itag = itag || (q.match(/[?&]itag=([^&]+)/) || [])[1] || "";
        mime = mime || (q.match(/[?&]mime=([^&]+)/) || [])[1] || "";
        ms = ms || (q.match(/[?&]ms=([^&]+)/) || [])[1] || "";
        mm = mm || (q.match(/[?&]mm=([^&]+)/) || [])[1] || "";
      } catch (e) {}
    }
    const hasSig = !!opts.solved || /[?&]sig=[^&]/.test(fullUrl) || !!meta.hasSig;

    // Repeat URL: only upgrades its card (e.g. a solved variant of the same
    // URL) instead of spawning a duplicate.
    if (ytStreamSeen.has(fullUrl)) {
      const cardId = ytStreamSeen.get(fullUrl);
      const card = items.find((i) => i.id === cardId);
      if (card && (hasSig || opts.solved)) {
        if (card.pool.indexOf(fullUrl) === -1) card.pool.unshift(fullUrl);
        card.url = fullUrl;
        if (opts.solved) card.sigSolved = true;
        if (open) render();
      }
      return;
    }
    if (ytStreamSeen.size > 800) {
      const oldest = ytStreamSeen.keys().next().value;
      ytStreamSeen.delete(oldest);
    }

    // Tag priority: the ?mime= query param first (visionos/innertube urls
    // carry it), then the ms/mm heuristics for player-issued urls. Every
    // visionos url has ms=aub,rdu — the old /au/ test matched VIDEO formats
    // too, so both cards got tagged AUD and the audio card pruned the video
    // card (diag #4: the VID card vanished from items entirely). itag 18 is
    // muxed video.
    let kind = "mp4", tag = "STREAM", label = "Stream";
    const isVideo = /^video\//.test(mime) || itag === "18" || (!mime && (/vi/.test(ms) || (mm && mm.indexOf("video") !== -1)));
    const isAudio = !isVideo && (/^audio\//.test(mime) || (!mime && /au/.test(ms) && !/vi/.test(ms)));
    if (isAudio) { tag = "AUD"; label = "Audio"; kind = /webm|ogg|opus/i.test(mime) ? "webm" : "ogg"; }
    else if (isVideo) { tag = "VID"; label = "Video"; kind = /webm/i.test(mime) || mm.indexOf("webm") !== -1 ? "webm" : "mp4"; }

    // Signed URLs rotate every few seconds; key the item on itag (+ mime
    // family) so a refreshed signature updates the existing card instead
    // of spawning a duplicate.
    const id = hashStr("yt:" + (itag || fullUrl) + ":" + (mime || tag));
    pruneYtStreams(id, tag);
    ytStreamSeen.set(fullUrl, id);
    const qs = fullUrl.slice(fullUrl.indexOf("?") + 1);
    const pv = (k2) => { const m2 = qs.match(new RegExp("[?&]" + k2 + "=([^&]*)")); return m2 ? m2[1].slice(0, 90) : ""; };
    // v1.1.9: ext moved ABOVE the capture diag — v1.1.5's T6 patch added
    // `ext` to the diag while `const ext` sat nine lines below it, so every
    // addYtStreamUrl call threw ReferenceError (TDZ) and killed all ytStream
    // card creation (diag #5+ showed items=[blob] forever; yt-stream-capture
    // never once fired; git blame: diag line 31629f6 vs const a36f32f).
    const ext = kind === "webm" ? "webm" : (tag === "AUD" ? "m4a" : "mp4");
    diag("yt-stream-capture", {
      url: redactUrl(fullUrl), itag, tag, hasSig, mime: mime.slice(0, 24), kind, ext,
      session: (meta.session || ytLastSession) ? "Y" : "N",
      expire: pv("expire"), sq: pv("sq"), range: pv("range"),
      pot: pv("pot") ? "Y" : "", otf: pv("otf") ? "Y" : "", gir: pv("gir") ? "Y" : "",
      keepalive: pv("keepalive") ? "Y" : "", clen: pv("clen"),
      sparams: pv("sparams"), lsparams: pv("lsparams"),
      c: pv("c"), met: pv("met"), mv: pv("mv")
    });
    const title = ytMeta.title || document.title || "YouTube";
    const existing = items.find((i) => i.id === id);
    if (existing) {
      existing.url = fullUrl;
      if (meta.session) existing.session = meta.session;
      existing.pool = existing.pool || [];
      if (existing.pool.indexOf(fullUrl) === -1) existing.pool.push(fullUrl);
      existing.tag = tag; existing.label = label; existing.kind = kind; existing.ext = ext;
      existing.itag = itag;
      existing.mime = mime;
      existing.title = title; existing.duration = ytMeta.duration || existing.duration;
      if (opts.solved) existing.sigSolved = true;
    } else {
      items.unshift({
        id, url: fullUrl, pool: [fullUrl], yt: true, ytStream: true, sigSolved: !!opts.solved,
        tag, label, kind, ext, itag, mime, session: meta.session || ytLastSession,
        title, duration: ytMeta.duration || 0, thumb: captureYtThumb(),
        source: "youtube", quality: "auto", format: null, added: Date.now()
      });
      if (items.length > MAX_ITEMS) items.length = MAX_ITEMS;
    }
    if (open) render();
  }

  // ---------- generic captured media (full-download regardless of buffer) ----------
  const netUrlSeen = {};
  function segmentGroupKey(url) {
    try {
      const u = new URL(url);
      let p = u.pathname;
      p = p.replace(/\/[^\/]*$/, "/");
      return u.origin + p;
    } catch (e) { return url; }
  }
  function segIndex(url) {
    const m = String(url).match(/(\d+)(?=\.[a-z0-9]+(\?|#|$))/i) || String(url).match(/\/(\d+)(?=[^\/]*$)/);
    return m ? parseInt(m[1], 10) : null;
  }
  function addCapturedUrl(url) {
    if (!url || netUrlSeen[url]) return;
    netUrlSeen[url] = true;
    const kind = guessKind(url);
    if (kind === "hls" || kind === "mp4" || kind === "webm" || kind === "ogg") {
      diag("net-capture", { url: redactUrl(url), kind });
    }
    if (kind === "hls") {
      makeItem(url, null, "network");
      const it = items.find((i) => i.url === url);
      if (it) { it.tag = "HLS"; it.label = "整片清單"; it.fullHint = true; }
      if (open) render();
      return;
    }
    if (kind === "mp4" || kind === "webm" || kind === "ogg") {
      makeItem(url, null, "network");
      const it = items.find((i) => i.url === url);
      if (it) { it.tag = "FULL"; it.label = "整片直連"; }
      if (open) render();
      return;
    }
    if (kind === "ts" || kind === "m4s") {
      const gk = segmentGroupKey(url);
      const idx = segIndex(url);
      let grp = items.find((i) => i.segGroup === gk);
      if (!grp) {
        const vid = document.querySelector("video");
        grp = {
          id: hashStr(gk + "-segs"), url, kind, segGroup: gk, segments: {}, segCount: 0,
          el: vid, source: "network-segments", title: mediaTitle(vid, url),
          duration: vid && isFinite(vid.duration) ? vid.duration : 0,
          thumb: vid ? captureThumb(vid) : null, variants: null, quality: "auto",
          format: null, added: Date.now(), sampleUrl: url, tag: "SEG", label: "片段群組(自動補齊)"
        };
        if (vid && vid.videoWidth && vid.videoHeight) grp.res = vid.videoWidth + "x" + vid.videoHeight;
        items.unshift(grp);
        if (items.length > MAX_ITEMS) items.length = MAX_ITEMS;
      }
      const key = idx != null ? String(idx) : url;
      if (!grp.segments[key]) { grp.segments[key] = url; grp.segCount = Object.keys(grp.segments).length; }
      if (open) render();
    }
  }

  function rescan() {
    scanDom();
    scanNetwork();
    refreshYtMeta();
    render();
  }

  async function fetchUrl(url) {
    const r = await sendBg({ type: "vdl:fetch-url", url, referer: location.href.split(/[?#]/)[0] });
    if (!r || !r.result) return { ok: false, error: r && r.error };
    return r.result;
  }

  function bufToB64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = "";
    const CH = 0x8000;
    for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
    return btoa(bin);
  }
  async function fetchRangeDirect(url, start, end, signal) {
    // credentials omit: googlevideo echoes ACAO for the page origin and does
    // not need cookies; omitting keeps the request cookie-free (PII hygiene).
    const res = await fetch(url, { headers: { Range: "bytes=" + start + "-" + end }, credentials: "omit", cache: "no-store", signal });
    let total = null;
    const cr = res.headers.get("content-range");
    if (cr) {
      const m = /bytes\s+(\d+)-(\d+)\/(\d+)/.exec(cr) || /bytes \*\/(\d+)/.exec(cr);
      if (m) total = parseInt(m[3] || m[1], 10);
    }
    if (!res.ok) return { ok: false, status: res.status, total, error: "HTTP " + res.status };
    const buf = await res.arrayBuffer();
    return { ok: true, base64: bufToB64(buf), bytes: buf.byteLength, total: total != null ? total : buf.byteLength };
  }
  async function fetchRange(url, start, end) {
    const r = await sendBg({ type: "vdl:fetch-range", url, referer: location.href.split(/[?#]/)[0], start, end });
    if (r && r.result && r.result.ok) return r.result;
    const swErr = (r && r.result && (r.result.error || ("HTTP " + r.result.status))) || (r && r.error) || "unknown SW error";
    // SW fetch runs under the extension origin; googlevideo CORS often
    // rejects it ("Failed to fetch"). Retry from the page context, which
    // is the origin YouTube's own player fetches succeed from.
    try {
      const d = await fetchRangeDirect(url, start, end);
      if (d.ok) return d;
      return { ok: false, error: swErr + " | direct: " + (d.error || "failed") };
    } catch (e) {
      return { ok: false, error: swErr + " | direct: " + String(e && e.message || e) };
    }
  }

  // ---- YouTube stream download: strategy ladder ----
  // Verified against googlevideo 2026-12 (Node probes):
  //   * `range` is NOT part of sparams -> overriding it never breaks the sig
  //   * Range header -> 206 + content-range total; OPTIONS preflight allows Range
  //   * `range=` query -> 200 exact slice; start >= EOF -> HTTP 400
  //   * unsigned/expired URL -> 403 with no CORS headers -> surfaces as
  //     "Failed to fetch" (the old VID-card failure mode)
  //   * Content-Range is NOT in Access-Control-Expose-Headers, so page-context
  //     reads can come back empty -> walk forward until a 400 instead
  function ytMagicOk(b, contentType) {
    if (!b || b.length < 512) return false;
    const tag = String.fromCharCode(b[4], b[5], b[6], b[7]);
    if (["ftyp", "moov", "moof", "mdat", "styp", "sidx", "free", "skip", "wide"].indexOf(tag) !== -1) return true;
    if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return true; // webm/matroska
    if (b[0] === 0x47 && b.length > 188 && b[188] === 0x47) return true; // mpeg-ts
    if (String.fromCharCode(b[0], b[1], b[2], b[3]) === "OggS") return true;
    if (/video\/|audio\/|mp2t|octet-stream/.test(contentType || "")) return true;
    return false;
  }
  function ytStripParams(u, drop) {
    // String-level param removal: every other param keeps its raw encoding
    // byte-for-byte (URLSearchParams re-serializes the whole query).
    const qi = u.indexOf("?");
    if (qi < 0) return u;
    const parts = u.slice(qi + 1).split("&").filter((p) => drop.indexOf(p.split("=")[0]) === -1);
    return u.slice(0, qi + 1) + parts.join("&");
  }
  function ytRangeHeaderUrl(u) {
    return ytStripParams(u, ["range", "sq"]);
  }
  function ytRangeQueryUrl(u, start, end) {
    const base = ytStripParams(u, ["range", "sq"]);
    return base + (base.indexOf("?") === -1 ? "?" : "&") + "range=" + start + "-" + end;
  }
  function ytPageHeaders(session, range) {
    const h = {};
    if (range) h.Range = range;
    if (session) h["X-Playback-Session-Id"] = session;
    return h;
  }
  async function ytReadBody(res) {
    const buf = await res.arrayBuffer();
    return { bytes: new Uint8Array(buf), ct: res.headers.get("content-type") || "", cr: res.headers.get("content-range") || "" };
  }
  function ytTotalFromCR(cr) {
    const m = /bytes\s+\d+-\d+\/(\d+)/.exec(cr || "") || /bytes \*\/(\d+)/.exec(cr || "");
    return m ? (parseInt(m[1], 10) || 0) : 0;
  }
  function ytSwRange(seed, start, end, session) {
    return sendBg({ type: "vdl:fetch-range", url: ytRangeHeaderUrl(seed), referer: location.href.split(/[?#]/)[0], start, end, session: session || "" });
  }
  function ytSwResult(r) {
    const rr = r && r.result;
    if (!rr || !rr.ok) {
      let msg = (rr && (rr.error || (rr.status ? "HTTP " + rr.status : null))) || (r && r.error) || "sw fetch failed";
      if (rr && rr.errorBody) msg += " | body=" + rr.errorBody;
      throw new Error(msg);
    }
    return rr;
  }

  // One probe request against a seed; returns {bytes,total,ct} or throws.
  async function ytProbe(seed, strat, signal, session) {
    if (strat === "sw") {
      const rr = ytSwResult(await ytSwRange(seed, 0, YT_STREAM_CHUNK - 1, session));
      const bytes = b64ToBytes(rr.base64);
      if (!ytMagicOk(bytes, rr.contentType)) throw new Error("probe not media (sw, " + bytes.length + "B)");
      return { bytes, total: rr.total || 0, ct: rr.contentType || "" };
    }
    if (strat === "page") {
      const res = await fetch(ytRangeHeaderUrl(seed), { headers: ytPageHeaders(session, "bytes=0-" + (YT_STREAM_CHUNK - 1)), credentials: "omit", cache: "no-store", signal });
      if (!res.ok) throw new Error("page range HTTP " + res.status);
      const { bytes, ct, cr } = await ytReadBody(res);
      if (!ytMagicOk(bytes, ct)) throw new Error("probe not media (page)");
      return { bytes, total: ytTotalFromCR(cr), ct };
    }
    // query-range: only the (pre-flighted, ACARH-allowed) session header
    const res = await fetch(ytRangeQueryUrl(seed, 0, YT_STREAM_CHUNK - 1), { headers: ytPageHeaders(session), credentials: "omit", cache: "no-store", signal });
    if (!res.ok) throw new Error("query range HTTP " + res.status);
    const { bytes, ct } = await ytReadBody(res);
    if (!bytes.length) throw new Error("query range empty");
    if (!ytMagicOk(bytes, ct)) throw new Error("probe not media (query)");
    return { bytes, total: 0, ct };
  }

  async function ytChunk(seed, strat, start, end, signal, session) {
    if (strat === "sw") {
      const rr = ytSwResult(await ytSwRange(seed, start, end, session));
      const bytes = b64ToBytes(rr.base64);
      if (!bytes.length) throw new Error("chunk empty (sw)");
      return bytes;
    }
    const url = strat === "query" ? ytRangeQueryUrl(seed, start, end) : ytRangeHeaderUrl(seed);
    const init = strat === "query"
      ? { headers: ytPageHeaders(session), credentials: "omit", cache: "no-store", signal }
      : { headers: ytPageHeaders(session, "bytes=" + start + "-" + end), credentials: "omit", cache: "no-store", signal };
    const res = await fetch(url, init);
    if (!res.ok) throw new Error("chunk HTTP " + res.status);
    const { bytes } = await ytReadBody(res);
    if (!bytes.length) throw new Error("chunk empty");
    return bytes;
  }

  async function fetchYtStreamBytes(item, signal, onProgress) {
    const seeds = ytSeedOrder(item);
    if (!seeds.length) throw new Error("尚未攔截到 YT 串流網址（先播放影片幾秒再試）");
    const knownTotal = ytContentLength(item.itag);
    const session = item.session || ytLastSession || "";
    const errors = [];
    for (const seed of seeds) {
      for (const strat of ["sw", "page", "query"]) {
        throwIfAborted(signal);
        let probe;
        try {
          probe = await ytProbe(seed, strat, signal, session);
        } catch (e) {
          if (e.name === "AbortError") throw e;
          errors.push(strat + ": " + (e.message || e));
          diag("yt-stream-probe-failed", { strat, seed: redactUrl(seed), sess: session ? "Y" : "N", error: String(e.message || e) });
          continue;
        }
        try {
          let total = probe.total || knownTotal || 0;
          const parts = [probe.bytes];
          let done = probe.bytes.length;
          onProgress && onProgress(done, total);
          if (total && done < total) {
            // Known size: fetch the remaining ranges with limited parallelism.
            const ranges = [];
            for (let s = done; s < total; s += YT_STREAM_CHUNK) ranges.push([s, Math.min(total - 1, s + YT_STREAM_CHUNK - 1)]);
            const rest = await mapPool(ranges, YT_PARALLEL, async ([s, e]) => {
              throwIfAborted(signal);
              return ytChunk(seed, strat, s, e, signal, session);
            });
            for (const b of rest) { parts.push(b); done += b.length; }
            onProgress && onProgress(done, total);
          } else if (!total) {
            // Unknown size (content-range not exposed): walk forward until a
            // short read or HTTP 400 (start >= EOF) ends the file.
            let s = done;
            for (;;) {
              throwIfAborted(signal);
              if (s >= 4294967296) break;
              let bytes;
              try {
                bytes = await ytChunk(seed, "query", s, s + YT_STREAM_CHUNK - 1, signal, session);
              } catch (e) {
                if (e.name === "AbortError") throw e;
                if (/HTTP 400/.test(String(e.message || e))) break; // start >= EOF
                throw e;
              }
              parts.push(bytes);
              const shortRead = bytes.length < YT_STREAM_CHUNK;
              done += bytes.length;
              onProgress && onProgress(done, 0);
              if (shortRead) break;
              s += YT_STREAM_CHUNK;
            }
            total = done;
          }
          const out = new Uint8Array(done);
          let off = 0;
          for (const p of parts) {
            if (off + p.length > out.length) throw new Error("chunk overflow");
            out.set(p, off);
            off += p.length;
          }
          if (off !== done) throw new Error("short read");
          diag("yt-stream-fetched", { bytes: done, via: strat, total });
          return { bytes: out, total: done, via: strat };
        } catch (e) {
          if (e.name === "AbortError") throw e;
          errors.push(strat + "/chunks: " + (e.message || e));
          diag("yt-stream-chunks-failed", { strat, seed: redactUrl(seed), sess: session ? "Y" : "N", error: String(e.message || e) });
        }
      }
    }
    throw new Error("YT 下載失敗（" + seeds.length + " 個候選網址 × 3 策略, session:" + (session ? "Y" : "N") + "）：" + errors.slice(0, 4).join(" | "));
  }

  function parseAttrs(s) {
    const attrs = {};
    const re = /([A-Z0-9_-]+)=("([^"]*)"|[^,]*)/g;
    let m;
    while ((m = re.exec(s))) attrs[m[1]] = m[3] !== undefined ? m[3] : (m[2] || "").trim();
    return attrs;
  }

  function parseM3U8(text, baseUrl) {
    const lines = text.split(/\r?\n/);
    const out = { isMaster: false, variants: [], segments: [], inits: [], key: null, mediaSeq: 0 };
    for (let i = 0; i < lines.length; i++) {
      const line = (lines[i] || "").trim();
      if (!line) continue;
      if (line.startsWith("#EXT-X-STREAM-INF:")) {
        out.isMaster = true;
        const attrs = parseAttrs(line.slice("#EXT-X-STREAM-INF:".length));
        const nxt = (lines[i + 1] || "").trim();
        const uri = nxt && !nxt.startsWith("#") ? nxt : "";
        out.variants.push({ attrs, uri: uri ? resolveUrl(baseUrl, uri) : null });
      } else if (line.startsWith("#EXT-X-MEDIA-SEQUENCE:")) {
        out.mediaSeq = parseInt(line.slice("#EXT-X-MEDIA-SEQUENCE:".length), 10) || 0;
      } else if (line.startsWith("#EXT-X-KEY:")) {
        const attrs = parseAttrs(line.slice("#EXT-X-KEY:".length));
        if (attrs.METHOD && attrs.METHOD !== "NONE" && attrs.URI) {
          out.key = { method: attrs.METHOD, uri: resolveUrl(baseUrl, attrs.URI), iv: attrs.IV };
        } else if (attrs.METHOD === "NONE") out.key = null;
      } else if (line.startsWith("#EXT-X-MAP:")) {
        const attrs = parseAttrs(line.slice("#EXT-X-MAP:".length));
        if (attrs.URI) out.inits.push(resolveUrl(baseUrl, attrs.URI));
      } else if (line.startsWith("#EXTINF:")) {
        out._inf = parseFloat(line.slice("#EXTINF:".length).split(",")[0]) || 0;
      } else if (!line.startsWith("#")) {
        if (!out.isMaster) out.segments.push({ uri: resolveUrl(baseUrl, line), duration: out._inf || 0, key: out.key });
      }
    }
    return out;
  }

  async function aesDecrypt(data, keyBytes, ivHex) {
    const sub = (self.crypto || self.msCrypto) && (self.crypto || self.msCrypto).subtle;
    if (!sub) return data;
    const iv = ivHex ? hexToBytes(ivHex) : new Uint8Array(16);
    const key = await sub.importKey("raw", keyBytes, { name: "AES-CBC" }, false, ["decrypt"]);
    const out = await sub.decrypt({ name: "AES-CBC", iv: iv.buffer }, key, data);
    return new Uint8Array(out);
  }

  async function fetchBytes(url) {
    const r = await fetchUrl(url);
    if (!r.ok) throw new Error("fetch failed: " + (r.error || ("HTTP " + r.status)));
    return b64ToBytes(r.base64);
  }

  function variantLabel(v, i) {
    const a = v.attrs || {};
    const res = a.RESOLUTION ? a.RESOLUTION.split("x")[1] : null;
    const bw = parseInt(a.BANDWIDTH, 10);
    let s = res ? res + "p" : (bw ? Math.round(bw / 1000) + "kbps" : "variant");
    if (a.CODECS) s += " · " + a.CODECS.split(",")[0];
    return s;
  }

  async function loadHls(item, quality) {
    let master = await fetchBytes(item.url);
    let playlist = parseM3U8(bytesToText(master), item.url);
    if (playlist.isMaster) {
      const idx = quality === "auto" || quality == null ? bestVariantIndex(playlist.variants) : quality;
      const v = playlist.variants[idx];
      if (!v || !v.uri) throw new Error("no playable variant");
      const variantBytes = await fetchBytes(v.uri);
      playlist = parseM3U8(bytesToText(variantBytes), v.uri);
    }
    return playlist;
  }

  function bestVariantIndex(variants) {
    let best = 0, bestBw = -1;
    variants.forEach((v, i) => {
      const bw = parseInt((v.attrs || {}).BANDWIDTH, 10) || 0;
      if (bw > bestBw) { bestBw = bw; best = i; }
    });
    return best;
  }

  // ---- TS timestamp rewrite: many HLS origins reset PTS/DTS/PCR per segment;
  // concatenating as-is makes players (esp. QuickTime) report only the first
  // segment's duration. Shift every timestamp by the cumulative playlist
  // duration so the merged file has one continuous timeline.
  const TS_PCR_HZ = 90000;
  function readTsTs(bytes, off) {
    // 33-bit timestamp at off (5 bytes) -> integer ticks (90kHz). JS bitwise
    // ops are 32-bit, so assemble with exact double multiplication instead.
    if (off + 5 > bytes.length) return null;
    const top = (bytes[off] & 0x0e) >> 1;        // bits 32..30
    const mid1 = bytes[off + 1];                  // bits 29..22
    const mid2 = (bytes[off + 2] & 0xfe) >> 1;    // bits 21..15
    const mid3 = bytes[off + 3];                  // bits 14..7
    const low = (bytes[off + 4] & 0xfe) >> 1;     // bits 6..0
    return top * 1073741824 + mid1 * 4194304 + mid2 * 32768 + mid3 * 128 + low;
  }
  function writeTsTs(bytes, off, val) {
    const v = Math.floor(val) % 8589934592;       // modulo 2^33
    const prefix = (bytes[off] >> 4) & 0x7;
    bytes[off] = (prefix << 4) | ((Math.floor(v / 1073741824) % 8) << 1) | 1;
    bytes[off + 1] = Math.floor(v / 4194304) % 256;
    bytes[off + 2] = ((Math.floor(v / 32768) % 128) << 1) | 1;
    bytes[off + 3] = Math.floor(v / 128) % 256;
    bytes[off + 4] = ((v % 128) << 1) | 1;
  }
  function firstPesPts(bytes) {
    // v1.1.15: first PES timestamp (90kHz ticks) of a segment, null if none.
    // Used by the continuity gate in downloadHls — see there.
    for (let p = 0; p + 188 <= bytes.length; p += 188) {
      if (bytes[p] !== 0x47) continue;
      if (!(bytes[p + 1] & 0x40)) continue; // PUSI packets only
      const afc = (bytes[p + 3] >> 4) & 3;
      if (afc !== 1 && afc !== 3) continue;
      const off = p + 4 + (afc === 3 ? 1 + bytes[p + 4] : 0);
      if (off + 14 > p + 188) continue;
      if (bytes[off] !== 0 || bytes[off + 1] !== 0 || bytes[off + 2] !== 1) continue;
      const flags = bytes[off + 7] || 0;
      if (flags & 0x80) {
        const pts = readTsTs(bytes, off + 9);
        if (pts != null) return pts;
      }
    }
    return null;
  }
  function shiftTsTimestamps(bytes, deltaTicks) {
    // deltaTicks: 90kHz ticks to add to PTS/DTS/PCR of every packet.
    if (!deltaTicks) return bytes;
    const out = new Uint8Array(bytes);
    for (let p = 0; p + 188 <= out.length; p += 188) {
      if (out[p] !== 0x47) continue;
      const afc = (out[p + 3] >> 4) & 0x3;
      if (afc === 0) continue;
      let off = p + 4;
      if (afc === 2 || afc === 3) {
        const afl = out[off];
        if (afl >= 7 && (out[off + 1] & 0x10)) {
          // PCR: 6 bytes = 33-bit base (90kHz) + 6 reserved + 9-bit ext (27MHz).
          // Reuse the PTS codec for the base (same bit layout), keep ext unchanged:
          // byte0 of the 5-byte group carries no prefix here, so build via temp.
          const pcr = out.subarray(off + 2, off + 8);
          const base = readTsTs(pcr, 0);
          if (base != null) {
            const tmp = new Uint8Array(5);
            tmp.set(pcr.subarray(0, 5));
            writeTsTs(tmp, 0, base + deltaTicks);
            out.set(tmp, off + 2);
          }
        }
        off += 1 + afl;
      }
      if (afc === 1 || afc === 3) {
        // v1.1.15: PUSI gate + strict bounds. A mid-PES packet whose payload
        // happens to start with an Annex-B start code (00 00 01 — common for
        // H.264 NAL boundaries) used to be mistaken for a PES header: flags
        // came from NAL payload and 5-10 video bytes got rewritten as
        // PTS/DTS → corrupted NALs (repro: 1 FP per ~6 kantv segments; AAC
        // has no start codes → audio survived, video died).
        if (!(out[p + 1] & 0x40)) continue;
        if (off + 9 > p + 188) continue;
        if (out[off] !== 0 || out[off + 1] !== 0 || out[off + 2] !== 1) continue;
        const flags = out[off + 7] || 0;
        const hasPts = flags & 0x80, hasDts = flags & 0x40;
        if (off + 9 + (hasPts ? 5 : 0) + (hasDts ? 5 : 0) > p + 188) continue;
        let hdr = off + 9;
        if (hasPts) {
          const pts = readTsTs(out, hdr);
          if (pts != null) writeTsTs(out, hdr, pts + deltaTicks);
          hdr += 5;
        }
        if (hasDts) {
          const dts = readTsTs(out, hdr);
          if (dts != null) writeTsTs(out, hdr, dts + deltaTicks);
        }
      }
    }
    return out;
  }

  function throwIfAborted(signal) {
    if (signal && signal.aborted) {
      const e = new Error("已取消下載");
      e.name = "AbortError";
      throw e;
    }
  }

  function abortRace(signal) {
    return new Promise((_, rej) => {
      if (signal && signal.aborted) {
        const e = new Error("已取消下載");
        e.name = "AbortError";
        rej(e);
        return;
      }
      if (!signal) return;
      signal.addEventListener("abort", () => {
        const e = new Error("已取消下載");
        e.name = "AbortError";
        rej(e);
      }, { once: true });
    });
  }

  // ---- X2' post-patch (Task 2): flat-moof fMP4 (mux.js remux output or raw
  // init+segment concat) -> progressive MP4: stbl backfilled from trun tables,
  // moof/mvex dropped, mdat payloads kept. Offline-proven byte-identical to the
  // Python authority (stblfill.py) on the 659 MB kantv capture (sha256
  // f47f5e05...). Any failure -> diag + original blob: never worse than no patch.
  async function x2Post(blob, tag) {
    try {
      if (typeof X2Patch !== "function") throw new Error("X2Patch not loaded");
      const t0 = Date.now();
      const src = new Uint8Array(await blob.arrayBuffer());
      const out = X2Patch(src);
      diag("x2-post", { tag, inBytes: src.length, outBytes: out.length, ms: Date.now() - t0 });
      return new Blob([out], { type: "video/mp4" });
    } catch (e) {
      diag("x2-post-fail", { tag, error: String((e && e.message) || e) });
      return blob;
    }
  }

  async function downloadHls(item, quality, onProgress, signal) {
    throwIfAborted(signal);
    const playlist = await Promise.race([loadHls(item, quality), abortRace(signal)]);
    throwIfAborted(signal);
    diag("hls-loaded", { url: redactUrl(item.url), isMaster: playlist.isMaster, segments: playlist.segments.length, mediaSeq: playlist.mediaSeq || 0, keyMethod: playlist.key ? playlist.key.method : null, hasIv: !!(playlist.key && playlist.key.iv) });
    if (!playlist.segments.length) throw new Error("no segments found");
    const first = playlist.segments[0].uri.split(/[?#]/)[0].toLowerCase();
    const isTs = first.endsWith(".ts");
    const mime = isTs ? "video/mp2t" : "video/mp4";
    const ext = isTs ? "ts" : "mp4";

    const parts = [];
    for (const init of playlist.inits) parts.push(await fetchBytes(init));

    const keyCache = {};
    async function getKey(seg) {
      if (!seg.key || seg.key.method !== "AES-128") return null;
      if (!keyCache[seg.key.uri]) keyCache[seg.key.uri] = await fetchBytes(seg.key.uri);
      return { key: keyCache[seg.key.uri], iv: seg.key.iv };
    }

    const segs = playlist.segments;
    const n = segs.length;
    // Stream to disk when available (avoids holding the whole file + base64
    // round-trips in memory); otherwise accumulate parts in order.
    let fileHandle = null, writer = null, totalBytes = 0;
    try {
      if (window.showSaveFilePicker) {
        fileHandle = await window.showSaveFilePicker({ suggestedName: (item.title || "video").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120) + "." + ext });
        writer = await fileHandle.createWritable();
        diag("hls-file-writer", { ok: true });
      }
    } catch (e) {
      diag("hls-file-writer", { ok: false, error: String(e && e.message || e) });
      fileHandle = null; writer = null;
    }
    const segParts = new Array(n);
    let doneCount = 0;
    let tsOffsetTicks = 0;
    // v1.1.16: same per-segment rebase as the blob path below (FSA writer
    // branch — dead in the ISOLATED world, showSaveFilePicker falsy, but
    // kept correct so both paths share one timeline strategy).
    let rebaseAnchor = null, rebaseExpected = 0;
    const applyTsShift = (bytes, seg) => {
      if (!isTs) return bytes;
      const pts = firstPesPts(bytes);
      if (rebaseAnchor == null) {
        rebaseAnchor = pts;
        if (pts != null) rebaseExpected = pts;
      } else if (rebaseAnchor != null && pts != null && pts !== rebaseExpected) {
        bytes = shiftTsTimestamps(bytes, rebaseExpected - pts);
      }
      rebaseExpected += Math.round(((seg && seg.duration) || 0) * TS_PCR_HZ);
      tsOffsetTicks = rebaseExpected;
      return bytes;
    };
    try {
      if (writer) {
        // Sequential fetch+write keeps playlist order on disk.
        for (let i = 0; i < n; i++) {
          throwIfAborted(signal);
          const seg = segs[i];
          let bytes = await fetchBytes(seg.uri);
          const k = await getKey(seg);
          if (k) bytes = await aesDecrypt(bytes, k.key, k.iv);
          bytes = applyTsShift(bytes, seg);
          await writer.write(bytes);
          totalBytes += bytes.byteLength;
          onProgress(++doneCount, n);
          if (doneCount % 100 === 0) diag("hls-progress", { done: doneCount, total: n, bytes: totalBytes });
        }
        await writer.close();
        diag("hls-stream-saved", { segments: n, bytes: totalBytes, ext, tsOffsetTicks });
        return { blob: null, ext, mime, bytes: totalBytes, streamed: true };
      }
      await mapPool(segs, 4, async (seg, i) => {
        throwIfAborted(signal);
        let bytes = await fetchBytes(seg.uri);
        const k = await getKey(seg);
        if (k) bytes = await aesDecrypt(bytes, k.key, k.iv);
        segParts[i] = bytes;
        totalBytes += bytes.byteLength;
        onProgress(++doneCount, n);
        if (doneCount % 100 === 0) diag("hls-progress", { done: doneCount, total: n, bytes: totalBytes });
      });
      // Blob fallback: timeline repair in playlist order after ordered fetch.
      // v1.1.16 per-segment REBASE (replaces v1.1.15's continuity gate and
      // the original cumulative shift): expected_k = pts_0 + Σ EXTINF[0..k-1];
      // off_k = expected_k − firstPesPts_k; seg0 anchors. Continuous windows
      // → off≈0 (no double offset); DISCONTINUITY re-bases get pushed back
      // onto the playlist timeline. Diag #15: kantv is a multi-source rip —
      // 654/778 segments sit in windows re-based by −499.93s / −16.47s / …;
      // mux.js has NO discontinuity handling, so raw (or cumulatively
      // shifted) input explodes the mp4 video timeline (143,182s = 46×,
      // DTS plateau → player shows sound only). Offline-verified: rebase →
      // video 3112.325s ≡ audio 3112.574s, 24.1fps, frames at 10/1500/3000s.
      if (isTs) {
        let anchor = null, expected = 0, rebased = 0;
        for (let i = 0; i < n; i++) {
          const pts = segParts[i] ? firstPesPts(segParts[i]) : null;
          if (i === 0) {
            anchor = pts;
            expected = pts != null ? pts : 0;
          } else {
            expected += Math.round(((segs[i - 1] && segs[i - 1].duration) || 0) * TS_PCR_HZ);
            if (anchor != null && pts != null && pts !== expected) {
              segParts[i] = shiftTsTimestamps(segParts[i], expected - pts);
              rebased++;
            }
          }
        }
        tsOffsetTicks = expected;
        diag("hls-rebase", { segments: n, rebased, anchorS: anchor != null ? Math.round(anchor / TS_PCR_HZ * 1000) / 1000 : null });
      }
    } catch (e) {
      if (writer) { try { await writer.abort(); } catch (_) {} }
      throw e;
    }
    // v1.1.13: TS → MP4 remux in the browser (mux.js Transmuxer, Apache-2.0,
    // vendor/mux.min.js). Diag #13 (kantv.app) saved a 683 MB .ts — valid,
    // but mp4 is the container people actually want. Push the ordered
    // (already ts-shifted) segments through the transmuxer; mux.js 7 emits
    // "combined" data events carrying initSegment + fragment data — init
    // must precede the fragments or ffprobe chokes ("no tfhd was found").
    // Any failure falls back to the plain .ts blob below.
    if (isTs && window.muxjs && window.muxjs.mp4 && window.muxjs.mp4.Transmuxer) {
      try {
        const t0 = Date.now();
        const tr = new window.muxjs.mp4.Transmuxer();
        const chunks = [];
        let initDone = false;
        tr.on("data", (seg) => {
          if (seg && seg.initSegment && !initDone) { chunks.push(seg.initSegment); initDone = true; }
          if (seg && seg.data) chunks.push(seg.data);
        });
        for (let i = 0; i < n; i++) tr.push(segParts[i] instanceof Uint8Array ? segParts[i] : new Uint8Array(segParts[i]));
        tr.flush();
        if (initDone && chunks.length > 1) {
          const mp4 = await x2Post(new Blob(chunks, { type: "video/mp4" }), "remux");
          diag("hls-remux", { segments: n, tsBytes: totalBytes, mp4Bytes: mp4.size, ms: Date.now() - t0 });
          return { blob: mp4, ext: "mp4", mime: "video/mp4", bytes: mp4.size };
        }
        diag("hls-remux-empty", { segments: n, chunks: chunks.length });
      } catch (e) {
        diag("hls-remux-fail", { error: String((e && e.message) || e) });
      }
    }
    for (let i = 0; i < n; i++) {
      if (!segParts[i]) throw new Error("segment " + (i + 1) + " / " + n + " 下載失敗");
      parts.push(segParts[i]);
    }
    let blob = new Blob(parts, { type: mime });
    if (ext === "mp4") blob = await x2Post(blob, "raw"); // fMP4 raw concat -> progressive (X2')
    diag("hls-blob-ready", { segments: n, bytes: blob.size });
    return { blob, ext, mime, bytes: blob.size };
  }

  async function mapPool(list, limit, fn) {
    const results = new Array(list.length);
    let idx = 0;
    async function worker() {
      for (;;) {
        const i = idx++;
        if (i >= list.length) break;
        results[i] = await fn(list[i], i);
      }
    }
    const workers = [];
    for (let i = 0; i < Math.min(limit, list.length); i++) workers.push(worker());
    await Promise.all(workers);
    return results;
  }

  function baseName(item) {
    let base = settings.filenameStyle === "url"
      ? (item.url.split("/").pop() || "video")
      : item.title;
    base = base.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 160);
    return base || "video";
  }
  function buildFilename(item, ext) {
    return baseName(item) + "." + ext;
  }

  // ---- Task 4: output verification gate (v1.1.19) ----
  // Every MP4-family save runs verifyMp4 (verify.js) before it lands.
  // tier "fail" blocks the save - a verification failure must not count as
  // success (rule #7); "warn" saves with a notice; a crash inside the gate
  // never blocks (rule #5: never worse than no gate).
  async function verifyGate(blob, filename, tag, expectVideo) {
    if (!/\.(mp4|m4v|m4a)$/i.test(filename)) {
      diag("verify-skip", { tag: tag, file: filename, why: "non-mp4 container" });
      return { blocked: false, tier: "skip", reasons: [] };
    }
    try {
      const rep = verifyMp4(new Uint8Array(await blob.arrayBuffer()), { expectVideo: expectVideo !== false });
      diag("verify", { tag: tag, file: filename, bytes: blob.size, tier: rep.tier, reasons: rep.reasons, info: rep.info });
      return { blocked: rep.tier === "fail", tier: rep.tier, reasons: rep.reasons };
    } catch (e) {
      diag("verify-crash", { tag: tag, file: filename, error: String((e && e.message) || e) });
      return { blocked: false, tier: "warn", reasons: [] };
    }
  }

  function saveBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function requestMse(timeout) {
    return new Promise((resolve) => {
      const id = "vdl" + Math.random().toString(36).slice(2);
      let done = false;
      const timer = setTimeout(() => finish({ buffers: [], mimes: [], forensics: [], stats: null }), timeout || 2500);
      function handler(ev) {
        if (ev.data && ev.data.type === "vdl:mse-data" && ev.data.id === id) {
          // main-hook posts merged.buffer (raw ArrayBuffer, transferred).
          // Every consumer downstream (trackKind/findBox/mux/Blob naming)
          // indexes bytes — wrap at the boundary or all of them see
          // undefined. diag #6: four identical {moov:false,brands:""} lines
          // because trackKind never saw a single byte.
          const bufs = (ev.data.buffers || []).map((b) => (b instanceof Uint8Array ? b : new Uint8Array(b)));
          finish({ buffers: bufs, mimes: ev.data.mimes || [], forensics: ev.data.forensics || [], stats: ev.data.stats || null });
        }
      }
      function finish(res) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        window.removeEventListener("message", handler);
        try {
          console.info("[VDL] mse-get response: buffers=" + (res.buffers ? res.buffers.length : 0) + " stats=" + JSON.stringify(res.stats));
        } catch (e) {}
        resolve(res);
      }
      window.addEventListener("message", handler);
      try {
        window.postMessage({ type: "vdl:mse-get", id }, "*");
      } catch (e) {
        finish({ buffers: [], mimes: [], forensics: [], stats: null });
      }
    });
  }

  async function collectFullMse(item, signal, onProgress) {
    // No playback: just fetch whatever the page already buffered via MSE.
    // Do not seek/play; the video clock is left untouched.
    const res = await requestMse(1200);
    if (res && res.stats) {
      try {
        const v = (item && item.el) || document.querySelector("video");
        if (v) { try { res.stats.bufferedEnd = v.currentTime; } catch (e) {} }
      } catch (e) {}
    }
    diag("mse-collect-done", { bufferedEnd: res && res.stats ? res.stats.bufferedEnd : null, totalBytes: res && res.stats ? res.stats.totalBytes : null });
    const f = (res && res.forensics) || [];
    if (f.length) {
      diag("mse-forensics", { f: f.map((x) => [x.mime || "?", x.chunks, x.total, x.ftyp ? "ftyp" : "-", x.moov ? "moov" : "-", String(x.head || "").slice(0, 32)].join("|")).join(" ;; ") });
    }
    return res;
  }

  function findBox(bytes, type) {
    // Chain-walk the ISO-BMFF box tree from offset 0 first. The old
    // pattern-scan broke on the first "moov" hit whose size looked invalid —
    // diag #5: a stray pattern inside sample data killed the scan, so
    // trackKind said moov:false while the byte forensics saw it. Fallback:
    // unanchored pattern scan (the buffer may not start on a box boundary)
    // that continues past invalid hits instead of breaking.
    const tag = [type.charCodeAt(0), type.charCodeAt(1), type.charCodeAt(2), type.charCodeAt(3)];
    let i = 0;
    while (i + 8 <= bytes.length) {
      let size = (bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3];
      let hdr = 8;
      if (size === 1) {
        if (i + 16 > bytes.length) break;
        size = Number((BigInt(bytes[i + 8]) << 56n) | (BigInt(bytes[i + 9]) << 48n) | (BigInt(bytes[i + 10]) << 40n) | (BigInt(bytes[i + 11]) << 32n) | (BigInt(bytes[i + 12]) << 24n) | (BigInt(bytes[i + 13]) << 16n) | (BigInt(bytes[i + 14]) << 8n) | BigInt(bytes[i + 15]));
        hdr = 16;
      } else if (size === 0) {
        size = bytes.length - i;
      }
      if (size < hdr || i + size > bytes.length) break;
      if (bytes[i + 4] === tag[0] && bytes[i + 5] === tag[1] && bytes[i + 6] === tag[2] && bytes[i + 7] === tag[3]) return { start: i, size, header: hdr };
      i += size;
    }
    for (let j = 0; j + 8 <= bytes.length - 4; j++) {
      if (bytes[j + 4] === tag[0] && bytes[j + 5] === tag[1] && bytes[j + 6] === tag[2] && bytes[j + 7] === tag[3]) {
        const size32 = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
        const size = size32 === 1 ? Number((BigInt(bytes[j + 8]) << 56n) | (BigInt(bytes[j + 9]) << 48n) | (BigInt(bytes[j + 10]) << 40n) | (BigInt(bytes[j + 11]) << 32n) | (BigInt(bytes[j + 12]) << 24n) | (BigInt(bytes[j + 13]) << 16n) | (BigInt(bytes[j + 14]) << 8n) | BigInt(bytes[j + 15])) : size32;
        const hdr = size32 === 1 ? 16 : 8;
        if (size >= hdr && j + size <= bytes.length) return { start: j, size, header: hdr };
      }
    }
    return null;
  }
  function ftypBrands(bytes) {
    if (!(bytes[4] === 102 && bytes[5] === 116 && bytes[6] === 121 && bytes[7] === 112)) return "";
    let s = "";
    for (let i = 16; i + 4 <= Math.min(bytes.length, 64); i += 4) {
      const t = String.fromCharCode(bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]);
      if (!/^[A-Za-z0-9]{4}$/.test(t)) break;
      s += t + " ";
    }
    return s.trim();
  }
  function webmCodecKind(bytes) {
    // WebM/Matroska: CodecID sits in the Tracks element, which precedes the
    // clusters, so the first pattern hit in the head is the track's codec.
    const lim = Math.min(bytes.length, 1 << 18);
    const txt = new TextDecoder("latin1").decode(bytes.subarray(0, lim));
    const iv = txt.search(/V_VP8|V_VP9|V_AV1|V_AV01/);
    const ia = txt.search(/A_OPUS|A_VORBIS|A_FLAC|A_AC3|A_EAC3|A_AAC|A_LPCM/);
    if (iv >= 0 && (ia < 0 || iv < ia)) return "video";
    if (ia >= 0) return "audio";
    return null;
  }
  function trackKind(bytes) {
    // WebM track: EBML head 1A 45 DF A3 (diag #5: buffer 0 was WebM and the
    // MP4-only scan could never classify it).
    if (bytes.length > 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
      const k = webmCodecKind(bytes);
      diag("mse-track-kind", { container: "webm", kind: k, bytes: bytes.length });
      return k;
    }
    const moov = findBox(bytes, "moov");
    if (!moov) {
      const moof0 = findBox(bytes, "moof");
      const brands = ftypBrands(bytes);
      diag("mse-track-kind", { moov: false, moof: !!moof0, bytes: bytes.length, brands: brands.slice(0, 40) });
      if (/avc1|avc3|hev1|hvc1|vp09|vp9|av01/.test(brands)) return "video";
      return null;
    }
    const moof = findBox(bytes, "moof");
    // Heuristic: look for the track codecs in the first moov box.
    let foundVideo = false, foundAudio = false;
    const s = bytes.subarray(moov.start, moov.start + moov.size);
    const text = new TextDecoder("latin1").decode(s.slice(0, 200000));
    // v1.1.11: no \b — the byte before a stsd fourcc is often a size
    // low-byte landing in [a-z], which kills the word boundary (harness:
    // t140's mp4a never matched -> trackKind null, saved only by hints).
    if (/(avc1|avc3|hev1|hvc1|vp09|vp9|av01)/.test(text)) foundVideo = true;
    if (/(mp4a|opus|ac-3|ec-3)/.test(text)) foundAudio = true;
    diag("mse-track-kind", { moof: !!moof, video: foundVideo, audio: foundAudio, bytes: bytes.length });
    if (foundVideo && !foundAudio) return "video";
    if (foundAudio && !foundVideo) return "audio";
    return null;
  }
  function muxIntoSingle(tracksBytes, signal, kindHints) {
    // Best-effort ISO-BMFF mux of two fragmented tracks (video+audio).
    // Keeps: ftyp from the first track, then interleave by moof order is
    // complex; instead concatenate ftyp(major) + moov(video) + moov(audio)
    // is NOT valid. Correct approach: one Moov describing both tracks,
    // with the first moof/mdat of each track rewritten to point at the
    // combined fragment table. That is invasive.
    // Pragmatic approach used here: merge sidx-free fragmented streams by
    // emitting ftyp, then both moovs nested is invalid.
    // -> implemented below as a proper minimal remux: single moov with
    // both traks (cloned from each source moov) and both moof/mdat runs
    // appended in order. Most players accept this.
    throwIfAborted(signal);
    const kinds = tracksBytes.map((b, i) => {
      let k = null;
      try { k = trackKind(b); } catch (e) {}
      if (!k && kindHints && kindHints[i]) {
        k = /audio/i.test(kindHints[i]) ? "audio" : /video/i.test(kindHints[i]) ? "video" : null;
      }
      return k;
    });
    const vIdx = kinds.indexOf("video");
    const aIdx = kinds.indexOf("audio");
    if (vIdx === -1 || aIdx === -1) { diag("mse-mux-null", { why: "kind", kinds: kinds.join("/") }); return null; }
    const vb = tracksBytes[vIdx];
    const ab = tracksBytes[aIdx];
    const vMoov = findBox(vb, "moov");
    const aMoov = findBox(ab, "moov");
    if (!vMoov || !aMoov) { diag("mse-mux-null", { why: "moov", v: !!vMoov, a: !!aMoov, vBytes: vb.length, aBytes: ab.length }); return null; }
    // Extract trak payloads: find <trak>...</trak> inside each moov.
    function trakOf(trackBytes, moov) {
      const s = trackBytes.subarray(moov.start, moov.start + moov.size);
      const t = findBoxPos(s, "trak");
      return t ? s.subarray(t.start, t.start + t.size) : null;
    }
    function findBoxPos(bytes, type) {
      const tag = type.split("").map((c) => c.charCodeAt(0));
      for (let i = 0; i + 8 <= bytes.length; i++) {
        if (bytes[i + 4] === tag[0] && bytes[i + 5] === tag[1] && bytes[i + 6] === tag[2] && bytes[i + 7] === tag[3]) {
          const sz = (bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3];
          return { start: i, size: sz };
        }
      }
      return null;
    }
    const vt = trakOf(vb, vMoov);
    const at = trakOf(ab, aMoov);
    if (!vt || !at) { diag("mse-mux-null", { why: "trak", vt: !!vt, at: !!at }); return null; }
    // Build a combined moov: take video moov header, replace its trak.
    function box(type, ...parts) {
      let total = 8;
      parts.forEach((p) => { total += p.length; });
      const out = new Uint8Array(total);
      out[0] = (total >>> 24) & 255; out[1] = (total >>> 16) & 255; out[2] = (total >>> 8) & 255; out[3] = total & 255;
      type.split("").forEach((c, i) => { out[4 + i] = c.charCodeAt(0); });
      let o = 8;
      parts.forEach((p) => { out.set(p, o); o += p.length; });
      return out;
    }
    function headerBytes(moovBytes, moov) {
      // mvhd (and any non-trak boxes) of the source moov, in order.
      const s = moovBytes.subarray(moov.start, moov.start + moov.size);
      const parts = [];
      let i = 8;
      while (i + 8 <= s.length) {
        const sz = (s[i] << 24) | (s[i + 1] << 16) | (s[i + 2] << 8) | s[i + 3];
        if (sz < 8) break;
        const tp = String.fromCharCode(s[i + 4], s[i + 5], s[i + 6], s[i + 7]);
        if (tp !== "trak") parts.push(s.slice(i, i + sz));
        i += sz;
      }
      return parts;
    }
    const vmh = headerBytes(vb, vMoov);
    const vFtyp = findBox(vb, "ftyp");
    const ftyp = vFtyp ? vb.subarray(vFtyp.start, vFtyp.start + vFtyp.size) : new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 2, 0, 105, 115, 111, 109, 105, 115, 111, 54]);
    // v1.1.11: progressive-MP4 repair. The MSE path fed FRAGMENTED tracks
    // (trun offsets are moof-relative, so naive concat held up), but the
    // ytStream path feeds PROGRESSIVE googlevideo files whose stco/co64
    // chunk offsets are ABSOLUTE positions — after the merge every one is
    // stale. Rewrite them by their payload delta, and de-collide the audio
    // track_ID (two standalone files each number their only trak 1).
    const vPayStart = vMoov.start + vMoov.size;
    const aPayStart = aMoov.start + aMoov.size;
    // v1.1.11: sidx is segment-index metadata; two of them (one per
    // source) are meaningless — and contradictory — in a merged file.
    // Both googlevideo sources start with sidx right after moov.
    const vPayD = dropLeadSidx(vb.subarray(vPayStart));
    const aPayD = dropLeadSidx(ab.subarray(aPayStart));
    const vPayLen = vPayD.length;
    let cSize = 8;
    vmh.forEach((q) => { cSize += q.length; });
    cSize += vt.length + at.length;
    const vNewPay = ftyp.length + cSize;
    const aNewPay = vNewPay + vPayLen;
    function dropLeadSidx(x) {
      if (x.length >= 8) {
        const sz = ((x[0] << 24) | (x[1] << 16) | (x[2] << 8) | x[3]) >>> 0;
        const tp = String.fromCharCode(x[4], x[5], x[6], x[7]);
        if (tp === "sidx" && sz >= 8 && sz <= x.length) return x.subarray(sz);
      }
      return x;
    }
    function boxAt(x, i) {
      const sz = ((x[i] << 24) | (x[i + 1] << 16) | (x[i + 2] << 8) | x[i + 3]) >>> 0;
      const tp = String.fromCharCode(x[i + 4], x[i + 5], x[i + 6], x[i + 7]);
      return { sz: sz, tp: tp };
    }
    function countMoofs(x) {
      let n = 0, i = 0;
      while (i + 8 <= x.length) {
        const c = boxAt(x, i);
        if (c.sz < 8 || i + c.sz > x.length) break;
        if (c.tp === "moof") n++;
        i += c.sz;
      }
      return n;
    }
    function rewriteFragRun(region, newId, seqStart) {
      // moof > { mfhd (seq), traf > { tfhd (track_ID), trun... } }.
      // newId <= 0: only the seq numbers are rewritten.
      let i = 0, seq = seqStart;
      const wr32 = (q, v) => { region[q] = (v >>> 24) & 255; region[q + 1] = (v >>> 16) & 255; region[q + 2] = (v >>> 8) & 255; region[q + 3] = v & 255; };
      while (i + 8 <= region.length) {
        const c = boxAt(region, i);
        if (c.sz < 8 || i + c.sz > region.length) break;
        if (c.tp === "moof") {
          let j = i + 8;
          const end = i + c.sz;
          while (j + 8 <= end) {
            const g = boxAt(region, j);
            if (g.sz < 8 || j + g.sz > end) break;
            if (g.tp === "mfhd") {
              const ver = region[j + 8];
              const q = j + 12;
              if (ver === 1) {
                let nv = BigInt(seq);
                for (let k = 7; k >= 0; k--) { region[q + k] = Number(nv & 255n); nv >>= 8n; }
              } else wr32(q, seq);
            } else if (g.tp === "traf") {
              // traf data layout (hexdump-verified 2026-12): googlevideo
              // starts child boxes immediately after the fourcc — NO
              // ver/flags, NO track_ID; the standard layout is
              // [ver/flags 4][track_ID 4][boxes]. Blindly writing track_ID
              // at +8 clobbered tfhd's size (28 -> 2) and zeroed every
              // audio fragment (0 packets, silent file).
              const dv = ((region[j + 8] << 24) | (region[j + 9] << 16) | (region[j + 10] << 8) | region[j + 11]) >>> 0;
              let k2 = j + 8;
              if (dv === 0) { if (newId > 0) wr32(j + 12, newId); k2 = j + 16; }
              const e2 = j + g.sz;
              while (k2 + 8 <= e2) {
                const h = boxAt(region, k2);
                if (h.sz < 8 || k2 + h.sz > e2) break;
                if (h.tp === "tfhd" && newId > 0) wr32(k2 + 12, newId); // tfhd v0 track_ID
                k2 += h.sz;
              }
            }
            j += g.sz;
          }
          seq++;
        }
        i += c.sz;
      }
    }
    function fixChunkOffsets(trakB, delta) {
      const walk = (bb, base, end) => {
        let i = base;
        while (i + 8 <= end) {
          const sz = ((bb[i] << 24) | (bb[i + 1] << 16) | (bb[i + 2] << 8) | bb[i + 3]) >>> 0;
          if (sz < 8 || i + sz > end) break;
          const tp = String.fromCharCode(bb[i + 4], bb[i + 5], bb[i + 6], bb[i + 7]);
          if (tp === "stco" || tp === "co64") {
            const n = ((bb[i + 8] << 24) | (bb[i + 9] << 16) | (bb[i + 10] << 8) | bb[i + 11]) >>> 0;
            const es = tp === "stco" ? 4 : 8;
            for (let k = 0; k < n; k++) {
              const q = i + 12 + k * es;
              if (q + es > i + sz) break;
              if (es === 4) {
                const nv = ((((bb[q] << 24) | (bb[q + 1] << 16) | (bb[q + 2] << 8) | bb[q + 3]) >>> 0) + delta) >>> 0;
                bb[q] = (nv >>> 24) & 255; bb[q + 1] = (nv >>> 16) & 255; bb[q + 2] = (nv >>> 8) & 255; bb[q + 3] = nv & 255;
              } else {
                let nv = 0n;
                for (let j = 0; j < 8; j++) nv = (nv << 8n) | BigInt(bb[q + j]);
                nv += BigInt(delta);
                for (let j = 7; j >= 0; j--) { bb[q + j] = Number(nv & 255n); nv >>= 8n; }
              }
            }
          } else if (tp === "trak" || tp === "mdia" || tp === "minf" || tp === "stbl" || tp === "edts") {
            walk(bb, i + 8, i + sz);
          }
          i += sz;
        }
      };
      walk(trakB, 0, trakB.length);
    }
    function tkhdIdPos(trakB) {
      const t = findBoxPos(trakB, "tkhd");
      if (!t) return -1;
      const ver = trakB[t.start + 8];
      return t.start + 8 + 4 + (ver === 1 ? 16 : 8); // ver/flags + creation(+modification)
    }
    const vt2 = vt.slice(), at2 = at.slice();
    fixChunkOffsets(vt2, vNewPay - vPayStart);
    fixChunkOffsets(at2, aNewPay - aPayStart);
    const vtp = tkhdIdPos(vt2), atp = tkhdIdPos(at2);
    let audFragId = -1;
    if (vtp > 0 && atp > 0) {
      const rd = (bb, q) => ((bb[q] << 24) | (bb[q + 1] << 16) | (bb[q + 2] << 8) | bb[q + 3]) >>> 0;
      const vid = rd(vt2, vtp), aid = rd(at2, atp);
      audFragId = aid;
      if (vid === aid) {
        const nid = (vid + 1) >>> 0;
        at2[atp] = (nid >>> 24) & 255; at2[atp + 1] = (nid >>> 16) & 255; at2[atp + 2] = (nid >>> 8) & 255; at2[atp + 3] = nid & 255;
        diag("mse-mux-trackid", { vid, aid, nid });
        audFragId = nid;
      }
    }
    // v1.2.0: trex rebuild for the merged moov. FFmpeg's mov_read_tfhd
    // (mov.c:5278) requires an mvex/trex entry for EVERY fragment
    // track_ID — a tfhd with no matching trex leaves found_tfhd=0 and
    // the first trun kills the whole file ("trun track id unknown, no
    // tfhd was found" -> "Invalid data found when processing input").
    // The cloned mvex carries only the video id's trex; audio fragments
    // remapped to nid die on it. Append a trex for nid.
    // (harness 2026-12, v_trex variant: ffprobe clean both streams
    // 154.2s, volumedetect n_samples 13.6M mean -14.1dB, null-decode RC=0.)
    function rebuildMvex(parts, nid) {
      if (!(nid > 0)) return 0;
      for (let pi = 0; pi < parts.length; pi++) {
        const p = parts[pi];
        if (p.length < 8 || String.fromCharCode(p[4], p[5], p[6], p[7]) !== "mvex") continue;
        let i = 8;
        let tmpl = null;
        let has = false;
        while (i + 8 <= p.length) {
          const sz = ((p[i] << 24) | (p[i + 1] << 16) | (p[i + 2] << 8) | p[i + 3]) >>> 0;
          if (sz < 8 || i + sz > p.length) break;
          if (String.fromCharCode(p[i + 4], p[i + 5], p[i + 6], p[i + 7]) === "trex") {
            const tid = ((p[i + 12] << 24) | (p[i + 13] << 16) | (p[i + 14] << 8) | p[i + 15]) >>> 0;
            if (tid === nid) has = true;
            if (!tmpl) tmpl = p.slice(i, i + sz);
          }
          i += sz;
        }
        if (has) return 0;
        if (!tmpl) {
          tmpl = new Uint8Array(32);
          tmpl[3] = 32;
          tmpl[4] = 116; tmpl[5] = 114; tmpl[6] = 101; tmpl[7] = 120; // "trex"
          tmpl[19] = 1; // default sample-description index (stsd_id=1)
        }
        const t2 = Uint8Array.from(tmpl);
        t2[12] = (nid >>> 24) & 255; t2[13] = (nid >>> 16) & 255; t2[14] = (nid >>> 8) & 255; t2[15] = nid & 255;
        const nv = new Uint8Array(p.length + t2.length);
        nv.set(p, 0);
        nv.set(t2, p.length);
        nv[0] = (nv.length >>> 24) & 255; nv[1] = (nv.length >>> 16) & 255; nv[2] = (nv.length >>> 8) & 255; nv[3] = nv.length & 255;
        parts[pi] = nv;
        diag("mse-mux-trex", { nid: nid, added: t2.length });
        return t2.length;
      }
      return 0;
    }
    rebuildMvex(vmh, audFragId);
    const combinedMoov = box("moov", ...vmh, vt2, at2);
    // v1.1.11: fragmented-MP4 repair (harness 2026-12: googlevideo DASH
    // files are fMP4 — sidx + moof/mdat pairs, no stco at all; the stco
    // rewrite above is a no-op here but keeps progressive sources safe).
    // Two defects in the naive concat: (1) audio fragments' traf/tfhd
    // still say track_ID 1 while the merged moov renumbered the audio
    // trak to 2 -> every audio fragment lands on the VIDEO track (harness:
    // 16 NAL errors, duration 567s); (2) both files number mfhd from 1 ->
    // seq goes backwards at the join. sidx already dropped above.
    rewriteFragRun(aPayD, audFragId, countMoofs(vPayD) + 1);
    const frags = [];
    frags.push(ftyp, combinedMoov, vPayD, aPayD);
    let total = 0;
    frags.forEach((f) => { total += f.length; });
    const out = new Uint8Array(total);
    let o = 0;
    for (const f of frags) { throwIfAborted(signal); out.set(f, o); o += f.length; }
    diag("mse-mux-ok", { bytes: total, vPay: vPayLen, aPay: ab.length - aPayStart });
    return { blob: new Blob([out], { type: "video/mp4" }), bytes: total, raw: out };
  }

  // ── v1.1.8: WebM (EBML) mux ─────────────────────────────────────────────
  function webmVid(b, i) {
    if (i >= b.length) return null;
    let w = 1;
    while (w <= 4) {
      if (i + w > b.length) return null;
      if ((b[i] >> (8 - w)) & 1) break;
      w++;
    }
    if (w > 4) return null;
    let val = 0;
    for (let k = 0; k < w; k++) val = val * 256 + b[i + k];
    return { val: val, w: w };
  }
  function webmVint(b, i) {
    if (i >= b.length) return null;
    let w = 1;
    while (w <= 8) {
      if (i + w > b.length) return null;
      if ((b[i] >> (8 - w)) & 1) break;
      w++;
    }
    if (w > 8) return null;
    let val = b[i] & ((1 << (8 - w)) - 1);
    for (let k = 1; k < w; k++) val = val * 256 + b[i + k];
    return { val: val, w: w };
  }
  function webmIsUnk(b, pos, w) {
    if (w < 8) {
      let val = b[pos] & ((1 << (8 - w)) - 1);
      for (let k = 1; k < w; k++) val = val * 256 + b[pos + k];
      return val === Math.pow(2, 7 * w) - 1;
    }
    for (let k = 1; k < 8; k++) if (b[pos + k] !== 255) return false;
    return (b[pos] & 1) === 1;
  }
  function webmWriteVint(val, width) {
    const out = new Uint8Array(width);
    let rem = val;
    for (let k = width - 1; k >= 1; k--) { out[k] = rem & 255; rem = Math.floor(rem / 256); }
    out[0] = (1 << (8 - width)) | (rem & ((1 << (8 - width)) - 1));
    return out;
  }
  function webmMinWidth(val) {
    let w = 1;
    while (w < 8 && val >= Math.pow(2, 7 * w)) w++;
    return w;
  }
  function webmConcat(parts) {
    let total = 0;
    for (let i = 0; i < parts.length; i++) total += parts[i].length;
    const out = new Uint8Array(total);
    let o = 0;
    for (let i = 0; i < parts.length; i++) { out.set(parts[i], o); o += parts[i].length; }
    return out;
  }
  function webmParse(b) {
    const r = { headerLen: 0, info: null, trackEntries: [], clusters: [] };
    const vid = webmVid(b, 0);
    if (!vid || vid.val !== 0x1a45dfa3) return null;
    let i = vid.w;
    const sz = webmVint(b, i);
    if (!sz) return null;
    i += sz.w;
    r.headerLen = i + sz.val;
    if (r.headerLen > b.length) return null;
    i = r.headerLen;
    while (i < b.length) {
      const v = webmVid(b, i);
      if (!v) break;
      i += v.w;
      const s = webmVint(b, i);
      if (!s) break;
      const szPos = i;
      i += s.w;
      const cs = i;
      const ce = webmIsUnk(b, szPos, s.w) ? b.length : Math.min(i + s.val, b.length);
      if (v.val === 0x18538067) {
        let j = cs;
        while (j < ce) {
          const v2 = webmVid(b, j);
          if (!v2) break;
          j += v2.w;
          const s2 = webmVint(b, j);
          if (!s2) break;
          const rs2 = j;
          j += s2.w;
          const cs2 = j;
          const ceRaw = webmIsUnk(b, rs2, s2.w) ? Infinity : j + s2.val;
          const ce2 = Math.min(ceRaw, ce);
          if (v2.val === 0x1f43b675) {
            let tc = 0;
            if (ce2 - cs2 >= 3) {
              const v3 = webmVid(b, cs2);
              if (v3 && v3.val === 0xe7) {
                const s3 = webmVint(b, cs2 + v3.w);
                if (s3 && !webmIsUnk(b, cs2 + v3.w, s3.w)) {
                  let u = 0;
                  const e3 = Math.min(cs2 + v3.w + s3.w + s3.val, ce2);
                  for (let k = cs2 + v3.w + s3.w; k < e3; k++) u = u * 256 + b[k];
                  tc = u;
                }
              }
            }
            r.clusters.push({ rawStart: rs2 - v2.w, cs: cs2, ce: ce2, tc: tc, trunc: ceRaw > ce });
          } else if (v2.val === 0x1654ae6b) {
            let k = cs2;
            while (k < ce2) {
              const v4 = webmVid(b, k);
              if (!v4) break;
              k += v4.w;
              const s4 = webmVint(b, k);
              if (!s4) break;
              const rs4 = k;
              k += s4.w;
              const cs4 = k;
              const ce4 = webmIsUnk(b, rs4, s4.w) ? ce2 : Math.min(k + s4.val, ce2);
              if (v4.val === 0xae) r.trackEntries.push({ rawStart: rs4 - v4.w, cs: cs4, ce: ce4 });
              k = ce4;
            }
          } else if (v2.val === 0x1549a966) {
            r.info = { rawStart: rs2 - v2.w, ce: ce2 };
          }
          j = ce2;
        }
      } else if (v.val === 0x1f43b675) {
        let tc = 0;
        if (ce - cs >= 3) {
          const v3 = webmVid(b, cs);
          if (v3 && v3.val === 0xe7) {
            const s3 = webmVint(b, cs + v3.w);
            if (s3 && !webmIsUnk(b, cs + v3.w, s3.w)) {
              let u = 0;
              const e3 = Math.min(cs + v3.w + s3.w + s3.val, ce);
              for (let k = cs + v3.w + s3.w; k < e3; k++) u = u * 256 + b[k];
              tc = u;
            }
          }
        }
        r.clusters.push({ rawStart: cs - v.w - s.w, cs: cs, ce: ce, tc: tc, trunc: false });
      }
      i = ce;
    }
    return r;
  }
  function webmTeKind(b, te) {
    let type = 0;
    let codec = "";
    let i = te.cs;
    while (i < te.ce) {
      const v = webmVid(b, i);
      if (!v) break;
      i += v.w;
      const s = webmVint(b, i);
      if (!s) break;
      i += s.w;
      const cs = i;
      const ce = webmIsUnk(b, i - s.w, s.w) ? te.ce : Math.min(i + s.val, te.ce);
      if (v.val === 0x83) { let u = 0; for (let k = cs; k < ce; k++) u = u * 256 + b[k]; type = u; }
      else if (v.val === 0x86) { for (let k = cs; k < ce; k++) codec += String.fromCharCode(b[k]); }
      i = ce;
    }
    if (type === 2 || /^A_/.test(codec)) return "audio";
    if (type === 1 || /^V_/.test(codec)) return "video";
    return null;
  }
  function webmPatchTe(b, te, newNum) {
    const raw = b.slice(te.rawStart, te.ce);
    let off = te.cs - te.rawStart;
    while (off < raw.length) {
      const v = webmVid(raw, off);
      if (!v) break;
      off += v.w;
      const s = webmVint(raw, off);
      if (!s) break;
      const rs = off;
      off += s.w;
      if (v.val === 0xd7) {
        let n = newNum;
        for (let k = s.w - 1; k >= 0; k--) { raw[off + k] = n & 255; n = Math.floor(n / 256); }
        break;
      }
      off += webmIsUnk(raw, rs, s.w) ? raw.length - off : s.val;
    }
    return raw;
  }
  function webmRewriteTrackVint(content, pos, newTrack) {
    const v = webmVint(content, pos);
    if (!v) return;
    const nb = webmWriteVint(newTrack, v.w);
    for (let k = 0; k < nb.length; k++) content[pos + k] = nb[k];
  }
  function webmRewriteBlocks(content, newTrack) {
    let i = 0;
    while (i < content.length) {
      const v = webmVid(content, i);
      if (!v) break;
      i += v.w;
      const s = webmVint(content, i);
      if (!s) break;
      const rs = i;
      i += s.w;
      const cs = i;
      const ce = webmIsUnk(content, rs, s.w) ? content.length : Math.min(i + s.val, content.length);
      if (v.val === 0xa3) {
        webmRewriteTrackVint(content, cs, newTrack);
      } else if (v.val === 0xa0) {
        let j = cs;
        while (j < ce) {
          const v2 = webmVid(content, j);
          if (!v2) break;
          j += v2.w;
          const s2 = webmVint(content, j);
          if (!s2) break;
          const rs2 = j;
          j += s2.w;
          const cs2 = j;
          const ce2 = webmIsUnk(content, rs2, s2.w) ? ce : Math.min(j + s2.val, ce);
          if (v2.val === 0xa1) webmRewriteTrackVint(content, cs2, newTrack);
          j = ce2;
        }
      }
      i = ce;
    }
  }
  function webmMux(tracks, signal) {
    // v1.1.9: accepts ANY number of tracks. Diag #8 attempt 1 showed four
    // SourceBuffers (2 audio + 2 video) on one watch page; the old length===2
    // gate skipped the mux entirely and dumped four files. Same-kind buffers
    // are grouped; their clusters merge and sort by timecode globally.
    if (!tracks || tracks.length < 2) { diag("mse-webm-mux-null", { why: "tracks", n: tracks ? tracks.length : 0 }); return null; }
    const aG = [], vG = [];
    for (let t = 0; t < tracks.length; t++) {
      const r = webmParse(tracks[t]);
      if (!r) continue;
      let kind = r.trackEntries.length ? webmTeKind(tracks[t], r.trackEntries[0]) : null;
      if (!kind) { try { kind = trackKind(tracks[t]); } catch (e) {} }
      if (kind === "audio") aG.push({ buf: tracks[t], r: r });
      else if (kind === "video") vG.push({ buf: tracks[t], r: r });
    }
    if (!aG.length || !vG.length) { diag("mse-webm-mux-null", { why: "kind", a: aG.length, v: vG.length }); return null; }
    const a0 = aG[0], v0 = vG[0];
    if (!a0.r.info || !v0.r.info) { diag("mse-webm-mux-null", { why: "info" }); return null; }
    if (!a0.r.trackEntries.length || !v0.r.trackEntries.length) { diag("mse-webm-mux-null", { why: "te" }); return null; }
    throwIfAborted(signal);
    const teA = webmPatchTe(a0.buf, a0.r.trackEntries[0], 1);
    const teV = webmPatchTe(v0.buf, v0.r.trackEntries[0], 2);
    const tracksContent = webmConcat([teA, teV]);
    const tracksEl = webmConcat([
      new Uint8Array([0x16, 0x54, 0xae, 0x6b]),
      webmWriteVint(tracksContent.length, webmMinWidth(tracksContent.length)),
      tracksContent,
    ]);
    const clusters = [];
    for (let g = 0; g < aG.length; g++) for (let i = 0; i < aG[g].r.clusters.length; i++) {
      if (!aG[g].r.clusters[i].trunc) clusters.push([aG[g].buf, aG[g].r.clusters[i], 1]);
    }
    for (let g = 0; g < vG.length; g++) for (let i = 0; i < vG[g].r.clusters.length; i++) {
      if (!vG[g].r.clusters[i].trunc) clusters.push([vG[g].buf, vG[g].r.clusters[i], 2]);
    }
    clusters.sort(function (x, y) { return (x[1].tc || 0) - (y[1].tc || 0); });
    const parts = [
      a0.buf.slice(0, a0.r.headerLen),
      new Uint8Array([0x18, 0x53, 0x80, 0x67, 1, 255, 255, 255, 255, 255, 255, 255]),
      a0.buf.slice(a0.r.info.rawStart, a0.r.info.ce),
      tracksEl,
    ];
    for (let i = 0; i < clusters.length; i++) {
      const b = clusters[i][0], c = clusters[i][1];
      const content = b.slice(c.cs, c.ce);
      webmRewriteBlocks(content, clusters[i][2]);
      parts.push(b.slice(c.rawStart, c.cs), content);
    }
    const out = webmConcat(parts);
    diag("mse-webm-mux-ok", { bytes: out.length, clusters: clusters.length, bufs: tracks.length });
    throwIfAborted(signal);
    return { blob: new Blob([out], { type: "video/webm" }), bytes: out.length, raw: out };
  }

  async function downloadMse(item, signal, onProgress) {
    diag("mse-download-start", { kind: item.kind, title: item.title });
    throwIfAborted(signal);
    let res = await collectFullMse(item, signal, onProgress);
    throwIfAborted(signal);
    diag("mse-result", { stats: res && res.stats ? res.stats : null, buffers: res && res.buffers ? res.buffers.length : 0 });
    let stats = res && res.stats ? res.stats : null;
    if (!stats) {
      // hook 可能是外掛更新後才註冊：請 background 重註冊並重試一次，再提示。
      await sendBg({ type: "vdl:ensure-mse" });
      await new Promise((r) => setTimeout(r, 300));
      res = await requestMse();
      stats = res && res.stats ? res.stats : null;
    }
    const buffers = res && res.buffers ? res.buffers : [];
    const mimes = (res && res.mimes) || [];
    const tracks = [];
    const hints = [];
    buffers.forEach((b, i) => { if (b && b.byteLength > 0) { tracks.push(b); hints.push(mimes[i] || ""); } });
    if (!tracks.length) {
      const msg = stats
        ? "MSE 未抓到：hooked=" + stats.hooked + " buffers=" + stats.buffers + " bytes=" + stats.totalBytes + " appends=" + stats.appends + "（目前僅輸出已緩衝內容；完整檔需使用 VID/AUD 直連卡或先自然緩衝）"
        : "MSE 未抓到：hook 未回應。請到 chrome://extensions Reload 外掛後按 F5 重新整理本頁，再播放幾秒後下載。";
      toast(msg, true);
      return;
    }
    const base = baseName(item);
    throwIfAborted(signal);
    // Try to mux video+audio into a single file; fall back to separate tracks.
    let muxed = null;
    let muxLabel = "fMP4";
    if (tracks.length >= 2) {
      // v1.1.8: WebM goes first — diag #7 handed two EBML tracks and the
      // MP4-only mux died on why:"moov". webmMux rebuilds the container.
      // v1.1.9: >= 2 — diag #8 attempt 1 had FOUR buffers (2 audio + 2 video
      // SourceBuffers); tracks.length === 2 skipped the mux and dumped 4 files.
      const isWebmBuf = (ab) => ab.length > 3 && ab[0] === 0x1a && ab[1] === 0x45 && ab[2] === 0xdf && ab[3] === 0xa3;
      if (tracks.every(isWebmBuf)) {
        try { muxed = webmMux(tracks, signal); } catch (e) { diag("mse-webm-mux-failed", { error: e.message }); muxed = null; }
        if (muxed) muxLabel = "WebM";
      } else if (tracks.length === 2) {
        try { muxed = muxIntoSingle(tracks, signal, hints); } catch (e) { diag("mse-mux-failed", { error: e.message }); muxed = null; }
      }
    }
    if (muxed) {
      // T4 gate: mux requires both tracks -> expectVideo true; .webm skips.
      const mFile = base + (muxLabel === "WebM" ? ".webm" : ".mp4");
      const vg1 = await verifyGate(muxed.blob, mFile, "mse-mux", true);
      if (vg1.blocked) {
        toast("驗證未過・未存檔：" + vg1.reasons.join("；"), true);
      } else {
        saveBlob(muxed.blob, mFile);
        const full = !!(stats && stats.bufferedEnd && item.duration && stats.bufferedEnd >= item.duration - 0.5);
        toast("已存合併 " + muxLabel + "（" + (muxed.bytes / 1048576).toFixed(1) + " MB，" + (full ? "完整收集" : "已緩衝部分") + (vg1.tier === "warn" ? "・驗證警告" : "") + "）");
      }
    } else {
      // T4 gate: per-track files - "_audio" suffix is a legal audio-only save.
      let savedN = 0;
      let warnAny = false;
      for (let i = 0; i < tracks.length; i++) {
        const ab = tracks[i];
        // Per-container type/ext: diag #5 showed a WebM track saved as .mp4.
        const isWebm = ab.length > 3 && ab[0] === 0x1a && ab[1] === 0x45 && ab[2] === 0xdf && ab[3] === 0xa3;
        const blob = new Blob([ab], { type: isWebm ? "video/webm" : "video/mp4" });
        let suffix = "";
        if (tracks.length > 1) {
          let k2 = "";
          try { k2 = trackKind(ab); } catch (e) {}
          if (!k2) { const hh = hints[i] || ""; k2 = /audio/i.test(hh) ? "audio" : /video/i.test(hh) ? "video" : ""; }
          suffix = "_" + (k2 === "video" ? "video" : k2 === "audio" ? "audio" : String(i + 1));
        }
        const gFile = base + suffix + "." + (isWebm ? "webm" : "mp4");
        const vg = await verifyGate(blob, gFile, "mse-track" + (i + 1), suffix !== "_audio");
        if (vg.blocked) {
          toast("驗證未過・未存檔（軌 " + (i + 1) + "）：" + vg.reasons.join("；"), true);
          continue;
        }
        if (vg.tier === "warn") warnAny = true;
        saveBlob(blob, gFile);
        savedN++;
      }
      const totalBytes = tracks.reduce((s, ab) => s + ab.byteLength, 0);
      const mb = (totalBytes / 1048576).toFixed(1);
      const full = !!(stats && stats.bufferedEnd && item.duration && stats.bufferedEnd >= item.duration - 0.5);
      if (savedN) toast("已存 " + savedN + (savedN === tracks.length ? "" : " / " + tracks.length) + " 軌 fMP4（" + mb + " MB，" + (full ? "完整收集" : "已緩衝部分") + (warnAny ? "・驗證警告" : "") + "）", !full && totalBytes < 20 * 1048576);
    }
  }

  // 不管緩衝：segment 群組直接依起始編號往後補抓到 404 為止；若有對應 .m3u8 優先以清單整片下載。
  async function downloadSegmentsFull(item, onProgress, signal) {
    diag("segments-full-start", { segGroup: item.segGroup ? redactUrl(item.segGroup) : null, segCount: item.segCount || 0, sample: redactUrl(item.sampleUrl || item.url || "") });
    const sample = item.sampleUrl || item.url;
    const isTs = /\.ts(\?|#|$)/i.test(sample);
    const ext = isTs ? "ts" : "mp4";
    const mime = isTs ? "video/mp2t" : "video/mp4";
    const segs = item.segments || {};
    const keys = Object.keys(segs).map((k) => (isNaN(parseInt(k, 10)) ? null : parseInt(k, 10))).filter((v) => v != null).sort((a, b) => a - b);
    if (!keys.length) {
      // 無數值編號（如 uuid 檔名）→ 僅能順序下載已攔截到的片段（播放器請求過的，可能已含整片）。
      const list = Object.values(segs);
      if (!list.length) throw new Error("尚未攔截到任何 segment，請先播放幾秒");
      const parts = [];
      for (let i = 0; i < list.length; i++) { throwIfAborted(signal); parts.push(await fetchBytes(list[i])); onProgress(i + 1, list.length); }
      return { blob: new Blob(parts, { type: mime }), ext };
    }
    const start = keys[0];
    const known = new Set(keys);
    const template = segs[String(start)];
    // 以起始片段當模板：同目錄、同副檔名，其餘數字遞增補抓。
    const parts = [];
    let idx = start, failures = 0, totalKnown = keys[keys.length - 1] - start + 1;
    for (;;) {
      throwIfAborted(signal);
      let url = known.has(idx) ? segs[String(idx)] : null;
      if (!url) {
        url = template.replace(/(\d+)(\.[a-z0-9]+)(\?|#|$)/i, (m, n, e, sfx) => String(idx).padStart(n.length, "0") + e + sfx);
        if (url === template && idx !== start) break;
      }
      try {
        const b = await fetchBytes(url);
        if (!b || !b.length) throw new Error("空回應");
        parts.push(b);
        failures = 0;
        onProgress(parts.length, Math.max(totalKnown, parts.length));
      } catch (e) {
        failures++;
        if (failures >= 3) break; // 連續補抓失敗視為到片尾
      }
      idx++;
      if (idx - start > 5000) break;
    }
    if (!parts.length) throw new Error("segment 補抓失敗（可能路徑非數字編號）");
    return { blob: new Blob(parts, { type: mime }), ext };
  }

  function setProgress(item, pct, text) {
    item._progressPct = pct;
    item._progressText = text || "";
    if (item._prog) {
      item._prog.classList.add("on");
      const f = item._prog.firstElementChild;
      if (f) f.style.width = pct + "%";
    }
    if (item._progLabel) {
      item._progLabel.classList.add("on");
      item._progLabel.textContent = text || "";
    }
    if (item._mirrorTo) {
      const m = item._mirrorTo;
      m._progressPct = pct;
      m._progressText = text || "";
      if (m._prog) {
        m._prog.classList.add("on");
        const mf = m._prog.firstElementChild;
        if (mf) mf.style.width = pct + "%";
      }
      if (m._progLabel) { m._progLabel.classList.add("on"); m._progLabel.textContent = text || ""; }
    if (m._progRow) m._progRow.classList.add("on");
    }
    if (item._progRow) item._progRow.classList.add("on");
  }
  let activeAbort = null;
  function cancelDownload(item) {
    // The AbortController lives on whichever item actually started the
    // download (the HLS card when a blob/MSE card routes through HLS, and
    // is created asynchronously after maybeLoadVariants). Resolve it from
    // every possible owner plus the global active controller so ANY card's
    // cancel button stops the download.
    const controllers = new Set();
    const push = (c) => { if (c) controllers.add(c); };
    push(item && item._abort);
    push(item && item._mirrorTo && item._mirrorTo._abort);
    const owner = items.find((i) => i._mirrorTo === item);
    push(owner && owner._abort);
    push(activeAbort);
    let aborted = 0;
    controllers.forEach((c) => { try { c.abort(); aborted++; } catch (e) {} });
    diag("download-cancel-requested", { kind: item && item.kind, global: !!activeAbort, aborted });
    toast(aborted ? "正在取消下載…" : "找不到正在進行的下載（可能已完成）", !aborted);
    // v1.1.12 route-window cancel: when the routed HLS operation never
    // started (maybeLoadVariants in flight/hung, or a blocked re-entry),
    // abort() is a no-op and no finally() will ever clear the UI — the
    // bar hangs at 0% forever (diag #12). Force-clear ONLY that window:
    // the route marks its origin card (_alsoDownloading) and the partner
    // HLS card lacks _downloading. Kill the bar now, release the guard,
    // consume the ticket. When the operation IS running, its own finally
    // clears idempotently — don't touch it.
    if (aborted) {
      const origin = item && item._alsoDownloading ? item
        : (item && item._mirrorTo && item._mirrorTo._alsoDownloading ? item._mirrorTo : null);
      const partner = origin ? items.find((i) => i !== origin && i._mirrorTo === origin) : null;
      if (origin && partner && !partner._downloading) {
        for (const it2 of [origin, partner]) { it2._routeAc = null; clearProgress(it2); }
        if (activeAbort && controllers.has(activeAbort)) activeAbort = null;
      }
    }
  }
  function showProgressRow(item) {
    item._downloading = true;
    if (item._progRow) item._progRow.classList.add("on");
    if (item._mirrorTo && item._mirrorTo._progRow) item._mirrorTo._progRow.classList.add("on");
  }
  function clearProgress(item) {
    if (item._mirrorTo) {
      const m = item._mirrorTo;
      m._downloading = false; m._alsoDownloading = false; m._progressPct = 0; m._progressText = "";
      m._ytRouteTried = false;
      if (m._prog) { m._prog.classList.remove("on"); const mf = m._prog.firstElementChild; if (mf) mf.style.width = "0%"; }
      if (m._progLabel) { m._progLabel.classList.remove("on"); m._progLabel.textContent = ""; }
      if (m._progRow) m._progRow.classList.remove("on");
      item._mirrorTo = null;
    }
    if (item._progRow) item._progRow.classList.remove("on");
    item._downloading = false;
    item._progressPct = 0;
    item._progressText = "";
    item._ytRouteTried = false;
    if (item._btn) item._btn.disabled = false;
    if (item._prog) { item._prog.classList.remove("on"); const f = item._prog.firstElementChild; if (f) f.style.width = "0%"; }
    if (item._progLabel) { item._progLabel.classList.remove("on"); item._progLabel.textContent = ""; }
  }

  function findHlsItem() {
    // Prefer a media playlist; fall back to a master playlist.
    const hlsItems = items.filter((i) => i.kind === "hls" && i.url);
    if (!hlsItems.length) return null;
    return hlsItems.find((i) => i.url.indexOf("mixed") !== -1) || hlsItems.find((i) => !/index\.m3u8(\?|#|$)/i.test(i.url)) || hlsItems[0];
  }

  function startDownload(item) {
    // Guard: only one download at a time. A second MSE collection would
    // fight the first over seek/play, and a second stream fetch wastes the
    // one-shot signed URL. Suggest cancel-first instead.
    if (activeAbort) {
      const owner = items.find((i) => i._abort === activeAbort);
      // v1.1.12 route re-entry: the via-HLS branch below creates the
      // controller, tickets the HLS card (_routeAc) and re-clicks its
      // button; that handler awaits maybeLoadVariants (~1 s of network)
      // and THEN calls startDownload(hls) again. The re-entry IS the same
      // download — let it through (the hls branch consumes the ticket).
      // Diag #12 (kantv.app): without this the route blocked on its own
      // busy guard and the blob card hung at 0% forever.
      const reentry = !!item._routeAc && item._routeAc === activeAbort;
      if (owner && owner !== item && !reentry) {
        toast("已有下載進行中，請先按「✕ 取消」結束後再下載另一張卡。", true);
        diag("download-blocked-busy", { owner: owner.kind || owner.tag, want: item.kind || item.tag });
        return;
      }
    }
    // One-click whole file: if an HLS playlist was captured on this page,
    // downloading any card goes through the complete playlist first.
    if (item.kind !== "hls" && !item.ytStream) {
      const hls = findHlsItem();
      if (hls) {
        diag("download-via-hls", { from: item.kind, hlsUrl: redactUrl(hls.url) });
        // Show the same progress on BOTH the clicked card and the HLS card.
        const origSet = item._setProgress || null;
        hls._mirrorTo = item;
        item._downloading = true;
        item._alsoDownloading = true;
        // Create the AbortController now (before the HLS card's own
        // startDownload runs) so cancelling during the playlist fetch
        // already aborts.
        const ac = new AbortController();
        item._abort = ac;
        if (!hls._abort) hls._abort = ac;
        activeAbort = ac;
        setProgress(item, 0, "下載中 0%（經 HLS 清單整片下載）");
        hls._routeAc = ac;  // one-shot route ticket for the re-entry (v1.1.12)
        if (hls._btn) hls._btn.click();
        else startDownload(hls);
        return;
      }
    }
    // YT blob card -> try ytStream route for MP4 output (v1.1.20).
    // The MSE-mux path outputs WebM (VP9/Opus); the ytStream path fetches
    // the progressive MP4 directly from googlevideo.  Mirrors the via-HLS
    // route: harvest (if needed), then re-enter startDownload on the VID
    // card with a shared AbortController so cancel works from either card.
    if (item.kind === "blob" && isYouTubeWatchPage() && !item.ytStream && !item._ytRouteTried) {
      item._ytRouteTried = true;
      const tryRoute = () => {
        const ytVid = items.find((i) => i.ytStream && i.tag === "VID" && i.pool && i.pool.length);
        if (!ytVid) return false;
        diag("download-via-ytstream", { from: item.kind, itag: ytVid.itag, mime: ytVid.mime || "" });
        ytVid._mirrorTo = item;
        item._downloading = true;
        item._alsoDownloading = true;
        const ac = new AbortController();
        item._abort = ac;
        if (!ytVid._abort) ytVid._abort = ac;
        activeAbort = ac;
        setProgress(item, 0, "下載中 0%（YT 串流）");
        ytVid._routeAc = ac;
        if (ytVid._btn) ytVid._btn.click();
        else startDownload(ytVid);
        return true;
      };
      // Always harvest first (v1.1.22: merges progressive URL into an
      // existing VID card's pool), then route or fall through.
      setProgress(item, 0, "下載中 0%（解析 YT 串流…）");
      harvestYtStreamForDownload().then(() => {
        if (!tryRoute()) {
          clearProgress(item);
          item._downloading = false;
          startDownload(item);  // re-enter; _ytRouteTried=true skips this route
        }
      });
      return;
    }
    const k = item.kind;
    diag("download-click", { kind: k, tag: item.tag || null, ytStream: !!item.ytStream, segGroup: !!item.segGroup, url: redactUrl(item.url || "") });
    if (item.segGroup) {
      if (item._btn) item._btn.disabled = true;
      item._downloading = true;
      const ac = new AbortController();
      item._abort = ac;
      activeAbort = ac;
      setProgress(item, 0, "下載中 0%");
      downloadSegmentsFull(item, (cur, tot) => {
        const pct = Math.min(100, Math.round((cur / Math.max(tot, cur)) * 100));
        setProgress(item, pct, "下載中 " + pct + "%（" + cur + "/" + tot + " 段）");
      }, ac.signal).then(async (r) => {
        // T4 gate: seg-group raw concat may lack moov (fragment-only) -> blocked.
        const gFile3 = buildFilename(item, r.ext);
        const vg3 = await verifyGate(r.blob, gFile3, "seg-group", true);
        if (vg3.blocked) {
          diag("segments-blocked", { file: gFile3, bytes: r.blob.size, reasons: vg3.reasons });
          toast("驗證未過・未存檔（segment 補齊）：" + vg3.reasons.join("；"), true);
        } else {
          diag("segments-saved", { file: gFile3, bytes: r.blob.size });
          saveBlob(r.blob, gFile3);
          toast("已下載整片（依清單/編號補齊） " + gFile3 + (vg3.tier === "warn" ? "・驗證警告" : ""));
        }
      }).catch((e) => { diag("segments-failed", { error: e.message }); toast(e.name === "AbortError" ? "已取消下載" : "整片下載失敗：" + e.message + "（若路徑非數字編號，請改用 HLS 清單項目）", e.name !== "AbortError"); })
        .finally(() => { clearProgress(item); item._abort = null; if (activeAbort === ac) activeAbort = null; });
      return;
    }
    if (k === "blob") {
      const ac = new AbortController();
      item._abort = ac;
      activeAbort = ac;
      item._downloading = true;
      setProgress(item, 0, "下載中 0%（輸出緩衝內容）");
      downloadMse(item, ac.signal, (pct, pos) => {
        setProgress(item, pct, "下載中 " + pct + "%（收集 MSE " + Math.round(pos || 0) + "s）");
      }).then(() => {
        setProgress(item, 100, "下載中 100%（已緩衝）");
      }).catch((e) => {
        diag("mse-failed", { error: e.message });
        if (e.name === "AbortError") toast("已取消下載");
      }).finally(() => {
        clearProgress(item);
        item._abort = null;
        if (activeAbort === ac) activeAbort = null;
      });
      return;
    }
    if (k === "dash") {
      toast("DASH (.mpd) download is not supported in this build.", true);
      return;
    }
    if (k === "hls") {
      if (item.format === "m3u8") {
        fetchBytes(item.url).then((b) => {
          const text = bytesToText(b);
          saveBlob(new Blob([text], { type: "application/vnd.apple.mpegurl" }), buildFilename(item, "m3u8"));
          toast("Saved playlist");
        }).catch((e) => toast("Failed: " + e.message, true));
        return;
      }
      if (item._btn) item._btn.disabled = true;
      item._downloading = true;
      // v1.1.12: reuse the controller created by the via-HLS route when
      // this entry carries its live ticket — a cancel clicked during the
      // playlist fetch must already abort it (a late re-entry then dies
      // at downloadHls's first throwIfAborted). A genuine fresh click
      // (ticket gone, or a stale aborted controller left by a cancelled
      // route window) gets a new one.
      const routeAc = item._routeAc && (item._routeAc === activeAbort || item._routeAc.signal.aborted) ? item._routeAc : null;
      item._routeAc = null;
      const ac = routeAc || new AbortController();
      item._abort = ac;
      activeAbort = ac;
      setProgress(item, 0, "下載中 0%");
      downloadHls(item, item.quality, (cur, tot) => {
        const pct = Math.round((cur / tot) * 100);
        setProgress(item, pct, "下載中 " + pct + "%（" + cur + "/" + tot + " 段）");
      }, ac.signal).then(async (r) => {
        diag("hls-saved", { file: buildFilename(item, r.ext), bytes: r.bytes || (r.blob && r.blob.size), streamed: !!r.streamed });
        // T4 gate: non-streamed saves land via saveBlob -> verify first.
        if (!r.streamed && r.blob) {
          const gFile5 = buildFilename(item, r.ext);
          const vg5 = await verifyGate(r.blob, gFile5, "hls", true);
          if (vg5.blocked) { toast("驗證未過・未存檔：" + vg5.reasons.join("；"), true); return; }
          saveBlob(r.blob, gFile5);
          toast("已下載整片 " + gFile5 + "（" + ((r.bytes || 0) / 1048576).toFixed(1) + " MB）" + (vg5.tier === "warn" ? "・驗證警告" : ""));
        } else {
          toast("已下載整片 " + buildFilename(item, r.ext) + "（" + ((r.bytes || 0) / 1048576).toFixed(1) + " MB）");
        }
      }).catch((e) => { diag("hls-failed", { error: e.message }); toast(e.name === "AbortError" ? "已取消下載" : "Download failed: " + e.message, e.name !== "AbortError"); }).finally(() => {
        clearProgress(item);
        item._abort = null;
        if (item._mirrorTo && item._mirrorTo._abort === ac) item._mirrorTo._abort = null;
        if (activeAbort === ac) activeAbort = null;
      });
      return;
    }
    const ext = item.ext || extFor(k);
    if (item.ytStream) {
      // Strategy ladder (SW Range header / page Range header / page query
      // range) fetches the file from the captured signed seeds; the bytes are
      // then handed to chrome.downloads: <= 45 MB as one data URL message,
      // > 45 MB via File System Access (gesture permitting) or an anchor-click
      // blob — runtime.sendMessage caps messages at 64 MiB (v1.1.10).
      if (item._btn) item._btn.disabled = true;
      item._downloading = true;
      // v1.1.20: reuse the controller created by the via-ytStream route when
      // this card carries its live ticket — cancel from the blob card must
      // already abort the stream fetch (same pattern as the HLS branch).
      const routeAcYt = item._routeAc && (item._routeAc === activeAbort || item._routeAc.signal.aborted) ? item._routeAc : null;
      item._routeAc = null;
      const ac = routeAcYt || new AbortController();
      item._abort = ac;
      activeAbort = ac;
      setProgress(item, 0, "下載中 0%");
      // v1.1.22: merge progressive URL from window IPR into the pool before
      // fetching (the rescan-time VISIONOS harvest only adds DASH urls that
      // return fMP4 init segments; itag 18 progressive is in sd.formats).
      harvestYtStreamForDownload().then(() => fetchYtStreamBytes(item, ac.signal, (doneBytes, totalBytes) => {
        const mb = (doneBytes / 1048576).toFixed(1);
        const pct = totalBytes ? Math.min(99, Math.round((doneBytes / totalBytes) * 100)) : 0;
        setProgress(item, pct, totalBytes
          ? "下載中 " + pct + "%（" + mb + "/" + (totalBytes / 1048576).toFixed(1) + " MB）"
          : "下載中 " + mb + " MB");
      })).then(async (r) => {
        throwIfAborted(ac.signal);
        const b = r.bytes;
        if (!b || !b.length) throw new Error("空回應（可能已過期，重新播放幾秒再試）");
        if (b.length < 1024) {
          let sample = "";
          try { sample = new TextDecoder().decode(b.subarray(0, Math.min(64, b.length))); } catch (e) {}
          throw new Error("回應太小（" + b.length + " bytes，可能已過期）: " + sample.replace(/[^\x20-\x7e]/g, "·"));
        }
        const file = buildFilename(item, ext);
        // v1.1.17: dropped the "yt-stream-downloaded" marker line — it sits
        // pre-companion-mux and read like a second (video-only) save in
        // diag #16. Real saves always log: >45MB → yt-stream-anchor-saved,
        // ≤45MB → yt-stream-bg-result; bytes/via duplicate yt-stream-fetched.
        setProgress(item, 100, "下載中 100%");
        // v1.1.11: the VID card IS the download. Diag #10: its 105 MB itag
        // 299 mp4 saved perfectly — video-only, "no sound" — because 299
        // is DASH and the sound lives on the AUD card. When an AUD
        // companion's BYTES speak the same container (byte-level EBML
        // check: a pool fallback can swap webm in for m4a), fetch it too
        // and mux both into one file; any failure falls back to video-only.
        let muxed = null;
        if (item.tag === "VID") {
          const audItem = items.find((i) => i.ytStream && i.tag === "AUD" && i !== item);
          if (audItem) {
            try {
              setProgress(item, 99, "下載中 99%（抓 AUD 合併）");
              const ar = await fetchYtStreamBytes(audItem, ac.signal, null);
              const ab2 = ar.bytes;
              const isWebmB = (x) => x && x.length > 3 && x[0] === 0x1a && x[1] === 0x45 && x[2] === 0xdf && x[3] === 0xa3;
              const vWebm = isWebmB(b), aWebm = isWebmB(ab2);
              diag("yt-stream-companion", { bytes: ab2 ? ab2.length : 0, vWebm, aWebm });
              if (ab2 && ab2.length > 1024 && aWebm === vWebm) {
                muxed = vWebm ? webmMux([b, ab2], ac.signal) : muxIntoSingle([b, ab2], ac.signal, [item.mime || "", audItem.mime || ""]);
                if (muxed) diag("yt-stream-mux-ok", { bytes: muxed.bytes, v: b.length, a: ab2.length, ext });
                else diag("yt-stream-mux-null", { v: b.length, a: ab2.length, ext });
              }
            } catch (e) {
              if (e.name === "AbortError") throw e;
              diag("yt-stream-mux-failed", { error: String((e && e.message) || e) });
            }
          }
        }
        const body = muxed ? muxed.raw : b;
        const muxTag = muxed ? "，VID＋AUD 合併" : "";
        setProgress(item, 100, "下載中 100%");
        // v1.1.10 handoff ladder. Diag #9: itag 299 = 105 MB -> 140 MB base64
        // data URL blew runtime.sendMessage's 64 MiB cap (TypeError at the
        // vdl:download-url hop), and the FSA path can't rescue it because
        // transient user activation expires during a multi-second fetch.
        //   <= 45 MB raw -> proven single data URL message (saveAs etc.)
        //   >  45 MB     -> picker when the gesture is still alive, else the
        //                   content-realm blob + anchor click (saveBlob) —
        //                   the mechanism the MSE path proved live (ids
        //                   1349/1350/1352), no message-size cap at all.
        const dMime = /^(video|audio)\/[a-z0-9.+-]+/i.test(item.mime || "") ? item.mime.split(";")[0].trim()
          : ext === "webm" ? "video/webm" : ext === "m4a" ? "audio/mp4" : "video/mp4";
        const BIG = 45 * 1048576;
        // T4 gate (v1.1.19): one verification for all three save routes below
        // (picker / anchor / base64 handoff) - body is verified exactly once.
        // Blocked -> no file lands on any route; if the gate's await costs the
        // picker its transient activation, the existing catch below degrades
        // to the anchor route (gesture-free, no message-size cap).
        const vgY = await verifyGate(new Blob([body]), file, "yt-stream", !/^audio\//i.test(dMime));
        if (vgY.blocked) {
          toast("驗證未過・未下載：" + vgY.reasons.join("；"), true);
          return;
        }
        if (body.length > BIG && window.showSaveFilePicker) {
          try {
            const fh = await window.showSaveFilePicker({ suggestedName: file });
            const w = await fh.createWritable();
            await w.write(body);
            await w.close();
            diag("yt-stream-picker-saved", { bytes: body.length, file });
            toast("已存 " + file + "（" + (body.length / 1048576).toFixed(1) + " MB" + muxTag + "）");
            return;
          } catch (e) {
            diag("yt-stream-picker-failed", { error: String(e && e.message || e) });
          }
        }
        if (body.length > BIG) {
          saveBlob(new Blob([body], { type: dMime }), file);
          diag("yt-stream-anchor-saved", { bytes: body.length, file, mime: dMime });
          toast("已開始下載 " + file + "（" + (body.length / 1048576).toFixed(1) + " MB" + muxTag + "）");
          return;
        }
        // base64 data URL handoff — chrome.downloads handles the rest.
        let bin = "";
        const CH = 8192;
        for (let i = 0; i < body.length; i += CH) bin += String.fromCharCode.apply(null, body.subarray(i, i + CH));
        const dataUrl = "data:" + dMime + ";base64," + btoa(bin);
        const rr = await sendBg({
          type: "vdl:download-url",
          url: dataUrl,
          filename: settings.filenameStyle === "url" ? undefined : baseName(item),
          ext,
          saveAs: settings.saveAs
        });
        diag("yt-stream-bg-result", { ok: rr && rr.ok, id: rr && rr.id, error: rr && rr.error });
        if (rr && rr.ok) toast("已開始下載 " + file + "（" + (body.length / 1048576).toFixed(1) + " MB" + muxTag + "，背景下載中）");
        else throw new Error((rr && rr.error) || "未知錯誤");
      }).catch(async (e) => {
        if (e.name === "AbortError") {
          toast("已取消下載");
          return;
        }
        const blobItem = items.find((i) => i.kind === "blob");
        if (blobItem) {
          diag("yt-stream-failed-fallback", { error: e.message, blob: true });
          // self-heal: un-done the harvest so the next cycle retries
          // VISIONOS with fresh urls (the failed seeds may be stale/bound).
          ytSigState.done = false;
          ytVisState.lastTry = 0;
          return downloadMse(blobItem, ac.signal, (pct, pos) => {
            setProgress(item, pct, "下載中 " + pct + "%（收集 MSE " + Math.round(pos || 0) + "s）");
          });
        }
        diag("yt-stream-failed", { error: e.message });
        toast("下載失敗: " + e.message, true);
      }).finally(() => {
        clearProgress(item);
        item._abort = null;
        if (activeAbort === ac) activeAbort = null;
      });
      return;
    }
    sendBg({
      type: "vdl:download-url",
      url: item.url,
      filename: settings.filenameStyle === "url" ? undefined : baseName(item),
      ext,
      saveAs: settings.saveAs
      }).then((r) => {
        diag("download-url-result", { ok: r.ok, id: r.id || null, error: r.error || null });
        if (r.ok) toast("Download started");
        else toast("Download failed: " + r.error, true);
      });
  }

  // ---------- UI ----------

  function ensureUi() {
    if (root) return;
    root = document.createElement("div");
    root.className = "vdl-host";
    shadow = root.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = VdlCSS;
    shadow.appendChild(style);

    const rootEl = document.createElement("div");
    rootEl.className = "vdl-root";
    shadow.appendChild(rootEl);

    const backdrop = document.createElement("div");
    backdrop.className = "vdl-modal-backdrop";
    shadow.appendChild(backdrop);

    const toastEl = document.createElement("div");
    toastEl.className = "vdl-toast";
    shadow.appendChild(toastEl);

    rootEl.innerHTML =
      '<div class="vdl-drag"></div>' +
      '<div class="vdl-scroll"></div>' +
      '<div class="vdl-footer">' +
      '  <button class="vdl-iconbtn" data-act="settings" title="Settings 設定">&#9881;</button>' +
      '  <button class="vdl-iconbtn" data-act="history" title="Re-scan page (重新掃描)">&#8635;</button>' +
      '  <button class="vdl-iconbtn" data-act="clear" title="Clear list (清空列表)">&#128465;</button>' +
      '  <span class="vdl-spacer"></span>' +
      '  <button class="vdl-iconbtn" data-act="diag-reset" title="清除診斷 Log (Clear diagnostics)">&#129529;</button>' +
      '  <button class="vdl-iconbtn" data-act="diag" title="匯出診斷 Log (Export diagnostics)">&#128203;</button>' +
      '  <button class="vdl-iconbtn" data-act="pin" title="Pin/Unpin (釘選)">&#128204;</button>' +
      '  <button class="vdl-iconbtn" data-act="help" title="Help (說明)">&#63;</button>' +
      '</div>';

    scrollEl = rootEl.querySelector(".vdl-scroll");

    rootEl.addEventListener("click", (e) => {
      const t = e.target.closest("[data-act]");
      if (!t) return;
      const act = t.getAttribute("data-act");
      if (act === "settings") openSettings();
      else if (act === "history") rescan();
      else if (act === "clear") { items = []; render(); toast("List cleared"); }
      else if (act === "help") { helpVisible = !helpVisible; render(); }
      else if (act === "force") { rescan(); toast("Re-scanned page"); }
      else if (act === "report") { toast("Thanks for the report."); }
      else if (act === "pin") { pinned = !pinned; t.style.background = pinned ? "#2f6df6" : ""; if (pinned) keepAbove(); }
      else if (act === "diag") { exportDiag(false); }
      else if (act === "diag-reset") {
        sendBg({ type: "vdl:diag-reset" }).then(() => toast("診斷 Log 已清除"));
      }
    });

    wireDrag(rootEl, rootEl.querySelector(".vdl-drag"));

    document.documentElement.appendChild(root);
  }

  let pinned = false;
  function keepAbove() {
    if (pinned && root) root.style.zIndex = "2147483647";
  }

  // Render only when something visible changed: rescan() fires every 4s and
  // the MutationObserver fires on every YouTube DOM mutation, so an
  // unconditional innerHTML rebuild would close open menus and rewire every
  // card continuously.
  let lastRenderSig = "";
  function isHiddenCard(i) {
    // v1.1.14: ONE best card per source (field feedback: kantv showed the
    // SEG group card next to the HLS card; YouTube showed AUD next to VID).
    // Passive/artifact cards hide whenever a first-class card exists — the
    // items stay in `items` (companion-mux pairing, diag export and the
    // fallback download path all still see them):
    //   - AUD stream card  → hidden when a VID card exists (the VID card's
    //                        companion mux already bundles the audio)
    //   - blob (MSE) card  → hidden when any ytStream/HLS card exists
    //   - SEG group card   → hidden when an HLS or VID card exists
    const hasYtVid = items.some((j) => j.ytStream && j.tag === "VID");
    const hasHls = items.some((j) => j.kind === "hls");
    if (i.ytStream) return i.tag === "AUD" && hasYtVid;
    if (i.kind === "blob") return items.some((j) => j.ytStream) || hasHls;
    if (i.segGroup) return hasHls || hasYtVid;
    return false;
  }
  function itemsSignature() {
    return [
      open ? 1 : 0, helpVisible ? 1 : 0, premiumDismissed ? 1 : 0, items.length, items.reduce((n, j) => n + (isHiddenCard(j) ? 1 : 0), 0),
      items.map((i) => [
        i.id, i.title, i.tag || "", i.kind, i.segCount || 0,
        i._downloading ? 1 : 0, i._progressPct || 0, i.sigSolved ? 1 : 0,
        Math.round(i.duration || 0), i.variants ? i.variants.length : 0, i.pool ? i.pool.length : 0
      ].join("~")).join("|")
    ].join("#");
  }
  function render(force) {
    if (!scrollEl) return;
    const sig = itemsSignature();
    if (!force && sig === lastRenderSig) return;
    lastRenderSig = sig;
    let html = "";
    if (!premiumDismissed) {
      html +=
        '<div class="vdl-premium">' +
        '  <h3><span class="vdl-gem">&#9670;</span> Video Downloader</h3>' +
        '  <p>Detects MP4, WebM and HLS streams on this page and downloads them in one click.</p>' +
        '  <button class="vdl-x" data-close="premium" title="Dismiss">&#10005;</button>' +
        '</div>';
    }
    const shown = items.filter((i) => !isHiddenCard(i));
    if (!shown.length) {
      html += '<div class="vdl-empty">No media detected yet.<br>Start playing the video, then use Force detection.</div>';
    }
    shown.forEach((it) => { html += mediaCard(it); });
    html += helpCard();
    scrollEl.innerHTML = html;

    scrollEl.querySelectorAll("[data-close='premium']").forEach((b) => b.addEventListener("click", () => { premiumDismissed = true; render(); }));
    shown.forEach((it) => wireCard(it));
    if (helpVisible) scrollEl.querySelector(".vdl-help").style.display = "";
  }

  let helpVisible = false;

  function helpCard() {
    if (!helpVisible) return "";
    return (
      '<div class="vdl-help">' +
      '  <h4>Can\'t see the media you\'re looking for?</h4>' +
      '  <p>Start the video (and skip ads if any) to help detect the media. Or report missing media.</p>' +
      '  <div class="vdl-help-actions">' +
      '    <button class="vdl-btn" data-act="force">Force detection</button>' +
      '    <button class="vdl-btn" data-act="report">Report</button>' +
      '  </div>' +
      '</div>'
    );
  }

  function fmtOpts(it) {
    if (it.kind === "hls") {
      return '<option value="auto">Auto</option><option value="m3u8">HLS (.m3u8)</option>';
    }
    return '<option value="' + extFor(it.kind) + '">' + kindLabel(it.kind) + "</option>";
  }

  function qualOpts(it) {
    if (it.kind === "hls" && it.variants && it.variants.length) {
      let o = '<option value="auto">Auto</option>';
      it.variants.forEach((v, i) => { o += '<option value="' + i + '">' + variantLabel(v, i) + "</option>"; });
      return o;
    }
    return '<option value="auto">' + (it.res || "Auto") + "</option>";
  }

  function resLabel(it) {
    if (it.label) return it.label;
    if (it.res) { const m = it.res.match(/(\d+)x(\d+)/i); if (m) return m[2] + "p"; return it.res; }
    return "";
  }

  function mediaCard(it) {
    const thumbBg = it.thumb ? ' style="background-image:url(' + it.thumb + ')"' : "";
    const dur = fmtDur(it.duration);
    const star = it.source === "dom" ? '<span class="vdl-star">&#9733;</span>' : "";
    const play = '<span class="vdl-play">&#9654;</span>';
    const durTag = dur ? '<span class="vdl-dur">' + dur + "</span>" : "";
    const badgeMain = it.yt ? (it.tag || "YT") : kindLabel(it.kind);
    const badgeCls = it.yt && (it.tag === "DASH" || it.tag === "AUD") ? "vdl-badge vdl-badge3" : "vdl-badge";
    const subLabel = resLabel(it);
    const subBadge = subLabel ? '<span class="vdl-badge vdl-badge2">' + escapeHtml(subLabel) + "</span>" : "";
    const leftCtrl = it.kind === "hls" ? '<select class="vdl-select" data-c="quality">' + qualOpts(it) + "</select>" : "";
    return (
      '<div class="vdl-media" data-id="' + it.id + '">' +
      '  <div class="vdl-media-body">' +
      '    <div class="vdl-thumb"' + thumbBg + ">" + play + star + durTag + "</div>" +
      '    <div class="vdl-media-info">' +
      '      <div class="vdl-media-title"><span class="' + badgeCls + '">' + badgeMain + "</span>" + subBadge + escapeHtml(it.title) + "</div>" +
      "    </div>" +
      "  </div>" +
      '  <div class="vdl-media-bar">' +
      "    " + leftCtrl +
      '    <div class="vdl-menu-wrap">' +
      '      <button class="vdl-download" data-c="download">&#8595; Download</button>' +
      '      <button class="vdl-chev" data-c="chev" title="Options">&#9662;</button>' +
      '      <div class="vdl-menu" data-c="menu">' +
      '        <button data-m="saveas">Download (ask where)</button>' +
      '        <button data-m="rename">Rename</button>' +
      '        <button data-m="copy">Copy URL</button>' +
      "      </div>" +
      "    </div>" +
      "  </div>" +
      '  <div class="vdl-progress-row">' +
      '    <div class="vdl-progress"><i></i></div>' +
      '    <div class="vdl-progress-label"></div>' +
      '    <button class="vdl-cancel" data-c="cancel">&#10005; 取消</button>' +
      '  </div>' +
      "</div>"
    );
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function wireCard(it) {
    const card = scrollEl.querySelector('.vdl-media[data-id="' + it.id + '"]');
    if (!card) return;
    it._btn = card.querySelector('[data-c="download"]');
    it._prog = card.querySelector(".vdl-progress");
    it._progLabel = card.querySelector(".vdl-progress-label");
    it._progRow = card.querySelector(".vdl-progress-row");
    const cancelBtn = card.querySelector('[data-c="cancel"]');
    if (cancelBtn && !cancelBtn._wired) {
      cancelBtn._wired = true;
      cancelBtn.addEventListener("click", (e) => { e.stopPropagation(); cancelDownload(it); });
    }
    if (it._downloading) {
      it._btn.disabled = true;
      if (it._progRow) it._progRow.classList.add("on");
      if (it._prog) { it._prog.classList.add("on"); const f = it._prog.firstElementChild; if (f) f.style.width = (it._progressPct || 0) + "%"; }
      if (it._progLabel) { it._progLabel.classList.add("on"); it._progLabel.textContent = it._progressText || ""; }
    }
    const qual = card.querySelector('[data-c="quality"]');
    const menu = card.querySelector('[data-c="menu"]');
    const chev = card.querySelector('[data-c="chev"]');

    if (qual) {
      qual.value = it.quality || "auto";
      qual.addEventListener("change", () => { it.quality = qual.value; });
    }
    if (it._btn) {
      // render() rebuilds innerHTML on every call; drop listeners from a
      // previous card instance so one click doesn't fire multiple times.
      const old = it._btn._dlHandler;
      if (old) it._btn.removeEventListener("click", old);
      const handler = (e) => {
        e.stopPropagation();
        maybeLoadVariants(it).then(() => startDownload(it));
      };
      it._btn._dlHandler = handler;
      it._btn.addEventListener("click", handler);
    }
    if (chev) {
      chev.addEventListener("click", (e) => {
        e.stopPropagation();
        menu.classList.toggle("open");
      });
    }
    menu.addEventListener("click", (e) => {
      const m = e.target.closest("[data-m]");
      if (!m) return;
      e.stopPropagation();
      const act = m.getAttribute("data-m");
      if (act === "saveas") {
        const was = settings.saveAs;
        settings.saveAs = !was;
        startDownload(it);
        settings.saveAs = was;
      } else if (act === "copy") {
        if (navigator.clipboard) navigator.clipboard.writeText(it.url);
        toast("URL copied");
      } else if (act === "rename") {
        const nv = prompt("Rename", it.title);
        if (nv && nv.trim()) { it.title = nv.trim(); render(); }
      }
      menu.classList.remove("open");
    });
  }

  function defaultFormat(it) {
    if (it.kind === "hls") return "auto";
    return extFor(it.kind);
  }

  async function maybeLoadVariants(it) {
    if (it.kind === "hls" && !it.variants) {
      try {
        const bytes = await fetchBytes(it.url);
        const p = parseM3U8(bytesToText(bytes), it.url);
        if (p.isMaster) it.variants = p.variants;
        render();
      } catch (e) {}
    }
    return Promise.resolve();
  }

  function openSettings() {
    const bd = shadow.querySelector(".vdl-modal-backdrop");
    bd.innerHTML =
      '<div class="vdl-modal">' +
      '  <h3>Settings</h3>' +
      '  <label class="vdl-field"><span>Ask where to save each file</span><input type="checkbox" class="vdl-check" data-s="saveAs"' + (settings.saveAs ? " checked" : "") + "></label>" +
      '  <div class="vdl-field"><span>Filename from</span>' +
      '    <select class="vdl-select" data-s="filenameStyle">' +
      '      <option value="title"' + (settings.filenameStyle === "title" ? " selected" : "") + ">Page title</option>" +
      '      <option value="url"' + (settings.filenameStyle === "url" ? " selected" : "") + ">URL</option>" +
      "    </select>" +
      "  </div>" +
      '  <div class="vdl-modal-actions">' +
      '    <button class="vdl-btn" data-sclose="1">Close</button>' +
      "  </div>" +
      "</div>";
    bd.classList.add("open");
    bd.querySelector('[data-s="saveAs"]').addEventListener("change", (e) => { settings.saveAs = e.target.checked; persist(); });
    bd.querySelector('[data-s="filenameStyle"]').addEventListener("change", (e) => { settings.filenameStyle = e.target.value; persist(); });
    bd.querySelector('[data-sclose="1"]').addEventListener("click", () => bd.classList.remove("open"));
    bd.addEventListener("click", (e) => { if (e.target === bd) bd.classList.remove("open"); });
  }

  function persist() { sendBg({ type: "vdl:set-state", state: settings }); }

  let toastTimer = null;
  function toast(msg, isErr) {
    const t = shadow && shadow.querySelector(".vdl-toast");
    if (!t) return;
    t.textContent = msg;
    t.className = "vdl-toast on" + (isErr ? " err" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = "vdl-toast"; }, 3200);
  }

  function wireDrag(panel, handle) {
    let sx, sy, ox, oy, dragging = false;
    handle.addEventListener("mousedown", (e) => {
      dragging = true;
      sx = e.clientX; sy = e.clientY;
      const r = panel.getBoundingClientRect();
      ox = r.left; oy = r.top;
      e.preventDefault();
    });
    document.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      panel.style.left = ox + (e.clientX - sx) + "px";
      panel.style.top = oy + (e.clientY - sy) + "px";
      panel.style.right = "auto";
    });
    document.addEventListener("mouseup", () => { dragging = false; });
  }

  function togglePanel(force) {
    ensureUi();
    open = force == null ? !open : force;
    const panel = shadow.querySelector(".vdl-root");
    if (panel) panel.classList.toggle("open", open);
    if (open) {
      rescan();
      startPoll();
      sendBg({ type: "vdl:ensure-mse" });
      setTimeout(() => {
        let reported = false;
        const done = (v) => { if (reported) return; reported = true; console.info("[VDL] capture hook (main-world) active =", v); };
        const h = (ev) => { if (ev.data && ev.data.type === "vdl:mse-ping-back") done(true); };
        window.addEventListener("message", h);
        setTimeout(() => { window.removeEventListener("message", h); done(false); }, 400);
        try { window.postMessage({ type: "vdl:mse-ping" }, "*"); } catch (e) { done(false); }
      }, 250);
    } else {
      stopPoll();
    }
  }

  function startPoll() {
    stopPoll();
    pollTimer = setInterval(() => { if (open) rescan(); }, 4000);
  }
  function stopPoll() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

  function init() {
    sendBg({ type: "vdl:get-state" }).then((r) => { if (r && r.state) settings = Object.assign(settings, r.state); });
    if (document.readyState === "complete") ensureUi();
    else window.addEventListener("load", ensureUi);
    // YouTube mutates constantly (animations, overlays); throttle rescans to
    // one per 1.5s with a trailing call so late mutations are not lost.
    let moLast = 0, moTimer = null;
    const mo = new MutationObserver(() => {
      if (!open) return;
      const now = Date.now();
      if (now - moLast >= 1500) { moLast = now; rescan(); }
      else if (!moTimer) {
        moTimer = setTimeout(() => { moTimer = null; moLast = Date.now(); rescan(); }, 1500);
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "currentSrc"] });
    document.addEventListener("click", () => {
      if (!shadow) return;
      shadow.querySelectorAll(".vdl-menu.open").forEach((m) => m.classList.remove("open"));
    });
    window.addEventListener("message", (e) => {
      if (!e.data || e.source !== window) return;
      if (e.data.type === "vdl:toggle") togglePanel();
      else if (e.data.type === "vdl:net-url") {
        if (e.data.yt || (e.data.url && e.data.url.indexOf("googlevideo") !== -1)) addYtStreamUrl(e.data.url, e.data.meta || {});
        else addCapturedUrl(e.data.url);
      }
    });
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === "vdl:toggle") {
      togglePanel();
      return true;
    }
    return false;
  });

  if (document.documentElement) init();
  else document.addEventListener("DOMContentLoaded", init);
})();
