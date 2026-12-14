const path = require('node:path')
const {entries} = require('../services/files.cjs')
const {silverArt} = require('./silver-palace.cjs')

// Only inspect explicitly named artwork. Never pick screenshots or walk game data.
async function localArt(game) {
  const result = {}
  if (!game.steam && !/\.exe$/i.test(game.file)) return result
  const root = game.steam ? game.file : path.dirname(game.file)
  const files = await entries(root)
  const art = files.find(f=>f.isDirectory() && /^artwork$/i.test(f.name))
  const shared = !game.steam && /^(?:desktop|downloads|games|portable|program files(?: \(x86\))?)$/i.test(path.basename(root))
  const folders = shared ? [] : [[root,files]]
  if (art) {
    const dir = path.join(root,art.name)
    folders.unshift([dir,await entries(dir)])
  }
  if (/^\d+$/.test(game.steam)) {
    const library = path.resolve(root,'../../..')
    const caches = new Set([library,path.join(process.env['ProgramFiles(x86)'] || process.env.ProgramFiles,'Steam')])
    for (const base of caches) {
      const dir = path.join(base,'appcache','librarycache',String(game.steam))
      folders.push([dir,await entries(dir)])
    }
  }
  for (const [dir,items] of folders) {
    for (const item of items) {
      if (!item.isFile()) continue
      const match = /^(cover|library_header|header|background|hero|library_hero|logo)(?:_2x)?\.(?:jpe?g|png|webp|avif)$/i.exec(item.name)
      if (!match) continue
      const name = match[1].toLowerCase()
      const kind = name==='logo' ? 'logo' : /hero|background/.test(name) ? 'hero' : 'cover'
      result[kind] ??= path.join(dir,item.name)
    }
  }
  if (path.basename(game.file).toLowerCase()==='silverpalaceclient.exe') {
    result.hero ??= await silverArt()
    result.cover ??= result.hero
  }
  if (!game.hoyo && !game.steam && result.cover && !result.hero) result.hero = result.cover
  return result
}
module.exports = localArt
