const {app} = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const {randomUUID} = require('node:crypto')
const dir = path.join(app.getPath('userData'),'art')
const normalize = title => title.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const fetchData = url => fetch(url,{signal:AbortSignal.timeout(8500)})
async function sources(game) {
  if (game.hoyo) {
    const result = await (await fetchData('https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api/getGames?launcher_id=VYTpXlbWo8&language=en-us')).json()
    const display = result.data.games.find(g => g.biz === game.hoyo || normalize(g.display.name)===normalize(game.title))?.display
    if (display) return {cover:display.thumbnail?.url,hero:display.background?.url,logo:display.logo?.url}
  }
  let id = game.steam
  if (!id) {
    const url = 'https://store.steampowered.com/api/storesearch/?l=english&cc=us&term='
    const title = game.title.replace(/[_-]+/g,' ').replace(/\s+(?:win64 shipping|x64|launcher)$/i,'').trim()
    const results = await (await fetchData(url+encodeURIComponent(title))).json()
    id = results.items?.find(item => item.type==='app' && normalize(item.name) === normalize(title))?.id
  }
  if (!/^\d+$/.test(id)) return {}
  const cdn = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/`
  const query = {ids:[{appid:Number(id)}],context:{language:'english',country_code:'US'},data_request:{include_assets:true}}
  let assets
  try {
    const url = 'https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json='
    const result = await (await fetchData(url+encodeURIComponent(JSON.stringify(query)))).json()
    assets = result.response.store_items.find(item=>String(item.id)===String(id))?.assets
  } catch { /* Older titles still have fixed image paths. */ }
  return {cover:cdn+(assets?.header_2x || assets?.header || 'header.jpg'),
    hero:cdn+(assets?.library_hero || assets?.main_capsule || 'library_hero.jpg'),logo:cdn+'logo.png'}
}
async function download(url,game,kind) {
  if (!/^https:\/\/(?:[\w.-]+\.)?(?:hoyoverse\.com|steamstatic\.com|discordapp\.com)\//i.test(url)) return
  const response = await fetchData(url)
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/') ||
      Number(response.headers.get('content-length'))>12000000) {
    await response.body?.cancel()
    return
  }
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size>12000000) return
    chunks.push(chunk)
  }
  // Keep compressed files: Chromium decodes WebP/AVIF, unlike nativeImage.
  const data = Buffer.concat(chunks)
  const ext = imageType(data)
  if (!ext || !/^[a-f0-9-]{36}$/i.test(game.id)) return
  await fs.promises.mkdir(dir,{recursive:true})
  const file = path.join(dir,`${game.id}-${kind}.${ext}`)
  await fs.promises.writeFile(file,data)
  return pathToFileURL(file).href
}
async function silverArt(game) {
  const root = path.join(process.env.APPDATA,'SilverPalaceLauncherGlobal','template','localization')
  for (const locale of ['en_US','zh_CN']) {
    const folder = path.join(root,locale,'assets')
    const files = await fs.promises.readdir(folder,{withFileTypes:true}).catch(()=>[])
    const image = files.find(f=>f.isFile() && /(?:2560x1440|1920x1080).*\.(?:jpe?g|webp|png)$/i.test(f.name))
    if (!image) continue
    const source = path.join(folder,image.name)
    if ((await fs.promises.stat(source)).size>12000000) continue
    const file = path.join(dir,`${game.id}-silver${path.extname(image.name)}`)
    await fs.promises.mkdir(dir,{recursive:true})
    await fs.promises.copyFile(source,file)
    const url = pathToFileURL(file).href
    return {cover:url,hero:url}
  }
}
async function loadArt(game,discordImage) {
  if (path.basename(game.file).toLowerCase()==='silverpalaceclient.exe' && /^[a-f0-9-]{36}$/i.test(game.id)) {
    const local = await silverArt(game).catch(()=>null)
    if (local) return local
  }
  const urls = await sources(game).catch(()=>({}))
  const changes = {}
  for (const [kind,url] of Object.entries(urls)) {
    if (game[kind] || !url) continue
    const file = await download(url,game,kind).catch(()=>null)
    if (file) changes[kind] = file
  }
  if (!game.cover && !game.hero && !changes.cover && !changes.hero && !game.badge) {
    const url = await discordImage(game).catch(()=>null)
    const badge = url && await download(url,game,'badge').catch(()=>null)
    if (badge) changes.badge = badge
    else if (!game.localIcon && /\.(exe|lnk)$/i.test(game.file) && fs.existsSync(game.file)) {
      const icon = await app.getFileIcon(game.file,{size:'large'}).catch(()=>null)
      if (icon && !icon.isEmpty() && /^[a-f0-9-]{36}$/i.test(game.id)) {
        await fs.promises.mkdir(dir,{recursive:true})
        const file = path.join(dir,`${game.id}-icon.png`)
        await fs.promises.writeFile(file,icon.toPNG())
        changes.localIcon = pathToFileURL(file).href
      }
    }
  }
  return changes
}
const uploads = path.join(dir,'custom')
function imageType(data) {
  return data.subarray(0,8).toString('hex')==='89504e470d0a1a0a' ? 'png' :
    data.toString('ascii',0,3)==='GIF' ? 'gif' :
    data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WEBP' ? 'webp' :
    ['ftypavif','ftypavis'].includes(data.toString('ascii',4,12)) ? 'avif' :
    data.subarray(0,3).toString('hex')==='ffd8ff' ? 'jpg' : null
}
async function storeImage(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > 32*1024*1024) throw new Error('Invalid image')
  const data = Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const type = imageType(data)
  if (!type) throw new Error('Unsupported image')
  await fs.promises.mkdir(uploads,{recursive:true})
  const file = path.join(uploads,`${randomUUID()}.${type}`)
  await fs.promises.writeFile(file,data)
  return pathToFileURL(file).href
}
function discardImage(url) {
  const prefix = pathToFileURL(uploads).href+'/'
  if (!url?.startsWith(prefix)) return
  const name = url.slice(prefix.length)
  if (/^[\da-f-]{36}\.(png|jpg|gif|webp|avif)$/.test(name))
    fs.promises.unlink(path.join(uploads,name)).catch(()=>{})
}
module.exports = {loadArt,storeImage,discardImage}
