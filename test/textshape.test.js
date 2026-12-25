const { test } = require('node:test'), assert = require('node:assert'), { shape } = require('../src/textshape');
const l = (t, x, y, r, h = 14) => ({ t, x, y, r, b: y + h });
test('wrapped lines join, paragraphs and lists stay apart', () => {
  assert.equal(shape([l('This is a long line that goes to', 0, 0, 400), l('the next one.', 0, 20, 90), l('A new paragraph starts here now', 0, 60, 390), l('1. First', 0, 80, 60), l('2. Second', 0, 100, 70)]), 'This is a long line that goes to the next one.\n\nA new paragraph starts here now\n1. First\n2. Second');
  assert.equal(shape([l('Price', 300, 0, 340), l('Item', 0, 1, 40)]), 'Item\tPrice'); assert.equal(shape([]), '');
});
