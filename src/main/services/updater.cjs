const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')
const {pipeline} = require('node:stream/promises')
const {Readable} = require('node:stream')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const {setTimeout:delay} = require('node:timers/promises')
const repo = 'eve2k/luma-laucnher'

async function latest(current) {
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`,{
    signal:AbortSignal.timeout(9000),headers:{'User-Agent':`Luma/${current}`}
  })
  if (response.status===404) return null // No published releases yet.
  if (!response.ok) throw Error('Release lookup failed')
  const release = await response.json()
  const version = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1]
  if (!version || release.prerelease || release.draft) return null
  const installed = current.split('.').map(Number)
  const parts = version.split('.').map(Number)
  const i = parts.findIndex((n,i)=>n!==installed[i])
  if (i<0 || parts[i]<installed[i]) return null
  const file = `Luma-Setup-${version}-x64.exe`
  const asset = release.assets?.find(a=>a.name===file && a.state==='uploaded')
  if (!/^sha256:[a-f0-9]{64}$/.test(asset?.digest) || !Number.isSafeInteger(asset.size) ||
      asset.size<=0 || asset.size>512*1024*1024) throw Error('Invalid release asset')
  return {version,size:asset.size,hash:asset.digest.slice(7),
    url:`https://github.com/${repo}/releases/download/v${version}/${file}`}
}

async function verified(file,release) {
  const stat = await fs.promises.lstat(file).catch(()=>null)
  if (!stat?.isFile() || stat.size!==release.size) return false
  const hash = createHash('sha256')
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')===release.hash
}

async function install(file) {
  const child = spawn(file,['/S','--updated','--force-run'],{
    detached:true,stdio:'ignore',cwd:path.dirname(file)
  })
  await once(child,'spawn')
  child.unref()
}

module.exports = function updater({current,profile,send,busy,restart}) {
  const dir = path.join(profile,'updates')
  const file = path.join(dir,'Luma-Setup.exe')
  const temp = file+'.part'
  let release, controller, pending
  let cleanup
  // NSIS may still hold the running installer open when it relaunches Luma.
  async function removeInstaller() {
    for (let attempt=0;attempt<10;attempt++) {
      try { return await fs.promises.unlink(file) }
      catch (error) {
        if (!['EPERM','EBUSY','EACCES'].includes(error.code)) return
        await delay(500)
      }
    }
  }
  let state = {phase:'idle'}
  function set(phase,received=0) {
    state = {phase,version:release?.version,size:release?.size,received}
    send(state)
    return state
  }
  async function check() {
    release = null
    set('checking')
    await cleanup
    release = await latest(current)
    await fs.promises.rm(temp,{force:true}).catch(()=>{})
    if (release && await verified(file,release)) return set('ready')
    await fs.promises.rm(file,{force:true}).catch(()=>{})
    return set(release?'available':'current')
  }
  async function download() {
    controller = new AbortController()
    const signal = AbortSignal.any([controller.signal,AbortSignal.timeout(30*60*1000)])
    set('downloading')
    try {
      await fs.promises.mkdir(dir,{recursive:true})
      const response = await fetch(release.url,{signal})
      if (!response.ok || !response.body) throw Error('Download failed')
      let received = 0, next = 0
      await pipeline(Readable.fromWeb(response.body,{signal}),async function* (source) {
        for await (const chunk of source) {
          received += chunk.length
          if (received>release.size) throw Error('Unexpected size')
          if (Date.now()>=next) {
            next = Date.now()+160
            set('downloading',received)
          }
          yield chunk
        }
      },fs.createWriteStream(temp,{flags:'wx'}),{signal})
      signal.throwIfAborted()
      set('verifying')
      if (!await verified(temp,release)) return set('invalid')
      await fs.promises.rename(temp,file)
      return set('ready')
    } catch {
      return set(controller.signal.aborted?'available':'downloadError')
    } finally {
      controller = null
      await fs.promises.rm(temp,{force:true}).catch(()=>{})
    }
  }
  async function run(action) {
    if (action==='check') return check()
    if (!release) return state
    if (action==='download' && ['available','invalid','downloadError'].includes(state.phase)) return download()
    if (action==='install' && ['ready','busy','installError'].includes(state.phase)) {
      if (busy()) return set('busy')
      set('verifying')
      if (!await verified(file,release)) return set('invalid')
      if (busy()) return set('busy')
      set('installing')
      await restart(file,install)
    }
    return state
  }
  return action=>{
    if (action==='cleanup' && state.phase==='idle') return cleanup ??= removeInstaller()
    if (action==='cancel' && state.phase==='downloading') controller.abort()
    if (action==='status' || action==='cancel') return state
    if (!pending) pending = run(action)
      .catch(()=>set(action==='install'?'installError':'checkError'))
      .finally(()=>{pending=null})
    return pending
  }
}
