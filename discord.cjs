const fs = require('node:fs/promises')
const path = require('node:path')

const url = 'https://discord.com/api/v10/applications/detectable'
const week = 7*24*60*60*1000
const limit = 32*1024*1024
const normalize = s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
const validName = s=>typeof s==='string' && s.trim() && s.length<=200 && !/[\x00-\x1f]/.test(s)

// Only retain recognition data. Never use remote launch arguments or paths to start a game.
function compact(apps) {
  const rows = []
  for (const app of apps) {
    if (!/^\d{15,22}$/.test(app?.id) || !validName(app.name) || !Array.isArray(app.executables)) continue
    const files = new Set()
    for (const exe of app.executables) {
      if (exe?.os!=='win32' || exe.is_launcher!==false || exe.arguments || !validName(exe.name)) continue
      const file = exe.name.toLowerCase().replaceAll('\\','/')
      if (!file.endsWith('.exe') || /[:*?"<>|]|(^|\/)\.{0,2}(\/|$)/.test(file)) continue
      files.add(file)
    }
    if (!files.size) continue
    const aliases = Array.isArray(app.aliases) ? app.aliases.filter(validName).slice(0,8) : []
    rows.push([app.id,app.name.trim(),aliases,[...files]])
  }
  return rows
}

function indexGames(rows) {
  const index = new Map()
  for (const [id,title,aliases,patterns] of rows) {
    if (!/^\d{15,22}$/.test(id) || !validName(title) || !Array.isArray(aliases) || !Array.isArray(patterns)) continue
    const titles = [title,...aliases].filter(validName).map(normalize).filter(t=>t.length>=3)
    for (const pattern of patterns) {
      if (!validName(pattern) || !pattern.endsWith('.exe')) continue
      const name = path.posix.basename(pattern)
      if (!index.has(name)) index.set(name,[])
      index.get(name).push({id,title,titles,pattern})
    }
  }
  return index
}

function matchGame(index,dir,filename) {
  const name = filename.toLowerCase()
  const candidates = index?.get(name)
  if (!candidates) return
  const parts = dir.toLowerCase().split(/[\\/]/).filter(Boolean)
  const file = '/'+[...parts,name].join('/')
  const folders = parts.slice(-4).map(normalize)
  const generic = /^(game|play|start|client|main|win32|win64|app|server|launcher|javaw?|pythonw?|nw|electron|unity|dotnet|update|oalinst)\.exe$/.test(name)
  const ranked = new Map()
  for (const game of candidates) {
    const suffix = game.pattern.includes('/') && file.endsWith('/'+game.pattern)
    const title = game.titles.some(t=>folders.includes(t))
    if (game.pattern.includes('/') && !suffix && !title) continue
    if (generic && !title && (!suffix || game.pattern.split('/').length<3)) continue
    const score = (suffix ? 4 : 0) + (title ? 2 : 0)
    if (!ranked.has(game.id) || score>ranked.get(game.id).score)
      ranked.set(game.id,{discordId:game.id,title:game.title,score})
  }
  const [best,other] = [...ranked.values()].sort((a,b)=>b.score-a.score)
  if (!best || best.score===other?.score) return
  return best
}

async function download() {
  const response = await fetch(url,{signal:AbortSignal.timeout(12000),redirect:'error',credentials:'omit'})
  if (!response.ok || Number(response.headers.get('content-length'))>limit) throw Error('Discord feed unavailable')
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size>limit) throw Error('Discord feed too large')
    chunks.push(chunk)
  }
  const rows = compact(JSON.parse(Buffer.concat(chunks).toString('utf8')))
  if (rows.length<1000) throw Error('Incomplete Discord feed')
  return rows
}

// One shared refresh per profile. A failed refresh leaves the last good cache usable.
function catalog(directory) {
  const file = path.join(directory,'discord-win32-v1.json')
  let reference, next = 0, pending
  async function load() {
    let current = reference?.deref()
    if (!current) {
      try {
        const {updated,rows} = JSON.parse(await fs.readFile(file,'utf8'))
        const cached = indexGames(rows)
        if (cached.size>=1000) {
          current = cached
          if (Number.isFinite(updated) && updated<=Date.now()) next = Math.max(next,updated+week)
        }
      } catch { /* First run or invalid cache. */ }
    }
    if (Date.now()>=next) {
      try {
        const rows = await download()
        const updated = Date.now()
        current = indexGames(rows)
        next = updated+week
        await fs.writeFile(file+'.tmp',JSON.stringify({updated,rows}))
        await fs.rename(file+'.tmp',file)
      } catch {
        next = Date.now()+15*60000
      }
    }
    // Let the runtime reclaim the lookup table once a scan releases it.
    if (current) reference = new WeakRef(current)
    return current
  }
  const get = ()=>{
    const current = reference?.deref()
    if (Date.now()<next && (current || !reference)) return Promise.resolve(current)
    return pending ||= load().finally(()=>pending=null)
  }
  get.peek = ()=>reference?.deref()
  return get
}
module.exports = {catalog,matchGame}
