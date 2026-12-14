// Resolve the publisher's current poster rather than pinning a versioned CDN file.
async function yostarArt(fetchData) {
  const page = await fetchData('https://azurpromilia.jp/')
  if (!page.ok) return
  const meta = (await page.text()).match(/<meta\b[^>]*property=["']og:image["'][^>]*>/i)?.[0]
  const poster = meta?.match(/\bcontent=["'](https:\/\/webusstatic\.yo-star\.com\/[^"']+)["']/i)?.[1]
  if (poster) return {cover:poster,hero:poster}
}
module.exports = yostarArt
