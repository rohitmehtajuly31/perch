'use strict';
// The big free voice and AI files are not inside the installer. Perch downloads them from their original sources when you ask,
// checks each against a known fingerprint, and keeps them in your own app folder. Small files that must exist come with the app.
const fs = require('fs'), path = require('path'), https = require('https'), crypto = require('crypto');
const hf = 'https://huggingface.co/';
const LIST = [
  { id: 'parakeet.bin', name: 'Better voice (Parakeet)', mb: 396, url: hf + 'ggml-org/parakeet-GGUF/resolve/35156454d1a39de06863303dd209fd2bed6ee079/ggml-parakeet-tdt-0.6b-v3-q4_k.bin', sum: '8b205b8b39c6535e153de6fb11c51db46125d45c4f16ba496fe41a0fe71b885e' },
  { id: 'accurate.bin', name: 'Accurate voice (Whisper Small)', mb: 181, url: hf + 'ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small-q5_1.bin', sum: 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb' },
  { id: 'brain/model.gguf', name: 'Free AI for tidy speech (Qwen3.5 2B)', mb: 1222, url: hf + 'unsloth/Qwen3.5-2B-GGUF/resolve/f6d5376be1edb4d416d56da11e5397a961aca8ae/Qwen3.5-2B-Q4_K_M.gguf', sum: 'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223' }
];
let own = null, bundled = null; // own: the folder Perch may write to; bundled: the read-only engine folder that comes with the app
const setDirs = (a, b) => { own = a; bundled = b; };
// Where a file is: the downloaded copy first, then the one that came with the app
const find = rel => { for (const d of [own, bundled]) if (d && fs.existsSync(path.join(d, rel))) return path.join(d, rel); return path.join(bundled || own || '.', rel); };
const have = rel => [own, bundled].some(d => d && fs.existsSync(path.join(d, rel)));
const sumOf = async f => { const h = crypto.createHash('sha256'); for await (const c of fs.createReadStream(f)) h.update(c); return h.digest('hex'); };
const jobs = new Map();

function fetchTo(url, part, onBytes, signal, hops = 0) {
  return new Promise((ok, no) => {
    if (hops > 6) return no(new Error('Too many redirects.'));
    const have = fs.existsSync(part) ? fs.statSync(part).size : 0, u = new URL(url);
    const req = https.get(u, { headers: have ? { range: `bytes=${have}-` } : {}, signal }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode)) { res.resume(); return ok(fetchTo(new URL(res.headers.location, u).href, part, onBytes, signal, hops + 1)); }
      if (res.statusCode === 416) { res.resume(); return ok(); } // already complete
      if (res.statusCode !== 200 && res.statusCode !== 206) { res.resume(); return no(new Error('The download server answered ' + res.statusCode + '.')); }
      const resume = res.statusCode === 206, total = (resume ? have : 0) + Number(res.headers['content-length'] || 0);
      const out = fs.createWriteStream(part, { flags: resume ? 'a' : 'w' }); let got = resume ? have : 0;
      res.on('data', c => { got += c.length; onBytes(got, total); });
      res.on('error', no); out.on('error', no); out.on('finish', ok); res.pipe(out);
    });
    req.on('error', no);
  });
}
// Download one file; asking again while it runs returns the same job. onProgress(fraction)
function get(id, onProgress = () => { }) {
  const f = LIST.find(x => x.id === id); if (!f || !own) return Promise.reject(new Error('Unknown file.'));
  if (jobs.has(id)) return jobs.get(id).p;
  const ctl = new AbortController(), file = path.join(own, id), part = file + '.part';
  const p = (async () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file) && await sumOf(file) === f.sum) return;
    await fetchTo(f.url, part, (g, t) => onProgress(t ? g / t : 0), ctl.signal);
    if (await sumOf(part) !== f.sum) { fs.rmSync(part, { force: true }); throw new Error(f.name + ' did not match its fingerprint, so it was deleted. Try again.'); }
    fs.renameSync(part, file);
  })().catch(e => { throw ctl.signal.aborted ? new Error('Stopped.') : new Error(/ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ECONNREFUSED/.test(e.code || '') ? 'No internet. Connect and try again; it carries on where it stopped.' : e.message); })
    .finally(() => jobs.delete(id));
  jobs.set(id, { p, ctl }); return p;
}
const cancel = id => { const j = jobs.get(id); if (j) j.ctl.abort(); };
const status = () => LIST.map(f => ({ id: f.id, name: f.name, mb: f.mb, have: have(f.id), busy: jobs.has(f.id) }));
module.exports = { LIST, setDirs, find, have, get, cancel, status };
