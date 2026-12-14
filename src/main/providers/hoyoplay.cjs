async function hoyoArt(game,fetchData,normalize) {
  const result = await (await fetchData('https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api/getGames?launcher_id=VYTpXlbWo8&language=en-us')).json()
  const display = result.data.games.find(g => g.biz === game.hoyo || normalize(g.display.name)===normalize(game.title))?.display
  if (display) return {cover:display.thumbnail?.url,hero:display.background?.url,logo:display.logo?.url}
}
module.exports = hoyoArt
