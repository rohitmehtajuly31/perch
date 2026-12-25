// Turns pictures, numbered pins and notes into one clear request. Also used by the tests.
(function (root) {
  const third = (v, a, b) => v < 1 / 3 ? a : v > 2 / 3 ? b : '';
  // Where a pin sits, in words, so the request still makes sense if the picture is hard to read
  const where = p => [third(p.y, 'top', 'bottom'), third(p.x, 'left', 'right')].filter(Boolean).join(' ') || 'centre';
  // Boxes and lines run from x, y to x2, y2. Their middle says where they are, and their size is given in real pixels of the picture.
  const mid = q => q.kind ? { x: (q.x + q.x2) / 2, y: (q.y + q.y2) / 2 } : q;
  function size(q, p) {
    const w = Math.round(Math.abs(q.x2 - q.x) * p.w), h = Math.round(Math.abs(q.y2 - q.y) * p.h);
    return q.kind === 'box' ? `${w} × ${h} px` : q.kind === 'line' ? `${Math.round(Math.hypot(w, h))} px` : '';
  }
  const says = (q, p) => q.kind ? `(${where(mid(q))}, ${q.kind === 'box' ? 'area' : 'line'} ${size(q, p)}) ${one(q.note) || (q.kind === 'box' ? 'this area' : 'this distance')}` : `(${where(q)}) ${one(q.note) || 'this spot'}`;
  const one = s => String(s || '').trim().replace(/\s*\n\s*/g, ' ');
  // The lines under each picture. Numbers run on from picture to picture, so each number means one thing only.
  function lines(pics) {
    let n = 0; return pics.map(p => p.pins.map(q => ({ n: ++n, text: says(q, p) })));
  }
  // only: the place of one picture that is copied on its own. It keeps the numbers it has in the window.
  function write({ goal, pics, only }) {
    const one = only !== undefined, g = String(goal || '').trim(), l = one ? [lines(pics)[only]] : lines(pics), any = l.some(x => x.length), many = l.length > 1; if (!g && !any) return '';
    const list = x => x.map(i => `${i.n}. ${i.text}`).join('\n'), out = g ? [g] : [];
    if (any) out.push(many ? 'The numbered marks in the attached pictures mean:' : 'The numbered marks in the attached picture mean:');
    if (any && many) l.forEach((x, i) => out.push(`Picture ${i + 1}\n${x.length ? list(x) : 'No marks. Use it as a reference.'}`)); else if (any) out[out.length - 1] += '\n' + list(l[0]);
    return out.join('\n\n');
  }
  // The middle of the number: above the right corner of a box or the middle of a line, below it where there is no room, else inside
  function tag(q, W, H, d) {
    const box = q.kind === 'box', y = Math.min(q.y, q.y2) * H, Y = Math.max(q.y, q.y2) * H, x = box ? Math.max(q.x2 * W - d, (q.x + q.x2) / 2 * W) : (q.x + q.x2) / 2 * W, g = box ? d : d + 6, m = box ? y : (y + Y) / 2, M = box ? Y : m;
    return [Math.max(d, Math.min(W - d, x)), m - g - d >= 0 ? m - g : M + g + d <= H ? M + g : m + d + 4];
  }
  const api = { where, size, tag, lines, write }; if (typeof module !== 'undefined') module.exports = api; else root.brief = api;
})(this);
