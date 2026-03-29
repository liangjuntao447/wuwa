const { contextBridge, ipcRenderer } = require('electron');

console.log('[preload] preload initialized');

contextBridge.exposeInMainWorld('electronAPI', {
  getAccounts: () => ipcRenderer.invoke('get-accounts'),
  addAccount: (name) => ipcRenderer.invoke('add-account', name),
  deleteAccount: (id) => ipcRenderer.invoke('delete-account', id),
  openAccount: (id, width, height) => ipcRenderer.send('open-account', id, width, height),
  importCookieFile: (id) => ipcRenderer.invoke('import-cookie-file', id),
  renameAccount: (id, name) => ipcRenderer.invoke('rename-account', id, name),
  closeAllWindows: () => ipcRenderer.invoke('close-all-windows'),
  checkChromePath: () => ipcRenderer.invoke('check-chrome-path'),
  openExternalPath: () => ipcRenderer.invoke('open-external-path'),
});