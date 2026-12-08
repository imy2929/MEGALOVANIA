import { W, H, SPECS, basePose, drawCharacter, paintTitle } from './art.js'
import { Game, fmtTime } from './game.js'
import { Sound } from './audio.js'
import { messages } from './i18n.js'

const palcade = await Palcade.init({ startScreen: true })
const text = await palcade.i18n.create({ messages })
const t = (k, v) => text.t(k, v)
const analytics = palcade.world.analytics
analytics.logOnboardingFunnelStep(1, 'Loaded')

// ---------------- layout ----------------
const stage = document.getElementById('stage')
const canvas = document.getElementById('view')
const ctx = canvas.getContext('2d')
let scale = 1
function resize() {
  const vw = window.innerWidth, vh = window.innerHeight
  scale = Math.min(vw / W, vh / H)
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  stage.style.transform = `translate(${(vw - W * scale) / 2}px, ${(vh - H * scale) / 2}px) scale(${scale})`
  canvas.width = Math.round(W * scale * dpr)
  canvas.height = Math.round(H * scale * dpr)
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0)
}
window.addEventListener('resize', resize)
resize()

// ---------------- audio ----------------
const sound = new Sound()
const unlock = () => sound.resume()
window.addEventListener('pointerdown', unlock)
window.addEventListener('keydown', unlock)

// ---------------- key config ----------------
const ACTIONS = ['left', 'right', 'jump', 'down', 'attack', 'dash', 'guard', 'pause']
const DEFAULT_KEYS = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  jump: ['Space', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  attack: ['KeyJ', 'KeyZ'],
  dash: ['ShiftLeft', 'KeyL'],
  guard: ['KeyK', 'KeyX'],
  pause: ['Escape', 'KeyP'],
}
let keys = structuredClone(DEFAULT_KEYS)
let best = null
try {
  const saved = await palcade.gameservice.save.get('keys')
  if (saved && typeof saved === 'object') {
    for (const a of ACTIONS) if (Array.isArray(saved[a])) keys[a] = [saved[a][0] || '', saved[a][1] || '']
  }
  best = await palcade.gameservice.save.get('best')
} catch (e) {
  console.warn('save load failed', e)
}

function keyName(code) {
  if (!code) return '―'
  const ja = text.locale === 'ja'
  const map = {
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
    Space: ja ? 'スペース' : 'Space', Enter: 'Enter', Escape: 'Esc', Backspace: 'BS', Tab: 'Tab',
    ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'L-Alt', AltRight: 'R-Alt',
    Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', Backslash: '\\',
  }
  if (map[code]) return map[code]
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (code.startsWith('Numpad')) return 'Num' + code.slice(6)
  return code
}

// ---------------- input ----------------
const menuInput = palcade.input.create({
  confirm: { keys: ['Enter', 'Space'], pad: 'A' },
  back: { keys: ['Escape', 'Backspace'], pad: 'B' },
  up: { keys: ['ArrowUp', 'KeyW'], pad: 'Up' },
  down: { keys: ['ArrowDown', 'KeyS'], pad: 'Down' },
  left: { keys: ['ArrowLeft', 'KeyA'], pad: 'Left' },
  right: { keys: ['ArrowRight', 'KeyD'], pad: 'Right' },
  nav: { type: 'stick', pad: 'leftStick' },
})
let playInput = null
function makePlayInput() {
  if (playInput) playInput.dispose()
  const k = (a) => keys[a].filter(Boolean)
  playInput = palcade.input.create({
    stick: { type: 'stick', pad: 'leftStick', touch: true },
    jump: { keys: k('jump'), pad: 'A', touch: true },
    attack: { keys: k('attack'), pad: 'X', touch: true },
    dash: { keys: k('dash'), pad: 'RB', touch: true },
    guard: { keys: k('guard'), pad: 'LB', touch: true },
    left: { keys: k('left'), pad: 'Left' },
    right: { keys: k('right'), pad: 'Right' },
    down: { keys: k('down'), pad: 'Down' },
    pause: { keys: k('pause'), pad: 'Start' },
  })
}
function disposePlayInput() {
  if (playInput) playInput.dispose()
  playInput = null
}
let lastDevice = 'keyboard'
window.addEventListener('keydown', () => { lastDevice = 'keyboard' })
window.addEventListener('pointerdown', (e) => { lastDevice = e.pointerType === 'touch' ? 'touch' : 'keyboard' })
function labels() {
  if (playInput) {
    const L = (a) => playInput.label(a)
    return { move: lastDevice === 'keyboard' ? `${keyName(keys.left[0])}${keyName(keys.right[0])}` : L('stick'), jump: L('jump'), dash: L('dash'), guard: L('guard'), attack: L('attack') }
  }
  return { move: `${keyName(keys.left[0])}${keyName(keys.right[0])}`, jump: keyName(keys.jump[0]), dash: keyName(keys.dash[0]), guard: keyName(keys.guard[0]), attack: keyName(keys.attack[0]) }
}

// menu frame state (read every frame)
const navState = { dir: 0, held: 0, repeat: 0 }
function readMenu(dt) {
  const btn = { up: menuInput.pressed('up'), down: menuInput.pressed('down'), left: menuInput.pressed('left'), right: menuInput.pressed('right') }
  const heldDir = ['up', 'down', 'left', 'right'].find((d) => menuInput.held(d)) || 0
  const s = menuInput.stick('nav')
  let dir = heldDir
  if (!dir) {
    if (s.y < -0.5) dir = 'up'
    else if (s.y > 0.5) dir = 'down'
    else if (s.x < -0.5) dir = 'left'
    else if (s.x > 0.5) dir = 'right'
  }
  let fire = ['up', 'down', 'left', 'right'].find((d) => btn[d]) || 0
  if (dir !== navState.dir) {
    if (!fire && dir && !heldDir) fire = dir
    navState.dir = dir; navState.held = 0
  } else if (dir && !fire) {
    navState.held += dt
    if (navState.held > 0.35) { navState.repeat -= dt; if (navState.repeat <= 0) { navState.repeat = 0.09; fire = dir } }
  }
  return { nav: fire, confirm: menuInput.pressed('confirm'), back: menuInput.pressed('back') }
}
function readPlay() {
  if (!playInput) return null
  const st = playInput.stick('stick')
  let x = (playInput.held('right') ? 1 : 0) - (playInput.held('left') ? 1 : 0)
  if (x === 0 && Math.abs(st.x) > 0.3) x = Math.sign(st.x)
  return {
    x,
    down: playInput.held('down') || st.y > 0.6,
    jumpP: playInput.pressed('jump'), jumpH: playInput.held('jump'),
    attackP: playInput.pressed('attack'),
    dashP: playInput.pressed('dash'),
    guardP: playInput.pressed('guard'), guardH: playInput.held('guard'),
    pauseP: playInput.pressed('pause'),
  }
}

// ---------------- screens ----------------
const $ = (id) => document.getElementById(id)
const screens = { title: $('title'), keys: $('keys'), pause: $('pause'), result: $('result'), interlude: $('interlude') }
let screen = 'loading'
const menus = {} // screen -> { items: [el], index }

function showScreen(name) {
  screen = name
  $('loading').classList.remove('show')
  for (const [k, el] of Object.entries(screens)) el.classList.toggle('show', k === name)
  $('hud').classList.toggle('show', name === 'play' || name === 'pause')
  const m = menus[name]
  if (m) { m.index = 0; focusMenu(name) }
}
function setMenu(name, items) {
  menus[name] = { items, index: 0 }
  items.forEach((el, i) => {
    el.tabIndex = -1
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && screen === name) { menus[name].index = i; focusMenu(name) } })
  })
}
function focusMenu(name) {
  const m = menus[name]
  if (!m) return
  m.items.forEach((el, i) => el.classList.toggle('sel', i === m.index))
}
function moveMenu(name, d) {
  const m = menus[name]
  if (!m) return
  const vis = m.items.map((el, i) => [el, i]).filter(([el]) => el.offsetParent !== null)
  const pos = vis.findIndex(([, i]) => i === m.index)
  const next = vis[(pos + d + vis.length) % vis.length]
  m.index = next[1]
  focusMenu(name)
  sound.play('select')
}
function activate(name) {
  const m = menus[name]
  if (!m) return
  m.items[m.index].click()
}

// buttons never keep focus, so Enter/Space go to the game's own confirm action (no double activation)
document.addEventListener('click', (e) => {
  const b = e.target instanceof Element ? e.target.closest('button') : null
  if (b) b.blur()
  window.focus()
}, true)
document.addEventListener('pointerdown', () => window.focus())

// ---------- title ----------
setMenu('title', [$('btnStart'), $('btnKeys'), $('btnLang')])
$('btnStart').onclick = () => startRun()
$('btnKeys').onclick = () => { sound.play('confirm'); openKeys() }
$('btnLang').onclick = () => { sound.play('select'); text.setLocale(text.locale === 'ja' ? 'en' : 'ja') }

// ---------- key config ----------
const kcRows = []
const kcList = $('kcList')
let kcWaiting = null // { action, slot, el }
for (const a of ACTIONS) {
  const row = document.createElement('div')
  row.className = 'kc-row'
  const name = document.createElement('span')
  name.className = 'kc-name'
  row.appendChild(name)
  const slots = [0, 1].map((slot) => {
    const b = document.createElement('button')
    b.className = 'kc-slot'
    b.onclick = () => beginCapture(a, slot, b)
    row.appendChild(b)
    return b
  })
  kcList.appendChild(row)
  kcRows.push({ a, name, slots })
}
const kcItems = []
kcRows.forEach((r) => kcItems.push(...r.slots))
kcItems.push($('btnKcReset'), $('btnKcBack'))
setMenu('keys', kcItems)
$('btnKcReset').onclick = () => { keys = structuredClone(DEFAULT_KEYS); saveKeys(); renderKeys(); sound.play('confirm') }
$('btnKcBack').onclick = () => { sound.play('back'); showScreen('title'); menus.title.index = 1; focusMenu('title') }

function openKeys() {
  renderKeys()
  showScreen('keys')
}
function renderKeys() {
  for (const r of kcRows) {
    r.name.textContent = t('act_' + r.a)
    r.slots.forEach((b, i) => {
      const waiting = kcWaiting && kcWaiting.action === r.a && kcWaiting.slot === i
      b.textContent = waiting ? '…' : keyName(keys[r.a][i])
      b.classList.toggle('waiting', !!waiting)
    })
  }
  $('kcHelp').textContent = kcWaiting ? t('kcWaiting') : t('kcHelp')
}
function beginCapture(action, slot) {
  kcWaiting = { action, slot }
  sound.play('confirm')
  renderKeys()
}
window.addEventListener('keydown', (e) => {
  if (!kcWaiting) return
  e.preventDefault()
  e.stopPropagation()
  const { action, slot } = kcWaiting
  if (e.code === 'Escape') {
    kcWaiting = null
    sound.play('back')
  } else {
    const old = keys[action][slot]
    // swap with any other slot that already uses this key
    for (const a of ACTIONS) for (let i = 0; i < 2; i++) if (keys[a][i] === e.code && !(a === action && i === slot)) keys[a][i] = old
    keys[action][slot] = e.code
    kcWaiting = null
    sound.play('select')
    saveKeys()
  }
  // swallow the matching action press so confirm does not re-open capture
  kcSwallow = 2
  renderKeys()
}, true)
let kcSwallow = 0
function saveKeys() {
  palcade.gameservice.save.set('keys', keys).catch((e) => console.warn('save failed', e))
}

// ---------- pause ----------
setMenu('pause', [$('btnResume'), $('btnRetryBoss'), $('btnPauseTitle')])
$('btnResume').onclick = () => resume()
$('btnRetryBoss').onclick = () => { sound.play('confirm'); retryBoss(false) }
$('btnPauseTitle').onclick = () => { sound.play('back'); abandonToTitle() }
$('btnPause').onclick = () => { if (screen === 'play') pause() }

// ---------- results ----------
setMenu('result', [$('btnRetry'), $('btnResultTitle')])
$('btnRetry').onclick = () => {
  sound.play('confirm')
  if (lastResult && lastResult.win) startRun()
  else retryBoss(true)
}
$('btnResultTitle').onclick = () => { sound.play('back'); toTitle() }

// ---------------- i18n render ----------------
function renderText() {
  document.documentElement.lang = text.locale
  $('loadingText').textContent = t('loading')
  $('logoSub').textContent = t('logoSub')
  $('logoSub').style.letterSpacing = text.locale === 'ja' ? '0.45em' : '0.12em'
  $('tagline').textContent = t('tagline')
  $('btnStart').textContent = t('start')
  $('btnKeys').textContent = t('keyConfig')
  $('btnLang').textContent = `${t('language')} : ${text.locale === 'ja' ? '日本語' : 'English'}`
  $('controlsHint').textContent = t('controlsHint', labels())
  $('bestTime').textContent = best && best.time ? t('best', { time: fmtTime(best.time) }) : t('noBest')
  $('kcTitle').textContent = t('kcTitle')
  $('kcPad').textContent = t('kcPad')
  $('btnKcReset').textContent = t('kcReset')
  $('btnKcBack').textContent = t('kcBack')
  renderKeys()
  $('pauseTitle').textContent = t('paused')
  $('btnResume').textContent = t('resume')
  $('btnRetryBoss').textContent = t('retryBoss')
  $('btnPauseTitle').textContent = t('toTitle')
  $('btnPause').setAttribute('aria-label', t('paused'))
  renderResult()
  if (screen === 'interlude') $('interText').textContent = t('nextNight')
}
text.onChange(renderText)

// ---------------- game flow ----------------
let game = null
let runId = null
let bossSnapshot = null
let continues = 0
let lastResult = null
let interT = 0
let busy = false

const env = {
  sound,
  t,
  labels,
  onBossDefeated(i) {
    if (runId) analytics.logFunnelStep('Run', runId, i + 2, i === 0 ? 'Beat Shigure' : 'Beat Vermilla')
    analytics.logOnboardingFunnelStep(i + 3, i === 0 ? 'Beat boss 1' : 'Beat boss 2')
    if (i === 0) {
      showScreen('interlude')
      $('interText').textContent = t('nextNight')
      interT = 0
      sound.play('bell')
    } else {
      finishRun(true)
    }
  },
  onLose() {
    finishRun(false)
  },
}

async function startRun() {
  if (busy) return
  busy = true
  sound.resume()
  sound.play('confirm')
  try {
    await palcade.gameservice.start()
  } finally {
    busy = false
  }
  analytics.logOnboardingFunnelStep(2, 'Started')
  runId = crypto.randomUUID()
  analytics.logFunnelStep('Run', runId, 1, 'Started')
  if (!game) game = new Game(env)
  game.newRun()
  continues = 0
  beginBoss(0)
}
function beginBoss(i) {
  bossSnapshot = { stage: i, stats: { ...game.stats } }
  makePlayInput()
  game.startBoss(i)
  showScreen('play')
}
async function retryBoss(afterFinish) {
  if (busy) return
  if (afterFinish) {
    busy = true
    try { await palcade.gameservice.start() } finally { busy = false }
    runId = crypto.randomUUID()
  }
  continues++
  game.stats = { ...bossSnapshot.stats }
  beginBoss(bossSnapshot.stage)
}
function pause() {
  showScreen('pause')
  sound.play('select')
  sound.music.gain.setTargetAtTime(0.12, sound.ctx.currentTime, 0.05)
}
function resume() {
  sound.play('confirm')
  sound.music.gain.setTargetAtTime(0.42, sound.ctx.currentTime, 0.05)
  showScreen('play')
}
async function abandonToTitle() {
  sound.music.gain.setTargetAtTime(0.42, sound.ctx.currentTime, 0.05)
  await palcade.gameservice.finish().catch((e) => console.warn(e))
  toTitle()
}
function toTitle() {
  disposePlayInput()
  showScreen('title')
  renderText()
  sound.playMusic('title')
}

async function finishRun(win) {
  disposePlayInput()
  const s = game.stats
  let pts = 100 - s.damage * 0.35 + s.parries * 3 - Math.max(0, s.time - 150) / 3 - continues * 20
  if (!win) pts = -1
  const rank = !win ? '―' : pts >= 92 ? 'S' : pts >= 72 ? 'A' : pts >= 50 ? 'B' : 'C'
  let newBest = false
  if (win) {
    sound.sting('win')
    if (!best || !best.time || s.time < best.time) {
      newBest = true
      best = { time: s.time, rank }
      palcade.gameservice.save.set('best', best).catch((e) => console.warn(e))
    }
    palcade.gameservice.scores.submit(Math.round(s.time * 1000), { order: 'asc' }).catch((e) => console.warn(e))
    if (runId) analytics.logFunnelStep('Run', runId, 4, 'Cleared')
  } else {
    sound.sting('lose')
  }
  lastResult = { win, time: s.time, damage: s.damage, parries: s.parries, rank, newBest, continues }
  renderResult()
  showScreen('result')
  await palcade.gameservice.finish().catch((e) => console.warn(e))
}
function renderResult() {
  const r = lastResult
  if (!r) return
  $('resultTitle').textContent = r.win ? t('victory') : t('gameOver')
  $('resultSub').textContent = r.win ? t('victorySub') : t('gameOverSub')
  $('result').classList.toggle('lose', !r.win)
  $('rTimeL').textContent = t('time')
  $('rDmgL').textContent = t('damage')
  $('rParL').textContent = t('parries')
  $('rRankL').textContent = t('rank')
  $('rTime').textContent = fmtTime(r.time)
  $('rDmg').textContent = String(Math.round(r.damage))
  $('rPar').textContent = String(r.parries)
  $('rRank').textContent = r.rank
  $('rRankRow').style.display = r.win ? '' : 'none'
  $('newBest').textContent = r.newBest ? t('newBest') : ''
  $('btnRetry').textContent = r.win ? t('retry') : t('retryFromBoss')
  $('btnResultTitle').textContent = t('toTitle')
}

// ---------------- title scene ----------------
const titleBg = paintTitle()
const titleFx = []
let titleT = 0
function drawTitle(dt) {
  titleT += dt
  ctx.drawImage(titleBg, 0, 0, W, H)
  // moon pulse
  ctx.globalCompositeOperation = 'lighter'
  const g = ctx.createRadialGradient(900, 250, 100, 900, 250, 330)
  g.addColorStop(0, `rgba(255,60,90,${0.12 + Math.sin(titleT * 1.2) * 0.05})`)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(500, 0, 780, 600)
  ctx.globalCompositeOperation = 'source-over'
  // drifting petals and bats
  if (Math.random() < dt * 14) titleFx.push({ k: Math.random() < 0.8 ? 'petal' : 'bat', x: Math.random() < 0.5 ? -20 : Math.random() * W, y: Math.random() * 300 - 40, vx: 40 + Math.random() * 60, vy: 20 + Math.random() * 40, r: Math.random() * 6, life: 12 })
  for (const p of titleFx) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt + Math.sin(titleT * 2 + p.r) * 0.3; p.r += dt * 3
    if (p.k === 'petal') {
      ctx.fillStyle = '#ff9ab8'
      ctx.globalAlpha = 0.8
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 4, 2 + Math.abs(Math.sin(p.r)) * 1.5, p.r, 0, Math.PI * 2); ctx.fill()
    } else {
      ctx.fillStyle = '#05020a'
      ctx.globalAlpha = 1
      const f = Math.sin(titleT * 18 + p.r) * 5
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 9, p.y - f); ctx.lineTo(p.x - 4, p.y + 2); ctx.lineTo(p.x, p.y + 3); ctx.lineTo(p.x + 4, p.y + 2); ctx.lineTo(p.x + 9, p.y - f); ctx.fill()
    }
  }
  ctx.globalAlpha = 1
  for (let i = titleFx.length - 1; i >= 0; i--) if (titleFx[i].life <= 0 || titleFx[i].x > W + 30 || titleFx[i].y > H) titleFx.splice(i, 1)
  // Noctia standing on the cliff, cape in the wind
  const p = basePose()
  p.bob = Math.sin(titleT * 1.6) * 1.5
  p.wind = 0.7 + Math.sin(titleT * 1.3) * 0.2
  p.flutter = 1.2
  p.lean = 0.05
  p.shF = 0.9; p.elF = 0.3; p.wpn = 1.4
  p.shB = -0.2; p.elB = 0.4
  p.legF = 0.18; p.legB = -0.14
  ctx.save()
  ctx.translate(330, 600)
  ctx.scale(3.1, 3.1)
  ctx.globalCompositeOperation = 'lighter'
  const ag = ctx.createRadialGradient(0, -50, 4, 0, -50, 70)
  ag.addColorStop(0, 'rgba(255,40,80,0.25)')
  ag.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = ag
  ctx.fillRect(-80, -130, 160, 160)
  ctx.globalCompositeOperation = 'source-over'
  drawCharacter(ctx, SPECS.noctia, p, 0, 0, 1, null, titleT)
  ctx.restore()
}

function drawInterlude(dt) {
  interT += dt
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, H)
  if (interT > 2.6 && screen === 'interlude') {
    beginBoss(1)
  }
}

// ---------------- main loop ----------------
let last = performance.now()
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  const m = readMenu(dt)
  const pin = readPlay()
  if (kcSwallow > 0) { kcSwallow--; m.confirm = false; m.back = false }

  if (screen === 'title' || screen === 'keys') {
    drawTitle(dt)
    if (screen === 'title') {
      if (m.nav === 'up') moveMenu('title', -1)
      if (m.nav === 'down') moveMenu('title', 1)
      if ((m.nav === 'left' || m.nav === 'right') && menus.title.index === 2) $('btnLang').click()
      if (m.confirm) activate('title')
    } else if (!kcWaiting) {
      const mm = menus.keys
      const slotCount = kcRows.length * 2
      if (m.nav === 'up' || m.nav === 'down') {
        const d = m.nav === 'up' ? -1 : 1
        if (mm.index < slotCount) {
          const ni = mm.index + d * 2
          mm.index = ni < 0 ? slotCount + 1 : ni >= slotCount ? slotCount : ni
        } else {
          const ni = mm.index + d
          mm.index = ni < slotCount ? slotCount - 2 : ni > slotCount + 1 ? 0 : ni
        }
        focusMenu('keys'); sound.play('select')
      }
      if ((m.nav === 'left' || m.nav === 'right') && mm.index < slotCount) { mm.index ^= 1; focusMenu('keys'); sound.play('select') }
      if (m.confirm) activate('keys')
      if (m.back) $('btnKcBack').click()
    }
  } else if (screen === 'play') {
    game.update(dt, pin)
    game.draw(ctx)
    if (pin && pin.pauseP && game.state !== 'done') pause()
  } else if (screen === 'pause') {
    game.draw(ctx)
    ctx.fillStyle = 'rgba(5,2,12,0.55)'
    ctx.fillRect(0, 0, W, H)
    if (m.nav === 'up') moveMenu('pause', -1)
    if (m.nav === 'down') moveMenu('pause', 1)
    if (m.confirm) activate('pause')
    else if (m.back || (pin && pin.pauseP)) resume()
  } else if (screen === 'interlude') {
    drawInterlude(dt)
  } else if (screen === 'result') {
    if (game) game.draw(ctx)
    ctx.fillStyle = 'rgba(5,2,12,0.6)'
    ctx.fillRect(0, 0, W, H)
    if (m.nav === 'up') moveMenu('result', -1)
    if (m.nav === 'down') moveMenu('result', 1)
    if (m.confirm) activate('result')
  } else {
    ctx.fillStyle = '#05030b'
    ctx.fillRect(0, 0, W, H)
  }
  requestAnimationFrame(frame)
}

// pause when the page loses focus mid-fight
window.addEventListener('blur', () => { if (screen === 'play' && game && game.state === 'fight') pause() })
document.addEventListener('visibilitychange', () => { if (document.hidden && screen === 'play' && game && game.state === 'fight') pause() })

await document.fonts.ready.catch(() => {})
renderText()
showScreen('title')
sound.playMusic('title')
requestAnimationFrame(frame)
await palcade.ready()
// expose for automated checks
window.__crimson = { get game() { return game }, get screen() { return screen } }
