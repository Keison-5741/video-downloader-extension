// x2-test.cjs — offline verifier for x2patch.js.
// Runs X2Patch on a real capture and (with cmp) proves byte-identity against
// the Python proof: stblfill.py full_rebase2.mp4 → full_stbl.mp4 (658,161,673 B).
// usage: node --max-old-space-size=4096 tools/x2-test.cjs <in.mp4> <out.mp4>
const fs = require("fs");
const { X2Patch } = require("../x2patch.js");
const inp = process.argv[2], outp = process.argv[3];
if (!inp || !outp) { console.error("usage: x2-test.cjs <in.mp4> <out.mp4>"); process.exit(2); }
const t0 = Date.now();
const buf = fs.readFileSync(inp);
const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
const out = X2Patch(bytes);
fs.writeFileSync(outp, out);
console.log("WROTE", outp, out.length, "bytes in", ((Date.now() - t0) / 1000).toFixed(1) + "s");