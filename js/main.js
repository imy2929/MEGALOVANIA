import { W, H, loadAssets, paintTitle } from './art.js'
import { Game, fmtTime } from './game.js'
import { Sound } from './audio.js'
import { messages } from './i18n.js'

function createStandalonePalcade() {
  const down = new Set()
  const justDown = new Set()
  window.addEventListener('keydown', (e) => {
    if (!down.has(e.code)) justDown.add(e.code)
    down.add(e.code)
  })
  window.addEventListener('keyup', (e) => down.delete(e.code))
  window.addEventListener('blur', () => { down.clear(); justDown.clear() })
  // Clear edge-triggered presses at the end of each animation frame
  const origRaf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (cb) => origRaf((ts) => { cb(ts); justDown.clear() })

  const keyLabel = (code) => {
    if (!code) return ''
    if (code.startsWith('Key')) return code.slice(3)
    if (code.startsWith('Digit')) return code.slice(5)
    return { Space: 'Space', ShiftLeft: 'L-Shift', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc' }[code] || code
  }

  return {
    i18n: {
      async create({ messages }) {
        let locale = (navigator.language || 'ja').startsWith('ja') ? 'ja' : 'en'
        const listeners = []
        return {
          get locale() { return locale },
          t(k, v) {
            let s = (messages[locale] && messages[locale][k]) || (messages.en && messages.en[k]) || k
            if (v) for (const [vk, vv] of Object.entries(v)) s = s.replaceAll(`{${vk}}`, vv)
            return s
          },
          setLocale(l) { locale = l; listeners.forEach((fn) => fn(l)) },
          onChange(fn) { listeners.push(fn) },
        }
      },
    },
    world: { analytics: { logOnboardingFunnelStep() {}, logFunnelStep() {} } },
    gameservice: {
      async start() {},
      async finish() {},
      save: {
        async get(k) { try { return JSON.parse(localStorage.getItem('cr_' + k)) } catch { return null } },
        async set(k, v) { try { localStorage.setItem('cr_' + k, JSON.stringify(v)) } catch {} },
      },
      scores: { async submit() {} },
    },
    input: {
      create(cfg) {
        return {
          pressed(a) { const ks = cfg[a]?.keys; return !!ks && ks.some((c) => justDown.has(c)) },
          held(a) { const ks = cfg[a]?.keys; return !!ks && ks.some((c) => down.has(c)) },
          stick() { return { x: 0, y: 0 } },
          label(a) { const ks = cfg[a]?.keys; return ks && ks[0] ? keyLabel(ks[0]) : '' },
          dispose() {},
        }
      },
    },
    async ready() {},
  }
}

let palcade
try {
  palcade = await Palcade.init({ startScreen: true })
} catch (e) {
  console.info('Running in standalone mode (outside Palcade):', e?.message || e)
  palcade = createStandalonePalcade()
}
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
const ACTIONS = ['left', 'right', 'jump', 'attack', 'dash', 'guard', 'pause']
const DEFAULT_KEYS = {
  left: ['ArrowLeft', ''],
  right: ['ArrowRight', ''],
  jump: ['ArrowUp', ''],
  attack: ['Space', 'KeyS'],
  dash: ['ShiftLeft', 'KeyA'],
  guard: ['ArrowDown', 'KeyD'],
  pause: ['Escape', 'KeyP'],
}
let keys = structuredClone(DEFAULT_KEYS)
let best = {}
try {
  const saved = await palcade.gameservice.save.get('keys_v2')
  if (saved && typeof saved === 'object') {
    for (const a of ACTIONS) if (Array.isArray(saved[a])) keys[a] = [saved[a][0] || '', saved[a][1] || '']
  }
  best = (await palcade.gameservice.save.get('bestByBoss')) || {}
} catch (e) {
  console.warn('save load failed', e)
}

function keyName(code) {
  if (!code) return '―'
  const ja = text.locale === 'ja'
  const map = {
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
    Space: 'Space', Enter: 'Enter', Escape: 'Esc', Backspace: 'BS', Tab: 'Tab',
    ShiftLeft: ja ? '左Shift' : 'L-Shift', ShiftRight: ja ? '右Shift' : 'R-Shift',
    ControlLeft: ja ? '左Ctrl' : 'L-Ctrl', ControlRight: ja ? '右Ctrl' : 'R-Ctrl',
    AltLeft: ja ? '左Alt' : 'L-Alt', AltRight: ja ? '右Alt' : 'R-Alt',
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
function actionKeys(a) {
  const list = [...new Set(keys[a].filter(Boolean).map(keyName))]
  return list.length ? list.join(' / ') : '―'
}
function moveKeys() {
  const l = keys.left.filter(Boolean).map(keyName)
  const r = keys.right.filter(Boolean).map(keyName)
  if (l.length <= 1 && r.length <= 1) return `${l[0] || '―'}${r[0] || '―'}`
  if (l.length === 2 && r.length === 2) return `${l[0]}${r[0]} / ${l[1]}${r[1]}`
  return `${l.join('/') || '―'}・${r.join('/') || '―'}`
}
function labels() {
  if (playInput && lastDevice !== 'keyboard') {
    const L = (a) => playInput.label(a)
    return { move: L('stick'), jump: L('jump'), dash: L('dash'), guard: L('guard'), attack: L('attack') }
  }
  return {
    move: moveKeys(),
    jump: actionKeys('jump'),
    dash: actionKeys('dash'),
    guard: actionKeys('guard'),
    attack: actionKeys('attack'),
  }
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
  const pads = navigator.getGamepads ? navigator.getGamepads() : []
  for (const gp of pads) {
    if (!gp) continue
    if (gp.buttons.some((b) => b.pressed) || gp.axes.some((v) => Math.abs(v) > 0.35)) {
      lastDevice = 'gamepad'
      break
    }
  }
  const st = playInput.stick('stick')
  let x = (playInput.held('right') ? 1 : 0) - (playInput.held('left') ? 1 : 0)
  if (x === 0 && Math.abs(st.x) > 0.3) x = Math.sign(st.x)
  return {
    x,
    down: false,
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

function showScreen(name, initialIndex = 0) {
  screen = name
  $('loading').classList.remove('show')
  for (const [k, el] of Object.entries(screens)) el.classList.toggle('show', k === name)
  $('hud').classList.toggle('show', name === 'play' || name === 'pause')
  const m = menus[name]
  if (m) { m.index = initialIndex; focusMenu(name) }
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
  $('controlsHint').textContent = t('controlsHint', labels())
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
  palcade.gameservice.save.set('keys_v2', keys).catch((e) => console.warn('save failed', e))
}

// ---------- practice boss-picker dock ----------
$('btnPickBoss1').onclick = () => challenge('boss1')
$('btnPickBoss2').onclick = () => challenge('boss2')

window.addEventListener('keydown', (e) => {
  if (screen !== 'play' || !game || game.mode !== 'practice') return
  if (e.code === 'Digit1' || e.code === 'Numpad1') { e.preventDefault(); challenge('boss1') }
  else if (e.code === 'Digit2' || e.code === 'Numpad2') { e.preventDefault(); challenge('boss2') }
  else if (e.code === 'Enter') {
    const pt = game.activePortal()
    if (pt) { e.preventDefault(); challenge(pt.id) }
  }
})

// ---------- pause ----------
setMenu('pause', [$('btnResume'), $('btnRetryBoss'), $('btnPausePractice'), $('btnPauseTitle')])
$('btnResume').onclick = () => resume()
$('btnRetryBoss').onclick = () => { sound.play('confirm'); retryBoss(false) }
$('btnPausePractice').onclick = () => { sound.play('back'); returnToPractice() }
$('btnPauseTitle').onclick = () => { sound.play('back'); abandonToTitle() }
$('btnPause').onclick = () => { if (screen === 'play') pause() }

// ---------- results ----------
setMenu('result', [$('btnRetry'), $('btnResultPractice'), $('btnResultTitle')])
$('btnRetry').onclick = () => {
  sound.play('confirm')
  if (lastResult && lastResult.win) challenge(lastChallenge)
  else retryBoss(true)
}
$('btnResultPractice').onclick = () => { sound.play(lastResult && lastResult.win ? 'confirm' : 'back'); enterPractice() }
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
  const bt = (k) => (best[k] && best[k].time ? fmtTime(best[k].time) : '―')
  $('bestTime').textContent = t('best', { boss1: bt('boss1'), boss2: bt('boss2') })
  $('kcTitle').textContent = t('kcTitle')
  $('kcPad').textContent = t('kcPad')
  $('btnKcReset').textContent = t('kcReset')
  $('btnKcBack').textContent = t('kcBack')
  renderKeys()
  $('pauseTitle').textContent = t('paused')
  $('btnResume').textContent = t('resume')
  $('btnRetryBoss').textContent = t('retryBoss')
  $('btnPausePractice').textContent = t('toPractice')
  $('btnPauseTitle').textContent = t('toTitle')
  $('btnPickBoss1').textContent = t('btnBoss1')
  $('btnPickBoss2').textContent = t('btnBoss2')
  $('btnPause').setAttribute('aria-label', t('paused'))
  renderResult()
  if (screen === 'interlude') $('interText').textContent = t('nextNight')
}
text.onChange(renderText)

// ---------------- game flow ----------------
let game = null
let runId = null
let lastChallenge = 'boss1'
let bossSnapshot = null
let continues = 0
let lastResult = null
let interT = 0
let busy = false

function updatePracticeBar() {
  const show = screen === 'play' && game && game.mode === 'practice'
  $('practiceBar').classList.toggle('show', !!show)
}

const env = {
  sound,
  t,
  labels,
  onBossDefeated(i) {
    if (runId) analytics.logFunnelStep('Run', runId, i + 2, i === 0 ? 'Beat Shigure' : 'Beat Vermilla')
    analytics.logOnboardingFunnelStep(i + 3, i === 0 ? 'Beat boss 1' : 'Beat boss 2')
    finishRun(true)
  },
  onLose() {
    finishRun(false)
  },
}

function enterPractice() {
  sound.resume()
  sound.music.gain.setTargetAtTime(0.42, sound.ctx.currentTime, 0.05)
  if (!game) game = new Game(env)
  makePlayInput()
  game.startPractice()
  showScreen('play')
  updatePracticeBar()
}

async function startRun() {
  if (busy) return
  sound.resume()
  sound.play('confirm')
  enterPractice()
}

async function challenge(choice) {
  if (busy) return
  busy = true
  lastChallenge = choice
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
  beginBoss(choice === 'boss2' ? 1 : 0)
}
function beginBoss(i) {
  bossSnapshot = { stage: i, stats: { ...game.stats } }
  makePlayInput()
  game.startBoss(i)
  showScreen('play')
  updatePracticeBar()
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
  const inPractice = game && game.mode === 'practice'
  $('btnRetryBoss').style.display = inPractice ? 'none' : ''
  $('btnPausePractice').style.display = inPractice ? 'none' : ''
  showScreen('pause')
  updatePracticeBar()
  sound.play('select')
  sound.music.gain.setTargetAtTime(0.12, sound.ctx.currentTime, 0.05)
}
function resume() {
  sound.play('confirm')
  sound.music.gain.setTargetAtTime(0.42, sound.ctx.currentTime, 0.05)
  showScreen('play')
  updatePracticeBar()
}
async function returnToPractice() {
  sound.music.gain.setTargetAtTime(0.42, sound.ctx.currentTime, 0.05)
  await palcade.gameservice.finish().catch((e) => console.warn(e))
  enterPractice()
}
async function abandonToTitle() {
  sound.music.gain.setTargetAtTime(0.42, sound.ctx.currentTime, 0.05)
  await palcade.gameservice.finish().catch((e) => console.warn(e))
  toTitle()
}
function toTitle() {
  disposePlayInput()
  showScreen('title')
  updatePracticeBar()
  renderText()
  sound.playMusic('title')
}

async function finishRun(win) {
  disposePlayInput()
  updatePracticeBar()
  const s = game.stats
  let pts = 100 - s.damage * 0.35 + s.parries * 3 - Math.max(0, s.time - 150) / 3 - continues * 20
  if (!win) pts = -1
  const rank = !win ? '―' : pts >= 92 ? 'S' : pts >= 72 ? 'A' : pts >= 50 ? 'B' : 'C'
  let newBest = false
  if (win) {
    sound.sting('win')
    const key = game.stage === 1 ? 'boss2' : 'boss1'
    const prev = best[key]
    if (!prev || !prev.time || s.time < prev.time) {
      newBest = true
      best[key] = { time: s.time, rank }
      palcade.gameservice.save.set('bestByBoss', best).catch((e) => console.warn(e))
    }
    if (runId) analytics.logFunnelStep('Run', runId, 4, 'Cleared')
  } else {
    sound.sting('lose')
  }
  lastResult = { win, time: s.time, damage: s.damage, parries: s.parries, rank, newBest, continues }
  renderResult()
  const focusIdx = win ? Math.max(0, menus.result.items.indexOf($('btnResultPractice'))) : 0
  showScreen('result', focusIdx)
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
  $('btnRetry').classList.toggle('primary', !r.win)
  $('btnResultPractice').textContent = t('toPractice')
  $('btnResultPractice').classList.toggle('primary', r.win)
  $('btnResultTitle').textContent = t('toTitle')
}

// ---------------- title scene ----------------
let titleBg = null
const titleFx = []
let titleT = 0
function drawTitle(dt) {
  titleT += dt
  if (!titleBg) titleBg = paintTitle()
  // Subtle slow cinematic breathing zoom on the key visual
  const zoom = 1.015 + Math.sin(titleT * 0.45) * 0.008
  const ox = (W - W * zoom) / 2
  const oy = (H - H * zoom) / 2
  ctx.drawImage(titleBg, ox, oy, W * zoom, H * zoom)

  // Subtle right-side contrast scrim so title logo & menu read crisply over the blazing crimson wing
  const scrim = ctx.createLinearGradient(520, 0, W, 0)
  scrim.addColorStop(0, 'rgba(6,2,10,0)')
  scrim.addColorStop(0.45, 'rgba(8,2,12,0.34)')
  scrim.addColorStop(1, 'rgba(6,2,10,0.48)')
  ctx.fillStyle = scrim
  ctx.fillRect(520, 0, W - 520, H)

  // Pulsing flame-wing & crimson-eye shimmer matching the key visual
  ctx.globalCompositeOperation = 'lighter'
  const wg = ctx.createRadialGradient(900, 285, 30, 900, 285, 330)
  wg.addColorStop(0, `rgba(255,90,35,${0.14 + Math.sin(titleT * 2.2) * 0.05})`)
  wg.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = wg
  ctx.fillRect(540, 0, 740, 620)

  const eg = ctx.createRadialGradient(274, 200, 4, 274, 200, 68)
  eg.addColorStop(0, `rgba(255,75,30,${0.22 + Math.sin(titleT * 3.4) * 0.08})`)
  eg.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = eg
  ctx.fillRect(190, 120, 170, 170)
  ctx.globalCompositeOperation = 'source-over'

  // Rising glowing fire embers, crimson petals, and distant bats following the flame wing sweep
  if (Math.random() < dt * 18) {
    const r = Math.random()
    const k = r < 0.62 ? 'ember' : r < 0.85 ? 'petal' : 'bat'
    titleFx.push({
      k,
      x: k === 'ember' ? 320 + Math.random() * 940 : Math.random() < 0.45 ? -20 : Math.random() * W,
      y: k === 'ember' ? H * 0.45 + Math.random() * (H * 0.6) : Math.random() * 340 - 40,
      vx: k === 'ember' ? 45 + Math.random() * 75 : 40 + Math.random() * 60,
      vy: k === 'ember' ? -(45 + Math.random() * 75) : 14 + Math.random() * 32,
      r: Math.random() * 6,
      s: 2 + Math.random() * 3.5,
      life: 11,
    })
  }
  for (const p of titleFx) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt + Math.sin(titleT * 2 + p.r) * 0.4; p.r += dt * 3
    if (p.k === 'petal') {
      ctx.fillStyle = '#ff4d7a'
      ctx.globalAlpha = 0.78
      ctx.beginPath(); ctx.ellipse(p.x, p.y, p.s * 1.4, p.s * 0.55 + Math.abs(Math.sin(p.r)) * 1.2, p.r, 0, Math.PI * 2); ctx.fill()
    } else if (p.k === 'ember') {
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = p.s > 3.6 ? '#ffd166' : '#ff5528'
      ctx.globalAlpha = 0.85 * Math.min(1, p.life / 2)
      ctx.beginPath()
      ctx.moveTo(p.x, p.y - p.s * 0.9); ctx.lineTo(p.x + p.s * 0.45, p.y); ctx.lineTo(p.x, p.y + p.s * 0.9); ctx.lineTo(p.x - p.s * 0.45, p.y)
      ctx.closePath(); ctx.fill()
      ctx.globalCompositeOperation = 'source-over'
    } else {
      ctx.fillStyle = '#07030e'
      ctx.globalAlpha = 0.9
      const f = Math.sin(titleT * 18 + p.r) * 5
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 9, p.y - f); ctx.lineTo(p.x - 4, p.y + 2); ctx.lineTo(p.x, p.y + 3); ctx.lineTo(p.x + 4, p.y + 2); ctx.lineTo(p.x + 9, p.y - f); ctx.fill()
    }
  }
  ctx.globalAlpha = 1
  for (let i = titleFx.length - 1; i >= 0; i--) if (titleFx[i].life <= 0 || titleFx[i].x > W + 30 || titleFx[i].y > H + 30 || titleFx[i].y < -60) titleFx.splice(i, 1)

  // Subtle right-side dark radial vignette behind UI for maximum typography legibility
  const uiVig = ctx.createRadialGradient(930, 380, 60, 930, 380, 420)
  uiVig.addColorStop(0, 'rgba(6,2,14,0.45)')
  uiVig.addColorStop(1, 'rgba(6,2,14,0)')
  ctx.fillStyle = uiVig
  ctx.fillRect(520, 0, 760, H)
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

await Promise.all([
  document.fonts.ready.catch(() => {}),
  loadAssets(),
])
titleBg = paintTitle()
renderText()
showScreen('title')
sound.playMusic('title')
requestAnimationFrame(frame)
await palcade.ready()
// expose for automated checks
window.__crimson = { get game() { return game }, get screen() { return screen } }

const preview = new URLSearchParams(location.search).get('preview')
if (['boss1', 'boss2', 'ult', 'whip', 'swords', 'bell', 'iai', 'thousand'].includes(preview)) {
  if (!game) game = new Game(env)
  game.newRun()
  const isB1 = preview === 'boss1' || preview === 'iai' || preview === 'thousand'
  beginBoss(isB1 ? 0 : 1)
  if (preview !== 'boss1' && preview !== 'boss2') {
    game.state = 'fight'; game.fade = 0; game.banner = null; game.cutinData = null
    game.boss.active = true
    const map = { ult: 'ultimate', whip: 'whipAtk', swords: 'swords', bell: 'pillars', iai: 'iai', thousand: 'thousand' }
    game.boss.routine = game.boss[map[preview]]()
    game.boss.waitT = 0; game.boss.waitFn = null
  }
}
