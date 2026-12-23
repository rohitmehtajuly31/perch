// Draws mark.svg to the PNG files used for the tray, windows and installer.
const { app, BrowserWindow } = require('electron'), fs = require('fs'), path = require('path');
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false }); await w.loadURL('data:text/html,<p>'); const svg = fs.readFileSync(path.join(__dirname, '../src/ui/mark.svg')).toString('base64');
  for (const [s, f] of [[512, '../build/icon.png'], [256, '../src/ui/icon.png']]) {
    const u = await w.webContents.executeJavaScript(`(async()=>{const i=new Image();i.src='data:image/svg+xml;base64,${svg}';await i.decode();const c=document.createElement('canvas');c.width=c.height=${s};c.getContext('2d').drawImage(i,0,0,${s},${s});return c.toDataURL()})()`);
    fs.writeFileSync(path.join(__dirname, f), Buffer.from(u.split(',')[1], 'base64'));
  } app.quit();
});
