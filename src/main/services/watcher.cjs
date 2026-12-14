const fs = require('node:fs')
const path = require('node:path')
const {key} = require('./files.cjs')
const {folders} = require('./discovery.cjs')
const {steamLibraries,steamManifest} = require('../providers/steam.cjs')
const epic = require('../providers/epic.cjs')

// Non-recursive Windows notifications only. No periodic scan or idle timer.
function watchInstalls({locations,roots,index,add}) {
  const watchers = new Map(), pending = new Map()
  let timer, busy = false, paused = false, closed = false
  function schedule() {
    if (closed || paused || busy || timer || !pending.size) return
    const due = Math.min(...Array.from(pending.values(),job=>job.due))
    timer = setTimeout(processChanges,Math.max(0,due-Date.now()))
  }
  function enqueue(dir,kind,name) {
    if (closed || !name || path.basename(name)!==name || name==='.' || name==='..') return
    if (kind==='steam' && !/^appmanifest_\d+\.acf$/i.test(name)) return
    if (kind==='epic' && !/\.item$/i.test(name)) return
    if (kind==='local' && /^(?:\.|~)|\.(?:tmp|log|part|zip|7z|rar|download|crdownload)$/i.test(name)) return
    const id = key(path.join(dir,name))
    if (pending.size>=64 && !pending.has(id)) return
    pending.set(id,{dir,kind,name,due:Date.now()+12000})
    schedule()
  }
  function watch(dir,kind) {
    if (closed || watchers.size>=32 || watchers.has(key(dir)) ||
        !/^[a-z]:[\\/]/i.test(dir) || key(dir)===key(path.parse(dir).root)) return
    try {
      const watcher = fs.watch(dir,{persistent:false},(event,name)=>{
        if (kind==='local' && event!=='rename' && !/\.exe$/i.test(name)) return
        enqueue(dir,kind,name)
      })
      watchers.set(key(dir),watcher)
      watcher.on('error',()=>{
        watcher.close()
        watchers.delete(key(dir))
      })
    } catch { /* Optional library not installed or drive unavailable. */ }
  }
  async function inspect({dir,kind,name}) {
    if (kind==='steam') {
      const game = await steamManifest(dir,name)
      return game ? [game] : []
    }
    if (kind==='epic') return epic(dir,name)
    const target = path.join(dir,name)
    const stat = await fs.promises.lstat(target)
    const folder = stat.isDirectory()
    if (!folder && (!stat.isFile() || !/\.exe$/i.test(name))) return []
    const found = await folders([folder ? target : dir],true,{
      index:index(),depth:folder ? 2 : 0,limit:24
    })
    return found.filter(g=>!g.uncertain && (folder || key(g.file)===key(target)))
  }
  async function processChanges() {
    timer = null
    if (closed || paused || busy) return
    busy = true
    const found = []
    const batch = []
    for (const [id,job] of pending) {
      if (paused || closed) break
      if (job.due>Date.now()) continue
      try {
        const matches = await inspect(job)
        if (pending.get(id)!==job) continue
        // A folder may appear before the installer writes the executable.
        if (!matches.length && !job.retried && job.kind==='local') {
          job.retried = true
          job.due = Date.now()+45000
          continue
        }
        const ready = []
        for (const game of matches) {
          const stat = await fs.promises.stat(game.file)
          if (game.steam || (stat.isFile() && stat.size>0 && Date.now()-stat.mtimeMs>4000)) ready.push(game)
        }
        if (ready.length<matches.length && !job.retried) {
          job.retried = true
          job.due = Date.now()+12000
          continue
        }
        batch.push({id,job,ready})
      } catch { if (pending.get(id)===job) pending.delete(id) }
    }
    if (!closed && !paused) {
      for (const {id,job,ready} of batch) {
        if (pending.get(id)!==job) continue
        pending.delete(id)
        found.push(...ready)
      }
      if (found.length) add(found)
    }
    busy = false
    schedule()
  }
  async function start() {
    const {steamRoot,epicRoot,roots:defaults} = await locations
    const steamDirs = await steamLibraries(steamRoot)
    for (const dir of steamDirs) watch(dir,'steam')
    watch(epicRoot,'epic')
    const drives = new Set(['C:\\','D:\\',...steamDirs.map(dir=>path.parse(dir).root)])
    for (const dir of [...roots,...defaults]) watch(dir,'local')
    for (const drive of drives) {
      for (const name of ['Games','My Games','GOG Games','Portable']) watch(path.join(drive,name),'local')
    }
  }
  start().catch(()=>{})
  return {
    pause(value) {
      paused = value
      if (paused) {
        clearTimeout(timer)
        timer = null
      } else schedule()
    },
    include(dir) { watch(dir,'local') },
    close() {
      closed = true
      clearTimeout(timer)
      pending.clear()
      for (const watcher of watchers.values()) watcher.close()
      watchers.clear()
    }
  }
}
module.exports = watchInstalls
