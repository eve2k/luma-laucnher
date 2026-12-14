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
