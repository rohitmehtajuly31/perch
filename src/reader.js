'use strict';
// Opens a copied link out of sight and takes out its main text. No sign-ins, nothing is stored, nothing is downloaded.
const { BrowserWindow, session } = require('electron'), fs = require('fs'), path = require('path');
async function read(link) {
  const u = new URL(link); if (!/^https?:$/.test(u.protocol)) throw new Error('That is not a web link.');
  const s = session.fromPartition('reader'); s.setPermissionRequestHandler((_w, _p, ok) => ok(false)); s.removeAllListeners('will-download'); s.on('will-download', e => e.preventDefault());
  const w = new BrowserWindow({ show: false, width: 1200, height: 2400, webPreferences: { session: s, sandbox: true, contextIsolation: true, nodeIntegration: false, images: false } });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); w.webContents.setAudioMuted(true);
  try {
    let status = 0; w.webContents.on('did-navigate', (_e, _u, code) => { status = code; });
    await Promise.race([w.loadURL(u.href).catch(e => { if (e.code !== 'ERR_ABORTED') throw new Error('That page could not be opened. Check the link and your internet.'); }), new Promise(ok => setTimeout(ok, 20000))]);
    if (status >= 400) throw new Error('blocked');
    await new Promise(ok => setTimeout(ok, 1500));
    const r = await w.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: fs.readFileSync(path.join(__dirname, 'readpage.js'), 'utf8') }]);
    if (!r || (r.text || '').length < 200 || (r.text.length < 1500 && /\b(log ?in|sign ?in|verify you are (a )?human|captcha|enable javascript|accounts? (is|are) required)\b/i.test(r.text))) throw new Error('blocked');
    return { ...r, url: u.href };
  } catch (e) { throw e.message === 'blocked' ? new Error('That site does not let Perch open the link. Open it in your browser, then press Key points.') : e; }
  finally { if (!w.isDestroyed()) w.destroy(); await s.clearStorageData().catch(() => { }); }
}
module.exports = { read };
