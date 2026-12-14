const {app, net, nativeImage} = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const {randomUUID} = require('node:crypto')
const dir = path.join(app.getPath('userData'),'art')
const normalize = title => title.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const fetchData = url => net.fetch(url,{signal:AbortSignal.timeout(6500)})
async function sources(game) {
  if (game.hoyo) {
    const result = await (await fetchData('https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api/getGames?launcher_id=VYTpXlbWo8&language=en-us')).json()
    const display = result.data.games.find(g => g.biz === game.hoyo)?.display
    return {cover:display?.thumbnail?.url,hero:display?.background?.url,logo:display?.logo?.url}
  }
  let id = game.steam
  if (!id) {
    const url = 'https://store.steampowered.com/api/storesearch/?l=english&cc=us&term='
    const results = await (await fetchData(url+encodeURIComponent(game.title))).json()
    id = results.items?.find(item => normalize(item.name) === normalize(game.title))?.id
  }
  if (!/^\d+$/.test(id)) return {}
  const cdn = `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${id}/`
  return {cover:cdn+'header.jpg',hero:cdn+'library_hero.jpg',logo:cdn+'logo.png'}
}
async function loadArt(game) {
  const urls = await sources(game)
  const changes = {}
  await Promise.all(Object.entries(urls).map(async ([kind,url]) => {
    if (game[kind] || !url || !/^https:\/\/(?:[\w.-]+\.)?(?:hoyoverse\.com|steamstatic\.com)\//i.test(url)) return
    try {
      const response = await fetchData(url)
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/') ||
          Number(response.headers.get('content-length')) > 12000000) return
      const data = Buffer.from(await response.arrayBuffer())
      if (data.length > 12000000) return
      const image = nativeImage.createFromBuffer(data)
      if (image.isEmpty()) return
      fs.mkdirSync(dir,{recursive:true})
      const file = path.join(dir,`${game.id}-${kind}.png`)
      fs.writeFileSync(file,image.toPNG())
      changes[kind] = pathToFileURL(file).href
    } catch { /* Keep the other images if this format is unavailable. */ }
  }))
  return changes
}
const uploads = path.join(dir,'custom')
async function storeImage(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > 32*1024*1024) throw new Error('Invalid image')
  const data = Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const type = data.subarray(0,8).toString('hex')==='89504e470d0a1a0a' ? 'png' :
    data.toString('ascii',0,3)==='GIF' ? 'gif' :
    data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WEBP' ? 'webp' :
    ['ftypavif','ftypavis'].includes(data.toString('ascii',4,12)) ? 'avif' :
    data.subarray(0,3).toString('hex')==='ffd8ff' ? 'jpg' : null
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
