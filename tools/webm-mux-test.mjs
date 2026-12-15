// v1.1.8 WebM mux — offline harness: same code as content.js, fed the
// probe251/probe248 range captures. Expect byte-identical to merged.webm.
import { readFileSync, writeFileSync } from "node:fs";

const DIAGS = [];
function diag(n, o) { DIAGS.push(n + " " + JSON.stringify(o)); }
function trackKind() { return null; }
function throwIfAborted() {}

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
  return { blob: new Blob([out], { type: "video/webm" }), bytes: out.length };
}

// ── harness main ──
const S = "/home/edison/.hermes/cache/scratch/vdl";
const a = new Uint8Array(readFileSync(S + "/probe251.webm"));
const v = new Uint8Array(readFileSync(S + "/probe248.webm"));
const out = webmMux([a, v], null);
if (!out) {
  console.log("MUX NULL");
  DIAGS.forEach((d) => console.log("  ", d));
  process.exit(1);
}
const buf = Buffer.from(await out.blob.arrayBuffer());
writeFileSync(S + "/merged-js.webm", buf);
console.log("2-track bytes:", out.bytes);
console.log("diags:", DIAGS.join(" | "));
const r = webmParse(new Uint8Array(buf));
console.log("parse-back: hdr", r.headerLen, "clusters", r.clusters.length, "TEs", r.trackEntries.length, "info", !!r.info);

// v1.1.9 N-track regression: 2 audio buffers + 1 video (diag #8 attempt-1 shape)
DIAGS.length = 0;
const outN = webmMux([a, a, v], null);
if (!outN) {
  console.log("N-MUX NULL");
  DIAGS.forEach((d) => console.log("  ", d));
  process.exit(1);
}
const bufN = Buffer.from(await outN.blob.arrayBuffer());
writeFileSync(S + "/merged-js-n.webm", bufN);
console.log("N-track bytes:", outN.bytes);
console.log("N-diags:", DIAGS.join(" | "));
const rN = webmParse(new Uint8Array(bufN));
console.log("N parse-back: hdr", rN.headerLen, "clusters", rN.clusters.length, "TEs", rN.trackEntries.length, "info", !!rN.info);