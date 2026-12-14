const updateDialog = $('#updateDialog')
let backgroundDownload = false
const updateSteps = {
  checking:['updatesChecking','updatesWait'],
  available:['updatesAvailable','updatesKeep','download','updatesDownload'],
  downloading:['updatesDownloading','updatesBackground','cancel','cancel'],
  verifying:['updatesVerifying','updatesVerifyHint'],
  ready:['updatesReady','updatesRestartHint','install','updatesRestart'],
  installing:['updatesInstalling','updatesRestartHint'],
  current:['updatesCurrent','updatesCurrentHint'],
  checkError:['updatesCheckError','updatesConnection','check','updatesRetry'],
  downloadError:['updatesDownloadError','updatesStorage','download','updatesRetry'],
  invalid:['updatesInvalid','updatesInvalidHint','download','updatesDownload'],
  busy:['updatesBusy','updatesBusyHint','install','updatesRestart'],
  installError:['updatesInstallError','updatesInstallHint','install','updatesRetry']
}
function renderUpdate({phase,version,size,received}) {
  if (phase==='downloading') backgroundDownload = true
  if (backgroundDownload && phase!=='downloading' && phase!=='verifying') {
    backgroundDownload = false
    if (!updateDialog.open && phase!=='available') report(t(updateSteps[phase][0]),phase==='ready'?'check':'error')
  }
  if (!updateDialog.open) return
  const [title,detail,action,label] = updateSteps[phase]
  const downloading = phase==='downloading'
  const progress = $('#updateProgress')
  const primary = $('#updateAction')
  const secondary = $('#updateLater')
  const mb = bytes=>(bytes/1e6).toFixed(1)
  $('#updateTitle').textContent = t(title)
  $('#updateDetail').textContent = t(detail)
  $('#updateFrom').textContent = `v${options.version}`
  $('#updateTo').textContent = version ? `→  v${version}` : ''
  $('#updateSize').textContent = downloading ?
    `${mb(received)} / ${mb(size)} MB · ${Math.floor(100*received/size)}%` : size ? `${mb(size)} MB` : ''
  progress.hidden = !['checking','downloading','verifying','installing'].includes(phase)
  if (downloading) {
    progress.max = size
    progress.value = received
  } else progress.removeAttribute('value')
  primary.hidden = !action
  primary.textContent = label ? t(label) : ''
  primary.onclick = ()=>api.updates(action)
  secondary.textContent = t(downloading?'updatesHide':action?'later':'close')
  if (updateDialog.dataset.phase!==phase) {
    updateDialog.dataset.phase = phase
    const focus = action && !downloading ? primary : secondary
    focus.focus()
  }
}
function showUpdate(state) {
  if (!updateDialog.open) {
    delete updateDialog.dataset.phase
    updateDialog.showModal()
    cue('open')
  }
  renderUpdate(state)
}
$('#aboutUpdates').onclick = $('#updates').onclick = async ()=>{
  const state = await api.updates('status')
  if (['downloading','verifying','installing','ready','busy'].includes(state.phase)) return showUpdate(state)
  showUpdate({phase:'checking'})
  await api.updates('check')
}
$('#updateLater').onclick = $('#updateDialog .dismiss').onclick = ()=>updateDialog.close()
function moveUpdate() {
  const action = $('#updateAction')
  const target = action.hidden || document.activeElement===action ? $('#updateLater') : action
  target.focus()
}
updateDialog.onkeydown = event=>{
  if (event.key.startsWith('Arrow')) {
    event.preventDefault()
    moveUpdate()
  }
}
