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
const t = key => translate(options.language,key)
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
  const source = options.logos && game?.logo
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
  if (!logo.naturalWidth || !options.logos) return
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
function move(step) {
  if (shown.length < 2) return
  const index = shown.findIndex(g => g.id === selected)
  const next = overview ? Math.max(0,Math.min(shown.length-1,index+step)) :
    (index + step + shown.length) % shown.length
  select(shown[next].id)
}
function columns() {
  return getComputedStyle($('#rail')).gridTemplateColumns.split(' ').length
}
function verticalStep(down) {
  if (!overview) {
    if (down) changeView(true)
    return
  }
  const width = columns()
  const index = shown.findIndex(g=>g.id===selected)
  if (!down && index<width) return changeView(false)
  if (down && Math.floor(index/width)===Math.floor((shown.length-1)/width)) return
  move(down ? width : -width)
}
function menuPage(name) {
  for (const panel of document.querySelectorAll('#menu>div')) panel.hidden = panel.id!==name
  $('#menuBack').hidden = name==='menuHome'
  if (name!=='menuHome') $('#menuBack span').textContent = t(name)
  $('#menu').scrollTop = 0
}
$('#menu').onbeforetoggle = event => {
  if (event.newState==='open') menuPage('menuHome')
}
for (const button of document.querySelectorAll('#menu [data-page]')) {
  button.onclick = () => {
    menuPage(button.dataset.page)
    $('#menuBack').focus({preventScroll:true})
  }
}
$('#menuBack').onclick = () => {
  const name = $('#menu>div:not([hidden])').id
  menuPage('menuHome')
  $(`[data-page="${name}"]`).focus({preventScroll:true})
}
async function edit(action, value) {
  if (action==='favorite') cue('pluck')
  $('#menu').hidePopover()
  const result = await api.game(action,selected,value)
  if (action==='art') report(t(result ? 'savedArt' : 'noArt'),result?'check':'info')
  await refresh()
}
let launching = null, stopping = null
async function stopSelected() {
  const id = selected
  const game = games.find(g=>g.id===id)
  if (!game?.playing || !game.started || stopping || confirming) return
  stopping = id
  cue('back')
  select(id,false)
  try {
    let result = await api.game('stop',id)
    if (result?.token) {
      if (confirming || $('#confirm').open) {
        await api.game('cancelConfirmation',id,result.token)
        return
      }
      const force = await ask(game,'force',t('forceTitle'),t('forceDetail'),t('forceQuit'))
      result = await api.game(force?'stop':'cancelConfirmation',id,result.token)
    }
    if (result) report(t(result),'error')
  } catch { report(t('stopError'),'error') }
  finally {
    stopping = null
    if (selected===id && !minimized) select(id,false)
  }
}
async function play() {
  const game = shown.find(g=>g.id===selected)
  if (minimized || !game || launching || $('#play').disabled || game.playing) return
  if (game.missingLauncher) return report(t('missingLauncher'),'error')
  const id = selected
  launching = id
  select(id,false)
  cue('confirmation')
  try {
    if (!await api.game('play',id)) report(t('busy'))
    else if (!minimized) await refresh()
  }
  catch { report(t('launchError'),'error') }
  finally {
    launching = null
    if (selected===id && !minimized) select(id,false)
  }
}
$('#add').onclick = async () => {
  const id = await api.add()
  if (!id) return
  selected = id
  favorites = false
  $('#filter').value = ''
  $('#search').value = ''
  await refresh()
}
$('#all').onclick = () => { favorites = false; $('#filter').value=''; render() }
$('#favorites').onclick = () => { favorites = true; $('#filter').value=''; render() }
$('#filter').onchange = render
$('#search').oninput = render
$('#prev').onclick = () => move(-1)
$('#next').onclick = () => move(1)
$('#heart').onclick = () => edit('favorite')
$('#syncArt').onclick = async () => {
  const game = games.find(g=>g.id===selected)
  if (!game) return
  const value = !game.syncArt
  await api.game('syncArt',game.id,value)
  game.syncArt = value
  if (selected===game.id) $('#syncArt').setAttribute('aria-checked',value)
}
for (const [button,action] of Object.entries({cover:'cover',background:'hero',setLogo:'logo'})) {
  $('#'+button).onclick = ()=>{
    $('#menu').hidePopover()
    const id = selected
    const picker = $('#imageFile')
    picker.value = ''
    picker.onchange = async ()=>{
      const file = picker.files[0]
      if (!file) return
      try {
        const bytes = await prepareImage(file)
        const message = await api.game(action,id,bytes)
        if (message) {
          await refresh()
          report(t(message),'check')
        }
      } catch (error) { report(t(error instanceof RangeError?'imageSize':'imageError'),'error') }
      finally { picker.value = '' }
    }
    picker.click()
  }
}
let confirming = false
async function ask(game,action,title,detail,label) {
  const modal = $('#confirm')
  modal.returnValue = ''
  modal.dataset.action = action
  $('#confirmCover').style.backgroundImage = artwork(game)
  $('#confirmBadge i').innerHTML = icon(action==='remove'?'library':action==='force'?'stop':'trash')
  $('#confirmTitle').textContent = title.replace('{name}',()=>game.title)
  $('#confirmDetail').textContent = detail
  $('#proceed').textContent = label
  const closed = new Promise(resolve=>modal.addEventListener('close',resolve,{once:true}))
  modal.showModal()
  await closed
  return modal.returnValue==='confirm'
}
async function confirmGame(action) {
  const game = shown.find(g=>g.id===selected)
  if (!game || confirming) return
  confirming = true
  $('#menu').hidePopover()
  const remove = action==='remove'
  try {
    const plan = await api.game(action,game.id)
    if (typeof plan==='string') return report(t(plan))
    if (!plan) return
    const detail = remove ? t('keepFiles') :
      t(plan.manual?'uninstallManual':'uninstallDirect').replace('{app}',()=>plan.label)
    const accepted = await ask(game,action,t(remove?'confirmRemove':'confirmUninstall'),detail,t(plan.manual?'openManager':action))
    if (!accepted) return await api.game('cancelConfirmation',game.id,plan.token)
    const message = await api.game(action,game.id,plan.token)
    if (message) report(t(message),'error')
    else if (remove) {
      await refresh()
      report(t('removed').replace('{name}',()=>game.title),'check')
    }
  } catch { report(t(remove?'fileError':'uninstallError'),'error') }
  finally { confirming = false }
}
$('#remove').onclick = () => confirmGame('remove')
$('#uninstall').onclick = () => confirmGame('uninstall')
$('#play').onclick = async () => {
  if (minimized) return
  const game = shown.find(g=>g.id===selected)
  if (game?.playing && !game.started && game.viaLauncher) {
    if (await api.game('cancelWait',game.id)) report(t('waitCancelled'))
    return
  }
  return game?.playing ? stopSelected() : play()
}
for (const [button,action] of Object.entries({hide:'hidden',video:'video',
  clearVideo:'clearVideo',findArt:'art'})) {
  $('#'+button).onclick = () => edit(action)
}
const launchDialog = $('#launcherDialog')
function showTargets(game,message) {
  $('#launchGame').textContent = game.title
  $('#launchPath').textContent = game.target
  $('#processPath').textContent = game.processFile
  $('#direct').hidden = game.target===game.file
  $('#autoLaunch').hidden = !game.automatic || (!game.direct && !game.launcher)
  $('#resetWatch').hidden = !game.watch
  const error = message || (game.missingLauncher && 'missingLauncher')
  $('#launchHelp').textContent = t(error || (game.quickStart ? game.quickStart+'Help' : 'launcherHelp'))
  $('#launchHelp').classList.toggle('error',!!error)
}
$('#launchSettings').onclick = ()=>{
  $('#menu').hidePopover()
  const game = games.find(g=>g.id===selected)
  if (!game) return
  launchDialog.dataset.id = game.id
  showTargets(game)
  launchDialog.showModal()
}
$('#launcherDialog .dismiss').onclick = ()=>launchDialog.close()
for (const action of ['launcher','direct','autoLaunch','watch','resetWatch']) {
  $('#'+action).onclick = async ()=>{
    const id = launchDialog.dataset.id
    try {
      const message = await api.game(action,id)
      await refresh()
      const game = games.find(g=>g.id===id)
      if (game) showTargets(game,message)
    } catch { $('#launchHelp').textContent = t('fileError') }
  }
}
function editor(group) {
  $('#menu').hidePopover()
  const game = shown.find(g => g.id === selected)
  $('#editor h2').textContent = t(group ? 'collection' : 'rename')
  $('#title').value = group ? game.collection || '' : game.title
  $('#title').placeholder = group ? t('groupHint') : ''
  $('#title').maxLength = group ? 32 : 64
  $('#groups').hidden = !group || !$('#groups').childElementCount
  $('#title').required = !group
  $('#editor').returnValue = ''
  $('#editor').onclose = () => {
    if ($('#editor').returnValue === 'save') edit(group?'collection':'rename',$('#title').value)
  }
  $('#editor').showModal()
  $('#title').select()
}
$('#rename').onclick = ()=>editor(false)
$('#collection').onclick = ()=>editor(true)
async function configure(key,value) {
  const previousLanguage = options.language
  options = await api.settings(key,value)
  document.body.classList.toggle('still',!motion())
  for (const box of document.querySelectorAll('#preferences input[role=switch]')) box.checked = options[box.id]
  $('#version').textContent = `Luma ${options.version}`
  $('#closeMode').value = options.closeMode
  if (!options.sound) silence()
  if (previousLanguage !== options.language) {
    localize()
    if (previousLanguage) render()
  } else if (selected) select(selected,false)
}
$('#language').onchange = e => configure('language',e.target.value)
$('#closeMode').onchange = e => configure('closeMode',e.target.value)
for (const button of document.querySelectorAll('[data-panel]')) {
  button.onclick = () => {
    cue('select')
    for (const tab of document.querySelectorAll('[data-panel]')) {
      tab.setAttribute('aria-pressed',tab===button)
      $('#'+tab.dataset.panel).hidden = tab!==button
    }
    $('#panelTitle').dataset.text = button.dataset.panel
    $('#panelTitle').textContent = t(button.dataset.panel)
  }
}
$('#settings').onclick = async () => {
  await configure()
  $('#preferences').showModal()
  cue('open')
}
$('#close').onclick = () => $('#preferences').close()
$('#preferences').onclose = ()=>cue('close')
for (const box of document.querySelectorAll('#preferences input[role=switch]')) box.onchange = async ()=>{
  await configure(box.id,box.checked)
  cue('toggle')
}
$('#updates').onclick = async event=>{
  const button = event.currentTarget
  button.disabled = true
  try { await api.updates() } finally { button.disabled = false }
}
$('#previewSound').onclick = ()=>cue('confirmation',true)

const scanner = $('#scanner')
const acceptScan = $('#acceptScan')
let scanStep, scanRequest = 0
function scanState(title,message,busy=false) {
  $('#scanTitle').textContent = title
  $('#scanMessage').textContent = message
  $('#scanPath').textContent = ''
  $('#matches').replaceChildren()
  $('#scanBusy').hidden = !busy
  $('#rememberRoot').hidden = $('#pickAll').hidden = acceptScan.hidden = true
}
function selectedMatches() {
  return Array.from(document.querySelectorAll('#matches input:checked'),box=>box.value)
}
function updateSelection() {
  const count = selectedMatches().length
  const all = $('#pickAll input')
  all.checked = count === $('#matches').childElementCount
  all.indeterminate = count>0 && !all.checked
  acceptScan.textContent = scanStep==='drives' ? t('scan') : `${t('addSelected')} (${count})`
  acceptScan.disabled = !count && !(!$('#rememberRoot').hidden && $('#rememberRoot input').checked)
}
$('#pickAll input').onchange = e=>{
  for (const box of document.querySelectorAll('#matches input')) box.checked = e.target.checked
  updateSelection()
}
$('#matches').onchange = $('#rememberRoot input').onchange = updateSelection
function showMatches(items,mode) {
  const drives = mode==='drives'
  scanStep = mode
  scanState(drives ? t('deep') : `${t('foundGames')} · ${items.length}`,
    drives ? t(items.length?'chooseDrives':'noDrives') : t(items.length?'reviewHint':'noNew'))
  $('#matches').replaceChildren(...items.map(item=>{
    const label = document.createElement('label')
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.value = drives ? item : item.id
    box.checked = !drives && !item.uncertain && !item.removed
    const name = document.createElement('span')
    name.textContent = drives ? item : item.title
    label.append(box,name)
    if (!drives) {
      const file = document.createElement('small')
      file.textContent = item.file
      name.append(file)
      const tag = document.createElement('em')
      const warning = item.removed ? t('removedGame') : item.uncertain ? t('uncertain') : ''
      tag.textContent = warning && item.source==='Discord' ? `Discord · ${warning}` : warning || item.source
      tag.classList.toggle('uncertain',!!(item.uncertain || item.removed))
      label.append(tag)
    }
    return label
  }))
  $('#rememberRoot').hidden = mode!=='folder'
  $('#rememberRoot input').checked = false
  $('#pickAll').hidden = items.length<2
  acceptScan.hidden = !items.length && mode!=='folder'
  updateSelection()
}
async function runScan(mode,drives) {
  const request = ++scanRequest
  scanStep = 'busy'
  scanState(t(mode==='drives'?'deep':mode),t('scanning'),true)
  try {
    const items = await api.scan(mode,{drives})
    if (request!==scanRequest) return
    if (!scanner.open || !items) {
      if (scanner.open) scanner.close()
      return
    }
    showMatches(items,mode)
  } catch {
    if (request===scanRequest && scanner.open) scanState(t('scan'),t('scanError'))
  }
}
for (const mode of ['quick','folder','deep']) $('#'+mode).onclick = ()=>{
  $('#preferences').close()
  scanner.showModal()
  return runScan(mode==='deep'?'drives':mode)
}
$('#scanner .dismiss').onclick = $('#cancelScan').onclick = ()=>scanner.close()
scanner.onclose = ()=>{
  scanRequest++
  if (scanStep!=='done') {
    api.scan('cancel')
    $('#preferences').showModal()
  }
  $('#matches').replaceChildren()
}
acceptScan.onclick = async ()=>{
  const ids = selectedMatches()
  if (scanStep==='drives') return runScan('deep',ids)
  acceptScan.disabled = true
  try {
    const count = await api.scan('import',{ids,remember:$('#rememberRoot input').checked})
    scanStep = 'done'
    scanner.close()
    report(`${t('added')} ${count}`,'check')
  } catch {
    scanState(t('scan'),t('scanError'))
  }
}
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
let wheelTime = 0
$('#rail').onwheel = e=>{
  if (overview) return
  if (Math.abs(e.deltaY)<=Math.abs(e.deltaX)) return
  e.preventDefault()
  if (Date.now()-wheelTime>230) {
    move(Math.sign(e.deltaY))
    wheelTime = Date.now()
  }
}
document.onkeydown = e => {
  if (e.key==='F11') { e.preventDefault(); return configure('fullscreen',!options.fullscreen) }
  if ($('#menu').matches(':popover-open') && !$('#menuBack').hidden && ['Escape','ArrowLeft'].includes(e.key)) {
    e.preventDefault()
    $('#menuBack').click()
    return
  }
  if ($('dialog[open]') || $('#menu').matches(':popover-open') || e.target.matches('input,select')) return
  if (overview && e.key==='Escape') return changeView(false)
  if (overview && e.key==='Enter' && e.target.matches('.card')) {
    e.preventDefault()
    return changeView(false,e.target.dataset.id)
  }
  if (e.key==='ArrowDown' || e.key==='ArrowUp') {
    e.preventDefault()
    verticalStep(e.key==='ArrowDown')
    if (overview) $('#rail .selected')?.focus({preventScroll:true})
    return
  }
  if (e.key==='Escape' && options.fullscreen) configure('fullscreen',false)
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault()
    move(e.key === 'ArrowRight' ? 1 : -1)
    if (overview) $('#rail .selected')?.focus({preventScroll:true})
    else document.activeElement.blur()
  }
  if (e.key === 'Enter' && e.target === document.body) overview ? changeView(false) : play()
}
let previous = [], direction = 0, nextStep = 0
function controller() {
  const pad = Array.from(navigator.getGamepads()).find(Boolean)
  if (!pad) return
  const keys = pad.buttons.map(b=>b.pressed)
  const pressed = index => keys[index] && !previous[index]
  if (document.hasFocus()) {
    if ($('#leave').open) {
      const choices = [...document.querySelectorAll('#leave .leave-option,#rememberClose,#leave .leave-bottom button')]
      const step = pressed(12) ? -1 : pressed(13) ? 1 : 0
      if (step) choices[(choices.indexOf(document.activeElement)+step+choices.length)%choices.length].focus()
      if (pressed(1)) $('#leave').close('cancel')
      else if (pressed(0)) document.activeElement.click()
    } else if (pressed(1)) {
      if ($('dialog[open]')) $('dialog[open]').close()
      else if ($('#menu').matches(':popover-open')) $('#menuBack').hidden ? $('#menu').hidePopover() : $('#menuBack').click()
      else if (overview) changeView(false)
      else if (!inGame) $('#all').click()
    } else if (!inGame && !$('dialog[open]') && !$('#menu').matches(':popover-open')) {
      let step = keys[14] || pad.axes[0]<-.6 ? -1 : keys[15] || pad.axes[0]>.6 ? 1 : 0
      if (keys[12] || pad.axes[1]<-.6) step = -2
      if (keys[13] || pad.axes[1]>.6) step = 2
      if (step && (step!==direction || performance.now()>nextStep)) {
        if (Math.abs(step)===2) verticalStep(step>0)
        else move(step)
        nextStep = performance.now()+(direction===step?190:420)
      }
      direction = step
      if (pressed(0)) overview ? changeView(false) : play()
      if (pressed(2)) changeView(!overview)
      if (selected && pressed(3)) edit('favorite')
      if (pressed(4)) $('#all').click()
      if (pressed(5)) $('#favorites').click()
    }
  }
  previous = keys
  requestAnimationFrame(controller)
}
let padLoop = false
window.addEventListener('gamepadconnected',()=>{
  if (!padLoop) { padLoop=true; controller() }
})
window.addEventListener('gamepaddisconnected',()=>{
  if (!Array.from(navigator.getGamepads()).some(Boolean)) padLoop=false
})
const leave = $('#leave')
leave.onclose = ()=>api.closeChoice(leave.returnValue,$('#rememberClose').checked)
api.onRefresh(data=>{
  if (data?.askClose) {
    if (!leave.open) {
      leave.returnValue = 'cancel'
      $('#rememberClose').checked = false
      leave.showModal()
    }
    return
  }
  if (data?.scanProgress) {
    if (scanner.open && scanStep==='busy') {
      $('#scanMessage').textContent = `${t('foldersScanned')} ${data.scanProgress.count}`
      $('#scanPath').textContent = data.scanProgress.dir
    }
    return
  }
  if (typeof data?.minimized==='boolean') return minimize(data.minimized)
  if (data?.discovered) report(`${t(typeof data.discovered==='number'?'added':'discovered')} ${data.discovered}`,'check')
  if (data?.id) {
    if ($('#confirm').open && $('#confirm').dataset.action==='force') $('#confirm').close('cancel')
    selected = data.id
    if (!minimized && !shown.some(g=>g.id===selected)) {
      $('#search').value=''
      $('#filter').value=''
      favorites=false
    }
  }
  if (data?.message) report(t(data.message),'error')
  if (!minimized) refresh()
})
const welcome = $('#welcome')
const setup = $('#welcome form').elements
const setupPages = [$('#setupIntro'),$('#setupDisplay'),$('#setupLibrary')]
let setupIndex = 0
function setupPage(index) {
  setupIndex = index
  setupPages.forEach((page,i)=>page.hidden = i!==index)
  $('#setupStep').textContent = `${index+1} / ${setupPages.length}`
  const heading = setupPages[index].querySelector('h2')
  welcome.setAttribute('aria-labelledby',heading.id)
  welcome.scrollTop = 0
  heading.focus()
}
$('#setupLanguage').onchange = e=>configure('language',e.target.value)
$('#setupStart').onclick = ()=>setupPage(1)
$('#introBack').onclick = ()=>setupPage(0)
$('#setupNext').onclick = ()=>setupPage(2)
$('#setupBack').onclick = ()=>setupPage(1)
welcome.oncancel = e=>{
  if (setupIndex) {
    e.preventDefault()
    setupPage(setupIndex-1)
  }
}
welcome.onclose = async ()=>{
  const action = welcome.returnValue
  await configure('welcome',{
    motion:setup.mode.value==='standard',sound:setup.sound.checked,logos:setup.logos.checked,
    auto:setup.auto.checked,liveDiscovery:setup.liveDiscovery.checked
  })
  if (action==='quick' || action==='options') {
    $('[data-panel="library"]').click()
    if (action==='quick') $('#quick').click()
    else $('#preferences').showModal()
  }
}
configure().then(async ()=>{
  await refresh()
  if (options.welcome) {
    $('#setupLanguage').value = options.language
    setup.mode.value = options.motion ? 'standard' : 'light'
    for (const key of ['sound','logos','auto','liveDiscovery']) setup[key].checked = options[key]
    welcome.showModal()
  }
})
