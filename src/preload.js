'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('umbral', {
  call: (name, ...args) => ipcRenderer.invoke('umbral', name, ...args),
  onChange: (fn) => ipcRenderer.on('changed', () => fn()),
});
