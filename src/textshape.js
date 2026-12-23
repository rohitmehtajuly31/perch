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
// Leaves out menus, buttons and other crumbs of a web page
function pageText(raw) {
  const seen = new Set(), out = [];
  for (let l of String(raw).replace(/[\uFFFC\u200B-\u200D\u00AD]/g, ' ').split(/\r?\n|\r/)) {
    l = l.replace(/[ \t\u00A0]+/g, ' ').trim(); const words = l.split(' ').length;
    if (/^(\d+ )?(comments?|replies|answers?)( \(?\d+\)?)?:?$/i.test(l)) { if (out[out.length - 1] !== 'Comments:') out.push('Comments:'); continue; }
    if (words < 5 && !/[.!?:।]$/.test(l) || words < 2 || seen.has(l)) continue;
    if (/^(advertisement|sponsored|sign (in|up)|log ?in|subscribe|share|accept all|we use cookies|skip to|read more|related (posts|articles))\b/i.test(l) && words < 14) continue;
    seen.add(l); out.push(l);
  }
  return out.join('\n');
}
// A long page is cut to its start plus pieces spread over the rest, always in order
function fitText(t, max) {
  if (t.length <= max) return { text: t, cut: false };
  const L = t.split('\n'), keep = new Set(); let n = 0, i = 0;
  for (; i < L.length && n + L[i].length < max * .55; i++) { keep.add(i); n += L[i].length + 1; }
  if (!i) return { text: t.slice(0, max), cut: true };
  const rest = L.slice(i).map((l, k) => [l, k + i]), step = Math.max(1, rest.reduce((s, [l]) => s + l.length + 1, 0) / Math.max(1, max - n)); let due = 0;
  for (const [l, k] of rest) { due += l.length + 1; if (due >= step * (l.length + 1) && n + l.length < max) { keep.add(k); n += l.length + 1; due -= step * (l.length + 1); } }
  return { text: L.filter((_, k) => keep.has(k)).join('\n'), cut: true };
}
// What readers wrote starts after the "Comments:" line
const commentLines = t => { const i = ('\n' + t).indexOf('\nComments:\n'); return i < 0 ? [] : t.slice(i + 10).split('\n').filter(l => l.trim() && l !== 'Comments:'); };
// Keeps only remarks whose words really appear in the comments, and never more than there are comments
function realOnes(said, text) {
  const L = commentLines(text), have = new Set(L.join(' ').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []), skip = new Set(['reader', 'said', 'says', 'they', 'their', 'that', 'noted', 'advised', 'mentioned', 'agreed', 'disagreed', 'suggested', 'noting', 'stating', 'should', 'also', 'with', 'this', 'from']);
  return said.filter(s => { const w = (s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []).filter(x => !skip.has(x)); return w.length && w.filter(x => have.has(x)).length >= w.length * .55; }).slice(0, L.length);
}
module.exports = { shape, pageText, fitText, commentLines, realOnes };
