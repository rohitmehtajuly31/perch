// The whiteboard: Excalidraw (github.com/excalidraw/excalidraw, MIT) with Perch's boards, AI diagrams and picture buttons around it.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Excalidraw, MainMenu, convertToExcalidrawElements, restoreElements, exportToBlob, exportToSvg, getSceneVersion, newElementWith, FONT_FAMILY, CaptureUpdateAction } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import tidyLayout from '../src/ui/layout.js';

const $ = s => document.querySelector(s), h = React.createElement, uid = () => Math.random().toString(36).slice(2, 10);
const FONT = FONT_FAMILY.Nunito, ROUND = { type: 3 }, INK = '#1e1e1e';
let api = null, id = null, seen = -1, saveT = null, ready = false, root = null;
let toastT; const toast = t => { $('#toast').textContent = t; $('#toast').style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => $('#toast').style.display = 'none', 3200); };

/* ---------- arrows between boxes ---------- */
const BOX = new Set(['rectangle', 'diamond', 'ellipse', 'image', 'text']);
function wire(a, b, gap = 5) {
  const ax = a.x + a.width / 2, ay = a.y + a.height / 2, bx = b.x + b.width / 2, by = b.y + b.height / 2;
  if (b.y + b.height < a.y && Math.abs(ax - bx) < (a.width + b.width) / 2) { // a loop back up goes round the side
    const m = Math.max(a.x + a.width, b.x + b.width) + 60; return [[a.x + a.width + gap, ay], [m, ay - Math.min(30, (ay - by) / 4)], [m, by + Math.min(30, (ay - by) / 4)], [b.x + b.width + gap, by]];
  }
  const across = Math.max(b.x - a.x - a.width, a.x - b.x - b.width) > Math.max(b.y - a.y - a.height, a.y - b.y - b.height);
  if (across) { const s = bx > ax ? 1 : -1; return [[ax + s * (a.width / 2 + gap), ay], [bx - s * (b.width / 2 + gap), by]]; }
  const s = by > ay ? 1 : -1; return [[ax, ay + s * (a.height / 2 + gap)], [bx, by - s * (b.height / 2 + gap)]];
}
const line = p => { const xs = p.map(q => q[0]), ys = p.map(q => q[1]); return { x: p[0][0], y: p[0][1], points: p.map(q => [q[0] - p[0][0], q[1] - p[0][1]]), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }; };
// Puts every arrow that joins two boxes neatly between them, with its label in the middle
function rewire(list, only) {
  const by = new Map(list.map(e => [e.id, e])), moved = new Map();
  for (const e of list) {
    if (e.type !== 'arrow' || e.isDeleted || !e.startBinding || !e.endBinding || (only && !only.has(e.id))) continue;
    const a = by.get(e.startBinding.elementId), b = by.get(e.endBinding.elementId); if (!a || !b) continue; const p = wire(a, b);
    moved.set(e.id, newElementWith(e, { ...line(p), roundness: { type: 2 }, startBinding: { ...e.startBinding, focus: 0, gap: 5, fixedPoint: null }, endBinding: { ...e.endBinding, focus: 0, gap: 5, fixedPoint: null } }));
    const t = list.find(x => x.type === 'text' && x.containerId === e.id), m = p.length === 4 ? [(p[1][0] + p[2][0]) / 2, (p[1][1] + p[2][1]) / 2] : [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
    if (t) moved.set(t.id, newElementWith(t, { x: m[0] - t.width / 2, y: m[1] - t.height / 2 }));
  }
  return list.map(e => moved.get(e.id) || e);
}

/* ---------- boards made before Excalidraw ---------- */
const look = o => ({ strokeColor: o.color === '#1a1524' ? INK : o.color || INK, strokeWidth: Math.max(1, Math.round(o.width || 2)), roughness: 0, fillStyle: 'solid', strokeStyle: o.dash ? 'dashed' : 'solid' });
const TINT = { '#562367': '#f1e9f4', '#9a6bab': '#f5eff8', '#7d7884': '#f1f0f2', '#9b2c2c': '#fbeaea', '#2f6b4f': '#e6f3ec' };
function box(o) {
  const type = { diamond: 'diamond', ellipse: 'ellipse' }[o.shape] || 'rectangle', note = o.shape === 'note';
  return { id: o.id, type, x: o.x, y: o.y, width: o.w, height: o.h, ...look(o), ...(note ? { strokeColor: '#b99bc4', backgroundColor: '#f1e9f4', strokeWidth: 1 } : { backgroundColor: o.fill ? TINT[o.color] || '#f1f0f2' : 'transparent' }), roundness: type === 'ellipse' ? null : type === 'diamond' ? { type: 2 } : ROUND,
    ...(o.text ? { label: { text: o.text, fontSize: o.fs || 16, fontFamily: FONT, strokeColor: INK } } : {}) };
}
function fromItems(items) {
  const files = {}, by = new Map(items.map(o => [o.id, o])), sk = [], pens = [];
  for (const o of items.filter(o => o.type !== 'link')) {
    if (o.type === 'pen') { const x = o.pts[0][0], y = o.pts[0][1], xs = o.pts.map(p => p[0]), ys = o.pts.map(p => p[1]); pens.push({ id: o.id, type: 'freedraw', x, y, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys), points: o.pts.map(p => [p[0] - x, p[1] - y]), pressures: o.pts.map(() => .5), simulatePressure: false, ...look(o), strokeWidth: (o.width || 2.5) / 3.2 }); /* its pen draws about three times wider than its lines */ }
    else if (o.type === 'image') { files[o.id] = { id: o.id, dataURL: o.src, mimeType: (/^data:([^;,]+)/.exec(o.src) || [])[1] || 'image/png', created: Date.now() }; sk.push({ id: o.id, type: 'image', x: o.x, y: o.y, width: o.w, height: o.h, fileId: o.id, status: 'saved', scale: [1, 1] }); }
    else if (o.shape === 'text') { if (o.text) sk.push({ id: o.id, type: 'text', x: o.x, y: o.y, text: o.text, fontSize: o.fs || 20, fontFamily: FONT, strokeColor: look(o).strokeColor, ...(o.h > (o.fs || 20) * 1.3 * (o.text.split('\n').length + .6) ? { width: o.w * 1.08, autoResize: false, originalText: o.text } : {}) }); } // only text that already ran over several lines keeps its width
    else sk.push(box(o));
  }
  const kept = new Set(sk.map(e => e.id)), spot = e => by.get(e.id) && kept.has(e.id) ? { x: by.get(e.id).x, y: by.get(e.id).y, width: by.get(e.id).w, height: by.get(e.id).h, id: e.id } : { x: e.x || 0, y: e.y || 0, width: 0, height: 0 };
  for (const o of items.filter(o => o.type === 'link')) {
    const a = spot(o.from), b = spot(o.to), both = a.id && b.id;
    sk.push({ id: o.id, type: o.plain ? 'line' : 'arrow', ...line(wire(a, b, both ? 5 : 0)), ...look(o), roundness: { type: 2 }, ...(o.plain ? {} : { ...(a.id ? { start: { id: a.id } } : {}), ...(b.id ? { end: { id: b.id } } : {}), ...(o.text ? { label: { text: o.text, fontSize: 14, fontFamily: FONT } } : {}) }) });
  }
  return { elements: rewire(restoreElements([...convertToExcalidrawElements(sk, { regenerateIds: false }), ...pens], null, { repairBindings: true })), files };
}

/* ---------- saving ---------- */
// Text can only be measured once its font has loaded
const fontReady = () => Promise.race([document.fonts.load(`20px Nunito`, 'Aa'), new Promise(ok => setTimeout(ok, 1500))]);
const live = () => api.getSceneElements();
async function save() {
  clearTimeout(saveT); saveT = null; if (!id || !api) return;
  const elements = live(), all = api.getFiles(), files = {}; for (const e of elements) if (e.fileId && all[e.fileId]) files[e.fileId] = all[e.fileId];
  try { await perch.call('saveBoard', id, { name: $('#name').value.trim() || 'Untitled board', scene: { elements, files } }); } catch (e) { toast('Could not save: ' + e.message); }
}
// The chosen shape stays chosen, so several can be drawn in a row. The padlock turns this off, and that choice is remembered.
const keepTool = () => localStorage.getItem('keepTool') !== 'no';
function changed(elements, state) { if (!ready) return; if (state.activeTool.locked !== keepTool()) localStorage.setItem('keepTool', state.activeTool.locked ? 'yes' : 'no'); const v = getSceneVersion(elements); if (v === seen) return; seen = v; clearTimeout(saveT); saveT = setTimeout(save, 500); }
async function load(i) {
  if (saveT) await save(); ready = false; api = null;
  const b = i && await perch.call('loadBoard', i); id = i || uid(); $('#name').value = b ? b.name : 'Untitled board'; window.boardId = id;
  const scene = !b ? { elements: [], files: {} } : b.scene ? { elements: restoreElements(b.scene.elements, null, { repairBindings: true }), files: b.scene.files || {} } : fromItems(b.items || []);
  const initialData = { elements: scene.elements, files: scene.files, scrollToContent: true, appState: { activeTool: { type: 'selection', customType: null, locked: keepTool(), lastActiveTool: null, fromSelection: false }, viewBackgroundColor: '#ffffff', currentItemRoundness: 'round', currentItemRoughness: 0, currentItemStrokeWidth: 2, currentItemFillStyle: 'solid', currentItemFontFamily: FONT, currentItemFontSize: 20, currentItemArrowType: 'round' } };
  root.render(h(Excalidraw, { key: id, initialData, theme: 'light', langCode: 'en', name: 'board', autoFocus: true, handleKeyboardGlobally: true, onChange: changed,
    excalidrawAPI: a => { api = window.board = a; seen = getSceneVersion(scene.elements); setTimeout(async () => { if (b && !b.scene) { await fontReady(); if (api === a) a.updateScene({ elements: rewire(restoreElements(a.getSceneElements(), null, { refreshDimensions: true, repairBindings: true })), captureUpdate: CaptureUpdateAction.NEVER }); } if (api === a) { seen = getSceneVersion(a.getSceneElements()); ready = true; } }, 300); },
    UIOptions: { canvasActions: { changeViewBackgroundColor: false, clearCanvas: true, export: false, loadScene: false, saveToActiveFile: false, saveAsImage: false, toggleTheme: false } } },
    h(MainMenu, null, h(MainMenu.DefaultItems.SearchMenu), h(MainMenu.DefaultItems.Help), h(MainMenu.DefaultItems.ClearCanvas))));
}

/* ---------- buttons ---------- */
const chosen = () => { const s = api.getAppState().selectedElementIds, l = live(), pick = l.filter(e => s[e.id] || s[e.containerId]); return pick.length ? pick : l; };
const run = f => async () => { try { await f(); } catch (e) { toast(e.message); } };
const url = b => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
const look2 = { exportBackground: true, viewBackgroundColor: '#ffffff', exportWithDarkMode: false };
async function png() { const elements = chosen(); if (!elements.length) throw new Error('The board is empty'); return url(await exportToBlob({ elements, files: api.getFiles(), appState: look2, exportPadding: 32, mimeType: 'image/png', getDimensions: (w, hh) => { const scale = Math.min(2, 8000 / Math.max(w, hh)); return { width: w * scale, height: hh * scale, scale }; } })); }
const fname = x => ($('#name').value.trim() || 'board') + x;
$('#copy').onclick = run(async () => { await perch.call('copyPng', await png()); toast('Copied. Paste it anywhere with Ctrl+V'); });
$('#brief').onclick = run(async () => { await perch.call('briefPng', await png()); });
$('#png').onclick = run(async () => { if (await perch.call('saveFile', fname('.png'), await png())) toast('PNG saved'); });
$('#svg').onclick = run(async () => { const elements = chosen(); if (!elements.length) throw new Error('The board is empty'); const s = await exportToSvg({ elements, files: api.getFiles(), appState: look2, exportPadding: 32 }); if (await perch.call('saveFile', fname('.svg'), new XMLSerializer().serializeToString(s))) toast('SVG saved'); });
const put = (elements, focus) => { api.updateScene({ elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY }); api.scrollToContent(focus || elements, { fitToViewport: true, viewportZoomFactor: .8, maxZoom: 1.2, animate: false }); };
$('#tidy').onclick = run(() => {
  let list = live().slice(); const s = api.getAppState().selectedElementIds, some = list.filter(e => s[e.id] && BOX.has(e.type) && !e.containerId).length > 1;
  const pick = list.filter(e => BOX.has(e.type) && !e.containerId && (!some || s[e.id])), ids = new Set(pick.map(e => e.id));
  const L = list.filter(e => e.type === 'arrow' && e.startBinding && e.endBinding && ids.has(e.startBinding.elementId) && ids.has(e.endBinding.elementId)), used = new Set(L.flatMap(l => [l.startBinding.elementId, l.endBinding.elementId])), N = pick.filter(e => used.has(e.id));
  if (!N.length) throw new Error('Connect some boxes with arrows first, then tidy up');
  const x = Math.min(...N.map(e => e.x)), y = Math.min(...N.map(e => e.y)), W = Math.max(...N.map(e => e.x + e.width)) - x, H = Math.max(...N.map(e => e.y + e.height)) - y;
  const pos = tidyLayout(N.map(e => ({ id: e.id, w: e.width, h: e.height })), L.map(l => [l.startBinding.elementId, l.endBinding.elementId]), { across: W > H * 1.6 }), by = new Map(N.map(e => [e.id, e]));
  list = list.map(e => { const b = by.get(e.id) || by.get(e.containerId); return b ? newElementWith(e, { x: e.x + x + pos[b.id].x - b.x, y: e.y + y + pos[b.id].y - b.y }) : e; });
  put(rewire(list, new Set(L.map(l => l.id))));
});
async function add(d) {
  await fontReady();
  const old = live().slice(), SIZE = { pill: [190, 64], diamond: [210, 130], ellipse: [180, 100], sticky: [180, 110], rect: [190, 80] }, C = { diamond: ['#9b2c2c', '#fbeaea'], pill: ['#2f6b4f', '#e6f3ec'], ellipse: ['#562367', '#f1e9f4'], sticky: ['#b99bc4', '#f1e9f4'] }, m = {};
  const top = old.length ? { x: Math.min(...old.map(e => e.x)), y: Math.max(...old.map(e => e.y + e.height)) + 100 } : { x: 0, y: 0 };
  const N = d.nodes.map(n => { const k = SIZE[n.shape] ? n.shape : 'rect'; return m[n.id] = { id: uid(), k, w: SIZE[k][0], h: SIZE[k][1], text: n.label }; }), L = d.links.filter(l => m[l.from] && m[l.to] && l.from !== l.to), pos = tidyLayout(N, L.map(l => [m[l.from].id, m[l.to].id]));
  const sk = N.map(n => ({ id: n.id, type: { diamond: 'diamond', ellipse: 'ellipse' }[n.k] || 'rectangle', x: top.x + pos[n.id].x, y: top.y + pos[n.id].y, width: n.w, height: n.h, strokeColor: (C[n.k] || [INK])[0], backgroundColor: (C[n.k] || [0, 'transparent'])[1], fillStyle: 'solid', roughness: 0, strokeWidth: 2, roundness: n.k === 'ellipse' ? null : n.k === 'diamond' ? { type: 2 } : ROUND, label: { text: n.text, fontSize: 16, fontFamily: FONT, strokeColor: INK } }));
  for (const l of L) sk.push({ id: uid(), type: 'arrow', x: 0, y: 0, strokeColor: INK, roughness: 0, strokeWidth: 2, start: { id: m[l.from].id }, end: { id: m[l.to].id }, ...(l.label ? { label: { text: l.label, fontSize: 14, fontFamily: FONT } } : {}) });
  const made = rewire(restoreElements(convertToExcalidrawElements(sk, { regenerateIds: false }), null)); put([...old, ...made], made);
}
window.addDiagram = add; window.loadBoard = load; window.saveNow = save;
$('#name').onchange = save;
$('#boards').onclick = run(async () => {
  const L = $('#list'); if (!L.hidden) { L.hidden = true; return; } await save();
  const mk = (t, f, c) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; if (c) b.className = c; return b; };
  const rows = (await perch.call('boards')).map(b => { const r = document.createElement('div'); r.append(mk(b.name, () => { L.hidden = true; load(b.id); })); if (b.id !== id) r.append(mk('Delete', async () => { await perch.call('deleteBoard', b.id); r.remove(); toast('Moved to the Recycle Bin'); }, 'quiet')); else r.firstChild.style.fontWeight = 600; return r; });
  L.replaceChildren(mk('New board', () => { L.hidden = true; load(null); }, 'main'), ...rows); L.hidden = false;
});
addEventListener('pointerdown', e => { if (!$('#list').contains(e.target) && e.target !== $('#boards')) $('#list').hidden = true; }, true);
$('#ai').onclick = () => { $('#aie').textContent = ''; $('#aid').showModal(); }; $('#aic').onclick = () => $('#aid').close();
$('#aig').onclick = async () => {
  const b = $('#aig'), t = $('#aip').value.trim(); if (!t) return $('#aie').textContent = 'Describe what to draw first.'; b.disabled = true; b.textContent = 'Drawing\u2026'; $('#aie').textContent = '';
  try { await add(await perch.call('drawDiagram', t)); $('#aid').close(); } catch (e) { $('#aie').textContent = e.message; } b.disabled = false; b.textContent = 'Draw it';
};
$('#aid').addEventListener('keydown', e => e.stopPropagation()); $('#name').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); });
addEventListener('beforeunload', () => { if (saveT) save(); });
root = createRoot($('#app'));
perch.call('boards').then(b => load(b[0] && b[0].id)).catch(e => toast(e.message));
