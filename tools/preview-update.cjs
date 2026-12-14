const {app,shell} = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

// Exercise the real release check and dialog without publishing or downloading.
if (!process.versions.electron) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'luma-update-preview-'))
  try {
    const result = require('node:child_process').spawnSync(require('electron'),
      [__filename,dir,...process.argv.slice(2)],{stdio:'inherit'})
    process.exitCode = result.status ?? 1
  } finally {
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:4})
  }
  return
}
const profile = process.argv[2]
app.setPath('userData',profile)
app.getVersion = ()=>require('../package.json').version
const version = app.getVersion().split('.').map(Number)
version[2]++
const next = version.join('.')
fs.writeFileSync(path.join(profile,'settings.json'),JSON.stringify({
  language:process.argv.includes('--en')?'en':'vi',welcome:false,auto:false,liveDiscovery:false,closeMode:'exit'
}))
global.fetch = async url=>{
  if (url!=='https://api.github.com/repos/eve2k/luma-laucnher/releases/latest') throw Error('Preview is offline')
  return Response.json({tag_name:`v${next}`,assets:[{name:`Luma-Setup-${next}-x64.exe`,state:'uploaded'}]})
}
shell.openExternal = async url=>console.log('Preview only, no download:',url)
app.once('browser-window-created',(_,win)=>{
  win.webContents.once('did-finish-load',async ()=>{
    try {
      win.setTitle('Luma · Update preview')
      await win.webContents.executeJavaScript('window.library.updates()')
    } finally { app.quit() }
  })
})
require('../src/main/main.cjs')
