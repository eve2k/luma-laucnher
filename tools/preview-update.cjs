const {app} = require('electron')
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
const chunk = Buffer.alloc(1000000)
const hash = require('node:crypto').createHash('sha256')
for (let i=0;i<120;i++) hash.update(chunk)
const asset = {name:`Luma-Setup-${next}-x64.exe`,state:'uploaded',size:120000000,digest:`sha256:${hash.digest('hex')}`}
global.fetch = async url=>{
  if (url.endsWith('/'+asset.name)) return new Response((async function*(){
    for (let i=0;i<120;i++) {
      await new Promise(resolve=>setTimeout(resolve,45))
      yield chunk
    }
  })())
  if (url!=='https://api.github.com/repos/eve2k/luma-laucnher/releases/latest') throw Error('Preview is offline')
  return Response.json({tag_name:`v${next}`,assets:[asset]})
}
const service = require.resolve('../src/main/services/updater.cjs')
const updater = require(service)
require.cache[service].exports = options=>updater({...options,restart:()=>app.quit()})
app.once('browser-window-created',(_,win)=>{
  win.webContents.once('did-finish-load',async ()=>{
    win.setTitle('Luma · Update preview')
    await win.webContents.executeJavaScript(`(async()=>{
      while (!options.version) await new Promise(resolve=>setTimeout(resolve,20))
      await $('#updates').onclick()
    })()`)
  })
})
require('../src/main/main.cjs')
