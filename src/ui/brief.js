const $ = s => document.querySelector(s), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const CROSS = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8"/></svg>';
let pics = [], past = [], on = null, msgT, uid = 0;
const QUICK = [['Change these', 'Please change the marked parts as described below. Keep everything else the same.'], ['Fix problems', 'Something is wrong at each marked spot. Find the cause and fix it.'], ['Copy this style', 'Use this as the reference and make mine look the same.'], ['Explain', 'Explain what each marked part is and what it does, in simple words.']];
const TIP = 'Tip: hold Caps Lock to speak a note.';
function say(t, stay = 6000) { $('#msg').textContent = t; clearTimeout(msgT); msgT = setTimeout(() => $('#msg').textContent = TIP, stay); }
const copyOf = () => pics.map(p => ({ ...p, pins: p.pins.map(q => ({ ...q })) }));
const keep = () => { past.push(copyOf()); if (past.length > 60) past.shift(); };
const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };

/* ---------- drawing the window ---------- */
function mark(id) { on = id; $('#left').classList.remove('quiet'); document.querySelectorAll('[data-pin]').forEach(e => e.classList.toggle('on', +e.dataset.pin === id)); }
function draw(focus) {
  sized.disconnect(); let n = 0; const left = $('#left'), at = left.scrollTop, notes = [], figs = pics.map((p, i) => {
    const f = el('figure'), c = el('figcaption'), b = el('div', 'pic'), rm = el('button', 'quiet', 'Remove'), cp = el('button', 'main', 'Copy this one'); cp.setAttribute('aria-label', `Copy only picture ${i + 1}`); cp.onclick = run(() => copyOne(p)); c.append(el('b', '', pics.length > 1 ? `Picture ${i + 1}` : 'Click a spot, or drag over an area'), rm, ...(pics.length > 1 ? [cp] : [])); b.append(p.im); f.append(c, b);
    rm.onclick = () => { keep(); pics = pics.filter(x => x.id !== p.id); draw(); };
    if (pics.length > 1) notes.push(el('h2', '', `Picture ${i + 1}`));
    if (!p.pins.length && pics.length > 1) notes.push(el('p', 'soft', 'No marks. It goes along as a reference.'));
    for (const q of p.pins) { const k = ++n; b.append(pinOn(b, p, q, k)); notes.push(noteOf(p, q, k)); }
    drawOn(b, p); sized.observe(b);
    return f;
  });
  left.replaceChildren(...(figs.length ? figs : [no])); left.scrollTop = at; placeAll();
  if (figs.length && !n) notes.push(el('p', 'soft', 'Click a spot to place a pin, or drag over an area to draw a box. Its number appears there, and its note opens here.'));
  $('#notes').replaceChildren(...notes); document.querySelectorAll('.note textarea').forEach(grow);
  $('#undo').disabled = !past.length; $('#copy').disabled = !pics.length; $('#copy').textContent = pics.length > 1 ? `Copy all ${pics.length} together` : 'Copy brief'; $('#copy').className = pics.length > 1 ? '' : 'main';
  mark(focus || null); if (focus) { const t = document.querySelector(`.note[data-pin="${focus}"] textarea`); if (t) t.focus(); }
}
$('#shot').onclick = run(() => perch.call('briefSnip'));
const no = $('#no'); function placeAll() { document.querySelectorAll('.mk').forEach(m => m.place()); }
const sized = new ResizeObserver(placeAll); // the picture gets smaller or larger with the window
/* ---------- marks on the picture: a pin, a box around an area, or a line like a ruler ---------- */
const KINDS = [['', 'Pin', '<path d="M8 14.500s-4.700-4.200-4.700-7.800a4.700 4.700 0 0 1 9.400 0c0 3.600-4.700 7.800-4.700 7.800z"/>'], ['box', 'Box', '<rect x="2" y="3.500" width="12" height="9" rx="2"/>'], ['line', 'Line', '<path d="M2 8h12M2 5v6M14 5v6"/>']];
const lim = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
// Starts after a few pixels, so a plain click never moves anything. go gets the distance moved, in parts of the picture.
function drag(e, b, begin, go, end) {
  let from = null, was, st;
  e.onpointerdown = v => { if (v.button) return; v.stopPropagation(); from = [v.clientX, v.clientY]; was = copyOf(); st = begin(); e.setPointerCapture(v.pointerId); };
  e.onpointermove = v => { if (!from) return; const dx = v.clientX - from[0], dy = v.clientY - from[1]; if (was) { if (Math.hypot(dx, dy) < 4) return; past.push(was); was = null; $('#undo').disabled = false; } go(st, dx / b.clientWidth, dy / b.clientHeight); };
  e.onpointerup = e.onpointercancel = () => { if (!from) return; from = null; end(); };
}
const focusNote = id => { mark(id); const t = document.querySelector(`.note[data-pin="${id}"] textarea`); if (t) { t.scrollIntoView({ block: 'nearest' }); t.focus(); } };
function change(p, q, kind, b) {
  if ((q.kind || '') === kind) return; keep(); const c = q.kind ? [(q.x + q.x2) / 2, (q.y + q.y2) / 2] : [q.x, q.y], w = Math.min(.9, 180 / b.clientWidth), h = Math.min(.9, 90 / b.clientHeight);
  if (!kind) { delete q.kind; delete q.x2; delete q.y2; [q.x, q.y] = c; }
  else if (kind === 'line') { const l = q.kind ? Math.abs(q.x2 - q.x) : w; q.x = lim(c[0] - l / 2, 0, 1 - l); q.x2 = q.x + l; q.y = q.y2 = c[1]; }
  else { const W = q.kind ? Math.max(.03, Math.abs(q.x2 - q.x)) : w; q.x = lim(c[0] - W / 2, 0, 1 - W); q.x2 = q.x + W; q.y = lim(c[1] - h / 2, 0, 1 - h); q.y2 = q.y + h; }
  q.kind = kind || undefined; draw(q.id);
}
function pinOn(b, p, q, k) {
  const m = el('div', 'mk'), tag = el('button', 'pin' + (q.kind ? ' dia' : '')), shape = q.kind ? el('div', q.kind) : null, opts = el('div', 'opts'), px = el('small'), dots = []; m.dataset.pin = q.id; tag.append(el('span', '', k)); tag.setAttribute('aria-label', `Mark ${k}`);
  for (const [kind, name, icon] of KINDS) { const o = el('button', (q.kind || '') === kind ? 'on' : ''); o.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${icon}</svg>`; o.append(name); o.setAttribute('aria-pressed', (q.kind || '') === kind); o.onclick = v => { v.stopPropagation(); change(p, q, kind, b); }; opts.append(o); }
  opts.append(px); opts.onpointerdown = v => v.stopPropagation();
  const back = () => focusNote(q.id); // after moving or stretching you can go on writing the note
  const place = () => {
    const W = b.clientWidth, H = b.clientHeight, x = q.x * W, y = q.y * H; let ox = x, top = y, end = y; if (!W) return;
    if (!q.kind) { tag.style.left = x + 'px'; tag.style.top = y + 'px'; const d = y < 36; tag.classList.toggle('down', d); top = d ? y : y - 38; end = d ? y + 38 : y; }
    else {
      const X = q.x2 * W, Y = q.y2 * H, box = q.kind === 'box'; ox = (x + X) / 2; end = Math.max(y, Y);
      if (box) Object.assign(shape.style, { left: x + 'px', top: y + 'px', width: X - x + 'px', height: Y - y + 'px' });
      else Object.assign(shape.style, { left: x + 'px', top: y + 'px', width: Math.hypot(X - x, Y - y) + 'px', transform: `translateY(-50%) rotate(${Math.atan2(Y - y, X - x)}rad)` });
      const [tx, ty] = brief.tag(q, W, H, 22); tag.style.left = tx + 'px'; tag.style.top = ty + 'px'; top = Math.min(y, Y, ty - 20); end = Math.max(end, ty > end ? ty + 20 : end);
      for (const [d, dx, dy] of dots) { d.style.left = (dx === 'a' ? x : dx === 'b' ? X : x + (X - x) * dx) + 'px'; d.style.top = (dx === 'a' ? y : dx === 'b' ? Y : y + (Y - y) * dy) + 'px'; }
      px.textContent = brief.size(q, p);
    }
    const ow = opts.offsetWidth || 190; opts.style.left = lim(ox - ow / 2, 0, Math.max(0, W - ow)) + 'px'; opts.style.top = (end + 52 < H || top < 52 ? end + 12 : top - 48) + 'px';
  };
  drag(tag, b, () => ({ ...q }), (s, dx, dy) => {
    if (!q.kind) { q.x = lim(s.x + dx); q.y = lim(s.y + dy); return place(); }
    dx = lim(dx, -Math.min(s.x, s.x2), 1 - Math.max(s.x, s.x2)); dy = lim(dy, -Math.min(s.y, s.y2), 1 - Math.max(s.y, s.y2)); q.x = s.x + dx; q.x2 = s.x2 + dx; q.y = s.y + dy; q.y2 = s.y2 + dy; place();
  }, back);
  tag.onclick = v => { v.stopPropagation(); focusNote(q.id); };
  const grip = (dx, dy, cur, go) => { const d = el('div', 'grip'); d.style.cursor = cur; drag(d, b, () => { mark(q.id); return { ...q }; }, (s, x, y) => { go(s, x, y); place(); }, back); d.onclick = v => v.stopPropagation(); dots.push([d, dx, dy]); };
  if (q.kind === 'box') for (const [dx, dy, cur] of [[0, 0, 'nwse'], [.5, 0, 'ns'], [1, 0, 'nesw'], [1, .5, 'ew'], [1, 1, 'nwse'], [.5, 1, 'ns'], [0, 1, 'nesw'], [0, .5, 'ew']]) grip(dx, dy, cur + '-resize', (s, x, y) => {
    const w = 10 / b.clientWidth, h = 10 / b.clientHeight; if (dx === 0) q.x = lim(s.x + x, 0, s.x2 - w); if (dx === 1) q.x2 = lim(s.x2 + x, s.x + w, 1); if (dy === 0) q.y = lim(s.y + y, 0, s.y2 - h); if (dy === 1) q.y2 = lim(s.y2 + y, s.y + h, 1);
  });
  if (q.kind === 'line') for (const [end, X, Y, oX, oY] of [['a', 'x', 'y', 'x2', 'y2'], ['b', 'x2', 'y2', 'x', 'y']]) grip(end, 0, 'crosshair', (s, x, y) => { // nearly straight lines become straight
    q[X] = lim(s[X] + x); q[Y] = lim(s[Y] + y); if (Math.abs(q[Y] - s[oY]) * b.clientHeight < 6) q[Y] = s[oY]; else if (Math.abs(q[X] - s[oX]) * b.clientWidth < 6) q[X] = s[oX];
  });
  m.append(...(shape ? [shape] : []), ...dots.map(d => d[0]), tag, opts); m.place = place; return m;
}
// A click on the picture places a pin. Pressing and dragging draws a box.
function drawOn(b, p) {
  let from = null, ghost = null; const at = v => { const r = b.getBoundingClientRect(); return [lim((v.clientX - r.left) / r.width), lim((v.clientY - r.top) / r.height)]; };
  b.onpointerdown = v => { if (v.button || v.target !== b) return; from = at(v); b.setPointerCapture(v.pointerId); };
  const area = v => { const t = at(v); return { x: Math.min(from[0], t[0]), y: Math.min(from[1], t[1]), x2: Math.max(from[0], t[0]), y2: Math.max(from[1], t[1]) }; };
  b.onpointermove = v => { if (!from) return; const a = area(v); if (!ghost) { if (Math.hypot((a.x2 - a.x) * b.clientWidth, (a.y2 - a.y) * b.clientHeight) < 6) return; ghost = el('div', 'box'); b.append(ghost); mark(null); } Object.assign(ghost.style, { left: a.x * 100 + '%', top: a.y * 100 + '%', width: (a.x2 - a.x) * 100 + '%', height: (a.y2 - a.y) * 100 + '%' }); };
  b.onpointerup = v => { if (!from) return; const a = area(v), big = ghost && (a.x2 - a.x) * b.clientWidth >= 10 && (a.y2 - a.y) * b.clientHeight >= 10, q = { id: ++uid, note: '', ...(big ? { kind: 'box', ...a } : { x: from[0], y: from[1] }) }; from = ghost = null; keep(); p.pins.push(q); draw(q.id); };
  b.onpointercancel = () => { from = null; if (ghost) ghost.remove(); ghost = null; };
}
function noteOf(p, q, k) {
  const r = el('div', 'note'), t = el('textarea'), x = el('button', 'quiet x'); r.dataset.pin = q.id; t.rows = 1; t.value = q.note; t.placeholder = q.kind === 'box' ? 'What about this area?' : q.kind ? 'What about this distance?' : 'What about this spot?'; t.setAttribute('aria-label', `Note for pin ${k}`); x.innerHTML = CROSS; x.setAttribute('aria-label', `Remove pin ${k}`);
  t.oninput = () => { q.note = t.value; grow(t); $('#left').classList.add('quiet'); }; // the options leave the picture free while you write
  t.onfocus = () => { mark(q.id); const e = document.querySelector(`.mk[data-pin="${q.id}"] .pin`); if (e) e.scrollIntoView({ block: 'nearest' }); };
  t.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); const l = [...document.querySelectorAll('.note textarea')], y = l[l.indexOf(t) + 1]; y ? y.focus() : t.blur(); } };
  x.onclick = () => { keep(); p.pins = p.pins.filter(z => z.id !== q.id); draw(); };
  r.append(el('i', '', k), t, x); return r;
}

/* ---------- pictures coming in ---------- */
async function add(list) {
  let bad = 0, extra = 0;
  for (const { id, data } of list) {
    if (id && pics.some(p => p.id === id)) continue; if (pics.length >= 8) { extra++; continue; }
    const im = new Image(); im.alt = ''; im.src = URL.createObjectURL(new Blob([data])); try { await im.decode(); } catch { bad++; continue; }
    im.style.width = im.naturalWidth / devicePixelRatio + 'px'; if (!pics.some(p => id && p.id === id)) pics.push({ id: id || 'own' + ++uid, im, w: im.naturalWidth, h: im.naturalHeight, pins: [] });
  }
  draw(); if (extra) say('A brief holds up to 8 pictures. The rest were left out.'); else if (bad) say('That picture could not be opened.');
}
const take = async () => add(await perch.call('briefTake'));
perch.on('add', take); take();
const files = l => [...l].filter(f => f.type.startsWith('image/'));
const own = async l => { if (l.length) add(await Promise.all(l.map(async f => ({ data: await f.arrayBuffer() })))); };
addEventListener('paste', e => { const l = files(e.clipboardData.files); if (l.length) { e.preventDefault(); own(l); } });
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); own(files(e.dataTransfer.files)); });

/* ---------- the finished brief ---------- */
// The pins and the notes go into the picture itself, so one paste gives the chat everything
async function paint(p, name, lines, goal) {
  const w = p.im.naturalWidth, h = p.im.naturalHeight, W = Math.max(w, 760), s = Math.max(1, W / 1150), pad = 18 * s, fs = 18 * s, lh = 26 * s, r = 15 * s, font = b => `${b} ${fs}px "Segoe UI",sans-serif`;
  const c = new OffscreenCanvas(W, 10); let g = c.getContext('2d');
  const wrap = (text, room) => text.split('\n').flatMap(l => { const out = []; let cur = ''; for (let word of l.split(/\s+/)) { while (g.measureText(word).width > room) { let k = word.length - 1; while (k > 1 && g.measureText(word.slice(0, k)).width > room) k--; if (cur) out.push(cur); cur = ''; out.push(word.slice(0, k)); word = word.slice(k); } const t = cur ? cur + ' ' + word : word; if (g.measureText(t).width > room) { out.push(cur); cur = word; } else cur = t; } out.push(cur); return out; });
  g.font = font(600); const head = [...(name ? [name] : []), ...(goal ? wrap(goal, W - pad * 2) : [])]; g.font = font(400);
  const rows = lines.map(l => ({ n: l.n, text: wrap(l.text, W - pad * 2 - r * 2 - 10 * s) })), count = head.length + rows.reduce((a, l) => a + l.text.length, 0), H = count ? pad * 2 + head.length * lh + (head.length && rows.length ? 8 * s : 0) + rows.reduce((a, l) => a + l.text.length * lh + 8 * s, 0) : 0;
  c.height = Math.round(h + H); g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, c.height); g.drawImage(p.im, 0, 0, w, h); if (H) { g.fillStyle = '#dcdce1'; g.fillRect(0, h, W, Math.max(1, s)); }
  const pin = (x, y, n, tip) => {
    if (tip) { // the point of the pin, from the number to the spot
      const [tx, ty] = tip, a = Math.atan2(ty - y, tx - x), k = Math.PI / 4; g.beginPath(); g.moveTo(x + Math.cos(a - k) * r, y + Math.sin(a - k) * r); g.lineTo(tx, ty); g.lineTo(x + Math.cos(a + k) * r, y + Math.sin(a + k) * r); g.lineJoin = 'round';
      g.lineWidth = 6 * s; g.strokeStyle = 'rgba(0,0,0,.5)'; g.stroke(); g.lineWidth = 4.4 * s; g.strokeStyle = '#fff'; g.stroke();
    }
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = '#d92d20'; g.fill(); g.lineWidth = 2.2 * s; g.strokeStyle = '#fff'; g.stroke(); g.beginPath(); g.arc(x, y, r + 1.6 * s, 0, 7); g.lineWidth = s; g.strokeStyle = 'rgba(0,0,0,.5)'; if (!tip) g.stroke(); if (tip) { const [tx, ty] = tip, a = Math.atan2(ty - y, tx - x), k = Math.PI / 4; g.beginPath(); g.moveTo(x + Math.cos(a - k) * r, y + Math.sin(a - k) * r); g.lineTo(tx, ty); g.lineTo(x + Math.cos(a + k) * r, y + Math.sin(a + k) * r); g.lineTo(x, y); g.fillStyle = '#d92d20'; g.fill(); } g.fillStyle = '#fff'; g.font = `700 ${15 * s}px "Segoe UI",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, x, y + s * .6); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; };
  const e = r + 3 * s, hold = (v, max) => max < e * 2 ? max / 2 : Math.max(e, Math.min(max - e, v));
  // Boxes and lines: white under red, so they show on any picture
  const shape = (q, n) => {
    const x = q.x * w, y = q.y * h, X = q.x2 * w, Y = q.y2 * h, path = new Path2D(), dia = new Path2D(), d = 21 * s;
    if (q.kind === 'box') path.roundRect(x, y, X - x, Y - y, Math.min(9 * s, (X - x) / 3, (Y - y) / 3)); else { const a = Math.atan2(Y - y, X - x) + Math.PI / 2, u = Math.cos(a) * 9 * s, v = Math.sin(a) * 9 * s; path.moveTo(x, y); path.lineTo(X, Y); for (const [i, j] of [[x, y], [X, Y]]) { path.moveTo(i - u, j - v); path.lineTo(i + u, j + v); } }
    const [tx, ty] = brief.tag(q, w, h, d + 2 * s); dia.moveTo(tx, ty - d); dia.lineTo(tx + d, ty); dia.lineTo(tx, ty + d); dia.lineTo(tx - d, ty); dia.closePath(); g.lineJoin = g.lineCap = 'round';
    g.strokeStyle = '#fff'; g.lineWidth = 6.5 * s; g.stroke(path); g.strokeStyle = '#d92d20'; g.lineWidth = 3.5 * s; g.stroke(path); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 5.5 * s; g.stroke(dia); g.strokeStyle = '#fff'; g.lineWidth = 4 * s; g.stroke(dia); g.fillStyle = '#d92d20'; g.fill(dia);
    g.fillStyle = '#fff'; g.font = `700 ${15 * s}px "Segoe UI",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, tx, ty + s * .6); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  };
  p.pins.forEach((q, k) => { if (q.kind) return shape(q, lines[k].n); const x = q.x * w, y = q.y * h, d = r * 1.42 + 3 * s, up = y - d - e >= 0; pin(hold(x, w), hold(up ? y - d : y + d, h), lines[k].n, [x, y]); });
  let y = h + pad; g.fillStyle = '#1d1d1f'; g.font = font(600); for (const l of head) { g.fillText(l, pad, y + fs); y += lh; } if (head.length) y += 8 * s;
  for (const l of rows) { pin(pad + r, y + lh / 2, l.n); g.fillStyle = '#1d1d1f'; g.font = font(400); for (const t of l.text) { g.fillText(t, pad + r * 2 + 10 * s, y + fs); y += lh; } y += 8 * s; }
  return new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
}
const state = () => ({ goal: $('#goal').value, pics });
function run(f) { return async () => { try { await f(); } catch (e) { say(e.message); } }; }
async function copyOne(p) {
  const s = state(), i = pics.indexOf(p); if (i < 0) return;
  await perch.call('briefCopy', [await paint(p, '', brief.lines(pics)[i], s.goal.trim())], brief.write({ ...s, only: i }), p.id); say(`Only picture ${i + 1} is copied. Paste it with Ctrl+V in your chat.`, 12000);
}
$('#copy').onclick = run(async () => {
  if (pics.length === 1) { await copyOne(pics[0]); return say('Copied. Paste with Ctrl+V in your chat. Your notes are under the picture.', 12000); }
  const s = state(), l = brief.lines(pics), out = []; for (let i = 0; i < pics.length; i++) out.push(await paint(pics[i], `Picture ${i + 1}`, l[i], i ? '' : s.goal.trim()));
  await perch.call('briefCopy', out, brief.write(s), 'all'); say(`All ${out.length} pictures are copied. Paste them with Ctrl+V in your chat.`, 12000);
});
$('#text').onclick = run(async () => { const t = brief.write(state()); if (!t) throw new Error('Mark a spot or write what you want first.'); await perch.call('copyText', t); say('Text copied. Paste it after the picture.'); });
$('#undo').onclick = () => { if (past.length) { pics = past.pop(); draw(); } };
$('#new').onclick = () => { if (pics.length) keep(); perch.call('briefForget'); pics = []; $('#goal').value = ''; draw(); };
addEventListener('keydown', e => { if (e.ctrlKey && e.key.toLowerCase() === 'z' && !/TEXTAREA|INPUT/.test(document.activeElement.tagName)) { e.preventDefault(); $('#undo').click(); } });
$('#quick').append(...QUICK.map(([name, text]) => { const b = el('button', '', name); b.onclick = () => { const g = $('#goal'), v = g.value.trim(); g.value = !v || QUICK.some(q => q[1] === v) ? text : v.includes(text) ? v : v + '\n' + text; grow(g); }; return b; }));
$('#goal').oninput = e => grow(e.target); $('#msg').textContent = TIP; draw();
