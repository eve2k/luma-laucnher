const {app,dialog,shell} = require('electron')
const {once} = require('node:events')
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
app.once('browser-window-created',(_,win)=>{
  const page = win.webContents
  // Dialog close events need animation frames even on an occluded CI desktop.
  page.setBackgroundThrottling(false)
  page.once('did-fail-load',(_,code,message)=>fail(Error(`${code}: ${message}`)))
  page.once('did-finish-load',async ()=>{
    try {
      const result = await page.executeJavaScript(`(async()=>{
        if (!welcome.open) await new Promise(resolve=>welcome.addEventListener('toggle',resolve,{once:true}))
        if (!$('#setupIntro').checkVisibility()) throw Error('Welcome page missing')
        if ($('#introTitle').textContent!=='Chào mừng đến với Luma') throw Error('Vietnamese missing')
        await configure('language','en')
        if ($('#introTitle').textContent!=='Welcome to Luma') throw Error('English missing')
        $('#setupStart').click()
        $('#setupNext').click()
        if (!$('#setupLibrary').checkVisibility()) throw Error('Scan choices missing')
        $('#setupBack').click()
        if (document.activeElement!==$('#welcomeTitle')) throw Error('Unexpected setup focus')
        const dismissed = new Promise(resolve=>welcome.addEventListener('close',resolve,{once:true}))
        welcome.close('later')
        await dismissed
        await $('#settings').onclick()
        $('[data-panel=audio]').click()
        if (!$('#audio').checkVisibility()) throw Error('Audio panel unavailable')
        if ($('#volume')) throw Error('Unexpected volume slider')
        await configure('sound',true)
        await configure('navSounds',false)
        cue('tick')
        if (player) throw Error('Muted navigation still played')
        await configure('navSounds',true)
        for (const name of Object.keys(classic)) {
          cue(name)
          if (Math.abs(player.volume-classic[name][1]*.15)>.0001) throw Error('Wrong audio level')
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
      assert.equal(result.sound,false)
      assert.equal(result.welcome,false)
      assert.equal(JSON.parse(fs.readFileSync(path.join(profile,'settings.json'))).sound,false)
      console.log('First launch, settings, Classic playback and mute passed')
      const executables = ['ZenlessZoneZero.exe','GenshinImpact.exe','AzurPromiliaJP.exe']
      for (const exe of executables) {
        dialog.showOpenDialog = async ()=>({filePaths:[path.join(profile,exe)]})
        await page.executeJavaScript('api.add()')
      }
      const images = await page.executeJavaScript(`(async()=>{
        const entries = await api.list()
        const urls = entries.flatMap(g=>[g.cover,g.logo]).filter(Boolean)
        for (const url of urls) {
          const image = new Image()
          image.src = url
          await image.decode()
        }
        return urls.length
      })()`)
      assert.equal(images,5)
      console.log('Bundled covers and logos loaded')
      const fetch = global.fetch
      global.fetch = async ()=>({ok:true,json:async()=>({
        tag_name:'v99.1.10',assets:[{name:'Luma-Setup-99.1.10-x64.exe',state:'uploaded'}]
      })})
      let url
      shell.openExternal = async value=>{url=value}
      dialog.showMessageBox = async ()=>({response:0})
      await page.executeJavaScript('api.updates()')
      global.fetch = fetch
      assert.equal(url,'https://github.com/eve2k/luma-laucnher/releases/download/v99.1.10/Luma-Setup-99.1.10-x64.exe')
      win.close()
      await page.executeJavaScript(`(async()=>{
        if (!leave.open) await new Promise(resolve=>leave.addEventListener('toggle',resolve,{once:true}))
        $('#rememberClose').click()
        const dismissed = new Promise(resolve=>leave.addEventListener('close',resolve,{once:true}))
        $('#leave .dismiss').click()
        await dismissed
      })()`)
      assert.equal(await page.executeJavaScript('api.settings().then(s=>s.closeMode)'),'ask')
      const closed = once(win,'closed')
      win.close()
      await page.executeJavaScript(`(async()=>{
        if (!leave.open) await new Promise(resolve=>leave.addEventListener('toggle',resolve,{once:true}))
        $('#rememberClose').click()
        $('#leave button[value=tray]').click()
      })()`)
      await closed
      const created = once(app,'browser-window-created')
      app.emit('second-instance')
      const [,restored] = await created
      await once(restored.webContents,'did-finish-load')
      assert.equal(await restored.webContents.executeJavaScript('api.settings().then(s=>s.welcome)'),false)
      assert.equal(JSON.parse(fs.readFileSync(path.join(profile,'settings.json'))).closeMode,'tray')
      const hiddenAgain = once(restored,'closed')
      restored.close()
      await hiddenAgain
      console.log('Update download, tray and restore passed')
      app.quit()
    } catch (error) { fail(error) }
  })
})
// CI also runs this against the packaged archive to catch missing assets.
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname,'..')
require(path.join(root,require(path.join(root,'package.json')).main))
