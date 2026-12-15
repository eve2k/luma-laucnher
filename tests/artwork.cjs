const {dialog,nativeImage} = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {fileURLToPath} = require('node:url')

module.exports = async (page,profile,root)=>{
  assert.equal(fs.existsSync(path.join(root,'assets','artwork')),false)
  const png = nativeImage.createFromBitmap(Buffer.alloc(16,255),{width:2,height:2}).toPNG()
  const fetch = global.fetch
  const choose = dialog.showOpenDialog
  const requests = []
  global.fetch = async url=>{
    requests.push(url)
    if (url.startsWith('https://sg-hyp-api.hoyoverse.com/')) {
      const image = name=>({url:`https://fastcdn.hoyoverse.com/test/${name}.png`})
      return Response.json({data:{games:[{biz:'nap_global',display:{
        name:'Zenless Zone Zero',thumbnail:image('cover'),background:image('hero'),logo:image('logo')
      }}]}})
    }
    if (url.startsWith('https://fastcdn.hoyoverse.com/test/'))
      return new Response(png,{headers:{'Content-Type':'image/png'}})
    throw Error('Unexpected network request')
  }
  async function add(name,local) {
    const dir = path.join(profile,name)
    fs.mkdirSync(dir)
    const exe = path.join(dir,`${name}.exe`)
    fs.writeFileSync(exe,'')
    if (local) fs.writeFileSync(path.join(dir,'cover.png'),png)
    dialog.showOpenDialog = async ()=>({filePaths:[exe]})
    const id = await page.executeJavaScript(`(async()=>{
      const ready = new Promise(resolve=>api.onRefresh(resolve))
      const id = await api.add()
      await ready
      return id
    })()`)
    const entries = await page.executeJavaScript('api.list()')
    return entries.find(game=>game.id===id)
  }
  try {
    const local = await add('OfflineDemo',true)
    assert.deepEqual(requests,[])
    const online = await add('ZenlessZoneZero',true)
    assert(!requests.some(url=>url.endsWith('/cover.png')))
    for (const url of [local.cover,online.cover,online.hero,online.logo]) {
      assert(fileURLToPath(url).startsWith(path.join(profile,'art')+path.sep))
      await page.executeJavaScript(`(async()=>{ const image=new Image(); image.src=${JSON.stringify(url)}; await image.decode() })()`)
    }
    const count = requests.length
    await page.executeJavaScript(`api.game('art','${online.id}')`)
    assert.equal(requests.length,count)
    const displayed = await page.executeJavaScript(`(async()=>{
      await refresh()
      select('${online.id}',false)
      const img = $('#logo'), title = $('h1')
      const byDefault = !options.scannedLogos && img.hidden && !title.hidden
      await configure('scannedLogos',true)
      await img.decode()
      const detected = !img.hidden && title.hidden
      await configure('scannedLogos',false)
      const disabled = img.hidden && !title.hidden
      await api.game('logo','${online.id}',new Uint8Array(${JSON.stringify([...png])}))
      await refresh()
      await img.decode()
      return {byDefault,detected,disabled,custom:!img.hidden && title.hidden && img.src.includes('/art/custom/')}
    })()`)
    assert.deepEqual(displayed,{byDefault:true,detected:true,disabled:true,custom:true})
    assert(fs.existsSync(fileURLToPath(online.logo)))
    console.log('Artwork cache, text titles, detected and custom logo priority passed')
  } finally {
    global.fetch = fetch
    dialog.showOpenDialog = choose
  }
}
