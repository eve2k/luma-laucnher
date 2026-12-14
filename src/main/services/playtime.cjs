const {shell} = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const exec = require('node:util').promisify(require('node:child_process').execFile)
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms))
const system = path.join(process.env.SystemRoot,'System32')
const {silverStart} = require('../providers/silver-palace.cjs')
const azurArg = '-start=azurpromilia_launcher'
function resolveShortcut(file) {
  return /\.lnk$/i.test(file) ? shell.readShortcutLink(file).target : file
}
function executable(game) {
  if (game.watch) return game.watch
  const file = resolveShortcut(game.file)
  if (path.basename(file).toLowerCase()==='silverpalaceclient.exe') {
    const client = path.join(path.dirname(file),'SilverPalace','Binaries','Win64','SilverPalaceClient-Win64-Shipping.exe')
    if (fs.existsSync(client)) return client
  }
  return file
}
function launchInfo(game) {
  if (game.steam || game.epic) return {viaLauncher:true}
  let automatic, quickStart
  if (path.basename(game.file).toLowerCase()==='azurpromiliajp.exe') {
    automatic = path.resolve(path.dirname(game.file),'..','AZUPRO_JP_Gamelauncher','AZUPRO_JP_Gamelauncher.exe')
    if (!game.direct && !game.launcher && !game.watch) {
      try {
        const config = JSON.parse(fs.readFileSync(path.join(path.dirname(game.file),'game-launcher-config.json'),'utf8'))
        if (config.tag==='AZUPRO_JP' && config.params?.length===1 && config.params[0]===azurArg)
          quickStart = 'azur'
      } catch { /* Older installs use the launcher. */ }
    }
  }
  if (path.basename(game.file).toLowerCase()==='silverpalaceclient.exe') {
    const launcher = path.resolve(path.dirname(game.file),'..','Launcher.exe')
    if (fs.existsSync(launcher) && path.basename(path.dirname(launcher)).toLowerCase()==='silverpalacelauncherglobal')
      automatic = launcher
    if (automatic && !game.direct && !game.launcher && !game.watch) quickStart = 'silver'
  }
  const launcher = game.direct || quickStart==='azur' ? null : game.launcher || automatic
  let processFile
  try { processFile = executable(game) } catch { processFile = game.file }
  return {
    target:launcher || game.file, processFile, automatic, quickStart,
    viaLauncher:!!(launcher || game.watch || /\.lnk$/i.test(game.file)),
    missingLauncher:!!launcher && !fs.existsSync(launcher)
  }
}
function validTargets(game) {
  const info = launchInfo(game)
  if (!info.viaLauncher || game.steam || game.epic || (!game.watch && !game.launcher)) return true
  const target = resolveShortcut(info.target)
  return path.basename(target).toLowerCase() !== path.basename(info.processFile).toLowerCase()
}
// Get-Process.Path can be empty even when Windows exposes the full path via CIM.
// Return the process id AND creation time so retries cannot target a reused id.
async function gameWindow(game,mode='probe',identity='') {
  const target = game.steam ? path.resolve(game.file) + path.sep : executable(game)
  const script = `
    $ErrorActionPreference = 'Stop'
    $target = [IO.Path]::GetFullPath($env:LUMA_CLOSE_TARGET)
    $sid = (Get-Process -Id $PID).SessionId
    $candidates = Get-CimInstance Win32_Process -Filter "SessionId = $sid" -Property ProcessId,ExecutablePath,CreationDate
    $windows = @(foreach ($item in $candidates) {
      $file = $item.ExecutablePath
      if ($file -and $file.Contains('~')) { $file = [IO.Path]::GetFullPath($file) }
      if (!$file -or !($file -eq $target -or ($target.EndsWith('\\') -and
          $file.StartsWith($target,[StringComparison]::OrdinalIgnoreCase)))) { continue }
      $p = Get-Process -Id $item.ProcessId -ErrorAction SilentlyContinue
      if ($p -and $p.MainWindowHandle -ne 0 -and $item.CreationDate) {
        [pscustomobject]@{ Process=$p; Key="$($p.Id):$($item.CreationDate.Ticks)" }
      }
    })
    if ($windows.Count -ne 1) { return }
    $window = $windows[0]
    if ($env:LUMA_EXPECTED -and $window.Key -ne $env:LUMA_EXPECTED) { return }
    switch ($env:LUMA_MODE) {
      'probe' { $window.Key }
      'close' {
        try { $null = $window.Process.CloseMainWindow() } catch { }
        $window.Key
      }
      'force' {
        if ($env:LUMA_EXPECTED) { $window.Process.Kill(); $window.Key }
      }
    }
  `
  const {stdout} = await exec(path.join(system,'WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',script],{
      env:{...process.env,LUMA_CLOSE_TARGET:target,LUMA_MODE:mode,LUMA_EXPECTED:identity}, windowsHide:true,timeout:10000
    })
  return stdout.trim()
}
async function stop(game,identity) {
  const key = await gameWindow(game,identity?'force':'close',identity)
  if (!key) return {status:'stopError'}
  // Don't report success just because the window accepted a close message.
  for (let i=0;i<8;i++) {
    await delay(500)
    if (!await running(game)) return {status:'closed'}
  }
  if (!identity && await gameWindow(game,'probe',key)) return {status:'stillRunning',key}
  return {status:'stopError'}
}
async function running(game) {
  if (game.steam) {
    try {
      const {stdout} = await exec(path.join(system,'reg.exe'),
        ['query',`HKCU\\Software\\Valve\\Steam\\Apps\\${game.steam}`,'/v','Running'],{windowsHide:true})
      return /REG_DWORD\s+0x1\b/i.test(stdout)
    } catch { return false }
  }
  const name = path.basename(executable(game)).toLowerCase()
  const {stdout} = await exec(path.join(system,'tasklist.exe'),['/fo','csv','/nh'],{windowsHide:true,timeout:8000})
  return stdout.toLowerCase().split(/\r?\n/).some(line=>line.startsWith(`"${name}",`))
}
async function launch(game,signal) {
  if (await running(game)) return
  if (game.steam && /^\d+$/.test(game.steam)) return shell.openExternal(`steam://rungameid/${game.steam}`)
  if (game.epic && /^[\w-]+$/.test(game.epic))
    return shell.openExternal(`com.epicgames.launcher://apps/${game.epic}?action=launch&silent=true`)
  const {target,quickStart} = launchInfo(game)
  if (quickStart==='azur') {
    await exec(path.join(system,'WindowsPowerShell','v1.0','powershell.exe'),
      ['-NoProfile','-NonInteractive','-Command',
        `Start-Process -FilePath $env:LUMA_GAME -WorkingDirectory (Split-Path -LiteralPath $env:LUMA_GAME) -ArgumentList '${azurArg}' -ErrorAction Stop`],
      {windowsHide:true,env:{...process.env,LUMA_GAME:target}})
    return
  }
  const error = await shell.openPath(target)
  if (error) throw new Error(error)
  // Leave manual Play available if the launcher is updating or its UI changed.
  if (quickStart==='silver') silverStart(target,signal).catch(()=>{})
}
async function track(game, checkpoint, stopped) {
  const launcher = launchInfo(game).viaLauncher
  const deadline = Date.now() + (launcher ? 15*60000 : executable(game)!==game.file ? 180000 : 45000)
  let started = 0, last = Date.now(), saved = 0, misses = 0, end = 0
  while (!stopped()) {
    await delay(started || launcher ? 3000 : 1200)
    if (stopped()) return
    const active = await running(game)
    if (stopped()) return
    const now = Date.now()
    if (active) {
      started ||= Math.round((last+now)/2)
      last = now
      misses = 0
      if (now-saved >= 60000) {
        checkpoint(started,now-started)
        saved = now
      }
    } else if (started) {
      if (++misses === 1) end = Math.round((last+now)/2)
      else {
        checkpoint(started,end-started)
        return
      }
    } else if (now >= deadline) throw new Error('timeout')
    else last = now
  }
}
module.exports = {launch,track,stop,running,gameWindow,launchInfo,validTargets}
