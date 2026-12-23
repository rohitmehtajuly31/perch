'use strict';
const fs = require('fs'), path = require('path');
const { scanDay, makeMatcher, dayBounds } = require('./usage'), { scanProject, snapshot, diff } = require('./mdscan'), { coach, k } = require('./coach');

const day = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const readJson = (f, or) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return or; } };
function writeJson(f, v) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v)); fs.renameSync(f + '.tmp', f); }

const baseFile = (dir, date) => path.join(dir, 'snapshots', date + '.json');
// The first look at the files each day is what the evening report compares against.
function ensureBaseline(dir, projects, date = day()) {
  const f = baseFile(dir, date), cur = readJson(f, { at: Date.now(), projects: {} }); let changed = false;
  for (const p of projects) if (!cur.projects[p.id]) { cur.projects[p.id] = { at: Date.now(), files: snapshot(scanProject(p)) }; changed = true; }
  if (changed) writeJson(f, cur);
  try { for (const n of fs.readdirSync(path.join(dir, 'snapshots')).sort().slice(0, -10)) if (/^\d{4}-\d\d-\d\d\.json$/.test(n)) fs.unlinkSync(path.join(dir, 'snapshots', n)); } catch { }
  return cur;
}

function windowTime(entries, projects) {
  const m = makeMatcher(projects), per = {}, apps = {}; let last = null, switches = 0; const active = new Set();
  for (const e of entries) {
    apps[e.app] = (apps[e.app] || 0) + e.s; active.add(e.m);
    const id = m.inWords(e.title); if (!id) continue;
    (per[id] = per[id] || new Set()).add(e.m);
    if (last && last !== id) switches++; last = id;
  }
  return { per, switches, active: active.size, apps: Object.entries(apps).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([app, s]) => ({ app, minutes: Math.round(s / 60) })).filter(a => a.minutes) };
}

async function measure({ dir, date, projects }) {
  const usage = await scanDay(date, projects), win = windowTime(readJson(path.join(dir, 'tracking', date + '.json'), []), projects);
  const base = readJson(baseFile(dir, date), { projects: {} }), texts = {};
  const rows = projects.map(p => {
    const u = usage[p.id], w = win.per[p.id] || new Set(), scan = scanProject(p), b = base.projects[p.id];
    const ch = b ? diff(b.files, scan) : { added: [], removed: 0, files: [], newFiles: [] };
    texts[p.id] = { scan, added: ch.added };
    return {
      id: p.id, name: p.name, kind: p.kind,
      minutes: new Set([...(u ? u.minutes : []), ...w]).size, claudeMinutes: u ? u.minutes.size : 0, windowMinutes: w.size,
      tokens: u ? { fresh: u.fresh, output: u.output, cached: u.cached, messages: u.messages } : { fresh: 0, output: 0, cached: 0, messages: 0 },
      sessions: u ? u.sessions.size : 0, filesEdited: u ? u.files.size : 0,
      change: { lines: ch.added.length, removed: ch.removed, files: ch.files, newFiles: ch.newFiles, sample: ch.added.slice(0, 6).map(s => s.slice(0, 180)), since: b ? b.at : null },
      md: { fileCount: scan.files.length, done: scan.done, open: scan.open, next: scan.next, emptyFiles: scan.emptyFiles, emptySections: scan.emptySections, lastEdit: scan.lastEdit, has: scan.has, touched: scan.files.filter(f => f.mtime >= dayBounds(date)[0]).length }
    };
  });
  const o = usage._other;
  const totals = { minutes: 0, fresh: 0, output: 0, cached: 0, switches: win.switches, pcMinutes: win.active, apps: win.apps,
    other: o ? { minutes: o.minutes.size, fresh: o.fresh, output: o.output, cached: o.cached } : null };
  const mins = new Set(); for (const u of Object.values(usage)) u.minutes.forEach(m => mins.add(m)); for (const s of Object.values(win.per)) s.forEach(m => mins.add(m));
  totals.minutes = mins.size;
  for (const u of Object.values(usage)) for (const f of ['fresh', 'output', 'cached']) totals[f] += u[f];
  return { rows, totals, texts };
}

function payload(date, rows, totals, texts, yesterday) {
  const each = Math.floor(150000 / Math.max(1, rows.length)); let out = `Date: ${date}\nWhole day: ${JSON.stringify({ minutes: totals.minutes, newTokens: totals.fresh + totals.output, projectSwitches: totals.switches })}\n`;
  if (yesterday && yesterday.experiment) out += `Yesterday's experiment: ${yesterday.experiment}\nDid they do it: ${yesterday.answer || 'not answered'}\n`;
  for (const r of rows) {
    out += `\n<project id="${r.id}" name="${r.name}" type="${r.kind === 'long' ? 'long-term' : 'current'}">\nMeasured: ${JSON.stringify({ minutes: r.minutes, newTokens: r.tokens.fresh + r.tokens.output, sessions: r.sessions, filesEdited: r.filesEdited, tasksDone: r.md.done, tasksOpen: r.md.open, emptyFiles: r.md.emptyFiles })}\nMD lines added today:\n${texts[r.id].added.slice(0, 60).join('\n').slice(0, 6000) || '(none)'}\n`;
    let left = Math.min(30000, each);
    for (const f of texts[r.id].scan.files) {
      if (left < 200) { out += '(more files not included)\n'; break; }
      const cut = f.text.slice(0, left); left -= cut.length;
      out += `<file name="${f.name}">\n${cut}${cut.length < f.text.length ? '\n(cut here)' : ''}\n</file>\n`;
    }
    out += '</project>\n';
  }
  return out;
}

const hm = m => m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
function toMarkdown(r) {
  const L = [`# Daily report, ${r.date}`, ''];
  if (r.ai) L.push(r.ai.headline, '');
  L.push(`Project time: ${hm(r.totals.minutes)}. New tokens: ${k(r.totals.fresh + r.totals.output)}. Re-read from cache: ${k(r.totals.cached)}.`, '', '| Project | Time | New tokens | Tasks done | MD lines added |', '|---|---|---|---|---|');
  for (const p of r.rows) L.push(`| ${p.name.replace(/\|/g, '/')} | ${hm(p.minutes)} | ${k(p.tokens.fresh + p.tokens.output)} | ${p.md.done + p.md.open ? `${p.md.done} of ${p.md.done + p.md.open}` : 'no checklist'} | ${p.change.since ? p.change.lines : 'not tracked yet'} |`);
  if (r.ai) for (const p of r.ai.projects) L.push('', `## ${p.name}`, `- Progress: ${p.progress}`, `- Moved today: ${p.moved}`, `- Bottleneck: ${p.bottleneck}`, `- Next: ${p.next}`, `- MD fix: ${p.mdFix}`);
  L.push('', '## What to improve'); for (const t of r.tips.slice(0, 8)) L.push(`- **${t.title}** (${t.part}${t.projects.length ? ': ' + t.projects.join(', ') : ''}). ${t.why} ${t.fix}`);
  if (r.ai) L.push('', `## Lesson: ${r.ai.lesson.concept}`, r.ai.lesson.seenToday, '', `Practise: ${r.ai.lesson.practice}`);
  L.push('', '## Try tomorrow', r.experiment || 'Keep the same routine.', '');
  return L.join('\n');
}

const reportFile = (dir, date) => path.join(dir, 'reports', date + '.json');
function previous(dir, date) {
  try { const f = fs.readdirSync(path.join(dir, 'reports')).filter(n => /^\d{4}-\d\d-\d\d\.json$/.test(n) && n.slice(0, 10) < date).sort().pop(); return f ? readJson(path.join(dir, 'reports', f), null) : null; } catch { return null; }
}

async function build({ dir, date, projects, outDir, ai }) {
  const { rows, totals, texts } = await measure({ dir, date, projects });
  const prev = previous(dir, date), old = readJson(reportFile(dir, date), {}), tips = coach(rows, totals);
  const r = { date, at: Date.now(), rows, totals, tips, ai: null, aiError: null, answer: old.answer || null,
    previous: prev && prev.experiment ? { date: prev.date, experiment: prev.experiment, answer: prev.answer || null } : null };
  if (ai && rows.length) {
    try {
      const res = await ai(payload(date, rows, totals, texts, r.previous)); r.ai = res.data; r.aiTokens = res.tokens;
      r.ai.projects = r.ai.projects.filter(p => rows.some(x => x.id === p.id)).map(p => ({ ...p, name: rows.find(x => x.id === p.id).name }));
    } catch (e) { r.aiError = e.message; }
  }
  r.experiment = r.ai ? r.ai.tomorrow : tips[0] ? `${tips[0].projects.length ? tips[0].projects[0] + ': ' : ''}${tips[0].fix}` : null;
  writeJson(reportFile(dir, date), r);
  try { fs.mkdirSync(outDir, { recursive: true }); r.mdPath = path.join(outDir, date + '.md'); fs.writeFileSync(r.mdPath, toMarkdown(r)); writeJson(reportFile(dir, date), r); } catch (e) { r.mdPath = null; }
  return r;
}
module.exports = { build, measure, ensureBaseline, day, readJson, writeJson, reportFile, toMarkdown, hm };
