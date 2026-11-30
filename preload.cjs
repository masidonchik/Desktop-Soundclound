const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cloudDeck', {
  soundcloudPage: (kind, path) => ipcRenderer.invoke('soundcloud-page', kind, path),
});
