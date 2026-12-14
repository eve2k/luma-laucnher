const { app, BrowserWindow, dialog, ipcMain } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
app.setAppUserModelId('io.github.eve2k.luma')

const {discover,merge,identify,key,folders,drives,locations} = require('./discover.cjs')
const watchInstalls = require('./discovery-watch.cjs')
const getCatalog = require('./discord.cjs').catalog(app.getPath('userData'))
const {loadArt,storeImage,discardImage} = require('./media.cjs')
const {launch,track,stop,running,gameWindow,launchInfo,validTargets} = require('./play.cjs')
const {uninstallPlan} = require('./uninstall.cjs')
const {pathToFileURL} = require('node:url')
const settings = path.join(app.getPath('userData'),'settings.json')
const store = path.join(app.getPath('userData'), 'games.json')
const firstLaunch = !fs.existsSync(settings) && !fs.existsSync(store)
const prefs = {language:'vi',roots:[],ignored:[],sound:false,volume:55,navSounds:true,actionSounds:true,noticeSounds:true,
  motion:true,logos:true,auto:!firstLaunch,welcome:firstLaunch,
  ...(fs.existsSync(settings) ? JSON.parse(fs.readFileSync(settings,'utf8')) : {})}
prefs.liveDiscovery ??= prefs.auto
const savePrefs = () => fs.writeFileSync(settings,JSON.stringify(prefs))
let session, scanning
const notify = message => {
  if (win && !win.isDestroyed()) win.webContents.send('refresh',message)
}

let win, games
function save(next) {
  fs.writeFileSync(store + '.tmp', JSON.stringify(next, null, 2))
  fs.renameSync(store + '.tmp', store)
  games = next
}

function list() {
  return games.map(game => ({
    ...game, ...launchInfo(game), installed:fs.existsSync(game.file),
    playing:session?.game.id === game.id,
    started:session?.game.id === game.id ? session.started : 0,
    playMs:session?.game.id === game.id ? session.base : game.playMs
  }))
}
const fetching = new Map()
function artwork(game) {
  if (fetching.has(game.id)) return fetching.get(game.id)
  const task = loadArt(game).then(images=>{
    const current = games.find(g=>g.id === game.id)
    if (!current) return false
    const updates = Object.entries(images).filter(([k])=> !current[k])
    if (!updates.length) return false
    save(games.map(g=>g === current ? {...g,...Object.fromEntries(updates)} : g))
    notify()
    return true
  }).catch(()=>false).finally(()=>fetching.delete(game.id))
  fetching.set(game.id,task)
  return task
}
let monitor, preview
function pauseDiscovery() {
  monitor?.pause(!!(session || scanning || preview))
}
function startDiscovery(sources) {
  monitor?.close()
  monitor = null
  if (!prefs.liveDiscovery || prefs.welcome) return
  monitor = watchInstalls({
    locations:sources || locations(),roots:prefs.roots,index:getCatalog.peek,
    add:found=>{
      try { importGames(found,true) }
      catch { notify({message:'scanError'}) }
    }
  })
  pauseDiscovery()
}
function scan(sources) {
  if (scanning) return scanning
  scanning = getCatalog().then(index=>discover(prefs.roots,{index,locations:sources})).then(importGames).finally(()=>{
    scanning = null
    pauseDiscovery()
  })
  pauseDiscovery()
  return scanning
}
function importGames(found,live=false) {
  const next = merge(games,found,prefs.ignored)
  const added = next.length - games.length
  if (live && !added) return 0
  if (added) save(next)
  notify(live ? {discovered:added===1 ? next.at(-1).title : added} : undefined)
  const missing = (live ? next.slice(-added) : next).filter(g=>!g.cover && (g.steam || g.epic || g.hoyo || g.local))
  async function worker() {
    while (missing.length && !session) await artwork(missing.shift())
  }
  worker()
  if (!live) worker()
  return added
}
ipcMain.handle('settings',(_,name,value)=>{
  if (name==='welcome' && prefs.welcome) {
    prefs.welcome = false
    for (const key of ['motion','logos','sound','auto','liveDiscovery']) {
      if (typeof value?.[key]==='boolean') prefs[key] = value[key]
    }
    savePrefs()
    startDiscovery()
  }
  if (name === 'language' && ['en','vi'].includes(value)) {
    prefs.language = value
    savePrefs()
  }
  if (name==='volume' && Number.isInteger(value) && value>=0 && value<=100) {
    prefs.volume = value
    savePrefs()
  }
  if (typeof value === 'boolean') {
    if (['motion','logos','sound','navSounds','actionSounds','noticeSounds','auto','liveDiscovery'].includes(name)) {
      prefs[name] = value
      savePrefs()
      if (name==='liveDiscovery') startDiscovery()
    }
    if (name === 'startup' && app.isPackaged) app.setLoginItemSettings({openAtLogin:value})
    if (name === 'fullscreen') win.setFullScreen(value)
  }
  return {language:prefs.language,motion:prefs.motion,logos:prefs.logos,sound:prefs.sound,auto:prefs.auto,welcome:prefs.welcome,
    volume:prefs.volume,navSounds:prefs.navSounds,actionSounds:prefs.actionSounds,noticeSounds:prefs.noticeSounds,
    liveDiscovery:prefs.liveDiscovery,fullscreen:win.isFullScreen(),startup:app.getLoginItemSettings().openAtLogin}
})
ipcMain.handle('scan',async (_,mode,options={})=>{
  if (mode==='drives') return drives()
  if (mode==='cancel') {
    preview?.controller.abort()
    preview = null
    pauseDiscovery()
    return
  }
  if (mode==='import') {
    if (!preview?.results || !Array.isArray(options.ids)) return
    const selected = new Set(options.ids)
    const chosen = preview.results.filter(g=>selected.has(g.id))
    const restored = new Set(chosen.map(g=>key(g.file)))
    prefs.ignored = prefs.ignored.filter(file=>!restored.has(file))
    if (preview.mode==='folder' && options.remember) {
      prefs.roots = [...new Set([...prefs.roots,...preview.roots])]
      for (const dir of preview.roots) monitor?.include(dir)
      // Respect deselected matches on subsequent startup scans.
      for (const g of preview.results) {
        if (!selected.has(g.id) && !prefs.ignored.includes(key(g.file))) prefs.ignored.push(key(g.file))
      }
    }
    savePrefs()
    const added = importGames(chosen.map(({uncertain,...game})=>game))
    preview = null
    pauseDiscovery()
    return added
  }
  if (!['quick','deep','folder'].includes(mode)) return
  preview?.controller.abort()
  const job = preview = {mode,controller:new AbortController()}
  pauseDiscovery()
  const {signal} = job.controller
  let count = 0, last = 0
  const progress = dir=>{
    count++
    if (Date.now()-last<150 || signal.aborted) return
    last = Date.now()
    notify({scanProgress:{count,dir}})
  }
  try {
    if (mode==='folder') {
      const {filePaths} = await dialog.showOpenDialog(win,{properties:['openDirectory','multiSelections']})
      job.roots = filePaths
    } else if (mode==='deep') {
      job.roots = (await drives()).filter(root=>options.drives?.includes(root))
    }
    if (job.roots && !job.roots.length) return null
    if (scanning) await scanning
    signal.throwIfAborted()
    const index = await getCatalog()
    signal.throwIfAborted()
    const scanOptions = {mode,signal,progress,index}
    const found = mode==='quick' ? await discover(prefs.roots,scanOptions) : await folders(job.roots,true,scanOptions)
    signal.throwIfAborted()
    // Manual scans can recover removed games; startup scans still honor ignored paths.
    const removed = new Set(prefs.ignored)
    job.results = merge(games,found,[]).slice(games.length)
      .sort((a,b)=>Number(!!a.uncertain)-Number(!!b.uncertain))
    return job.results.map(g=>({id:g.id,title:g.title,file:g.file,uncertain:g.uncertain,
      removed:removed.has(key(g.file)),
      source:g.steam?'Steam':g.epic?'Epic Games':g.hoyo?'HoYoPlay':g.discordId?'Discord':g.engine || 'Local'}))
  } catch (error) {
    if (!signal.aborted) throw error
    return null
  }
})

async function play(game,resume=false) {
  if (session) return false
  const current = {game,base:game.playMs||0,started:0,automation:new AbortController()}
  session = current
  pauseDiscovery()
  try { if (!resume) await launch(game,current.automation.signal) }
  catch (error) { session = null; pauseDiscovery(); throw error }
  if (resume) notify()
  const checkpoint = (started,elapsed) => {
    const first = !current.started
    current.started = started
    saveTime(current,elapsed)
    if (first) {
      current.automation.abort()
      notify()
      if (!resume && !win.isFocused() && !win.isMinimized()) {
        // Let the library slide out before the renderer releases its artwork.
        setTimeout(()=>{
          if (session===current && !win.isDestroyed() && !win.isFocused() && !win.isMinimized()) win.minimize()
        },prefs.motion ? 460 : 0)
      }
    }
  }
  track(game,checkpoint,()=>session !== current).then(()=>finish(current),()=>
    finish(current,'trackError'))
  return true
}
async function resumeLastGame() {
  const last = games.filter(g=>g.lastPlayed && !g.hidden).sort((a,b)=>b.lastPlayed-a.lastPlayed)[0]
  if (!last || session || !await running(last) || !await gameWindow(last)) return
  if (!session && games.includes(last)) await play(last,true)
}
async function stopSession(game,token) {
  const current = session
  if (!current || current.game.id!==game.id || current.stopping) return 'stopError'
  if (token && token!==current.force?.token) return 'stopError'
  const expected = token ? current.force.key : undefined
  current.force = null
  current.stopping = true
  try {
    const result = await stop(current.game,expected)
    if (current!==session) return
    if (result.status==='closed') {
      if (current.started) saveTime(current,Date.now()-current.started)
      finish(current)
    } else if (result.status==='stillRunning') {
      current.force = {key:result.key,token:randomUUID()}
      return {token:current.force.token}
    } else return result.status
  } finally { current.stopping = false }
}
function saveTime({game,base,started},elapsed) {
  save(games.map(g=>g.id === game.id ?
    {...g,lastPlayed:started,playMs:base+Math.max(0,elapsed)} : g))
}
app.on('before-quit',()=>{
  monitor?.close()
  preview?.controller.abort()
  session?.automation.abort()
  if (session?.started) saveTime(session,Date.now()-session.started)
})
function finish(current,message) {
  current.automation.abort()
  if (session !== current || win.isDestroyed()) return
  session = null
  pauseDiscovery()
  if (win.isMinimized()) win.restore()
  win.focus()
  notify({id:current.game.id,message})
}

let pending
async function confirmAction(game,action,token) {
  if (!token) {
    if (action==='uninstall' && await running(game)) return 'closeFirst'
    const plan = action==='uninstall' ? await uninstallPlan(game) : null
    pending = {game,action,plan,token:randomUUID()}
    return {token:pending.token,manual:plan?.manual,label:plan?.label}
  }
  if (!pending || pending.token!==token || pending.game.id!==game.id || pending.action!==action) return 'fileError'
  const {plan} = pending
  pending = null
  if (plan) {
    if (await running(game) || session?.game.id===game.id) return 'closeFirst'
    await plan.open()
    win.once('focus',()=>notify())
    return
  }
  prefs.ignored.push(key(game.file))
  savePrefs()
  save(games.filter(g=>g.id!==game.id))
  for (const kind of ['cover','hero','logo']) discardImage(game[kind])
}

async function choose(extensions) {
  const result = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'noResolveAliases'], filters: [{ name: 'Luma', extensions }]
  })
  const file = result.filePaths[0]
  if (file && extensions.includes(path.extname(file).slice(1).toLowerCase())) return file
}

ipcMain.handle('list', list)
ipcMain.handle('add', async () => {
  const file = await choose(['exe', 'lnk'])
  if (!file) return
  const existing = games.find(g => g.file.toLowerCase() === file.toLowerCase())
  if (existing) return existing.id
  const game = { id: randomUUID(), file, title: path.parse(file).name, ...identify(file) }
  save([...games, game])
  if (!game.cover) artwork(game)
  return game.id
})
ipcMain.handle('game', async (_, action, id, value) => {
  const game = games.find(g => g.id === id)
  if (!game) return
  const launchActions = ['launcher','direct','autoLaunch','watch','resetWatch']
  if (session?.game.id===id && ['uninstall','remove','hidden',...launchActions].includes(action)) return 'closeFirst'
  const update = changes => save(games.map(g => g.id === id ? {...g, ...changes} : g))
  if (launchActions.includes(action)) {
    if (game.steam || game.epic) return 'fileError'
    let changes
    if (action==='launcher' || action==='watch') {
      const file = await choose(action==='launcher'?['exe','lnk']:['exe'])
      if (!file) return
      changes = action==='launcher' ? {launcher:file,direct:false} : {watch:file}
    } else if (action==='resetWatch') changes = {watch:null}
    else changes = {launcher:null,direct:action==='direct'}
    if (!validTargets({...game,...changes})) return 'sameLauncher'
    update(changes)
    return
  }
  switch (action) {
    case 'play': return play(game)
    case 'cancelWait':
      if (session?.game.id===id && !session.started && launchInfo(session.game).viaLauncher) {
        session.automation.abort()
        session = null
        pauseDiscovery()
        notify()
        return true
      }
      return false
    case 'stop': return stopSession(game,value)
    case 'cancelConfirmation':
      if (session?.force?.token===value && session?.game.id===id) session.force=null
      if (pending?.token===value) pending = null
      return
    case 'remove': case 'uninstall': return confirmAction(game,action,value)
    case 'art': return artwork(game)
    case 'syncArt':
      if (typeof value==='boolean') update({syncArt:value})
      break
    case 'hidden': update({hidden:!game.hidden}); break
    case 'collection': if (typeof value==='string') update({collection:value.trim().slice(0,32)}); break
    case 'video': {
      const file = await choose(['mp4','webm'])
      if (file) update({video:pathToFileURL(file).href})
      break
    }
    case 'clearVideo': update({video:null}); break
    case 'favorite': update({favorite: !game.favorite}); break
    case 'rename':
      if (typeof value === 'string' && value.trim()) update({title: value.trim().slice(0, 64)})
      break
    case 'cover': case 'hero': case 'logo': {
      const url = await storeImage(value)
      const current = games.find(g=>g.id===id)
      if (!current) { discardImage(url); return }
      const first = action!=='logo' && !current.cover && !current.hero
      const both = action!=='logo' && (first || current.syncArt)
      const changes = both ? {cover:url,hero:url} : {[action]:url}
      // Older entries used the cover as their implicit background.
      if (!both && action==='cover' && !current.hero && current.cover) changes.hero = current.cover
      const next = {...current,...changes}
      try { update(changes) }
      catch (error) { discardImage(url); throw error }
      for (const old of new Set([current.cover,current.hero,current.logo])) {
        if (old && ![next.cover,next.hero,next.logo].includes(old)) discardImage(old)
      }
      return first && !current.syncArt ? 'firstArtSaved' : both ? 'bothSaved' : 'imageSaved'
    }
  }
})

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { win?.restore(); win?.focus() })
  app.whenReady().then(() => {
    games = fs.existsSync(store) ? JSON.parse(fs.readFileSync(store,'utf8')) : []
    games = games.map(g=>({...identify(g.file),...g}))
    win = new BrowserWindow({
      icon:path.join(__dirname,'build','icon.ico'),
      width: 1280, height: 800, minWidth: 850, minHeight: 590,
      backgroundColor: '#080b12', titleBarStyle: 'hidden',
      titleBarOverlay: {color: '#00000000', symbolColor: '#ffffff', height: 40},
      webPreferences: {preload: path.join(__dirname, 'preload.cjs'), sandbox: true}
    })
    win.removeMenu()
    win.on('minimize',()=>notify({minimized:true}))
    win.on('restore',()=>notify({minimized:false}))
    win.webContents.setWindowOpenHandler(() => ({action:'deny'}))
    win.webContents.on('will-navigate', e => e.preventDefault())
    win.loadFile('index.html')
    resumeLastGame().catch(()=>{}).then(()=>{
      if (win.isDestroyed() || prefs.welcome || (!prefs.auto && !prefs.liveDiscovery)) return
      const sources = locations()
      startDiscovery(sources)
      if (prefs.auto && !session) scan(sources).catch(()=>notify({message:'scanError'}))
    })
  })
}
