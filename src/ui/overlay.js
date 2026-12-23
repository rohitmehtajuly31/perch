// Only draws. Mouse clicks go to the app underneath; Alt + click arrives through the Windows helper.
const $ = s => document.querySelector(s); let rects = [], els = [], hot = -1, down = null, m = [-1, -1], timer;
const at = (x, y) => rects.reduce((b, r, i) => x >= r[0] && y >= r[1] && x < r[0] + r[2] && y < r[1] + r[3] && (b < 0 || r[2] * r[3] < rects[b][2] * rects[b][3]) ? i : b, -1);
function light() { const i = down ? -1 : at(...m); if (i === hot) return; els[hot] && els[hot].classList.remove('hot'); els[i] && els[i].classList.add('hot'); hot = i; }
perch.on('alt', on => document.body.classList.toggle('on', on));
perch.on('rects', r => {
  rects = r; hot = -1;
  els = r.map(q => { const d = document.createElement('div'); d.className = 'im'; Object.assign(d.style, { left: q[0] + 'px', top: q[1] + 'px', width: q[2] + 'px', height: q[3] + 'px' }); return d; });
  $('#im').replaceChildren(...els); light();
});
perch.on('down', p => { down = p; if (!p) $('#sel').style.display = 'none'; light(); });
perch.on('got', p => { $('#ok').textContent = p[2] ? 'Copied' : 'No picture here'; Object.assign($('#ok').style, { display: 'block', left: p[0] + 'px', top: p[1] + 'px' }); clearTimeout(timer); timer = setTimeout(() => $('#ok').style.display = 'none', p[2] ? 900 : 1600); });
perch.on('at', p => {
  if (p[0] === m[0] && p[1] === m[1]) return; m = p; light(); if (!down) return;
  const w = Math.abs(m[0] - down[0]), h = Math.abs(m[1] - down[1]);
  Object.assign($('#sel').style, { display: w > 8 && h > 8 ? 'block' : 'none', left: Math.min(m[0], down[0]) + 'px', top: Math.min(m[1], down[1]) + 'px', width: w + 'px', height: h + 'px' });
});
