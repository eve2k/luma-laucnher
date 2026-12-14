const {app} = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const {randomUUID} = require('node:crypto')
const {steamArt} = require('../providers/steam.cjs')
const localArt = require('../providers/local-art.cjs')
const hoyoArt = require('../providers/hoyoplay.cjs')
const yostarArt = require('../providers/yostar.cjs')
const gridArt = require('../providers/steamgriddb.cjs')
const dir = path.join(app.getPath('userData'),'art')
const folders = {cover:'covers',hero:'backgrounds',logo:'logos',badge:'icons',localIcon:'icons'}
const limit = 12000000
function needsArt(game) {
  if (!game.cover && !game.hero) return true
  // A user-supplied cover may also be the intended implicit background.
  return (!game.hero && game.cover?.includes(`/${game.id}-cover.`)) ||
    (!!game.hoyo && (!game.logo || !game.cover))
}
const normalize = title => title.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const fetchData = url => fetch(url,{signal:AbortSignal.timeout(8500)})
async function cache(data,game,kind) {
  const ext = imageType(data)
  if (!ext || data.length>limit) return
  const folder = path.join(dir,folders[kind])
  const file = path.join(folder,`${game.id}-${kind}.${ext}`)
  await fs.promises.mkdir(folder,{recursive:true})
  await fs.promises.writeFile(file,data)
  return pathToFileURL(file).href
}
async function download(url) {
  if (!/^https:\/\/(?:[\w.-]+\.)?(?:hoyoverse\.com|steamstatic\.com|discordapp\.com|yo-star\.com|steamgriddb\.com)\//i.test(url)) return
  const response = await fetchData(url)
  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/') ||
      Number(response.headers.get('content-length'))>limit) {
    await response.body?.cancel()
    return
  }
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size>limit) return
    chunks.push(chunk)
  }
  // Keep compressed files: Chromium decodes WebP/AVIF, unlike nativeImage.
  return Buffer.concat(chunks)
}
async function readLocal(file) {
  const stat = await fs.promises.lstat(file)
  if (stat.isFile() && stat.size<=limit) return fs.promises.readFile(file)
}
async function loadArt(game,discordImage,manual=false) {
  if (!/^[a-f0-9-]{36}$/i.test(game.id)) return {}
  const changes = {}
  const has = kind=>game[kind] || changes[kind]
  const missing = ()=>!has('cover') && !has('hero')
  async function fill(sources,read=download) {
    const saved = new Map()
    for (const [kind,source] of Object.entries(sources || {})) {
      if (has(kind) || !source) continue
      try {
        if (!saved.has(source)) {
          const data = await read(source)
          if (data) saved.set(source,await cache(data,game,kind))
        }
        if (saved.get(source)) changes[kind] = saved.get(source)
      } catch { /* An unavailable image should not block other providers. */ }
    }
  }
  await fill(await localArt(game).catch(()=>null),readLocal)
  const incomplete = ()=>!has('cover') || !has('hero') || !has('logo')
  if (game.hoyo && incomplete())
    await fill(await hoyoArt(game,fetchData,normalize).catch(()=>null))
  if (missing() && /^AzurPromilia(?:JP)?\.exe$/i.test(path.basename(game.file)))
    await fill(await yostarArt(fetchData).catch(()=>null))
  const searchSteam = !game.hoyo && (game.steam || (manual && (game.cover || game.hero)) || (game.cover && !has('hero')))
  if (missing() || (searchSteam && incomplete()))
    await fill(await steamArt(game,fetchData,normalize).catch(()=>null))
  if (missing()) await fill(await gridArt(game,normalize).catch(()=>null))
  if (missing() && !game.badge) {
    const url = await discordImage(game).catch(()=>null)
    if (url) await fill({badge:url})
    if (!changes.badge && !game.localIcon && /\.(exe|lnk)$/i.test(game.file) && fs.existsSync(game.file)) {
      const icon = await app.getFileIcon(game.file,{size:'large'}).catch(()=>null)
      if (icon && !icon.isEmpty()) changes.localIcon = await cache(icon.toPNG(),game,'localIcon')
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
module.exports = {loadArt,storeImage,discardImage,needsArt}
