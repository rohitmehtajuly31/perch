'use strict';
// Free speech to text on this PC, with NVIDIA Parakeet or OpenAI Whisper, run by whisper.cpp (github.com/ggml-org/whisper.cpp, MIT). Nothing leaves the computer.
const { spawn } = require('child_process'), path = require('path'), os = require('os'), files = require('./files');
let dir = path.join(__dirname, '..', 'engine');
const setDir = d => { dir = d; };
const MODELS = { parakeet: 'parakeet.bin', local: 'fast.bin', 'local-accurate': 'accurate.bin' };
const seconds = wav => Math.max(0, wav.length - 44) / 32000; // 16 kHz, 16 bit, mono

function args({ engine, language, words, secs }) {
  const a = ['-m', files.find(MODELS[engine] || MODELS.local), '-f', '-', '-l', language === 'auto' ? 'auto' : 'en', '-t', threads(), '-bs', '1', '-bo', '1', '-nt', '-np', '-sns', '--vad', '-vm', path.join(dir, 'speech.bin'), '-vp', '200', '-otxt', '-of', '-'];
  // Whisper always listens to 30 seconds. For short speech, skip the empty part: about five times faster.
  if (secs < 26) a.push('-ac', String(Math.min(1500, Math.max(512, Math.ceil((secs * 50 + 128) / 64) * 64))));
  const names = [...new Set(words.map(w => w.trim()).filter(Boolean))].join(', ').slice(0, 500);
  if (names) a.push('--prompt', `Names: ${names}.`);
  return a;
}
// Whisper describes sounds in brackets, such as [BLANK_AUDIO] or (music): those are not words the person said
const clean = t => t.replace(/\[[^\]\n]{1,40}\]|^\s*\([^)\n]{1,40}\)\s*$/gm, '').split(/\r?\n/).map(s => s.trim()).filter(Boolean).join(' ').trim();

// Parakeet cannot be told names in advance, so a word one letter away from a name in Settings gets that spelling
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}
function fixNames(text, words) {
  const names = [...new Set(words.map(w => w.trim()).filter(w => /^\p{L}{6,}$/u.test(w)))];
  return text.replace(/\p{L}{5,}/gu, w => {
    const l = w.toLowerCase(), n = names.find(n => { const m = n.toLowerCase(); return m === l || (m[0] === l[0] && m + 's' !== l && l + 's' !== m && near(l, m)); });
    return n || w;
  });
}

const threads = () => String(Math.max(2, Math.min(8, os.cpus().length)));
const start = (exe, a) => { const p = spawn(path.join(dir, exe), a, { windowsHide: true, cwd: dir }); p.on('error', () => { p.missing = true; }); p.stdin.on('error', () => { }); return p; };
// Parakeet is loaded while the person is still speaking, so the words come sooner
let ready = null;
const load = () => start('parakeet-cli.exe', ['-m', files.find(MODELS.parakeet), '-t', threads(), '-np', '-f', '-']);
function prepare(engine) { drop(); if (engine === 'parakeet' && files.have(MODELS.parakeet)) ready = load(); }
function drop() { if (ready) { ready.kill(); ready = null; } }

function run(p, wav, secs) {
  return new Promise((ok, no) => {
    const out = []; let err = '';
    const stop = setTimeout(() => { p.kill(); no(new Error('The free voice engine took too long. Try a shorter recording.')); }, 60000 + secs * 4000);
    p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => { err = (err + d).slice(-600); });
    const missing = () => { clearTimeout(stop); no(new Error('The free voice engine is missing from Perch.')); };
    if (p.missing) return missing();
    p.on('error', missing);
    p.on('close', code => { clearTimeout(stop); if (code !== 0) { console.error('voice engine', code, err); return no(new Error('The free voice engine stopped. Press Retry.')); } ok(clean(Buffer.concat(out).toString('utf8'))); });
    p.stdin.end(wav);
  });
}
async function transcribe({ engine, language, words = [], wav, keep = false }) { // keep: more speech is coming, so the next Parakeet is loaded while the person talks
  const secs = seconds(wav);
  if (engine !== 'local' && Object.hasOwn(MODELS, engine) && !files.have(MODELS[engine])) engine = 'local'; // the bigger voice is not downloaded yet: the small one that comes with Perch writes the words
  if (engine !== 'parakeet') { drop(); return run(start('whisper-cli.exe', args({ engine, language, words, secs })), wav, secs); }
  const p = ready && ready.exitCode === null && !ready.missing ? ready : load(); ready = keep ? load() : null; // the next one loads while this part is being written
  let t; try { t = fixNames(await run(p, wav, secs), words); }
  catch (e) { console.error('parakeet:', e.message); return transcribe({ engine: 'local', language, words, wav }); } // Whisper is the spare
  return t;
}
module.exports = { transcribe, prepare, drop, args, clean, fixNames, setDir, MODELS };
