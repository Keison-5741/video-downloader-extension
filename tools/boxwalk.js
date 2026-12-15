
const { readFileSync } = require('fs');
for (const f of ['t134.mp4', 't140.m4a', 'mux134.mp4']) {
  const b = readFileSync(f);
  console.log('==== ' + f + ' (' + b.length + ' B)');
  let i = 0, n = 0, moovAt = -1, moovSz = 0;
  const top = [];
  while (i + 8 <= b.length) {
    const sz = ((b[i] << 24) | (b[i+1] << 16) | (b[i+2] << 8) | b[i+3]) >>> 0;
    const tp = String.fromCharCode(b[i+4], b[i+5], b[i+6], b[i+7]);
    if (sz < 8 || i + sz > b.length) { top.push([tp, sz, 'BROKEN@' + i]); break; }
    top.push([tp, sz, '']);
    if (tp === 'moov' && moovAt < 0) { moovAt = i; moovSz = sz; }
    i += sz; n++;
    if (n >= 400) { top.push(['...', 0, 'truncated']); break; }
  }
  // top-level summary: count by type, first 8
  const counts = {};
  top.forEach((t) => { counts[t[0]] = (counts[t[0]] || 0) + 1; });
  console.log('top-level:', top.slice(0, 8).map((t) => t[0] + '@' + t[1]).join(' '), '| counts:', JSON.stringify(counts));
  // moov children
  if (moovAt >= 0) {
    let j = moovAt + 8; const end = moovAt + moovSz; const kids = [];
    while (j + 8 <= end) {
      const sz = ((b[j] << 24) | (b[j+1] << 16) | (b[j+2] << 8) | b[j+3]) >>> 0;
      const tp = String.fromCharCode(b[j+4], b[j+5], b[j+6], b[j+7]);
      if (sz < 8 || j + sz > end) break;
      kids.push(tp + '@' + sz);
      j += sz;
    }
    console.log('moov kids:', kids.join(' '));
  }
}
