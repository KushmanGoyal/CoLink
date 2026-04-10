const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('colinks', {
  // Data
  getUser: () => ipcRenderer.invoke('get-user'),
  getCofounder: () => ipcRenderer.invoke('get-cofounder'),

  // Messages
  onMessagesUpdated: (callback) => {
    ipcRenderer.on('messages-updated', (_, messages) => callback(messages));
  },

  // Window lifecycle
  onWindowShown: (callback) => {
    ipcRenderer.on('window-shown', () => callback());
  },
  dismiss: () => ipcRenderer.send('dismiss-window'),

  // Actions
  sendMessage: (data) => ipcRenderer.invoke('send-message', data),
  selectFile: () => ipcRenderer.invoke('select-file'),
  savePastedImage: (buffer, mime) => ipcRenderer.invoke('save-pasted-image', buffer, mime),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  sync: () => ipcRenderer.invoke('sync'),
});
