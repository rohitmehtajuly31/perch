// The marks people draw on a screenshot. Shared by the live view and the final picture, so both look the same.
(function (root) {
  const F = '"Segoe UI",sans-serif', line = 1.3;
  function size(ctx, m) { ctx.font = `600 ${m.fs}px ${F}`; const L = m.text.split('\n'); return { L, w: Math.max(...L.map(t => ctx.measureText(t).width)), h: L.length * m.fs * line }; }
  function paint(ctx, m) {
    ctx.save(); ctx.strokeStyle = ctx.fillStyle = m.color; ctx.lineWidth = m.width; ctx.lineCap = ctx.lineJoin = 'round';
    const [a, b] = [m.pts[0], m.pts[m.pts.length - 1]], x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(a[0] - b[0]), h = Math.abs(a[1] - b[1]);
    ctx.beginPath();
    if (m.type === 'pen' || m.type === 'light') {
      if (m.type === 'light') { ctx.globalAlpha = .4; ctx.lineWidth = m.width * 5; ctx.lineCap = 'butt'; }
      ctx.moveTo(...a); if (m.pts.length < 3) ctx.lineTo(b[0] + .1, b[1]); else for (let i = 1; i < m.pts.length - 1; i++) { const p = m.pts[i], q = m.pts[i + 1]; ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
      ctx.stroke();
    } else if (m.type === 'box') { ctx.roundRect(x, y, w, h, Math.min(8, w / 2, h / 2)); ctx.stroke(); }
    else if (m.type === 'circle') { ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.stroke(); }
    else if (m.type === 'arrow') {
      const t = Math.atan2(b[1] - a[1], b[0] - a[0]), n = Math.hypot(w, h), l = Math.min(8 + m.width * 3, n * .7), back = l * .8;
      ctx.moveTo(...a); ctx.lineTo(b[0] - back * Math.cos(t), b[1] - back * Math.sin(t)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(...b); for (const s of [-.45, .45]) ctx.lineTo(b[0] - l * Math.cos(t + s), b[1] - l * Math.sin(t + s)); ctx.closePath(); ctx.fill();
    } else if (m.type === 'text') { ctx.textBaseline = 'middle'; const { L } = size(ctx, m); L.forEach((t, i) => ctx.fillText(t, a[0], a[1] + (i + .5) * m.fs * line)); }
    ctx.restore();
  }
  // How far a point is from a mark, for the eraser
  const seg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - k * dx, p[1] - a[1] - k * dy); };
  function near(ctx, m, p) {
    const a = m.pts[0], b = m.pts[m.pts.length - 1], path = l => Math.min(...l.slice(1).map((q, i) => seg(p, l[i], q)), Math.hypot(p[0] - l[0][0], p[1] - l[0][1]));
    if (m.type === 'text') { const s = size(ctx, m); return p[0] > a[0] - 6 && p[1] > a[1] - 6 && p[0] < a[0] + s.w + 6 && p[1] < a[1] + s.h + 6; }
    const reach = 8 + m.width * (m.type === 'light' ? 2.5 : .5);
    if (m.type === 'box') return path([a, [b[0], a[1]], b, [a[0], b[1]], a]) < reach;
    if (m.type === 'circle') return path([...Array(41)].map((_, i) => [(a[0] + b[0]) / 2 + Math.cos(i / 20 * Math.PI) * (b[0] - a[0]) / 2, (a[1] + b[1]) / 2 + Math.sin(i / 20 * Math.PI) * (b[1] - a[1]) / 2])) < reach;
    return path(m.type === 'arrow' ? [a, b] : m.pts) < reach;
  }
  const api = { paint, near, line, font: F }; if (typeof module !== 'undefined') module.exports = api; else root.marks = api;
})(this);
