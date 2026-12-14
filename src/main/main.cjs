const { app, BrowserWindow, dialog, ipcMain, Tray, Menu, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
app.setAppUserModelId('io.github.eve2k.luma')
app.disableHardwareAcceleration()

const {discover,merge,identify,folders,drives,locations} = require('./services/discovery.cjs')
const {key} = require('./services/files.cjs')
const watchInstalls = require('./services/watcher.cjs')
const getCatalog = require('./providers/discord.cjs').catalog(app.getPath('userData'))
const {loadArt,storeImage,discardImage,needsArt} = require('./services/artwork.cjs')
const {launch,track,stop,running,gameWindow,launchInfo,validTargets} = require('./services/playtime.cjs')
const {uninstallPlan} = require('./services/uninstall.cjs')
const {pathToFileURL,fileURLToPath} = require('node:url')
const settings = path.join(app.getPath('userData'),'settings.json')
const store = path.join(app.getPath('userData'), 'games.json')
const firstLaunch = !fs.existsSync(settings) && !fs.existsSync(store)
const prefs = {language:'vi',roots:[],ignored:[],sound:false,navSounds:true,actionSounds:true,noticeSounds:true,
  motion:true,logos:true,auto:!firstLaunch,welcome:firstLaunch,
  ...(fs.existsSync(settings) ? JSON.parse(fs.readFileSync(settings,'utf8')) : {})}
prefs.liveDiscovery ??= prefs.auto
if (!['tray','exit'].includes(prefs.closeMode)) prefs.closeMode = 'ask'
delete prefs.volume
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

// These bare names were shipped up to 0.1.3. Never strip user file URLs.
const retiredImages = new Set(['Zenless.jpg','Zenless.png','Teyvat.jpg','Teyvat.png','Azur.jpg'])
async function migrateImages() {
  const files = new Map()
  let changed = false
  const next = games.map(g=>({...g}))
  try {
    for (const game of next) for (const field of ['cover','hero','logo']) {
      const data = game[field]
      if (retiredImages.has(data)) {
        delete game[field]
        changed = true
        continue
      }
      if (!data?.startsWith('data:image/') || !data.includes(';base64,')) continue
      const key = game.id+data
      if (!files.has(key)) files.set(key,await storeImage(Buffer.from(data.split(',')[1],'base64')))
      game[field] = files.get(key)
    }
    if (changed || files.size) save(next)
  } catch {
    for (const file of files.values()) discardImage(file)
  }
}

function restoreGame(record) {
  const game = {...identify(record.file),...record}
  if (path.basename(game.file).toLowerCase()==='silverpalaceclient.exe') {
    if (/^silver\s*palace\s*client$/i.test(game.title)) game.title = 'Silver Palace'
  }
  for (const field of ['cover','hero','logo','badge','localIcon']) {
    const url = game[field]
    if (url?.startsWith('file:') && url.includes(`/${game.id}-`) && !fs.existsSync(fileURLToPath(url)))
      delete game[field]
  }
  return game
}

function list() {
  return games.map(game => ({
    ...game, ...launchInfo(game), badge:game.badge || game.localIcon, installed:fs.existsSync(game.file),
    playing:session?.game.id === game.id,
    started:session?.game.id === game.id ? session.started : 0,
    playMs:session?.game.id === game.id ? session.base : game.playMs
  }))
}
const fetching = new Map()
function artwork(game,manual=false) {
  if (fetching.has(game.id)) return fetching.get(game.id)
  const task = loadArt(game,getCatalog.image,manual).then(images=>{
    const current = games.find(g=>g.id === game.id)
    if (!current || current.title!==game.title) return false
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
  queueImages(live ? next.slice(-added) : next)
  return added
}
const imageQueue = new Set()
let loadingImages = false
function queueImages(entries) {
  for (const g of entries) {
    if (needsArt(g) && fs.existsSync(g.file)) imageQueue.add(g.id)
  }
  drainImages()
}
async function drainImages() {
  if (loadingImages || session || quitting || win.isDestroyed()) return
  loadingImages = true
  try {
    for (const id of imageQueue) {
      if (session || quitting || win.isDestroyed()) break
      imageQueue.delete(id)
      const game = games.find(g=>g.id===id)
      if (game) await artwork(game)
    }
  } finally { loadingImages = false }
}
ipcMain.handle('translations',()=>({
  en:require('../renderer/locales/en.json'),
  vi:require('../renderer/locales/vi.json')
}))
ipcMain.handle('settings',(_,name,value)=>{
  if (name==='closeMode' && ['ask','tray','exit'].includes(value)) {
    prefs.closeMode = value
    savePrefs()
  }
  if (name==='welcome' && prefs.welcome) {
    prefs.welcome = false
    for (const key of ['motion','logos','sound','auto','liveDiscovery']) {
      if (typeof value?.[key]==='boolean') prefs[key] = value[key]
    }
    savePrefs()
    startDiscovery()
    setTimeout(autoCheck,4000).unref()
  }
  if (name === 'language' && ['en','vi'].includes(value)) {
    prefs.language = value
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
    version:app.getVersion(),closeMode:prefs.closeMode,navSounds:prefs.navSounds,actionSounds:prefs.actionSounds,noticeSounds:prefs.noticeSounds,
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
  catch (error) { session = null; pauseDiscovery(); drainImages(); throw error }
  if (resume) notify()
  const checkpoint = (started,elapsed) => {
    const first = !current.started
    current.started = started
    saveTime(current,elapsed)
    if (first) {
      current.automation.abort()
      notify()
      if (!resume && !win.isDestroyed()) {
        current.sleepOnBlur = true
        scheduleSleep()
        // Some games open behind the launcher without sending a blur event.
        setTimeout(()=>{
          if (session===current && current.sleepOnBlur && !prompting && !current.stopping && !current.force)
            toTray(true)
        },1800).unref()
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
  quitting = true
  monitor?.close()
  preview?.controller.abort()
  session?.automation.abort()
  if (session?.started) saveTime(session,Date.now()-session.started)
})
function finish(current,message) {
  current.automation.abort()
  if (session !== current || quitting) return
  session = null
  pauseDiscovery()
  if (win.isDestroyed() && !autoReturn) return
  showLibrary()
  drainImages()
  const send = ()=>notify({id:current.game.id,message})
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load',send)
  else send()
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
  queueImages([game])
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
        drainImages()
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
    case 'art': return artwork(game,true)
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

let tray, autoReturn, quitting, prompting, sleepTimer, windowState
const text = (vi,en)=>prefs.language==='vi' ? vi : en
const icon = path.join(__dirname,'../../assets/branding/icon.ico')
let checking, announced
async function checkUpdates(manual=false) {
  if (checking || prompting || win.isDestroyed()) return
  if (!manual && (session || prefs.welcome || !win.isVisible() || win.isMinimized())) return
  checking = true
  const owner = win
  try {
    const update = await require('./services/updater.cjs')(app.getVersion())
    if (owner.isDestroyed() || prompting || quitting || (!manual && (session || !owner.isFocused()))) return
    if (!update) {
      if (manual) await dialog.showMessageBox(owner,{message:text('Bạn đang dùng bản Luma mới nhất.','Luma is up to date.')})
      return
    }
    if (!manual && announced===update.version) return
    announced = update.version
    const {response} = await dialog.showMessageBox(owner,{
      title:'Luma',type:'info',message:text(`Đã có Luma ${update.version}`,`Luma ${update.version} is available`),
      detail:text('Tải bộ cài từ GitHub, thoát Luma rồi chạy bộ cài để cập nhật. Thư viện của bạn sẽ được giữ lại.',
        'Download from GitHub, exit Luma and run the installer. Your library will be kept.'),
      buttons:[text('Tải bản cập nhật','Download update'),text('Để sau','Later')],cancelId:1
    })
    if (response===0) await shell.openExternal(update.url)
  } catch {
    if (manual && !owner.isDestroyed()) await dialog.showMessageBox(owner,{
      message:text('Không thể kiểm tra cập nhật. Hãy thử lại sau.','Could not check for updates. Try again later.')})
  } finally { checking = false }
}
ipcMain.handle('updates',()=>checkUpdates(true))
let nextCheck = 0
function autoCheck() {
  if (!app.isPackaged || Date.now()<nextCheck || prefs.welcome || session || win.isDestroyed() || !win.isFocused()) return
  nextCheck = Date.now()+6*3600000
  checkUpdates()
}
function toTray(automatic) {
  if (quitting || win.isDestroyed()) return
  if (session) session.sleepOnBlur = false
  tray = new Tray(icon)
  tray.setToolTip('Luma')
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:text('Mở Luma','Open Luma'),click:showLibrary},
    {label:text('Thoát Luma','Exit Launcher'),click:()=>app.quit()}
  ]))
  tray.on('click',showLibrary)
  autoReturn = automatic
  windowState = {...win.getNormalBounds(),fullscreen:win.isFullScreen(),maximized:win.isMaximized()}
  preview?.controller.abort()
  preview = null
  pauseDiscovery()
  win.destroy()
}
function scheduleSleep() {
  clearTimeout(sleepTimer)
  if (!session?.started || prompting || win.isDestroyed() || (!session.sleepOnBlur && !win.isMinimized())) return
  sleepTimer = setTimeout(()=>{
    if (session?.started && !prompting && !win.isDestroyed() && (win.isMinimized() || !win.isFocused())) toTray(true)
  },600)
}
function closeLibrary(event) {
  if (quitting) return
  event.preventDefault()
  if (prefs.closeMode==='exit' || win.webContents.isCrashed() || win.webContents.isLoadingMainFrame()) return app.quit()
  if (prefs.closeMode==='tray') return toTray(false)
  if (win.isMinimized()) win.restore()
  win.focus()
  prompting = true
  notify({askClose:true})
}
ipcMain.on('close-choice',(event,action,remember)=>{
  if (!prompting || win.isDestroyed() || event.sender!==win.webContents) return
  prompting = false
  if (!['tray','exit'].includes(action)) return
  if (remember===true) {
    prefs.closeMode = action
    savePrefs()
  }
  if (action==='tray') toTray(false)
  else app.quit()
})
function showLibrary() {
  if (quitting || !app.isReady()) return
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    return
  }
  tray?.destroy()
  tray = null
  if (session) session.sleepOnBlur = false
  autoReturn = false
  win = new BrowserWindow({
    icon,
    width: 1280, height: 800, minWidth: 850, minHeight: 590,
    ...windowState,
    backgroundColor: '#080b12', titleBarStyle: 'hidden',
    titleBarOverlay: {color: '#00000000', symbolColor: '#ffffff', height: 40},
    webPreferences: {preload: path.join(__dirname, 'preload.cjs'), sandbox: true}
  })
  win.removeMenu()
  if (windowState?.maximized) win.maximize()
  win.on('close',closeLibrary)
  win.on('focus',()=>setTimeout(autoCheck,4000).unref())
  win.on('blur',scheduleSleep)
  win.on('minimize',()=>{notify({minimized:true}); scheduleSleep()})
  win.on('restore',()=>notify({minimized:false}))
  win.webContents.setWindowOpenHandler(() => ({action:'deny'}))
  win.webContents.on('will-navigate', e => e.preventDefault())
  win.loadFile(path.join(__dirname,'../renderer/index.html'))
  drainImages()
}
app.on('window-all-closed',()=>{ if (!tray) app.quit() })
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance',showLibrary)
  app.whenReady().then(async () => {
    games = fs.existsSync(store) ? JSON.parse(fs.readFileSync(store,'utf8')) : []
    games = games.map(restoreGame)
    await migrateImages()
    showLibrary()
    setInterval(autoCheck,6*3600000).unref()
    resumeLastGame().catch(()=>{}).then(()=>{
      if (prefs.welcome) return
      if (!prefs.auto || session) queueImages(games)
      if (!prefs.auto && !prefs.liveDiscovery) return
      const sources = locations()
      startDiscovery(sources)
      if (prefs.auto && !session) scan(sources).catch(()=>{queueImages(games); notify({message:'scanError'})})
    })
  })
}
