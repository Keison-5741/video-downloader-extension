// tools/v4-test.cjs — Task 4 offline validator harness.
// usage: node tools/v4-test.cjs <file.mp4> [file2 ...]
const fs = require("fs");
const path = require("path");
const { verifyMp4 } = require("../verify.js");

let bad = 0;
for (const f of process.argv.slice(2)) {
  const buf = fs.readFileSync(f);
  const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  const rep = verifyMp4(bytes);
  console.log("== " + path.basename(f) + "  " + buf.length + " B  ->  " + rep.tier.toUpperCase());
  for (const r of rep.reasons) console.log("     " + r);
  console.log("     info: " + JSON.stringify(rep.info));
  if (rep.tier === "fail") bad++;
}
console.log(bad ? "(" + bad + " fail)" : "(no fails)");