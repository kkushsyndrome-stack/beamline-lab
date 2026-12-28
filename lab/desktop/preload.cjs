// A single, deliberately narrow operation for the isolated main frame. The
// renderer can suggest an export name. Only the native chooser selects a path.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('studioFiles', {
    save: (name, bytes) => ipcRenderer.invoke('studio:save', name, bytes)
  });
}
