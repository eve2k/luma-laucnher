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
    } else if (updateDialog.open) {
      if ([12,13,14,15].some(pressed)) moveUpdate()
      if (pressed(1)) updateDialog.close()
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
