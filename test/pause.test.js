const { test } = require('node:test'), assert = require('node:assert'), vm = require('vm'), fs = require('fs'), path = require('path');
// Loads the voice window script with a stand-in page, then feeds it sound in quarter-second blocks
function mic() {
  const parts = [], el = () => ({ style: {} });
  const box = { document: { querySelector: el, querySelectorAll: () => [] }, perch: { on() { }, call: (n, wav) => { if (n === 'voicePart' && wav) parts.push((wav.length - 44) / 2 / 4096); } } };
  vm.createContext(box); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'voice.js'), 'utf8'), box);
  const feed = (level, n) => { for (let i = 0; i < n; i++) box.pcm(new Float32Array(4096).fill(level)); };
  return { parts, feed };
}
test('a half-second pause ends a part', () => {
  const m = mic(); m.feed(.3, 8); m.feed(.004, 1); assert.equal(m.parts.length, 0); m.feed(.004, 1); assert.deepEqual(m.parts, [10]);
});
test('pauses are found in a noisy room', () => {
  const m = mic(); m.feed(.04, 4); m.feed(.3, 8); m.feed(.04, 2); assert.equal(m.parts.length, 1);
});
test('speech that starts at once is kept', () => {
  const m = mic(); m.feed(.3, 6); m.feed(.004, 2); assert.deepEqual(m.parts, [8]);
});
test('long talk is split by 10 seconds and no sound is lost', () => {
  const m = mic(); m.feed(.3, 90); m.feed(.004, 2);
  assert.ok(m.parts.every(n => n <= 40), String(m.parts)); assert.equal(m.parts.reduce((a, b) => a + b), 92);
});
