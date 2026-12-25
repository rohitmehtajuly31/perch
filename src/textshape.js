'use strict';
// Turns the lines the text reader found into tidy text: paragraphs joined, lists and columns kept.
function shape(lines) {
  const L = lines.filter(l => l.t.trim()).map(l => ({ ...l, h: l.b - l.y })).sort((a, b) => a.y - b.y || a.x - b.x), rows = [];
  for (const l of L) { // pieces on the same height belong to one row
    const r = rows.find(r => Math.min(r.b, l.b) - Math.max(r.y, l.y) > Math.min(r.b - r.y, l.h) * .6);
    if (r) { r.parts.push(l); r.y = Math.min(r.y, l.y); r.b = Math.max(r.b, l.b); } else rows.push({ y: l.y, b: l.b, parts: [l] });
  }
  if (!rows.length) return '';
  rows.sort((a, b) => a.y - b.y);
  const R = rows.map(r => {
    r.parts.sort((a, b) => a.x - b.x); let t = '', end = null;
    for (const p of r.parts) { t += end === null ? '' : p.x - end > (r.b - r.y) * 2.5 ? '\t' : ' '; t += p.t.trim(); end = p.r; }
    return { t: t.replace(/^[•·●▪◦‣]\s*/, '- '), x: r.parts[0].x, r: end, y: r.y, b: r.b, h: r.b - r.y };
  });
  const hs = R.map(r => r.h).sort((a, b) => a - b), H = hs[hs.length >> 1], right = Math.max(...R.map(r => r.r)), left = Math.min(...R.map(r => r.x)), gaps = R.slice(1).map((r, i) => r.y - R[i].b).filter(g => g > 0).sort((a, b) => a - b), G = gaps.length ? gaps[Math.floor(gaps.length * .3)] : H * .5;
  let out = R[0].t;
  for (let i = 1; i < R.length; i++) {
    const a = R[i - 1], b = R[i], gap = b.y - a.b, item = /^(-|\d{1,2}[.)]|[a-z][.)])\s/i.test(b.t);
    const flows = !item && !a.t.includes('\t') && !b.t.includes('\t') && gap < G + H * .6 && a.r > left + (right - left) * .8 && right - left > H * 14 && Math.abs(a.h - b.h) < H * .45;
    if (flows) out += /[a-z]-$/.test(a.t) && /^[a-z]/.test(b.t) ? b.t : ' ' + b.t; else out += (gap > G + H * .7 ? '\n\n' : '\n') + b.t;
  }
  return out.trim();
}
module.exports = { shape };
