const leave = $('#leave')
leave.onclose = ()=>api.closeChoice(leave.returnValue,$('#rememberClose').checked)
api.onRefresh(data=>{
  if (data?.update) return renderUpdate(data.update)
  if (data?.offer) {
    if (!$('dialog[open]')) showUpdate(data.offer)
    return
  }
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

api.translations().then(async messages=>{
  translations = messages
  await configure()
  await refresh()
  if (options.welcome) {
    $('#setupLanguage').value = options.language
    setup.mode.value = options.motion ? 'standard' : 'light'
    for (const key of ['sound','scannedLogos','auto','liveDiscovery']) setup[key].checked = options[key]
    welcome.showModal()
  }
})
