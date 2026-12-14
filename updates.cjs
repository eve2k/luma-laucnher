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
  if (!release.assets?.some(a=>a.name===file && a.state==='uploaded')) throw Error('Installer unavailable')
  return {version,url:`https://github.com/${repo}/releases/download/v${version}/${file}`}
}
module.exports = latest
