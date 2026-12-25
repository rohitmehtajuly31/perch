'use strict';
// A small free AI on this PC: Qwen3.5 2B (Apache 2.0) run by llama.cpp (MIT). It answers only Perch, only on this computer.
const { spawn } = require('child_process'), path = require('path'), net = require('net'), crypto = require('crypto'), os = require('os'), fs = require('fs'), files = require('./files');
let dir = path.join(__dirname, '..', 'engine', 'brain'), srv = null, idleT = null;
const setDir = d => { dir = d; };
const freePort = () => new Promise((ok, no) => { const s = net.createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
function stop() { clearTimeout(idleT); if (srv) { srv.p.kill(); srv = null; } }
const rest = () => { clearTimeout(idleT); idleT = setTimeout(stop, 4 * 60e3); if (idleT.unref) idleT.unref(); }; // gives its memory back after a while
function start() {
  if (srv) return srv.ready;
  const key = crypto.randomBytes(24).toString('hex'), me = srv = { key, p: { kill() { } } };
  me.ready = (async () => {
    if (!files.have('brain/model.gguf')) throw new Error('The free AI is not downloaded yet. Open Settings and press Download next to the free AI, or choose your own AI key.');
    const port = await freePort(), n = Math.max(2, Math.min(8, Math.floor(os.cpus().length / 2)));
    if (srv !== me) throw new Error('Stopped.');
    const p = me.p = spawn(path.join(dir, 'llama-server.exe'), ['-m', files.find('brain/model.gguf'), '--host', '127.0.0.1', '--port', String(port), '-c', '8192', '-np', '1', '-t', String(n), '-tb', String(os.cpus().length), '--reasoning-budget', '0', '--no-webui', '--jinja'], { windowsHide: true, cwd: dir, env: { ...process.env, LLAMA_API_KEY: key } });
    try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { } // your own apps go first
    let err = '', gone = false; p.stderr.on('data', d => { err = (err + d).slice(-800); }); p.stdout.resume();
    p.on('error', () => { gone = true; }); p.on('exit', (c, sig) => { gone = true; if (srv === me) console.error('brain stopped', c, sig, err.slice(-500)); if (srv === me) srv = null; });
    me.url = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 300; i++) {
      if (gone) { console.error('brain', err); throw new Error('The free AI could not start. Close some apps to free memory, then try again.'); }
      try { if ((await fetch(me.url + '/health', { signal: AbortSignal.timeout(1000) })).ok) { rest(); return me; } } catch { }
      await new Promise(r => setTimeout(r, 200));
    }
    p.kill(); throw new Error('The free AI took too long to start. Close some apps and try again.');
  })();
  me.ready.catch(() => { if (srv === me) srv = null; });
  return me.ready;
}
// A small model can run on forever; a list limit keeps it short
const short = (s, says) => s.type === 'array' ? { ...s, items: short(s.items, says), maxItems: 9 } : s.type === 'object' ? { ...s, properties: Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, k === 'points' ? { ...v, maxItems: 7 } : k === 'comments' ? { ...v, minItems: Math.min(3, says), maxItems: Math.min(4, says) } : short(v, says)])) } : s;
// If the AI process dies halfway, start it again and try once more
async function ask(o) {
  try { return await once(o); }
  catch (e) { if (!(e instanceof TypeError) || (o.signal && o.signal.aborted)) throw e; stop(); try { return await once(o); } catch (x) { throw x instanceof TypeError ? new Error('The free AI stopped. Close some apps to free memory, then try again.') : x; } }
}
async function once({ system, content, schema, max = 700, signal, says = 4 }) {
  const s = await start(); clearTimeout(idleT);
  try {
    const r = await fetch(s.url + '/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + s.key }, signal: AbortSignal.any([AbortSignal.timeout(280000), ...(signal ? [signal] : [])]),
      body: JSON.stringify({ messages: [{ role: 'system', content: system }, { role: 'user', content }], temperature: .2, max_tokens: max, cache_prompt: true, chat_template_kwargs: { enable_thinking: false }, response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: short(schema, says) } } }) });
    const d = await r.json(); if (!r.ok) throw new Error('The free AI could not do this: ' + String(d.error && d.error.message || r.status).slice(0, 120));
    try { return { data: JSON.parse(d.choices[0].message.content), info: d.timings }; } catch { throw new Error('The free AI did not finish its answer. Try again.'); }
  } catch (e) { if (signal && signal.aborted) throw new Error('Stopped.'); throw e.name === 'TimeoutError' ? new Error('The free AI took too long. Try a shorter page.') : e; }
  finally { rest(); }
}
module.exports = { start, stop, ask, setDir };
