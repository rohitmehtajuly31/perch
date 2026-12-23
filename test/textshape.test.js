const { test } = require('node:test'), assert = require('node:assert'), { shape, pageText, fitText } = require('../src/textshape');
const l = (t, x, y, r, h = 14) => ({ t, x, y, r, b: y + h });
test('wrapped lines join, paragraphs and lists stay apart', () => {
  assert.equal(shape([l('This is a long line that goes to', 0, 0, 400), l('the next one.', 0, 20, 90), l('A new paragraph starts here now', 0, 60, 390), l('1. First', 0, 80, 60), l('2. Second', 0, 100, 70)]), 'This is a long line that goes to the next one.\n\nA new paragraph starts here now\n1. First\n2. Second');
  assert.equal(shape([l('Price', 300, 0, 340), l('Item', 0, 1, 40)]), 'Item\tPrice'); assert.equal(shape([]), '');
});
test('menus are dropped, comments are marked', () => {
  assert.equal(pageText('Home\nLog in\nThe site took nine seconds to load.\nThe site took nine seconds to load.\n12 comments\nWe had the same thing here.'), 'The site took nine seconds to load.\nComments:\nWe had the same thing here.');
});
test('a long page is cut in order and says so', () => {
  const t = Array.from({ length: 400 }, (_, i) => `Line ${i} has some words in it.`).join('\n'), r = fitText(t, 3000), n = [...r.text.matchAll(/Line (\d+)/g)].map(m => +m[1]);
  assert.ok(r.cut && r.text.length <= 3100 && n.at(-1) > 330); assert.deepEqual(n, [...n].sort((a, b) => a - b)); assert.equal(fitText('short', 100).cut, false);
});
test('invented comments are dropped', () => {
  const { realOnes } = require('../src/textshape'), t = 'Test on a real phone.\nComments:\nRemoving a slider plugin saved 3 seconds.\nPlease check your booking widget.';
  assert.deepEqual(realOnes(['One reader said removing a slider plugin saved 3 seconds.', 'One reader said to test on a real phone first.', 'One reader advised to check the booking widget.', 'One reader said the booking widget matters.'], t), ['One reader said removing a slider plugin saved 3 seconds.', 'One reader advised to check the booking widget.']);
  assert.deepEqual(realOnes(['One reader said yes to plugins.'], 'No comments here.'), []);
});
