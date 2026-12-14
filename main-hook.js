(() => {
  "use strict";
  if (window.__VDL_MAIN_HOOK__) return;
  window.__VDL_MAIN_HOOK__ = true;

  var CAP = 1024 * 1024 * 1024;

  // ---- MSE appendBuffer capture ----
  if (!window.__VDL_MSE_HOOKED__) {
    window.__VDL_MSE_HOOKED__ = true;
    var store = (window.__VDL_MSE__ = window.__VDL_MSE__ || { map: new Map(), order: [] });
    var appends = 0, grandTotal = 0, capped = false;

    function entryFor(sb) {
      var e = store.map.get(sb);
      if (!e) { e = { chunks: [], total: 0, seen: new Set(), dup: 0 }; store.map.set(sb, e); store.order.push(sb); }
      return e;
    }
    function bytesFrom(buf) {
      try {
        if (buf instanceof ArrayBuffer) return new Uint8Array(buf.slice(0));
        if (buf && buf.buffer instanceof ArrayBuffer) return new Uint8Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
      } catch (e) {}
      return null;
    }
    function fingerprint(b) {
      // cheap stable key: length + first/last bytes + middle sample
      var n = b.length, h = n;
      if (n > 0) { h = (h * 31 + b[0]) ^ (h * 31 + b[n - 1]) ^ (h * 31 + b[(n / 2) | 0]); }
      return n + ":" + h;
    }
    function install() {
      if (typeof self.SourceBuffer === "undefined") return false;
      var proto = self.SourceBuffer.prototype;
      if (!proto || proto.__vdlHooked) return true;
      proto.__vdlHooked = true;
      var origAppend = proto.appendBuffer;
      proto.appendBuffer = function (buf) {
        try {
          var b = bytesFrom(buf);
          if (b && b.length) {
            var fp = fingerprint(b);
            var e = entryFor(this);
            if (e.seen.has(fp)) {
              // Same chunk re-appended (e.g. after a seek the player re-sends
              // an already-captured segment): keep the first copy so the
              // collected fMP4 stays a clean, ordered stream.
              e.dup++;
            } else if (!capped && grandTotal + b.length <= CAP) {
              appends++; grandTotal += b.length;
              e.seen.add(fp); e.chunks.push(b); e.total += b.length;
            } else if (!capped) { capped = true; }
          }
        } catch (e) {}
        return origAppend.apply(this, arguments);
      };
      console.info("[VDL-MSE] MAIN-world hook active (main-hook.js)");
      return true;
    }
    install();
    if (typeof self.SourceBuffer === "undefined") {
      var iv = setInterval(function () { if (install()) clearInterval(iv); }, 30);
      setTimeout(function () { clearInterval(iv); }, 5000);
    }

    window.addEventListener("message", function (e) {
      var d = e.data;
      if (!d) return;
      if (d.type === "vdl:mse-ping") { try { window.postMessage({ type: "vdl:mse-ping-back" }, "*"); } catch (_) {} return; }
      if (d.type === "vdl:mse-stats") {
        var tn = 0, td = 0;
        try { store.order.forEach(function (sb) { var en = store.map.get(sb); tn += en ? en.total : 0; td += en ? en.dup : 0; }); } catch (e) {}
        try { window.postMessage({ type: "vdl:mse-stats-back", id: d.id, stats: { hooked: true, buffers: store.order.length, totalBytes: tn, appends: appends, capped: capped, dup: td } }, "*"); } catch (_) {}
        return;
      }
      if (d.type !== "vdl:mse-get") return;
      var out = [], transfer = [], totalBytes = 0, totalDup = 0;
      try {
        store.order.forEach(function (sb) {
          var en = store.map.get(sb);
          totalBytes += en ? en.total : 0;
          totalDup += en ? en.dup : 0;
          if (en && en.total > 0) {
            var merged = new Uint8Array(en.total); var o = 0;
            for (var i = 0; i < en.chunks.length; i++) { merged.set(en.chunks[i], o); o += en.chunks[i].length; }
            out.push(merged.buffer); transfer.push(merged.buffer);
          }
        });
      } catch (e) {}
      var stats = { hooked: true, buffers: store.order.length, totalBytes: totalBytes, appends: appends, capped: capped, dup: totalDup };
      try { window.postMessage({ type: "vdl:mse-data", id: d.id, buffers: out, stats: stats }, "*", transfer); }
      catch (e) {}
    });
  }

  // ---- capture signed stream urls (YouTube videoplayback) + generic media/segment requests ----
  if (!window.__VDL_NET_HOOKED__) {
    window.__VDL_NET_HOOKED__ = true;
    var netSeen = {};
    function emitNet(u) {
      try {
        if (!u || typeof u !== "string" || u.indexOf("://") === -1) return;
        // Skip S-ABR control session URLs: the player tracks are delivered
        // via MSE, so these are not downloadable media files. Detect via the
        // sabr=1 marker (the endpoint answers application/vnd.yt-ump).
        if (/[?&]sabr=1(?:&|$)/.test(u)) return;
        var isYt = u.indexOf("videoplayback") !== -1 && u.indexOf("googlevideo") !== -1;
        var path = u.split(/[?#]/)[0].toLowerCase();
        var isMedia = /\.(m3u8|mpd|ts|m4s|mp4|m4v|webm|mov)(\.|$)/.test(path) || path.endsWith(".m3u8") || path.endsWith(".mpd");
        if (!isYt && !isMedia) return;
        var base = u.replace(/[?&]range=[^&]*/, "");
        if (netSeen[base]) return;
        netSeen[base] = true;
        window.postMessage({ type: "vdl:net-url", url: base }, "*");
      } catch (e) {}
    }
    var origFetch = window.fetch;
    if (origFetch) {
      window.fetch = function () {
        try { var a0 = arguments[0]; if (typeof a0 === "string") emitNet(a0); else if (a0 && a0.url) emitNet(a0.url); } catch (e) {}
        return origFetch.apply(this, arguments);
      };
    }
    var origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function () {
      try { if (typeof arguments[1] === "string") emitNet(arguments[1]); } catch (e) {}
      return origOpen.apply(this, arguments);
    };
    console.info("[VDL-NET] stream-url capture active (main-hook.js)");
  }
})();
