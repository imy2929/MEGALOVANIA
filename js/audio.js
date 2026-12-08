// Web Audio synth: scene music (step sequencer) and every sound effect, all made in code.
const mtof = (n) => 440 * Math.pow(2, (n - 69) / 12)

export class Sound {
  constructor() {
    const AC = window.AudioContext || window.webkitAudioContext
    this.ctx = new AC()
    const c = this.ctx
    this.master = c.createGain()
    this.master.gain.value = 0.55
    this.master.connect(c.destination)
    // gentle limiter so stacked effects never clip
    this.comp = c.createDynamicsCompressor()
    this.comp.threshold.value = -14
    this.comp.ratio.value = 6
    this.comp.attack.value = 0.003
    this.comp.release.value = 0.2
    this.comp.connect(this.master)
    this.music = c.createGain()
    this.music.gain.value = 0.42
    this.music.connect(this.comp)
    this.sfxBus = c.createGain()
    this.sfxBus.gain.value = 0.9
    this.sfxBus.connect(this.comp)
    // hall reverb from a generated impulse
    this.reverb = c.createConvolver()
    this.reverb.buffer = this.impulse(2.6, 2.4)
    this.revGain = c.createGain()
    this.revGain.gain.value = 0.32
    this.reverb.connect(this.revGain).connect(this.comp)
    this.noise = this.makeNoise()
    this.muted = false
    this.track = null
    this.step = 0
    this.nextTime = 0
    this.intensity = 0
    this.timer = null
  }

  resume() {
    if (this.ctx.state !== 'running') this.ctx.resume()
  }

  setMuted(m) {
    this.muted = m
    this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.05)
  }

  impulse(sec, decay) {
    const c = this.ctx
    const len = Math.floor(c.sampleRate * sec)
    const buf = c.createBuffer(2, len, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay)
    }
    return buf
  }

  makeNoise() {
    const c = this.ctx
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    return buf
  }

  // ---------- building blocks ----------
  out(bus, rev) {
    const g = this.ctx.createGain()
    g.connect(bus)
    if (rev) {
      const s = this.ctx.createGain()
      s.gain.value = rev
      g.connect(s).connect(this.reverb)
    }
    return g
  }

  tone({ type = 'sine', f = 440, f2 = null, t = this.ctx.currentTime, a = 0.005, d = 0.3, v = 0.2, bus = this.sfxBus, rev = 0, lp = null, lp2 = null, q = 1, detune = 0 }) {
    const c = this.ctx
    const o = c.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(f, t)
    if (detune) o.detune.value = detune
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + a + d)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(v, t + a)
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d)
    let node = o
    if (lp) {
      const fl = c.createBiquadFilter()
      fl.type = 'lowpass'
      fl.frequency.setValueAtTime(lp, t)
      if (lp2) fl.frequency.exponentialRampToValueAtTime(lp2, t + a + d)
      fl.Q.value = q
      node.connect(fl)
      node = fl
    }
    node.connect(g).connect(this.out(bus, rev))
    o.start(t)
    o.stop(t + a + d + 0.05)
  }

  burst({ t = this.ctx.currentTime, a = 0.002, d = 0.2, v = 0.3, type = 'bandpass', f = 2000, f2 = null, q = 1, bus = this.sfxBus, rev = 0, rate = 1 }) {
    const c = this.ctx
    const s = c.createBufferSource()
    s.buffer = this.noise
    s.playbackRate.value = rate
    const fl = c.createBiquadFilter()
    fl.type = type
    fl.frequency.setValueAtTime(f, t)
    if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + a + d)
    fl.Q.value = q
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(v, t + a)
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d)
    s.connect(fl).connect(g).connect(this.out(bus, rev))
    s.start(t, Math.random() * 1.5)
    s.stop(t + a + d + 0.05)
  }

  // ---------- sound effects ----------
  play(name, opt = {}) {
    if (this.ctx.state !== 'running') return
    const t = this.ctx.currentTime
    const r = () => 0.92 + Math.random() * 0.16
    switch (name) {
      case 'slash': {
        const p = r() * (opt.pitch || 1)
        this.burst({ t, d: 0.12, v: 0.32, type: 'bandpass', f: 1800 * p, f2: 6000 * p, q: 1.2, rev: 0.15 })
        this.tone({ t, type: 'sawtooth', f: 900 * p, f2: 300, d: 0.08, v: 0.05, lp: 3000 })
        break
      }
      case 'hit': {
        this.burst({ t, d: 0.09, v: 0.35, type: 'lowpass', f: 3500, q: 0.7 })
        this.tone({ t, type: 'sine', f: 180 * r(), f2: 55, d: 0.16, v: 0.35 })
        this.tone({ t, type: 'square', f: 520 * r(), f2: 200, d: 0.05, v: 0.05, lp: 2000 })
        break
      }
      case 'bigHit': {
        this.burst({ t, d: 0.25, v: 0.4, type: 'lowpass', f: 2500, f2: 300, q: 0.7, rev: 0.3 })
        this.tone({ t, type: 'sine', f: 140, f2: 35, d: 0.35, v: 0.45 })
        break
      }
      case 'parry': {
        const parts = [1, 2.76, 5.4, 8.93]
        parts.forEach((m, i) => this.tone({ t, type: 'sine', f: 1180 * m, d: 0.9 - i * 0.18, v: 0.13 / (i + 1), rev: 0.5 }))
        this.burst({ t, d: 0.05, v: 0.4, type: 'highpass', f: 3000, rev: 0.3 })
        this.tone({ t, type: 'triangle', f: 2360, f2: 2200, d: 0.5, v: 0.06, rev: 0.6 })
        break
      }
      case 'guard': {
        this.tone({ t, type: 'square', f: 330, f2: 260, d: 0.08, v: 0.08, lp: 1500 })
        this.burst({ t, d: 0.07, v: 0.25, type: 'bandpass', f: 1400, q: 2 })
        break
      }
      case 'jump': {
        this.burst({ t, d: 0.12, v: 0.12, type: 'bandpass', f: 600, f2: 2200, q: 1 })
        break
      }
      case 'djump': {
        this.burst({ t, d: 0.16, v: 0.14, type: 'bandpass', f: 900, f2: 3200, q: 1.5, rev: 0.2 })
        this.tone({ t, type: 'sine', f: 660, f2: 1320, d: 0.14, v: 0.05, rev: 0.3 })
        break
      }
      case 'land': {
        this.burst({ t, d: 0.06, v: 0.12, type: 'lowpass', f: 600 })
        break
      }
      case 'dash': {
        this.burst({ t, d: 0.2, v: 0.2, type: 'bandpass', f: 3000, f2: 700, q: 0.8, rev: 0.15 })
        break
      }
      case 'hurt': {
        this.tone({ t, type: 'square', f: 440, f2: 140, d: 0.22, v: 0.1, lp: 1800 })
        this.burst({ t, d: 0.12, v: 0.3, type: 'lowpass', f: 1800 })
        break
      }
      case 'sheath': {
        this.tone({ t, type: 'triangle', f: 2600, f2: 2400, d: 0.25, v: 0.06, rev: 0.4 })
        this.burst({ t, d: 0.03, v: 0.25, type: 'highpass', f: 4000 })
        break
      }
      case 'iai': {
        this.burst({ t, d: 0.35, v: 0.35, type: 'bandpass', f: 5000, f2: 900, q: 0.9, rev: 0.35 })
        this.tone({ t, type: 'sawtooth', f: 1400, f2: 120, d: 0.3, v: 0.06, lp: 4000, rev: 0.3 })
        break
      }
      case 'zap': {
        this.burst({ t, d: 0.18, v: 0.25, type: 'highpass', f: 2500, rev: 0.25 })
        this.tone({ t, type: 'sawtooth', f: 1800 * r(), f2: 400, d: 0.12, v: 0.05, lp: 5000 })
        break
      }
      case 'warn': {
        this.tone({ t, type: 'sine', f: 1320, d: 0.25, v: 0.05, rev: 0.4 })
        this.tone({ t: t + 0.02, type: 'sine', f: 1980, d: 0.2, v: 0.03, rev: 0.4 })
        break
      }
      case 'vanish': {
        this.burst({ t, d: 0.3, v: 0.16, type: 'bandpass', f: 1500, f2: 6000, q: 2, rev: 0.4 })
        break
      }
      case 'whipWind': {
        this.burst({ t, a: 0.25, d: 0.35, v: 0.12, type: 'bandpass', f: 400, f2: 1500, q: 2, rev: 0.2 })
        break
      }
      case 'whip': {
        this.burst({ t, d: 0.05, v: 0.6, type: 'highpass', f: 2000, rev: 0.4 })
        this.burst({ t: t + 0.01, d: 0.25, v: 0.25, type: 'bandpass', f: 1200, f2: 4000, q: 1 })
        this.tone({ t, type: 'square', f: 2200, f2: 600, d: 0.06, v: 0.06 })
        break
      }
      case 'glass': {
        for (let i = 0; i < 10; i++) {
          const tt = t + Math.random() * 0.25
          this.tone({ t: tt, type: 'sine', f: 2500 + Math.random() * 4000, d: 0.15 + Math.random() * 0.25, v: 0.04, rev: 0.5 })
        }
        this.burst({ t, d: 0.4, v: 0.3, type: 'highpass', f: 3500, rev: 0.4 })
        break
      }
      case 'mirror': {
        this.tone({ t, type: 'sine', f: 880, f2: 1760, d: 0.3, v: 0.06, rev: 0.6 })
        this.tone({ t, type: 'triangle', f: 1320, f2: 2640, d: 0.3, v: 0.04, rev: 0.6 })
        break
      }
      case 'magic': {
        this.tone({ t, type: 'sine', f: 300, f2: 900, a: 0.05, d: 0.35, v: 0.09, rev: 0.5 })
        this.tone({ t, type: 'triangle', f: 600, f2: 1800, a: 0.05, d: 0.3, v: 0.04, rev: 0.5 })
        break
      }
      case 'shoot': {
        this.tone({ t, type: 'sine', f: 900 * r(), f2: 300, d: 0.15, v: 0.07, rev: 0.25 })
        break
      }
      case 'pillar': {
        this.burst({ t, d: 0.5, v: 0.35, type: 'lowpass', f: 900, f2: 150, rev: 0.3 })
        this.tone({ t, type: 'sawtooth', f: 90, f2: 40, d: 0.45, v: 0.12, lp: 500 })
        break
      }
      case 'swordSpawn': {
        this.tone({ t, type: 'triangle', f: 1700 + Math.random() * 600, d: 0.12, v: 0.035, rev: 0.4 })
        break
      }
      case 'swordLand': {
        this.tone({ t, type: 'square', f: 1600 * r(), f2: 900, d: 0.08, v: 0.035, lp: 4000 })
        this.burst({ t, d: 0.06, v: 0.15, type: 'bandpass', f: 2500, q: 3 })
        break
      }
      case 'charge': {
        this.tone({ t, type: 'sawtooth', f: 110, f2: 880, a: 0.1, d: 1.2, v: 0.06, lp: 800, lp2: 5000, rev: 0.4 })
        break
      }
      case 'shatter': {
        this.burst({ t, d: 1.2, v: 0.45, type: 'highpass', f: 1800, rev: 0.6 })
        this.tone({ t, type: 'sine', f: 70, f2: 30, d: 0.8, v: 0.5 })
        for (let i = 0; i < 24; i++) {
          const tt = t + Math.random() * 0.6
          this.tone({ t: tt, type: 'sine', f: 2000 + Math.random() * 5000, d: 0.2 + Math.random() * 0.4, v: 0.035, rev: 0.6 })
        }
        break
      }
      case 'bossDown': {
        this.tone({ t, type: 'sine', f: 110, f2: 25, d: 1.6, v: 0.5 })
        this.burst({ t, d: 1.4, v: 0.4, type: 'lowpass', f: 2500, f2: 120, rev: 0.7 })
        ;[0, 0.12, 0.24].forEach((dt, i) => this.tone({ t: t + dt, type: 'triangle', f: mtof(74 + i * 5), d: 1.2, v: 0.07, rev: 0.8 }))
        break
      }
      case 'select': {
        this.tone({ t, type: 'triangle', f: 1760, d: 0.06, v: 0.05 })
        break
      }
      case 'confirm': {
        this.tone({ t, type: 'triangle', f: 1320, d: 0.1, v: 0.06, rev: 0.3 })
        this.tone({ t: t + 0.06, type: 'triangle', f: 1980, d: 0.18, v: 0.06, rev: 0.4 })
        break
      }
      case 'back': {
        this.tone({ t, type: 'triangle', f: 1100, f2: 700, d: 0.1, v: 0.05 })
        break
      }
      case 'bell': {
        // Deep resonant gothic cathedral bronze bell (authentic minor-third bell partials + clapper impact)
        const f0 = 146.83 * (opt.pitch || 1) // D3 heavy bronze church bell
        const partials = [
          [0.5, 3.6, 0.24],   // hum tone (octave below)
          [1.0, 3.1, 0.30],   // prime / fundamental
          [1.183, 2.5, 0.20], // minor third tierce (iconic gothic bell timbre)
          [1.506, 2.0, 0.14], // fifth quint
          [2.0, 1.7, 0.16],   // nominal octave
          [2.514, 1.2, 0.09], // upper bronze shimmer
          [3.011, 0.9, 0.07],
        ]
        for (const [m, dur, vol] of partials) {
          this.tone({ t, type: 'sine', f: f0 * m, d: dur, v: vol, rev: 1.0 })
        }
        // Heavy iron clapper strike transient
        this.tone({ t, type: 'triangle', f: f0 * 2.01, f2: f0 * 1.98, a: 0.002, d: 0.28, v: 0.22, rev: 0.9 })
        this.burst({ t, a: 0.002, d: 0.16, v: 0.38, type: 'bandpass', f: 1500, f2: 520, q: 1.6, rev: 0.8 })
        break
      }
    }
  }

  // ---------- music ----------
  playMusic(name) {
    if (this.track === name) return
    this.stopMusic()
    this.track = name
    this.intensity = 0
    const def = TRACKS[name]
    if (!def) return
    this.def = def
    this.step = 0
    this.nextTime = this.ctx.currentTime + 0.08
    this.trackGain = this.ctx.createGain()
    this.trackGain.gain.value = 0
    this.trackGain.gain.setTargetAtTime(1, this.ctx.currentTime, 0.3)
    this.trackGain.connect(this.music)
    this.timer = setInterval(() => this.schedule(), 25)
  }

  stopMusic(fade = 0.4) {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    if (this.trackGain) {
      const g = this.trackGain
      g.gain.setTargetAtTime(0, this.ctx.currentTime, fade / 3)
      setTimeout(() => g.disconnect(), fade * 1000 + 600)
    }
    this.trackGain = null
    this.track = null
  }

  schedule() {
    if (!this.trackGain || this.ctx.state !== 'running') return
    const spb = 60 / this.def.bpm / 4
    while (this.nextTime < this.ctx.currentTime + 0.15) {
      if (this.nextTime < this.ctx.currentTime - 0.2) this.nextTime = this.ctx.currentTime + 0.02
      this.def.step(this, this.step, this.nextTime, spb)
      this.step++
      this.nextTime += spb
    }
  }

  sting(name) {
    if (this.ctx.state !== 'running') return
    this.stopMusic(0.3)
    const t = this.ctx.currentTime + 0.05
    const bus = this.music
    if (name === 'win') {
      const seq = [62, 66, 69, 74, 78, 81, 86]
      seq.forEach((n, i) => this.harp(n, t + i * 0.09, 0.14, bus))
      ;[62, 66, 69, 74].forEach((n) => this.organ(n, t + 0.65, 2.4, 0.05, bus))
      this.tone({ t: t + 0.65, type: 'sine', f: mtof(86), d: 2.8, v: 0.07, rev: 0.9, bus })
    } else {
      const seq = [74, 70, 67, 62, 58]
      seq.forEach((n, i) => this.harp(n, t + i * 0.22, 0.12, bus))
      ;[50, 53, 57].forEach((n) => this.organ(n, t + 1.1, 3, 0.05, bus))
    }
  }

  // instruments (scheduled into the current track bus)
  get tb() { return this.trackGain || this.music }
  harp(n, t, v = 0.08, bus = this.tb) {
    this.tone({ t, type: 'square', f: mtof(n), d: 0.35, v: v * 0.5, lp: 3200, lp2: 600, bus, rev: 0.35 })
    this.tone({ t, type: 'sawtooth', f: mtof(n) * 2, d: 0.18, v: v * 0.2, lp: 5000, lp2: 1200, bus })
  }
  koto(n, t, v = 0.1, bus = this.tb) {
    const f = mtof(n)
    this.tone({ t, type: 'triangle', f: f * 1.02, f2: f, a: 0.002, d: 0.7, v, bus, rev: 0.4 })
    this.tone({ t, type: 'sawtooth', f: f * 2, d: 0.12, v: v * 0.25, lp: 4000, lp2: 800, bus })
  }
  organ(n, t, dur, v = 0.04, bus = this.tb) {
    const f = mtof(n)
    ;[1, 2, 4].forEach((m, i) => this.tone({ t, type: i ? 'sine' : 'triangle', f: f * m, a: 0.08, d: dur, v: v / (i + 1), bus, rev: 0.5 }))
  }
  pad(n, t, dur, v = 0.03, bus = this.tb) {
    const f = mtof(n)
    this.tone({ t, type: 'sawtooth', f, a: 0.2, d: dur, v, lp: 1200, bus, rev: 0.5, detune: -8 })
    this.tone({ t, type: 'sawtooth', f, a: 0.2, d: dur, v, lp: 1200, bus, rev: 0.5, detune: 8 })
  }
  bass(n, t, dur, v = 0.12, bus = this.tb) {
    this.tone({ t, type: 'sawtooth', f: mtof(n), d: dur, v, lp: 700, lp2: 200, q: 4, bus })
  }
  kick(t, v = 0.4, bus = this.tb) { this.tone({ t, type: 'sine', f: 140, f2: 42, d: 0.25, v, bus }) }
  taiko(t, v = 0.45, bus = this.tb) {
    this.tone({ t, type: 'sine', f: 95, f2: 48, d: 0.5, v, bus, rev: 0.3 })
    this.burst({ t, d: 0.08, v: v * 0.4, type: 'lowpass', f: 900, bus })
  }
  snare(t, v = 0.16, bus = this.tb) {
    this.burst({ t, d: 0.14, v, type: 'bandpass', f: 1800, q: 0.8, bus, rev: 0.2 })
    this.tone({ t, type: 'triangle', f: 220, f2: 160, d: 0.08, v: v * 0.6, bus })
  }
  hat(t, v = 0.05, bus = this.tb) { this.burst({ t, d: 0.04, v, type: 'highpass', f: 7500, bus }) }
}

// chord tables (MIDI)
const TITLE_CH = [[50, 53, 57], [46, 50, 53], [43, 46, 50], [45, 49, 52]]
const B2_CH = [[50, 53, 57], [43, 46, 50], [46, 50, 53], [45, 49, 52]]
// In-scale on E: E F A B C
const IN = [52, 53, 57, 59, 60, 64, 65, 69, 71, 72, 76]
const B1_MEL = [
  7, -1, 6, 5, 4, -1, 5, 4, 3, -1, 2, -1, 3, 4, 5, -1,
  7, -1, 8, 7, 6, 5, 6, -1, 5, -1, 4, 3, 4, -1, -1, -1,
  9, -1, 8, 7, 8, -1, 7, 6, 5, -1, 6, 5, 4, -1, 3, 4,
  5, -1, 4, 3, 2, -1, 3, -1, 0, -1, 1, 2, 0, -1, -1, -1,
]
const B1_BASS = [40, 40, 52, 40, 41, 41, 53, 41, 38, 38, 50, 38, 40, 40, 47, 52]
const B2_MEL = [
  74, -1, 72, 70, 69, -1, 70, -1, 67, -1, 65, -1, 64, 65, 67, -1,
  70, -1, 69, 67, 65, -1, 67, 69, 70, -1, 72, -1, 73, -1, -1, -1,
]

const TRACKS = {
  title: {
    bpm: 84,
    step(s, i, t, spb) {
      const bar = Math.floor(i / 16) % 4
      const k = i % 16
      const ch = TITLE_CH[bar]
      if (k === 0) {
        ch.forEach((n) => s.organ(n, t, spb * 16, 0.028))
        s.bass(ch[0] - 12, t, spb * 14, 0.05)
      }
      const arp = [0, 1, 2, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0, 2, 1, 2]
      const oct = k >= 8 ? 24 : 12
      s.harp(ch[arp[k]] + oct, t, 0.06)
      if (k === 0 && bar === 0) s.tone({ t, type: 'sine', f: mtof(86), d: 3, v: 0.03, bus: s.tb, rev: 0.9 })
    },
  },
  boss1: {
    bpm: 160,
    step(s, i, t, spb) {
      const k = i % 16
      const bar = Math.floor(i / 16) % 4
      const hot = s.intensity > 0
      // taiko groove
      if ([0, 3, 6, 10, 12].includes(k)) s.taiko(t, k === 0 ? 0.42 : 0.3)
      if (hot && (k === 14 || k === 15)) s.taiko(t, 0.22)
      if (k % 2 === 0) s.hat(t, 0.035)
      if (k === 4 || k === 12) s.snare(t, 0.1)
      // driving bass
      if (k % 2 === 0) s.bass(B1_BASS[(bar * 4 + k / 2) % 16] - (k % 4 === 2 ? 0 : 0), t, spb * 1.6, 0.09)
      // pad
      if (k === 0) {
        const root = [64, 65, 62, 64][bar]
        s.pad(root, t, spb * 16, 0.016)
        s.pad(root + 7, t, spb * 16, 0.012)
      }
      // koto melody
      const m = B1_MEL[i % 64]
      if (m >= 0) s.koto(IN[m] + 12, t, 0.075)
      if (hot && k % 4 === 2) s.koto(IN[(i / 2) % 5 | 0] + 24, t, 0.03)
    },
  },
  boss2: {
    bpm: 150,
    step(s, i, t, spb) {
      const k = i % 16
      const bar = Math.floor(i / 16) % 4
      const ch = B2_CH[bar]
      const hot = s.intensity > 0
      if (k === 0) {
        ch.forEach((n) => s.organ(n + 12, t, spb * 16, 0.03))
        s.organ(ch[0] - 12, t, spb * 16, 0.04)
      }
      if (k === 0 || k === 8 || (hot && k === 10)) s.kick(t, 0.38)
      if (k === 4 || k === 12) s.snare(t, 0.12)
      if (k % 2 === 1) s.hat(t, 0.03)
      if (k % 2 === 0) s.bass(ch[0] - 24 + (k % 4 === 2 ? 12 : 0), t, spb * 1.5, 0.08)
      const arp = [0, 1, 2, 1]
      s.harp(ch[arp[k % 4]] + 24, t, 0.045)
      if (hot || bar >= 2) {
        const m = B2_MEL[i % 32]
        if (m >= 0) s.tone({ t, type: 'sawtooth', f: mtof(m), a: 0.03, d: spb * 2.5, v: 0.035, lp: 2400, bus: s.tb, rev: 0.5 })
      }
    },
  },
}
