const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('perch', {
  call: async (name, ...args) => { const r = await ipcRenderer.invoke('perch', name, ...args); if (r.error) throw new Error(r.error); return r.value; },
  drag: ids => ipcRenderer.send('perch-drag', ids),
  on: (name, fn) => ipcRenderer.on(name, (_e, v) => fn(v))
});
