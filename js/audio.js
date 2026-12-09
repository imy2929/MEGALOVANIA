// Studio-rendered Audio Engine for MEGALOVANIA:
// Plays pre-rendered stereo WAV SFX (assets/audio/sfx/*.wav) and looping MP3 BGM (assets/audio/bgm/*.mp3)
// via Web Audio API, with seamless autoplay unlock, smooth crossfades, and polyphonic pitch variation.
const mtof = (n) => 440 * Math.pow(2, (n - 69) / 12)

const SFX_NAMES = [
  // Shigure (katana shimmer, sparks, roaring thunder)
  'sheath', 'warn', 'iai', 'zap', 'vanish', 'thousand',
  // Vermilla (majestic gothic orchestra, mirrors, bell)
  'whipWind', 'whip', 'glass', 'mirror', 'magic', 'shoot',
  'pillar', 'swordSpawn', 'swordFall', 'swordLand', 'charge', 'shatter', 'bell',
  // Combat & UI
  'slash', 'hit', 'bigHit', 'parry', 'guard',
  'jump', 'djump', 'land', 'dash', 'hurt', 'bossDown',
  'select', 'confirm', 'back', 'win', 'lose',
]

const BGM_URLS = {
  title: 'assets/audio/bgm/bgm_title.mp3',
  boss1: 'assets/audio/bgm/bgm_boss1_shigure.mp3',
  boss2: 'assets/audio/bgm/bgm_boss2_vermilla.mp3',
}

// Per-SFX mix trim (player combat SFX toned down so BGM & boss SFX shine)
const SFX_GAIN = {
  select: 0.38,
  confirm: 0.48,
  back: 0.42,
  jump: 0.28,
  djump: 0.32,
  land: 0.25,
  dash: 0.34,
  slash: 0.36,
  hit: 0.42,
  bigHit: 0.58,
  parry: 1.55,
  guard: 0.45,
  hurt: 0.52,
  sheath: 0.90,
  warn: 0.85,
  iai: 1.0,
  zap: 1.25,
  vanish: 0.82,
  thousand: 0.95,
  whipWind: 0.85,
  whip: 1.0,
  glass: 0.85,
  mirror: 0.85,
  magic: 0.88,
  shoot: 0.68,
  pillar: 0.96,
  swordSpawn: 0.68,
  swordFall: 0.90,
  swordLand: 0.82,
  charge: 0.95,
  shatter: 1.35,
  bell: 1.45,
  bossDown: 1.0,
  win: 1.15,
  lose: 1.05,
}

const RANDOM_PITCH_SFX = new Set([
  'slash', 'hit', 'zap', 'shoot', 'swordSpawn', 'swordFall', 'swordLand', 'glass', 'whip',
])

export class Sound {
  constructor() {
    const AC = window.AudioContext || window.webkitAudioContext
    this.ctx = new AC()
    const c = this.ctx

    this.master = c.createGain()
    this.master.gain.value = 0.78
    this.master.connect(c.destination)

    // Gentle mastering limiter so stacked boss SFX never clip
    this.comp = c.createDynamicsCompressor()
    this.comp.threshold.value = -10
    this.comp.knee.value = 12
    this.comp.ratio.value = 5
    this.comp.attack.value = 0.003
    this.comp.release.value = 0.18
    this.comp.connect(this.master)

    this.music = c.createGain()
    this.music.gain.value = 0.72
    this.music.connect(this.comp)

    this.sfxBus = c.createGain()
    this.sfxBus.gain.value = 0.95
    this.sfxBus.connect(this.comp)

    this.muted = false
    this.track = null
    this.pendingTrack = null
    this.bgmSource = null
    this.trackGain = null
    this.intensity = 0

    this.sfxBuffers = new Map()
    this.bgmBuffers = new Map()
    this.loadingPromises = new Map()

    this._preloadAll()
  }

  _preloadAll() {
    for (const name of SFX_NAMES) {
      this._loadBuffer(`assets/audio/sfx/${name}.wav?v=10`, this.sfxBuffers, name)
    }
    for (const [name, url] of Object.entries(BGM_URLS)) {
      this._loadBuffer(url, this.bgmBuffers, name).then(() => {
        if (this.pendingTrack === name && this.ctx.state === 'running') {
          this._startBgmBuffer(name)
        }
      })
    }
  }

  _loadBuffer(url, targetMap, key) {
    if (this.loadingPromises.has(url)) return this.loadingPromises.get(url)
    const p = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
        return res.arrayBuffer()
      })
      .then((ab) => this.ctx.decodeAudioData(ab))
      .then((buf) => {
        targetMap.set(key, buf)
        return buf
      })
      .catch((err) => {
        console.warn('Audio load failed:', url, err)
        return null
      })
    this.loadingPromises.set(url, p)
    return p
  }

  resume() {
    if (this.ctx.state !== 'running') {
      this.ctx.resume().then(() => {
        if (this.pendingTrack && !this.bgmSource) {
          this._startBgmBuffer(this.pendingTrack)
        }
      }).catch(() => {})
    } else if (this.pendingTrack && !this.bgmSource) {
      this._startBgmBuffer(this.pendingTrack)
    }
  }

  setMuted(m) {
    this.muted = m
    this.master.gain.setTargetAtTime(m ? 0 : 0.78, this.ctx.currentTime, 0.05)
  }

  // ---------- sound effects ----------
  play(name, opt = {}) {
    if (this.ctx.state !== 'running') return
    const buf = this.sfxBuffers.get(name)
    if (!buf) return

    const c = this.ctx
    const src = c.createBufferSource()
    src.buffer = buf

    let rate = opt.pitch || 1.0
    if (RANDOM_PITCH_SFX.has(name)) {
      rate *= 0.94 + Math.random() * 0.12
    }
    src.playbackRate.value = Math.max(0.5, Math.min(2.0, rate))

    const g = c.createGain()
    const baseVol = SFX_GAIN[name] ?? 0.8
    g.gain.value = baseVol * (opt.vol ?? 1.0)

    src.connect(g).connect(this.sfxBus)
    src.start(c.currentTime)

    // Briefly duck BGM on colossal Eclipse Bell or Just Parry so it cuts through cleanly
    if ((name === 'bell' || name === 'parry') && this.trackGain) {
      const now = c.currentTime
      const tg = this.trackGain.gain
      tg.cancelScheduledValues(now)
      tg.setValueAtTime(tg.value, now)
      if (name === 'bell') {
        tg.linearRampToValueAtTime(0.52, now + 0.04)
        tg.linearRampToValueAtTime(1.0, now + 1.4)
      } else {
        tg.linearRampToValueAtTime(0.58, now + 0.015)
        tg.linearRampToValueAtTime(1.0, now + 0.35)
      }
    }
  }

  // ---------- music ----------
  playMusic(name) {
    if (this.track === name && (this.bgmSource || this.pendingTrack === name)) return
    this.stopMusic(0.35)
    if (!BGM_URLS[name]) return
    this.track = name
    this.pendingTrack = name
    this.intensity = 0
    if (this.ctx.state === 'running' && this.bgmBuffers.has(name)) {
      this._startBgmBuffer(name)
    }
  }

  _startBgmBuffer(name) {
    if (this.pendingTrack !== name) return
    const buf = this.bgmBuffers.get(name)
    if (!buf || this.ctx.state !== 'running') return

    // Stop any previous source cleanly
    if (this.bgmSource) {
      try { this.bgmSource.stop() } catch {}
      this.bgmSource = null
    }

    const c = this.ctx
    const src = c.createBufferSource()
    src.buffer = buf
    src.loop = true

    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, c.currentTime)
    g.gain.linearRampToValueAtTime(1.0, c.currentTime + 0.55)

    src.connect(g).connect(this.music)
    src.start(c.currentTime)

    this.bgmSource = src
    this.trackGain = g
  }

  stopMusic(fade = 0.4) {
    this.pendingTrack = null
    this.track = null
    const src = this.bgmSource
    const g = this.trackGain
    this.bgmSource = null
    this.trackGain = null
    if (g && src) {
      const now = this.ctx.currentTime
      g.gain.cancelScheduledValues(now)
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now)
      g.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.05, fade))
      setTimeout(() => {
        try { src.stop() } catch {}
        try { g.disconnect() } catch {}
      }, Math.round(fade * 1000) + 120)
    }
  }

  // ---------- victory / defeat stings ----------
  sting(name) {
    if (this.ctx.state !== 'running') return
    this.stopMusic(0.35)
    const key = name === 'win' ? 'win' : 'lose'
    const buf = this.sfxBuffers.get(key)
    if (buf) {
      const c = this.ctx
      const src = c.createBufferSource()
      src.buffer = buf
      const g = c.createGain()
      g.gain.value = SFX_GAIN[key] ?? 1.1
      src.connect(g).connect(this.music)
      src.start(c.currentTime + 0.08)
    }
  }
}
