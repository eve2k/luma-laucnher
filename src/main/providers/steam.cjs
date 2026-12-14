const fs = require('node:fs/promises')
const path = require('node:path')
const {read,entries} = require('../services/files.cjs')

async function steamLibraries(root) {
  const folders = await read(path.join(root,'steamapps','libraryfolders.vdf'))
  const libraries = new Set([root])
  for (const [,dir] of folders.matchAll(/"path"\s+"([^"]+)"/gi)) libraries.add(path.normalize(dir))
  return [...libraries].map(library=>path.join(library,'steamapps'))
}
async function steamManifest(apps,name) {
  const id = /^appmanifest_(\d+)\.acf$/i.exec(name)?.[1]
  if (!id || id === '228980') return
  const data = await read(path.join(apps,name))
  const value = field => new RegExp(`"${field}"\\s+"([^"]+)"`,'i').exec(data)?.[1]
  const title = value('name'), dir = value('installdir')
  if (!title || !dir || path.basename(dir)!==dir || dir==='..' || !(Number(value('StateFlags')) & 4)) return
  const file = path.join(apps,'common',dir)
  if ((await fs.stat(file).catch(()=>null))?.isDirectory()) return {title,file,steam:id}
}
async function steam(root) {
  const found = []
  for (const apps of await steamLibraries(root)) {
    for (const entry of await entries(apps)) {
      const game = await steamManifest(apps,entry.name)
      if (game) found.push(game)
    }
  }
  return found
}

async function steamArt(game,fetchData,normalize) {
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

module.exports = {steam,steamLibraries,steamManifest,steamArt}
