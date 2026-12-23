const { test } = require('node:test'), assert = require('node:assert'), { args, clean } = require('../src/local');
test('sound labels are dropped, words are kept', () => {
  assert.equal(clean('\n [BLANK_AUDIO]\n'), ''); assert.equal(clean(' (soft music)\n'), '');
  assert.equal(clean(' Call me (today) please.\n And tomorrow.\n'), 'Call me (today) please. And tomorrow.');
});
test('short speech is trimmed, long speech is not', () => {
  const o = { engine: 'local', language: 'en', words: ['Acmelia', ' ', 'Acmelia'] };
  assert.ok(args({ ...o, secs: 5 }).includes('-ac')); assert.ok(!args({ ...o, secs: 40 }).includes('-ac'));
  assert.equal(args({ ...o, secs: 5 }).at(-1), 'Names: Acmelia.');
});
test('names from Settings get their spelling, ordinary words stay', () => {
  const { fixNames } = require('../src/local'), w = ['Acmelia', 'Postinger', 'Brivo', 'Blue Harbor'];
  assert.equal(fixNames('The Acmelya page on postinger.', w), 'The Acmelia page on Postinger.');
  assert.equal(fixNames('Bravo, posting is a big expense.', w), 'Bravo, posting is a big expense.');
  assert.equal(fixNames('Two stripes.', ['Stripe']), 'Two stripes.');
});
