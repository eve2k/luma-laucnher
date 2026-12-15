const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')

module.exports = async (page,profile,root)=>{
  const original = global.fetch
  const data = Buffer.from('simulated installer')
  const asset = {name:'Luma-Setup-99.1.10-x64.exe',state:'uploaded',size:data.length,
    digest:'sha256:'+createHash('sha256').update(data).digest('hex')}
  const release = {tag_name:'v99.1.10',assets:[asset]}
  const file = path.join(profile,'updates','Luma-Setup.exe')
  let payload = Buffer.alloc(data.length)
  global.fetch = async url=>{
    if (url==='https://api.github.com/repos/eve2k/luma-laucnher/releases/latest') return Response.json(release)
    assert.equal(url,`https://github.com/eve2k/luma-laucnher/releases/download/v99.1.10/${asset.name}`)
    return new Response(payload)
  }
  try {
    const js = script=>page.executeJavaScript(script)
    await js(`$('[data-panel=about]').click()`)
    assert(await js(`$('#about').checkVisibility() && $('#aboutVersion').textContent==='Luma v'+options.version`))
    await js(`$('#aboutUpdates').onclick()`)
    assert.equal(await js(`updateDialog.open && $('#updateTitle').textContent`),'A new version is available')
    assert.equal((await js(`$('#updateAction').onclick()`)).phase,'invalid')
    assert(!fs.existsSync(file))
    payload = new ReadableStream({start(controller){controller.enqueue(data.subarray(0,4))}})
    const downloading = js(`$('#updateAction').onclick()`)
    await js(`(async()=>{
      while ($('#updateProgress').value!==4) await new Promise(resolve=>requestAnimationFrame(resolve))
      $('#updateLater').click()
      await $('#updates').onclick()
      if (!updateDialog.open || $('#updateAction').textContent!=='Cancel') throw Error('Cannot resume download UI')
      await $('#updateAction').onclick()
    })()`)
    assert.equal((await downloading).phase,'available')
    assert(!fs.existsSync(file+'.part'))
    payload = new ReadableStream({start(controller){controller.error(Error('Connection lost'))}})
    assert.equal((await js(`$('#updateAction').onclick()`)).phase,'downloadError')
    assert(!fs.existsSync(file+'.part'))
    payload = data
    assert.equal((await js(`$('#updateAction').onclick()`)).phase,'ready')
    assert.equal(await js(`$('#updateAction').textContent`),'Install and restart')
    assert.deepEqual(fs.readFileSync(file),data)
    let playing = true, installed
    const createUpdater = require(path.join(root,'src/main/services/updater.cjs'))
    const settings = {current:'0.1.6',profile,send:()=>{},busy:()=>playing,restart:value=>{installed=value}}
    const update = createUpdater(settings)
    assert.equal((await update('check')).phase,'ready')
    assert.equal((await update('install')).phase,'busy')
    assert(!installed)
    playing = false
    await update('install')
    assert.equal(installed,file)
    assert(fs.existsSync(file))
    const afterRestart = createUpdater({...settings,current:'99.1.10'})
    const other = path.join(profile,'updates','unrelated.txt')
    fs.writeFileSync(other,'keep')
    await afterRestart('cleanup')
    assert(!fs.existsSync(file))
    assert.equal(fs.readFileSync(other,'utf8'),'keep')
    fs.writeFileSync(file,Buffer.alloc(data.length))
    assert.equal((await js(`$('#updateAction').onclick()`)).phase,'invalid')
    await js('updateDialog.close()')
    release.prerelease = true
    assert.equal((await update('check')).phase,'current')
    assert(!fs.existsSync(file))
    console.log('Update UI, cancellation, retry, integrity, game guard and restart cleanup passed')
  } finally { global.fetch = original }
}
