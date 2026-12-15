
const { readFileSync } = require('fs');
function scan(f, label) {
  const b = readFileSync(f);
  let i = 0, moofN = 0;
  const ids = [];  // (moof#, trafId, tfhdId, seq)
  while (i + 8 <= b.length) {
    const sz = ((b[i] << 24) | (b[i+1] << 16) | (b[i+2] << 8) | b[i+3]) >>> 0;
    const tp = String.fromCharCode(b[i+4], b[i+5], b[i+6], b[i+7]);
    if (sz < 8 || i + sz > b.length) break;
    if (tp === 'moof') {
      moofN++;
      let j = i + 8; const end = i + sz;
      let trafId = -1, tfhdId = -1, seq = -1;
      while (j + 8 <= end) {
        const csz = ((b[j] << 24) | (b[j+1] << 16) | (b[j+2] << 8) | b[j+3]) >>> 0;
        const ctp = String.fromCharCode(b[j+4], b[j+5], b[j+6], b[j+7]);
        if (csz < 8 || j + csz > end) break;
        if (ctp === 'mfhd') seq = ((b[j+12] << 24) | (b[j+13] << 16) | (b[j+14] << 8) | b[j+15]) >>> 0;
        if (ctp === 'traf') {
          trafId = ((b[j+8] << 24) | (b[j+9] << 16) | (b[j+10] << 8) | b[j+11]) >>> 0;
          let k = j + 8; const e2 = j + csz;
          while (k + 8 <= e2) {
            const gsz = ((b[k] << 24) | (b[k+1] << 16) | (b[k+2] << 8) | b[k+3]) >>> 0;
            const gtp = String.fromCharCode(b[k+4], b[k+5], b[k+6], b[k+7]);
            if (gsz < 8 || k + gsz > e2) break;
            if (gtp === 'tfhd') tfhdId = ((b[k+12] << 24) | (b[k+13] << 16) | (b[k+14] << 8) | b[k+15]) >>> 0;
            k += gsz;
          }
        }
        j += csz;
      }
      if (moofN <= 2 || ids.length < 2) ids.push(`#${moofN}(seq${seq},traf${trafId},tfhd${tfhdId})`);
      if (moofN === 31 || moofN === 32) ids.push(`#${moofN}(seq${seq},traf${trafId},tfhd${tfhdId})`);
    }
    i += sz;
  }
  console.log(label, 'moofs:', moofN, '|', ids.join(' '));
}
scan('t134.mp4', 't134 (video src) ');
scan('t140.m4a', 't140 (audio src) ');
scan('mux134.mp4', 'mux134          ');
