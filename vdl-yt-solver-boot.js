(() => {
  "use strict";
  if (window.__VDL_YS_BOOT__) return;
  window.__VDL_YS_BOOT__ = true;

  function patchChallengeBuild(len) {
    return Array.from({ length: len }, (_, i) => String.fromCharCode(i)).join("");
  }

  window.addEventListener("message", function (e) {
    const d = e.data;
    if (!d || d.type !== "vdl:yt-solve") return;
    const id = d.id;
    const solve = window.__VDL_YS_SOLVER && window.__VDL_YS_SOLVER.default;
    if (typeof solve !== "function") {
      window.postMessage({ type: "vdl:yt-solve-result", id, ok: false, error: "yt solver not loaded" }, "*");
      return;
    }
    try {
      const q = new URLSearchParams(d.cipher);
      const s = q.get("s");
      if (!s) throw new Error("cipher missing s");
      const sp = q.get("sp") || "sig";
      const url = q.get("url");
      if (!url) throw new Error("cipher missing url");
      const sigChallenge = patchChallengeBuild(s.length);
      const requests = [{ type: "sig", challenges: [sigChallenge] }];
      const u0 = new URL(url);
      const nParam = u0.searchParams.get("n");
      if (nParam) requests.push({ type: "n", challenges: [nParam] });
      const out = solve({ type: "player", player: d.player, requests, output_preprocessed: false });
      if (!out || out.type !== "result") throw new Error("solver error: " + JSON.stringify(out).slice(0, 200));
      const by = {};
      for (const r of out.responses || []) { if (r.type === "result" && r.data) for (const k in r.data) by[k] = r.data[k]; }
      const specStr = by[sigChallenge];
      if (typeof specStr !== "string") throw new Error("sig spec missing");
      const spec = Array.from(specStr).map((c) => c.codePointAt(0));
      const sig = spec.map((i) => s[i]).join("");
      let finalUrl = url + "&" + sp + "=" + sig;
      if (nParam && by[nParam]) {
        const u = new URL(finalUrl);
        u.searchParams.set("n", by[nParam]);
        finalUrl = u.toString();
      }
      window.postMessage({ type: "vdl:yt-solve-result", id, ok: true, url: finalUrl }, "*");
    } catch (err) {
      window.postMessage({ type: "vdl:yt-solve-result", id, ok: false, error: String(err && err.message || err) }, "*");
    }
  });
})();
