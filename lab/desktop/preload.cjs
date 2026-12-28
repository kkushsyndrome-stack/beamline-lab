// A single, deliberately narrow operation for the isolated main frame. The
// renderer can suggest an export name. Only the native chooser selects a path.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
if (process.isMainFrame) {
  contextBridge.exposeInMainWorld('studioFiles', {
    save: (name, bytes) => ipcRenderer.invoke('studio:save', name, bytes)
  });
  contextBridge.exposeInMainWorld('studioVoice', {
    status:snapshot=>ipcRenderer.invoke('studio:voice:status',snapshot),
    enable:snapshot=>navigator.userActivation.isActive ? ipcRenderer.invoke('studio:voice:enable',snapshot) : Promise.resolve({ok:false,reason:'gesture'}),
    begin:turnId=>navigator.userActivation.isActive ? ipcRenderer.invoke('studio:voice:begin',turnId) : Promise.resolve(false),
    audio:(bytes,turnId)=>{if(bytes instanceof Uint8Array && bytes.byteLength<=24000)ipcRenderer.send('studio:voice:audio',bytes,turnId);},
    end:turnId=>ipcRenderer.invoke('studio:voice:end',turnId),
    stop:turnId=>ipcRenderer.invoke('studio:voice:stop',turnId),
    disable:()=>ipcRenderer.invoke('studio:voice:disable'),
    subscribe:callback=>{
      const listener=(_event,value)=>callback(value);
      ipcRenderer.on('studio:voice:event',listener);
      return ()=>ipcRenderer.removeListener('studio:voice:event',listener);
    }
  });
}
