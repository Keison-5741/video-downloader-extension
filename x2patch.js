// x2patch.js — X2′: flat-fragment MP4 → progressive MP4.
// Task 2 (PS 之十七＋之十八): mux.js remux output carries a full-fragment moov
// (empty stbl) + flat moof runs + mvex. VLC-family demuxers probe fragments,
// flood the ES buffer (DemuxFrag) and starve video — "audio only". X2′ rebuilds
// complete stbl sample tables from the trun entries, keeps vmhd/smhd＋dinf,
// drops mvex＋moof and emits plain [ftyp][moov][mdat][mdat] — every player
// reads it through stbl. Offline proof: stblfill.py 659,136,052 → 658,161,673 B,
// VLC "Received first picture" ＋ ffprobe all green. This file is the faithful
// JS port; tools/x2-test.cjs verifies byte-identity against the Python proof.
// Scope v1: exactly 2 traks (1 vide ＋ 1 soun), 1 moof＋1 mdat per track
// (mux.js output shape). Throws on anything else — caller keeps the raw blob.
(function (root) {
  "use strict";

  function X2Patch(bytes) {
    if (!(bytes instanceof Uint8Array)) throw new Error("x2: need Uint8Array");
    const N = bytes.length;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u32 = (o) => dv.getUint32(o); // big-endian (default)
    const i32 = (o) => dv.getInt32(o);
    const cc = (o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);

    function kids(o0, o1) {
      const out = [];
      let o = o0;
      while (o + 8 <= o1) {
        const t = cc(o + 4);
        let s = u32(o);
        if (s === 0) s = o1 - o;
        if (s < 8) break;
        out.push({ o, t, s });
        o += s;
      }
      return out;
    }
    function sl(a, b) { return bytes.subarray(a, b); }
    function concat(parts) {
      let n = 0;
      for (const p of parts) n += p.length;
      const out = new Uint8Array(n);
      let o = 0;
      for (const p of parts) { out.set(p, o); o += p.length; }
      return out;
    }
    function boxB(t, payload) {
      const out = new Uint8Array(8 + payload.length);
      const d = new DataView(out.buffer);
      d.setUint32(0, 8 + payload.length);
      for (let i = 0; i < 4; i++) out[4 + i] = t.charCodeAt(i);
      out.set(payload, 8);
      return out;
    }
    function fbB(t, ver, flags, payload) {
      const f = new Uint8Array(4);
      new DataView(f.buffer).setUint32(0, ((ver << 24) | flags) >>> 0);
      return boxB(t, concat([f, payload]));
    }
    function be32(v) { const a = new Uint8Array(4); new DataView(a.buffer).setUint32(0, v >>> 0); return a; }
    function be32s(v) { const a = new Uint8Array(4); new DataView(a.buffer).setUint32(0, v | 0); return a; }

    // ---- top-level walk ----
    const top = kids(0, N);
    const ftypK = top[0];
    if (!ftypK || ftypK.t !== "ftyp") throw new Error("x2: first box not ftyp");
    const moovK = top.find((k) => k.t === "moov");
    if (!moovK) throw new Error("x2: no moov");
    const mo = moovK.o, ms = moovK.s;
    const moofList = top.filter((k) => k.t === "moof");
    const mdatList = top.filter((k) => k.t === "mdat");
    if (!moofList.length) throw new Error("x2: no moof (already progressive?)");
    if (mdatList.length !== moofList.length) throw new Error("x2: moof/mdat count " + moofList.length + "/" + mdatList.length);
    if (moofList.length !== 2) throw new Error("x2: v1 supports 2 moofs, got " + moofList.length);

    // ---- moov: traks ----
    const moovKids = kids(mo + 8, mo + ms);
    const trakList = moovKids.filter((k) => k.t === "trak");
    const traks = trakList.map(readTrak);
    const vT = traks.find((t) => t.htype === "vide");
    const aT = traks.find((t) => t.htype === "soun");
    if (!vT || !aT) throw new Error("x2: need vide＋soun traks");
    if (vT.tid === aT.tid) throw new Error("x2: trak ids collide");

    function readTrak(k) {
      const hk = {};
      for (const c of kids(k.o + 8, k.o + k.s)) hk[c.t] = c;
      if (!hk.tkhd || !hk.mdia) throw new Error("x2: trak missing tkhd/mdia");
      const tkhd = hk.tkhd, mdia = hk.mdia;
      const tver = bytes[tkhd.o + 8];
      const tid = u32(tkhd.o + (tver === 0 ? 20 : 32));
      const mk = {};
      for (const c of kids(mdia.o + 8, mdia.o + mdia.s)) mk[c.t] = c;
      if (!mk.hdlr || !mk.mdhd || !mk.minf) throw new Error("x2: mdia missing hdlr/mdhd/minf");
      const htype = cc(mk.hdlr.o + 16);
      const mink = kids(mk.minf.o + 8, mk.minf.o + mk.minf.s);
      const stblK = mink.find((c) => c.t === "stbl");
      if (!stblK) throw new Error("x2: minf missing stbl");
      const stk = kids(stblK.o + 8, stblK.o + stblK.s);
      const stsdK = stk.find((c) => c.t === "stsd");
      if (!stsdK) throw new Error("x2: stsd missing");
      const mver = bytes[mk.mdhd.o + 8];
      return {
        tid, htype, tkhd, mdhd: mk.mdhd, hdlr: mk.hdlr, minf: mk.minf,
        tver, mver,
        mts: u32(mk.mdhd.o + (mver === 0 ? 20 : 28)),
        stsd: sl(stsdK.o, stsdK.o + stsdK.s),
        preStbl: concat(mink.filter((c) => c.t !== "stbl").map((c) => sl(c.o, c.o + c.s))),
      };
    }

    // ---- moof: tfdt ＋ trun entries (flags-driven) ----
    function parseTraf(mf) {
      const ck = kids(mf.o + 8, mf.o + mf.s);
      const trafK = ck.find((c) => c.t === "traf");
      if (!trafK) throw new Error("x2: moof without traf");
      const tk = kids(trafK.o + 8, trafK.o + trafK.s);
      const tfdtK = tk.find((c) => c.t === "tfdt");
      const tfhdK = tk.find((c) => c.t === "tfhd");
      const truns = tk.filter((c) => c.t === "trun");
      if (!tfdtK || !truns.length) throw new Error("x2: traf missing tfdt/trun");
      let tfdt;
      if (bytes[tfdtK.o + 8] === 0) tfdt = u32(tfdtK.o + 12);
      else tfdt = u32(tfdtK.o + 12) * 4294967296 + u32(tfdtK.o + 16);
      let tid = null;
      if (tfhdK) tid = u32(tfhdK.o + (bytes[tfhdK.o + 8] === 0 ? 12 : 16));
      function parseTrun(tr) {
        const fl = u32(tr.o + 8) & 0x00ffffff;
        const cnt = u32(tr.o + 12);
        let p = tr.o + 16;
        if (fl & 0x000001) p += 4; // data-offset
        if (fl & 0x000004) p += 4; // first-sample-flags
        // stblfill-style stride solve: entries are [dur, size, (flags), (cts)],
        // stride 8/12/16. mux.js writes the size at +4 even when its flags
        // omit the ISO size bit (kantv audio: flags=0x301, field 2 = AAC frame
        // size, Σ = mdat payload — proven by stblfill + ffprobe + VLC), so the
        // empirical layout beats flags-driven parsing here.
        const avail = tr.o + tr.s - p;
        let stride = 0;
        if (cnt > 0) {
          const q = avail / cnt;
          if (Number.isInteger(q) && (q === 8 || q === 12 || q === 16)) stride = q;
        }
        if (!stride) throw new Error("x2: trun stride unsolved (flags=0x" + fl.toString(16) + " cnt=" + cnt + " avail=" + avail + ")");
        const entries = [];
        for (let j = 0; j < cnt; j++) {
          const du = u32(p), sz = u32(p + 4);
          const cts = stride === 16 ? i32(p + 12) : 0;
          entries.push({ du, sz, cts });
          p += stride;
        }
        return { cnt, entries };
      }
      return { tid, tfdt, truns: truns.map(parseTrun) };
    }

    // ---- sample collection (tfhd track-id primary, 1024-dur heuristic fallback) ----
    const acc = {
      vide: { sizes: [], durs: [], cts: [], tfdt: 0, mdat: null },
      soun: { sizes: [], durs: [], cts: [], tfdt: 0, mdat: null },
    };
    for (const mf of moofList) {
      let mdat = null;
      for (const m of mdatList) if (m.o > mf.o) { mdat = m; break; }
      if (!mdat) throw new Error("x2: moof without following mdat");
      const { tid, tfdt, truns } = parseTraf(mf);
      let key;
      if (tid === vT.tid) key = "vide";
      else if (tid === aT.tid) key = "soun";
      else {
        const first = truns.length && truns[0].entries.length ? truns[0].entries[0] : null;
        key = first && first.du === 1024 ? "soun" : "vide";
      }
      const A = acc[key];
      if (A.mdat) throw new Error("x2: two moofs for one track (v1 scope)");
      A.tfdt = tfdt;
      A.mdat = mdat;
      for (const tr of truns) for (const e of tr.entries) {
        A.sizes.push(e.sz); A.durs.push(e.du); A.cts.push(e.cts);
      }
    }
    for (const key of ["vide", "soun"]) {
      const A = acc[key];
      let ss = 0, sd = 0;
      for (let i = 0; i < A.sizes.length; i++) { ss += A.sizes[i]; sd += A.durs[i]; }
      if (!A.sizes.length) throw new Error("x2: track " + key + " has no samples");
      const pay = A.mdat.s - 8;
      if (ss !== pay) throw new Error("x2: " + key + " Σsizes " + ss + " != mdat payload " + pay);
      A.n = A.sizes.length; A.sd = sd;
    }

    // ---- stbl tables (RLE) ----
    function runs(vals) {
      const out = [];
      for (let i = 0; i < vals.length; i++) {
        const v = vals[i];
        if (out.length && out[out.length - 1][0] === v) out[out.length - 1][1]++;
        else out.push([v, 1]);
      }
      return out;
    }
    function sttsBox(A) {
      const L = runs(A.durs);
      const p = new Uint8Array(4 + L.length * 8);
      const d = new DataView(p.buffer);
      d.setUint32(0, L.length);
      for (let i = 0; i < L.length; i++) { d.setUint32(4 + i * 8, L[i][1]); d.setUint32(8 + i * 8, L[i][0]); }
      return fbB("stts", 0, 0, p);
    }
    function stcoBox(off) {
      if (off > 0xffffffff) throw new Error("x2: offset >4GB (needs co64)");
      return fbB("stco", 0, 0, concat([be32(1), be32(off)]));
    }
    function cttsBox(A) {
      const L = runs(A.cts);
      const p = new Uint8Array(4 + L.length * 8);
      const d = new DataView(p.buffer);
      d.setUint32(0, L.length);
      for (let i = 0; i < L.length; i++) { d.setUint32(4 + i * 8, L[i][1]); d.setInt32(8 + i * 8, L[i][0]); }
      return fbB("ctts", 0, 0, p);
    }
    function stscBox(A) { return fbB("stsc", 0, 0, concat([be32(1), be32(1), be32(A.n), be32(1)])); }
    function stszBox(A) {
      const p = new Uint8Array(8 + A.n * 4);
      const d = new DataView(p.buffer);
      d.setUint32(0, 0);
      d.setUint32(4, A.n);
      for (let i = 0; i < A.n; i++) d.setUint32(8 + i * 4, A.sizes[i]);
      return fbB("stsz", 0, 0, p);
    }

    // ---- trak rebuild (faithful offsets: tkhd dur@28/40, mdhd dur@24/32) ----
    function rebuildTrak(T, A, stcoOff) {
      const dur = A.tfdt + A.sd;
      const tkhdB = sl(T.tkhd.o, T.tkhd.o + T.tkhd.s).slice();
      const tdurOff = T.tver === 0 ? 28 : 40;
      const td = new DataView(tkhdB.buffer);
      if (T.tver === 0) td.setUint32(tdurOff, dur);
      else { td.setUint32(tdurOff, 0); td.setUint32(tdurOff + 4, dur); }
      const mdhdB = sl(T.mdhd.o, T.mdhd.o + T.mdhd.s).slice();
      const mdurOff = T.mver === 0 ? 24 : 32;
      const md = new DataView(mdhdB.buffer);
      if (T.mver === 0) md.setUint32(mdurOff, dur);
      else { md.setUint32(mdurOff, 0); md.setUint32(mdurOff + 4, dur); }
      const hdlrB = sl(T.hdlr.o, T.hdlr.o + T.hdlr.s);
      const stblB = boxB("stbl", concat([T.stsd, sttsBox(A), cttsBox(A), stscBox(A), stszBox(A), stcoBox(stcoOff)]));
      const minfB = boxB("minf", concat([T.preStbl, stblB]));
      const mdiaB = boxB("mdia", concat([mdhdB, hdlrB, minfB]));
      return boxB("trak", concat([tkhdB, mdiaB]));
    }

    // ---- mvhd (movie dur = longest track end, scaled) ----
    const mvhdK = moovKids.find((k) => k.t === "mvhd");
    if (!mvhdK) throw new Error("x2: moov missing mvhd");
    const mvhdB = sl(mvhdK.o, mvhdK.o + mvhdK.s).slice();
    const mvVer = bytes[mvhdK.o + 8];
    const mvTs = u32(mvhdK.o + (mvVer === 0 ? 20 : 28));
    let mvDur = 0;
    for (const key of ["vide", "soun"]) {
      const A = acc[key];
      const T = key === "vide" ? vT : aT;
      const mts = u32(T.mdhd.o + (T.mver === 0 ? 20 : 28));
      const scaled = Math.floor((A.tfdt + A.sd) * mvTs / mts);
      if (scaled > mvDur) mvDur = scaled;
    }
    const mvd = new DataView(mvhdB.buffer);
    if (mvVer === 0) mvd.setUint32(24, mvDur);
    else { mvd.setUint32(32, 0); mvd.setUint32(36, mvDur); }

    // ---- two-pass: dummy stco → size → real offsets ----
    const trakV0 = rebuildTrak(vT, acc.vide, 0);
    const trakA0 = rebuildTrak(aT, acc.soun, 0);
    const newMoovSz = 8 + mvhdB.length + trakV0.length + trakA0.length;
    const payA = ftypK.s + newMoovSz + 8;
    const payV = payA + mdatList[0].s;
    if (payV > 0xffffffff) throw new Error("x2: offset >4GB (needs co64)");
    const payOf = (A) => (A.mdat === mdatList[0] ? payA : payV);
    const trakV = rebuildTrak(vT, acc.vide, payOf(acc.vide));
    const trakA = rebuildTrak(aT, acc.soun, payOf(acc.soun));
    const newMoov = boxB("moov", concat([mvhdB, trakV, trakA]));
    if (newMoov.length !== newMoovSz) throw new Error("x2: moov size drift");

    // ---- assemble: [ftyp][moov][mdat0][mdat1] ----
    const out = new Uint8Array(ftypK.s + newMoovSz + mdatList[0].s + mdatList[1].s);
    out.set(sl(0, ftypK.s), 0);
    out.set(newMoov, ftypK.s);
    out.set(sl(mdatList[0].o, mdatList[0].o + mdatList[0].s), ftypK.s + newMoovSz);
    out.set(sl(mdatList[1].o, mdatList[1].o + mdatList[1].s), ftypK.s + newMoovSz + mdatList[0].s);
    return out;
  }

  root.X2Patch = X2Patch;
  if (typeof module !== "undefined" && module.exports) module.exports = { X2Patch };
})(typeof self !== "undefined" ? self : globalThis);