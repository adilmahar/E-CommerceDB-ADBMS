// Only exposes ONE safe function to the React app.
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('api', { invoke: (name, args) => ipcRenderer.invoke('api', name, args) })
