import { W, H, GROUND, SPECS, basePose, drawCharacter, drawMirror, drawSword, paintShrine, paintCathedral } from './art.js'

const TAU = Math.PI * 2
const rand = (a, b) => a + Math.random() * (b - a)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const lerp = (a, b, t) => a + (b - a) * t
const easeOut = (t) => 1 - Math.pow(1 - t, 3)
const LEFT = 40
const RIGHT = W - 40
export const FONT = '"Cinzel", "Shippori Mincho B1", serif'
const font = (px, w = 700) => `${w} ${px}px ${FONT}`

// ---------- collision ----------
function rectRect(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}
function circleRect(cx, cy, r, b) {
  const nx = clamp(cx, b.x, b.x + b.w)
  const ny = clamp(cy, b.y, b.y + b.h)
  return (cx - nx) ** 2 + (cy - ny) ** 2 <= r * r
}
function lineRect(x1, y1, x2, y2, w, b) {
  const len = Math.hypot(x2 - x1, y2 - y1)
  const n = Math.max(2, Math.ceil(len / 8))
  for (let i = 0; i <= n; i++) {
    const t = i / n
    if (circleRect(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, w / 2, b)) return true
  }
  return false
}
function hazardHits(h, box) {
  if (h.shape === 'rect') return rectRect(h, box)
  if (h.shape === 'circle') return circleRect(h.x, h.y, h.r, box)
  if (h.shape === 'line') return lineRect(h.x1, h.y1, h.x2, h.y2, h.w, box)
  if (h.shape === 'screen') return true
  return false
}
function lineThrough(px, py, ang) {
  const L = 1800
  return { x1: px - Math.cos(ang) * L, y1: py - Math.sin(ang) * L, x2: px + Math.cos(ang) * L, y2: py + Math.sin(ang) * L }
}

// ---------- glow sprites ----------
const glowCache = new Map()
function glowSprite(color) {
  let c = glowCache.get(color)
  if (c) return c
  c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, color)
  gr.addColorStop(0.35, color + '88')
  gr.addColorStop(1, color + '00')
  g.fillStyle = gr
  g.fillRect(0, 0, 64, 64)
  glowCache.set(color, c)
  return c
}
function glow(ctx, x, y, r, color, a = 1) {
  ctx.globalAlpha = a
  ctx.drawImage(glowSprite(color), x - r, y - r, r * 2, r * 2)
  ctx.globalAlpha = 1
}

function handPos(spec, pose, x, y, dir, back = false) {
  const s = spec.scale
  const nx = Math.sin(pose.lean) * 32
  const ny = -44 - Math.cos(pose.lean) * 32
  const shX = nx - Math.sin(pose.lean) * 3 + (back ? -2 : 2)
  const shY = ny + Math.cos(pose.lean) * 3 + 2
  const a = back ? pose.shB : pose.shF
  const e = back ? pose.elB : pose.elF
  const ex = shX + Math.sin(a) * 15, ey = shY + Math.cos(a) * 15
  const hx = ex + Math.sin(a + e) * 14, hy = ey + Math.cos(a + e) * 14
  return { x: x + dir * s * hx, y: y + s * (hy + pose.bob) }
}

// =====================================================================
// Player
// =====================================================================
const PC = {
  accel: 3000, airAccel: 2300, maxRun: 340, friction: 2600, airFriction: 520,
  gravity: 2300, jumpV: 800, djumpV: 730, maxFall: 1150,
  dashV: 860, dashT: 0.17, dashCD: 0.3, dashIF: 0.16, parryWin: 0.2,
}

class Player {
  constructor(g) {
    this.g = g
    this.spec = SPECS.noctia
    this.reset()
  }
  reset() {
    this.x = 260; this.y = GROUND; this.vx = 0; this.vy = 0
    this.dir = 1; this.onGround = true; this.jumps = 0; this.airDashes = 1
    this.hp = 100; this.maxHp = 100; this.hpShown = 100
    this.dashT = 0; this.dashCD = 0; this.dashIF = 0; this.dashDir = 1
    this.attackT = -1; this.attackKind = 0; this.combo = 0; this.comboWindow = 0; this.hitSet = new Set()
    this.guarding = false; this.parryT = 0; this.guardFlash = 0
    this.crouch = false
    this.iframes = 0; this.hurtT = 0; this.dead = false; this.deadT = 0
    this.coyote = 0; this.jumpBuf = 0; this.runPh = 0; this.t = 0; this.landT = 0
    this.afterT = 0; this.pose = basePose(); this.flash = 0; this.squash = 1
  }
  box() {
    if (this.crouch) return { x: this.x - 15, y: this.y - 64, w: 30, h: 62 }
    return { x: this.x - 14, y: this.y - 114, w: 28, h: 110 }
  }
  update(dt, inp) {
    const g = this.g
    this.t += dt
    this.iframes = Math.max(0, this.iframes - dt)
    this.dashCD = Math.max(0, this.dashCD - dt)
    this.dashIF = Math.max(0, this.dashIF - dt)
    this.parryT = Math.max(0, this.parryT - dt)
    this.flash = Math.max(0, this.flash - dt)
    this.comboWindow = Math.max(0, this.comboWindow - dt)
    this.guardFlash = Math.max(0, this.guardFlash - dt)
    this.squash = lerp(this.squash, 1, Math.min(1, dt * 12))
    if (this.dead) {
      this.deadT += dt
      this.vy = Math.min(this.vy + PC.gravity * dt, PC.maxFall)
      this.vx *= 0.92
      this.y = Math.min(GROUND, this.y + this.vy * dt)
      this.x = clamp(this.x + this.vx * dt, LEFT, RIGHT)
      return
    }
    const control = this.hurtT <= 0 && g.controlsOn
    this.hurtT = Math.max(0, this.hurtT - dt)
    const ix = control ? inp.x : 0

    // ---- buffers ----
    if (control && inp.jumpP) this.jumpBuf = 0.12
    this.jumpBuf = Math.max(0, this.jumpBuf - dt)
    this.coyote = this.onGround ? 0.08 : Math.max(0, this.coyote - dt)

    // ---- guard ----
    const wantGuard = control && inp.guardH && this.dashT <= 0
    if (control && inp.guardP && this.dashT <= 0) {
      this.parryT = PC.parryWin
      this.attackT = -1
    }
    this.guarding = wantGuard
    this.crouch = control && inp.down && this.onGround && !this.guarding && this.dashT <= 0 && this.attackT < 0

    // ---- dash ----
    if (control && inp.dashP && this.dashCD <= 0 && (this.onGround || this.airDashes > 0)) {
      const d = ix !== 0 ? Math.sign(ix) : this.dir
      this.dir = d
      this.dashDir = d
      this.dashT = PC.dashT
      this.dashIF = PC.dashIF
      this.dashCD = PC.dashCD
      this.attackT = -1
      this.guarding = false
      if (!this.onGround) this.airDashes--
      this.vy = 0
      g.sound.play('dash')
      g.ring(this.x - d * 10, this.y - 56, 10, 60, '#ff2a55', 0.25)
      for (let i = 0; i < 8; i++) g.spark(this.x, this.y - rand(10, 80), -d * rand(200, 500), rand(-40, 40), '#ff5a7a', 0.25)
    }
    if (this.dashT > 0) {
      this.dashT -= dt
      this.vx = this.dashDir * PC.dashV
      this.vy = 0
      this.afterT -= dt
      if (this.afterT <= 0) { this.afterT = 0.022; g.afterimage(this, '#ff2a55', 0.25) }
      if (this.dashT <= 0) this.vx = this.dashDir * PC.maxRun * 1.15
    } else {
      // ---- run with inertia ----
      const busy = this.guarding || this.crouch
      const acc = this.onGround ? PC.accel : PC.airAccel
      const max = this.attackT >= 0 && this.onGround ? PC.maxRun * 0.35 : PC.maxRun
      if (ix !== 0 && !busy) {
        if (this.attackT < 0) this.dir = Math.sign(ix)
        const target = ix * max
        const a = Math.sign(target - this.vx) === Math.sign(this.vx) || this.vx === 0 ? acc : acc * 1.6
        if (this.vx < target) this.vx = Math.min(target, this.vx + a * dt)
        else if (this.vx > target) this.vx = Math.max(target, this.vx - a * dt * (Math.abs(this.vx) > max ? 0.5 : 1))
      } else {
        const fr = (this.onGround ? PC.friction * (busy ? 1.4 : 1) : PC.airFriction) * dt
        if (Math.abs(this.vx) <= fr) this.vx = 0
        else this.vx -= Math.sign(this.vx) * fr
      }
      if (busy && ix !== 0 && this.attackT < 0) this.dir = Math.sign(ix)

      // ---- jump ----
      if (this.jumpBuf > 0 && !this.guarding) {
        if (this.onGround || this.coyote > 0) {
          this.vy = -PC.jumpV; this.onGround = false; this.coyote = 0; this.jumps = 1; this.jumpBuf = 0
          this.squash = 1.25
          g.sound.play('jump')
          for (let i = 0; i < 6; i++) g.dust(this.x, this.y)
        } else if (this.jumps < 2) {
          this.vy = -PC.djumpV; this.jumps = 2; this.jumpBuf = 0
          this.squash = 1.2
          g.sound.play('djump')
          g.batBurst(this.x, this.y - 30)
        }
      }
      if (!inp.jumpH && this.vy < -320) this.vy = -320
      this.vy = Math.min(this.vy + PC.gravity * dt, PC.maxFall)
    }

    // ---- attack ----
    if (control && inp.attackP && this.dashT <= 0 && !this.guarding && (this.attackT < 0 || this.attackT > this.attackDur() * 0.55)) {
      this.crouch = false
      if (this.onGround) {
        this.combo = this.comboWindow > 0 && this.combo < 3 && this.attackKind !== 4 ? this.combo + 1 : 1
        this.attackKind = this.combo
        this.vx += this.dir * (this.combo === 3 ? 260 : 120)
      } else {
        this.attackKind = 4
        this.combo = 0
      }
      if (ix !== 0) this.dir = Math.sign(ix)
      this.attackT = 0
      this.hitSet.clear()
      g.sound.play('slash', { pitch: this.attackKind === 3 ? 0.8 : 1 + this.combo * 0.06 })
      g.slashFx(this)
    }
    if (this.attackT >= 0) {
      this.attackT += dt
      const d = this.attackDur()
      const a0 = d * 0.12, a1 = d * 0.55
      if (this.attackT >= a0 && this.attackT <= a1) g.playerHitCheck(this, this.attackBox())
      if (this.attackT >= d) {
        this.attackT = -1
        this.comboWindow = this.attackKind === 3 ? 0 : 0.28
        if (this.attackKind === 3) this.combo = 0
      }
    }

    // ---- integrate ----
    this.x += this.vx * dt
    this.y += this.vy * dt
    if (this.x < LEFT) { this.x = LEFT; this.vx = Math.max(0, this.vx) }
    if (this.x > RIGHT) { this.x = RIGHT; this.vx = Math.min(0, this.vx) }
    const wasGround = this.onGround
    if (this.y >= GROUND) {
      this.y = GROUND
      if (!wasGround) {
        this.squash = 0.78
        this.landT = 0.12
        g.sound.play('land')
        for (let i = 0; i < 5; i++) g.dust(this.x, this.y)
      }
      this.vy = 0; this.onGround = true; this.jumps = 0; this.airDashes = 1
    } else {
      this.onGround = false
    }
    if (this.y < 40) { this.y = 40; this.vy = Math.max(0, this.vy) }
    this.landT = Math.max(0, this.landT - dt)
    this.hpShown = lerp(this.hpShown, this.hp, Math.min(1, dt * 3))
    this.makePose(dt)
  }
  attackDur() { return [0, 0.24, 0.24, 0.34, 0.3][this.attackKind] }
  attackBox() {
    const d = this.dir
    if (this.attackKind === 3) return { x: d > 0 ? this.x : this.x - 130, y: this.y - 100, w: 130, h: 54 }
    if (this.attackKind === 4) return { x: d > 0 ? this.x - 24 : this.x - 88, y: this.y - 160, w: 112, h: 170 }
    return { x: d > 0 ? this.x : this.x - 100, y: this.y - 128, w: 100, h: 124 }
  }
  attackDamage() { return [0, 10, 11, 18, 12][this.attackKind] }
  makePose(dt) {
    const p = basePose()
    const t = this.t
    p.wind = clamp(-this.vx / 400, -1, 1) * -1 + 0.2
    p.wind = clamp(Math.abs(this.vx) / 380, 0, 1) * 0.9 + 0.1
    p.flutter = Math.min(2, Math.abs(this.vx) / 200 + (this.onGround ? 0 : 1))
    p.squash = this.squash
    if (this.dead) {
      p.lean = -0.6 - Math.min(1, this.deadT) * 0.9
      p.shF = -0.5; p.elF = 0.2; p.shB = -0.8
      p.legF = 0.9; p.kneeF = -0.4
      p.bob = Math.min(1, this.deadT * 2) * 30
      p.wpnOn = this.deadT < 0.3
      this.pose = p
      return
    }
    if (this.hurtT > 0) {
      p.lean = -0.45; p.shF = -0.6; p.elF = 0.8; p.shB = -1.2; p.elB = 0.6
      p.legF = 0.4; p.kneeF = -0.6; p.legB = -0.3
    } else if (this.dashT > 0) {
      p.lean = 0.55; p.shF = -1.1; p.elF = 0.2; p.wpn = 0.2; p.shB = -1.3
      p.legF = 0.5; p.kneeF = -1.4; p.legB = -0.9; p.kneeB = -0.4; p.bob = -4
    } else if (this.attackT >= 0) {
      const k = clamp(this.attackT / this.attackDur(), 0, 1)
      const e = easeOut(Math.min(1, k / 0.5))
      if (this.attackKind === 1) {
        p.shF = lerp(2.8, 0.5, e); p.elF = lerp(0.6, 0.1, e); p.wpn = lerp(0.2, 0.4, e); p.lean = lerp(-0.1, 0.35, e)
        p.legF = 0.6; p.kneeF = -0.3; p.legB = -0.5; p.kneeB = -0.2
      } else if (this.attackKind === 2) {
        p.shF = lerp(0.3, 2.5, e); p.elF = lerp(0.4, -0.2, e); p.wpn = lerp(0.9, 0.2, e); p.lean = lerp(0.3, -0.05, e)
        p.legF = 0.5; p.kneeF = -0.5; p.legB = -0.6; p.kneeB = -0.1
      } else if (this.attackKind === 3) {
        p.shF = lerp(0.8, 1.55, e); p.elF = lerp(1.6, 0, e); p.wpn = 0; p.lean = lerp(-0.1, 0.5, e)
        p.legF = 0.95; p.kneeF = -0.4; p.legB = -0.9; p.kneeB = 0; p.bob = 4
        p.shB = -1.4; p.elB = 0.3
      } else {
        const ang = lerp(3.4, -0.6, e)
        p.shF = ang; p.elF = 0.1; p.wpn = 0.3; p.lean = 0.2
        p.legF = 0.8; p.kneeF = -1.3; p.legB = 0.2; p.kneeB = -1.2
      }
    } else if (this.guarding) {
      p.shF = 1.3; p.elF = 1.5; p.wpn = 0.7; p.shB = 1.0; p.elB = 1.6; p.lean = 0.05
      p.legF = 0.35; p.kneeF = -0.35; p.legB = -0.35; p.kneeB = -0.1; p.bob = 3
    } else if (this.crouch) {
      p.bob = 18; p.legF = 1.3; p.kneeF = -2.3; p.legB = 0.6; p.kneeB = -2.4; p.lean = 0.3
      p.shF = 0.8; p.elF = 0.6; p.wpn = 0.9
    } else if (!this.onGround) {
      if (this.vy < 0) {
        p.legF = 0.8; p.kneeF = -1.4; p.legB = -0.1; p.kneeB = -1.0
        p.shF = 2.0 - (this.jumps > 1 ? Math.sin(t * 20) * 0.3 : 0); p.elF = 0.4; p.shB = -2.2; p.elB = 0.3
      } else {
        p.legF = 0.35; p.kneeF = -0.3; p.legB = -0.25; p.kneeB = -0.5
        p.shF = 1.5; p.elF = 0.5; p.shB = -1.6; p.elB = 0.4
      }
      p.lean = clamp(this.vx * this.dir / 1600, -0.2, 0.25)
    } else if (Math.abs(this.vx) > 30) {
      this.runPh += Math.abs(this.vx) * dt * 0.042
      const ph = this.runPh
      const amt = clamp(Math.abs(this.vx) / PC.maxRun, 0.3, 1)
      p.legF = Math.sin(ph) * 0.8 * amt; p.kneeF = -Math.max(0, Math.cos(ph)) * 1.3 * amt - 0.1
      p.legB = Math.sin(ph + Math.PI) * 0.8 * amt; p.kneeB = -Math.max(0, Math.cos(ph + Math.PI)) * 1.3 * amt - 0.1
      p.shF = -Math.sin(ph) * 0.7 * amt + 0.3; p.elF = 0.8; p.wpn = 0.3
      p.shB = Math.sin(ph) * 0.8 * amt; p.elB = 0.9
      p.lean = 0.22 * amt; p.bob = -Math.abs(Math.sin(ph)) * 3
      // skid if moving opposite to facing
      if (Math.sign(this.vx) !== this.dir) { p.lean = -0.3; p.legF = 0.7; p.kneeF = -0.2 }
    } else {
      p.bob = Math.sin(t * 2.6) * 1.2 + (this.landT > 0 ? 5 : 0)
      p.shF = 0.35 + Math.sin(t * 2.6) * 0.04; p.elF = 0.45; p.wpn = 0.95
      p.shB = -0.1; p.elB = 0.35
      p.legF = 0.15; p.kneeF = -0.05; p.legB = -0.12; p.kneeB = -0.05
    }
    this.pose = p
  }
  draw(ctx) {
    const g = this.g
    if (this.iframes > 0 && !this.dead && Math.floor(this.t * 30) % 2 === 0) ctx.globalAlpha = 0.45
    drawCharacter(ctx, this.spec, this.pose, this.x, this.y, this.dir, null, this.t)
    ctx.globalAlpha = 1
    if (this.flash > 0) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = this.flash * 5
      drawCharacter(ctx, this.spec, this.pose, this.x, this.y, this.dir, '#ffffff', this.t)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
    if (this.guarding) {
      // crimson bat-wing barrier
      const x = this.x + this.dir * 22, y = this.y - 50
      const pulse = this.parryT > 0 ? 1 : 0.55
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.translate(x, y)
      ctx.scale(this.dir, 1)
      ctx.strokeStyle = this.parryT > 0 ? '#ffd0dc' : '#ff2a55'
      ctx.globalAlpha = pulse
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(0, -48)
      ctx.quadraticCurveTo(18, -20, 12, 0)
      ctx.quadraticCurveTo(18, 22, 0, 46)
      ctx.stroke()
      ctx.globalAlpha = pulse * 0.25
      ctx.fillStyle = '#ff2a55'
      ctx.beginPath(); ctx.ellipse(4, 0, 14, 48, 0, 0, TAU); ctx.fill()
      ctx.restore()
      ctx.globalAlpha = 1
      if (this.parryT > 0) glow(ctx, x, y, 50, '#ff6b8a', this.parryT / PC.parryWin * 0.8)
    }
    void g
  }
}

// =====================================================================
// Bosses
// =====================================================================
class Boss {
  constructor(g, spec, hp) {
    this.g = g
    this.spec = spec
    this.maxHp = hp; this.hp = hp; this.hpShown = hp
    this.x = W - 280; this.y = GROUND; this.dir = -1
    this.anim = 'idle'; this.animT = 0; this.t = 0
    this.pose = basePose()
    this.visible = true; this.intangible = false; this.alpha = 1
    this.routine = null; this.waitT = 0; this.waitFn = null
    this.flash = 0; this.stagger = 0; this.phase2 = false; this.pendingPhase = false
    this.last = ''; this.afterT = 0; this.trail = 0; this.trailColor = '#8a4dff'
    this.dead = false; this.active = false
  }
  P(a, b) { return this.phase2 ? b : a }
  get player() { return this.g.player }
  face() { this.dir = this.player.x >= this.x ? 1 : -1 }
  setAnim(a) { if (this.anim !== a) { this.anim = a; this.animT = 0 } }
  box() {
    const s = this.spec.scale
    return { x: this.x - 18 * s, y: this.y - 98 * s, w: 36 * s, h: 96 * s }
  }
  damage(n) {
    if (this.dead || this.intangible || !this.visible) return false
    const m = this.stagger > 0 ? 1.5 : 1
    this.hp = Math.max(0, this.hp - n * m)
    this.flash = 0.09
    if (this.hp <= 0) { this.die(); return true }
    if (!this.phase2 && this.hp <= this.maxHp * 0.5) { this.phase2 = true; this.pendingPhase = true }
    this.onDamaged()
    return true
  }
  onDamaged() {}
  staggerFor(sec) {
    if (this.dead) return
    this.stagger = sec
    this.routine = this.staggerRoutine(sec)
    this.waitT = 0; this.waitFn = null
  }
  *staggerRoutine(sec) {
    const g = this.g
    this.setAnim('hurt')
    this.visible = true; this.intangible = false; this.alpha = 1
    this.trail = 0
    this.whip = null
    if (g.mirrors.length) { for (const m of g.mirrors) g.shards(m.x, m.y, 10, 220); g.mirrors = []; this.mirrors = [] }
    g.magicCircle = null
    this.y = GROUND - (this.hover || 0)
    this.vx = -this.dir * 200
    yield sec
    this.stagger = 0
  }
  die() {
    this.dead = true
    this.routine = null
    this.g.bossDefeated(this)
  }
  run(dt) {
    if (this.waitT > 0) { this.waitT -= dt; if (this.waitT > 0) return }
    if (this.waitFn) { if (!this.waitFn()) return; this.waitFn = null }
    for (let i = 0; i < 30; i++) {
      if (!this.routine) {
        if (this.pendingPhase) { this.pendingPhase = false; this.routine = this.phaseRoutine() }
        else this.routine = this.pick()
      }
      const r = this.routine.next()
      if (r.done) { this.routine = null; continue }
      if (typeof r.value === 'number') { this.waitT = r.value; return }
      if (typeof r.value === 'function') { if (!r.value()) { this.waitFn = r.value; return } continue }
      return
    }
  }
  update(dt) {
    this.t += dt
    this.animT += dt
    this.flash = Math.max(0, this.flash - dt)
    this.hpShown = lerp(this.hpShown, this.hp, Math.min(1, dt * 3))
    if (this.dead) return
    if (this.stagger > 0 && this.vx) {
      this.x = clamp(this.x + this.vx * dt, LEFT, RIGHT)
      this.vx *= 0.9
    }
    if (this.active) this.run(dt)
    if (this.trail > 0) {
      this.afterT -= dt
      if (this.afterT <= 0) { this.afterT = 0.025; this.g.afterimage(this, this.trailColor, 0.35) }
    }
    this.makePose()
  }
  // generic helpers for routines
  *wait(sec) { yield sec }
  *flicker(tx, ty = GROUND, speed = 2200) {
    this.trail = 1
    this.setAnim('dash')
    this.dir = tx >= this.x ? 1 : -1
    while (true) {
      const dx = tx - this.x, dy = ty - this.y
      const d = Math.hypot(dx, dy)
      const step = speed * this.g.dt
      if (d <= step) { this.x = tx; this.y = ty; break }
      this.x += (dx / d) * step
      this.y += (dy / d) * step
      yield
    }
    this.trail = 0
    this.setAnim('idle')
  }
  drawSelf(ctx) {
    if (!this.visible || (this.dead && this.alpha <= 0.01)) return
    ctx.globalAlpha = this.alpha
    drawCharacter(ctx, this.spec, this.pose, this.x, this.y, this.dir, null, this.t)
    ctx.globalAlpha = 1
    if (this.flash > 0 || this.stagger > 0) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = this.flash > 0 ? 0.9 : 0.25 + Math.sin(this.t * 30) * 0.15
      drawCharacter(ctx, this.spec, this.pose, this.x, this.y, this.dir, this.flash > 0 ? '#ffffff' : '#ffd166', this.t)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
  }
}

// ---------------- Boss 1: Shigure ----------------
class Shigure extends Boss {
  constructor(g) {
    super(g, SPECS.shigure, 560)
    this.nameKey = 'boss1Name'
    this.trailColor = '#7fe8ff'
  }
  makePose() {
    const p = basePose()
    const t = this.t, k = this.animT
    p.wind = 0.4 + Math.sin(t * 2) * 0.1
    p.flutter = 1
    switch (this.anim) {
      case 'idle':
        p.bob = Math.sin(t * 3) * 1.2 + 3
        p.lean = 0.18
        p.shF = 0.55; p.elF = 0.45; p.wpn = 1.05; p.shB = 0.35; p.elB = 0.8
        p.legF = 0.42; p.kneeF = -0.35; p.legB = -0.42; p.kneeB = -0.05
        break
      case 'dash':
        p.lean = 0.75; p.wind = 1
        p.shF = -0.9; p.elF = 0.1; p.wpn = -0.3; p.shB = -1.1
        p.legF = 0.9; p.kneeF = -0.9; p.legB = -0.9; p.kneeB = -0.4
        break
      case 'stance':
        p.lean = 0.5; p.bob = 7; p.sheathed = true; p.wpnOn = false
        p.shF = 0.1; p.elF = 1.5; p.shB = 0.2; p.elB = 1.2
        p.legF = 0.8; p.kneeF = -1.0; p.legB = -0.8; p.kneeB = -0.3
        break
      case 'slashEnd':
        p.lean = 0.45; p.bob = 4
        p.shF = 1.55; p.elF = 0.05; p.wpn = 0.15; p.shB = -1.3; p.elB = 0.2
        p.legF = 0.95; p.kneeF = -0.5; p.legB = -0.85; p.kneeB = 0
        break
      case 'raise':
        p.lean = -0.05
        p.shF = 2.9; p.elF = 0.25; p.wpn = 0.3; p.shB = 2.6; p.elB = 0.5
        p.legF = 0.3; p.kneeF = -0.2; p.legB = -0.3; p.kneeB = -0.1
        break
      case 'swing': {
        const e = easeOut(Math.min(1, k / 0.12))
        p.lean = 0.35
        p.shF = lerp(2.9, 0.6, e); p.elF = 0.1; p.wpn = 0.2
        p.legF = 0.7; p.kneeF = -0.4; p.legB = -0.6; p.kneeB = 0
        break
      }
      case 'air':
        p.lean = 0.2
        p.shF = 2.2 + Math.sin(t * 8) * 0.2; p.elF = 0.3; p.wpn = 0.4; p.shB = -1.8
        p.legF = 0.9; p.kneeF = -1.5; p.legB = 0.1; p.kneeB = -1.3
        break
      case 'spin':
        p.lean = 0.1; p.bob = 2
        p.shF = 1.6 + Math.sin(t * 22) * 1.4; p.elF = 0.1; p.wpn = 0.2; p.shB = -1.6 + Math.sin(t * 22 + 3) * 0.6
        p.legF = 0.45; p.kneeF = -0.4; p.legB = -0.45; p.kneeB = -0.1
        if (Math.sin(t * 11) > 0) this.dir = 1; else this.dir = -1
        break
      case 'hurt':
        p.lean = -0.45; p.shF = -0.5; p.elF = 0.6; p.shB = -1; p.legF = 0.5; p.kneeF = -0.6; p.legB = -0.3
        break
    }
    this.pose = p
  }
  pick() {
    const pl = this.player
    // anti-air if the player hangs right above
    if (Math.abs(pl.x - this.x) < 150 && pl.y < GROUND - 130 && Math.random() < 0.7 && this.last !== 'tsubame') return this.wrap('tsubame', this.tsubame())
    const list = [['iai', 3], ['clones', 2], ['crescent', 2], ['thousand', 2]]
    if (this.phase2) list.push(['storm', 2])
    const opts = list.filter(([n]) => n !== this.last)
    let sum = opts.reduce((a, [, w]) => a + w, 0)
    let r = Math.random() * sum
    let name = opts[0][0]
    for (const [n, w] of opts) { if ((r -= w) <= 0) { name = n; break } }
    return this.wrap(name, this[name]())
  }
  *wrap(name, gen) {
    this.last = name
    yield* this.reposition()
    yield* gen
  }
  *reposition() {
    const pl = this.player
    let tx = pl.x + (Math.random() < 0.5 ? -1 : 1) * rand(260, 420)
    if (tx < LEFT + 60 || tx > RIGHT - 60) tx = pl.x - Math.sign(tx - pl.x) * rand(260, 420)
    tx = clamp(tx, LEFT + 40, RIGHT - 40)
    yield* this.flicker(tx, GROUND, 2400)
    this.face()
    yield this.P(rand(0.35, 0.6), rand(0.2, 0.35))
  }
  *phaseRoutine() {
    const g = this.g
    this.visible = true; this.intangible = true; this.alpha = 1
    this.setAnim('raise')
    g.say('phase2')
    g.sound.play('vanish')
    g.sound.intensity = 1
    g.flashScreen('#ffb7d0', 0.5)
    for (let i = 0; i < 60; i++) g.petal(this.x + rand(-40, 40), this.y - rand(0, 120), rand(-500, 500), rand(-500, 100), 1.6)
    g.shake(10)
    yield 1.2
    this.intangible = false
  }
  // --- 居合・残月: flash-step through the arena, afterimages strike a moment later
  *iai() {
    const g = this.g, pl = this.player
    g.skill('skillIai')
    this.face()
    this.setAnim('stance')
    g.sound.play('sheath')
    const d = this.dir
    const y = GROUND - 52
    let endX = d > 0 ? Math.min(RIGHT - 30, Math.max(pl.x + 240, this.x + 420)) : Math.max(LEFT + 30, Math.min(pl.x - 240, this.x - 420))
    const startX = this.x
    g.addHazard({ shape: 'line', x1: startX, y1: y, x2: endX, y2: y, w: 3, warn: this.P(0.55, 0.42), dur: 0, dmg: 0, draw: drawWarnLine('#7fe8ff') })
    for (let i = 0; i < 3; i++) g.glint(this.x + d * 6, this.y - 60)
    yield this.P(0.55, 0.42)
    // the dash itself
    g.sound.play('iai')
    this.setAnim('dash')
    this.trail = 1
    const body = g.addHazard({ shape: 'rect', x: 0, y: 0, w: 66, h: 120, warn: 0, dur: 99, dmg: 18, melee: true, owner: this, draw: null,
      update: (h) => { h.x = this.x - 33; h.y = this.y - 126 } })
    const speed = 2700
    while ((endX - this.x) * d > 0) {
      this.x += d * speed * g.dt
      if ((endX - this.x) * d < 0) this.x = endX
      yield
    }
    body.dead = true
    this.trail = 0
    this.setAnim('slashEnd')
    g.slashLine(startX, y, endX, y, '#7fe8ff', 0.25)
    g.shake(5)
    this.dir = -d
    // delayed afterimage strikes along the path
    const n = this.P(3, 4)
    for (let i = 0; i < n; i++) {
      const yy = GROUND - rand(25, 75)
      const tilt = rand(-0.06, 0.06)
      const len = Math.abs(endX - startX)
      const cx = (startX + endX) / 2
      g.addHazard({ shape: 'line', x1: cx - len / 2, y1: yy - tilt * len / 2, x2: cx + len / 2, y2: yy + tilt * len / 2, w: 16,
        warn: 0.42 + i * 0.1, dur: 0.1, dmg: 12, sound: 'zap', draw: drawSlashLine('#7fe8ff') })
    }
    yield 0.42 + n * 0.1 + 0.1
    this.setAnim('idle')
    yield this.P(0.65, 0.45)
  }
  // --- 影分身・朧: clones dash across from the edges
  *clones() {
    const g = this.g
    g.skill('skillClone')
    g.sound.play('vanish')
    g.sakuraBurst(this.x, this.y - 50, 30)
    this.visible = false; this.intangible = true
    yield 0.35
    const n = this.P(3, 5)
    let side = Math.random() < 0.5 ? -1 : 1
    for (let i = 0; i < n; i++) {
      const pl = this.player
      const diag = this.phase2 && i % 2 === 1
      const air = !diag && Math.random() < 0.35
      const sx = side < 0 ? LEFT - 10 : RIGHT + 10
      let sy, ex, ey
      if (diag) {
        sy = GROUND - 330
        const ang = Math.atan2(pl.y - 46 - (sy - 50), pl.x - sx)
        ex = sx + Math.cos(ang) * 1700; ey = sy + Math.sin(ang) * 1700
      } else {
        sy = air ? GROUND - 140 : GROUND
        ex = side < 0 ? RIGHT + 60 : LEFT - 60; ey = sy
      }
      g.addClone(this, sx, sy, ex, ey, this.P(0.55, 0.42), i === n - 1)
      g.sound.play('warn')
      side = -side
      yield this.P(0.5, 0.36)
    }
    yield 0.9
    // reappear (the last clone was the real one)
    this.visible = true; this.intangible = false
    this.x = clamp(this.x, LEFT + 40, RIGHT - 40); this.y = GROUND
    this.face()
    g.sakuraBurst(this.x, this.y - 50, 20)
    this.setAnim('idle')
    yield this.P(0.6, 0.4)
  }
  // --- 三日月: flying crescent slashes, low and high
  *crescent() {
    const g = this.g
    g.skill('skillCrescent')
    const n = this.P(2, 3)
    let low = Math.random() < 0.5
    for (let i = 0; i < n; i++) {
      this.face()
      this.setAnim('raise')
      yield this.P(0.36, 0.26)
      this.setAnim('swing')
      g.sound.play('slash', { pitch: 0.7 })
      const d = this.dir
      const cy = low ? GROUND - 28 : GROUND - 112
      g.addHazard({ shape: 'rect', x: this.x + d * 30 - 20, y: cy - 38, w: 40, h: 76, warn: 0, dur: 9, dmg: 13, parry: 'destroy',
        vx: d * this.P(640, 780), vy: 0, proj: true, dir: d, draw: drawCrescent })
      low = !low
      yield 0.28
    }
    this.setAnim('idle')
    yield this.P(0.55, 0.4)
  }
  // --- 千本桜: crossing lightning slashes through the player's area
  *thousand() {
    const g = this.g
    g.skill('skillThousand')
    this.setAnim('air')
    g.sound.play('charge')
    const tx = clamp(this.player.x + rand(-150, 150), 200, W - 200)
    yield* this.flicker(tx, GROUND - 300, 2000)
    this.setAnim('air')
    this.intangible = true
    const n = this.P(7, 10)
    const first = this.P(0.6, 0.5)
    const lines = []
    for (let i = 0; i < n; i++) {
      const pl = this.player
      const px = clamp(pl.x + rand(-140, 140), 60, W - 60)
      const py = rand(GROUND - 200, GROUND - 20)
      const ang = rand(-0.9, 0.9) + (Math.random() < 0.5 ? 0 : Math.PI / 2)
      const L = lineThrough(px, py, ang)
      lines.push(L)
      g.addHazard({ shape: 'line', ...L, w: 18, warn: first + i * 0.11, dur: 0.09, dmg: 11, sound: 'zap', draw: drawSlashLine('#7fe8ff'),
        onActive: () => { g.ghostAlong(this, L); g.star(px, py, '#bff6ff') } })
    }
    yield first + n * 0.11 + 0.2
    this.intangible = false
    yield* this.flicker(clamp(this.x + rand(-200, 200), LEFT + 60, RIGHT - 60), GROUND, 1600)
    this.face()
    yield this.P(0.7, 0.5)
  }
  // --- 燕返し: anti-air rising slash
  *tsubame() {
    const g = this.g
    this.face()
    this.setAnim('stance')
    g.sound.play('sheath')
    yield this.P(0.3, 0.22)
    this.setAnim('raise')
    g.sound.play('iai')
    g.addHazard({ shape: 'rect', x: this.x - 80, y: this.y - 360, w: 160, h: 300, warn: 0, dur: 0.18, dmg: 15, melee: true, owner: this, draw: drawRisingSlash })
    for (let i = 0; i < 6; i++) g.afterimage(this, '#7fe8ff', 0.3)
    this.y = GROUND
    yield 0.6
    this.setAnim('idle')
    yield 0.3
  }
  // --- 桜嵐 (phase 2): spiral of sakura petals
  *storm() {
    const g = this.g
    g.skill('skillStorm')
    yield* this.flicker(W / 2 + rand(-80, 80), GROUND, 2200)
    this.setAnim('spin')
    g.sound.play('charge')
    yield 0.45
    let base = Math.random() * TAU
    const T = 2.8
    let tt = 0, emit = 0
    while (tt < T) {
      tt += g.dt
      emit -= g.dt
      const spin = tt < T / 2 ? 1.7 : -1.9
      base += spin * g.dt
      if (emit <= 0) {
        emit = 0.1
        for (let k = 0; k < 3; k++) {
          const a = base + (k * TAU) / 3
          g.addHazard({ shape: 'circle', x: this.x + Math.cos(a) * 30, y: this.y - 60 + Math.sin(a) * 30, r: 9, warn: 0, dur: 9, dmg: 9, parry: 'destroy',
            vx: Math.cos(a) * 250, vy: Math.sin(a) * 250, proj: true, rot: rand(0, 6), draw: drawPetalBullet })
        }
        if (Math.random() < 0.3) g.sound.play('shoot')
      }
      yield
    }
    this.setAnim('idle')
    yield 0.9
  }
}

// ---------------- Boss 2: Vermilla ----------------
class Vermilla extends Boss {
  constructor(g) {
    super(g, SPECS.vermilla, 760)
    this.nameKey = 'boss2Name'
    this.trailColor = '#c8d0ff'
    this.hover = 10
    this.whip = null // { mode, t, len, ang }
    this.ultDone = 0
    this.mirrors = []
  }
  box() {
    const s = this.spec.scale
    return { x: this.x - 18 * s, y: this.y - 98 * s, w: 36 * s, h: 96 * s }
  }
  onDamaged() {
    if (this.phase2 && this.ultDone < 2 && this.hp <= this.maxHp * 0.2) this.pendingPhase = true
  }
  makePose() {
    const p = basePose()
    const t = this.t, k = this.animT
    p.wind = 0.35 + Math.sin(t * 1.5) * 0.1
    p.flutter = 0.8
    p.wpnOn = false
    switch (this.anim) {
      case 'idle':
      case 'dash':
        p.bob = Math.sin(t * 2) * 2
        p.lean = this.anim === 'dash' ? 0.5 : 0.05
        p.shF = 0.5; p.elF = 1.7; p.shB = 0.35; p.elB = 1.5
        p.legF = 0.1; p.legB = -0.1
        break
      case 'whipBack':
        p.lean = -0.2
        p.shF = -2.0 - Math.sin(k * 20) * 0.1; p.elF = -0.3; p.shB = 0.8; p.elB = 1.2
        break
      case 'whipFwd':
        p.lean = 0.3
        p.shF = lerp(-1.6, 1.5, easeOut(Math.min(1, k / 0.08))); p.elF = 0; p.shB = -0.6; p.elB = 0.6
        break
      case 'whipUp':
        p.lean = 0.1
        p.shF = lerp(-1.6, 2.3, easeOut(Math.min(1, k / 0.08))); p.elF = 0; p.shB = -0.6
        break
      case 'cast':
        p.lean = 0.12
        p.shF = 1.6; p.elF = 0.1; p.shB = 0.5; p.elB = 1.6
        break
      case 'raise':
        p.lean = -0.08
        p.shF = 2.95; p.elF = 0.15; p.shB = 2.85; p.elB = 0.25
        p.bob = -4
        break
      case 'hurt':
        p.lean = -0.4; p.shF = -0.5; p.elF = 0.6; p.shB = -1
        break
    }
    this.pose = p
  }
  update(dt) {
    super.update(dt)
    // gentle hovering
    if (!this.dead && this.groundLock !== false) this.hoverY = Math.sin(this.t * 2) * 4
  }
  pick() {
    const list = [['whipAtk', 3], ['mirrorStep', 2], ['orbs', 2], ['pillars', 2], ['ring', 2], ['swords', 2]]
    const opts = list.filter(([n]) => n !== this.last)
    let r = Math.random() * opts.reduce((a, [, w]) => a + w, 0)
    let name = opts[0][0]
    for (const [n, w] of opts) { if ((r -= w) <= 0) { name = n; break } }
    return this.wrap(name, this[name]())
  }
  *wrap(name, gen) {
    this.last = name
    yield* this.glide()
    yield* gen
  }
  *glide() {
    const pl = this.player
    let tx = pl.x + (this.x > pl.x ? 1 : -1) * rand(280, 480)
    if (tx < LEFT + 80 || tx > RIGHT - 80) tx = pl.x - Math.sign(tx - pl.x) * rand(280, 480)
    tx = clamp(tx, LEFT + 80, RIGHT - 80)
    this.setAnim('dash')
    this.dir = tx > this.x ? 1 : -1
    const sx = this.x
    const T = 0.55
    for (let t = 0; t < T; t += this.g.dt) {
      this.x = lerp(sx, tx, easeOut(t / T))
      this.y = GROUND - this.hover
      yield
    }
    this.x = tx
    this.setAnim('idle')
    this.face()
    yield this.P(rand(0.3, 0.5), rand(0.15, 0.3))
  }
  *phaseRoutine() {
    const g = this.g
    if (this.ultDone === 0) {
      g.say('phase2b')
      g.sound.intensity = 1
    }
    yield* this.ultimate()
  }
  // --- 血鞭: big windup behind, then a lash with huge reach
  *whipAtk() {
    const g = this.g
    g.skill('skillWhip')
    const lashes = this.P(1, 2)
    for (let i = 0; i < lashes; i++) {
      this.face()
      const up = i === 1
      this.setAnim('whipBack')
      this.whip = { mode: 'back', t: 0 }
      g.sound.play('whipWind')
      const hand = () => handPos(this.spec, this.pose, this.x, this.y, this.dir)
      const L = 880
      const ang = up ? -0.42 : 0
      const h0 = hand()
      const hy = up ? h0.y : GROUND - 62
      const x2 = h0.x + this.dir * Math.cos(ang) * L, y2 = hy + Math.sin(ang) * L
      const windup = up ? this.P(0.5, 0.42) : this.P(0.72, 0.56)
      g.addHazard({ shape: 'line', x1: h0.x, y1: hy, x2, y2, w: 3, warn: windup, dur: 0, dmg: 0, draw: drawWarnLine('#ff2a55') })
      yield windup
      this.setAnim(up ? 'whipUp' : 'whipFwd')
      this.whip = { mode: 'lash', t: 0, len: L, ang, y: hy }
      g.sound.play('whip')
      g.shake(6)
      const h1 = hand()
      g.addHazard({ shape: 'line', x1: h1.x, y1: hy, x2, y2, w: 18, warn: 0.06, dur: 0.16, dmg: 17, melee: true, owner: this, draw: null })
      yield 0.35
      this.whip = { mode: 'recoil', t: 0, len: L, ang, y: hy }
      yield 0.25
    }
    this.whip = null
    this.setAnim('idle')
    yield this.P(0.6, 0.45)
  }
  // --- 鏡渡り: dart from mirror to mirror
  *mirrorStep() {
    const g = this.g
    g.skill('skillMirror')
    const spots = [[130, GROUND - 82], [W - 130, GROUND - 82], [360, GROUND - 330], [W - 360, GROUND - 330], [W / 2, GROUND - 400]]
    this.mirrors = spots.map(([x, y]) => ({ x, y, glow: 0, appear: 0 }))
    g.mirrors = this.mirrors
    g.sound.play('mirror')
    this.setAnim('cast')
    yield 0.6
    // step into the nearest mirror
    g.shards(this.x, this.y - 70, 18, 260)
    g.sound.play('glass')
    this.visible = false; this.intangible = true
    yield 0.35
    let lastIdx = -1
    const n = this.P(4, 6)
    for (let i = 0; i < n; i++) {
      let idx
      do { idx = Math.floor(Math.random() * this.mirrors.length) } while (idx === lastIdx)
      lastIdx = idx
      const m = this.mirrors[idx]
      const tell = this.P(0.48, 0.36)
      g.sound.play('warn')
      for (let t = 0; t < tell; t += g.dt) { m.glow = t / tell; yield }
      m.glow = 0
      // emerge and dart through the player's position
      const pl = this.player
      const fx = m.x, fy = m.y + 80
      const tx = pl.x, ty = pl.y
      const ang = Math.atan2(ty - fy, tx - fx)
      this.x = fx; this.y = fy
      this.dir = Math.cos(ang) >= 0 ? 1 : -1
      this.visible = true
      this.setAnim('dash')
      this.trail = 1
      g.sound.play('mirror')
      const body = g.addHazard({ shape: 'rect', x: 0, y: 0, w: 64, h: 140, warn: 0, dur: 99, dmg: 15, melee: true, owner: this, draw: null,
        update: (h) => { h.x = this.x - 32; h.y = this.y - 150 } })
      const dist = Math.hypot(tx - fx, ty - fy) + 260
      const sp = this.P(1700, 2000)
      for (let d = 0; d < dist; d += sp * g.dt) {
        this.x += Math.cos(ang) * sp * g.dt
        this.y = Math.min(GROUND, this.y + Math.sin(ang) * sp * g.dt)
        if (this.x < LEFT - 40 || this.x > RIGHT + 40) break
        yield
      }
      body.dead = true
      this.trail = 0
      g.shards(this.x, this.y - 70, 12, 220)
      g.sound.play('glass')
      this.visible = false
      yield 0.12
    }
    // reunite and shatter every mirror
    for (const m of this.mirrors) {
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + rand(0, 0.5)
        g.addHazard({ shape: 'circle', x: m.x, y: m.y, r: 10, warn: 0, dur: 6, dmg: 10, parry: 'destroy', vx: Math.cos(a) * 330, vy: Math.sin(a) * 330, proj: true, rot: a, draw: drawGlassBullet })
      }
      g.shards(m.x, m.y, 14, 260)
    }
    g.mirrors = []
    this.mirrors = []
    g.sound.play('shatter')
    g.shake(8)
    this.x = W / 2; this.y = GROUND - this.hover
    this.visible = true; this.intangible = false
    this.face()
    this.setAnim('idle')
    g.shards(this.x, this.y - 70, 24, 300)
    yield this.P(0.8, 0.6)
  }
  // --- 血珠の魔弾: homing blood orbs
  *orbs() {
    const g = this.g
    g.skill('skillOrbs')
    this.face()
    this.setAnim('cast')
    const n = this.P(5, 7)
    const list = []
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.38
      const ox = this.x + Math.cos(a) * 110, oy = this.y - 110 + Math.sin(a) * 90
      const h = g.addHazard({ shape: 'circle', x: ox, y: oy, r: 12, warn: 0, dur: 99, dmg: 12, parry: 'reflect', vx: 0, vy: 0, proj: true, held: true, draw: drawOrb })
      list.push(h)
      g.sound.play('magic')
      yield 0.08
    }
    yield 0.4
    for (const h of list) {
      if (h.dead) continue
      const pl = this.player
      const a = Math.atan2(pl.y - 50 - h.y, pl.x - h.x)
      h.vx = Math.cos(a) * 430; h.vy = Math.sin(a) * 430
      h.held = false
      h.home = 0.55
      g.sound.play('shoot')
      yield this.P(0.2, 0.14)
    }
    this.setAnim('idle')
    yield this.P(0.6, 0.45)
  }
  // --- 紅の血柱: pillars erupting under the player
  *pillars() {
    const g = this.g
    g.skill('skillPillar')
    this.setAnim('cast')
    const n = this.P(4, 6)
    for (let i = 0; i < n; i++) {
      const x = clamp(this.player.x + this.player.vx * 0.25, LEFT + 30, RIGHT - 30)
      const warn = this.P(0.62, 0.5)
      g.addHazard({ shape: 'rect', x: x - 34, y: 0, w: 68, h: GROUND, warn, dur: 0.32, dmg: 15, sound: 'pillar', draw: drawPillar })
      g.sound.play('magic')
      yield this.P(0.38, 0.3)
    }
    this.setAnim('idle')
    yield 0.7
  }
  // --- 薔薇の輪舞: expanding rings of roses
  *ring() {
    const g = this.g
    g.skill('skillRing')
    this.setAnim('raise')
    const sy = this.y
    for (let t = 0; t < 0.4; t += g.dt) { this.y = lerp(sy, GROUND - 120, easeOut(t / 0.4)); yield }
    const rings = this.P(3, 4)
    for (let k = 0; k < rings; k++) {
      const N = 14
      const off = (k % 2) * (Math.PI / N) + rand(-0.05, 0.05)
      const curve = k % 2 ? 0.35 : -0.35
      for (let i = 0; i < N; i++) {
        const a = off + (i / N) * TAU
        g.addHazard({ shape: 'circle', x: this.x, y: this.y - 70, r: 10, warn: 0, dur: 8, dmg: 10, parry: 'destroy', vx: Math.cos(a) * 230, vy: Math.sin(a) * 230, proj: true, curve, rot: a, draw: drawRoseBullet })
      }
      g.sound.play('magic')
      g.ring(this.x, this.y - 70, 10, 120, '#ff2a55', 0.4)
      yield 0.55
    }
    for (let t = 0; t < 0.4; t += g.dt) { this.y = lerp(GROUND - 120, GROUND - this.hover, easeOut(t / 0.4)); yield }
    this.setAnim('idle')
    yield 0.6
  }
  // --- 剣の雨: arms raised, swords fall in order
  *swords() {
    const g = this.g
    g.skill('skillSwords')
    this.setAnim('raise')
    g.sound.play('charge')
    g.magicCircle = { x: this.x, y: this.y - 220, t: 0 }
    yield 0.65
    const waves = this.phase2 ? ['both', 'aimed'] : [Math.random() < 0.5 ? 'ltr' : 'rtl']
    for (const w of waves) {
      const xs = []
      const N = 18
      const step = (RIGHT - LEFT - 20) / (N - 1)
      if (w === 'ltr' || w === 'rtl') {
        for (let i = 0; i < N; i++) xs.push(LEFT + 10 + (w === 'ltr' ? i : N - 1 - i) * step)
      } else if (w === 'both') {
        for (let i = 0; i < N / 2; i++) { xs.push(LEFT + 10 + i * step); xs.push(RIGHT - 10 - i * step) }
      } else {
        for (let i = 0; i < 6; i++) xs.push(clamp(this.player.x + rand(-60, 60), LEFT + 20, RIGHT - 20))
      }
      const gap = w === 'aimed' ? 0.22 : 0.075
      for (const x of xs) {
        g.addSword(x, w === 'aimed' ? 0.5 : 0.62)
        g.sound.play('swordSpawn')
        yield gap
      }
      yield 0.7
    }
    g.magicCircle = null
    this.setAnim('idle')
    yield this.P(0.7, 0.5)
  }
  // --- 砕けた現実: the glass ultimate
  *ultimate() {
    const g = this.g
    this.ultDone++
    g.skill('skillUlt', true)
    this.whip = null
    this.setAnim('raise')
    this.intangible = true
    const sx = this.x, sy = this.y
    for (let t = 0; t < 0.6; t += g.dt) {
      const e = easeOut(t / 0.6)
      this.x = lerp(sx, W / 2, e); this.y = lerp(sy, GROUND - 260, e)
      yield
    }
    g.sound.play('charge')
    g.sound.play('bell')
    g.ult = { dark: 0, crack: 0, t: 0, panels: [] }
    for (let i = 0; i < 7; i++) g.ult.panels.push({ x: rand(120, W - 120), y: rand(120, GROUND - 120), r: rand(40, 70), a: rand(0, TAU), va: rand(-0.6, 0.6), seed: Math.random() })
    for (let t = 0; t < 1; t += g.dt) { g.ult.dark = t * 0.6; g.ult.crack = t; yield }
    // reflections slash along lines
    const n = this.ultDone > 1 ? 13 : 10
    for (let i = 0; i < n; i++) {
      const pl = this.player
      const px = clamp(pl.x + rand(-180, 180), 80, W - 80)
      const py = rand(GROUND - 220, GROUND - 15)
      const ang = rand(-1.2, 1.2) + (i % 3 === 0 ? Math.PI / 2 : 0)
      const L = lineThrough(px, py, ang)
      g.addHazard({ shape: 'line', ...L, w: 20, warn: 0.6, dur: 0.1, dmg: 13, sound: 'zap', draw: drawSlashLine('#ffd0e0'),
        onActive: () => { g.ghostAlong(this, L, '#ffc0d8'); g.shards(px, py, 6, 200) } })
      yield 0.17
    }
    yield 0.8
    // final shatter: a ring closes on the player; guard or parry when it lands
    g.sound.play('warn')
    const T = 0.9
    g.addHazard({ shape: 'screen', warn: T, dur: 0.12, dmg: 24, parry: 'none', sound: 'shatter', draw: drawUltRing(T),
      onActive: () => {
        g.flashScreen('#ffffff', 0.9)
        g.shake(16)
        for (let i = 0; i < 70; i++) g.shard(rand(0, W), rand(0, H), rand(-200, 200), rand(-300, 100), rand(10, 34), 1.6)
        g.ult.shattered = true
      } })
    yield T + 0.4
    g.ult = null
    this.intangible = false
    for (let t = 0; t < 0.6; t += g.dt) { this.y = lerp(GROUND - 260, GROUND - this.hover, easeOut(t / 0.6)); yield }
    this.setAnim('hurt')
    yield 1.1 // punish window after the ultimate
    this.setAnim('idle')
  }
  drawSelf(ctx) {
    if (!this.visible || (this.dead && this.alpha <= 0.01)) return
    // bat wings
    const s = this.spec.scale
    const flap = Math.sin(this.t * 3) * 0.15 + (this.anim === 'raise' ? 0.3 : 0)
    ctx.save()
    ctx.globalAlpha = this.alpha
    ctx.translate(this.x - this.dir * 6, this.y - 96 * s + this.pose.bob)
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.scale(side * (side === this.dir ? 0.8 : 1), 1)
      ctx.rotate(-0.2 - flap)
      ctx.fillStyle = '#2a0614'
      ctx.strokeStyle = '#8e0f2c'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(70, -40)
      ctx.lineTo(100, -10)
      ctx.quadraticCurveTo(85, 0, 88, 20)
      ctx.quadraticCurveTo(70, 12, 62, 34)
      ctx.quadraticCurveTo(45, 22, 34, 42)
      ctx.quadraticCurveTo(22, 20, 0, 20)
      ctx.closePath()
      ctx.fill(); ctx.stroke()
      ctx.restore()
    }
    ctx.restore()
    super.drawSelf(ctx)
    // whip
    if (this.whip) this.drawWhip(ctx)
    if (this.anim === 'cast' && this.visible) {
      const h = handPos(this.spec, this.pose, this.x, this.y, this.dir)
      ctx.globalCompositeOperation = 'lighter'
      glow(ctx, h.x, h.y, 30 + Math.sin(this.t * 20) * 4, '#ff2a55', 0.8)
      ctx.globalCompositeOperation = 'source-over'
    }
  }
  drawWhip(ctx) {
    const w = this.whip
    const h = handPos(this.spec, this.pose, this.x, this.y, this.dir)
    const d = this.dir
    const pts = []
    if (w.mode === 'back') {
      const tt = this.t
      for (let i = 0; i <= 16; i++) {
        const k = i / 16
        const a = k * 4.5 + tt * 10
        pts.push([h.x - d * (k * 120 + Math.cos(a) * 16 * k), h.y - k * 50 + Math.sin(a) * 20 * k])
      }
    } else {
      const ext = w.mode === 'lash' ? Math.min(1, this.animT / 0.08) : Math.max(0, 1 - (this.animT - 0.35) / 0.25)
      const L = w.len * ext
      for (let i = 0; i <= 28; i++) {
        const k = i / 28
        const wave = Math.sin(k * 12 - this.t * 40) * 10 * (1 - ext * 0.8) * k
        const yBase = lerp(h.y, w.y, Math.min(1, k * 6))
        pts.push([h.x + d * Math.cos(w.ang) * L * k, yBase + Math.sin(w.ang) * L * k + wave])
      }
    }
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#1a0408'
    ctx.lineWidth = 6
    ctx.beginPath()
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.stroke()
    ctx.strokeStyle = '#c41c3e'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = 'rgba(255,60,90,0.5)'
    ctx.lineWidth = 10
    ctx.stroke()
    ctx.globalCompositeOperation = 'source-over'
    // bone segments
    ctx.fillStyle = '#efe4d6'
    for (let i = 2; i < pts.length; i += 2) {
      ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1], 2.4, 0, TAU); ctx.fill()
    }
    const tip = pts[pts.length - 1]
    ctx.globalCompositeOperation = 'lighter'
    glow(ctx, tip[0], tip[1], w.mode === 'lash' ? 34 : 14, '#ff6070', 0.9)
    ctx.globalCompositeOperation = 'source-over'
  }
}

// ---------------- hazard drawers ----------------
function drawWarnLine(color) {
  return (h, ctx) => {
    const k = h.t / Math.max(0.001, h.warn)
    if (k >= 1) return
    ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = color
    ctx.globalAlpha = (0.25 + 0.5 * k) * (Math.sin(h.t * 50) * 0.3 + 0.7)
    ctx.lineWidth = 1 + k * 3
    ctx.setLineDash([16, 10])
    ctx.beginPath(); ctx.moveTo(h.x1, h.y1); ctx.lineTo(h.x2, h.y2); ctx.stroke()
    ctx.setLineDash([])
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
}
function drawSlashLine(color) {
  return (h, ctx) => {
    ctx.globalCompositeOperation = 'lighter'
    if (h.t < h.warn) {
      const k = h.t / h.warn
      ctx.strokeStyle = color
      ctx.globalAlpha = 0.15 + k * 0.5
      ctx.lineWidth = 1 + k * 2
      ctx.beginPath(); ctx.moveTo(h.x1, h.y1); ctx.lineTo(h.x2, h.y2); ctx.stroke()
    } else {
      const k = 1 - (h.t - h.warn) / Math.max(0.01, h.dur + 0.12)
      ctx.globalAlpha = Math.max(0, k)
      ctx.strokeStyle = color
      ctx.lineWidth = h.w * 1.6
      ctx.beginPath(); ctx.moveTo(h.x1, h.y1); ctx.lineTo(h.x2, h.y2); ctx.stroke()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = h.w * 0.4
      ctx.stroke()
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
}
function drawCrescent(h, ctx) {
  const cx = h.x + h.w / 2, cy = h.y + h.h / 2
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(h.dir, 1)
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, 0, 0, 60, '#8a4dff', 0.6)
  ctx.fillStyle = '#c9a6ff'
  ctx.beginPath()
  ctx.arc(-20, 0, 46, -1.2, 1.2)
  ctx.arc(-34, 0, 40, 1.1, -1.1, true)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(-20, 0, 44, -0.9, 0.9)
  ctx.arc(-26, 0, 40, 0.85, -0.85, true)
  ctx.fill()
  ctx.restore()
}
function drawRisingSlash(h, ctx) {
  const k = h.t / (h.dur + 0.1)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = Math.max(0, 1 - k)
  ctx.strokeStyle = '#7fe8ff'
  ctx.lineWidth = 14
  ctx.beginPath()
  ctx.arc(h.x + h.w / 2 - 60, h.y + h.h, h.h * 0.9, -1.4, -0.3)
  ctx.stroke()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.restore()
}
function drawPetalBullet(h, ctx) {
  h.rot += 0.1
  ctx.save()
  ctx.translate(h.x, h.y)
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, 0, 0, 22, '#ff5aa0', 0.7)
  ctx.globalCompositeOperation = 'source-over'
  ctx.rotate(h.rot)
  ctx.fillStyle = '#ffd0e4'
  for (let i = 0; i < 5; i++) {
    ctx.rotate(TAU / 5)
    ctx.beginPath(); ctx.ellipse(6, 0, 6, 3.5, 0, 0, TAU); ctx.fill()
  }
  ctx.fillStyle = '#ff2a7a'
  ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill()
  ctx.restore()
}
function drawRoseBullet(h, ctx) {
  ctx.save()
  ctx.translate(h.x, h.y)
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, 0, 0, 22, '#ff1e3c', 0.8)
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = '#b3123d'
  ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.fill()
  ctx.strokeStyle = '#ff6b8a'
  ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.arc(0, 0, 5, 0, 4.5); ctx.stroke()
  ctx.beginPath(); ctx.arc(1, 1, 2.5, 1, 6); ctx.stroke()
  ctx.restore()
}
function drawGlassBullet(h, ctx) {
  h.rot += 0.15
  ctx.save()
  ctx.translate(h.x, h.y)
  ctx.rotate(h.rot)
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, 0, 0, 20, '#b9c6ff', 0.6)
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = 'rgba(220,228,255,0.9)'
  ctx.strokeStyle = '#8a4dff'
  ctx.lineWidth = 1.5
  ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(7, 4); ctx.lineTo(-5, 10); ctx.closePath(); ctx.fill(); ctx.stroke()
  ctx.restore()
}
function drawOrb(h, ctx) {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const c = h.reflected ? '#ffd166' : '#ff1e3c'
  glow(ctx, h.x, h.y, 30, c, 0.9)
  ctx.fillStyle = h.reflected ? '#fff3c4' : '#ffd0d8'
  ctx.beginPath(); ctx.arc(h.x, h.y, 6, 0, TAU); ctx.fill()
  ctx.restore()
}
function drawPillar(h, ctx) {
  const cx = h.x + h.w / 2
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  if (h.t < h.warn) {
    const k = h.t / h.warn
    // rune on the floor
    ctx.strokeStyle = '#ff2a55'
    ctx.globalAlpha = 0.4 + k * 0.6
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.ellipse(cx, GROUND + 4, 44, 10, 0, 0, TAU); ctx.stroke()
    ctx.beginPath(); ctx.ellipse(cx, GROUND + 4, 30 * k, 7 * k, 0, 0, TAU); ctx.stroke()
    ctx.globalAlpha = 0.12 + k * 0.2
    ctx.fillStyle = '#ff2a55'
    ctx.fillRect(h.x + 10, 0, h.w - 20, GROUND)
  } else {
    const k = (h.t - h.warn) / (h.dur + 0.15)
    ctx.globalAlpha = Math.max(0, 1 - k)
    const g = ctx.createLinearGradient(h.x, 0, h.x + h.w, 0)
    g.addColorStop(0, 'rgba(180,10,40,0)')
    g.addColorStop(0.3, 'rgba(255,40,80,0.9)')
    g.addColorStop(0.5, 'rgba(255,220,230,1)')
    g.addColorStop(0.7, 'rgba(255,40,80,0.9)')
    g.addColorStop(1, 'rgba(180,10,40,0)')
    ctx.fillStyle = g
    ctx.fillRect(h.x - 6, 0, h.w + 12, GROUND + 6)
  }
  ctx.restore()
}
function drawUltRing(T) {
  return (h, ctx, g) => {
    if (h.t >= h.warn) return
    const p = g.player
    const k = h.t / T
    const r = lerp(520, 40, k * k)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = '#ffd0e0'
    ctx.lineWidth = 3 + k * 5
    ctx.globalAlpha = 0.5 + k * 0.5
    ctx.beginPath(); ctx.arc(p.x, p.y - 56, r, 0, TAU); ctx.stroke()
    ctx.strokeStyle = '#ff2a55'
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(p.x, p.y - 56, 40, 0, TAU); ctx.stroke()
    ctx.restore()
    ctx.fillStyle = `rgba(255,42,85,${0.6 + Math.sin(h.t * 30) * 0.4})`
    ctx.font = font(64, 900)
    ctx.textAlign = 'center'
    ctx.fillText('!!', p.x, p.y - 130)
  }
}

// =====================================================================
// Game
// =====================================================================
export class Game {
  constructor(env) {
    this.env = env // { sound, t(key, vals), labels(), onBossDefeated(i), onLose(), onWin() }
    this.sound = env.sound
    this.bgs = [paintShrine(), paintCathedral()]
    this.player = new Player(this)
    this.stats = { time: 0, damage: 0, parries: 0 }
  }
  newRun() {
    this.stats = { time: 0, damage: 0, parries: 0 }
  }
  startBoss(i) {
    this.stage = i
    this.player.reset()
    this.boss = i === 0 ? new Shigure(this) : new Vermilla(this)
    if (i === 1) this.boss.y = GROUND - 10
    this.hazards = []
    this.particles = []
    this.afterimages = []
    this.texts = []
    this.mirrors = []
    this.magicCircle = null
    this.ult = null
    this.dt = 0
    this.time = 0
    this.hitstop = 0
    this.slowT = 0
    this.shakeAmt = 0
    this.flash = null
    this.banner = null
    this.skillBanner = null
    this.sayLine = null
    this.state = 'intro'
    this.stateT = 0
    this.controlsOn = true
    this.fade = 1
    this.ambient = []
    this.sound.intensity = 0
    this.sound.playMusic(i === 0 ? 'boss1' : 'boss2')
    this.tutorial = i === 0 ? 7 : 0
    this.banner = { t: 0, stage: i === 0 ? 'stage1' : 'stage2', name: this.boss.nameKey }
  }

  // ---------- spawning helpers ----------
  addHazard(h) {
    const d = { t: 0, warn: 0, dur: 0, dmg: 0, dead: false, hitDone: false, vx: 0, vy: 0, ...h }
    this.hazards.push(d)
    return d
  }
  addClone(boss, sx, sy, ex, ey, warn, last) {
    const g = this
    const ang = Math.atan2(ey - sy, ex - sx)
    const dist = Math.hypot(ex - sx, ey - sy)
    const dir = Math.cos(ang) >= 0 ? 1 : -1
    const cl = { x: sx, y: sy, dir, pose: null, t: 0 }
    const pose = basePose()
    Object.assign(pose, { lean: 0.75, shF: -0.9, elF: 0.1, wpn: -0.3, shB: -1.1, legF: 0.9, kneeF: -0.9, legB: -0.9, kneeB: -0.4, wind: 1 })
    cl.pose = pose
    this.addHazard({ shape: 'line', x1: sx, y1: sy - 50, x2: sx + Math.cos(ang) * dist, y2: sy - 50 + Math.sin(ang) * dist, w: 3, warn, dur: 0, draw: drawWarnLine(last ? '#ffb7d0' : '#7fe8ff') })
    let traveled = 0
    let afterT = 0
    this.addHazard({ shape: 'rect', x: sx - 34, y: sy - 126, w: 68, h: 122, warn, dur: 5, dmg: 15, melee: false, parry: 'destroy',
      update: (h, dt) => {
        cl.t += dt
        if (h.t < h.warn) return
        if (h.t - dt < h.warn) g.sound.play('iai')
        const sp = 2800 * dt
        traveled += sp
        cl.x += Math.cos(ang) * sp
        cl.y += Math.sin(ang) * sp
        h.x = cl.x - 34; h.y = cl.y - 126
        afterT -= dt
        if (afterT <= 0) { afterT = 0.02; g.afterimages.push({ spec: SPECS.shigure, pose: { ...pose }, x: cl.x, y: cl.y, dir, life: 0.3, max: 0.3, color: last ? '#ffb7d0' : '#7fe8ff' }) }
        if (cl.y > GROUND) cl.y = GROUND
        if (traveled > dist) {
          h.dead = true
          if (last) { boss.x = clamp(cl.x, LEFT + 40, RIGHT - 40); boss.y = GROUND }
        }
      },
      draw: (h, ctx) => {
        const a = h.t < h.warn ? 0.35 + 0.35 * (h.t / h.warn) : 0.9
        ctx.globalAlpha = a
        drawCharacter(ctx, SPECS.shigure, pose, cl.x, cl.y, dir, null, cl.t)
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = a * 0.5
        drawCharacter(ctx, SPECS.shigure, pose, cl.x, cl.y, dir, last ? '#ff7aa8' : '#5a3aa8', cl.t)
        ctx.globalCompositeOperation = 'source-over'
        ctx.globalAlpha = 1
      } })
  }
  addSword(x, fallDelay) {
    const g = this
    const len = 64
    const h = this.addHazard({ shape: 'rect', x: x - 22, y: 30, w: 44, h: len, warn: fallDelay, dur: 3, dmg: 14, parry: 'destroy', landed: false, sx: x, sy: 30,
      update: (h, dt) => {
        if (h.t < h.warn) return
        if (!h.landed) {
          h.vy = (h.vy || 300) + 5000 * dt
          h.vy = Math.min(h.vy, 1700)
          h.y += h.vy * dt
          if (h.y + len >= GROUND + 18) {
            h.y = GROUND + 18 - len
            h.landed = true
            h.landT = 0
            g.sound.play('swordLand')
            for (let i = 0; i < 5; i++) g.spark(x, GROUND, rand(-220, 220), rand(-320, -60), '#ffd0dc', 0.3)
            g.dust(x, GROUND)
          }
        } else {
          h.landT += dt
          h.harmless = true
          if (h.landT > 0.7) h.dead = true
        }
      },
      draw: (h, ctx) => {
        const alpha = h.landed ? Math.max(0, 1 - h.landT / 0.7) : Math.min(1, h.t / 0.15)
        drawSword(ctx, x, h.y, 0, len, alpha, !h.landed)
        if (h.t < h.warn) {
          const k = h.t / h.warn
          ctx.globalCompositeOperation = 'lighter'
          ctx.fillStyle = `rgba(255,42,85,${0.08 + k * 0.18})`
          ctx.fillRect(x - 18, h.y + len, 36, GROUND - h.y - len)
          ctx.globalCompositeOperation = 'source-over'
        }
      } })
    void h
  }
  afterimage(e, color, life) {
    this.afterimages.push({ spec: e.spec, pose: { ...e.pose }, x: e.x, y: e.y, dir: e.dir, life, max: life, color })
    if (this.afterimages.length > 80) this.afterimages.shift()
  }
  ghostAlong(boss, L, color = '#7fe8ff') {
    for (let i = 0; i < 6; i++) {
      const k = 0.3 + i * 0.08
      const pose = { ...boss.pose, lean: 0.75, shF: 1.5, elF: 0.05 }
      this.afterimages.push({ spec: boss.spec, pose, x: lerp(L.x1, L.x2, k), y: lerp(L.y1, L.y2, k) + 50, dir: L.x2 > L.x1 ? 1 : -1, life: 0.3, max: 0.3, color })
    }
  }
  particle(p) {
    if (this.particles.length > 700) this.particles.shift()
    this.particles.push({ vx: 0, vy: 0, g: 0, drag: 0, rot: 0, vr: 0, size: 4, ...p, max: p.life })
  }
  spark(x, y, vx, vy, color, life = 0.35) { this.particle({ type: 'spark', x, y, vx, vy, color, life, drag: 3 }) }
  dust(x, y) { this.particle({ type: 'glow', x: x + rand(-14, 14), y: y - 4, vx: rand(-80, 80), vy: rand(-60, -10), color: '#9a86c8', size: rand(6, 12), life: 0.4, drag: 4 }) }
  petal(x, y, vx, vy, life = 2) { this.particle({ type: 'petal', x, y, vx, vy, g: 60, drag: 1.2, rot: rand(0, 6), vr: rand(-8, 8), size: rand(3, 5), life, color: '#ffb7d0' }) }
  shard(x, y, vx, vy, size, life = 1) { this.particle({ type: 'shard', x, y, vx, vy, g: 700, rot: rand(0, 6), vr: rand(-10, 10), size, life, seed: Math.random() }) }
  shards(x, y, n, sp) { for (let i = 0; i < n; i++) { const a = rand(0, TAU), s = rand(0.3, 1) * sp; this.shard(x, y, Math.cos(a) * s, Math.sin(a) * s - 100, rand(5, 14), rand(0.6, 1.1)) } }
  ring(x, y, r0, r1, color, life) { this.particle({ type: 'ring', x, y, r0, r1, color, life }) }
  star(x, y, color) { this.particle({ type: 'star', x, y, color, life: 0.3, size: 40 }) }
  glint(x, y) { this.particle({ type: 'star', x: x + rand(-4, 4), y: y + rand(-4, 4), color: '#ffffff', life: 0.35, size: 26 }) }
  sakuraBurst(x, y, n) { for (let i = 0; i < n; i++) this.petal(x, y, rand(-380, 380), rand(-420, 120), rand(0.8, 1.6)) }
  batBurst(x, y) {
    for (let i = 0; i < 5; i++) this.particle({ type: 'bat', x, y, vx: rand(-200, 200), vy: rand(60, 200), life: 0.5, size: rand(6, 10), rot: 0, drag: 2 })
    this.ring(x, y + 20, 6, 46, '#ff2a55', 0.3)
  }
  slashLine(x1, y1, x2, y2, color, life) { this.particle({ type: 'line', x: x1, y: y1, x2, y2, color, life, size: 10 }) }
  slashFx(p) {
    const d = p.dir
    const k = p.attackKind
    if (k === 3) this.particle({ type: 'thrust', x: p.x + d * 20, y: p.y - 60, dir: d, life: 0.18, color: '#ff2a55' })
    else this.particle({ type: 'arc', follow: p, ox: d * 14, oy: -56, dir: d, kind: k, life: 0.17, color: '#ff2a55' })
  }
  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a) }
  flashScreen(color, a) { this.flash = { color, a } }
  skill(key, big = false) { this.skillBanner = { key, t: 0, big } }
  say(key) { this.sayLine = { key, t: 0 } }
  text(x, y, str, color, size = 22, life = 0.8) { this.texts.push({ x, y, str, color, size, life, max: life, vy: -60 }) }

  // ---------- combat ----------
  playerHitCheck(p, box) {
    const b = this.boss
    if (!b || b.dead || !b.visible || b.intangible) return
    if (p.hitSet.has(b)) return
    if (!rectRect(box, b.box())) return
    p.hitSet.add(b)
    const dmg = p.attackDamage()
    if (b.damage(dmg)) {
      const hx = (Math.max(box.x, b.box().x) + Math.min(box.x + box.w, b.box().x + b.box().w)) / 2
      const hy = clamp(p.y - 55, b.box().y + 10, b.box().y + b.box().h - 10)
      this.hitstop = Math.max(this.hitstop, p.attackKind === 3 ? 0.09 : 0.05)
      this.sound.play('hit')
      this.shake(p.attackKind === 3 ? 6 : 3)
      for (let i = 0; i < 10; i++) this.spark(hx, hy, rand(-1, 1) * 500 + p.dir * 200, rand(-400, 200), i % 2 ? '#ff2a55' : '#ffd0dc')
      this.ring(hx, hy, 6, 40, '#ffd0dc', 0.2)
      this.text(hx + rand(-10, 10), hy - 20, String(Math.round(dmg * (b.stagger > 0 ? 1.5 : 1))), b.stagger > 0 ? '#ffd166' : '#ffffff', b.stagger > 0 ? 28 : 20)
      // a little vampiric drain
      p.hp = Math.min(p.maxHp, p.hp + 0.5)
    }
  }
  hurtPlayer(h) {
    const p = this.player
    if (p.dead || h.harmless) return
    if (p.iframes > 0 || p.dashIF > 0) return
    h.hitDone = true
    const src = h.shape === 'line' ? { x: (h.x1 + h.x2) / 2 } : h.shape === 'circle' ? { x: h.x } : h.shape === 'rect' ? { x: h.x + h.w / 2 } : { x: W / 2 }
    const from = h.owner ? h.owner.x : src.x
    if (p.guarding && p.parryT > 0) return this.parry(h)
    if (p.guarding) {
      const chip = Math.max(1, Math.round(h.dmg * 0.15))
      p.hp -= chip
      this.stats.damage += chip
      p.vx = (p.x >= from ? 1 : -1) * 260
      p.guardFlash = 0.15
      this.sound.play('guard')
      this.shake(3)
      for (let i = 0; i < 8; i++) this.spark(p.x + p.dir * 24, p.y - 50, rand(-300, 300), rand(-300, 100), '#ff8aa0', 0.25)
      this.text(p.x, p.y - 110, this.env.t('guardTxt'), '#ffb0c0', 18, 0.5)
      p.iframes = 0.15
      if (h.proj) h.dead = true
      if (p.hp <= 0) this.killPlayer()
      return
    }
    p.hp -= h.dmg
    this.stats.damage += h.dmg
    p.iframes = 1.0
    p.hurtT = 0.32
    p.attackT = -1
    p.dashT = 0
    p.vx = (p.x >= from ? 1 : -1) * 380
    p.vy = -380
    p.onGround = false
    p.flash = 0.12
    if (h.proj) h.dead = true
    this.sound.play('hurt')
    this.hitstop = 0.07
    this.shake(9)
    this.flashScreen('#ff0030', 0.28)
    for (let i = 0; i < 14; i++) this.particle({ type: 'blood', x: p.x, y: p.y - 50, vx: rand(-300, 300), vy: rand(-400, 50), g: 900, life: 0.6, size: rand(2, 4) })
    if (p.hp <= 0) this.killPlayer()
  }
  parry(h) {
    const p = this.player
    this.stats.parries++
    p.iframes = 0.4
    p.parryT = 0
    p.hp = Math.min(p.maxHp, p.hp + 3)
    this.sound.play('parry')
    this.hitstop = 0.13
    this.slowT = 0.35
    this.shake(6)
    this.flashScreen('#ffffff', 0.35)
    const x = p.x + p.dir * 24, y = p.y - 50
    this.ring(x, y, 10, 120, '#ffffff', 0.35)
    this.ring(x, y, 10, 70, '#ff2a55', 0.25)
    this.star(x, y, '#ffffff')
    for (let i = 0; i < 18; i++) this.spark(x, y, rand(-600, 600), rand(-600, 300), i % 3 ? '#ffd166' : '#ffffff', 0.4)
    this.text(p.x, p.y - 120, this.env.t('parry'), '#ffd166', 34, 0.9)
    const b = this.boss
    if (h.melee && b && !b.dead) {
      b.staggerFor(1.1)
      b.trail = 0
      for (const hz of this.hazards) if (hz.owner === b) hz.dead = true
    }
    if (h.parry === 'reflect') {
      h.reflected = true
      const a = Math.atan2(b.y - 90 - h.y, b.x - h.x)
      h.vx = Math.cos(a) * 700; h.vy = Math.sin(a) * 700
      h.home = 0
      h.hitDone = false
    } else if (h.parry === 'destroy' || h.proj) {
      h.dead = true
    }
  }
  killPlayer() {
    const p = this.player
    p.hp = 0
    p.dead = true
    p.vy = -300
    p.vx = -p.dir * 150
    this.state = 'dying'
    this.stateT = 0
    this.slowT = 1.2
    this.sound.stopMusic(1)
    this.sound.play('bigHit')
  }
  bossDefeated(b) {
    this.state = 'bossDown'
    this.stateT = 0
    this.hitstop = 0.25
    this.slowT = 1.5
    this.shake(14)
    this.flashScreen('#ffffff', 0.8)
    this.sound.stopMusic(0.8)
    this.sound.play('bossDown')
    if (b instanceof Vermilla) { this.mirrors = []; this.ult = null; this.magicCircle = null; this.sound.play('shatter') }
    for (const h of this.hazards) h.dead = true
    b.whip = null
    for (let i = 0; i < 50; i++) {
      if (b instanceof Shigure) this.petal(b.x, b.y - 60, rand(-500, 500), rand(-600, 100), rand(1, 2.4))
      else this.shard(b.x, b.y - 70, rand(-500, 500), rand(-600, 100), rand(6, 18), rand(1, 2))
    }
  }

  // ---------- update ----------
  update(rawDt, inp) {
    if (this.hitstop > 0) {
      this.hitstop -= rawDt
      this.shakeAmt *= 0.9
      return
    }
    let dt = rawDt
    if (this.slowT > 0) { this.slowT -= rawDt; dt *= 0.35 }
    this.dt = dt
    this.time += dt
    this.stateT += rawDt
    if (this.tutorial > 0) this.tutorial -= rawDt
    if (this.state === 'intro' || this.state === 'fight') this.stats.time += rawDt
    const p = this.player
    const b = this.boss

    if (this.state === 'intro') {
      this.fade = Math.max(0, 1 - this.stateT * 2)
      if (this.stateT > 2.4) { this.state = 'fight'; this.stateT = 0; b.active = true }
    }
    p.update(dt, inp)
    b.update(dt)
    if (b.stagger <= 0 && !b.dead && b.anim === 'idle' && !b.routine) b.face()

    // hazards
    const box = p.box()
    for (const h of this.hazards) {
      h.t += dt
      if (h.update) h.update(h, dt, this)
      if (h.vx || h.vy) {
        if (h.home > 0 && !h.held) {
          h.home -= dt
          const a = Math.atan2(p.y - 50 - h.y, p.x - h.x)
          const cur = Math.atan2(h.vy, h.vx)
          let da = a - cur
          while (da > Math.PI) da -= TAU
          while (da < -Math.PI) da += TAU
          const na = cur + clamp(da, -2 * dt, 2 * dt)
          const sp = Math.hypot(h.vx, h.vy)
          h.vx = Math.cos(na) * sp; h.vy = Math.sin(na) * sp
        }
        if (h.curve) {
          const cur = Math.atan2(h.vy, h.vx) + h.curve * dt
          const sp = Math.hypot(h.vx, h.vy)
          h.vx = Math.cos(cur) * sp; h.vy = Math.sin(cur) * sp
        }
        if (!h.held) { h.x += h.vx * dt; h.y += h.vy * dt }
      }
      const activeNow = h.t >= h.warn && h.t < h.warn + h.dur
      if (activeNow && !h.wasActive) {
        h.wasActive = true
        if (h.sound) this.sound.play(h.sound)
        if (h.onActive) h.onActive(h)
      }
      if (h.proj && (h.x < -80 || h.x > W + 80 || h.y < -120 || h.y > H + 40)) h.dead = true
      if (h.t > h.warn + h.dur) h.dead = true
      if (h.reflected) {
        if (b && !b.dead && circleRect(h.x, h.y, h.r, b.box())) {
          h.dead = true
          b.intangible = false
          if (b.damage(22)) {
            this.sound.play('hit')
            this.text(h.x, h.y - 20, '22', '#ffd166', 26)
            this.ring(h.x, h.y, 6, 60, '#ffd166', 0.3)
          }
        }
        continue
      }
      if (activeNow && h.dmg > 0 && !h.hitDone && hazardHits(h, box)) this.hurtPlayer(h)
    }
    this.hazards = this.hazards.filter((h) => !h.dead)

    // afterimages
    for (const a of this.afterimages) a.life -= dt
    this.afterimages = this.afterimages.filter((a) => a.life > 0)
    // particles
    for (const q of this.particles) {
      q.life -= dt
      q.vy += q.g * dt
      if (q.drag) { const k = Math.max(0, 1 - q.drag * dt); q.vx *= k; q.vy *= k }
      q.x += q.vx * dt; q.y += q.vy * dt
      q.rot += q.vr * dt
      if (q.type === 'petal') q.vx += Math.sin(this.time * 3 + q.rot) * 30 * dt
      if ((q.type === 'blood' || q.type === 'shard') && q.y > GROUND + 4 && q.vy > 0) { q.y = GROUND + 4; q.vy *= -0.25; q.vx *= 0.6 }
    }
    this.particles = this.particles.filter((q) => q.life > 0)
    for (const tx of this.texts) { tx.life -= rawDt; tx.y += tx.vy * rawDt; tx.vy *= 0.94 }
    this.texts = this.texts.filter((t) => t.life > 0)

    // ambience
    this.ambientT = (this.ambientT || 0) - dt
    if (this.ambientT <= 0) {
      this.ambientT = this.stage === 0 ? 0.08 : 0.15
      if (this.stage === 0) this.particle({ type: 'petal', x: rand(-50, W), y: -10, vx: rand(20, 90), vy: rand(40, 90), g: 0, rot: rand(0, 6), vr: rand(-3, 3), size: rand(2.5, 4.5), life: 9, color: '#ffc4da' })
      else this.particle({ type: 'mote', x: rand(0, W), y: GROUND + rand(-10, 30), vx: rand(-10, 10), vy: rand(-40, -15), life: 5, size: rand(1, 2.4), color: '#ffcf8a' })
    }

    if (this.banner) this.banner.t += rawDt
    if (this.skillBanner) { this.skillBanner.t += rawDt; if (this.skillBanner.t > 1.8) this.skillBanner = null }
    if (this.sayLine) { this.sayLine.t += rawDt; if (this.sayLine.t > 2.4) this.sayLine = null }
    if (this.magicCircle) this.magicCircle.t += dt
    if (this.ult) this.ult.t += dt
    if (this.flash) { this.flash.a -= rawDt * 2.2; if (this.flash.a <= 0) this.flash = null }
    this.shakeAmt *= Math.pow(0.004, rawDt)

    if (this.state === 'bossDown') {
      b.alpha = Math.max(0, 1 - this.stateT / 2.2)
      if (Math.random() < 0.5) {
        if (this.stage === 0) this.petal(b.x + rand(-30, 30), b.y - rand(0, 120), rand(-150, 150), rand(-200, -50), 1.5)
        else this.shard(b.x + rand(-30, 30), b.y - rand(0, 130), rand(-150, 150), rand(-250, -50), rand(4, 10), 1.2)
      }
      if (this.stateT > 3.2) {
        this.state = 'done'
        this.env.onBossDefeated(this.stage)
      }
    }
    if (this.state === 'dying' && this.stateT > 2.4) {
      this.state = 'done'
      this.env.onLose(this.stage)
    }
  }

  // ---------- draw ----------
  draw(ctx) {
    const sh = this.shakeAmt
    ctx.save()
    if (sh > 0.3) ctx.translate(rand(-sh, sh), rand(-sh, sh))
    ctx.drawImage(this.bgs[this.stage], -20, -20, W + 40, H + 40)
    this.drawAmbience(ctx)
    // mirrors
    for (const m of this.mirrors) {
      m.appear = Math.min(1, m.appear + this.dt * 3)
      ctx.globalAlpha = m.appear
      drawMirror(ctx, m.x, m.y, 74, 120, m.glow, this.time)
      ctx.globalAlpha = 1
    }
    if (this.magicCircle) this.drawMagicCircle(ctx, this.magicCircle)
    // shadows
    this.drawShadow(ctx, this.player.x, this.player.y, 26)
    if (this.boss.visible && !this.boss.dead) this.drawShadow(ctx, this.boss.x, this.boss.y, 34)
    // telegraphs (non-active)
    for (const h of this.hazards) if (h.draw && h.t < h.warn) h.draw(h, ctx, this)
    // afterimages
    ctx.globalCompositeOperation = 'lighter'
    for (const a of this.afterimages) {
      ctx.globalAlpha = (a.life / a.max) * 0.55
      drawCharacter(ctx, a.spec, a.pose, a.x, a.y, a.dir, a.color, 0)
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    this.boss.drawSelf(ctx)
    this.player.draw(ctx)
    for (const h of this.hazards) if (h.draw && h.t >= h.warn) h.draw(h, ctx, this)
    this.drawParticles(ctx)
    if (this.ult) this.drawUlt(ctx)
    for (const t of this.texts) {
      ctx.globalAlpha = Math.min(1, t.life / t.max * 2)
      ctx.font = font(t.size, 900)
      ctx.textAlign = 'center'
      ctx.lineWidth = 4
      ctx.strokeStyle = 'rgba(10,4,16,0.85)'
      ctx.strokeText(t.str, t.x, t.y)
      ctx.fillStyle = t.color
      ctx.fillText(t.str, t.x, t.y)
    }
    ctx.globalAlpha = 1
    ctx.restore()
    this.drawHud(ctx)
    if (this.flash) {
      ctx.globalAlpha = Math.max(0, this.flash.a)
      ctx.fillStyle = this.flash.color
      ctx.fillRect(0, 0, W, H)
      ctx.globalAlpha = 1
    }
    if (this.state === 'dying') {
      ctx.fillStyle = `rgba(40,0,10,${Math.min(0.75, this.stateT * 0.4)})`
      ctx.fillRect(0, 0, W, H)
    }
    if (this.state === 'bossDown' && this.stateT > 2.2) {
      ctx.fillStyle = `rgba(0,0,0,${Math.min(1, (this.stateT - 2.2))})`
      ctx.fillRect(0, 0, W, H)
    }
    if (this.fade > 0) {
      ctx.fillStyle = `rgba(0,0,0,${this.fade})`
      ctx.fillRect(0, 0, W, H)
    }
  }
  drawShadow(ctx, x, y, r) {
    const k = clamp(1 - (GROUND - y) / 400, 0.2, 1)
    ctx.fillStyle = `rgba(0,0,0,${0.35 * k})`
    ctx.beginPath(); ctx.ellipse(x, GROUND + 3, r * k, 6 * k, 0, 0, TAU); ctx.fill()
  }
  drawAmbience(ctx) {
    const t = this.time
    ctx.globalCompositeOperation = 'lighter'
    if (this.stage === 0) {
      // drifting fog
      for (let i = 0; i < 3; i++) {
        const x = ((t * (12 + i * 6) + i * 500) % (W + 600)) - 300
        glow(ctx, x, 560 + i * 18, 260, '#5a4a9a', 0.18)
      }
      glow(ctx, 300, 536, 40 + Math.sin(t * 9) * 3, '#ffb060', 0.5)
      glow(ctx, 980, 536, 40 + Math.sin(t * 8 + 1) * 3, '#ffb060', 0.5)
    } else {
      // light shafts from the rose window
      for (let i = 0; i < 5; i++) {
        const a = 0.15 + Math.sin(t * 0.3 + i) * 0.03
        ctx.fillStyle = `rgba(255,120,180,${a * 0.35})`
        const x0 = 560 + i * 40, sw = Math.sin(t * 0.2 + i * 2) * 40
        ctx.beginPath(); ctx.moveTo(x0, 220); ctx.lineTo(x0 + 30, 220); ctx.lineTo(200 + i * 220 + 120 + sw, GROUND); ctx.lineTo(200 + i * 220 + sw, GROUND); ctx.fill()
      }
      // candelabras
      for (const cx of [300, 980]) {
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = '#2a1d10'
        ctx.fillRect(cx - 3, GROUND - 90, 6, 90)
        ctx.fillRect(cx - 26, GROUND - 92, 52, 4)
        ctx.fillStyle = '#e8c46a'
        ctx.fillRect(cx - 18, GROUND - 4, 36, 4)
        ctx.globalCompositeOperation = 'lighter'
        for (const dx of [-22, 0, 22]) {
          ctx.fillStyle = '#f2eadc'
          ctx.fillRect(cx + dx - 3, GROUND - 108, 6, 16)
          const fl = Math.sin(t * 13 + dx) * 2
          glow(ctx, cx + dx, GROUND - 114 + fl * 0.3, 16 + fl, '#ffb050', 0.9)
          glow(ctx, cx + dx, GROUND - 112, 60, '#ff7030', 0.25)
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over'
  }
  drawMagicCircle(ctx, m) {
    const k = Math.min(1, m.t * 2)
    ctx.save()
    ctx.translate(m.x, m.y)
    ctx.scale(1, 0.35)
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = k
    ctx.strokeStyle = '#ff2a55'
    ctx.lineWidth = 3
    ctx.rotate(m.t * 1.2)
    ctx.beginPath(); ctx.arc(0, 0, 120 * k, 0, TAU); ctx.stroke()
    ctx.beginPath(); ctx.arc(0, 0, 96 * k, 0, TAU); ctx.stroke()
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU
      const b = ((i + 2) / 6) * TAU
      ctx.moveTo(Math.cos(a) * 96 * k, Math.sin(a) * 96 * k)
      ctx.lineTo(Math.cos(b) * 96 * k, Math.sin(b) * 96 * k)
    }
    ctx.stroke()
    ctx.restore()
    ctx.globalAlpha = 1
  }
  drawUlt(ctx) {
    const u = this.ult
    ctx.fillStyle = `rgba(6,2,14,${u.dark})`
    ctx.fillRect(0, 0, W, H)
    // floating glass panels with reflections
    for (const pn of u.panels) {
      pn.a += pn.va * this.dt
      ctx.save()
      ctx.translate(pn.x, pn.y + Math.sin(this.time * 2 + pn.seed * 6) * 8)
      ctx.rotate(pn.a)
      ctx.globalAlpha = Math.min(1, u.t)
      const g = ctx.createLinearGradient(-pn.r, -pn.r, pn.r, pn.r)
      g.addColorStop(0, 'rgba(190,200,255,0.35)')
      g.addColorStop(0.5, 'rgba(255,255,255,0.65)')
      g.addColorStop(1, 'rgba(120,80,200,0.3)')
      ctx.fillStyle = g
      ctx.strokeStyle = '#ffd0e0'
      ctx.lineWidth = 1.5
      ctx.beginPath(); ctx.moveTo(0, -pn.r); ctx.lineTo(pn.r * 0.8, -pn.r * 0.1); ctx.lineTo(pn.r * 0.3, pn.r); ctx.lineTo(-pn.r * 0.7, pn.r * 0.4); ctx.closePath()
      ctx.fill(); ctx.stroke()
      // a red eye in the glass
      ctx.fillStyle = '#ff1e3c'
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 3.5, 0, 0, TAU); ctx.fill()
      ctx.restore()
    }
    ctx.globalAlpha = 1
    // cracks spreading from the queen
    if (!u.shattered) {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      const cx = this.boss.x, cy = this.boss.y - 80
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU + 0.2
        let x = cx, y = cy
        const L = 900 * u.crack
        for (let s = 0; s < 6; s++) {
          ctx.moveTo(x, y)
          x += Math.cos(a + Math.sin(i * 7 + s) * 0.4) * L / 6
          y += Math.sin(a + Math.sin(i * 7 + s) * 0.4) * L / 6
          ctx.lineTo(x, y)
        }
      }
      ctx.stroke()
    }
  }
  drawParticles(ctx) {
    for (const q of this.particles) {
      const k = q.life / q.max
      switch (q.type) {
        case 'spark':
          ctx.globalCompositeOperation = 'lighter'
          ctx.strokeStyle = q.color
          ctx.globalAlpha = k
          ctx.lineWidth = 2
          ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 0.03, q.y - q.vy * 0.03); ctx.stroke()
          break
        case 'glow':
          ctx.globalCompositeOperation = 'lighter'
          glow(ctx, q.x, q.y, q.size, q.color, k * 0.6)
          break
        case 'mote':
          ctx.globalCompositeOperation = 'lighter'
          glow(ctx, q.x, q.y, q.size * 4, q.color, Math.min(1, k * 3) * 0.5)
          break
        case 'petal':
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = Math.min(1, k * 4)
          ctx.fillStyle = q.color
          ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot)
          ctx.beginPath(); ctx.ellipse(0, 0, q.size, q.size * 0.55 * Math.abs(Math.sin(q.rot * 0.7)) + 0.6, 0, 0, TAU); ctx.fill()
          ctx.restore()
          break
        case 'shard': {
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = Math.min(1, k * 2)
          ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot)
          const s = q.size
          ctx.fillStyle = 'rgba(210,220,255,0.75)'
          ctx.strokeStyle = q.seed > 0.5 ? '#ffd0e0' : '#b9a0ff'
          ctx.lineWidth = 1
          ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.6, s * (0.3 + q.seed * 0.4)); ctx.lineTo(-s * 0.5, s * 0.6); ctx.closePath(); ctx.fill(); ctx.stroke()
          ctx.restore()
          break
        }
        case 'blood':
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = k
          ctx.fillStyle = '#c4102e'
          ctx.beginPath(); ctx.arc(q.x, q.y, q.size, 0, TAU); ctx.fill()
          break
        case 'ring':
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = k
          ctx.strokeStyle = q.color
          ctx.lineWidth = 3 * k + 1
          ctx.beginPath(); ctx.arc(q.x, q.y, lerp(q.r1, q.r0, k), 0, TAU); ctx.stroke()
          break
        case 'star': {
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = k
          ctx.fillStyle = q.color
          const s = q.size * (0.5 + (1 - k) * 0.8)
          ctx.beginPath()
          ctx.moveTo(q.x - s, q.y); ctx.lineTo(q.x - 3, q.y - 3); ctx.lineTo(q.x, q.y - s); ctx.lineTo(q.x + 3, q.y - 3)
          ctx.lineTo(q.x + s, q.y); ctx.lineTo(q.x + 3, q.y + 3); ctx.lineTo(q.x, q.y + s); ctx.lineTo(q.x - 3, q.y + 3)
          ctx.closePath(); ctx.fill()
          glow(ctx, q.x, q.y, s * 0.8, q.color, k * 0.6)
          break
        }
        case 'bat': {
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = k
          ctx.fillStyle = '#2a0614'
          const s = q.size, f = Math.sin(q.life * 40) * 0.6
          ctx.beginPath()
          ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - s, q.y - s * f); ctx.lineTo(q.x - s * 0.5, q.y + 2); ctx.lineTo(q.x, q.y + 3)
          ctx.lineTo(q.x + s * 0.5, q.y + 2); ctx.lineTo(q.x + s, q.y - s * f); ctx.closePath(); ctx.fill()
          break
        }
        case 'line':
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = k
          ctx.strokeStyle = q.color
          ctx.lineWidth = q.size * k
          ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x2, q.y2); ctx.stroke()
          ctx.strokeStyle = '#ffffff'
          ctx.lineWidth = q.size * k * 0.3
          ctx.stroke()
          break
        case 'thrust': {
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = k
          const len = 110 * (1 - k * 0.3)
          const gr = ctx.createLinearGradient(q.x, 0, q.x + q.dir * len, 0)
          gr.addColorStop(0, 'rgba(255,42,85,0)')
          gr.addColorStop(1, 'rgba(255,200,215,1)')
          ctx.fillStyle = gr
          ctx.beginPath(); ctx.moveTo(q.x, q.y - 10); ctx.lineTo(q.x + q.dir * len, q.y); ctx.lineTo(q.x, q.y + 10); ctx.closePath(); ctx.fill()
          break
        }
        case 'arc': {
          const p = q.follow
          const x = p.x + q.ox, y = p.y + q.oy
          const prog = 1 - k
          ctx.globalCompositeOperation = 'lighter'
          ctx.save()
          ctx.translate(x, y)
          ctx.scale(q.dir, 1)
          let a0, a1, r
          if (q.kind === 1) { a0 = -1.9; a1 = 1.1; r = 62 }
          else if (q.kind === 2) { a0 = 1.2; a1 = -1.7; r = 60 }
          else { a0 = -2.6; a1 = 2.6; r = 64 }
          const am = lerp(a0, a1, Math.min(1, prog * 1.6))
          const s0 = Math.min(a0, am), s1 = Math.max(a0, am)
          ctx.globalAlpha = k
          ctx.fillStyle = 'rgba(255,42,85,0.55)'
          ctx.beginPath(); ctx.arc(0, 0, r, s0, s1); ctx.arc(0, 0, r - 22, s1, s0, true); ctx.closePath(); ctx.fill()
          ctx.fillStyle = 'rgba(255,220,230,0.95)'
          ctx.beginPath(); ctx.arc(0, 0, r, s0, s1); ctx.arc(0, 0, r - 6, s1, s0, true); ctx.closePath(); ctx.fill()
          ctx.restore()
          break
        }
      }
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
  drawHud(ctx) {
    const t = this.env.t
    const p = this.player
    const b = this.boss
    // player HP
    ctx.save()
    ctx.fillStyle = 'rgba(8,4,16,0.65)'
    roundRect(ctx, 24, 22, 330, 54, 8); ctx.fill()
    ctx.strokeStyle = 'rgba(232,196,106,0.6)'
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.font = font(15, 700)
    ctx.textAlign = 'left'
    ctx.fillStyle = '#f3e9ff'
    ctx.fillText('NOCTIA', 38, 44)
    ctx.fillStyle = '#ffb0c0'
    ctx.font = font(12, 700)
    ctx.fillText(`${t('hp')} ${Math.max(0, Math.ceil(p.hp))}`, 270, 44)
    ctx.fillStyle = '#1a0a14'
    ctx.fillRect(38, 52, 300, 12)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(38, 52, 300 * clamp(p.hpShown / p.maxHp, 0, 1), 12)
    const hg = ctx.createLinearGradient(38, 0, 338, 0)
    hg.addColorStop(0, '#8a0f2c'); hg.addColorStop(1, '#ff2a55')
    ctx.fillStyle = hg
    ctx.fillRect(38, 52, 300 * clamp(p.hp / p.maxHp, 0, 1), 12)
    // timer
    ctx.textAlign = 'right'
    ctx.font = font(20, 700)
    ctx.fillStyle = '#f3e9ff'
    ctx.fillText(fmtTime(this.stats.time), W - 80, 48)
    // boss HP
    if (b && this.state !== 'done') {
      const bw = 640, bx = (W - bw) / 2, by = H - 46
      ctx.globalAlpha = this.state === 'intro' ? clamp(this.stateT - 1, 0, 1) : b.dead ? Math.max(0, 1 - this.stateT) : 1
      ctx.fillStyle = 'rgba(8,4,16,0.7)'
      roundRect(ctx, bx - 14, by - 30, bw + 28, 52, 8); ctx.fill()
      ctx.strokeStyle = 'rgba(232,196,106,0.6)'
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.font = font(16, 700)
      ctx.fillStyle = '#f3e9ff'
      ctx.fillText(t(b.nameKey), W / 2, by - 9)
      ctx.fillStyle = '#1a0a14'
      ctx.fillRect(bx, by, bw, 10)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(bx, by, bw * clamp(b.hpShown / b.maxHp, 0, 1), 10)
      const bg = ctx.createLinearGradient(bx, 0, bx + bw, 0)
      bg.addColorStop(0, '#4b2a86'); bg.addColorStop(1, this.stage === 0 ? '#8a4dff' : '#c41c3e')
      ctx.fillStyle = bg
      ctx.fillRect(bx, by, bw * clamp(b.hp / b.maxHp, 0, 1), 10)
      ctx.fillStyle = '#e8c46a'
      ctx.fillRect(bx + bw * 0.5 - 1, by - 3, 2, 16)
      ctx.globalAlpha = 1
    }
    // intro banner
    if (this.banner && this.banner.t < 3.2) {
      const k = this.banner.t
      const a = k < 0.5 ? k / 0.5 : k > 2.6 ? Math.max(0, 1 - (k - 2.6) / 0.6) : 1
      ctx.globalAlpha = a
      const y = H * 0.36
      const gr = ctx.createLinearGradient(0, 0, W, 0)
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(10,4,18,0.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = gr
      ctx.fillRect(0, y - 70, W, 130)
      ctx.strokeStyle = this.stage === 0 ? '#8a4dff' : '#c41c3e'
      ctx.lineWidth = 1.5
      const lw = 520 * easeOut(Math.min(1, k * 1.5))
      ctx.beginPath(); ctx.moveTo(W / 2 - lw, y - 66); ctx.lineTo(W / 2 + lw, y - 66); ctx.moveTo(W / 2 - lw, y + 58); ctx.lineTo(W / 2 + lw, y + 58); ctx.stroke()
      ctx.textAlign = 'center'
      ctx.fillStyle = '#d9cfee'
      ctx.font = font(18, 600)
      ctx.fillText(t(this.banner.stage), W / 2, y - 30)
      ctx.fillStyle = '#ffffff'
      ctx.font = font(42, 800)
      ctx.shadowColor = this.stage === 0 ? '#8a4dff' : '#ff2a55'
      ctx.shadowBlur = 18
      ctx.fillText(t(this.banner.name), W / 2 + (1 - easeOut(Math.min(1, k * 2))) * 60, y + 22)
      ctx.shadowBlur = 0
      ctx.globalAlpha = 1
    }
    // skill name
    if (this.skillBanner) {
      const k = this.skillBanner.t
      const a = k < 0.15 ? k / 0.15 : k > 1.4 ? Math.max(0, 1 - (k - 1.4) / 0.4) : 1
      ctx.globalAlpha = a
      const big = this.skillBanner.big
      const y = big ? 150 : 108
      ctx.fillStyle = 'rgba(10,4,18,0.72)'
      const wdt = big ? 520 : 340
      ctx.beginPath(); ctx.moveTo(W / 2 - wdt / 2 - 20, y - 26); ctx.lineTo(W / 2 + wdt / 2 + 20, y - 26); ctx.lineTo(W / 2 + wdt / 2, y + 12); ctx.lineTo(W / 2 - wdt / 2, y + 12); ctx.closePath(); ctx.fill()
      ctx.strokeStyle = '#c41c3e'
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.font = font(big ? 30 : 22, 800)
      ctx.fillStyle = big ? '#ffd0e0' : '#f3e9ff'
      ctx.fillText(t(this.skillBanner.key), W / 2, y + 2)
      ctx.globalAlpha = 1
    }
    if (this.sayLine) {
      const k = this.sayLine.t
      ctx.globalAlpha = k < 0.2 ? k / 0.2 : Math.max(0, Math.min(1, (2.4 - k) / 0.4))
      ctx.textAlign = 'center'
      ctx.font = font(24, 700)
      ctx.fillStyle = '#ffffff'
      ctx.strokeStyle = 'rgba(10,4,16,0.9)'
      ctx.lineWidth = 5
      const bx = clamp(b.x, 220, W - 220)
      const sy = b.y - 210 < 230 ? b.y + 50 : b.y - 210
      ctx.strokeText(t(this.sayLine.key), bx, sy)
      ctx.fillText(t(this.sayLine.key), bx, sy)
      ctx.globalAlpha = 1
    }
    // tutorial
    if (this.tutorial > 0 && this.state !== 'done') {
      const L = this.env.labels()
      ctx.globalAlpha = Math.min(1, this.tutorial)
      ctx.textAlign = 'center'
      ctx.font = font(17, 600)
      ctx.fillStyle = '#f3e9ff'
      ctx.strokeStyle = 'rgba(10,4,16,0.9)'
      ctx.lineWidth = 4
      const l1 = t('tutorial1', L), l2 = t('tutorial2', L)
      ctx.strokeText(l1, W / 2, 150); ctx.fillText(l1, W / 2, 150)
      ctx.fillStyle = '#ffd166'
      ctx.strokeText(l2, W / 2, 178); ctx.fillText(l2, W / 2, 178)
      ctx.globalAlpha = 1
    }
    ctx.restore()
  }
}

export function fmtTime(s) {
  const m = Math.floor(s / 60)
  const sec = s - m * 60
  return `${m}:${sec < 10 ? '0' : ''}${sec.toFixed(2)}`
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}
