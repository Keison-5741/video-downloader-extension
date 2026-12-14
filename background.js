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

async function fetchAsBase64(url) {
  const res = await fetch(url, { credentials: "include", cache: "no-store" });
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

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== "string") return false;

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
        sendResponse({ ok: true, id });
      } catch (e) {
        sendResponse({ ok: false, error: String(e && e.message || e) });
      }
    })();
    return true;
  }

  if (msg.type === "vdl:fetch-url") {
    (async () => {
      try {
        const r = await fetchAsBase64(msg.url);
        sendResponse({ ok: true, result: r });
      } catch (e) {
        sendResponse({ ok: true, result: { ok: false, error: String(e && e.message || e) } });
      }
    })();
    return true;
  }

  return false;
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
