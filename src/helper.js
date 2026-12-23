'use strict';
const { spawn } = require('child_process'), readline = require('readline');
// Keeps one native helper running and matches replies to requests.
class Helper {
  constructor(exe) { this.exe = exe; this.onEvent = () => { }; this.onStart = () => { }; this.n = 0; this.wait = new Map(); }
  start() {
    const p = this.p = spawn(this.exe, [], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    readline.createInterface({ input: p.stdout }).on('line', l => {
      let r; try { r = JSON.parse(l); } catch { return; }
      if (r.event) return this.onEvent(r.event, r);
      const w = this.wait.get(r.id); if (!w) return; this.wait.delete(r.id); clearTimeout(w.t);
      r.ok ? w.ok(r) : w.no(new Error(r.error));
    });
    const gone = () => { if (this.p === p) this.p = null; for (const w of this.wait.values()) { clearTimeout(w.t); w.no(new Error('The Windows helper stopped')); } this.wait.clear(); };
    p.on('exit', gone); p.on('error', gone); p.stdin.on('error', () => { }); this.onStart();
  }
  call(cmd, ...args) {
    if (!this.p) this.start();
    const id = ++this.n;
    return new Promise((ok, no) => {
      const t = setTimeout(() => { this.wait.delete(id); no(new Error('Windows did not answer in time')); if (this.p) this.p.kill(); }, 12000);
      this.wait.set(id, { ok, no, t });
      this.p.stdin.write([id, cmd, ...args.map(a => String(a).replace(/[\t\r\n]/g, ' '))].join('\t') + '\n');
    });
  }
  stop() { if (this.p) this.p.kill(); }
}
module.exports = Helper;
