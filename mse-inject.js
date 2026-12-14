(() => {
  "use strict";
  if (window.__VDL_INJ__) return;
  window.__VDL_INJ__ = true;

  // Inject main-hook.js into the page MAIN world via a <script src> that points at the
  // extension's own origin (chrome.runtime.getURL). Inline scripts are blocked by strict
  // CSP ('script-src 'self''), but a src-based script from an origin the page whitelists
  // (many sites allow chrome-extension://<this>/*) executes fine in the main world.
  //
  // This is a FALLBACK/complement to the registered MAIN-world hook (main-hook.js via
  // chrome.scripting in background.js). Both share the __VDL_MAIN_HOOK__ guard, so only
  // one actually installs the hooks.
  function injectSrc() {
    const host = document.head || document.documentElement || document.body;
    if (!host) return false;
    let url;
    try { url = chrome.runtime.getURL("main-hook.js"); } catch (e) { return false; }
    if (!url) return false;
    const s = document.createElement("script");
    s.src = url;
    s.async = false;
    try {
      if (host.parentNode && document.appendChild) { host.insertBefore(s, host.firstChild); }
      else { (document.head || document.body || document).appendChild(s); }
      return true;
    } catch (e) {
      return false;
    }
  }

  let tries = 0;
  (function tryInject() {
    if (injectSrc()) return;
    if (++tries < 300) setTimeout(tryInject, 5);
  })();
})();
