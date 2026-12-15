#!/usr/bin/env node
// Headless extraction of YouTube sig permutation & n-throttling fix via yt-dlp/ejs solver (0.9.0).
//
// Usage: node yt-sig.mjs [--player <base.js>] [--html <watch.html>] [--solver <yt.solver.core.js>] [--out <result.json>]
//
// Behavior (mirrors yt-dlp's extractor/youtube/_video.py):
//   - Finds the itag=18 format with signatureCipher in ytInitialPlayerResponse.
//   - sig challenge = ''.join(chr(i) for i in range(len(s)))            [s = scrambled sig]
//   - n   challenge = raw value of the `n` URL param (NOT the chr-range trick)
//   - requests to solver: {type:'player', player, requests:[{type:'sig',...},{type:'n',...}], output_preprocessed:false}
//   - sig   = ''.join(s[i] for i in spec)        spec = [ord(c) for c in solver_result]
//   - n     = solver_result(n_challenge)
//   - final URL = url + '&' + sp + '=' + sig   (sp defaults to 'sig'), with `n` replaced by solved value
//   - Note: if the solver returns a spec shorter than len(s) (player/html version
//     mismatch, e.g. a player whose decipher function truncates trailing chars),
//     solve_sig simply indexes s[spec[i]] — the result length equals spec length,
//     which matches yt-dlp exactly. A warning is logged when lengths differ.

import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const a = {};
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k.startsWith('--')) {
      const key = k.slice(2);
      const val = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
      a[key] = val;
    }
  }
  return a;
}

const args = parseArgs(process.argv);
const playerPath = args.player || '/tmp/ejs-test2/player.js';
const htmlPath = args.html || '/tmp/yt2.html';
const solverPath = args.solver || '/tmp/ejs-test2/yt.solver.core.js';
const depsDir = path.resolve(process.cwd(), args.deps || '/tmp/ejs-test/node_modules');
const outPath = args.out || path.join(__dirname, 'yt-sig-result.json');

function log(...m) { console.log('[yt-sig]', ...m); }
function redacted(url) {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}?${[...u.searchParams.keys()].join(',')}`;
  } catch { return url.slice(0, 80) + '...'; }
}

// ---------- 1. parse itag=18 signatureCipher from the watch page ----------
log('parsing', htmlPath);
const html = fs.readFileSync(htmlPath, 'utf8');
// Brace-match the assignment. The lazy regex `\{.*?\};\s*<\/script>` over-grabs
// when the surrounding page contains `});</script>`-like sequences (observed on
// the 2026-12 watch page: 80,153 chars captured vs the correct 71,153).
function matchBrace(text, start) {
  let depth = 0, inStr = false, esc = false;
  for (let j = start; j < text.length; j++) {
    const c = text[j];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
    } else {
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return j; }
    }
  }
  return -1;
}
const iprIdx = html.indexOf('ytInitialPlayerResponse');
if (iprIdx === -1) throw new Error('ytInitialPlayerResponse not found in ' + htmlPath);
const iprEq = html.indexOf('=', iprIdx);
const iprStart = html.indexOf('{', iprEq);
const iprEnd = iprStart === -1 ? -1 : matchBrace(html, iprStart);
if (iprEnd === -1) throw new Error('unbalanced ytInitialPlayerResponse in ' + htmlPath);
const pr = JSON.parse(html.slice(iprStart, iprEnd + 1));

let fmt = null;
for (const arr of [pr?.streamingData?.adaptiveFormats ?? [], pr?.streamingData?.formats ?? []]) {
  const f = arr.find((x) => x.itag === 18 && x.signatureCipher);
  if (f) { fmt = f; break; }
}
if (!fmt) throw new Error('no itag=18 format with signatureCipher found');

const cipher = new URLSearchParams(fmt.signatureCipher);
const sRaw = cipher.get('s');
const sp = cipher.get('sp') ?? 'sig';
const url = cipher.get('url');
if (!sRaw || !url) throw new Error('signatureCipher missing s or url');

// yt-dlp passes the decoded `s` value (parse_qs result) to solve_sig and uses
// len(s) as the spec id. parse_qs percent-decodes, which matches URLSearchParams.
const s = sRaw;
log(`itag=18 found; s len=${s.length}, sp=${sp}`);
log('url (redacted):', redacted(url));

const u = new URL(url);
const nParam = u.searchParams.get('n');
log(nParam ? `n challenge present (len=${nParam.length})` : 'no n param in URL');

// ---------- 2. load the ejs solver bundle ----------
log('loading solver bundle', solverPath);
const require2 = createRequire(import.meta.url + '?deps=' + depsDir);
const meriyah = require2(path.join(depsDir, 'meriyah'));
const astring = require2(path.join(depsDir, 'astring'));
function fakeRequire(name) {
  if (name === 'meriyah') return meriyah;
  if (name === 'astring') return astring;
  throw new Error('unknown require: ' + name);
}
let src = fs.readFileSync(solverPath, 'utf8');
const before = src;
src = src.replace('return __toCommonJS(main_exports);', 'globalThis.__ex = __toCommonJS(main_exports);');
if (src === before) throw new Error('solver bundle patch failed: `return __toCommonJS(main_exports);` not found');

const sandbox = { console, require: fakeRequire };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'yt.solver.core.js' });
const solve = sandbox.__ex?.default;
if (typeof solve !== 'function') throw new Error('solver default export not found');

// ---------- 3. build challenges (yt-dlp semantics) ----------
const sigChallenge = Array.from({ length: s.length }, (_, i) => String.fromCharCode(i)).join('');
log(`sig challenge = chr(0)..chr(${s.length - 1}) (length ${sigChallenge.length})`);

const requests = [{ type: 'sig', challenges: [sigChallenge] }];
if (nParam) requests.push({ type: 'n', challenges: [nParam] });

// ---------- 4. run solver ----------
log('loading player JS', playerPath);
const player = fs.readFileSync(playerPath, 'utf8');
log(`invoking solver with ${requests.length} request(s) ...`);
const out = solve({ type: 'player', player, requests, output_preprocessed: false });
if (out?.type !== 'result') {
  throw new Error('solver returned non-result: ' + JSON.stringify(out).slice(0, 500));
}
const resultByType = {};
for (const r of out.responses ?? []) {
  if (r.type === 'error') throw new Error('solver error: ' + r.error);
  // solver responses preserve request order via requests[i].type; data is a
  // challenge->result map. Identify by matching the known challenge keys.
  for (const [challenge, value] of Object.entries(r.data ?? {})) resultByType[challenge] = value;
}

// ---------- 5. reconstruct sig & (patched) n ----------
const specStr = resultByType[sigChallenge];
if (typeof specStr !== 'string') throw new Error('sig result missing for challenge');
const spec = [...specStr].map((c) => c.codePointAt(0));
if (spec.length !== s.length) {
  log(`WARNING: spec length ${spec.length} != len(s) ${s.length} (player/html mismatch?)`);
  const bad = spec.filter((i) => i < 0 || i >= s.length);
  if (bad.length) throw new Error(`spec indices out of range: ${bad.slice(0, 10).join(',')}`);
}
const sig = spec.map((i) => s[i]).join('');
log(`sig len=${sig.length} (from spec len=${spec.length})`);

let finalUrl = url + `&${sp}=${sig}`;
let nResult = null;
if (nParam) {
  nResult = resultByType[nParam];
  if (typeof nResult !== 'string') throw new Error('n result missing for challenge');
  const fu = new URL(finalUrl);
  fu.searchParams.set('n', nResult);
  finalUrl = fu.toString();
  log(`n solved len=${nResult.length}`);
}
log('final url (redacted):', redacted(finalUrl));

// ---------- 6. persist result ----------
const payload = {
  videoId: pr.videoDetails?.videoId ?? 'dQw4w9WgXcQ',
  itag: fmt.itag,
  sLen: s.length,
  sp,
  nChallenge: nParam,
  nResult,
  sigLen: sig.length,
  specLen: spec.length,
  urlLen: finalUrl.length,
  url: finalUrl,
};
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n');
log('wrote', outPath);

// ---------- 7. verify with curl ----------
let status = null;
let curlErr = null;
try {
  status = execFileSync(
    'curl',
    ['-s', '-o', '/dev/null', '-w', '%{http_code}', '-A', 'Mozilla/5.0',
      '-H', 'Referer: https://www.youtube.com/', '--range', '0-1023', finalUrl],
    { encoding: 'utf8', timeout: 60000 },
  ).trim();
} catch (e) {
  curlErr = e.message;
}
log('curl status:', status ?? `error: ${curlErr}`);

payload.curlStatus = status ?? (curlErr ? 'curl-error' : null);
payload.curlError = curlErr;
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n');

const ok = status === '200' || status === '206';
log(ok ? 'SUCCESS: URL verified HTTP ' + status : `FAILURE: URL returned ${status ?? curlErr ?? 'no status'}`);

process.exit(ok ? 0 : 2);
