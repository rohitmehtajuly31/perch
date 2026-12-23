const $ = s => document.querySelector(s); let S = { items: [] }, sel = new Set(), last = -1, timer;
const tip = () => !S.items.length ? '' : sel.size ? `${sel.size} selected. Drag any one of them to move them all.` : 'Alt + click copies pictures while this is open.';
function say(t) { $('#msg').textContent = t; clearTimeout(timer); timer = setTimeout(() => $('#msg').textContent = tip(), 3500); }
const ids = () => S.items.filter(i => sel.has(i.id)).map(i => i.id);
function mark() {
  document.querySelectorAll('.it').forEach(b => { b.setAttribute('aria-pressed', sel.has(b.dataset.id)); }); document.querySelectorAll('.tx[data-id]').forEach(b => b.classList.toggle('sel', sel.has(b.dataset.id)));
  const n = S.items.length, k = sel.size;
  $('#n').textContent = n || ''; $('#save').textContent = k ? `Save ${k}` : 'Save all'; $('#ct').textContent = k ? `Clear ${k}` : 'Clear all'; $('#copy').textContent = k ? `Copy ${k}` : 'Copy all'; $('#all').textContent = n && k === n ? 'Select none' : 'Select all';
  for (const b of ['#save', '#clear', '#all', '#copy']) $(b).disabled = !n;
  $('#undo').hidden = !S.canUndo; clearTimeout(timer); $('#msg').textContent = tip();
}
const open = new Set(), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };
// A piece of text: drag the whole card into any app, or press Copy. It stays small until Show is pressed.
function card(it, i) {
  const c = el('div', 'tx' + (open.has(it.id) ? ' open' : '')), p = el('p', '', it.text.startsWith(it.title) && !open.has(it.id) ? it.text.slice(it.title.length).trim() || it.text : it.text), row = el('div'), cp = el('button', '', 'Copy'), sh = el('button', '', open.has(it.id) ? 'Less' : 'Show');
  c.dataset.id = it.id; c.draggable = true; row.append(el('small', '', it.note || `${it.text.split(/\s+/).length} words`), sh, cp); c.append(el('b', '', it.title), p, row);
  cp.onclick = e => { e.stopPropagation(); run(async () => { await perch.call('clipCopy', [it.id]); cp.textContent = 'Copied'; setTimeout(() => cp.textContent = 'Copy', 1200); })(); };
  sh.onclick = e => { e.stopPropagation(); open.has(it.id) ? open.delete(it.id) : open.add(it.id); const n = card(it, i); c.replaceWith(n); mark(); n.scrollIntoView({ block: 'nearest' }); };
  c.onclick = () => { sel.has(it.id) ? sel.delete(it.id) : sel.add(it.id); last = i; mark(); };
  c.ondragstart = e => { const l = sel.has(it.id) ? S.items.filter(x => x.kind && sel.has(x.id)) : [it]; e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('text/plain', l.map(x => x.text).join('\n\n')); };
  return c;
}
function busy(w) { const c = el('div', 'tx work'), row = el('div'), x = el('button', '', 'Stop'); x.onclick = () => perch.call('stopWork'); row.append(el('small', '', w.note + '\u2026'), x); c.append(el('b', '', w.title), row); return c; }
function draw(s) {
  const more = s.items.length > S.items.length, last1 = s.items[s.items.length - 1]; if (more && S.work && last1.kind) open.add(last1.id); // new key points show in full at once
  S = s; sel = new Set(ids());
  const box = document.createElement('div'); box.id = 'box'; let no;
  if (!S.items.length) { no = document.createElement('div'); no.id = 'no'; const b = document.createElement('b'); b.textContent = 'Hold Alt and click a picture'; no.append(b, 'It appears here, ready to drag anywhere. If no frame appears over a picture, hold Alt and drag a box around it.'); }
  $('#g').replaceChildren(...S.items.map((it, i) => {
    if (it.kind) return card(it, i);
    const b = document.createElement('button'), im = new Image(); im.src = it.src; im.alt = `Picture ${i + 1}`; b.className = 'it'; b.dataset.id = it.id; b.draggable = true; b.append(im);
    b.onclick = e => { if (e.shiftKey && last >= 0) for (let k = Math.min(last, i); k <= Math.max(last, i); k++) S.items[k] && sel.add(S.items[k].id); else sel.has(it.id) ? sel.delete(it.id) : sel.add(it.id); last = i; mark(); };
    b.ondragstart = e => { e.preventDefault(); perch.drag(sel.has(it.id) ? ids() : [it.id]); };
    return b;
  }), ...(S.work ? [busy(S.work)] : no ? [no] : []), box);
  mark(); if (more || S.work) $('#g').scrollTop = 1e6;
  const top = more && open.has(last1.id) && document.querySelector(`.tx[data-id="${last1.id}"]`); if (top) $('#g').scrollTop = top.offsetTop - 12;
}
const run = f => async () => { try { await f(); } catch (e) { say(e.message); } };
$('#save').onclick = run(async () => { const n = await perch.call('clipSave', ids()); say(`${n} saved to your PC.`); const b = document.createElement('button'); b.textContent = 'Open folder'; b.style.marginLeft = '8px'; b.onclick = () => perch.call('openImages'); $('#msg').append(b); clearTimeout(timer); timer = setTimeout(() => $('#msg').textContent = tip(), 9000); });
$('#clear').onclick = run(() => perch.call('clipClear', ids())); $('#undo').onclick = run(() => perch.call('clipUndo'));
$('#copy').onclick = run(async () => { const n = await perch.call('clipCopy', ids()); say(`${n} ready. Paste with Ctrl+V.`); });
$('#all').onclick = () => { sel = sel.size === S.items.length ? new Set() : new Set(S.items.map(i => i.id)); mark(); };
$('#hide').onclick = run(() => perch.call('hideClip'));
// Drag across the empty space to select a group
let from = null; const g = $('#g'), pos = e => { const r = g.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top + g.scrollTop]; };
g.addEventListener('pointerdown', e => { if (e.button || e.target !== g || e.offsetX > g.clientWidth) return; from = pos(e); g.setPointerCapture(e.pointerId); });
g.addEventListener('pointermove', e => {
  if (!from) return; const [x, y] = pos(e), l = Math.min(x, from[0]), t = Math.min(y, from[1]), w = Math.abs(x - from[0]), h = Math.abs(y - from[1]);
  Object.assign($('#box').style, { display: 'block', left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' });
  sel = new Set([...document.querySelectorAll('.it,.tx[data-id]')].filter(b => b.offsetLeft < l + w && b.offsetLeft + b.offsetWidth > l && b.offsetTop < t + h && b.offsetTop + b.offsetHeight > t).map(b => b.dataset.id)); mark();
});
g.addEventListener('pointerup', () => { if (!from) return; from = null; if ($('#box').style.display !== 'block') { sel.clear(); mark(); } $('#box').style.display = 'none'; });
perch.on('clip', draw); perch.on('say', say); perch.call('clip').then(draw);
