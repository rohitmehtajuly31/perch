const { test } = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { makeMatcher } = require('../src/usage'), { analyse, diff } = require('../src/mdscan'), { redact } = require('../src/ai');
const layout = require('../src/ui/layout.js');
const P = [{ id: 'a', name: 'Alpha', folders: ['D:\\Work'], keywords: [] }, { id: 'b', name: 'Beta', folders: ['D:\\Work\\beta-site'], keywords: ['beta shop'] }];

test('deepest folder wins, in Windows and Git Bash paths', () => {
  const m = makeMatcher(P);
  assert.equal(m.inPaths(JSON.stringify({ file_path: 'D:\\Work\\beta-site\\x.md' })), 'b');
  assert.equal(m.inPaths('cd /d/Work/beta-site && ls'), 'b');
  assert.equal(m.inPaths('cat beta-site/STATUS.md'), 'b');
  assert.equal(m.inPaths('D:\\Work\\beta-site-old\\x'), 'a');
  assert.equal(m.inPaths('C:\\Windows'), null);
  assert.equal(m.inWords('Beta Shop - Chrome'), 'b');
});
test('tokens counted once per reply, gaps excluded, early work back-filled', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-')); fs.mkdirSync(path.join(dir, 'p'));
  const at = (h, m) => new Date(2026, 0, 5, h, m).toISOString();
  const A = (id, t, out, input) => JSON.stringify({ type: 'assistant', cwd: 'C:\\x', timestamp: t, message: { id, usage: { input_tokens: 10, output_tokens: out, cache_read_input_tokens: 100, cache_creation_input_tokens: 5 }, content: input ? [{ type: 'tool_use', name: 'Edit', input }] : [{ type: 'text', text: 'hi' }] } });
  fs.writeFileSync(path.join(dir, 'p', 's1.jsonl'), [A('m1', at(10, 0), 20), A('m1', at(10, 0), 50), A('m2', at(10, 3), 7, { file_path: 'D:\\Work\\beta-site\\a.md' }), A('m3', at(12, 0), 1), A('m4', new Date(2026, 0, 6, 1).toISOString(), 999)].join('\n'));
  process.env.PERCH_LOGS = dir;
  const r = await require('../src/usage').scanDay('2026-01-05', P);
  assert.deepEqual(Object.keys(r), ['b']);
  assert.equal(r.b.output, 58); assert.equal(r.b.fresh, 45); assert.equal(r.b.cached, 300); assert.equal(r.b.messages, 3);
  assert.equal(r.b.minutes.size, 5); assert.equal(r.b.files.size, 1);
});
test('work outside every project is not credited to the last project', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-')), Q = [P[1], { id: 'c', name: 'Gamma', folders: ['D:\\Work\\gamma'], keywords: [] }, { id: 'd', name: 'Delta', folders: ['D:\\Work\\delta'], keywords: [] }];
  const L = (id, m, input) => JSON.stringify({ type: 'assistant', timestamp: new Date(2026, 0, 5, 9, m).toISOString(), message: { id, usage: { output_tokens: 1 }, content: [{ type: 'tool_use', name: 'Bash', input }] } });
  fs.writeFileSync(path.join(dir, 's.jsonl'), [L('1', 0, { command: 'cd /d/Work/beta-site && ls' }), L('2', 1, { command: 'for d in beta-site gamma delta; do ls /d/Work/$d; done' }), L('3', 2, { file_path: 'D:\\Work\\WORKFLOW.md' }), L('4', 3, { command: 'cd /d/Work/other-app; npm test' }), L('5', 4, { file_path: 'D:\\Work\\gamma\\x.md' })].join('\n'));
  process.env.PERCH_LOGS = dir; const r = await require('../src/usage').scanDay('2026-01-05', Q);
  assert.equal(r.b.output, 3); assert.equal(r._other.output, 1); assert.equal(r.c.output, 1); assert.equal(r.d, undefined);
});
test('md analysis', () => {
  const r = analyse('# A\n## Empty\n## Next\n- [ ] one\n- [x] two\n```\n- [ ] no\n```\n## Tail\n');
  assert.equal(r.open, 1); assert.equal(r.done, 1); assert.deepEqual(r.emptySections, ['Empty', 'Tail']); assert.ok(analyse('').empty);
  const d = diff({ x: 'one line\nold line' }, { files: [{ path: 'x', name: 'x', text: 'one line\nnew line' }] });
  assert.deepEqual(d.added, ['x: new line']); assert.equal(d.removed, 1);
});
test('secrets are hidden', () => {
  const s = redact('key sk-ant-api03-abcdefghijklmnop password: hunter2 ok'); assert.ok(!/abcdefgh|hunter2/.test(s)); assert.match(s, /ok$/);
});
test('tidy layout never overlaps, even with a loop', () => {
  const n = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, w: 100 + i * 20, h: 60 })), pos = layout(n, [['a', 'b'], ['a', 'c'], ['b', 'd'], ['c', 'd'], ['d', 'a']]);
  for (const p of n) for (const q of n) if (p.id < q.id) { const A = pos[p.id], B = pos[q.id]; assert.ok(A.x + p.w <= B.x || B.x + q.w <= A.x || A.y + p.h <= B.y || B.y + q.h <= A.y, p.id + q.id); }
  assert.ok(pos.d.y > pos.b.y);
});
