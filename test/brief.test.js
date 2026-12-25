const { test } = require('node:test'), assert = require('node:assert'), { write, where } = require('../src/ui/brieftext');
const pin = (x, y, note) => ({ x, y, note });
test('a brief names every pin once, across pictures', () => {
  assert.equal(write({ goal: ' Change these. ', pics: [{ pins: [pin(.9, .1, 'Bigger\nbutton'), pin(.5, .5, '')] }] }), 'Change these.\n\nThe numbered marks in the attached picture mean:\n1. (top right) Bigger button\n2. (centre) this spot');
  const t = write({ goal: '', pics: [{ pins: [pin(0, .5, 'A')] }, { pins: [] }, { pins: [pin(.5, 1, 'B')] }] });
  assert.match(t, /Picture 1\n1\. \(left\) A\n\nPicture 2\nNo marks\. .*\n\nPicture 3\n2\. \(bottom\) B$/);
  assert.equal(write({ goal: '', pics: [{ pins: [] }] }), ''); assert.equal(write({ goal: 'Hi', pics: [] }), 'Hi'); assert.equal(where(pin(1, 1)), 'bottom right');
});
test('one picture of a brief is written alone, with the numbers it has on screen', () => {
  const pics = [{ pins: [pin(0, .5, 'A')] }, { pins: [pin(.5, 1, 'B'), pin(1, 0, 'C')] }];
  assert.equal(write({ goal: 'Do it.', pics, only: 1 }), 'Do it.\n\nThe numbered marks in the attached picture mean:\n2. (bottom) B\n3. (top right) C');
  assert.equal(write({ goal: '', pics: [...pics, { pins: [] }], only: 2 }), '');
});
test('boxes and lines say where they are and how big', () => {
  const t = write({ goal: '', pics: [{ w: 1000, h: 500, pins: [{ kind: 'box', x: .7, y: .1, x2: .9, y2: .3, note: 'Bigger' }, { kind: 'line', x: .1, y: .8, x2: .1, y2: .9, note: '' }] }] });
  assert.match(t, /1\. \(top right, area 200 × 100 px\) Bigger\n2\. \(bottom left, line 50 px\) this distance$/);
});
