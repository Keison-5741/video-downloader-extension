// verify.js — Task 4 output validator (video_downloader).
//
// verifyMp4(bytes, opts) -> { tier: "ok"|"warn"|"fail", reasons: [..], info: {..} }
// Pure DataView box walker — no DOM, node-testable via tools/v4-test.cjs.
//
// Spec checks:
//   1 container parseable      2 video track present   3 video codec valid
//   4 video dimensions valid   5 duration > 0          6 audio track valid (if present)
//   7 A/V timeline sane        8 integrity (sample sizes / chunk offsets in range)
//
// Tiers: fail -> caller blocks the save ("不得標記下載成功"); warn -> save + notice.
// opts.expectVideo === false -> audio-only deliverable (per-track split / m4a):
// check 2 becomes "at least one track", 7 skips the A/V comparison.
//
// v1.1.23: fMP4 support — YT DASH streams return fragmented MP4 (moof/mdat
// with mvex).  mux.js preserves the fragment structure, so the output has no
// stbl/stsz sample tables.  Detect fragmentation and count samples from
// moof/trun boxes instead of requiring stbl/stsz.
(function (root) {
  "use strict";

  var VIDEO_CODECS = {
    avc1: 1, avc3: 1, hvc1: 1, hev1: 1, vp08: 1, vp09: 1, av01: 1,
    dvh1: 1, dvhe: 1, dvv1: 1, the1: 1, vpc1: 1, vvi1: 1, vvs1: 1,
  };
  var AUDIO_CODECS = {
    mp4a: 1, "ac-3": 1, "ec-3": 1, "ac-4": 1, opus: 1, alac: 1, mlpa: 1,
  };

  function verifyMp4(bytes, opts) {
    opts = opts || {};
    var expectVideo = opts.expectVideo !== false;
    var reasons = [];
    var info = {};
    var tier = "ok";
    function fail(r) { reasons.push(r); tier = "fail"; }
    function warn(r) { reasons.push(r); if (tier !== "fail") tier = "warn"; }
    function done() { return { tier: tier, reasons: reasons, info: info }; }

    if (!bytes || bytes.length < 8) {
      fail("file too small (<8 B)");
      return done();
    }
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    function u32(o) { return dv.getUint32(o); }
    function u16(o) { return dv.getUint16(o); }
    function u64(o) { return u32(o) * 4294967296 + u32(o + 4); }
    function tag(o) { return String.fromCharCode(bytes[o + 4], bytes[o + 5], bytes[o + 6], bytes[o + 7]); }
    function kids(o0, o1) {
      var out = [], o = o0;
      while (o + 8 <= o1) {
        var s = u32(o);
        if (s === 0) s = o1 - o;          // box extends to container end
        if (s < 8 || o + s > o1) break;   // malformed -> stop (integrity signal)
        out.push({ o: o, t: tag(o), s: s });
        o += s;
      }
      return out;
    }
    function find(ks, t) {
      for (var i = 0; i < ks.length; i++) if (ks[i].t === t) return ks[i];
      return null;
    }

    // ---- (1) container: top-level box chain ----
    var top = kids(0, bytes.length);
    info.topTypes = top.map(function (k) { return k.t; });
    var covered = 0;
    top.forEach(function (k) { covered += k.s; });
    if (covered < bytes.length - 4) warn("box chain covers " + covered + "/" + bytes.length + " B");
    var moovK = find(top, "moov");
    if (!find(top, "ftyp")) warn("no ftyp box");
    if (!moovK) {
      fail("no moov (fragment-only file: styp/moof/mdat without moov)");
      return done();
    }
    var mk = kids(moovK.o + 8, moovK.o + moovK.s);
    info.moovKids = mk.map(function (k) { return k.t; });

    // ---- fragmentation detection (fMP4: moof/mdat with mvex) ----
    var hasMvex = !!find(mk, "mvex");
    var hasMoof = top.some(function (k) { return k.t === "moof"; });
    var isFragmented = hasMvex || hasMoof;
    info.fragmented = isFragmented;
    var fragSamples = 0;
    if (isFragmented) {
      top.forEach(function (k) {
        if (k.t !== "moof") return;
        var mfk = kids(k.o + 8, k.o + k.s);
        mfk.forEach(function (tf) {
          if (tf.t !== "traf") return;
          var trafs = kids(tf.o + 8, tf.o + tf.s);
          trafs.forEach(function (tr) {
            if (tr.t !== "trun" || tr.s < 16) return;
            fragSamples += u32(tr.o + 12);  // trun sample_count (uint32)
          });
        });
      });
      info.fragSamples = fragSamples;
    }

    // ---- (5) duration: mvhd first, track mdhd fallback ----
    var mvhdK = find(mk, "mvhd");
    var mvTs = 0, mvDur = 0, durSec = 0;
    if (mvhdK) {
      var mver = bytes[mvhdK.o + 8];
      mvTs = u32(mvhdK.o + (mver === 0 ? 20 : 28));
      mvDur = mver === 0 ? u32(mvhdK.o + 24) : u64(mvhdK.o + 32);
      if (mvTs === 0) fail("mvhd timescale 0");
      if (mvDur > 0 && mvDur !== 0xFFFFFFFF && mvTs > 0) durSec = mvDur / mvTs;
    } else {
      fail("no mvhd in moov");
    }

    // ---- (2)(3)(4)(6) per-track ----
    var traks = mk.filter(function (k) { return k.t === "trak"; });
    info.tracks = [];
    var hasVideo = false, hasAudio = false;
    var vidDur = 0, audDur = 0, vidDim = [0, 0];
    var sampleTotal = 0, sizeTotal = 0, mdatBytes = 0;
    var badChunks = 0;

    traks.forEach(function (tk) {
      var ck = kids(tk.o + 8, tk.o + tk.s);
      var tkhdK = find(ck, "tkhd");
      var mdiaK = find(ck, "mdia");
      if (!tkhdK || !mdiaK) { fail("trak missing tkhd/mdia"); return; }
      var tver = bytes[tkhdK.o + 8];
      var tw = (u32(tkhdK.o + (tver === 0 ? 84 : 96)) >>> 16);
      var th = (u32(tkhdK.o + (tver === 0 ? 88 : 100)) >>> 16);
      var dk = kids(mdiaK.o + 8, mdiaK.o + mdiaK.s);
      var hdlrK = find(dk, "hdlr");
      var htype = hdlrK
        ? String.fromCharCode(bytes[hdlrK.o + 16], bytes[hdlrK.o + 17], bytes[hdlrK.o + 18], bytes[hdlrK.o + 19])
        : "";
      var mdhdK = find(dk, "mdhd");
      var mver2 = mdhdK ? bytes[mdhdK.o + 8] : 0;
      var mts = mdhdK ? u32(mdhdK.o + (mver2 === 0 ? 20 : 28)) : 0;
      var mdur = mdhdK ? (mver2 === 0 ? u32(mdhdK.o + 24) : u64(mdhdK.o + 32)) : 0;
      var durS = (mts > 0 && mdur > 0 && mdur !== 0xFFFFFFFF) ? mdur / mts : 0;

      var minfK = find(dk, "minf");
      var stblK = minfK ? find(kids(minfK.o + 8, minfK.o + minfK.s), "stbl") : null;
      var stsdK = stblK ? find(kids(stblK.o + 8, stblK.o + stblK.s), "stsd") : null;
      var codec = "";
      var sdims = [0, 0];
      if (stsdK) {
        var ent = stsdK.o + 16; // full box: 8 hdr + 4 ver/flags + 4 entry count
        if (ent + 8 <= stsdK.o + stsdK.s) {
          codec = tag(ent);
          sdims = [u16(ent + 32), u16(ent + 34)];
        }
      }

      // sample table: stsz count + Σsizes, stco range check
      var nSamples = 0, sumSizes = 0;
      if (stblK) {
        var sk = kids(stblK.o + 8, stblK.o + stblK.s);
        var stszK = find(sk, "stsz");
        if (stszK) {
          var uniform = u32(stszK.o + 12);
          var cnt = u32(stszK.o + 16);
          nSamples = cnt;
          if (uniform > 0) sumSizes = cnt * uniform;
          else {
            var p = stszK.o + 20;
            for (var i = 0; i < cnt && p + 4 <= stszK.o + stszK.s; i++, p += 4) sumSizes += u32(p);
          }
        }
        var stcoK = find(sk, "stco");
        if (stcoK) {
          var cn = u32(stcoK.o + 12);
          var q = stcoK.o + 16;
          for (var j = 0; j < cn && q + 4 <= stcoK.o + stcoK.s; j++, q += 4) {
            if (u32(q) >= bytes.length) badChunks++;
          }
        }
      }

      sampleTotal += nSamples;
      sizeTotal += sumSizes;
      var rec = { hdlr: htype, codec: codec, w: tw, h: th, sdims: sdims, durS: Math.round(durS * 1000) / 1000, samples: nSamples, sumSizes: sumSizes };
      info.tracks.push(rec);

      if (htype === "vide") {
        hasVideo = true;
        vidDur = durS;
        vidDim = [tw, th];
        // (3) codec
        if (!VIDEO_CODECS[codec]) fail("video codec unknown: " + (codec || "(none)") + " in trak@" + tk.o);
        // (4) dimensions: tkhd primary, stsd fallback
        var w = tw || sdims[0], h = th || sdims[1];
        if (!(w > 0 && h > 0 && w <= 16384 && h <= 16384)) fail("video dimensions invalid: " + w + "x" + h);
        else info.videoDim = w + "x" + h;
      } else if (htype === "soun") {
        hasAudio = true;
        audDur = durS;
        // (6) audio track valid (if present)
        if (!AUDIO_CODECS[codec]) fail("audio codec unknown: " + (codec || "(none)") + " in trak@" + tk.o);
        if (mts === 0) fail("audio mdhd timescale 0");
        if (nSamples === 0 && !isFragmented) fail("audio track has no samples (stsz empty)");
      } else if (htype) {
        warn("unknown handler type: " + htype);
      } else {
        fail("trak without hdlr");
      }
    });

    top.forEach(function (k) { if (k.t === "mdat") mdatBytes += k.s - 8; });
    info.mdatBytes = mdatBytes;
    info.sampleTotal = sampleTotal;
    info.sizeTotal = sizeTotal;

    // ---- (2) video track presence ----
    if (!hasVideo) {
      if (expectVideo) fail("no video track" + (hasAudio ? " (audio-only file)" : " (no usable tracks)"));
      else if (!hasAudio) fail("no tracks at all");
    }
    if (!traks.length) fail("no trak in moov");

    // ---- (5) duration sanity (mvhd unknown -> track fallback) ----
    if (!(durSec > 0)) {
      var trackMax = 0;
      info.tracks.forEach(function (r) { if (r.durS > trackMax) trackMax = r.durS; });
      if (trackMax > 0) { durSec = trackMax; warn("mvhd duration unknown, using track mdhd"); }
      else fail("duration zero/unknown everywhere");
    }
    info.durSec = Math.round(durSec * 1000) / 1000;

    // ---- (7) A/V timeline sanity ----
    if (hasVideo && hasAudio && vidDur > 0 && audDur > 0) {
      var d = Math.abs(vidDur - audDur);
      var big = Math.max(vidDur, audDur);
      info.avDelta = Math.round(d * 1000) / 1000;
      if (d > Math.max(10, big * 0.10)) fail("A/V timeline skew " + info.avDelta + " s (video " + vidDur + " / audio " + audDur + ")");
      else if (d > Math.max(2, big * 0.02)) warn("A/V timeline drift " + info.avDelta + " s (video " + vidDur + " / audio " + audDur + ")");
    }

    // ---- (8) integrity ----
    if (sampleTotal > 0) {
      if (sizeTotal <= 0) fail("samples present but Σsizes = 0");
      else if (sizeTotal > bytes.length) fail("Σsizes " + sizeTotal + " > file size " + bytes.length);
      if (badChunks > 0) fail(badChunks + " stco chunk offset(s) beyond EOF");
    } else if (isFragmented) {
      if (fragSamples > 0) {
        info.sampleTotal = fragSamples;  // fMP4: samples live in moof/trun
      } else {
        warn("stbl empty (fragment-driven file; moov/mvex without sample tables)");
      }
    } else {
      fail("no samples declared (stsz empty, no mvex)");
    }

    return done();
  }

  root.verifyMp4 = verifyMp4;
  if (typeof module !== "undefined" && module.exports) module.exports = { verifyMp4: verifyMp4 };
})(typeof self !== "undefined" ? self : globalThis);