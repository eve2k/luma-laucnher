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
