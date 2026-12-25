'use strict';
const { app, BrowserWindow, ipcMain, screen, globalShortcut, clipboard, ClipboardItem, nativeImage, dialog, shell, safeStorage, Notification, Tray, Menu, powerMonitor, session: electronSession } = require('electron');
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const voice = require('./voice'), Helper = require('./helper'), report = require('./report'), ai = require('./ai'), local = require('./local');
const brain = require('./brain'), { shape } = require('./textshape'), files = require('./files');
if (require('electron').app.isPackaged) { local.setDir(path.join(process.resourcesPath, 'engine')); brain.setDir(path.join(process.resourcesPath, 'engine', 'brain')); }
files.setDirs(path.join(require('electron').app.getPath('userData'), 'engine'), require('electron').app.isPackaged ? path.join(process.resourcesPath, 'engine') : path.join(__dirname, '..', 'engine'));
const { readJson, writeJson, day } = report;

const TEST = !app.isPackaged && process.env.PERCH_TEST; // development only: runs a test script inside the app
if (!app.requestSingleInstanceLock()) app.exit(0);
app.setAppUserModelId('local.perch.app');

if (TEST) app.setPath('userData', path.resolve('.testdata/user'));
const DATA = app.getPath('userData'), F = n => path.join(DATA, n);
const helper = new Helper(app.isPackaged ? path.join(process.resourcesPath, 'perch-helper.exe') : path.join(__dirname, '..', 'helper', 'perch-helper.exe'));
let settings, bubble, menu, board, desk, tray, mic, overlays = [], quitting = false, busyReport = null;

const DEFAULTS = { projects: [], brain: 'free', reportTime: '21:00', provider: 'claude', models: {}, track: true, voice: true, voiceProvider: 'gemini', voiceEngine: 'parakeet', voiceLang: 'en', voiceWords: '', folder: '', bubble: null, lastReportDay: null };
const saveSettings = () => writeJson(F('settings.json'), settings);
const outFolder = sub => { const d = path.join(settings.folder || path.join(app.getPath('documents'), 'Perch'), sub); fs.mkdirSync(d, { recursive: true }); return d; };
const getKey = (f = 'key.bin') => { try { return safeStorage.decryptString(fs.readFileSync(F(f))); } catch { return null; } };
function putKey(f, k) {
  k = String(k || '').trim();
  if (!k) { try { fs.unlinkSync(F(f)); } catch { } return; }
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows could not encrypt the key, so it was not saved.');
  fs.writeFileSync(F(f), safeStorage.encryptString(k));
}

function page(file, opts, hash) {
  const w = new BrowserWindow({ show: false, backgroundColor: '#ffffff', icon: path.join(__dirname, 'ui', 'icon.png'), ...opts,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  w.setMenu(null);
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', e => e.preventDefault());
  // If Windows ends a page (little memory, a graphics fault), open it again instead of leaving a dead window
  let died = 0; w.webContents.on('render-process-gone', (_e, d) => { if (d.reason === 'clean-exit' || quitting || Date.now() - died < 10e3) return; died = Date.now(); setTimeout(() => { if (!w.isDestroyed()) w.webContents.reload(); }, 300); });
  w.loadFile(path.join(__dirname, 'ui', file), hash ? { hash } : undefined);
  return w;
}
const FLOAT = { frame: false, transparent: true, backgroundColor: '#00000000', resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false };
// Content protection keeps Perch itself out of the copied pictures
const onTop = w => { w.setAlwaysOnTop(true, 'screen-saver'); w.setContentProtection(true); };

/* ---------- the small pill on the screen edge, its buttons and the More menu ---------- */
const PW = 32, SEEN = 32, PH = 40, // the white pi at the edge of the screen; Windows makes no window narrower than 32
   BW = 170, BH = 204, MW = 206, MH = 221;
// The pill always sits against the left or right edge of a screen
function dock(p) {
  const a = screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) }).workArea, right = p.x + PW / 2 >= a.x + a.width / 2;
  return { x: right ? a.x + a.width - PW : a.x, y: Math.round(Math.min(Math.max(p.y, a.y), a.y + a.height - PH)), width: PW, height: PH };
}
const homeSpot = () => { const a = screen.getPrimaryDisplay().workArea; return { x: a.x + a.width - PW, y: a.y + a.height * .45 }; };
const onRight = b => { const a = screen.getDisplayMatching(b).workArea; return b.x + b.width / 2 > a.x + a.width / 2; };
function place(p) {
  const b = dock(p); bubble.setBounds(b); const right = onRight(b);
  bubble.setShape([{ x: right ? PW - SEEN : 0, y: 0, width: SEEN, height: PH }]); bubble.webContents.send('side', right);
}
// Where a window of this size goes, next to the pill
function beside(w, h, gap = 2) {
  const b = bubble.getBounds(), a = screen.getDisplayMatching(b).workArea, right = onRight(b);
  return { right, x: Math.round(right ? a.x + a.width - SEEN - w - gap : a.x + SEEN + gap), y: Math.round(Math.min(Math.max(b.y + PH / 2 - h / 2, a.y + 4), a.y + a.height - h - 4)), width: w, height: h };
}
function makeBubble() {
  bubble = page('bubble.html', { ...FLOAT, ...dock(settings.bubble || homeSpot()), focusable: false });
  onTop(bubble); bubble.once('ready-to-show', () => { place(settings.bubble || homeSpot()); bubble.showInactive(); });
  bubble.on('close', e => { if (!quitting) e.preventDefault(); });
  // The buttons never take the focus, so the text box you are typing in keeps its cursor
  bar = page('bar.html', { ...FLOAT, width: BW, height: BH, focusable: false }); onTop(bar);
  bar.on('close', e => { if (!quitting) { e.preventDefault(); bar.hide(); } });
  menu = page('menu.html', { ...FLOAT, width: MW, height: MH });
  onTop(menu); menu.on('blur', () => { hiddenAt = Date.now(); menu.hide(); });
  menu.on('close', e => { if (!quitting) { e.preventDefault(); menu.hide(); } });
}
let bar, hiddenAt = 0, drag = null;
const mode = () => ({ copy: !!overlays.length, talk });
const sendMode = () => { for (const w of [bubble, bar]) if (w && !w.isDestroyed()) w.webContents.send('mode', mode()); };
function hideAll() { bar.hide(); menu.hide(); }
// The buttons open by themselves when the mouse arrives. The first click after that means "open", however late it comes, so it never closes them.
let byHover = false;
function toggleBar() {
  if (bar.isVisible() && byHover) { byHover = false; return; }
  if (bar.isVisible() || menu.isVisible()) return hideAll();
  if (Date.now() - hiddenAt < 250) return; // this click is what just closed the menu
  const { right, ...r } = beside(BW, BH); bar.setBounds(r); byHover = false; bar.webContents.send('open', { right, ...mode() }); bar.showInactive();
}
// They stay open while the mouse is on them or on the pi
const near = w => { const c = screen.getCursorScreenPoint(), b = w.getBounds(); return w.isVisible() && c.x >= b.x - 2 && c.x <= b.x + b.width + 2 && c.y >= b.y && c.y <= b.y + b.height; };
let barT = null;
function hideBar() { clearTimeout(barT); if (!bar.isVisible()) return; if (near(bubble) || near(bar)) { barT = setTimeout(hideBar, 500); return; } bar.hide(); }
function openMenu() {
  bar.hide(); if (menu.isVisible()) return menu.hide();
  const { right, ...r } = beside(MW, MH); menu.setBounds(r); menu.webContents.send('open'); menu.show(); menu.focus();
}

/* ---------- screenshots ---------- */
// Every screen is frozen as a picture first. You then choose an area on that picture, so menus and videos stay as they were.
let snips = [];
async function startSnip() {
  hideAll(); if (snips.length || snipping) return; reopen = clip.isVisible(); clip.hide();
  snipping = true;
  try {
    const made = screen.getAllDisplays().map(d => { // the windows load, still hidden, while the screens are read
      const w = page('snip.html', { ...FLOAT, transparent: false, backgroundColor: '#000000', ...d.bounds, enableLargerThanScreen: true });
      w.setAlwaysOnTop(true, 'screen-saver'); w.setBounds(d.bounds);
      w.on('closed', () => { if (snips.some(s => s.w === w)) endSnip(); });
      return { w, d, ready: new Promise(ok => w.webContents.once('did-finish-load', ok)) };
    });
    try {
      await new Promise(r => setTimeout(r, 60)); // let the button that was clicked go back to normal
      for (const s of made) {
        const a = px(s.d), f = F(`snip-${s.d.id}.bmp`);
        try { await helper.call('shot', a.x, a.y, a.w, a.h, f); s.shot = fs.readFileSync(f); } finally { try { fs.unlinkSync(f); } catch { } }
      }
    } catch (e) { made.forEach(s => s.w.destroy()); throw e; }
    snips = made;
    for (const s of made) s.ready.then(() => { if (!s.w.isDestroyed()) s.w.webContents.send('shot', s.shot); s.shot = null; });
    globalShortcut.register('Escape', () => { const s = snips.find(s => !s.w.isDestroyed() && s.w.isFocused()); if (s) s.w.webContents.send('esc'); else endSnip(); });
  } finally { snipping = false; }
}
let snipping = false, reopen = false; // the Clipboard comes back after the screenshot if it was open
function endSnip() { const l = snips; snips = []; if (l.length && briefBack) { briefBack = false; openBrief(); } if (l.length) globalShortcut.unregister('Escape'); for (const s of l) if (!s.w.isDestroyed()) s.w.destroy(); if (l.length && reopen) { reopen = false; showClip(); } }
// Closes the screenshot a moment after it was kept. The timer is here because Windows may slow down timers inside a page.
const endSoon = ms => { const mine = snips; setTimeout(() => { if (snips === mine) endSnip(); }, ms); };
const snipOf = e => { const s = snips.find(s => !s.w.isDestroyed() && s.w.webContents === e.sender); if (!s) throw new Error('The screenshot was closed.'); return s; };
function keepSnip(e, png) {
  snipOf(e); const b = Buffer.from(png); if (b.length < 60 || b.readUInt32BE(0) !== 0x89504e47) throw new Error('The picture could not be made.');
  const f = newPicture('screenshot'); fs.writeFileSync(f, b); return f;
}

/* ---------- copying images ---------- */
// The Clipboard panel and copying belong together: panel open = Alt + click copies pictures, panel closed = Alt is free again.
let altDown = false, press = null, wheelT = null, freshT = null, pointT = null, clicks = Promise.resolve(), lookN = 0, scans = Promise.resolve();
const px = d => { const r = screen.dipToScreenRect(null, d.bounds); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; };
const box = o => [o.area.x, o.area.y, o.area.w, o.area.h];
const tell = (o, ...m) => { if (!o.w.isDestroyed()) o.w.webContents.send(...m); };
const grab = on => helper.call('grab', on ? 1 : 0, process.pid).catch(e => clipSay('Alt + click is not working: ' + e.message));
function startCopy() {
  if (overlays.length) return;
  overlays = screen.getAllDisplays().map(d => {
    const w = page('overlay.html', { ...FLOAT, ...d.bounds, focusable: false, enableLargerThanScreen: true });
    onTop(w); w.setBounds(d.bounds); w.setIgnoreMouseEvents(true);
    const o = { w, d, area: px(d), rects: [], n: 0, look: 0 };
    o.ready = new Promise(ok => w.webContents.once('did-finish-load', ok)).then(() => { if (!w.isDestroyed()) { w.showInactive(); if (altDown) tell(o, 'alt', true); } });
    return o;
  });
  clip.moveTop(); bubble.moveTop(); sendMode(); sendClip();
  grab(true); lookAll(); // the first look wakes up the browser, so the first Alt is quick
}
// Pictures that were already clicked are still finished after this
function endCopy() {
  if (!overlays.length) return;
  grab(false); clearTimeout(wheelT); clearTimeout(freshT); clearInterval(pointT); altDown = false; press = null;
  for (const o of overlays) { o.n++; drop(o.look); if (!o.w.isDestroyed()) o.w.destroy(); }
  overlays = []; sendMode(); sendClip();
}
// A frozen copy of the screen. Perch's own windows are never in it.
const freeze = async o => { const id = ++lookN; await helper.call('freeze', id, ...box(o)); return id; };
const dropNow = id => helper.call('drop', id).catch(() => { });
const drop = id => { if (id) setTimeout(dropNow, 10e3, id); }; // a click may still need it for a moment
const same = async (a, b, r) => { try { return a && b ? (await helper.call('same', a, b, ...r)).same : 0; } catch { return 0; } };
const detect = (o, id) => { const go = scans.then(() => helper.call('scan', ...box(o), process.pid, id)).then(r => r.rects); scans = go.catch(() => { }); return go; };
function show(o, rects) {
  const sx = o.area.w / o.d.bounds.width, sy = o.area.h / o.d.bounds.height; o.rects = rects;
  tell(o, 'rects', rects.map(q => [(q[0] - o.area.x) / sx, (q[1] - o.area.y) / sy, q[2] / sx, q[3] / sy]));
}
async function look(o, id) {
  const n = ++o.n;
  try {
    id = id || await freeze(o); const rects = await detect(o, id);
    if (n !== o.n) return drop(id);
    drop(o.look); o.look = id; show(o, rects);
  } catch (e) { drop(id); console.error('look', e.message); }
}
const inside = (r, x, y) => x >= r[0] && y >= r[1] && x < r[0] + r[2] && y < r[1] + r[3];
const under = () => { const id = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id; return overlays.find(o => o.d.id === id) || overlays[0]; };
const lookAll = () => { const u = under(); return Promise.all([u, ...overlays.filter(o => o !== u)].map(o => look(o))); };
// While Alt is held: follow the pointer, and look again when the page has changed, so a frame never sits in an old place
function follow() { const c = screen.getCursorScreenPoint(); for (const o of overlays) tell(o, 'at', [c.x - o.d.bounds.x, c.y - o.d.bounds.y]); }
function keepFresh() {
  clearTimeout(freshT); if (!altDown) return;
  freshT = setTimeout(async () => {
    const o = under(); try { if (o && o.look) { const id = await freeze(o); if (await same(o.look, id, box(o)) < 100) await look(o, id); else dropNow(id); } } catch { }
    keepFresh();
  }, 500);
}
async function altPressed() {
  // Frames from last time are shown at once only if the screen still looks the same
  for (const o of overlays) if (o.look) freeze(o).then(async id => { if (await same(o.look, id, box(o)) < 99 && altDown && o.look < id) show(o, []); dropNow(id); }).catch(() => { });
  await lookAll(); keepFresh();
}
// The smallest picture under the pointer, so a photo inside a banner can still be picked
const pick = (rects, x, y) => rects.filter(r => inside(r, x, y)).sort((a, b) => a[2] * a[3] - b[2] * b[3])[0];
async function onMouse(what, x, y) {
  if (!overlays.length) return;
  const o = overlays.find(o => inside(box(o), x, y));
  if (what === 'alt') {
    altDown = !!x; clearInterval(pointT); clearTimeout(freshT);
    if (altDown) { follow(); pointT = setInterval(follow, 25); }
    overlays.forEach(o => tell(o, 'alt', altDown)); if (altDown) return altPressed();
  }
  else if (what === 'nohook') clipSay('Windows did not allow Alt + click. Quit Perch and open it again.');
  else if (what === 'wheel') {
    if (!altDown || !o) return;
    o.n++; show(o, []); clearTimeout(wheelT); wheelT = setTimeout(() => look(o), 220);
  }
  else if (what === 'down') {
    // The screen is frozen at the press, together with the frame that was showing. That is what will be copied.
    press = o ? { x, y, o, at: Date.now(), seen: pick(o.rects, x, y), look: o.look, frozen: freeze(o) } : null;
    if (o) { press.frozen.catch(() => { }); const s = o.area.w / o.d.bounds.width; tell(o, 'down', [(x - o.area.x) / s, (y - o.area.y) / s]); }
  }
  else if (what === 'up' && press) {
    const p = press; press = null; tell(p.o, 'down', null);
    const w = Math.abs(x - p.x), h = Math.abs(y - p.y); let r;
    // A quick click that slides a little is still a click, not a box
    if (w > 12 && h > 12 && (Date.now() - p.at > 220 || w > 90 && h > 90)) { const a = p.o.area, l = Math.max(a.x, Math.min(x, p.x)), t = Math.max(a.y, Math.min(y, p.y)); r = [l, t, Math.min(a.x + a.w, Math.max(x, p.x)) - l, Math.min(a.y + a.h, Math.max(y, p.y)) - t]; }
    const turn = clicks.then(async () => { // one at a time, in the order of the clicks
      const id = await p.frozen;
      try {
        if (!r) {
          const still = p.seen ? await same(p.look, id, p.seen) : 0;
          if (still >= 97) r = p.seen; // nothing moved: copy exactly what was framed
          // Otherwise a newer look may already know this view, so a row of quick clicks shares one scan
          for (const k of [{ id: p.o.look, rects: p.o.rects }, p.o.click]) { if (r || !k) continue; const q = pick(k.rects, p.x, p.y); if (q && await same(k.id, id, q) >= 97) r = q; }
          if (!r) {
            const rects = await detect(p.o, id).catch(() => []); p.o.click = { id, rects };
            r = pick(rects, p.x, p.y) || (still >= 30 ? p.seen : null);
          }
        }
        if (!r) return null;
        const f = newPicture(); await helper.call('cut', id, ...r.map(Math.round), f); await addItem(f); return f;
      } finally { drop(id); }
    });
    clicks = turn.catch(() => { });
    try { const f = await turn; tell(p.o, 'got', [p.x, p.y, !!f]); if (!f) return clipSay('No picture found there. Hold Alt and drag a box around it.'); await toClipboard(f); }
    catch (e) { clipSay('Could not copy: ' + e.message); }
  }
}
let shotN = 0;
function newPicture(name) {
  const d = new Date(), two = v => String(v).padStart(2, '0');
  return path.join(clipFolder(), `perch_${day()}_${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}_${String(++shotN).padStart(3, '0')}${name ? '_' + name : ''}.png`);
}
const pngToClipboard = buf => clipboard.write([new ClipboardItem({ 'image/png': new Blob([buf], { type: 'image/png' }) })]);
const toClipboard = f => pngToClipboard(fs.readFileSync(f));

/* ---------- the clipboard panel ---------- */
let clip, items = [], cleared = [], clearT = null;
const CW = 336, CH = 460;
const clipFolder = () => { const d = F('clip'); fs.mkdirSync(d, { recursive: true }); return d; };
const makeItem = f => ({ id: path.basename(f), f, ...(f.endsWith('.json') ? readJson(f, { text: '' }) : { src: '' }) });
// The panel shows small versions, made once by the helper and kept, so many or large pictures never hold Perch up
const thumbFile = f => { const d = F('thumbs'); fs.mkdirSync(d, { recursive: true }); return path.join(d, path.basename(f)); };
async function thumb(i) {
  const t = thumbFile(i.f), read = async () => 'data:image/png;base64,' + (await fs.promises.readFile(t)).toString('base64');
  try { i.src = await read(); } catch { try { await helper.call('thumb', i.f, t, 180); i.src = await read(); } catch (e) { console.error('small picture', e.message); } }
  return i;
}
async function loadThumbs() {
  let n = 0; for (const i of items.filter(i => !i.kind).reverse()) { if (!i.src) await thumb(i); if (++n % 30 === 0) sendClip(); }
  sendClip();
}
const clipState = () => ({ on: !!overlays.length, canUndo: cleared.length, items: items.map(({ id, src, kind, title, text, note }) => ({ id, src, kind, title, text, note })) });
const sendClip = () => { if (clip && !clip.isDestroyed()) clip.webContents.send('clip', clipState()); };
const clipSay = t => { if (clip && !clip.isDestroyed()) clip.webContents.send('say', t); };
// A text card becomes a .txt file when it is saved or copied together with pictures
const asFile = i => { if (!i.kind) return i.f; const t = i.f.replace(/json$/, 'txt'); fs.writeFileSync(t, i.text); return t; };
const chosen = ids => ids && ids.length ? items.filter(i => ids.includes(i.id)) : items;
function makeClip() {
  // Not focusable, so the text box you are about to drop into keeps its cursor
  clip = page('clip.html', { ...FLOAT, width: CW, height: CH, focusable: false }); onTop(clip);
  for (const w of [clip, bar]) { w.on('show', () => watch(true)); w.on('hide', () => { if (!clip.isVisible() && !bar.isVisible()) watch(false); }); }
  clip.on('hide', endCopy);
  clip.on('close', e => { if (!quitting) { e.preventDefault(); clip.hide(); } });
  try { const have = new Set(fs.readdirSync(clipFolder())); for (const t of fs.readdirSync(F('thumbs'))) if (!have.has(t)) fs.unlinkSync(F(path.join('thumbs', t))); } catch { } // left over from cleared pictures
  items = fs.readdirSync(clipFolder()).filter(f => /\.(png|json)$/.test(f)).sort().map(f => makeItem(path.join(clipFolder(), f))); loadThumbs();
}
// Click anywhere else and the panel goes away, back to the small button
const watch = on => helper.call('watch', on ? 1 : 0).catch(e => console.error('watch', e.message));
function clickedAt(x, y) {
  const p = screen.screenToDipPoint({ x, y }), on = w => { if (!w || w.isDestroyed() || !w.isVisible()) return false; const b = w.getBounds(); return p.x >= b.x && p.y >= b.y && p.x < b.x + b.width && p.y < b.y + b.height; };
  if ([clip, bar, menu, bubble, mic].some(on)) return;
  clip.hide(); bar.hide();
}
function showClip() {
  hideAll(); if (clip.isVisible()) return startCopy();
  const { right, ...r } = beside(CW, CH); clip.setBounds(r);
  clip.showInactive(); startCopy();
}
async function addItem(f) { items.push(await thumb(makeItem(f))); sendClip(); }
// Text lives in the same panel as a small card: from a screenshot, a web page or a tidied talk
function addText(title, text, note = '') {
  const f = newPicture('text').replace(/\.png$/, '.json'); writeJson(f, { kind: 'text', title: String(title).slice(0, 140), text, note });
  items.push(makeItem(f)); sendClip(); return items[items.length - 1];
}
function dropCleared() { clearTimeout(clearT); for (const i of cleared) { for (const f of i.kind ? [i.f, i.f.replace(/json$/, 'txt')] : [i.f, thumbFile(i.f)]) try { fs.unlinkSync(f); } catch { } } cleared = []; }

/* ---------- voice typing ---------- */
let talk = 'idle', lastWords = '', lastAudio = null;
let liveNow = false, liveRun = 0, liveQ = Promise.resolve(), liveTyped = 0, liveText = '', liveParts = [], liveAt = null; // live typing: each sentence is written into the box as soon as the person pauses

// A key saved just for voice comes first; otherwise the Gemini or OpenAI key from the AI section is used
const voiceKeyNow = () => { const own = getKey('voice.bin'); if (own) return { provider: settings.voiceProvider, key: own }; for (const p of ['gemini', 'openai']) { const key = getKey(KEYS[p]); if (key) return { provider: p, key }; } return null; };
const isLocal = e => Object.hasOwn(local.MODELS, e);
const voiceReady = () => settings.voice && (isLocal(settings.voiceEngine) || !!voiceKeyNow());
let voiceNote = ''; // why the online service failed last time, shown in Settings
const armCaps = () => helper.call('caps', voiceReady() ? 1 : 0).catch(e => console.error('caps', e.message));
function makeMic() {
  mic = page('voice.html', { ...FLOAT, width: 126, height: 36, focusable: false }); onTop(mic);
  mic.webContents.on('render-process-gone', () => { talk = 'idle'; });
}
function micShow(state, text) {
  const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea, [VW, VH] = state === 'listening' || state === 'writing' ? [126, 36] : [292, 48];
  sendMode();
  mic.setBounds({ x: Math.round(a.x + (a.width - VW) / 2), y: a.y + a.height - VH - 12, width: VW, height: VH });
  mic.webContents.send('state', { state, text, live: liveNow }); mic.showInactive();
}
function voiceKey() {
  if (!isLocal(settings.voiceEngine) && !voiceKeyNow()) return openDesk('settings');
  if (talk === 'idle') { talk = 'listening'; tidyTalk = false; lastAudio = null; liveRun++; liveNow = isLocal(settings.voiceEngine); liveTyped = 0; liveText = ''; liveParts = []; liveQ = Promise.resolve(); if (liveNow) helper.call('fg').then(a => { liveAt = a; }).catch(() => { }); local.prepare(settings.voiceEngine); globalShortcut.register('Escape', cancelTalk); micShow('listening'); }
  else if (talk === 'listening') { talk = 'writing'; globalShortcut.unregister('Escape'); micShow('writing'); }
}
// Hold Caps Lock while speaking and let go to finish. A quick tap keeps listening until the next tap.
let heldAt = 0;
function capsKey(down) {
  if (down) { heldAt = talk === 'idle' ? Date.now() : 0; voiceKey(); }
  else if (heldAt) { const held = Date.now() - heldAt; heldAt = 0; if (held > 450 && talk === 'listening') voiceKey(); }
}
function cancelTalk() { liveRun++; local.drop(); globalShortcut.unregister('Escape'); talk = 'idle'; mic.webContents.send('state', { state: 'cancel' }); mic.hide(); sendMode(); }
function talkFailed(text) { liveRun++; local.drop(); talk = 'idle'; globalShortcut.unregister('Escape'); micShow(lastAudio ? 'retry' : 'error', text); }
// The online service is used only if chosen in Settings. If it fails, the free engine on this PC writes the words instead.
async function toText(words, { audio, mime, wav }) {
  const here = engine => local.transcribe({ engine, language: settings.voiceLang, words, wav });
  if (isLocal(settings.voiceEngine)) return here(settings.voiceEngine);
  try { const t = await voice.transcribe({ ...voiceKeyNow(), words, audio, mime }); if (!t) throw new Error('It answered without any words.'); voiceNote = ''; return t; }
  catch (e) { voiceNote = e.message; console.error('voice service:', e.message); return here('parakeet'); }
}
const b64 = t => Buffer.from(t, 'utf8').toString('base64');
// One sentence arrives. Sentences are read in order, and each is typed at once (or kept for tidying if that was chosen).
function livePart(wav, last) {
  const mine = liveRun, buf = wav && Buffer.from(wav);
  liveQ = liveQ.then(async () => {
    if (mine !== liveRun) return;
    if (buf) {
      try {
        const words = [...settings.voiceWords.split(','), ...settings.projects.map(p => p.name)];
        const t = await local.transcribe({ engine: settings.voiceEngine, language: settings.voiceLang, words, wav: buf, keep: !last });
        if (t && mine === liveRun) {
          if (tidyTalk) liveParts.push(t);
          else { const r = await helper.call('type', b64((liveTyped ? ' ' : '') + t)); if (!r.done) return talkFailed('You changed windows. The full text is in the Perch menu.'); liveTyped++; liveText += (liveText ? ' ' : '') + t; lastWords = liveText; mic.webContents.send('typed'); }
        }
      } catch (e) { console.error('live part', e.message); }
    }
    if (last && mine === liveRun) liveFinish().catch(e => talkFailed(e.message));
  });
}
async function liveFinish() {
  local.drop();
  if (tidyTalk && liveParts.length) {
    const raw = liveParts.join(' '); let t = lastWords = raw;
    try { t = lastWords = await tidyWords(raw); } catch (e) { console.error('tidy', e.message); }
    const here = await helper.call('fg');
    mic.hide(); talk = 'idle'; sendMode();
    if (liveAt && here.h !== liveAt.h) { addText('Tidied speech', t, t === raw ? 'As spoken' : ''); return showClip(); }
    const r = await helper.call('type', b64(t)); if (!r.done) talkFailed('You changed windows. The full text is in the Perch menu.');
    return;
  }
  if (!liveTyped) return talkFailed('No words were heard. Try again.');
  mic.hide(); talk = 'idle'; sendMode();
}
async function writeWords() {
  talk = 'writing'; micShow('writing');
  try {
    const words = [...settings.voiceWords.split(','), ...settings.projects.map(p => p.name)];
    const { tidy } = lastAudio, at = tidy && await helper.call('fg'); let t = await toText(words, lastAudio);
    const quiet = lastAudio.quiet; lastAudio = null; if (!t) return talkFailed(quiet ? 'Your microphone is very quiet. Move closer or raise its volume in Windows.' : 'No words were heard. Try again.');
    lastWords = t;
    if (tidy) {
      const raw = t; try { t = lastWords = await tidyWords(t); } catch (e) { console.error('tidy', e.message); }
      // Tidying takes a moment. If another window is in front by now, the text waits on a card instead of landing there.
      if ((await helper.call('fg')).h !== at.h) { addText('Tidied speech', t, t === raw ? 'As spoken' : ''); mic.hide(); talk = 'idle'; sendMode(); return showClip(); }
    }
    mic.hide(); talk = 'idle'; sendMode();
    const r = await helper.call('type', Buffer.from(t, 'utf8').toString('base64'));
    if (!r.done) talkFailed('You changed windows. The full text is in the Perch menu.');
  } catch (e) { talkFailed(e.message); }
}

/* ---------- tidy speech ---------- */
let tidyTalk = false;
// The free AI on this PC, or the person's own key if they chose that in Settings
async function think(job, content, signal, max, says) {
  if (settings.brain !== 'key') return (await brain.ask({ ...job, content, signal, max, says })).data;
  return (await ai.ask({ ...needKey(), ...job, content: ai.redact(content) })).data;
}
async function tidyWords(t) {
  const n = s => s.split(/\s+/).length, parts = (await think(ai.TIDY, t, null, Math.min(2500, Math.round(t.length / 2) + 200))).parts.map(s => s.trim().replace(/^[-•*]\s*/, '')).filter(Boolean), r = parts.length > 2 ? parts.map(s => '- ' + s).join('\n') : parts.join(' ');
  if (n(t) > 8 && (n(r) < n(t) * .3 || n(r) > n(t) * 1.15 + 1)) throw new Error('the answer did not match what was said'); // it answered or dropped things: keep the spoken words
  return r || t;
}
/* ---------- windows ---------- */
function openBoard() {
  hideAll();
  if (board && !board.isDestroyed()) { board.show(); return board.focus(); }
  board = page('board.html', { width: 1320, height: 840, minWidth: 900, minHeight: 600, title: 'Perch whiteboard' });
  board.once('ready-to-show', () => board.show());
}
/* ---------- the brief: pictures with numbered pins and notes ---------- */
// Closing it only hides it, so a half-written brief is still there when it is opened again
let briefWin, briefNew = [], briefLast = {}, briefBack = false;
function openBrief(ids) {
  hideAll(); briefNew.push(...items.filter(i => !i.kind && (ids || []).includes(i.id)).map(i => i.f));
  if (briefWin && !briefWin.isDestroyed()) { briefWin.webContents.send('add'); briefWin.show(); return briefWin.focus(); }
  briefWin = page('brief.html', { width: 1180, height: 780, minWidth: 820, minHeight: 520, title: 'Perch brief' });
  briefWin.on('close', e => { if (!quitting) { e.preventDefault(); briefWin.hide(); } });
  briefWin.once('ready-to-show', () => briefWin.show());
}
let briefQ = Promise.resolve();
async function copyBrief(pngs, text, which) {
  if (!Array.isArray(pngs) || !pngs.length) throw new Error('Add a picture first.');
  const out = pngs.map(p => { const f = newPicture('brief'); fs.writeFileSync(f, Buffer.from(p)); return f; });
  if (out.length === 1) await toClipboard(out[0]); else await helper.call('files', ...out);
  const before = which === 'all' ? Object.values(briefLast).flat() : briefLast[which] || [], old = items.filter(i => before.includes(i.id)); if (which === 'all') briefLast = {}; items = items.filter(i => !old.includes(i)); for (const i of old) for (const f of i.kind ? [i.f] : [i.f, thumbFile(i.f)]) try { fs.unlinkSync(f); } catch { }
  for (const f of out) await addItem(f); const mine = briefLast[which] = out.map(f => path.basename(f)); if (text) mine.push(addText('Brief', text, 'Text of your brief').id);
}
function openDesk(tab) {
  menu.hide();
  if (desk && !desk.isDestroyed()) { desk.webContents.send('tab', tab); desk.show(); return desk.focus(); }
  desk = page('desk.html', { width: 1080, height: 780, minWidth: 760, minHeight: 540, title: 'Perch' }, tab);
  desk.once('ready-to-show', () => desk.show());
}

/* ---------- time tracking and daily report ---------- */
let track = [], trackDay = null, dirty = 0;
const trackFile = d => F(path.join('tracking', d + '.json'));
function flushTrack() { if (dirty && trackDay) { try { writeJson(trackFile(trackDay), track); dirty = 0; } catch (e) { console.error(e.message); } } }
async function sample() {
  if (!settings.track || !settings.projects.length) return;
  let r; try { r = await helper.call('fg'); } catch { return; }
  if (r.idle > 120000 || !r.title || powerMonitor.getSystemIdleState(600) === 'locked') return;
  const d = new Date(), t = day(d.getTime());
  if (t !== trackDay) { flushTrack(); trackDay = t; track = readJson(trackFile(t), []); trimTracking(); }
  const m = d.getHours() * 60 + d.getMinutes(), l = track[track.length - 1];
  if (l && l.m === m && l.title === r.title) l.s += 10; else track.push({ m, app: r.app, title: r.title.slice(0, 200), s: 10 });
  if (++dirty >= 6) flushTrack();
}
function trimTracking() { try { const dir = F('tracking'), n = fs.readdirSync(dir).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).sort(); for (const f of n.slice(0, -60)) fs.unlinkSync(path.join(dir, f)); } catch { } }

let busyDate = '';
function makeReport(date) {
  if (busyReport) return busyDate === date ? busyReport : busyReport.catch(() => { }).then(() => makeReport(date));
  flushTrack(); const who = aiNow(); busyDate = date;
  busyReport = report.build({ dir: DATA, date, projects: settings.projects, outDir: outFolder('reports'), ai: who.key ? text => ai.writeReport(who, text) : null })
    .finally(() => { busyReport = null; });
  return busyReport;
}
const listReports = () => { try { return fs.readdirSync(F('reports')).filter(f => /^\d{4}-\d\d-\d\d\.json$/.test(f)).map(f => f.slice(0, 10)).sort().reverse(); } catch { return []; } };
let ticking = false, screensT = null;
async function tick() {
  if (ticking || !settings.projects.length) return; ticking = true;
  try {
    const now = new Date(), today = day(), last = settings.lastReportDay, yest = day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime());
    const [h, m] = settings.reportTime.split(':').map(Number);
    // PC was off at report time yesterday: write that one first, before today's starting snapshot
    if (last && last < yest && fs.existsSync(F(path.join('snapshots', yest + '.json')))) await finish(yest);
    report.ensureBaseline(DATA, settings.projects);
    if (settings.lastReportDay !== today && now.getHours() * 60 + now.getMinutes() >= h * 60 + m) await finish(today);
  } catch (e) { console.error('report', e); } finally { ticking = false; }
}
const failed = {};
async function finish(date) {
  const mark = () => { settings.lastReportDay = date; saveSettings(); }; let r;
  // A report that fails is tried again a minute later, three times at most
  try { r = await makeReport(date); } catch (e) { failed[date] = (failed[date] || 0) + 1; if (failed[date] > 2) mark(); throw e; }
  mark();
  const n = new Notification({ title: 'Your daily report is ready', body: r.ai ? r.ai.headline : `${report.hm(r.totals.minutes)} on your projects. Click to see what to improve.` });
  n.on('click', () => openDesk('report:' + date)); n.show();
  if (desk && !desk.isDestroyed()) desk.webContents.send('reports');
}

/* ---------- calls from the windows ---------- */
const boardId = id => { if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new Error('Unknown board'); return F(path.join('boards', id + '.json')); };
// Boards are written one after another, beside everything else, so saving large pictures never freezes Perch
let boardJob = Promise.resolve(), boardJobs = 0; const converted = new Set();
function writeBoard(f, text) {
  boardJobs++;
  const job = boardJob.then(async () => { await fs.promises.mkdir(path.dirname(f), { recursive: true }); await fs.promises.writeFile(f + '.tmp', text); await fs.promises.rename(f + '.tmp', f); });
  boardJob = job.catch(() => { }).then(() => { boardJobs--; }); return job;
}
const okDate = d => { if (!/^\d{4}-\d\d-\d\d$/.test(d)) throw new Error('Unknown date'); return d; };
const KEYS = { claude: 'key.bin', openai: 'key-openai.bin', gemini: 'key-gemini.bin' };
const aiNow = () => ({ provider: settings.provider, key: getKey(KEYS[settings.provider]), model: ai.modelFor(settings.provider, settings.models[settings.provider]) });
const providers = () => Object.entries(ai.PROVIDERS).map(([id, p]) => ({ id, name: p.name, hint: p.hint, models: p.models, model: ai.modelFor(id, settings.models[id]), hasKey: !!getKey(KEYS[id]) }));
const pub = () => ({ ...settings, voiceNote, voiceLocal: isLocal(settings.voiceEngine), hasKey: !!aiNow().key, hasOwnVoiceKey: !!getKey('voice.bin'), hasVoiceKey: !!voiceKeyNow(), voiceProvider: (voiceKeyNow() || settings.voiceProvider && { provider: settings.voiceProvider }).provider, providers: providers(), folder: settings.folder || path.join(app.getPath('documents'), 'Perch'), autostart: app.getLoginItemSettings().openAtLogin, version: app.getVersion() });
const needKey = () => { const who = aiNow(); if (!who.key) throw new Error('Add an AI key (Claude, GPT or Gemini) in Settings first.'); return who; };
const calls = {
  dragStart() { const c = screen.getCursorScreenPoint(), b = bubble.getBounds(); drag = { dy: c.y - b.y }; hideAll(); },
  dragMove() { if (!drag) return; const c = screen.getCursorScreenPoint(); place({ x: c.x, y: c.y - drag.dy }); },
  engineList() { return files.status(); },
  engineGet(id) { return files.get(id, f => { if (desk && !desk.isDestroyed()) desk.webContents.send('engine', { id, f }); }).then(() => files.status()); },
  engineCancel(id) { files.cancel(id); },
  dragEnd() { drag = null; const { x, y } = bubble.getBounds(); settings.bubble = { x, y }; saveSettings(); },
  hoverBar() { if (!drag && !bar.isVisible() && !menu.isVisible() && !snips.length && talk === 'idle') { toggleBar(); byHover = bar.isVisible(); } },
  pillClick() { if (talk === 'listening') return voiceKey(); toggleBar(); }, toggleBar, openMenu, hideBar, hideMenu() { menu.hide(); }, openBoard, openDesk,
  copyMode() { hideAll(); clip.isVisible() ? clip.hide() : showClip(); },
  talkMode() { hideAll(); if (talk === 'idle') setTimeout(() => { if (talk === 'idle') voiceKey(); }, 80); else if (talk === 'listening') voiceKey(); },
  startSnip, endSnip,
  snipReady(e) { const s = snipOf(e); s.w.show(); s.w.setBounds(s.d.bounds); if (s.d.id === screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).id) s.w.focus(); },
  snipBusy(e) { const me = snipOf(e); for (const s of snips) if (s !== me && !s.w.isDestroyed()) s.w.webContents.send('clear'); },
  async snipCopy(png, e) { const f = keepSnip(e, png); await toClipboard(f); await addItem(f); endSoon(450); },
  async snipSave(png, e) { const f = keepSnip(e, png), to = path.join(outFolder('images'), path.basename(f)); fs.copyFileSync(f, to); await addItem(f); endSoon(500); return to; },
  // The words in the chosen part: ready to paste at once, and kept as a card
  async snipText(png, e) {
    snipOf(e); const f = F(`read-${Date.now()}.png`); let t;
    try { fs.writeFileSync(f, Buffer.from(png)); t = shape((await helper.call('ocr', f)).lines); } finally { try { fs.unlinkSync(f); } catch { } }
    if (!t) throw new Error('No words found in this part.');
    await clipboard.writeText(t); addText(t.split('\n')[0].slice(0, 60), t); setTimeout(() => { endSnip(); showClip(); }, 350); return t.length;
  },
  openBrief() { openBrief(); }, clipBrief(ids) { openBrief(chosen(ids).map(i => i.id)); },
  briefTake() { const l = briefNew; briefNew = []; return l.filter(f => fs.existsSync(f)).map(f => ({ id: path.basename(f), data: fs.readFileSync(f) })); },
  async snipBrief(png, e) { const f = keepSnip(e, png); await addItem(f); reopen = false; endSnip(); openBrief([path.basename(f)]); },
  // The Brief window steps aside for the screenshot and comes back after it
  async briefSnip() { briefWin.hide(); await new Promise(r => setTimeout(r, 250)); briefBack = true; try { await startSnip(); } catch (e) { briefBack = false; openBrief(); throw e; } },
  briefForget() { briefLast = {}; },
  async briefPng(url) { const f = newPicture('sketch'); fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64')); await addItem(f); openBrief([path.basename(f)]); },
  // The finished pictures and the text also go to the Clipboard panel. Copying again replaces them, so versions do not pile up.
  briefCopy(pngs, text, which) { const p = briefQ.then(() => copyBrief(pngs, text, which)); briefQ = p.catch(() => { }); return p; }, // one after another, so quick clicks do not mix
  showClip, clip: clipState, hideClip() { clip.hide(); },
  async clipCopy(ids) {
    const l = chosen(ids); if (l.length && l.every(i => i.kind)) { await clipboard.writeText(l.map(i => i.text).join('\n\n')); return l.length; }
    if (l.length === 1) await toClipboard(l[0].f); else if (l.length) await helper.call('files', ...l.map(asFile)); return l.length; },
  clipSave(ids) { const l = chosen(ids), d = outFolder('images'); for (const i of l) fs.copyFileSync(asFile(i), path.join(d, i.id.replace(/json$/, 'txt'))); return l.length; },
  clipClear(ids) { dropCleared(); cleared = chosen(ids).slice(); items = items.filter(i => !cleared.includes(i)); clearT = setTimeout(() => { dropCleared(); sendClip(); }, 60e3); sendClip(); },
  clipUndo() { clearTimeout(clearT); items = [...cleared, ...items].sort((a, b) => a.id < b.id ? -1 : 1); cleared = []; sendClip(); },
  recent() { return items.filter(i => !i.kind).slice(-4).reverse().map(({ id, src }) => ({ id, src })); },
  openImages() { shell.openPath(outFolder('images')); }, openReports() { shell.openPath(outFolder('reports')); },

  async boards() { await boardJob; try { return fs.readdirSync(F('boards')).filter(f => f.endsWith('.json')).map(f => { const b = readJson(F(path.join('boards', f)), {}); return { id: f.slice(0, -5), name: b.name, at: b.at || 0 }; }).sort((a, b) => b.at - a.at); } catch { return []; } },
  async loadBoard(id) { await boardJob; return readJson(boardId(id), null); },
  saveBoard(id, b) {
    const f = boardId(id), old = converted.has(id) ? null : readJson(f, null);
    if (old && old.items && !old.scene) { fs.mkdirSync(F('boards-old'), { recursive: true }); fs.copyFileSync(f, F(path.join('boards-old', id + '.json'))); } // the board as it was before Excalidraw
    converted.add(id); return writeBoard(f, JSON.stringify({ name: String(b.name || 'Board'), at: Date.now(), scene: b.scene }));
  },
  async deleteBoard(id) { await boardJob; converted.delete(id); await shell.trashItem(boardId(id)); },
  async copyPng(url) { await pngToClipboard(Buffer.from(url.split(',')[1], 'base64')); },
  async saveFile(name, data) {
    const ext = name.split('.').pop(), r = await dialog.showSaveDialog(board, { defaultPath: path.join(outFolder('boards'), name.replace(/[<>:"/\\|?*]/g, '-')), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (r.canceled) return false;
    fs.writeFileSync(r.filePath, ext === 'png' ? Buffer.from(data.split(',')[1], 'base64') : data); return r.filePath;
  },
  async drawDiagram(prompt) { return (await ai.drawDiagram(needKey(), prompt)).data; },

  voiceTidy() { if (talk === 'listening') { tidyTalk = true; if (settings.brain !== 'key') brain.start().catch(() => { }); voiceKey(); } }, voiceStop() { if (talk === 'listening') voiceKey(); }, voiceCancel: cancelTalk, voiceHide() { if (talk === 'idle') { lastAudio = null; mic.hide(); } },
  voicePart(wav, last) { if (talk !== 'idle') livePart(wav, last); },
  async voiceAudio(buf, mime, wav, peak) { if (talk !== 'writing') return; lastAudio = { audio: Buffer.from(buf), mime, wav: Buffer.from(wav), quiet: peak < .05, tidy: tidyTalk }; await writeWords(); },
  voiceFailed(t) { lastAudio = null; talkFailed(String(t).slice(0, 140)); }, voiceRetry() { if (lastAudio) return writeWords(); },
  lastWords: () => lastWords, async copyWords() { if (lastWords) await clipboard.writeText(lastWords); },
  setVoiceKey(k) { k = String(k || '').trim(); if (!k) putKey('voice.bin', ''); if (k) { if (ai.guess(k) === 'claude') throw new Error('Claude cannot turn speech into text. Use a Gemini or OpenAI key.'); putKey('voice.bin', k); settings.voiceProvider = settings.voiceEngine = voice.guess(k); settings.voice = true; saveSettings(); }
    else if (!voiceKeyNow()) { settings.voiceEngine = 'parakeet'; saveSettings(); }
    voiceNote = ''; armCaps(); return pub(); },

  settings: pub,
  setSettings(p) {
    if ('reportTime' in p && /^\d\d:\d\d$/.test(p.reportTime)) settings.reportTime = p.reportTime;
    if (Object.hasOwn(ai.PROVIDERS, p.provider)) settings.provider = p.provider;
    if (typeof p.model === 'string' && ai.PROVIDERS[settings.provider].models[p.model]) settings.models = { ...settings.models, [settings.provider]: p.model };
    if (['free', 'key'].includes(p.brain)) { settings.brain = p.brain; if (p.brain === 'key') brain.stop(); }
    if (typeof p.track === 'boolean') settings.track = p.track;
    if (isLocal(p.voiceEngine) || (p.voiceEngine === 'online' && voiceKeyNow())) { settings.voiceEngine = p.voiceEngine === 'online' ? voiceKeyNow().provider : p.voiceEngine; armCaps(); }
    if (['en', 'auto'].includes(p.voiceLang)) settings.voiceLang = p.voiceLang;
    if (typeof p.voice === 'boolean') { settings.voice = p.voice; armCaps(); }
    if (typeof p.voiceWords === 'string') settings.voiceWords = p.voiceWords.slice(0, 4000);
    if (typeof p.autostart === 'boolean' && app.isPackaged) app.setLoginItemSettings({ openAtLogin: p.autostart });
    saveSettings(); return pub();
  },
  setKey(k) {
    k = String(k || '').trim(); if (k) settings.provider = ai.guess(k) || settings.provider; // a pasted key goes to the service it belongs to
    putKey(KEYS[settings.provider], k); saveSettings(); armCaps(); return pub();
  },
  async testKey() { await ai.testKey(needKey()); return true; },
  async pickFolder(which) {
    const r = await dialog.showOpenDialog(desk, { properties: ['openDirectory'] }); if (r.canceled) return null;
    if (which === 'save') { settings.folder = r.filePaths[0]; saveSettings(); } return r.filePaths[0];
  },
  async pickFiles() { const r = await dialog.showOpenDialog(desk, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }] }); return r.canceled ? [] : r.filePaths; },
  saveProject(p) {
    const c = { id: p.id && settings.projects.some(x => x.id === p.id) ? p.id : crypto.randomUUID(), name: String(p.name || '').trim(), kind: p.kind === 'now' ? 'now' : 'long',
      folders: (p.folders || []).map(String), files: (p.files || []).map(String), keywords: (p.keywords || []).map(s => String(s).trim()).filter(Boolean) };
    if (!c.name) throw new Error('Give the project a name.');
    if (!c.folders.length && !c.files.length) throw new Error('Choose the project folder or its MD files.');
    const i = settings.projects.findIndex(x => x.id === c.id); if (i < 0) settings.projects.push(c); else settings.projects[i] = c;
    if (!settings.lastReportDay) settings.lastReportDay = '2000-01-01';
    saveSettings(); report.ensureBaseline(DATA, settings.projects); return pub();
  },
  removeProject(id) { settings.projects = settings.projects.filter(p => p.id !== id); saveSettings(); return pub(); },
  async today() { flushTrack(); const { rows, totals } = await report.measure({ dir: DATA, date: day(), projects: settings.projects }); return { rows: rows.map(r => ({ name: r.name, minutes: r.minutes })), minutes: totals.minutes }; },
  reports: listReports, today_date: () => day(),
  loadReport(d) { return readJson(report.reportFile(DATA, okDate(d)), null); },
  makeReport(d) { if (!settings.projects.length) throw new Error('Add a project first.'); return makeReport(okDate(d || day())); },
  answer(d, a) { const f = report.reportFile(DATA, okDate(d)), r = readJson(f, null); if (r) { r.answer = a === 'yes' ? 'yes' : 'no'; writeJson(f, r); } },
  openPath(p) { if (/\.md$/i.test(p)) shell.showItemInFolder(p); },
  async copyText(t) { await clipboard.writeText(String(t)); },
  saveLesson(id, text) {
    const p = settings.projects.find(p => p.id === id); if (!p) throw new Error('That project no longer exists.');
    const f = path.join(p.folders[0] || path.dirname(p.files[0]), 'LESSONS.md');
    if (!fs.existsSync(f)) fs.writeFileSync(f, `# Lessons for ${p.name}\n\nRead this at the start of each session.\n`);
    fs.appendFileSync(f, `\n- ${day()}: ${String(text).replace(/\s*\n\s*/g, ' ')}\n`); return f;
  }
};
ipcMain.handle('perch', async (e, name, ...args) => {
  if (!Object.prototype.hasOwnProperty.call(calls, name)) return { error: 'Unknown action' };
  try { const v = await calls[name](...args, e); return { value: v }; } catch (err) { return { error: err.message }; }
});

// Hands real files to Windows, so they can be dropped in a folder, Google Drive, ChatGPT and so on
ipcMain.on('perch-drag', (e, ids) => {
  const l = (Array.isArray(ids) && ids.length ? chosen(ids) : []).filter(i => !i.kind); if (!l.length) return; // text cards drag as text
  e.sender.startDrag({ file: l[0].f, files: l.map(i => i.f), icon: (l[0].src ? nativeImage.createFromDataURL(l[0].src) : nativeImage.createFromPath(path.join(__dirname, 'ui', 'icon.png'))).resize({ height: 72 }) });
});

app.on('second-instance', () => { if (bubble) { bubble.showInactive(); toggleBar(); } });
app.on('window-all-closed', () => { });
app.on('before-quit', () => { quitting = true; dropCleared(); flushTrack(); });
app.on('will-quit', e => { if (boardJobs) { e.preventDefault(); return void boardJob.then(() => app.quit()); } local.drop(); brain.stop(); globalShortcut.unregisterAll(); helper.stop(); });
app.whenReady().then(() => {
  settings = { ...DEFAULTS, ...readJson(F('settings.json'), {}) };
  if (!settings.parakeet) { settings.parakeet = true; settings.voiceEngine = 'parakeet'; saveSettings(); } // once: move to the better engine
  // Only the voice window may use the microphone
  electronSession.defaultSession.setPermissionRequestHandler((wc, what, ok) => ok(what === 'media' && !!mic && wc === mic.webContents));
  makeBubble(); makeMic(); makeClip();
  helper.onEvent = (e, r) => { if (e === 'caps') capsKey(!!r.x); else if (e === 'click') clickedAt(r.x, r.y); else onMouse(e, r.x, r.y); };
  helper.onStart = () => setImmediate(() => { armCaps(); if (overlays.length) grab(true); if (clip.isVisible() || bar.isVisible()) watch(true); }); // also after a helper restart
  helper.call('fg').catch(() => { });
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'ui', 'icon.png')).resize({ width: 16, height: 16 }));
  tray.setToolTip('Perch');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Screenshot', click: () => startSnip().catch(e => console.error('screenshot', e.message)) }, { label: 'Clipboard (copy images)', click: showClip }, { label: 'Whiteboard', click: openBoard }, { label: 'Brief', click: () => openBrief() }, { label: 'Daily report', click: () => openDesk('report') }, { label: 'Settings', click: () => openDesk('settings') },
    { type: 'separator' }, { label: 'Bring the button back', click: () => { settings.bubble = null; saveSettings(); place(homeSpot()); bubble.showInactive(); } },
    { label: 'Quit Perch', click: () => app.quit() }]));
  tray.on('click', toggleBar);
  globalShortcut.register('Control+Alt+C', () => calls.copyMode());
  globalShortcut.register('Control+Alt+W', openBoard);
  globalShortcut.register('Control+Alt+S', () => startSnip().catch(e => console.error('screenshot', e.message)));
  for (const e of ['display-removed', 'display-added', 'display-metrics-changed']) screen.on(e, () => {
    endSnip(); drag = null; bar.hide(); place(settings.bubble || homeSpot()); // Windows can push the pi onto another screen when screens change, so go back to the saved spot
    clearTimeout(screensT); screensT = setTimeout(() => { place(settings.bubble || homeSpot()); if (overlays.length) { endCopy(); startCopy(); } }, 600); // copying follows the new screens
  });
  setInterval(sample, 10e3); setInterval(tick, 60e3); setTimeout(tick, 4000);
  if (TEST) require(path.resolve(TEST))({ calls, settings, showClip, clickedAt, helper, onMouse, startSnip, wins: () => ({ bar, snips, clip, mic, bubble, menu, board, desk, overlays, brief: briefWin }) });
});
