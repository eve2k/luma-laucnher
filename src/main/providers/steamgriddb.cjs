// Optional personal key. Never send it to the renderer or the image CDN.
async function gridArt(game,normalize) {
  const key = process.env.STEAMGRIDDB_API_KEY
  if (!key) return {}
  async function request(endpoint) {
    const response = await fetch(`https://www.steamgriddb.com/api/v2/${endpoint}`,{
      headers:{Authorization:`Bearer ${key}`},redirect:'error',signal:AbortSignal.timeout(6500)
    })
    if (response.ok) return (await response.json()).data
  }
  const matches = await request(`search/autocomplete/${encodeURIComponent(game.title)}`)
  const exact = matches?.filter(item=>normalize(item.name)===normalize(game.title))
  if (exact?.length!==1 || !Number.isInteger(exact[0].id)) return {}
  const images = await request(`heroes/game/${exact[0].id}?nsfw=false&humor=false`)
  const url = images?.find(img=>!img.nsfw && !img.humor && /^https:\/\/cdn\d*\.steamgriddb\.com\//i.test(img.url))?.url
  return url ? {hero:url,cover:url} : {}
}
module.exports = gridArt
