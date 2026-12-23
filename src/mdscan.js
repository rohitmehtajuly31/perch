'use strict';
// Reads a project's Markdown files: progress, gaps, empty files, and what changed since a snapshot.
const fs = require('fs'), path = require('path');
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'vendor', '.venv', 'venv', '__pycache__', '.cache']);
const KEY = [/^claude\.md$/i, /^status\.md$/i, /^(readme|plan|roadmap|todo|goals?|progress)\.md$/i, /(playbook|plan|status|roadmap|rules)/i];

function listMd(root, depth = 6, out = []) {
  let ents; try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    if (out.length >= 300) break;
    const p = path.join(root, e.name);
    if (e.isDirectory()) { if (depth && !SKIP.has(e.name) && !e.name.startsWith('.')) listMd(p, depth - 1, out); }
    else if (/\.(md|markdown)$/i.test(e.name)) out.push(p);
  }
  return out;
}

function analyse(text) {
  const lines = text.replace(/\r/g, '').split('\n'); let done = 0, open = 0, fence = false;
  const heads = [], next = [];
  lines.forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; }
    if (fence) return;
    const box = l.match(/^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s*(.*)/);
    if (box) { if (box[1] === ' ') { open++; if (next.length < 5) next.push(box[2]); } else done++; }
    const h = l.match(/^(#{1,6})\s+(.*)/); if (h) heads.push({ i, level: h[1].length, text: h[2].trim() });
  });
  const emptySections = heads.filter((h, k) => {
    const n = heads[k + 1], end = n ? n.i : lines.length;
    return !(n && n.level > h.level) && !lines.slice(h.i + 1, end).join('').trim();
  }).map(h => h.text);
  const words = (text.match(/\S+/g) || []).length;
  return { words, done, open, next, headings: heads.map(h => h.text), emptySections, empty: words < 5 };
}

function scanProject(p) {
  const files = [], seen = new Set();
  const add = (f, root) => {
    const key = path.resolve(f).toLowerCase(); if (seen.has(key)) return; seen.add(key);
    try {
      const st = fs.statSync(f); if (st.size > 1e6) return;
      const text = fs.readFileSync(f, 'utf8');
      files.push({ path: f, name: path.relative(root, f) || path.basename(f), mtime: st.mtimeMs, text, ...analyse(text) });
    } catch { }
  };
  for (const r of p.folders || []) for (const f of listMd(r)) add(f, r);
  for (const f of p.files || []) add(f, path.dirname(f));
  const rank = f => { const i = KEY.findIndex(k => k.test(path.basename(f.path))); return i < 0 ? 9 : i; };
  files.sort((a, b) => rank(a) - rank(b) || b.mtime - a.mtime);
  const all = files.filter(f => rank(f) < 9).map(f => f.text).join('\n') || files.map(f => f.text).join('\n');
  const heads = files.flatMap(f => f.headings).join('\n');
  return {
    files, done: files.reduce((n, f) => n + f.done, 0), open: files.reduce((n, f) => n + f.open, 0),
    next: files.flatMap(f => f.next).slice(0, 5),
    emptyFiles: files.filter(f => f.empty).map(f => f.name),
    emptySections: files.flatMap(f => f.emptySections.slice(0, 5).map(s => `${f.name}: ${s}`)).slice(0, 12),
    lastEdit: files.reduce((m, f) => Math.max(m, f.mtime), 0),
    has: {
      goal: /\b(goals?|purpose|objective|mission|aim|outcome)\b/i.test(heads) || /^\s*\**(goal|purpose|objective)\**\s*:/im.test(all),
      next: /\b(next (steps?|actions?|up)|to-?do|open items?|backlog|pending)\b/i.test(heads + '\n' + all),
      done: /\b(definition of done|done when|success (looks|criteria|metric)|acceptance|what done means|kpis?)\b/i.test(all),
      lessons: /\b(lessons?|mistakes?|learned|retro|log)\b/i.test(heads)
    }
  };
}

const snapshot = scan => Object.fromEntries(scan.files.map(f => [f.path, f.text]));
function diff(before, scan) {
  const out = { added: [], removed: 0, files: [], newFiles: [] };
  const clean = t => t.replace(/\r/g, '').split('\n').map(l => l.trim()).filter(l => l.length > 2);
  for (const f of scan.files) {
    const old = before[f.path];
    if (old === f.text) continue;
    const a = new Set(clean(old || '')), now = clean(f.text), b = new Set(now);
    const add = now.filter(l => !a.has(l)), rem = [...a].filter(l => !b.has(l));
    if (!add.length && !rem.length) continue;
    (old === undefined ? out.newFiles : out.files).push(f.name);
    out.added.push(...add.map(l => `${f.name}: ${l}`)); out.removed += rem.length;
  }
  return out;
}
module.exports = { scanProject, analyse, snapshot, diff };
