const $ = selector => document.querySelector(selector)
const icons = {
  tray:'M5 3h14l3 12v5H2v-5zm-3 12h6l2 2h4l2-2h6M12 6v7m-3-3 3 3 3-3',
  power:'M12 2v10M6 5a9 9 0 1 0 12 0',
  speaker:'M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14',
  cross:'M6 6l12 12M18 6 6 18',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.1',
  error:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 7v6m0 4v.1',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  picture:'M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1M3 17l6-6 4 4 3-3 5 5M16 8h.1',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  stop:'M5 5H19V19H5Z',
  display:'M4 3h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V5q0-2 2-2M12 17v4m-5 0h10',
  library:'M4 4v16M9 4v16M14 5l6 15',
  pad:'M8 6h8q4 0 5 5l1 6q0 5-6-1H8q-6 6-6 1l1-6q1-5 5-5M6 11h4m-2-2v4m7-1h.1m2-2h.1',
  check:'M4 12l5 5L20 6',
  settings:'M3 6h5m4 0h9M3 18h10m4 0h4M12 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  left:'M15 5l-7 7 7 7', right:'M9 5l7 7-7 7', plus:'M12 4v16M4 12h16',
  play:'M5 3q0-1 1 0l14 8q2 1 0 2L6 21q-1 1-1 0Z',
  search:'M17 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 16l6 6',
  heart:'M12 21 3.5 12.5C-2 5 7 0 12 6 17 0 26 5 20.5 12.5Z',
  more:'M4 12h.1M12 12h.1M20 12h.1'
}
function icon(name) {
  return `<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="${name==='more'?4:2}" stroke-linecap="round" stroke-linejoin="round" fill="${['play','stop'].includes(name)?'currentColor':'none'}"><path d="${icons[name]}"/></svg>`
}
document.querySelectorAll('i[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon))
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const api = window.library
let games = [], shown = [], selected, favorites = false, lastArt, toastTimer
let options = {}, minimized = false, overview = false
let inGame = false
let translations = {}
const t = key => translations[options.language]?.[key] ?? key
function localize() {
  document.documentElement.lang = options.language
  for (const el of document.querySelectorAll('[data-text]'))
    el.textContent = t(el.dataset.text)
  for (const el of document.querySelectorAll('[data-label]')) {
    el.title = t(el.dataset.label)
    el.setAttribute('aria-label',el.title)
  }
  $('#search').placeholder = t('search')
  $('#language').value = options.language
  $('#toast').hidden = true
}
const motion = () => options.motion && !reduced.matches
function tint(game) {
  const image = new Image()
  image.onload = ()=>{
    if (selected !== game.id) return
    const ctx = document.createElement('canvas').getContext('2d')
    ctx.drawImage(image,0,0,16,16)
    const pixels = ctx.getImageData(0,0,16,16).data
    let total = 0, red = 0, green = 0, blue = 0
    for (let i=0;i<pixels.length;i+=4) {
      const r=pixels[i],g=pixels[i+1],b=pixels[i+2]
      const weight = Math.max(r,g,b)-Math.min(r,g,b)
      red+=r*weight; green+=g*weight; blue+=b*weight; total+=weight
    }
    const colors = [red,green,blue].map(n=>Math.round(145+110*n/Math.max(1,red,green,blue)))
    document.documentElement.style.setProperty('--lime',total ? `rgb(${colors.join(' ')})` : '#c4fa76')
  }
  if (game?.cover) image.src = game.cover
  else document.documentElement.style.removeProperty('--lime')
}

function report(text,type='info') {
  if (type==='error') cue('error')
  else if (type==='check') cue('notice')
  const toast = $('#toast')
  toast.dataset.type = type
  $('#toast>i').innerHTML = icon(type)
  $('#toast span').textContent = text
  toast.hidden = false
  if (motion()) toast.animate([{opacity:0,translate:'0 12px'},{opacity:1,translate:'0 0'}],{duration:220,easing:'ease-out'})
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toast.hidden = true, type==='error'?6000:3800)
}
$('#toast button').onclick = () => $('#toast').hidden = true
window.onunhandledrejection = () => report(t('fileError'),'error')

function artwork(game) {
  if (game?.cover) return `url("${game.cover}")`
  if (game?.hero) return `url("${game.hero}")`
  const hue = parseInt(game?.id.slice(0,4) || '0',16) % 360
  return `radial-gradient(ellipse at 70% 30%,hsl(${hue} 70% 55%),#352554 55%,#111725)`
}

function updateTime(game) {
  const total = (game.playMs || 0) + (game.started ? Math.max(0,Date.now()-game.started) : 0)
  const min = Math.floor(total/60000)
  const hours = Math.floor(min/60)
  $('#duration').textContent = hours ? `${hours}h${min%60 ? ` ${min%60}m` : ''}` : min ? `${min}m` : total ? '<1m' : '0m'
  $('#playtime').title = `${hours} ${t('hours')} ${min%60} ${t('minutes')}`
}
setInterval(()=>{
  const game = shown.find(g=>g.id===selected)
  if (game?.playing) updateTime(game)
},1000)

function select(id, scroll = true) {
  const game = shown.find(g => g.id === id)
  if (selected && game && selected!==game.id) cue('tick')
  selected = game?.id
  const art = game?.hero ? `url("${game.hero}")` : artwork(game)
  const video = !overview && motion() && game?.video
  const artKey = art + (video || '') + (game?.badge || '')
  if (lastArt !== artKey) {
    lastArt = artKey
    tint(game)
    const layer = document.createElement('div')
    layer.style.backgroundImage = art
    if (game?.badge && !game.hero && !game.cover) layer.append(badge(game))
    if (video) {
      const player = document.createElement('video')
      player.muted = player.loop = player.autoplay = true
      player.onerror = () => { player.remove(); report(t('videoError'),'error') }
      player.src = video
      layer.append(player)
    }
    const artRoot = $('#art')
    while (artRoot.childElementCount>1) artRoot.firstChild.remove()
    artRoot.append(layer)
    const fade = layer.animate([{opacity:0},{opacity:1}], {duration:motion()?540:0})
    fade.onfinish = () => {
      while (layer.previousSibling) layer.previousSibling.remove()
    }
    if (motion()) $('#hero').animate(
      [{opacity:0,transform:'translateY(12px)',filter:'blur(5px)'},{opacity:1,transform:'none',filter:'none'}],
      {duration:420,easing:'ease-out'})
  }
  $('#status').hidden = $('#actions').hidden = !game
  const logo = $('#logo')
  const source = (options.scannedLogos || game?.customLogo) && game?.logo
  if (!source || logo.getAttribute('src') !== source) {
    logo.hidden = true
    $('h1').hidden = false
    if (source) logo.src = source
    else logo.removeAttribute('src')
  }
  logo.alt = game?.title || ''
  $('h1').textContent = game?.title || t($('#search').value ? 'notFound' :
    favorites ? 'noFavorites' : games.length ? 'empty' : 'first')
  $('#gridEmpty').hidden = !overview || !!game
  $('#gridEmpty').textContent = $('h1').textContent
  if (!game) return
  updateTime(game)
  const starting = (launching===id || game.playing) && !game.started
  const waiting = game.playing && !game.started && game.viaLauncher
  const status = waiting ? (game.quickStart ? 'waitingSilver' : 'waitingLauncher') : starting ? 'starting' : game.playing ? 'playing' : game.installed?'installed':'missing'
  $('#status').textContent = inGame ? t(status) : [t(status),game.collection,game.lastPlayed && new Date(game.lastPlayed).toLocaleDateString(options.language)].filter(Boolean).join('   ·   ')
  $('#hide').textContent = t(game.hidden ? 'unhide' : 'hide')
  $('#syncArt').setAttribute('aria-checked',!!game.syncArt)
  $('#syncArt').title = t('syncHint')
  $('#cover').title = $('#background').title = !game.cover && !game.hero ? t('firstArt') : ''
  $('#clearVideo').hidden = !game.video
  $('#launchSettings').hidden = !!(game.steam || game.epic)
  $('#status').classList.toggle('missing', !game.installed)
  const action = stopping===id ? 'stopping' : waiting ? 'cancelWait' : starting ? 'launching' : game.playing ? 'stop' : 'play'
  const busy = (starting && !waiting) || stopping===id
  $('#play').classList.toggle('stop',game.playing && !starting)
  $('#play').classList.toggle('working',busy)
  $('#play').setAttribute('aria-busy',busy)
  $('#play i').innerHTML = busy ? '' : icon(waiting?'cross':action)
  $('#play span').textContent = t(action)
  $('#play').disabled = busy || (!game.installed && !game.playing)
  for (const name of ['remove','hide','launchSettings','uninstall']) $('#'+name).disabled = game.playing
  $('#uninstall').hidden = !game.installed
  $('#heart').classList.toggle('on', !!game.favorite)
  $('#heart').setAttribute('aria-pressed', !!game.favorite)
  for (const card of $('#rail').children) {
    const active = card.dataset.id === id
    card.classList.toggle('selected', active)
    card.setAttribute('aria-pressed',active)
    if (active && scroll) card.scrollIntoView({inline:'nearest',block:'nearest',behavior:motion()?'smooth':'instant'})
  }
}

function fitLogo() {
  const logo = $('#logo')
  if (!logo.naturalWidth || !logo.hasAttribute('src')) return
  // Cap at one physical screen pixel per source pixel, including on HiDPI displays.
  logo.style.maxWidth = `${Math.floor(logo.naturalWidth / devicePixelRatio)}px`
  logo.hidden = false
  $('h1').hidden = true
}
$('#logo').onload = fitLogo
window.addEventListener('resize',()=>{ if (!$('#logo').hidden) fitLogo() })

function badge(game) {
  const image = document.createElement('img')
  image.className = 'badge'
  image.alt = ''
  image.loading = 'lazy'
  image.src = game.badge
  return image
}
function card(game,index) {
  const item = document.createElement('button')
  item.className = 'card'
  item.dataset.id = game.id
  item.style.animationDelay = Math.min(6,index)*65 + 'ms'
  item.innerHTML = '<div class="image"></div><span></span>' + (game.favorite?`<i>${icon('heart')}</i>`:'')
  item.firstChild.style.backgroundImage = artwork(game)
  if (game.badge && !game.cover && !game.hero) item.firstChild.append(badge(game))
  item.querySelector('span').textContent = game.title
  item.title = game.title
  item.onclick = () => overview ? changeView(false,game.id) : select(game.id)
  item.ondblclick = play
  item.onpointermove = e => {
    if (!motion()) return
    const rect = item.getBoundingClientRect()
    const x = (e.clientX-rect.left)/rect.width, y = (e.clientY-rect.top)/rect.height
    item.style.setProperty('--x', x*100+'%')
    item.style.setProperty('--y', y*100+'%')
    item.style.transform = `perspective(900px) rotateY(${(x-.5)*7}deg) rotateX(${(.5-y)*7}deg) translateY(-2px)`
  }
  item.onpointerleave = () => item.style.transform = ''
  return item
}

function hideLibrary() {
  const footer = $('footer')
  footer.inert = true
  footer.classList.add('leaving')
  const slide = footer.animate([
    {opacity:1,transform:'translateY(0)'},
    {opacity:0,transform:'translateY(32%)'}
  ],{duration:340,easing:'cubic-bezier(.4,0,.7,1)'})
  slide.onfinish = () => {
    footer.classList.remove('leaving')
    footer.inert = false
    if (inGame) $('#rail').replaceChildren()
  }
}
function render() {
  if (minimized) return
  const active = games.find(g=>g.playing && g.started)
  const leaving = active && !inGame && !overview && motion() && !document.hidden && $('#rail').childElementCount
  const heroTop = leaving && $('#hero').getBoundingClientRect().top
  if (leaving) hideLibrary()
  inGame = !!active
  document.body.classList.toggle('in-game',inGame)
  if (active) {
    viewTransition?.skipTransition()
    if ($('#menu').matches(':popover-open')) $('#menu').hidePopover()
    shown = [active]
    if (!$('footer').classList.contains('leaving')) $('#rail').replaceChildren()
    if (overview) applyView(false,active.id)
    else select(active.id,false)
    if (leaving) {
      const offset = heroTop - $('#hero').getBoundingClientRect().top
      $('#hero').animate([{translate:`0 ${offset}px`},{translate:'0 0'}],
        {duration:420,easing:'cubic-bezier(.3,0,.2,1)'})
    }
    return
  }
  const term = $('#search').value.trim().toLowerCase()
  const filter = $('#filter').value
  const groups = [...new Set(games.map(g=>g.collection).filter(Boolean))]
  $('#groups').replaceChildren(...groups.map(name=>{
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = name
    button.onclick = ()=>{ $('#title').value=name; $('#title').focus() }
    return button
  }))
  $('#filter').replaceChildren(new Option(t('all'),''),new Option(t('recent'),'recent'),
    new Option(t('hidden'),'hidden'),...groups.map(name=>new Option(name,'group:'+name)))
  $('#filter').value = filter.startsWith('group:') && !groups.includes(filter.slice(6)) ? '' : filter
  const mode = $('#filter').value
  shown = games.filter(g => Boolean(g.hidden) === (mode==='hidden') &&
    (!favorites || g.favorite) && g.title.toLowerCase().includes(term) &&
    (!mode.startsWith('group:') || 'group:'+g.collection===mode) && (mode!=='recent' || g.lastPlayed))
    .sort((a,b)=>(b.lastPlayed||0)-(a.lastPlayed||0))
  $('#all').classList.toggle('active', !favorites)
  $('#favorites').classList.toggle('active', favorites)
  $('footer h2').textContent = t(favorites ? 'favoriteGames' : 'myGames')
  $('#count').textContent = shown.length
  $('#prev').disabled = $('#next').disabled = shown.length < 2
  $('#rail').replaceChildren(...shown.map(card))
  select(shown.some(g => g.id === selected) ? selected : shown[0]?.id)
}
async function refresh() {
  const result = await api.list()
  if (minimized) return
  games = result
  render()
}
let switching = false
let viewTransition
function changeView(grid,id=selected) {
  if (inGame || switching || grid===overview) return
  cue(grid?'maximize':'minimize')
  if (!motion() || document.hidden || !document.startViewTransition) return applyView(grid,id)
  switching = true
  // Only snapshot cards on screen, even for libraries with hundreds of games.
  function nameCards() {
    const cards = [...$('#rail').children]
    const rects = cards.map(card=>card.getBoundingClientRect())
    cards.forEach((card,index)=>{
      const r = rects[index]
      const visible = r.right>0 && r.bottom>0 && r.left<innerWidth && r.top<innerHeight
      card.style.viewTransitionName = visible ? `game-${index}` : ''
    })
  }
  nameCards()
  const transition = viewTransition = document.startViewTransition(()=>{
    if (inGame) return
    applyView(grid,id)
    nameCards()
  })
  // Chromium skips the visual transition when the window loses visibility.
  transition.ready.catch(()=>{})
  transition.updateCallbackDone.finally(()=>switching=false)
  transition.finished.finally(()=>{
    if (transition!==viewTransition) return
    viewTransition = null
    for (const card of $('#rail').children) card.style.viewTransitionName = ''
  })
}
function applyView(grid,id) {
  overview = grid
  document.body.classList.toggle('overview',grid)
  $('#viewMode').setAttribute('aria-pressed',grid)
  $('#viewMode').setAttribute('aria-keyshortcuts',grid?'Escape':'ArrowDown')
  $('#viewMode kbd').textContent = grid?'Esc':'↓'
  $('#viewMode i').innerHTML = icon(grid?'left':'grid')
  const label = $('#viewMode span')
  label.dataset.text = grid?'detailView':'viewAll'
  label.textContent = t(label.dataset.text)
  $('#rail').scrollTo(0,0)
  select(id,false)
  $('#rail .selected')?.scrollIntoView({inline:'nearest',block:'nearest'})
  if (grid) $('#rail .selected')?.focus({preventScroll:true})
  else document.activeElement.blur()
}
$('#viewMode').onclick = () => changeView(!overview)

function minimize(value) {
  minimized = value
  document.body.classList.toggle('paused',minimized)
  if (minimized) {
    silence()
    for (const video of document.querySelectorAll('video')) {
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
    $('#art').replaceChildren()
    $('#rail').replaceChildren()
    $('#logo').removeAttribute('src')
    lastArt = null
    games = shown = []
  } else refresh()
}
