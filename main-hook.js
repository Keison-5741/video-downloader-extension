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
      if (!e) { e = { chunks: [], total: 0, seen: new Map(), dup: 0, mime: "" }; store.map.set(sb, e); store.order.push(sb); }
      if (!e.mime) { try { e.mime = (sb && sb.mimeType) || ""; } catch (_) {} }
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
    function sameBytes(a, b) {
      if (a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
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
            var prior = e.seen.get(fp) || [];
            var isDup = false;
            for (var i = 0; i < prior.length; i++) if (sameBytes(prior[i], b)) { isDup = true; break; }
            if (isDup) {
              // Same chunk re-appended (e.g. after a seek the player re-sends
              // an already-captured segment): keep the first copy so the
              // collected fMP4 stays a clean, ordered stream.
              e.dup++;
            } else {
              prior.push(b); e.seen.set(fp, prior);
              if (!capped && grandTotal + b.length <= CAP) {
                appends++; grandTotal += b.length;
                e.chunks.push(b); e.total += b.length;
              } else if (!capped) { capped = true; }
            }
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
      if (d.type !== "vdl:mse-get") return;
      var out = [], transfer = [], totalBytes = 0, totalDup = 0, mimes = [], forensics = [];
      try {
        store.order.forEach(function (sb) {
          var en = store.map.get(sb);
          totalBytes += en ? en.total : 0;
          totalDup += en ? en.dup : 0;
          if (en && en.total > 0) {
            var merged = new Uint8Array(en.total); var o = 0;
            for (var i = 0; i < en.chunks.length; i++) { merged.set(en.chunks[i], o); o += en.chunks[i].length; }
            out.push(merged.buffer); transfer.push(merged.buffer);
            mimes.push(en.mime || "");
            // forensic head: does the buffer actually start with an init
            // segment (ftyp…moov), or only moof/mdat fragments?
            var head = [];
            for (var q = 0; q < Math.min(16, merged.length); q++) head.push((merged[q] < 16 ? "0" : "") + merged[q].toString(16));
            var hasFtyp = false, hasMoov = false;
            var lim = Math.min(merged.length, 1 << 20);
            for (var w = 0; w + 8 <= lim; w++) {
              if (!hasFtyp && merged[w + 4] === 102 && merged[w + 5] === 116 && merged[w + 6] === 121 && merged[w + 7] === 112) hasFtyp = true;
              if (merged[w + 4] === 109 && merged[w + 5] === 111 && merged[w + 6] === 111 && merged[w + 7] === 118) { hasMoov = true; break; }
            }
            forensics.push({ mime: en.mime || "", chunks: en.chunks.length, total: en.total, head: head.join(" "), ftyp: hasFtyp, moov: hasMoov });
          }
        });
      } catch (e) {}
      var stats = { hooked: true, buffers: store.order.length, totalBytes: totalBytes, appends: appends, capped: capped, dup: totalDup };
      try { window.postMessage({ type: "vdl:mse-data", id: d.id, buffers: out, mimes: mimes, forensics: forensics, stats: stats }, "*", transfer); }
      catch (e) {}
    });
  }

  // ---- capture stream urls (YouTube videoplayback + generic media) ----
  // YouTube: emit the FULL url (range/sq intact) plus parsed meta, so the
  // content side can keep a per-format pool of candidate seeds and replay
  // them with explicit ranges. Verified against googlevideo (2026-12):
  //   - `range` is NOT part of sparams, so overriding it never breaks the sig
  //   - Range header works (206 + content-range total); `range=` query works
  //     too (200, exact slice, no preflight needed)
  //   - OPTIONS preflight echoes Allow-Headers including Range
  if (!window.__VDL_NET_HOOKED__) {
    window.__VDL_NET_HOOKED__ = true;
    var netSeen = new Map(); // full-url dedupe (insertion-ordered, capped)
    var NET_CAP = 600;
    function qp(u, k) {
      var m = u.match(new RegExp("[?&]" + k + "=([^&]*)"));
      if (!m) return "";
      try { return decodeURIComponent(m[1].replace(/\+/g, " ")); } catch (e) { return m[1]; }
    }
    function hdrsToMap(h) {
      var out = {};
      try {
        if (!h) return out;
        if (typeof h.forEach === "function" && typeof h.entries === "function") {
          h.forEach(function (v, k) { out[String(k).toLowerCase()] = String(v); });
          return out;
        }
        if (Object.prototype.toString.call(h) === "[object Array]") {
          for (var i = 0; i < h.length; i++) if (h[i] && h[i].length > 1) out[String(h[i][0]).toLowerCase()] = String(h[i][1]);
          return out;
        }
        if (typeof h === "object") { for (var k in h) if (Object.prototype.hasOwnProperty.call(h, k)) out[k.toLowerCase()] = String(h[k]); }
      } catch (e) {}
      return out;
    }
    function sessionFrom(cands) {
      for (var i = 0; i < cands.length; i++) {
        var m = hdrsToMap(cands[i]);
        for (var k in m) if (/playback[-_]?session/i.test(k)) return m[k];
      }
      return "";
    }
    function emitNet(u, session) {
      try {
        if (!u || typeof u !== "string" || u.indexOf("://") === -1) return;
        // Skip S-ABR control session URLs: the player tracks are delivered
        // via MSE, so these are not downloadable media files.
        if (/[?&]sabr=1(?:&|$)/.test(u)) return;
        var isYt = u.indexOf("videoplayback") !== -1 && u.indexOf("googlevideo") !== -1;
        var path = u.split(/[?#]/)[0].toLowerCase();
        var isMedia = /\.(m3u8|mpd|ts|m4s|mp4|m4v|webm|mov)(\.|$)/.test(path) || path.endsWith(".m3u8") || path.endsWith(".mpd");
        if (!isYt && !isMedia) return;
        if (netSeen.has(u)) return;
        netSeen.set(u, 1);
        if (netSeen.size > NET_CAP) {
          var oldest = netSeen.keys().next().value;
          netSeen.delete(oldest);
        }
        if (isYt) {
          var meta = {
            itag: qp(u, "itag"),
            ms: qp(u, "ms"),
            mm: qp(u, "mm"),
            mime: qp(u, "mime"),
            sq: qp(u, "sq"),
            range: qp(u, "range"),
            hasSig: /[?&]sig=[^&]/.test(u),
            session: session || ""
          };
          window.postMessage({ type: "vdl:net-url", url: u, yt: true, meta: meta });
        } else {
          window.postMessage({ type: "vdl:net-url", url: u.replace(/[?&]range=[^&]*/, "") });
        }
      } catch (e) {}
    }
    var origFetch = window.fetch;
    if (origFetch) {
      window.fetch = function () {
        try {
          var a0 = arguments[0], a1 = arguments[1];
          var u = typeof a0 === "string" ? a0 : (a0 && a0.url) || "";
          // Capture the player's X-Playback-Session-Id: 2026-12 runtime-issued
          // URLs may be bound to it server-side (issuance-time binding);
          // replaying without the header 403s.
          var sess = sessionFrom(a1 && a1.headers ? [a1.headers] : (a0 && a0.headers ? [a0.headers] : []));
          if (u) emitNet(u, sess);
        } catch (e) {}
        return origFetch.apply(this, arguments);
      };
    }
    var origOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function () {
      try { this.__vdlUrl = typeof arguments[1] === "string" ? arguments[1] : ""; this.__vdlHdrs = {}; } catch (e) {}
      return origOpen.apply(this, arguments);
    };
    var origSetHdr = XMLHttpRequest.prototype.setRequestHeader;
    XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
      try { if (this.__vdlHdrs && k) this.__vdlHdrs[String(k).toLowerCase()] = String(v); } catch (e) {}
      return origSetHdr.apply(this, arguments);
    };
    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function () {
      try {
        if (this.__vdlUrl) {
          var sess = "";
          for (var k in this.__vdlHdrs) if (/playback[-_]?session/i.test(k)) { sess = this.__vdlHdrs[k]; break; }
          emitNet(this.__vdlUrl, sess);
        }
      } catch (e) {}
      return origSend.apply(this, arguments);
    };
    console.info("[VDL-NET] stream-url capture active (main-hook.js)");
  }

  // ---- ytcfg / ytInitialPlayerResponse relay (MAIN world -> content) ----
  // The isolated-world script scan can pick a consent/stub response; the LIVE
  // window.ytInitialPlayerResponse and ytcfg (INNERTUBE_CONTEXT/API key) are
  // the authoritative sources. Content asks via vdl:yt-cfg-get.
  if (!window.__VDL_CFG_HOOKED__) {
    window.__VDL_CFG_HOOKED__ = true;
    window.addEventListener("message", function (e) {
      var d = e.data;
      if (!d || d.type !== "vdl:yt-cfg-get" || e.source !== window) return;
      var out = { type: "vdl:yt-cfg", id: d.id };
      try { if (window.ytInitialPlayerResponse) out.ipr = window.ytInitialPlayerResponse; } catch (_) {}
      try {
        var cfg = window.ytcfg;
        if (cfg && typeof cfg.get === "function") {
          out.apiKey = cfg.get("INNERTUBE_API_KEY") || null;
          var ctx = cfg.get("INNERTUBE_CONTEXT");
          if (ctx) out.context = ctx;
          out.clientVersion = cfg.get("INNERTUBE_CLIENT_VERSION") || null;
          out.visitorData = cfg.get("VISITOR_DATA") || null;
        }
      } catch (_) {}
      try { window.postMessage(out, "*"); }
      catch (_) {
        // structured-clone failure (rare): retry without the big response
        delete out.ipr;
        try { window.postMessage(out, "*"); } catch (__) {}
      }
    });
  }
})();