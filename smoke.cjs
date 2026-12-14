const {app} = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const profile = fs.mkdtempSync(path.join(os.tmpdir(),'luma-smoke-'))
app.setPath('userData',profile)
app.commandLine.appendSwitch('mute-audio')
const fail = error=>{
  console.error(error)
  app.exit(1)
}
setTimeout(()=>fail(Error('Luma startup timed out')),30000).unref()
app.on('browser-window-created',(_,win)=>{
  const page = win.webContents
  page.once('did-fail-load',(_,code,message)=>fail(Error(`${code}: ${message}`)))
  page.once('did-finish-load',async ()=>{
    try {
      const result = await page.executeJavaScript(`(async()=>{
        if (!welcome.open) await new Promise(resolve=>welcome.addEventListener('toggle',resolve,{once:true}))
        welcome.close('later')
        await new Promise(resolve=>welcome.addEventListener('close',resolve,{once:true}))
        await $('#settings').onclick()
        $('[data-panel=audio]').click()
        if (!$('#audio').checkVisibility()) throw Error('Audio panel unavailable')
        await configure('volume',38)
        await configure('sound',true)
        await configure('navSounds',false)
        cue('tick')
        if (player) throw Error('Muted navigation still played')
        await configure('navSounds',true)
        for (const name of Object.keys(classic)) {
          cue(name)
          await new Promise((resolve,reject)=>{
            player.onended = resolve
            player.onerror = ()=>reject(Error('Cannot play '+name))
          })
        }
        await configure('sound',false)
        cue('open')
        if (player) throw Error('Player was not released')
        return await api.settings()
      })()`,true)
      assert.equal(result.volume,38)
      assert.equal(result.sound,false)
      assert.equal(result.welcome,false)
      assert.equal(JSON.parse(fs.readFileSync(path.join(profile,'settings.json'))).volume,38)
      console.log('First launch, settings, Classic playback and mute passed')
      app.quit()
    } catch (error) { fail(error) }
  })
})
require('./main.cjs')
