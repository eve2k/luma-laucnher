const {shell} = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const {spawn} = require('node:child_process')
const exec = require('node:util').promisify(require('node:child_process').execFile)
const {identify} = require('./discovery.cjs')

async function uninstallPlan(game) {
  if (/^\d+$/.test(game.steam)) {
    return {label:'Steam',open:()=>shell.openExternal(`steam://uninstall/${game.steam}`)}
  }
  if (game.epic) {
    return {label:'Epic Games',manual:true,open:()=>shell.openExternal('com.epicgames.launcher://library')}
  }
  const hoyo = identify(game.file)?.hoyo
  if (hoyo) {
    const launcher = path.resolve(path.dirname(game.file),'..','..','launcher.exe')
    const key = `HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${hoyo}_1_0_VYTpXlbWo8_production`
    const result = await exec(path.join(process.env.SystemRoot,'System32','reg.exe'),
      ['query',key,'/v','UninstallString'],{windowsHide:true}).catch(()=>null)
    const registered = result?.stdout.split('REG_SZ').pop().trim().replaceAll('"','').toLowerCase()
    const arg = `--uninstall_game=${hoyo}`
    if (registered === `${launcher} ${arg}`.toLowerCase() && fs.existsSync(launcher)) {
      return {label:`HoYoPlay · ${identify(game.file).title}`,open:()=>new Promise((resolve,reject)=>{
        const child = spawn(launcher,[arg],{cwd:path.dirname(launcher),stdio:'ignore',detached:true})
        child.once('error',reject)
        child.once('spawn',()=>{child.unref(); resolve()})
      })}
    }
  }
  if (path.basename(game.file).toLowerCase()==='azurpromiliajp.exe') {
    const launcher = path.resolve(path.dirname(game.file),'..','AZUPRO_JP_Gamelauncher','AZUPRO_JP_Gamelauncher.exe')
    if (fs.existsSync(launcher)) return {label:'Yostar',manual:true,open:async()=>{
      const error = await shell.openPath(launcher)
      if (error) throw new Error(error)
    }}
  }
  return {label:'Windows',manual:true,open:()=>shell.openExternal('ms-settings:appsfeatures')}
}
module.exports = {uninstallPlan}
