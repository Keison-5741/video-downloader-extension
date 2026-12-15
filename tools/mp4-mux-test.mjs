import { readFileSync, writeFileSync } from 'node:fs';

const SRC = readFileSync(process.argv[2], 'utf8');
const LINES = SRC.split('\n');
const s = LINES.findIndex((l) => l.startsWith('  function findBox('));
const e = LINES.findIndex((l) => l.includes('\u2500\u2500 v1.1.8: WebM'));
const region = LINES.slice(s, e).join('\n');

const DIAGS = [];
const stubs = `
const diag = (name, obj) => { DIAGS.push([name, obj]); console.log('[diag]', name, JSON.stringify(obj || {})); };
const throwIfAborted = () => {};
const DIAGS = [];
`;
const fn = new Function('readFileSync', stubs + '\n' + region + '\nreturn { muxIntoSingle, trackKind, findBox };');
const api = fn(readFileSync);

const vb = new Uint8Array(readFileSync(process.argv[3]));
const ab = new Uint8Array(readFileSync(process.argv[4]));
console.log('inputs:', vb.length, '+', ab.length);
console.log('kinds:', api.trackKind(vb), api.trackKind(ab));
const r = api.muxIntoSingle([vb, ab], undefined, ['video/mp4', 'audio/mp4']);
if (!r) { console.log('MUX NULL'); process.exit(1); }
console.log('muxed bytes:', r.bytes, 'raw:', r.raw && r.raw.length);
writeFileSync(process.argv[5], Buffer.from(r.raw));
console.log('wrote', process.argv[5]);
