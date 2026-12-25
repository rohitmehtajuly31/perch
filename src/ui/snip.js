const $ = s => document.querySelector(s), B = $('#bar'), im = $('#im'), ink = $('#ink'), cx = ink.getContext('2d'), T = $('#txt');
let from = null, r = null, busy = false, tool = null, list = [], past = [], now = null, editAt = null, width = 3, leave = false;
const COLORS = [['#e5372b', 'Red'], ['#f5a81c', 'Orange'], ['#ffe14a', 'Yellow'], ['#1f9d55', 'Green'], ['#2f6fed', 'Blue'], ['#111318', 'Black'], ['#ffffff', 'White']], SIZES = [2, 3, 5];
let color = COLORS[0][0], lightColor = COLORS[2][0];
const TOOLS = [['pen', 'Pen', '<path d="M4 20l4-1L19 8l-3-3L5 16z"/>'], ['light', 'Highlighter', '<path d="M9 14l7-10 4 3-7 10-5 1zM4 21h10"/>'], ['box', 'Box', '<rect x="4" y="5" width="16" height="14" rx="3"/>'], ['circle', 'Circle', '<ellipse cx="12" cy="12" rx="9" ry="8"/>'], ['arrow', 'Arrow', '<path d="M5 19L19 5M10 5h9v9"/>'], ['text', 'Text', '<path d="M5 7V4h14v3M12 4v16M9 20h6"/>'], ['erase', 'Eraser', '<path d="M8 20h12M4 15L14 5l6 6-9 9H8z"/>']];
const svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
B.innerHTML = `<span id="size"></span><u></u>${TOOLS.map(([k, t, p]) => `<button class="t" data-tool="${k}" title="${t}" aria-label="${t}">${svg(p)}</button>`).join('')}<u></u>${COLORS.map(([c, t]) => `<button class="c" data-color="${c}" title="${t}" aria-label="${t}"><i style="background:${c}"></i></button>`).join('')}<button class="t" id="wide" title="Thickness" aria-label="Thickness">${svg('<path d="M4 12h16"/>')}</button><button class="t" id="undo" title="Undo (Ctrl+Z)" aria-label="Undo">${svg('<path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2" transform="translate(0 -3)"/>')}</button><u></u><button id="text" title="Copy the words in this part (T)">Text</button><button id="brief" title="Add numbered pins and notes (B)">Brief</button><button id="copy">Copy</button><button id="save">Save</button><button class="t" id="x" title="Cancel" aria-label="Cancel">${svg('<path d="M6 6l12 12M18 6L6 18"/>')}</button>`;
perch.on('shot', async bmp => { im.src = URL.createObjectURL(new Blob([bmp], { type: 'image/bmp' })); await im.decode(); fitInk(); perch.call('snipReady'); });
function fitInk() { ink.width = innerWidth * devicePixelRatio; ink.height = innerHeight * devicePixelRatio; paintAll(); }
addEventListener('resize', fitInk);

function paintAll() {
  cx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); cx.clearRect(0, 0, innerWidth, innerHeight); if (!r) return;
  cx.save(); cx.beginPath(); cx.rect(...r); cx.clip(); for (const m of [...list, ...(now ? [now] : [])]) marks.paint(cx, m); cx.restore();
}
const keep = () => { past.push(list.slice()); if (past.length > 100) past.shift(); };
function show() {
  const c = tool === 'light' ? lightColor : color;
  B.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === tool)); B.querySelectorAll('[data-color]').forEach(b => b.setAttribute('aria-pressed', b.dataset.color === c));
  $('#wide path').setAttribute('stroke-width', width * 1.4); $('#undo').disabled = !past.length; document.body.style.cursor = tool === 'text' ? 'text' : tool === 'erase' ? 'pointer' : 'crosshair';
}
function draw() {
  $('#s').style.display = r ? 'block' : 'none'; $('#dim').style.display = r ? 'none' : 'block';
  if (r) Object.assign($('#s').style, { left: r[0] + 'px', top: r[1] + 'px', width: r[2] + 'px', height: r[3] + 'px' }); paintAll();
}
function clear() { closeText(false); r = from = now = tool = null; list = []; past = []; B.style.display = 'none'; $('#hint').hidden = false; draw(); show(); }
perch.on('clear', clear);

/* ---------- typing on the picture ---------- */
const fs = () => width * 4 + 8;
function look() { Object.assign(T.style, { font: `600 ${fs()}px ${marks.font}`, lineHeight: marks.line, color }); T.style.width = '4px'; T.style.height = '0'; T.style.width = Math.max(30, T.scrollWidth + 8) + 'px'; T.style.height = Math.max(fs() * marks.line, T.scrollHeight) + 'px'; }
function openText(p) { editAt = [p[0], p[1] - fs() * marks.line / 2]; T.value = ''; Object.assign(T.style, { display: 'block', left: editAt[0] + 'px', top: editAt[1] + 'px' }); look(); setTimeout(() => T.focus()); }
function closeText(add = true) {
  if (!editAt) return; const at = editAt, text = T.value.replace(/\s+$/, ''); editAt = null; T.style.display = 'none';
  if (add && text.trim()) { keep(); list.push({ type: 'text', text, pts: [at], fs: fs(), color, width }); } paintAll(); show();
}
T.oninput = look;

/* ---------- mouse ---------- */
const at = e => [Math.max(0, Math.min(innerWidth, e.clientX)), Math.max(0, Math.min(innerHeight, e.clientY))];
const within = p => r && p[0] >= r[0] && p[1] >= r[1] && p[0] <= r[0] + r[2] && p[1] <= r[1] + r[3];
function rub(p) { const m = list.findLast(m => marks.near(cx, m, p)); if (m) { keep(); list = list.filter(x => x !== m); paintAll(); show(); } }
addEventListener('pointerdown', e => {
  if (busy === 'done') return perch.call('endSnip'); // saved or copied: any click closes it at once
  if (busy) { leave = true; return; } // still saving: close as soon as it is done
  if (e.button || B.contains(e.target) || e.target === T) return; const p = at(e);
  if (editAt) return closeText();
  if (tool && r) {
    if (!within(p)) return;
    if (tool === 'text') { e.preventDefault(); return openText(p); }
    if (tool === 'erase') { now = null; from = 'erase'; rub(p); } else now = { type: tool, color: tool === 'light' ? lightColor : color, width, pts: [p] };
    return document.documentElement.setPointerCapture(e.pointerId);
  }
  if (list.length) return; // do not lose the marks to a stray click
  clear(); $('#hint').hidden = true; perch.call('snipBusy'); from = p; document.documentElement.setPointerCapture(e.pointerId);
});
addEventListener('pointermove', e => {
  const p = at(e);
  if (now) {
    if (now.type === 'pen' || now.type === 'light') { const l = now.pts[now.pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 1.5) now.pts.push(p); }
    else { const a = now.pts[0]; if (e.shiftKey && now.type !== 'arrow') { const d = Math.max(Math.abs(p[0] - a[0]), Math.abs(p[1] - a[1])); p[0] = a[0] + Math.sign(p[0] - a[0]) * d; p[1] = a[1] + Math.sign(p[1] - a[1]) * d; } now.pts = [a, p]; }
    return paintAll();
  }
  if (from === 'erase') return rub(p);
  if (!from) return; r = [Math.min(p[0], from[0]), Math.min(p[1], from[1]), Math.abs(p[0] - from[0]), Math.abs(p[1] - from[1])]; draw();
});
addEventListener('pointerup', () => {
  if (now) { const m = now, a = m.pts[0], b = m.pts[m.pts.length - 1]; now = null; if (m.type === 'pen' || m.type === 'light' || Math.hypot(a[0] - b[0], a[1] - b[1]) > 4) { if (m.pts.length < 2) m.pts.push(a); keep(); list.push(m); } paintAll(); return show(); }
  if (from === 'erase') { from = null; return; }
  if (!from) return; from = null; if (!r || (r[2] < 5 && r[3] < 5)) r = [0, 0, innerWidth, innerHeight];
  r[2] = Math.max(1, r[2]); r[3] = Math.max(1, r[3]); draw(); show();
  const [, , w, h] = pixels(); $('#size').textContent = w + ' \u00d7 ' + h; place();
});
function place() {
  B.style.display = 'flex'; const w = B.offsetWidth, h = B.offsetHeight, below = r[1] + r[3] + 8, y = below + h < innerHeight ? below : r[1] - h - 8 > 0 ? r[1] - h - 8 : r[1] + r[3] - h - 12;
  B.style.left = Math.max(8, Math.min(innerWidth - w - 8, r[0] + r[2] - w)) + 'px'; B.style.top = y + 'px';
}

/* ---------- buttons ---------- */
B.onclick = e => {
  const b = e.target.closest('button'); if (!b || busy) return;
  if (b.dataset.tool) { closeText(); tool = tool === b.dataset.tool ? null : b.dataset.tool; }
  else if (b.dataset.color) { if (tool === 'light') lightColor = b.dataset.color; else color = b.dataset.color; if (!tool) tool = 'pen'; }
  else if (b.id === 'wide') width = SIZES[(SIZES.indexOf(width) + 1) % SIZES.length];
  else if (b.id === 'undo') undo(); else if (b.id === 'text') text(); else if (b.id === 'brief') brief(); else if (b.id === 'copy') copy(); else if (b.id === 'save') save(); else if (b.id === 'x') perch.call('endSnip');
  if (editAt) look(); show();
};
B.onpointerdown = e => { if (editAt && e.target.closest('[data-color],#wide')) e.preventDefault(); }; // keep typing while the look changes
function undo() { closeText(false); if (past.length) { list = past.pop(); paintAll(); } show(); }

// The chosen area in real screen pixels
function pixels() { const W = im.naturalWidth, H = im.naturalHeight, x = Math.round(r[0] / innerWidth * W), y = Math.round(r[1] / innerHeight * H); return [x, y, Math.max(1, Math.min(W - x, Math.round(r[2] / innerWidth * W))), Math.max(1, Math.min(H - y, Math.round(r[3] / innerHeight * H)))]; }
async function part(plain) {
  const [x, y, w, h] = pixels(), c = new OffscreenCanvas(w, h), g = c.getContext('2d'); g.drawImage(im, x, y, w, h, 0, 0, w, h);
  g.setTransform(im.naturalWidth / innerWidth, 0, 0, im.naturalHeight / innerHeight, -x, -y); if (!plain) for (const m of list) marks.paint(g, m); // marks would cover words
  return new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
}
async function finish(what, done) { // Perch closes this window itself a moment later
  if (!r || busy || from) return; closeText(); busy = true; leave = false;
  try { await perch.call(what, await part(what === 'snipText')); if (leave) return perch.call('endSnip'); busy = 'done'; $('#size').textContent = done; B.classList.add('done'); place(); }
  catch (e) { busy = false; $('#size').textContent = e.message; }
}
const text = () => { $('#size').textContent = 'Reading\u2026'; return finish('snipText', 'Text copied. Paste with Ctrl+V.'); };
const brief = () => finish('snipBrief', 'Opening the brief');
const copy = () => finish('snipCopy', 'Copied. Paste with Ctrl+V.'), save = () => finish('snipSave', 'Saved in Perch\\images');
const esc = () => { if (editAt) closeText(false); else if (tool) { tool = null; show(); } else perch.call('endSnip'); };
perch.on('esc', esc);
addEventListener('keydown', e => {
  const k = e.key.toLowerCase(); if (k === 'escape') return esc();
  if (editAt) { if (k === 'enter' && !e.shiftKey) { e.preventDefault(); closeText(); } return; }
  if (k === 'enter' || (e.ctrlKey && k === 'c')) { e.preventDefault(); copy(); } else if (k === 't' && !e.ctrlKey && !e.altKey) text(); else if (k === 'b' && !e.ctrlKey && !e.altKey) brief(); else if (e.ctrlKey && k === 's') { e.preventDefault(); save(); } else if (e.ctrlKey && k === 'z') { e.preventDefault(); undo(); }
});
show();
