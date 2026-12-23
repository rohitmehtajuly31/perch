// npm run setup: fetches the free voice and AI engines (about 2 GB) from their original sources into engine/.
// Every file is checked against a known fingerprint. Run it again to continue an interrupted download.
import fs from 'fs'; import path from 'path'; import os from 'os'; import crypto from 'crypto'; import { spawnSync } from 'child_process';
if (process.platform !== 'win32') { console.error('Perch works on Windows only.'); process.exit(1); }
const root = path.join(import.meta.dirname, '..', 'engine'), hf = 'https://huggingface.co/', gh = 'https://github.com/ggml-org/', sys = path.join(process.env.SystemRoot, 'System32');
const MODELS = [
  ['speech.bin', hf + 'ggml-org/whisper-vad/resolve/9ffd54a1e1ee413ddf265af9913beaf518d1639b/ggml-silero-v6.2.0.bin', '2aa269b785eeb53a82983a20501ddf7c1d9c48e33ab63a41391ac6c9f7fb6987'],
  ['fast.bin', hf + 'ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base-q5_1.bin', '422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898'],
  ['accurate.bin', hf + 'ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small-q5_1.bin', 'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb'],
  ['parakeet.bin', hf + 'ggml-org/parakeet-GGUF/resolve/35156454d1a39de06863303dd209fd2bed6ee079/ggml-parakeet-tdt-0.6b-v3-q4_k.bin', '8b205b8b39c6535e153de6fb11c51db46125d45c4f16ba496fe41a0fe71b885e'],
  ['brain/model.gguf', hf + 'unsloth/Qwen3.5-2B-GGUF/resolve/f6d5376be1edb4d416d56da11e5397a961aca8ae/Qwen3.5-2B-Q4_K_M.gguf', 'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223']
];
const ZIPS = [
  { name: 'voice engine (whisper.cpp)', to: '.', has: 'parakeet-cli.exe', keep: /^(ggml.*\.dll|parakeet\.dll|parakeet-cli\.exe|whisper\.dll|whisper-cli\.exe)$/,
    url: gh + 'whisper.cpp/releases/download/b5907/whisper-bin-x64.zip', sum: 'ecca07b277d943e9b9f4712856a144b857271a6b333104e511e1988e80db582b' },
  { name: 'AI engine (llama.cpp)', to: 'brain', has: 'llama-server.exe', keep: /^(.*\.dll|llama-server\.exe|LICENSE.*)$/,
    url: gh + 'llama.cpp/releases/download/b13368/llama-b13368-bin-win-cpu-x64.zip', sum: '6ddc1b22f4d41c191097cb1474e6ccc64d76f006c2b178cb04c61e64cddc103f' }
];
const sumOf = async f => { const h = crypto.createHash('sha256'); for await (const c of fs.createReadStream(f)) h.update(c); return h.digest('hex'); };
async function get(name, url, sum, file) {
  if (fs.existsSync(file) && await sumOf(file) === sum) return console.log('Ready:', name);
  const part = file + '.part'; fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!(fs.existsSync(part) && await sumOf(part) === sum)) {
    console.log('Downloading:', name);
    const r = spawnSync(path.join(sys, 'curl.exe'), ['-L', '--fail', '--retry', '3', '-C', '-', '-#', '-o', part, url], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`Could not download ${name}. Check your internet and run "npm run setup" again.`);
    if (await sumOf(part) !== sum) { fs.rmSync(part); throw new Error(`${name} did not match its fingerprint, so it was deleted. Run "npm run setup" again.`); }
  }
  fs.renameSync(part, file);
}
try {
  for (const z of ZIPS) {
    const to = path.join(root, z.to); if (fs.existsSync(path.join(to, z.has))) { console.log('Ready:', z.name); continue; }
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-setup-'));
    try {
      const zip = path.join(tmp, 'e.zip'), out = path.join(tmp, 'out'); fs.mkdirSync(out); fs.mkdirSync(to, { recursive: true });
      await get(z.name, z.url, z.sum, zip);
      if (spawnSync(path.join(sys, 'tar.exe'), ['-xf', zip, '-C', out], { stdio: 'inherit' }).status !== 0) throw new Error('Could not unpack ' + z.name + '.');
      const files = fs.readdirSync(out, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && z.keep.test(f.name));
      for (const f of files.sort((a, b) => (a.name === z.has) - (b.name === z.has))) fs.copyFileSync(path.join(f.parentPath, f.name), path.join(to, f.name)); // the main program goes last: it marks the engine as complete
      if (!fs.existsSync(path.join(to, z.has))) throw new Error(z.name + ' is not in the downloaded file.');
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  for (const [f, url, sum] of MODELS) await get(f, url, sum, path.join(root, f));
  console.log('The voice and AI engines are ready.');
} catch (e) { console.error('\n' + e.message); process.exit(1); }
