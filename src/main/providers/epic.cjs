const fs = require('node:fs/promises')
const path = require('node:path')
const {read,entries,key} = require('../services/files.cjs')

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
module.exports = epic
