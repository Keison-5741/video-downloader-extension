const STATE_KEY = "vdl:state";

function defaultState() {
  return { saveAs: false, filenameStyle: "title" };
}

function getState(cb) {
  chrome.storage.sync.get(STATE_KEY, (res) => {
    cb(Object.assign(defaultState(), res[STATE_KEY] || {}));
  });
}

function bufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function sanitizeFilename(name, fallback) {
  let s = String(name || "").trim();
  s = s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").replace(/\s+/g, " ").trim();
  s = s.replace(/\.\./g, "").slice(0, 180);
  return s || fallback || "video";
}

async function swFetch(url, headers) {
  // Signed googlevideo URLs need no cookies; credentials:"include" from the
  // extension origin triggers CORS rejection ("Failed to fetch"). Try omit
  // first, then include as a fallback.
  try {
    return await fetch(url, { credentials: "omit", cache: "no-store", headers });
  } catch (e1) {
    try {
      return await fetch(url, { credentials: "include", cache: "no-store", headers });
    } catch (e2) {
      throw new Error(String(e2 && e2.name || "fetch") + ": " + String(e2 && e2.message || e2));
    }
  }
}

async function fetchAsBase64(url, referer) {
  const headers = {};
  if (referer) headers.Referer = referer;
  const res = await swFetch(url, headers);
  if (!res.ok) {
    return { ok: false, status: res.status, error: "HTTP " + res.status };
  }
  const buf = await res.arrayBuffer();
  return {
    ok: true,
    status: res.status,
    contentType: res.headers.get("content-type") || "",
    base64: bufferToBase64(buf),
    bytes: buf.byteLength
  };
}

async function fetchRangeAsBase64(url, referer, start, end, session) {
  const headers = { Range: "bytes=" + start + "-" + end };
  if (referer) headers.Referer = referer;
  if (session) headers["X-Playback-Session-Id"] = session;
  const res = await swFetch(url, headers);
  if (!res.ok) {
    // 416 responses still carry the file size: bytes */TOTAL
    let total416 = null;
    const cr0 = res.headers.get("content-range");
    if (cr0) { const m0 = /bytes \*\/(\d+)/.exec(cr0); if (m0) total416 = parseInt(m0[1], 10); }
    // googlevideo 403s often carry a short reason in the body — keep it for diag
    let body = "";
    try { body = (await res.text()).slice(0, 400); } catch (_) {}
    return { ok: false, status: res.status, total: total416, errorBody: body, error: "HTTP " + res.status };
  }
  let total = null;
  const cr = res.headers.get("content-range");
  if (cr) {
    const m = /bytes\s+(\d+)-(\d+)\/(\d+)/.exec(cr);
    if (m) total = parseInt(m[3], 10);
  }
  const buf = await res.arrayBuffer();
  if (!buf.byteLength) return { ok: false, error: "empty range" };
  return {
    ok: true,
    status: res.status,
    contentType: res.headers.get("content-type") || "",
    base64: bufferToBase64(buf),
    bytes: buf.byteLength,
    total
  };
}

const DIAG_KEY = "vdl:diag";
const DIAG_MAX = 300;
let diagLines = null;
function diagLoad() {
  return new Promise((resolve) => {
    if (diagLines) return resolve(diagLines);
    chrome.storage.local.get(DIAG_KEY, (res) => {
      diagLines = (res && res[DIAG_KEY]) || [];
      resolve(diagLines);
    });
  });
}
async function diagAdd(line) {
  const arr = await diagLoad();
  arr.push(line);
  if (arr.length > DIAG_MAX) arr.splice(0, arr.length - DIAG_MAX);
  chrome.storage.local.set({ [DIAG_KEY]: arr });
}
function redactUrlText(u) {
  const s = String(u || "");
  // data: URLs have no query to redact — the whole base64 payload would go
  // into the diag ring (diag #4: a 12 MB audio download made a 16 MB log).
  if (s.indexOf("data:") === 0) {
    const semi = s.indexOf(";");
    const mime = semi > -1 ? s.slice(5, semi) : "?";
    return "data:" + mime + ";base64,…(" + s.length + " chars)";
  }
  return s.replace(/([?&][^=&\s]+)=[^&\s]*/g, "$1=…");
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== "string") return false;

  if (msg.type === "vdl:diag") {
    const r = msg.rec || {};
    const data = r.data ? JSON.stringify(r.data) : "";
    diagAdd((r.t || new Date().toISOString()) + " " + (r.event || "?") + " " + redactUrlText(r.page || "") + " " + redactUrlText(data));
    return false;
  }

  if (msg.type === "vdl:diag-get") {
    diagLoad().then((arr) => sendResponse({ ok: true, lines: arr.slice() }));
    return true;
  }

  if (msg.type === "vdl:diag-reset") {
    diagLines = [];
    chrome.storage.local.set({ [DIAG_KEY]: [] });
    sendResponse({ ok: true, lines: [] });
    return true;
  }

  if (msg.type === "vdl:ensure-mse") {
    ensureMainHook();
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === "vdl:get-state") {
    getState((s) => sendResponse({ ok: true, state: s }));
    return true;
  }

  if (msg.type === "vdl:set-state") {
    getState((cur) => {
      const next = Object.assign(cur, msg.state || {});
      chrome.storage.sync.set({ [STATE_KEY]: next }, () => {
        sendResponse({ ok: true, state: next });
      });
    });
    return true;
  }

  if (msg.type === "vdl:download-url") {
    (async () => {
      try {
        const s = await new Promise((r) => getState(r));
        const filename = msg.filename
          ? sanitizeFilename(msg.filename, "video") + (msg.ext ? "." + msg.ext : "")
          : undefined;
        const id = await chrome.downloads.download({
          url: msg.url,
          filename,
          saveAs: !!msg.saveAs || s.saveAs,
          conflictAction: "uniquify"
        });
        diagAdd(new Date().toISOString() + " bg-download-ok id=" + id + " " + redactUrlText(msg.url || ""));
        sendResponse({ ok: true, id });
      } catch (e) {
        diagAdd(new Date().toISOString() + " bg-download-failed " + String(e && e.message || e) + " " + redactUrlText(msg.url || ""));
        sendResponse({ ok: false, error: String(e && e.message || e) });
      }
    })();
    return true;
  }

  if (msg.type === "vdl:hls-download") {
    (async () => {
      try {
        const s = await new Promise((r) => getState(r));
        const filename = sanitizeFilename(msg.filename || "download", "download") + "." + (msg.ext || "ts");
        // Stream segments in playlist order into one part-file via OPFS-like
        // sequential fetch+append is not available in SW; instead download
        // each segment as part and let content merge — here we fetch the
        // whole playlist server-side and return a single data URL is too
        // large, so fall through: content handles merging. This handler
        // exists as a progress/heartbeat sink.
        diagAdd(new Date().toISOString() + " bg-hls-start file=" + filename + " segs=" + (msg.segments || 0) + " " + redactUrlText(msg.url || ""));
        sendResponse({ ok: true, filename });
      } catch (e) {
        sendResponse({ ok: false, error: String(e && e.message || e) });
      }
    })();
    return true;
  }

  if (msg.type === "vdl:fetch-url") {
    (async () => {
      try {
        const r = await fetchAsBase64(msg.url, msg.referer);
        sendResponse({ ok: true, result: r });
      } catch (e) {
        diagAdd(new Date().toISOString() + " bg-fetch-failed " + String(e && e.message || e));
        sendResponse({ ok: true, result: { ok: false, error: String(e && e.message || e) } });
      }
    })();
    return true;
  }

  if (msg.type === "vdl:fetch-range") {
    (async () => {
      try {
        const r = await fetchRangeAsBase64(msg.url, msg.referer, msg.start, msg.end, msg.session);
        sendResponse({ ok: true, result: r });
      } catch (e) {
        const host = (() => { try { return new URL(msg.url).hostname; } catch (_) { return "?"; } })();
        diagAdd(new Date().toISOString() + " bg-fetch-range-failed host=" + host + " " + String(e && e.message || e));
        sendResponse({ ok: true, result: { ok: false, error: String(e && e.message || e) } });
      }
    })();
    return true;
  }

  return false;
});

chrome.downloads.onChanged.addListener((d) => {
  try {
    const st = d.state && d.state.current;
    const err = d.error && d.error.current;
    if (st === "complete" || st === "interrupted" || err) {
      diagAdd(new Date().toISOString() + " bg-download-changed id=" + d.id + " state=" + (st || "") + " err=" + (err || ""));
    }
  } catch (e) {}
});

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || tab.id == null) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "vdl:toggle" }, { frameId: 0 });
  } catch (e) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, frameId: 0 },
        files: ["content.js"]
      });
      await chrome.tabs.sendMessage(tab.id, { type: "vdl:toggle" }, { frameId: 0 });
    } catch (_) {}
  }
});

const MAIN_HOOK_ID = "vdl-main-hook";

function ensureMainHook() {
  chrome.scripting
    .getRegisteredContentScripts({ ids: [MAIN_HOOK_ID] })
    .then((list) => {
      if (!list || !list.length) {
        return chrome.scripting.registerContentScripts([
          {
            id: MAIN_HOOK_ID,
            world: "MAIN",
            matches: ["<all_urls>"],
            js: ["main-hook.js"],
            runAt: "document_start",
            allFrames: true,
            matchAboutBlank: true
          }
        ]);
      }
    })
    .catch(() => {});
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.action.setBadgeText({ text: "" });
  ensureMainHook();
});

chrome.runtime.onStartup.addListener(() => {
  ensureMainHook();
});
