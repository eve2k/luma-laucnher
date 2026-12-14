const fs = require('node:fs/promises')
const path = require('node:path')
const exec = require('node:util').promisify(require('node:child_process').execFile)
const {randomUUID} = require('node:crypto')
const {matchGame} = require('./discord.cjs')
const system = path.join(process.env.SystemRoot, 'System32')
const known = [
  ['SilverPalaceClient.exe','Silver Palace'],
  ['ZenlessZoneZero.exe','Zenless Zone Zero','Zenless.jpg','Zenless.png','nap_global'],
  ['AzurPromiliaJP.exe','Azur Promilia','Azur.jpg'],
  ['AzurPromilia.exe','Azur Promilia','Azur.jpg'],
  ['GenshinImpact.exe','Genshin Impact','Teyvat.jpg','Teyvat.png','hk4e_global'],
  ['StarRail.exe','Honkai: Star Rail',null,null,'hkrpg_global'],
  ['PetitPlanet.exe','Petit Planet',null,null,'hyg_global'],
  ['BH3.exe','Honkai Impact 3rd',null,null,'bh3_global'],
  ['Wuthering Waves.exe','Wuthering Waves'],
  ['Endfield.exe','Arknights: Endfield']
]
function identify(file) {
  const match = known.find(([exe]) => exe.toLowerCase() === path.basename(file).toLowerCase())
  if (!match) return
  const [,title,cover,logo,hoyo] = match
  return {title, cover, logo, hoyo, file}
}
const key = file => path.resolve(file).toLowerCase()
const read = file => fs.readFile(file,'utf8').catch(() => '')
const entries = dir => fs.readdir(dir,{withFileTypes:true}).catch(() => [])
async function registry(branch,...args) {
  try {
    const {stdout} = await exec(path.join(system,'reg.exe'),['query',branch,...args],{windowsHide:true})
    return Array.from(stdout.matchAll(/REG_SZ\s+([A-Za-z]:[\\/].+)/g), m => m[1].trim())
  } catch { return [] }
}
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
async function epic(dir,only) {
  const found = []
  for (const entry of only ? [{name:only}] : await entries(dir)) {
    if (!entry.name.endsWith('.item')) continue
    try {
      const m = JSON.parse(await read(path.join(dir,entry.name)))
      if (m.bIsIncompleteInstall || m.bIsApplication === false || !m.DisplayName ||
          !m.InstallLocation || !/\.exe$/i.test(m.LaunchExecutable)) continue
      const file = path.resolve(m.InstallLocation,m.LaunchExecutable)
      if (!key(file).startsWith(key(m.InstallLocation)+'\\')) continue
      if ((await fs.stat(file)).isFile()) found.push({file,title:m.DisplayName,epic:m.AppName})
    } catch { /* Incomplete launcher manifests are common during updates. */ }
  }
  return found
}
const auxiliary = /unins|crash|redist|setup|helper|installer|reporter|anticheat|prereq|updater|dedicatedserver|launcher|dxweb|benchmark|configurator|patcher|^install|^vc_redist|^unitybug|^eac_|^ue4editor|^python|^(?:update|oalinst|dotnet)\.exe$/i
const skip = /^(?:windows|windowsapps|system volume information|\$.*|recovery|programdata|appdata|node_modules|\.git|logs|cache|temp|_?commonredist|redist|engine|.*_Data|__pycache__|directx|easyanticheat|vcredist)$/i
const clean = s=>s.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
function engineGame(dir,files,review,index,detectEngine) {
  const names = new Set(files.map(f=>f.name.toLowerCase()))
  const candidates = files.filter(f=>f.isFile() && /\.exe$/i.test(f.name) && !auxiliary.test(f.name))
  if (!candidates.length) return
  const folder = path.basename(dir)
  const scored = candidates.map(file=>{
    const name = path.parse(file.name).name, base = name.toLowerCase()
    const exact = clean(folder)===clean(name)
    const discord = matchGame(index,dir,file.name)
    let engine
    if (names.has(base+'_data')) engine='Unity'
    else if (names.has(base+'.pck')) engine='Godot'
    else if (/-win(?:32|64)-shipping$/i.test(name) && /[\\/]Binaries[\\/]Win(?:32|64)$/i.test(dir)) engine='Unreal Engine'
    else if (/^(game|rpg_rt)$/i.test(name) && (names.has('www') || names.has('rpg_rt.ini') || names.has('game.ini') || names.has('js') && names.has('package.json'))) engine='RPG Maker'
    else if (names.has('renpy') && names.has('game')) engine="Ren'Py"
    else if (names.has('data.win')) engine='GameMaker'
    else if (names.has('engine')) engine='Unreal Engine'
    else if (names.has('unityplayer.dll')) engine='Unity'
    else if (names.has('steam_api64.dll') || names.has('steam_api.dll')) engine='Local'
    const score = (engine ? 10 : 0) + (exact ? 3 : 0) + (names.has(base+'_data') || names.has(base+'.pck') ? 5 : 0)
      + (discord ? 1+discord.score : 0)
    return {file,name,engine,score,discord,exact}
  }).sort((a,b)=>b.score-a.score)
  const best = scored[0]
  const discord = best.discord
  if (!detectEngine && !discord) return
  // A bare filename could also be a stub. Require corroboration before preselecting.
  const confirmed = discord && discord.score>0 && files.some(f=>f.isDirectory() || /\.(dll|pak|dat|bin|archive)$/i.test(f.name))
  const uncertain = (!best.engine && !confirmed) || best.score===scored[1]?.score
  if (uncertain && !review) return
  if (!best.engine && !discord) {
    const gameFolder = /[\\/](?:games?|portable|my games|gog games|downloads|steamapps|epic games)(?:[\\/]|$)/i.test(dir)
    if (review==='deep' && !gameFolder && (!best.exact || /[\\/]Program Files(?: \(x86\))?[\\/]/i.test(dir))) return
    if (!best.exact && (candidates.length!==1 || review!=='folder' && !gameFolder)) return
  }
  const base = best.name.replace(/-win(?:32|64)-shipping$/i,'')
  const title = folder && (/^(game|rpg_rt|start|play)$/i.test(base) || clean(folder)===clean(base) ||
    clean(folder).startsWith(clean(base)) && /\b(?:episode|chapter|part)\s*\d+/i.test(folder)) ? folder : base
  const display = discord?.title || title.replace(/[_-]+/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2')
  return {file:path.join(dir,best.file.name),title:display,local:true,engine:best.engine,uncertain,discordId:discord?.discordId}
}
async function folders(roots,detectEngine=false,options={}) {
  const {mode,signal,progress} = options
  const deep = mode==='deep' || mode==='folder'
  const queue = roots.map(dir => [dir,0]), visited = new Set(), found = []
  while (queue.length) {
    signal?.throwIfAborted()
    const [dir,level] = queue.pop()
    if (!deep && visited.size >= (options.limit ?? 1500)) break
    if (visited.has(key(dir))) continue
    visited.add(key(dir))
    const files = await entries(dir)
    progress?.(dir)
    const matches = files.filter(e => e.isFile() && /\.exe$/i.test(e.name))
      .map(e => identify(path.join(dir,e.name))).filter(Boolean)
    if (!matches.length && (detectEngine || options.index)) {
      const game = engineGame(dir,files,mode,options.index,detectEngine)
      if (game) matches.push(game)
    }
    found.push(...matches)
    if (matches.some(g=>!g.uncertain) || (!deep && level >= (options.depth ?? 3))) continue
    for (const e of files) {
      if (e.isDirectory() && !e.isSymbolicLink() && !skip.test(e.name))
        queue.push([path.join(dir,e.name),level+1])
    }
  }
  return found
}
async function silverFolders() {
  const binding = await read(path.join(process.env.APPDATA,'SilverPalaceLauncherGlobal','game_install_binding.conf.dat'))
  // The launcher appends a checksum after the JSON line.
  try {
    const rows = JSON.parse(binding.split(/\r?\n/,1)[0])
    return rows.map(row=>row.SilverPalacerPath || row.SilverPalacePath)
      .filter(dir=>typeof dir==='string' && /^[a-z]:[\\/]/i.test(dir))
  } catch { return [] }
}
async function locations() {
  const [steamPath,hoyo] = await Promise.all([
    registry('HKCU\\Software\\Valve\\Steam','/v','SteamPath'),
    registry('HKCU\\Software\\Cognosphere\\HYP','/s','/f','GameInstallPath')
  ])
  const roots = [...hoyo]
  for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)) {
    roots.push(path.join(base,'HoYoPlay','games'),path.join(base,'YostarGames'),
      path.join(base,'SilverPalaceLauncherGlobal','Silver Palace'))
  }
  const drive = path.parse(process.env.SystemRoot).root
  roots.push(path.join(drive,'Games'),path.join(drive,'YostarGames'))
  roots.push(...await silverFolders())
  return {roots,steamRoot:steamPath[0] || path.join(process.env['ProgramFiles(x86)'] || process.env.ProgramFiles,'Steam'),
    epicRoot:path.join(process.env.ProgramData,'Epic','EpicGamesLauncher','Data','Manifests')}
}
async function discover(extra,options={}) {
  const {roots,steamRoot,epicRoot} = await (options.locations || locations())
  if (options.mode==='quick') {
    for (const root of await drives()) {
      for (const name of ['Games','My Games','GOG Games','Portable']) roots.push(path.join(root,name))
    }
  }
  return (await Promise.all([
    steam(steamRoot),epic(epicRoot),
    folders(roots,!!options.mode,options),folders(extra,true,options)
  ])).flat()
}
async function drives() {
  const {stdout} = await exec(path.join(system,'WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',
      '[IO.DriveInfo]::GetDrives() | Where-Object { $_.IsReady -and $_.DriveType -in "Fixed","Removable" } | ForEach-Object { $_.Name }'],
    {windowsHide:true,timeout:8000})
  return stdout.split(/\r?\n/).filter(s=>/^[a-z]:\\$/i.test(s))
}
function merge(current, found, ignored) {
  const next = [...current]
  const seen = new Set([...current.map(g=>key(g.file)),...ignored])
  for (const game of found) {
    if (seen.has(key(game.file))) continue
    if (game.steam && next.some(g=>g.steam === game.steam || key(g.file).startsWith(key(game.file)+'\\'))) continue
    if (next.some(g=>g.steam && key(game.file).startsWith(key(g.file)+'\\'))) continue
    seen.add(key(game.file))
    next.push({...game,id:randomUUID()})
  }
  return next
}
module.exports = {discover,merge,identify,key,steam,epic,folders,drives,locations,steamLibraries,steamManifest}
