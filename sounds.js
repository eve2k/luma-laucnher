// Classic: Kenney Interface Sounds 1.0 (CC0), via soundcn.
// Relative levels compensate for louder transitions and quieter short clicks.
const classic = {
  tick:         ['navSounds', .33],
  select:       ['navSounds', .45],
  maximize:     ['navSounds', .27],
  minimize:     ['navSounds', .27],
  open:         ['actionSounds', .34],
  close:        ['actionSounds', .34],
  confirmation: ['actionSounds', .28],
  back:         ['actionSounds', .55],
  toggle:       ['actionSounds', .32],
  pluck:        ['actionSounds', .46],
  notice:       ['noticeSounds', .26],
  error:        ['noticeSounds', .44]
}

// One lazy player for all UI sounds, including rapid gamepad navigation.
let player, lastTick = -Infinity
function silence() {
  if (!player) return
  player.pause()
  player.removeAttribute('src')
  player.load()
  player = null
}
function cue(name,preview=false) {
  const [group,level] = classic[name]
  if (minimized || !options.volume || (!preview && (!options.sound || !options[group]))) return
  if (name==='tick') {
    const now = performance.now()
    if (now-lastTick<85) return
    lastTick = now
  }
  player ||= new Audio()
  const src = `sounds/classic/${name==='notice'?'confirmation':name}_001.ogg`
  if (player.getAttribute('src')!==src) player.src = src
  else player.currentTime = 0
  player.volume = level * options.volume / 100
  player.play().catch(()=>{})
}
