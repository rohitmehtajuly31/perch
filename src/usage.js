'use strict';
// Reads Claude Code's own session logs to work out time and tokens per project.
const fs = require('fs'), path = require('path'), os = require('os'), readline = require('readline');

const GAP = 5 * 60e3; // a pause longer than this does not count as working time
const LOGS = () => process.env.PERCH_LOGS || path.join(os.homedir(), '.claude', 'projects');

function dayBounds(date) { // 'YYYY-MM-DD' in local time
  const [y, m, d] = date.split('-').map(Number);
  return [new Date(y, m - 1, d).getTime(), new Date(y, m - 1, d + 1).getTime()];
}
const minuteOf = t => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };

function norm(s) { return s.toLowerCase().replace(/\\+/g, '/').replace(/\/{2,}/g, '/'); }
// "D:\Work\site" -> "work/site", which also matches /d/Work/site in Git Bash commands
function folderKey(f) { return norm(f).replace(/^[a-z]:\//, '').replace(/^\/+|\/+$/g, ''); }

function makeMatcher(projects) {
  const keys = [];
  for (const p of projects) {
    for (const f of p.folders || []) {
      const full = folderKey(f), base = full.split('/').pop();
      if (full) keys.push({ id: p.id, key: full, rank: full.length + 1000 });
      if (base && base !== full && base.length > 3) keys.push({ id: p.id, key: base, rank: base.length });
    }
  }
  keys.sort((a, b) => b.rank - a.rank);
  const count = (hay, key) => {
    let n = 0, i = -1;
    while ((i = hay.indexOf(key, i + 1)) >= 0) {
      const before = hay[i - 1], after = hay[i + key.length];
      if ((before === undefined || /[^a-z0-9_-]/.test(before)) && (after === undefined || /[^a-z0-9_-]/.test(after))) n++;
    }
    return n;
  };
  return {
    known: text => { const hay = norm(text); return keys.some(k => count(hay, k.key)); },
    inPaths(text) {
      let hay = norm(text); const score = {};
      for (const k of keys) {
        const n = count(hay, k.key);
        if (n) { score[k.id] = (score[k.id] || 0) + n; hay = hay.split(k.key).join('\u0000'); } // deepest folder wins
      }
      return pick(score);
    },
    inWords(text) {
      const hay = text.toLowerCase(), score = {};
      for (const p of projects) {
        const words = [p.name, ...(p.keywords || []), ...(p.folders || []).map(f => folderKey(f).split('/').pop())];
        for (const w of new Set(words.map(w => (w || '').trim().toLowerCase()))) if (w.length > 2) {
          const n = count(hay, w); if (n) score[p.id] = Math.max(score[p.id] || 0, n * w.length);
        }
      }
      return pick(score);
    }
  };
}
function top(score) { const e = Object.entries(score).sort((a, b) => b[1] - a[1])[0]; return e ? e[0] : null; }
// A command that names three or more projects is a look around, not work on one of them.
const pick = score => Object.keys(score).length > 2 ? null : top(score);
// True when the text names a folder that belongs to none of the projects, so its work is not credited to the last one.
function elsewhere(text) {
  const p = norm(text).match(/(?:\b[a-z]:\/|(?<![\w.~/])\/[a-z]\/)[^\s"'`,;|&<>()*]+/g) || [];
  return p.some(x => { const s = x.replace(/^([a-z]:|\/[a-z])\//, '').split('/').filter(Boolean); return !/^(windows|program files|program|users|temp|tmp)/.test(s[0] || '') && (s.length > 2 || (s.length === 2 && !s[1].includes('.'))); });
}

function listLogs(dir, since, out = []) {
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listLogs(p, since, out);
    else if (e.name.endsWith('.jsonl')) { try { if (fs.statSync(p).mtimeMs >= since) out.push(p); } catch { } }
  }
  return out;
}
const empty = () => ({ minutes: new Set(), fresh: 0, output: 0, cached: 0, messages: 0, sessions: new Set(), files: new Set() });

async function readLog(file, from, to, matcher, seen, fallback) {
  const buckets = {}; let current = null, waiting = [], last = 0;
  const put = (id, fn) => fn(buckets[id] = buckets[id] || empty());
  const apply = fn => { if (current) put(current, fn); else waiting.push(fn); };
  const move = id => {
    if (!id) return;
    current = id;
    for (const fn of waiting) put(id, fn);
    waiting = [];
  };
  const isSub = /[\\/]subagents[\\/]/.test(file);
  const sid = isSub ? path.basename(path.dirname(path.dirname(file))) : path.basename(file, '.jsonl');
  const rl = readline.createInterface({ input: fs.createReadStream(file, { highWaterMark: 1 << 20 }), crlfDelay: Infinity });
  for await (const line of rl) {
    const ty = /"type":"(assistant|user)"/.test(line) ? 1 : 0; if (!ty) continue;
    const all = line.match(/"timestamp":"(\d{4}-[^"]{10,30})"/g); if (!all) continue;
    const t = Date.parse(all[all.length - 1].slice(13, -1)); if (!t) continue;
    if (t >= to) break;
    const today = t >= from;
    let d = null;
    if (line.length < 4e6 && (line.includes('"type":"assistant"') || !line.includes('"tool_result"'))) { try { d = JSON.parse(line); } catch { } }
    if (d && d.type === 'assistant' && Array.isArray(d.message && d.message.content)) {
      for (const b of d.message.content) if (b.type === 'tool_use') {
        const said = JSON.stringify(b.input || {}), id = matcher.inPaths(said);
        move(id || (matcher.known(said) || !elsewhere(said) ? null : '_other'));
        const f = b.input && b.input.file_path;
        if (today && f && /^(Write|Edit|MultiEdit|NotebookEdit)$/.test(b.name)) apply(x => x.files.add(f));
      }
    } else if (d && d.type === 'user' && !d.isMeta && !d.isSidechain) {
      const c = d.message && d.message.content;
      const text = typeof c === 'string' ? c : Array.isArray(c) ? c.filter(b => b.type === 'text').map(b => b.text).join('\n') : '';
      if (text) move(matcher.inPaths(text.slice(0, 20000)) || matcher.inWords(text.slice(0, 20000)));
    }
    if (d && d.cwd && !current) move(matcher.inPaths(d.cwd));
    if (!today) { last = t; continue; }
    const a = last && t - last <= GAP && last >= from ? last : t;
    apply(x => { x.sessions.add(sid); for (let m = a; m < t; m += 60e3) x.minutes.add(minuteOf(m)); x.minutes.add(minuteOf(t)); });
    last = t;
    const u = d && d.type === 'assistant' && d.message.usage;
    if (u && d.message.id) {
      // One reply is logged several times (once per block), so count only what grew since last seen.
      const prev = seen.get(d.message.id) || [0, 0, 0];
      const now = [(u.input_tokens || 0) + (u.cache_creation_input_tokens || 0), u.output_tokens || 0, u.cache_read_input_tokens || 0];
      const add = now.map((v, i) => Math.max(0, v - prev[i]));
      seen.set(d.message.id, now.map((v, i) => Math.max(v, prev[i])));
      const first = prev === undefined || !(prev[0] || prev[1] || prev[2]);
      apply(x => { x.fresh += add[0]; x.output += add[1]; x.cached += add[2]; if (first) x.messages++; });
    }
  }
  if (waiting.length) { const id = fallback(sid) || '_other'; for (const fn of waiting) put(id, fn); }
  return { sid, buckets };
}

async function scanDay(date, projects) {
  const [from, to] = dayBounds(date), matcher = makeMatcher(projects), seen = new Map(), total = {}, main = {};
  const files = listLogs(LOGS(), from).sort((a, b) => /subagents/.test(a) - /subagents/.test(b));
  for (const f of files) {
    let r; try { r = await readLog(f, from, to, matcher, seen, sid => main[sid]); } catch { continue; }
    for (const [id, b] of Object.entries(r.buckets)) {
      const t = total[id] = total[id] || empty();
      for (const k of ['minutes', 'sessions', 'files']) for (const v of b[k]) t[k].add(v);
      for (const k of ['fresh', 'output', 'cached', 'messages']) t[k] += b[k];
    }
    if (!main[r.sid]) main[r.sid] = top(Object.fromEntries(Object.entries(r.buckets).filter(([i]) => i !== '_other').map(([i, b]) => [i, b.minutes.size])));
  }
  return total;
}
module.exports = { scanDay, makeMatcher, dayBounds, minuteOf };
