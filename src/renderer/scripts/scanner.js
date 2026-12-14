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
