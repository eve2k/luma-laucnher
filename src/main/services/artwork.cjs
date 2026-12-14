const {app} = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const {randomUUID} = require('node:crypto')
const {steamArt} = require('../providers/steam.cjs')
const {silverArt} = require('../providers/silver-palace.cjs')
const hoyoArt = require('../providers/hoyoplay.cjs')
const dir = path.join(app.getPath('userData'),'art')
// Saved libraries refer to built-in images by their original filenames.
const bundled = new Map([
  ['Zenless.jpg','zenless-zone-zero/cover.jpg'],
  ['Zenless.png','zenless-zone-zero/logo.png'],
  ['Teyvat.jpg','genshin-impact/cover.jpg'],
  ['Teyvat.png','genshin-impact/logo.png'],
  ['Azur.jpg','azur-promilia/cover.jpg']
])
function artURL(value) {
  const file = bundled.get(value)
  return file ? pathToFileURL(path.join(__dirname,'../../../assets/artwork',file)).href : value
}
const normalize = title => title.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const fetchData = url => fetch(url,{signal:AbortSignal.timeout(8500)})
async function sources(game) {
  if (game.hoyo) {
    const images = await hoyoArt(game,fetchData,normalize)
    if (images) return images
  }
  return steamArt(game,fetchData,normalize)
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
async function loadArt(game,discordImage) {
  if (path.basename(game.file).toLowerCase()==='silverpalaceclient.exe' && /^[a-f0-9-]{36}$/i.test(game.id)) {
    const local = await silverArt(game,dir).catch(()=>null)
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
module.exports = {loadArt,storeImage,discardImage,artURL}
