const {contextBridge, ipcRenderer} = require('electron')
contextBridge.exposeInMainWorld('library', {
  list: () => ipcRenderer.invoke('list'),
  translations: () => ipcRenderer.invoke('translations'),
  updates: action => ipcRenderer.invoke('updates',action),
  project: () => ipcRenderer.invoke('project'),
  closeChoice: (action,remember) => ipcRenderer.send('close-choice',action,remember),
  settings: (key,value) => ipcRenderer.invoke('settings',key,value),
  scan: (mode,options) => ipcRenderer.invoke('scan',mode,options),
  onRefresh: listener => ipcRenderer.on('refresh',(_,data)=>listener(data)),
  add: () => ipcRenderer.invoke('add'),
  game: (action, id, value) => ipcRenderer.invoke('game', action, id, value)
})
