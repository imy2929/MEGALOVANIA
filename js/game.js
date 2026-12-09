import {
  W, H, GROUND, SPECS, ASSETS, basePose, drawCharacter, drawMirror, drawSword,
  drawClockFace, drawEclipseBell, drawKaleidoscope,
  paintShrine, paintCathedral,
} from './art.js'
import {
  ActionCamera, VfxManager, buildFractalBolt, drawFractalBolt, drawAnamorphicGleam,
  drawElectricCrackle, drawPhantom, buildEasedTrailStops, DASH_EASED_MILESTONES,
  drawSightline, drawRazorCut,
} from './vfx.js'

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
function normUpperAngle(a) {
  return a > Math.PI * 0.5 ? a - TAU : a
}
function arcRect(cx, cy, r, a0, a1, box) {
  if (!circleRect(cx, cy, r, box)) return false
  const lo = Math.min(a0, a1)
  const hi = Math.max(a0, a1)
  if (hi - lo >= TAU - 0.01) return true
  const bx0 = box.x, bx1 = box.x + box.w, by0 = box.y, by1 = box.y + box.h
  const bxm = (bx0 + bx1) * 0.5, bym = (by0 + by1) * 0.5
  const nx = clamp(cx, bx0, bx1), ny = clamp(cy, by0, by1)
  // Very close to arc origin while the sweep is active
  if ((nx - cx) ** 2 + (ny - cy) ** 2 <= 44 * 44) return true
  const pts = [
    [nx, ny], [bxm, bym],
    [bx0, by0], [bx1, by0], [bx0, by1], [bx1, by1],
    [bxm, by0], [bxm, by1], [bx0, bym], [bx1, bym],
  ]
  const r2 = r * r
  for (const [px, py] of pts) {
    const dx = px - cx, dy = py - cy
    if (dx * dx + dy * dy <= r2) {
      const ang = normUpperAngle(Math.atan2(dy, dx))
      if (ang >= lo && ang <= hi) return true
    }
  }
  const rayR = Math.max(0, r - 3)
  if (lineRect(cx, cy, cx + Math.cos(lo) * rayR, cy + Math.sin(lo) * rayR, 4, box)) return true
  if (lineRect(cx, cy, cx + Math.cos(hi) * rayR, cy + Math.sin(hi) * rayR, 4, box)) return true
  return false
}
function hazardHits(h, box) {
  if (h.shape === 'rect') return rectRect(h, box)
  if (h.shape === 'circle') return circleRect(h.x, h.y, h.r, box)
  if (h.shape === 'line') return lineRect(h.x1, h.y1, h.x2, h.y2, h.w, box)
  if (h.shape === 'arc') return arcRect(h.cx, h.cy, h.r, h.a0, h.a1, box)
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
  if (spec.id === 'vermilla') {
    if (pose.sprite === 'whipBack') return { x: x - dir * 24, y: y - 168 + (pose.bob || 0) }
    if (pose.sprite === 'raise') return { x: x + dir * 26, y: y - 205 + (pose.bob || 0) }
    return { x: x + dir * 82, y: y - 134 + (pose.bob || 0) }
  }
  if (spec.id === 'shigure') {
    return { x: x + dir * 68, y: y - 92 + (pose.bob || 0) }
  }
  return { x: x + dir * 52, y: y - 84 + (pose.bob || 0) }
}

// Midpoint-displacement fractal lightning wrapper (powered by js/vfx.js)
function drawLightning(ctx, x1, y1, x2, y2, color = '#7fe8ff', core = '#ffffff', width = 4, seed = 1, jitter = 22) {
  const dist = Math.hypot(x2 - x1, y2 - y1)
  if (dist < 4) return
  const jRatio = clamp(jitter / Math.max(80, dist), 0.08, 0.34)
  const secondary = color === '#ffd166' ? '#ff3858' : color === '#ff4d7a' ? '#9b1038' : '#7a3dff'
  const bolt = buildFractalBolt(x1, y1, x2, y2, { detail: 4, jitter: jRatio, roughness: 0.62, branches: 2, branchLength: 0.28, seed })
  drawFractalBolt(ctx, bolt, { core, primary: color, secondary, width, alpha: 0.95 })
}

// 8-point anamorphic anime star burst (powered by js/vfx.js)
function drawStarBurst(ctx, x, y, r, color = '#7fe8ff', alpha = 1) {
  const sec = color === '#ffd166' ? '#ff3060' : color === '#ff5a88' ? '#a01038' : '#7a3dff'
  drawAnamorphicGleam(ctx, x, y, r, color, sec, alpha, 0)
}

// =====================================================================
// Player
// =====================================================================
const PC = {
  accel: 3000, airAccel: 2300, maxRun: 340, friction: 2600, airFriction: 520,
  gravity: 2300, jumpV: 912, djumpV: 832, maxFall: 1150,
  dashV: 1118, dashT: 0.17, dashCD: 0.2, dashIF: 0.16, parryWin: 0.24, shigureParryWin: 0.06,
}

// air dashes allowed before landing
const AIR_DASHES = 3
// after a parry, every hit is blocked with no damage for this long (seconds), until the player attacks
const PARRY_SHIELD = 3

class Player {
  constructor(g) {
    this.g = g
    this.spec = SPECS.noctia
    this.reset()
  }
  reset() {
    this.x = 260; this.y = GROUND; this.vx = 0; this.vy = 0
    this.dir = 1; this.onGround = true; this.jumps = 0; this.airDashes = AIR_DASHES
    this.hp = 100; this.maxHp = 100; this.hpShown = 100; this.hpHold = 0
    this.dashT = 0; this.dashCD = 0; this.dashIF = 0; this.dashBuf = 0; this.dashDir = 1; this.dashMileIdx = 0
    this.attackT = -1; this.attackKind = 0; this.combo = 0; this.comboWindow = 0; this.hitSet = new Set()
    this.guarding = false; this.parryT = 0; this.parryAge = 99; this.guardFlash = 0; this.guardComboT = 0
    this.crouch = false
    this.iframes = 0; this.parryIframes = 0; this.hurtT = 0; this.dead = false; this.deadT = 0; this.parryShield = 0
    this.coyote = 0; this.jumpBuf = 0; this.runPh = 0; this.t = 0; this.landT = 0
    this.afterT = 0; this.pose = basePose(); this.flash = 0; this.parryCue = 0; this.squash = 1
    // Layer 1 feedback: visual-only spring recoil & squash-stretch (never alters hitbox coords!)
    this.recoilX = 0; this.recoilY = 0; this.recoilVx = 0; this.recoilVy = 0
    this.recoilRot = 0; this.recoilRotV = 0
    this.squashX = 1; this.squashY = 1
  }
  kickRecoil(vx, vy = 0, rotV = 0, sx = 0.88, sy = 1.12) {
    this.recoilVx += vx
    this.recoilVy += vy
    this.recoilRotV += rotV
    this.squashX = sx
    this.squashY = sy
  }
  box() {
    if (this.crouch || this.dashT > 0) return { x: this.x - 15, y: this.y - 64, w: 30, h: 62 }
    return { x: this.x - 14, y: this.y - 114, w: 28, h: 110 }
  }
  parryWin(h = null) {
    if (h && h.parryWin != null) return h.parryWin
    if (this.g.boss instanceof Shigure) {
      if (!h && this.g.boss.currentAttack === 'iai') return PC.parryWin
      return PC.shigureParryWin
    }
    return PC.parryWin
  }
  canParry(h) {
    if (!this.guarding || (h && h.unparryable)) return false
    return this.parryAge < this.parryWin(h)
  }
  update(dt, inp) {
    const g = this.g
    this.t += dt
    this.iframes = Math.max(0, this.iframes - dt)
    this.parryIframes = Math.max(0, (this.parryIframes || 0) - dt)
    this.parryShield = Math.max(0, (this.parryShield || 0) - dt)
    if (this.dashT <= 0) this.dashCD = Math.max(0, this.dashCD - dt)
    this.dashIF = Math.max(0, this.dashIF - dt)
    this.parryAge = Math.min(99, this.parryAge + dt)
    this.parryT = Math.max(0, this.parryT - dt)
    this.flash = Math.max(0, this.flash - dt)
    this.parryCue = Math.max(0, this.parryCue - dt)
    this.comboWindow = Math.max(0, this.comboWindow - dt)
    this.guardFlash = Math.max(0, this.guardFlash - dt)
    this.guardComboT = Math.max(0, this.guardComboT - dt)
    this.hpHold = Math.max(0, this.hpHold - dt)
    this.squash = lerp(this.squash, 1, Math.min(1, dt * 12))
    this.squashX = lerp(this.squashX, 1, Math.min(1, dt * 14))
    this.squashY = lerp(this.squashY, 1, Math.min(1, dt * 14))
    // Damped spring visual recoil recovery
    this.recoilVx += (-260 * this.recoilX - 20 * this.recoilVx) * dt
    this.recoilVy += (-260 * this.recoilY - 20 * this.recoilVy) * dt
    this.recoilRotV += (-240 * this.recoilRot - 18 * this.recoilRotV) * dt
    this.recoilX = clamp(this.recoilX + this.recoilVx * dt, -28, 28)
    this.recoilY = clamp(this.recoilY + this.recoilVy * dt, -22, 22)
    this.recoilRot = clamp(this.recoilRot + this.recoilRotV * dt, -0.35, 0.35)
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
      this.parryAge = 0
      this.parryT = this.parryWin()
      this.attackT = -1
    }
    if (!wantGuard) {
      this.parryAge = 99
      this.parryT = 0
    }
    this.guarding = wantGuard
    this.crouch = control && inp.down && this.onGround && !this.guarding && this.dashT <= 0 && this.attackT < 0

    // ---- dash ----
    // a press slightly before the dash is ready is kept for a moment (like the jump buffer)
    if (control && inp.dashP) this.dashBuf = 0.15
    this.dashBuf = Math.max(0, (this.dashBuf || 0) - dt)
    if (control && this.dashBuf > 0 && this.dashCD <= 0 && this.dashT <= 0 && (this.onGround || this.airDashes > 0)) {
      this.dashBuf = 0
      const d = ix !== 0 ? Math.sign(ix) : this.dir
      this.dir = d
      this.dashDir = d
      this.dashT = PC.dashT
      this.dashIF = PC.dashIF
      this.dashCD = PC.dashCD
      this.dashMileIdx = 0
      this.attackT = -1
      this.guarding = false
      this.parryAge = 99
      this.parryT = 0
      if (!this.onGround) this.airDashes--
      this.vy = 0
      this.kickRecoil(-d * 30, 0, d * 0.08, 1.18, 0.88)
      g.sound.play('dash')
      g.vfx.spawnShockRing(this.x - d * 10, this.y - 56, { r0: 10, r1: 68, dur: 0.24, primary: '#ff3466', secondary: '#8a0e32', thickness: 8 })
      if (this.onGround) g.vfx.spawnDustPuff(this.x, GROUND, d, 5, '#e8b8d4')
      g.camera.punch(d * 65, 0, d * 0.011)
      for (let i = 0; i < 8; i++) g.spark(this.x, this.y - rand(10, 80), -d * rand(220, 560), rand(-45, 45), '#ff5a7a', 0.26)
    }
    if (this.dashT > 0) {
      this.dashT -= dt
      this.vx = this.dashDir * PC.dashV
      this.vy = 0
      // Non-uniform eased afterimages ("緩急のある残像"): tight launch -> wide blazing middle gap -> crisp brake!
      const u = clamp(1 - this.dashT / PC.dashT, 0, 1)
      while (this.dashMileIdx < DASH_EASED_MILESTONES.length && u >= DASH_EASED_MILESTONES[this.dashMileIdx].u) {
        const m = DASH_EASED_MILESTONES[this.dashMileIdx++]
        g.afterimage(this, '#ff2a55', m.life * 0.72, { stretch: m.stretch, alphaScale: m.alpha })
      }
      if (this.dashT <= 0) {
        this.vx = this.dashDir * PC.maxRun * 1.15
        if (this.onGround) g.vfx.spawnDustPuff(this.x, GROUND, -this.dashDir, 3, '#cbb8f5')
      }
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
          g.vfx.spawnDustPuff(this.x, GROUND, 0, 5)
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
      if (this.parryShield > 0 || this.parryIframes > 0) {
        const hadShield = this.parryShield > 0
        this.parryShield = 0
        this.parryIframes = 0
        if (hadShield) {
          const cx = this.x, cy = this.y - 66
          for (let i = 0; i < 10; i++) {
            const a = (i / 10) * TAU + rand(-0.2, 0.2)
            g.spark(cx + Math.cos(a) * 46, cy + Math.sin(a) * 64, Math.cos(a) * rand(120, 260), Math.sin(a) * rand(120, 260), i % 2 ? '#ffd166' : '#ff6b8a', 0.28)
          }
        }
      }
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
        g.vfx.spawnDustPuff(this.x, GROUND, 0, 5)
      }
      this.vy = 0; this.onGround = true; this.jumps = 0; this.airDashes = AIR_DASHES
    } else {
      this.onGround = false
    }
    if (this.y < 40) { this.y = 40; this.vy = Math.max(0, this.vy) }
    this.landT = Math.max(0, this.landT - dt)
    if (this.hpHold <= 0) this.hpShown = lerp(this.hpShown, this.hp, Math.min(1, dt * 6))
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
    p.squash = this.squash
    if (this.dead) {
      p.sprite = 'jump'
      p.rot = -0.55 - Math.min(1, this.deadT) * 0.95
      p.bob = Math.min(1, this.deadT * 2.2) * 32
      this.pose = p
      return
    }
    if (this.hurtT > 0) {
      p.sprite = 'jump'
      p.rot = -0.26
      p.bob = -4
    } else if (this.dashT > 0) {
      p.sprite = 'run'
      p.rot = 0.24
      p.scaleX = 1.12; p.scaleY = 0.93
      p.bob = -8
      p.aura = 1; p.auraColor = '#ff2a55'
    } else if (this.attackT >= 0) {
      const k = clamp(this.attackT / this.attackDur(), 0, 1)
      const e = easeOut(Math.min(1, k / 0.45))
      if (this.attackKind === 1) {
        p.sprite = 'attack1'
        p.rot = lerp(-0.1, 0.12, e)
        p.ox = lerp(-6, 12, e)
      } else if (this.attackKind === 2) {
        p.sprite = 'attack2'
        p.rot = lerp(0.08, -0.06, e)
        p.ox = lerp(0, 14, e)
      } else if (this.attackKind === 3) {
        p.sprite = 'attack3'
        p.ox = lerp(-8, 26, e)
        p.scaleX = lerp(0.95, 1.08, e)
        p.aura = 0.85; p.auraColor = '#ff2a55'
      } else {
        p.sprite = 'attack2'
        p.rot = lerp(-0.22, 0.18, e)
        p.bob = -6
      }
    } else if (this.guarding) {
      p.sprite = 'guard'
      p.bob = 2
      if (this.parryT > 0) { p.aura = 1; p.auraColor = '#ffd0dc' }
    } else if (this.crouch) {
      p.sprite = 'idle'
      p.scaleY = 0.72; p.scaleX = 1.1
      p.bob = 4
    } else if (!this.onGround) {
      p.sprite = 'jump'
      p.rot = clamp(this.vy / 2600, -0.18, 0.2)
      p.bob = -6
    } else if (Math.abs(this.vx) > 30) {
      this.runPh += Math.abs(this.vx) * dt * 0.048
      const ph = this.runPh
      const amt = clamp(Math.abs(this.vx) / PC.maxRun, 0.3, 1)
      p.sprite = 'run'
      p.bob = -Math.abs(Math.sin(ph)) * 9 * amt
      p.rot = (Math.sign(this.vx) === this.dir ? 0.08 : -0.15) * amt + Math.sin(ph * 2) * 0.035 * amt
      p.scaleY = 1 + Math.sin(ph * 2) * 0.035 * amt
      p.scaleX = 1 - Math.sin(ph * 2) * 0.025 * amt
    } else {
      p.sprite = 'idle'
      p.bob = Math.sin(t * 2.8) * 1.5 + (this.landT > 0 ? 6 : 0)
    }
    this.pose = p
  }
  // golden-crimson rose barrier while the post-parry shield lasts; blinks in its last half second
  drawShield(ctx) {
    const k = this.parryShield
    if (k < 0.5 && Math.floor(this.t * 16) % 2 === 0) return
    const a = Math.min(1, k / 0.5) * 0.9
    const cx = this.x, cy = this.y - 66, t = this.t
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    glow(ctx, cx, cy, 96 + Math.sin(t * 6) * 6, '#ff2a55', 0.35 * a)
    glow(ctx, cx, cy, 64, '#ffd166', 0.25 * a)
    ctx.translate(cx, cy)
    ctx.globalAlpha = a
    ctx.strokeStyle = '#ffd166'
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.ellipse(0, 0, 62, 86, 0, 0, TAU); ctx.stroke()
    ctx.strokeStyle = '#ff6b8a'
    ctx.lineWidth = 1.2
    ctx.rotate(t * 1.6)
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * TAU
      ctx.moveTo(Math.cos(a0) * 54, Math.sin(a0) * 76)
      ctx.lineTo(Math.cos(a0 + TAU / 3) * 54, Math.sin(a0 + TAU / 3) * 76)
    }
    ctx.stroke()
    ctx.fillStyle = '#fff0c4'
    for (let i = 0; i < 4; i++) {
      const a0 = (i / 4) * TAU
      ctx.beginPath(); ctx.arc(Math.cos(a0) * 62, Math.sin(a0) * 86, 3, 0, TAU); ctx.fill()
    }
    ctx.restore()
  }
  draw(ctx) {
    const g = this.g
    const pose = (this.recoilX || this.recoilY || this.recoilRot || this.squashX !== 1 || this.squashY !== 1)
      ? {
          ...this.pose,
          ox: (this.pose.ox || 0) + this.recoilX * this.dir,
          oy: (this.pose.oy || 0) + this.recoilY,
          rot: (this.pose.rot || 0) + this.recoilRot * this.dir,
          scaleX: (this.pose.scaleX || 1) * this.squashX,
          scaleY: (this.pose.scaleY || 1) * this.squashY,
        }
      : this.pose
    if (this.parryShield > 0 && !this.dead) this.drawShield(ctx)
    if (this.iframes > 0 && this.parryShield <= 0 && !this.dead && Math.floor(this.t * 30) % 2 === 0) ctx.globalAlpha = 0.48
    drawCharacter(ctx, this.spec, pose, this.x, this.y, this.dir, null, this.t)
    ctx.globalAlpha = 1
    if (this.flash > 0) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = Math.min(1, this.flash * 7)
      drawCharacter(ctx, this.spec, pose, this.x, this.y, this.dir, this.flash > 0.06 ? '#ffffff' : '#ff3a5c', this.t)
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
    // Just-Guard / Parry imminent-hit warning: Noctia flashes bright crimson-red + sharp diamond glint right before impact!
    if (this.parryCue > 0 && !this.dead) {
      const k = clamp(this.parryCue / 0.18, 0, 1)
      ctx.save()
      ctx.globalAlpha = 0.58 + 0.38 * k
      drawCharacter(ctx, this.spec, pose, this.x, this.y, this.dir, '#ff1638', this.t)
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.78 * k
      drawCharacter(ctx, this.spec, pose, this.x, this.y, this.dir, '#ff3a5c', this.t)
      // Crisp crimson anime danger cross-glint & converging diamond (replaces old flat ctx.arc!)
      const cx = this.x, cy = this.y - 78
      drawAnamorphicGleam(ctx, cx, cy, 46 * (0.65 + 0.55 * k), '#ff2a55', '#8a0828', 0.9 * k, 0)
      const dr = 24 + (1 - k) * 40
      ctx.strokeStyle = '#ff5a78'
      ctx.lineWidth = 2.6 * k + 0.8
      ctx.globalAlpha = k * 0.92
      ctx.beginPath()
      ctx.moveTo(cx, cy - dr); ctx.lineTo(cx + dr * 0.72, cy); ctx.lineTo(cx, cy + dr); ctx.lineTo(cx - dr * 0.72, cy)
      ctx.closePath(); ctx.stroke()
      ctx.restore()
    }
    if (this.guarding) {
      // ornate gothic crimson magic crest barrier
      const x = this.x + this.dir * 32, y = this.y - 68
      const isParry = this.parryT > 0
      const pulse = isParry ? 1 : 0.65
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.translate(x, y)
      ctx.scale(this.dir, 1)
      glow(ctx, 0, 0, isParry ? 74 : 52, isParry ? '#ffd0dc' : '#ff2a55', pulse * 0.65)
      ctx.strokeStyle = isParry ? '#fff0f5' : '#ff3a66'
      ctx.globalAlpha = pulse
      ctx.lineWidth = isParry ? 3.5 : 2.5
      // Curved gothic lance shield
      ctx.beginPath()
      ctx.moveTo(-4, -60)
      ctx.bezierCurveTo(24, -36, 28, 36, -4, 60)
      ctx.stroke()
      ctx.lineWidth = 1.4
      ctx.strokeStyle = '#ffd166'
      ctx.beginPath()
      ctx.moveTo(-10, -48)
      ctx.bezierCurveTo(16, -26, 18, 26, -10, 48)
      ctx.stroke()
      // Inner gothic diamond rune
      ctx.fillStyle = isParry ? 'rgba(255,210,225,0.35)' : 'rgba(255,42,85,0.2)'
      ctx.beginPath()
      ctx.moveTo(4, -36); ctx.lineTo(22, 0); ctx.lineTo(4, 36); ctx.lineTo(-6, 0)
      ctx.closePath(); ctx.fill(); ctx.stroke()
      ctx.restore()
      ctx.globalAlpha = 1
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
    this.maxHp = hp; this.hp = hp; this.hpShown = hp; this.hpHold = 0
    this.x = W - 280; this.y = GROUND; this.dir = -1
    this.anim = 'idle'; this.animT = 0; this.t = 0
    this.pose = basePose()
    this.visible = true; this.intangible = false; this.alpha = 1
    this.routine = null; this.waitT = 0; this.waitFn = null
    this.flash = 0; this.hitTint = 0; this.stagger = 0; this.phase2 = false; this.pendingPhase = false
    this.last = ''; this.currentAttack = ''; this.afterT = 0; this.trail = 0; this.trailColor = '#8a4dff'
    this.dead = false; this.active = false
    // Layer 1 feedback: visual-only spring recoil & squash-stretch on hit!
    this.recoilX = 0; this.recoilY = 0; this.recoilVx = 0; this.recoilVy = 0
    this.recoilRot = 0; this.recoilRotV = 0
    this.squashX = 1; this.squashY = 1
  }
  kickRecoil(vx, vy = 0, rotV = 0, sx = 0.86, sy = 1.12) {
    this.recoilVx += vx
    this.recoilVy += vy
    this.recoilRotV += rotV
    this.squashX = sx
    this.squashY = sy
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
    this.hpHold = 0.24
    this.flash = 0.065
    this.hitTint = 0.16
    if (this.hp <= 0) { this.die(); return true }
    if (!this.phase2 && this.hp <= this.maxHp * 0.5) { this.phase2 = true; this.pendingPhase = true }
    this.onDamaged()
    return true
  }
  onDamaged() {}
  staggerFor(sec, opt = {}) {
    if (this.dead) return
    const g = this.g
    this.stagger = sec
    this.staggerMax = sec
    // Apply stun state immediately (even during parry hitstop!) so invisible/airborne bosses materialize & shatter mirrors right away
    this.setAnim('hurt')
    this.visible = true; this.intangible = false; this.alpha = 1
    this.trail = 0
    this.whip = null
    if (g.mirrors.length) { for (const m of g.mirrors) g.shards(m.x, m.y, 10, 220); g.mirrors = []; this.mirrors = [] }
    g.mirrorDarkTarget = 0
    g.magicCircle = null
    g.eclipseBell = null
    g.zangetsu = null
    if (opt.x != null) this.x = clamp(opt.x, LEFT + 55, RIGHT - 55)
    else this.x = clamp(this.x, LEFT + 55, RIGHT - 55)
    const targetY = GROUND - (this.hover || 0)
    if (opt.y != null) this.y = Math.min(targetY, opt.y)
    this.vx = opt.inPlace ? 0 : -this.dir * 180
    this.routine = this.staggerRoutine(sec, targetY)
    this.currentAttack = ''
    this.waitT = 0; this.waitFn = null
  }
  *staggerRoutine(sec, targetY = GROUND - (this.hover || 0)) {
    const g = this.g
    let vy = 0
    let elapsed = 0
    while (elapsed < sec) {
      const dt = g.dt
      elapsed += dt
      this.stagger = Math.max(0, sec - elapsed)
      if (this.y < targetY) {
        vy += 2100 * dt
        this.y = Math.min(targetY, this.y + vy * dt)
        if (this.y >= targetY) {
          g.vfx.spawnDustPuff(this.x, GROUND, 0, 5, '#ffd166')
          g.sound.play('land')
        }
      }
      yield
    }
    this.y = targetY
    this.vx = 0
    this.stagger = 0
  }
  die() {
    this.dead = true
    this.routine = null
    this.currentAttack = ''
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
    this.hitTint = Math.max(0, this.hitTint - dt)
    this.hpHold = Math.max(0, this.hpHold - dt)
    if (this.hpHold <= 0) this.hpShown = lerp(this.hpShown, this.hp, Math.min(1, dt * 6))
    // Visual hit recoil & squash-stretch spring recovery
    this.squashX = lerp(this.squashX, 1, Math.min(1, dt * 13))
    this.squashY = lerp(this.squashY, 1, Math.min(1, dt * 13))
    this.recoilVx += (-240 * this.recoilX - 18 * this.recoilVx) * dt
    this.recoilVy += (-240 * this.recoilY - 18 * this.recoilVy) * dt
    this.recoilRotV += (-220 * this.recoilRot - 16 * this.recoilRotV) * dt
    this.recoilX = clamp(this.recoilX + this.recoilVx * dt, -34, 34)
    this.recoilY = clamp(this.recoilY + this.recoilVy * dt, -24, 24)
    this.recoilRot = clamp(this.recoilRot + this.recoilRotV * dt, -0.32, 0.32)
    if (this.dead) return
    if (this.stagger > 0 && this.vx) {
      this.x = clamp(this.x + this.vx * dt, LEFT, RIGHT)
      this.vx *= 0.9
    }
    if (this.active) this.run(dt)
    this.makePose()
  }
  // generic helpers for routines — non-uniform eased afterimages ("緩急のある残像")!
  *wait(sec) { yield sec }
  *flicker(tx, ty = GROUND, speed = 2200) {
    const sx = this.x, sy = this.y
    const totalD = Math.max(1, Math.hypot(tx - sx, ty - sy))
    let traveled = 0
    let mileIdx = 0
    this.setAnim('dash')
    this.dir = tx >= this.x ? 1 : -1
    this.makePose()
    while (true) {
      const dx = tx - this.x, dy = ty - this.y
      const d = Math.hypot(dx, dy)
      const step = speed * this.g.dt
      const u = clamp(traveled / totalD, 0, 1)
      while (mileIdx < DASH_EASED_MILESTONES.length && u >= DASH_EASED_MILESTONES[mileIdx].u) {
        const m = DASH_EASED_MILESTONES[mileIdx++]
        this.g.afterimage(this, this.trailColor, m.life * 0.95, { stretch: m.stretch, alphaScale: m.alpha })
      }
      if (d <= step) { this.x = tx; this.y = ty; break }
      this.x += (dx / d) * step
      this.y += (dy / d) * step
      traveled += step
      yield
    }
    this.setAnim('idle')
  }
  drawSelf(ctx) {
    if (!this.visible || (this.dead && this.alpha <= 0.01)) return
    const pose = (this.recoilX || this.recoilY || this.recoilRot || this.squashX !== 1 || this.squashY !== 1)
      ? {
          ...this.pose,
          ox: (this.pose.ox || 0) + this.recoilX * this.dir,
          oy: (this.pose.oy || 0) + this.recoilY,
          rot: (this.pose.rot || 0) + this.recoilRot * this.dir,
          scaleX: (this.pose.scaleX || 1) * this.squashX,
          scaleY: (this.pose.scaleY || 1) * this.squashY,
        }
      : this.pose
    ctx.globalAlpha = this.alpha
    drawCharacter(ctx, this.spec, pose, this.x, this.y, this.dir, null, this.t)
    ctx.globalAlpha = 1
    if (this.flash > 0 || this.hitTint > 0 || this.stagger > 0) {
      ctx.globalCompositeOperation = 'lighter'
      if (this.flash > 0) {
        // Crisp 2-frame pure white anime impact flash!
        ctx.globalAlpha = 0.92
        drawCharacter(ctx, this.spec, pose, this.x, this.y, this.dir, '#ffffff', this.t)
      } else if (this.hitTint > 0) {
        // Trailing crimson/violet hit-reaction rim glow
        ctx.globalAlpha = (this.hitTint / 0.16) * 0.55
        drawCharacter(ctx, this.spec, pose, this.x, this.y, this.dir, '#ff3466', this.t)
      } else if (this.stagger > 0) {
        ctx.globalAlpha = 0.25 + Math.sin(this.t * 30) * 0.15
        drawCharacter(ctx, this.spec, pose, this.x, this.y, this.dir, '#ffd166', this.t)
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
    // Orbiting golden stun halo & stars above head while staggered
    if (this.stagger > 0 && !this.dead) {
      const hx = this.x, hy = this.y - this.spec.renderH * 0.96
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = 'rgba(255,209,102,0.75)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.ellipse(hx, hy, 38, 10, 0, 0, TAU)
      ctx.stroke()
      for (let i = 0; i < 3; i++) {
        const a = this.t * 6.5 + (i * TAU) / 3
        const sx = hx + Math.cos(a) * 38
        const sy = hy + Math.sin(a) * 10
        drawAnamorphicGleam(ctx, sx, sy, 14, '#ffd166', '#ff4d7a', 0.95, a)
      }
      ctx.restore()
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
    if (this.phase2) { p.aura = 0.7; p.auraColor = '#9b30ff' }
    switch (this.anim) {
      case 'idle':
        p.sprite = 'idle'
        p.bob = Math.sin(t * 2.8) * 2
        break
      case 'dash':
        p.sprite = 'dash'
        p.scaleX = 1.1; p.scaleY = 0.94
        p.aura = 1; p.auraColor = '#7fe8ff'
        break
      case 'stance':
        p.sprite = 'stance'
        p.bob = 2
        p.aura = 0.85; p.auraColor = '#7fe8ff'
        break
      case 'slashEnd':
      case 'swing':
        p.sprite = 'swing'
        p.ox = easeOut(Math.min(1, k / 0.12)) * 18
        p.aura = 0.8; p.auraColor = '#9b30ff'
        break
      case 'raise':
      case 'air':
        p.sprite = 'air'
        p.bob = Math.sin(t * 6) * 4 - 8
        p.aura = 0.9; p.auraColor = '#9b30ff'
        break
      case 'spin':
        p.sprite = 'air'
        p.bob = Math.sin(t * 14) * 5
        p.rot = Math.sin(t * 22) * 0.12
        p.aura = 1; p.auraColor = '#d6234a'
        if (Math.sin(t * 11) > 0) this.dir = 1; else this.dir = -1
        break
      case 'hurt':
        p.sprite = 'hurt'
        p.rot = -0.06
        break
    }
    this.pose = p
  }
  drawSelf(ctx) {
    super.drawSelf(ctx)
    // Ambient maneki-vfx electric_crackle_2d around katana & body in stance, air, raise, or Phase 2!
    if (this.visible && !this.dead && (this.phase2 || this.anim === 'stance' || this.anim === 'air' || this.anim === 'raise')) {
      const hx = this.x + this.dir * 42, hy = this.y - 98
      const intense = this.anim === 'stance' || this.anim === 'air' ? 1.15 : 0.78
      drawElectricCrackle(ctx, hx, hy, this.anim === 'stance' ? 88 : 72, this.t, {
        core: '#ffffff', primary: '#8cf0ff', secondary: '#7a3dff',
      }, intense)
    }
  }
  pick() {
    const pl = this.player
    // anti-air if the player hangs right above
    if (Math.abs(pl.x - this.x) < 150 && pl.y < GROUND - 130 && Math.random() < 0.7 && this.last !== 'tsubame') return this.wrap('tsubame', this.tsubame())
    const list = [['iai', 3], ['clones', 2], ['crescent', 2], ['thousand', 2]]
    if (this.phase2) list.push(['zangetsu', 3])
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
    this.currentAttack = name
    try {
      yield* gen
    } finally {
      this.currentAttack = ''
    }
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
    g.cutin('shigure', 'boss1Name', '#8a4dff', 1.35)
    g.sound.play('vanish')
    g.sound.play('zap')
    g.sound.intensity = 1
    g.flashScreen('#c084ff', 0.42)
    // Colossal sky-to-ground fractal lightning strike with ground scorch & residual after-flickers!
    g.vfx.spawnLightningStrike(this.x + rand(-40, 40), -30, this.x, GROUND, {
      width: 9, jitter: 0.16, branches: 6, primary: '#8cf0ff', secondary: '#8a3dff', ember: '#ff4d8a', dur: 1.25,
    })
    g.vfx.spawnShockRing(this.x, GROUND + 2, { r0: 20, r1: 240, dur: 0.48, ground: true, primary: '#7fe8ff', secondary: '#8a3dff', thickness: 14 })
    g.vfx.spawnImpactFrame(this.x, this.y - 90, { color: '#7fe8ff', accent: '#ffffff', dim: 0.55, dur: 0.3 })
    g.camera.focusMoment(this.x, this.y - 110, 1.15, 0.75)
    g.camera.punch(0, 160, 0.022)
    for (let i = 0; i < 65; i++) g.petal(this.x + rand(-40, 40), this.y - rand(0, 120), rand(-540, 540), rand(-520, 100), 1.7)
    g.shake(12)
    yield 1.25
    this.intangible = false
  }
  // --- 居合・残月: flash-step through the arena, non-uniform eased phantoms + fractal lightning + lingering residue!
  *iai() {
    const g = this.g, pl = this.player
    g.skill('skillIai')
    this.face()
    this.setAnim('stance')
    g.sound.play('sheath')
    const d = this.dir
    const y = GROUND - 66
    let endX = d > 0 ? Math.min(RIGHT - 30, Math.max(pl.x + 240, this.x + 420)) : Math.max(LEFT + 30, Math.min(pl.x - 240, this.x - 420))
    const startX = this.x
    g.addHazard({ shape: 'line', x1: startX, y1: y, x2: endX, y2: y, w: 3, warn: this.P(0.55, 0.42), dur: 0, dmg: 0, owner: this, draw: drawWarnLine('#7fe8ff') })
    for (let i = 0; i < 3; i++) g.glint(this.x + d * 18, this.y - 76)
    yield this.P(0.55, 0.42)
    // Launch ground scorch + wind-kick + electric burst
    g.vfx.spawnGroundScorch(startX, 75, { primary: '#7fe8ff', secondary: '#7a3dff', ember: '#c084ff', dur: 1.2 })
    g.vfx.spawnDustPuff(startX, GROUND, d, 6, '#9fe8ff')
    g.sound.play('iai')
    this.setAnim('dash')
    this.makePose()
    const body = g.addHazard({ shape: 'rect', x: 0, y: 0, w: 66, h: 120, warn: 0, dur: 99, dmg: 18, melee: true, rush: true, parryWin: PC.parryWin, owner: this, draw: null,
      update: (h) => { h.x = this.x - 33; h.y = this.y - 126 } })
    const speed = 2700
    const span = Math.max(1, Math.abs(endX - startX))
    let mileIdx = 0
    while ((endX - this.x) * d > 0) {
      const u = clamp(Math.abs(this.x - startX) / span, 0, 1)
      while (mileIdx < DASH_EASED_MILESTONES.length && u >= DASH_EASED_MILESTONES[mileIdx].u) {
        const m = DASH_EASED_MILESTONES[mileIdx++]
        g.afterimage(this, '#7fe8ff', m.life * 1.05, { stretch: m.stretch * 1.06, alphaScale: m.alpha, color2: '#8a3dff', electric: true, eyeGlint: true })
      }
      this.x += d * speed * g.dt
      if ((endX - this.x) * d < 0) this.x = endX
      if (Math.random() < 0.8) g.spark(this.x - d * 20, y + rand(-48, 48), -d * rand(420, 950), rand(-50, 50), Math.random() < 0.5 ? '#7fe8ff' : '#c084ff', 0.28)
      yield
    }
    body.dead = true
    this.setAnim('slashEnd')
    // Shivering horizontal fractal lightning bolt + lingering ionized slash residue + directional camera punch!
    g.vfx.spawnLightningStrike(startX, y, endX, y, {
      leaderDur: 0.02, mainDur: 0.36, dur: 1.05, width: 7, jitter: 0.11, branches: 5,
      primary: '#7fe8ff', secondary: '#8a3dff', ember: '#ff4d8a', groundImpact: false,
    })
    g.vfx.spawnSlashResidue(startX, y, endX, y, { width: 12, dur: 1.35, primary: '#7fe8ff', secondary: '#9b30ff', electric: true })
    g.vfx.spawnGroundScorch(endX, 95, { primary: '#7fe8ff', secondary: '#7a3dff', ember: '#c084ff', dur: 1.4 })
    g.vfx.spawnDustPuff(endX, GROUND, -d, 5, '#c084ff')
    g.vfx.spawnImpactFrame(endX, y, { color: '#7fe8ff', accent: '#ffffff', dim: 0.48, dur: 0.2 })
    g.camera.punch(d * 185, 0, d * 0.024)
    g.camera.addZoomPunch(0.035, d * 0.01)
    g.star(endX, y, '#7fe8ff')
    g.shake(8)
    this.dir = -d
    // delayed afterimage strikes along the path
    const n = this.P(3, 4)
    for (let i = 0; i < n; i++) {
      const yy = GROUND - rand(28, 92)
      const tilt = rand(-0.08, 0.08)
      const len = Math.abs(endX - startX)
      const cx = (startX + endX) / 2
      const lx1 = cx - len / 2, ly1 = yy - tilt * len / 2
      const lx2 = cx + len / 2, ly2 = yy + tilt * len / 2
      g.addHazard({ shape: 'line', x1: lx1, y1: ly1, x2: lx2, y2: ly2, w: 16,
        warn: 0.42 + i * 0.1, dur: 0.1, dmg: 12, parryWin: PC.parryWin, sound: 'zap', draw: drawSlashLine('#7fe8ff'),
        onActive: () => {
          g.star(cx + rand(-len * 0.28, len * 0.28), yy, '#7fe8ff')
          g.vfx.spawnLightningStrike(lx1, ly1, lx2, ly2, {
            leaderDur: 0.01, mainDur: 0.24, dur: 0.72, width: 4.5, jitter: 0.09, branches: 3,
            primary: '#7fe8ff', secondary: '#8a3dff', groundImpact: false,
          })
          g.vfx.spawnSlashResidue(lx1, ly1, lx2, ly2, { width: 7, dur: 1.0, primary: '#7fe8ff', secondary: '#8a3dff', electric: true })
        } })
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
      g.vfx.spawnSlashSmear({
        x: this.x + d * 24, y: this.y - 86, dir: d, radius: 132, a0: -2.0, a1: 1.35, dur: 0.28,
        palette: { core: '#ffffff', primary: '#c060ff', secondary: '#5a18cc', dark: '#090316' },
      })
      g.addHazard({ shape: 'rect', x: this.x + d * 30 - 20, y: cy - 38, w: 40, h: 76, warn: 0, dur: 9, dmg: 13, parry: 'destroy',
        vx: d * this.P(640, 780), vy: 0, proj: true, dir: d, draw: drawCrescent })
      low = !low
      yield 0.28
    }
    this.setAnim('idle')
    yield this.P(0.55, 0.4)
  }
  // --- 千本桜: crossing fractal lightning slashes + lingering slash scars + chromatic phantoms!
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
      const firstHit = i === 0
      const px = firstHit
        ? clamp(pl.x + rand(-24, 24), 60, W - 60)
        : clamp(pl.x + rand(-140, 140), 60, W - 60)
      const py = firstHit
        ? clamp(pl.y - 58 + rand(-20, 20), GROUND - 160, GROUND - 35)
        : rand(GROUND - 200, GROUND - 20)
      const ang = rand(-0.9, 0.9) + (Math.random() < 0.5 ? 0 : Math.PI / 2)
      const L = lineThrough(px, py, ang)
      lines.push(L)
      const lineCol = firstHit ? '#7fe8ff' : '#ffd0e0'
      g.addHazard({ shape: 'line', ...L, w: 18, warn: first + i * 0.11, dur: 0.09, dmg: 11, sound: 'zap', melee: true, rush: true, unparryable: !firstHit, owner: this,
        getStunPos: () => ({ x: clamp(this.player.x + this.player.dir * 95, LEFT + 60, RIGHT - 60), y: GROUND }),
        draw: drawSlashLine(lineCol),
        onActive: () => {
          g.ghostAlong(this, L, firstHit ? '#7fe8ff' : '#ff7fa8')
          g.star(px, py, firstHit ? '#bff6ff' : '#ffd0e0')
          // Segment clamped near arena so lightning forks concentrate right around the intersection!
          const sx1 = px - Math.cos(ang) * 460, sy1 = py - Math.sin(ang) * 460
          const sx2 = px + Math.cos(ang) * 460, sy2 = py + Math.sin(ang) * 460
          g.vfx.spawnLightningStrike(sx1, sy1, sx2, sy2, {
            leaderDur: 0.01, mainDur: 0.26, dur: 0.85, width: 5.2, jitter: 0.12, branches: 4,
            primary: firstHit ? '#7fe8ff' : '#ffb7d0', secondary: firstHit ? '#8a3dff' : '#d6234a', ember: '#ff4d8a', groundImpact: false,
          })
          g.vfx.spawnSlashResidue(sx1, sy1, sx2, sy2, { width: 8, dur: 1.15, primary: firstHit ? '#7fe8ff' : '#ffb7d0', secondary: firstHit ? '#8a3dff' : '#d6234a', electric: true })
          g.vfx.spawnGroundScorch(px, 65, { primary: firstHit ? '#7fe8ff' : '#ffb7d0', secondary: firstHit ? '#7a3dff' : '#d6234a', ember: '#c084ff', dur: 1.0 })
          if (i % 2 === 0) g.shard(px + rand(-90, 90), py + rand(-70, 40), rand(-120, 120), rand(-140, 40), rand(14, 26), 0.85)
          if (i === n - 1) g.vfx.spawnImpactFrame(px, py, { color: '#ff7fa8', accent: '#ffffff', dim: 0.45, dur: 0.22 })
        } })
    }
    yield first + n * 0.11 + 0.2
    this.intangible = false
    yield* this.flicker(clamp(this.x + rand(-200, 200), LEFT + 60, RIGHT - 60), GROUND, 1600)
    this.face()
    yield this.P(0.7, 0.5)
  }
  // --- 燕返し: anti-air rising lightning rift
  *tsubame() {
    const g = this.g
    this.face()
    this.setAnim('stance')
    g.sound.play('sheath')
    yield this.P(0.3, 0.22)
    this.setAnim('raise')
    g.sound.play('iai')
    g.addHazard({ shape: 'rect', x: this.x - 80, y: this.y - 360, w: 160, h: 300, warn: 0, dur: 0.18, dmg: 15, melee: true, owner: this, draw: drawRisingSlash })
    g.vfx.spawnLightningStrike(this.x - this.dir * 30, GROUND, this.x + this.dir * 95, GROUND - 420, {
      leaderDur: 0.01, mainDur: 0.34, dur: 0.95, width: 7.5, jitter: 0.14, branches: 5,
      primary: '#7fe8ff', secondary: '#9b30ff', groundImpact: false,
    })
    g.vfx.spawnSlashResidue(this.x - this.dir * 30, GROUND, this.x + this.dir * 95, GROUND - 420, { width: 14, dur: 1.25, primary: '#7fe8ff', secondary: '#9b30ff', electric: true })
    g.vfx.spawnGroundScorch(this.x, 90, { primary: '#7fe8ff', secondary: '#8a3dff', ember: '#c084ff' })
    g.vfx.spawnShockRing(this.x, GROUND + 2, { r0: 14, r1: 150, dur: 0.34, ground: true, primary: '#7fe8ff', secondary: '#9b30ff', thickness: 11 })
    g.vfx.spawnImpactFrame(this.x, this.y - 160, { color: '#a855ff', accent: '#7fe8ff', dim: 0.42, dur: 0.18 })
    g.camera.punch(this.dir * 60, -165, this.dir * 0.02)
    // Eased vertical rising burst phantoms (tight launch -> explosive upward gap -> apex echo!)
    for (const st of buildEasedTrailStops(5, 'burst')) {
      this.g.afterimages.push({
        spec: this.spec, pose: { ...this.pose, sprite: 'air' },
        x: this.x + this.dir * st.pos * 64, y: GROUND - st.pos * 230, dir: this.dir,
        life: 0.44 * st.lifeScale, max: 0.44 * st.lifeScale,
        color: '#7fe8ff', color2: '#8a3dff', electric: true, eyeGlint: true,
        stretch: st.stretch, alphaScale: st.alphaScale, seed: Math.random() * 999,
      })
    }
    this.y = GROUND
    yield 0.6
    this.setAnim('idle')
    yield 0.3
  }
  // --- 斬月 (phase 2): slice the moon into a crescent, clad the katana in a colossal crescent blade,
  //     sweep low (jump over), then cleave diagonally down from the screen edge (only the opposite map edge is safe, unblockable except Just-Guard),
  //     then shatter the moon into a rain of lightning!
  *zangetsu() {
    const g = this.g
    g.skill('skillZangetsu', true)
    // Position near the arena edge opposite the player so the half-screen crescent sweeps dramatically across
    const fromRight = this.player.x < W * 0.5
    const anchorX = fromRight ? RIGHT - 110 : LEFT + 110
    yield* this.flicker(anchorX, GROUND, 2500)
    const d = fromRight ? -1 : 1
    this.dir = d
    this.setAnim('stance')

    const moonX = 945, moonY = 118, moonR = 76
    const z = {
      moonX, moonY, moonR,
      t: 0,
      dark: 0,
      moonState: 'full', // 'full' -> 'slicing' -> 'crescent' -> 'shattered' -> 'restoring'
      sliceP: 0,
      flyP: 0,           // crescent traveling from sky moon down onto Shigure's katana (0..1)
      returnP: 0,        // crescent flying back up to shatter the moon (0..1)
      bladePower: 0,     // 0..1 glow of the colossal crescent clad on Shigure's blade
      bladeMode: 'none', // 'lowWarn' | 'highWarn' | 'hold'
      bladeDir: d,
      moonShards: [],
    }
    g.zangetsu = z
    g.cutin('shigure', 'skillZangetsu', '#7fe8ff', 0.85)
    g.sound.play('charge')

    // 1. Darken the shrine night sky & awaken the moon (let cut-in clear before slicing the moon!)
    for (let t = 0; t < 0.72; t += g.dt) {
      z.dark = lerp(0, 0.48, easeOut(t / 0.72))
      yield
    }
    z.dark = 0.48

    // 2. Slice the background moon into a glowing crescent!
    this.setAnim('raise')
    z.moonState = 'slicing'
    g.sound.play('iai')
    g.sound.play('zap')
    g.shake(9)
    g.vfx.spawnSlashResidue(moonX - 150, moonY + 110, moonX + 150, moonY - 110, {
      width: 14, dur: 1.1, primary: '#bff6ff', secondary: '#8a3dff', electric: true,
    })
    g.vfx.spawnLightningStrike(this.x + d * 40, this.y - 120, moonX, moonY, {
      leaderDur: 0.01, mainDur: 0.28, dur: 0.72, width: 6, jitter: 0.14, branches: 4,
      primary: '#7fe8ff', secondary: '#8a3dff', groundImpact: false,
    })
    g.vfx.spawnImpactFrame(moonX, moonY, { color: '#7fe8ff', accent: '#ffffff', dim: 0.42, dur: 0.2 })
    g.star(moonX, moonY, '#bff6ff')
    for (let t = 0; t < 0.28; t += g.dt) {
      z.sliceP = clamp(t / 0.28, 0, 1)
      yield
    }
    z.moonState = 'crescent'

    // 3. Draw the severed luminous crescent down onto Shigure's katana!
    g.sound.play('sheath')
    for (let t = 0; t < 0.42; t += g.dt) {
      z.flyP = easeOut(clamp(t / 0.42, 0, 1))
      z.bladePower = z.flyP
      yield
    }
    z.flyP = 1
    z.bladePower = 1
    g.vfx.spawnShockRing(this.x + d * 50, this.y - 95, { r0: 14, r1: 180, dur: 0.36, primary: '#7fe8ff', secondary: '#8a3dff', thickness: 11 })
    g.shake(6)

    // Helper: spawn a colossal half-screen (640px) horizontal crescent sweep across the arena
    const runSweep = (band, sweepDir, warnDur) => {
      const isLow = band === 'low'
      // Low sweep: GROUND-104..GROUND+4 (clean single/double jump clearance!)
      // High sweep: GROUND-376..GROUND-82 (hits standing/jumping; dash ducks cleanly underneath at y=GROUND-64..GROUND!)
      const bandTop = isLow ? GROUND - 104 : GROUND - 376
      const bandH = isLow ? 108 : 294
      const bandMidY = bandTop + bandH * 0.5
      const startX = sweepDir > 0 ? LEFT - 160 : RIGHT + 160
      const endX = sweepDir > 0 ? RIGHT + 260 : LEFT - 260
      const bladeW = 640 // half-screen colossal crescent!
      const hitW = 300
      const sweepDur = 0.56

      // Telegraph danger band across the arena
      g.addHazard({
        shape: 'rect', x: LEFT, y: bandTop, w: RIGHT - LEFT, h: bandH,
        warn: warnDur, dur: 0, dmg: 0, owner: this,
        band, sweepDir,
        draw: drawZangetsuWarn,
      })

      return {
        launch: () => {
          let prog = 0
          let scorchT = 0
          g.sound.play('iai')
          g.sound.play('zap')
          g.shake(12)
          g.camera.punch(sweepDir * 195, isLow ? 28 : -32, sweepDir * 0.024)
          g.camera.addZoomPunch(0.038, sweepDir * 0.01)
          g.vfx.spawnImpactFrame(W * 0.5, bandMidY, {
            color: isLow ? '#7fe8ff' : '#c060ff', accent: '#ffffff', dim: 0.44, dur: 0.22,
          })
          g.vfx.spawnSlashResidue(
            sweepDir > 0 ? LEFT : RIGHT, bandMidY,
            sweepDir > 0 ? RIGHT : LEFT, bandMidY,
            { width: isLow ? 16 : 20, dur: 1.05, primary: isLow ? '#7fe8ff' : '#d084ff', secondary: '#6a24e8', electric: true }
          )
          g.addHazard({
            shape: 'rect',
            x: startX - hitW * 0.5, y: bandTop + 4, w: hitW, h: bandH - 8,
            warn: 0, dur: sweepDur, dmg: 18, unblockable: !isLow, owner: this,
            band, sweepDir, bladeW, bladeH: bandH + (isLow ? 28 : 44),
            cx: startX, cy: bandMidY, prog: 0,
            update: (h, dt) => {
              prog = clamp(h.t / sweepDur, 0, 1)
              h.prog = prog
              h.cx = lerp(startX, endX, prog)
              h.x = h.cx - hitW * 0.5
              scorchT -= dt
              if (scorchT <= 0) {
                scorchT = 0.055
                const sx = clamp(h.cx, LEFT + 20, RIGHT - 20)
                if (isLow) {
                  g.vfx.spawnGroundScorch(sx, 78, { primary: '#7fe8ff', secondary: '#8a3dff', ember: '#c084ff', dur: 1.0 })
                  g.vfx.spawnDustPuff(sx, GROUND, sweepDir, 3, '#9fe8ff')
                }
                for (let k = 0; k < 4; k++) {
                  g.spark(sx + rand(-180, 180), bandMidY + rand(-bandH * 0.4, bandH * 0.4),
                    sweepDir * rand(220, 620), rand(-140, 140), k % 2 ? '#bff6ff' : '#c084ff', 0.34)
                }
                if (Math.random() < 0.7) g.petal(sx + rand(-120, 120), bandMidY + rand(-40, 40), sweepDir * rand(140, 320), rand(-180, 40), 1.0)
              }
            },
            draw: drawZangetsuSweep,
          })
          return sweepDur
        },
      }
    }

    // 4. Low Sweep (Jump over!)
    this.dir = d
    this.setAnim('stance')
    z.bladeMode = 'lowWarn'
    z.bladeDir = d
    g.sound.play('warn')
    const lowWarn = 0.62
    const lowSweep = runSweep('low', d, lowWarn)
    yield lowWarn
    this.setAnim('swing')
    z.bladeMode = 'none'
    z.bladePower = 0.35
    // Step forward slightly with the cleave
    this.x = clamp(this.x + d * 70, LEFT + 80, RIGHT - 80)
    const lowDur = lowSweep.launch()
    yield lowDur + 0.34

    // 5. Second Strike: Colossal diagonal overhead cleave from the arena edge — only the opposite map edge is safe!
    //    (unblockable except Just-Guard; dash to the far edge or parry the falling crescent blade!)
    const slashFromRight = this.player.x >= W * 0.5
    const slashDir = slashFromRight ? -1 : 1
    const edgeX = slashFromRight ? RIGHT - 65 : LEFT + 65
    const arcCx = slashFromRight ? RIGHT + 40 : LEFT - 40 // Just behind Shigure's wall so her own edge has zero blind spot
    const arcCy = GROUND + 10
    const arcR = 1055 // Reaches ground at x=1055 (from left) or x=225 (from right), leaving only ~170px safe zone at the far map edge!
    const startAng = slashFromRight ? -Math.PI * 0.44 : -Math.PI * 0.56
    const endAng = slashFromRight ? -Math.PI - 0.06 : 0.06
    const aMin = Math.min(startAng, endAng)
    const aMax = Math.max(startAng, endAng)
    const bladeSpan = 0.58 // Active angular thickness of the falling colossal crescent blade

    yield* this.flicker(edgeX, GROUND, 2800)
    this.dir = slashDir
    this.setAnim('raise')
    z.bladeMode = 'arcWarn'
    z.bladeDir = slashDir
    z.bladePower = 1
    g.sound.play('sheath')
    g.sound.play('warn')

    const arcWarn = 1.15
    const arcDur = 0.40

    // Telegraph: massive diagonal cleave arc spanning from Shigure's screen edge down to just short of the opposite edge!
    g.addHazard({
      shape: 'arc', cx: arcCx, cy: arcCy, r: arcR,
      a0: aMin, a1: aMax, aMin, aMax,
      warn: arcWarn, dur: 0, dmg: 0, owner: this,
      arcDir: slashDir, startAng, endAng,
      draw: drawZangetsuArcWarn,
    })
    yield arcWarn

    this.setAnim('swing')
    z.bladeMode = 'arcActive'
    z.bladePower = 0
    g.sound.play('iai')
    g.sound.play('zap')
    g.shake(13)
    g.camera.punch(slashDir * 155, 65, slashDir * 0.026)
    g.camera.addZoomPunch(0.048, slashDir * 0.014)
    g.vfx.spawnImpactFrame(W * 0.5, GROUND - 260, {
      color: '#c870ff', accent: '#ffffff', dim: 0.44, dur: 0.22,
    })

    let arcScorchT = 0
    let groundSlamDone = false
    g.addHazard({
      shape: 'arc',
      cx: arcCx, cy: arcCy, r: arcR,
      a0: startAng, a1: startAng, aMin, aMax,
      warn: 0, dur: arcDur, dmg: 18, unblockable: true, owner: this,
      arcDir: slashDir, startAng, endAng, bladeSpan, headAng: startAng, prog: 0,
      update: (h, dt) => {
        const prog = clamp(h.t / arcDur, 0, 1)
        h.prog = prog
        const head = lerp(startAng, endAng, prog)
        const tail = head - slashDir * bladeSpan
        h.headAng = head
        h.a0 = clamp(Math.min(head, tail), aMin, aMax)
        h.a1 = clamp(Math.max(head, tail), aMin, aMax)
        arcScorchT -= dt
        if (arcScorchT <= 0) {
          arcScorchT = 0.04
          const tipX = arcCx + Math.cos(head) * arcR
          const tipY = arcCy + Math.sin(head) * arcR
          if (tipY >= GROUND - 110) {
            const gx = clamp(tipX, LEFT + 20, RIGHT - 20)
            g.vfx.spawnGroundScorch(gx, 92, { primary: '#d49eff', secondary: '#ff3a66', ember: '#7fe8ff', dur: 1.1 })
            g.vfx.spawnDustPuff(gx, GROUND, slashDir, 4, '#d49eff')
          }
          for (let k = 0; k < 6; k++) {
            const rr = rand(arcR * 0.25, arcR)
            const sx = arcCx + Math.cos(head) * rr
            const sy = arcCy + Math.sin(head) * rr
            if (sx < -40 || sx > W + 40 || sy < -40 || sy > GROUND + 20) continue
            const tx = -Math.sin(head) * slashDir
            const ty = Math.cos(head) * slashDir
            g.spark(sx, sy, tx * rand(240, 620) + rand(-80, 80), ty * rand(240, 620) + rand(-80, 80),
              k % 2 ? '#e6c8ff' : '#ff5a8a', 0.34)
          }
          if (Math.random() < 0.8) {
            const rr = rand(arcR * 0.35, arcR * 0.95)
            const px = arcCx + Math.cos(head) * rr
            const py = arcCy + Math.sin(head) * rr
            if (px >= 0 && px <= W && py >= 0 && py <= GROUND) {
              g.petal(px, py, slashDir * rand(140, 320), rand(-140, 80), 1.0)
            }
          }
        }
        // Earth-shattering impact when the colossal diagonal blade slams into the shrine floor!
        if (!groundSlamDone && prog >= 0.86) {
          groundSlamDone = true
          const farEdgeX = slashDir > 0
            ? arcCx + Math.sqrt(Math.max(0, arcR * arcR - (GROUND - arcCy) ** 2))
            : arcCx - Math.sqrt(Math.max(0, arcR * arcR - (GROUND - arcCy) ** 2))
          g.sound.play('bigHit')
          g.shake(15)
          g.camera.punch(slashDir * 95, 130, slashDir * 0.02)
          g.vfx.spawnSlashResidue(
            clamp(edgeX, LEFT, RIGHT), GROUND - 16,
            clamp(farEdgeX, LEFT, RIGHT), GROUND - 6,
            { width: 22, dur: 1.15, primary: '#e6b4ff', secondary: '#ff3a72', electric: true }
          )
          g.vfx.spawnShockRing(clamp(farEdgeX, LEFT + 20, RIGHT - 20), GROUND + 2, {
            r0: 18, r1: 185, dur: 0.42, ground: true, primary: '#e6b4ff', secondary: '#ff3a72', thickness: 13,
          })
          for (let i = 0; i < 6; i++) {
            const gx = lerp(clamp(edgeX, LEFT + 30, RIGHT - 30), clamp(farEdgeX, LEFT + 30, RIGHT - 30), i / 5)
            g.vfx.spawnGroundScorch(gx, 108, { primary: '#d49eff', secondary: '#ff3a66', ember: '#7fe8ff', dur: 1.2 })
            g.vfx.spawnDustPuff(gx, GROUND, slashDir, 3, '#e8c4ff')
          }
        }
      },
      draw: drawZangetsuArcSweep,
    })
    yield arcDur + 0.26

    // 6. Hurl the crescent back into the sky & shatter the moon into a rain of lightning!
    this.setAnim('raise')
    g.sound.play('charge')
    z.bladePower = 1
    for (let t = 0; t < 0.32; t += g.dt) {
      z.returnP = clamp(t / 0.32, 0, 1)
      z.bladePower = 1 - z.returnP
      yield
    }
    z.bladePower = 0
    z.moonState = 'shattered'
    g.sound.play('shatter')
    g.sound.play('bell', { pitch: 1.32 })
    g.flashScreen('#cff8ff', 0.52)
    g.shake(14)
    g.camera.punch(0, 130, 0.02)
    g.vfx.spawnImpactFrame(moonX, moonY, { color: '#7fe8ff', accent: '#ffffff', dim: 0.56, dur: 0.3 })
    g.vfx.spawnShockRing(moonX, moonY, { r0: 20, r1: 310, dur: 0.55, primary: '#bff6ff', secondary: '#8a3dff', thickness: 14 })
    // Spawn luminous moon shards cascading across the sky
    for (let i = 0; i < 44; i++) {
      const a = rand(0, TAU)
      const sp = rand(90, 440)
      z.moonShards.push({
        x: moonX + Math.cos(a) * rand(0, moonR * 0.8),
        y: moonY + Math.sin(a) * rand(0, moonR * 0.8),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - rand(40, 140),
        rot: rand(0, TAU),
        vr: rand(-8, 8),
        size: rand(7, 22),
        life: rand(1.4, 2.2),
        max: 2.2,
      })
    }

    // Rain of lightning bolts falling from the shattered moon!
    const bolts = 11
    let prevX = -999
    for (let i = 0; i < bolts; i++) {
      let lx
      if (i % 3 === 1) {
        lx = clamp(this.player.x + rand(-48, 48), LEFT + 55, RIGHT - 55)
      } else {
        for (let tries = 0; tries < 6; tries++) {
          lx = rand(LEFT + 60, RIGHT - 60)
          if (Math.abs(lx - prevX) > 130) break
        }
      }
      prevX = lx
      const skyX = lerp(moonX, lx, 0.65) + rand(-30, 30)
      const warnT = 0.54
      g.addHazard({
        shape: 'rect', x: lx - 22, y: 0, w: 44, h: GROUND + 8,
        warn: warnT, dur: 0.13, dmg: 12, owner: this, sound: 'zap',
        lx, skyX,
        draw: drawMoonBoltWarn,
        onActive: () => {
          g.shake(6)
          g.vfx.spawnLightningStrike(skyX, -20, lx, GROUND, {
            leaderDur: 0.01, mainDur: 0.28, dur: 0.82, width: 7.5, jitter: 0.15, branches: 4,
            core: '#ffffff', primary: '#7fe8ff', secondary: '#8a3dff', ember: '#e0b8ff', groundImpact: true,
          })
          g.vfx.spawnGroundScorch(lx, 62, { primary: '#7fe8ff', secondary: '#8a3dff', ember: '#c084ff', dur: 1.0 })
          g.vfx.spawnShockRing(lx, GROUND + 2, { r0: 10, r1: 95, dur: 0.3, ground: true, primary: '#7fe8ff', secondary: '#8a3dff', thickness: 9 })
          g.star(lx, GROUND - 8, '#bff6ff')
          for (let s = 0; s < 8; s++) g.spark(lx, GROUND - 4, rand(-360, 360), rand(-380, -60), s % 2 ? '#bff6ff' : '#a855ff', 0.36)
        },
      })
      if (i % 2 === 0) g.sound.play('warn')
      yield 0.115
    }
    yield 0.68

    // 7. Fade out darkness and softly restore the moon for future cycles
    z.moonState = 'restoring'
    for (let t = 0; t < 0.45; t += g.dt) {
      z.dark = lerp(0.48, 0, t / 0.45)
      z.restoreP = clamp(t / 0.45, 0, 1)
      yield
    }
    g.zangetsu = null
    this.face()
    this.setAnim('idle')
    yield 0.65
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
    if (this.phase2) { p.aura = 0.65; p.auraColor = '#ff2a55' }
    switch (this.anim) {
      case 'idle':
        p.sprite = 'idle'
        p.bob = Math.sin(t * 2.2) * 5
        break
      case 'dash':
        p.sprite = 'dash'
        p.bob = Math.sin(t * 4) * 3
        p.aura = 0.9; p.auraColor = '#ff4a80'
        break
      case 'whipBack':
        p.sprite = 'whipBack'
        p.rot = -0.05
        p.aura = 0.7; p.auraColor = '#ffd166'
        break
      case 'whipFwd':
      case 'whipUp':
        p.sprite = 'cast'
        p.ox = easeOut(Math.min(1, k / 0.09)) * 18
        p.rot = this.anim === 'whipUp' ? -0.1 : 0.06
        p.aura = 0.95; p.auraColor = '#ff2a55'
        break
      case 'cast':
        p.sprite = 'cast'
        p.bob = Math.sin(t * 3) * 3
        p.aura = 0.7; p.auraColor = '#ff2a55'
        break
      case 'raise':
        p.sprite = 'raise'
        p.bob = Math.sin(t * 3.5) * 4 - 8
        p.aura = 1; p.auraColor = '#ff2a55'
        break
      case 'hurt':
        p.sprite = 'hurt'
        p.rot = -0.06
        break
    }
    this.pose = p
  }
  update(dt) {
    super.update(dt)
    if (this.whip) this.whip.t += dt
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
  // --- 血鞭: dramatic back-swing coil followed by flexing S-curve whip crack!
  *whipAtk() {
    const g = this.g
    g.skill('skillWhip')
    const lashes = this.P(1, 2)
    for (let i = 0; i < lashes; i++) {
      this.face()
      const up = i === 1
      this.setAnim('whipBack')
      const windup = up ? this.P(0.52, 0.44) : this.P(0.72, 0.56)
      const L = 860
      const ang = up ? -0.38 : 0
      const hand = () => handPos(this.spec, this.pose, this.x, this.y, this.dir)
      const h0 = hand()
      const hy = up ? h0.y - 20 : GROUND - 64
      const x2 = h0.x + this.dir * Math.cos(ang) * L, y2 = hy + Math.sin(ang) * L
      this.whip = { mode: 'back', t: 0, dur: windup, len: L, ang, y: hy, prevPts: null }
      g.sound.play('whipWind')
      g.addHazard({ shape: 'line', x1: h0.x, y1: hy, x2, y2, w: 3, warn: windup, dur: 0, dmg: 0, draw: drawWarnLine('#ff2a55') })
      yield windup
      // Snap forward! Traveling S-loop flexes from handle to tip and cracks!
      this.setAnim(up ? 'whipUp' : 'whipFwd')
      this.whip = { mode: 'lash', t: 0, dur: 0.36, crackT: 0.17, cracked: false, len: L, ang, y: hy, prevPts: this.whip.prevPts }
      const h1 = hand()
      g.addHazard({ shape: 'line', x1: h1.x, y1: hy, x2, y2, w: 20, warn: 0.14, dur: 0.16, dmg: 17, melee: true, owner: this, draw: null })
      for (let tt = 0; tt < 0.36; tt += g.dt) {
        if (this.whip && !this.whip.cracked && this.whip.t >= this.whip.crackT) {
          this.whip.cracked = true
          g.sound.play('whip')
          g.shake(9)
          g.camera.punch(this.dir * 165, up ? -60 : 20, this.dir * 0.02)
          g.camera.addZoomPunch(0.032, this.dir * 0.008)
          const tipX = h1.x + this.dir * Math.cos(ang) * L
          const tipY = hy + Math.sin(ang) * L
          g.vfx.spawnSlashResidue(h1.x, hy, tipX, tipY, { width: 10, dur: 1.05, primary: '#ffd166', secondary: '#ff2a55', electric: true })
          g.vfx.spawnSlashSmear({
            x: this.x, y: this.y - 108, dir: this.dir, radius: 195, a0: up ? -1.45 : -0.8, a1: up ? 0.45 : 0.85, dur: 0.34,
            palette: { core: '#ffffff', primary: '#ffd166', secondary: '#c41c3e', dark: '#1c040c' },
          })
          g.vfx.spawnImpactFrame(clamp(tipX, 120, W - 120), clamp(tipY, 120, GROUND - 40), { color: '#ff2a55', accent: '#ffd166', dim: 0.42, dur: 0.2 })
          g.star(tipX, tipY, '#ffd166')
          g.vfx.spawnShockRing(tipX, tipY, { r0: 12, r1: 125, dur: 0.32, primary: '#ffd166', secondary: '#ff2a55', thickness: 11 })
          for (let s = 0; s < 16; s++) g.spark(tipX, tipY, rand(-480, 480), rand(-360, 240), s % 2 ? '#ffd166' : '#ff4d7a', 0.36)
        }
        yield
      }
      this.whip = { mode: 'recoil', t: 0, dur: 0.32, len: L, ang, y: hy, prevPts: this.whip ? this.whip.prevPts : null }
      yield 0.32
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
    g.mirrorDarkTarget = 0.62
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
      this.makePose()
      g.sound.play('mirror')
      const body = g.addHazard({ shape: 'rect', x: 0, y: 0, w: 64, h: 140, warn: 0, dur: 99, dmg: 15, melee: true, rush: true, owner: this, draw: null,
        update: (h) => { h.x = this.x - 32; h.y = this.y - 150 } })
      const dist = Math.hypot(tx - fx, ty - fy) + 260
      const sp = this.P(1700, 2000)
      const sxDash = this.x, syDash = this.y - 80
      let mileIdx = 0
      for (let d = 0; d < dist; d += sp * g.dt) {
        const u = clamp(d / dist, 0, 1)
        while (mileIdx < DASH_EASED_MILESTONES.length && u >= DASH_EASED_MILESTONES[mileIdx].u) {
          const ms = DASH_EASED_MILESTONES[mileIdx++]
          g.afterimage(this, '#ffd0e8', ms.life * 1.05, { stretch: ms.stretch, alphaScale: ms.alpha, color2: '#d6234a', eyeGlint: true })
        }
        this.x += Math.cos(ang) * sp * g.dt
        this.y = Math.min(GROUND, this.y + Math.sin(ang) * sp * g.dt)
        if (this.x < LEFT - 40 || this.x > RIGHT + 40) break
        yield
      }
      g.vfx.spawnSlashResidue(sxDash, syDash, this.x, this.y - 80, { width: 10, dur: 1.15, primary: '#ffd0e8', secondary: '#ff2a55', electric: true })
      g.camera.punch(Math.cos(ang) * 110, Math.sin(ang) * 80, this.dir * 0.015)
      g.star(this.x, this.y - 80, '#ff5a88')
      body.dead = true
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
    g.mirrorDarkTarget = 0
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
  // --- 蝕の鐘: cathedral dims into pitch darkness -> kaleidoscope behind the bell blazes -> colossal golden Eclipse Bell descends and tolls 3 times!
  *pillars() {
    const g = this.g
    g.skill('skillPillar')
    this.setAnim('raise')
    const sx = this.x, sy = this.y
    const tx = W / 2, ty = GROUND - 108

    // Summon ONE massive golden Gothic Eclipse Bell — begin darkening the cathedral BEFORE the bell drops!
    const eb = {
      x: W / 2, y: 218,
      appear: 0, vanish: 0, dark: 0, kaleido: 0,
      angle: 0, angVel: 0, targetAngle: null,
      tollFlash: 0, vib: 0, charge: 0, beamT: 0,
      tollCount: 0, rings: [], motes: [], t: 0,
    }
    g.eclipseBell = eb

    for (let t = 0; t < 0.42; t += g.dt) {
      const u = clamp(t / 0.42, 0, 1)
      const e = easeOut(u)
      this.x = lerp(sx, tx, e)
      this.y = lerp(sy, ty, e)
      eb.dark = lerp(0, 0.78, e)
      eb.kaleido = lerp(0, 0.35, e)
      yield
    }
    this.x = tx; this.y = ty

    // Pre-bell blackout hush: cathedral plunges into darkness while ONLY the stained-glass kaleidoscope awakens!
    g.sound.play('charge')
    for (let t = 0; t < 0.34; t += g.dt) {
      const u = clamp(t / 0.34, 0, 1)
      const e = easeOut(u)
      eb.dark = lerp(0.78, 0.9, e)
      eb.kaleido = lerp(0.35, 1, e)
      if (Math.random() < 0.7) {
        const a = rand(0, TAU)
        const dist = rand(65, 220)
        eb.motes.push({
          x: eb.x + Math.cos(a) * dist,
          y: 205 + Math.sin(a) * dist,
          vx: Math.cos(a) * rand(25, 80),
          vy: Math.sin(a) * rand(25, 80) - 20,
          life: 0.48, max: 0.48, size: rand(2.2, 4.8),
          color: Math.random() < 0.5 ? '#ffe494' : Math.random() < 0.5 ? '#ff6ea0' : '#9eeeff',
        })
      }
      yield
    }
    eb.dark = 0.9
    eb.kaleido = 1

    // Dramatic chain descent into the glowing kaleidoscope spotlight
    for (let t = 0; t < 0.55; t += g.dt) {
      const u = clamp(t / 0.55, 0, 1)
      eb.appear = easeOut(u)
      yield
    }
    eb.appear = 1
    eb.dark = 0.9
    eb.kaleido = 1
    eb.vib = 0.45
    g.shake(5.5)
    g.camera.punch(0, 75, 0)
    g.vfx.spawnShockRing(W / 2, 225, { r0: 36, r1: 240, dur: 0.42, primary: '#ffd166', secondary: '#ff2a55', thickness: 10 })

    const waveSp = this.P(540, 660)
    const spawnShockPair = (power = 1) => {
      for (const dir of [-1, 1]) {
        const w = 48, h = power > 0.9 ? 76 : 64
        g.addHazard({
          shape: 'rect',
          x: W / 2 + dir * 28 - w / 2,
          y: GROUND - h,
          w, h,
          warn: 0, dur: 4.5, dmg: 14,
          vx: dir * waveSp, vy: 0,
          proj: true, dir, power,
          parry: 'destroy',
          draw: drawShockwave,
        })
      }
    }

    const pushSoundWaves = (strong = true) => {
      if (!g.eclipseBell) return
      const mouthY = eb.y + 135
      eb.rings.push(
        { x: eb.x, y: mouthY, r: 45, maxR: strong ? 420 : 280, life: strong ? 0.62 : 0.44, max: strong ? 0.62 : 0.44, color: '#ffe082', lw: strong ? 6 : 4, oval: 0.36 },
        { x: eb.x, y: mouthY, r: 28, maxR: strong ? 340 : 220, life: strong ? 0.52 : 0.36, max: strong ? 0.52 : 0.36, color: '#ff2a55', lw: strong ? 4.5 : 3, oval: 0.42 },
      )
      if (strong) {
        eb.rings.push(
          { x: eb.x, y: eb.y + 10, r: 80, maxR: 540, life: 0.56, max: 0.56, color: '#ffd166', lw: 3.2, oval: 1.0 }
        )
      }
    }

    // 3 heavy cathedral bell tolls × 2 staggered ground shockwaves each (2×3回)
    for (let toll = 0; toll < 3; toll++) {
      const swingDir = toll % 2 === 0 ? 1 : -1
      const windupDur = 0.26
      const startAng = eb.angle
      const peakAng = swingDir * (0.31 + toll * 0.04)

      // Windup: hoist the colossal golden bell back as crimson-gold resonance gathers inside its mouth
      eb.targetAngle = peakAng
      for (let t = 0; t < windupDur; t += g.dt) {
        const u = clamp(t / windupDur, 0, 1)
        eb.angle = lerp(startAng, peakAng, easeOut(u))
        eb.charge = u
        if (Math.random() < 0.75) {
          const a = rand(0, TAU)
          const dist = rand(120, 230)
          eb.motes.push({
            x: eb.x + Math.cos(a) * dist,
            y: eb.y + 125 + Math.sin(a) * dist * 0.55,
            vx: -Math.cos(a) * rand(180, 320),
            vy: -Math.sin(a) * rand(120, 220),
            life: 0.34, max: 0.34, size: rand(2.5, 5.5),
            color: Math.random() < 0.65 ? '#ffd87a' : '#ff3a66',
          })
        }
        yield
      }

      // TOLL IMPACT: release the heavy pendulum with violent downward-swinging momentum!
      eb.targetAngle = null
      eb.angVel = -swingDir * (6.8 + toll * 0.7)
      eb.charge = 0
      eb.tollFlash = 1.0
      eb.vib = 1.0
      eb.beamT = 1.0
      eb.tollCount = toll + 1
      pushSoundWaves(true)

      // Booming bronze cathedral bell sound!
      g.sound.play('bell', { pitch: 1 - toll * 0.035 })
      g.sound.play('pillar')
      g.shake(12 + toll * 1.5)
      g.camera.punch(0, 235, swingDir * 0.022)
      g.camera.addZoomPunch(0.044, 0)
      g.vfx.spawnShockRing(W / 2, 330, { r0: 34, r1: 340, dur: 0.54, primary: '#ffe082', secondary: '#ff2a55', thickness: 15 })
      g.vfx.spawnShockRing(W / 2, GROUND + 2, { r0: 24, r1: 300, dur: 0.46, ground: true, primary: '#ffd166', secondary: '#ff2a55', thickness: 14 })
      // Multi-channel fractal golden-crimson lightning + sonic beam impact at ground!
      g.vfx.spawnLightningStrike(W / 2 + rand(-18, 18), 325, W / 2 + rand(-22, 22), GROUND, {
        leaderDur: 0.02, mainDur: 0.36, dur: 1.05, width: 9.5, jitter: 0.16, branches: 5,
        core: '#ffffff', primary: '#ffe082', secondary: '#ff2a55', ember: '#ff6030', groundImpact: true,
      })
      g.vfx.spawnGroundScorch(W / 2, 130, { primary: '#ffd166', secondary: '#ff2a55', ember: '#ff8040', dur: 1.4 })
      g.vfx.spawnImpactFrame(W / 2, GROUND - 55, { color: '#ffd166', accent: '#ff4d7a', dim: 0.44, dur: 0.22 })
      for (let s = 0; s < 24; s++) {
        g.spark(W / 2 + rand(-56, 56), GROUND - 6, rand(-560, 560), rand(-400, -45), s % 2 ? '#ffe082' : '#ff3a66', 0.5)
      }
      for (let m = 0; m < 18; m++) {
        const a = rand(0, TAU)
        eb.motes.push({
          x: eb.x + rand(-80, 80),
          y: eb.y + 130 + rand(-20, 20),
          vx: Math.cos(a) * rand(140, 420),
          vy: Math.sin(a) * rand(80, 260) + 60,
          life: rand(0.5, 0.95), max: 0.95, size: rand(3, 6.5),
          color: m % 3 === 0 ? '#ffffff' : m % 2 ? '#ffd87a' : '#ff3a66',
        })
      }

      // Wave 1 of this toll
      spawnShockPair(1.0)
      yield this.P(0.36, 0.3)

      // Wave 2 (reverberation pulse on the bell's heavy back-swing!)
      eb.tollFlash = Math.max(eb.tollFlash, 0.55)
      eb.vib = Math.max(eb.vib, 0.65)
      eb.beamT = Math.max(eb.beamT, 0.65)
      pushSoundWaves(false)
      g.sound.play('pillar')
      g.shake(6.5)
      g.camera.punch(0, 125, 0)
      g.vfx.spawnShockRing(W / 2, GROUND + 2, { r0: 18, r1: 215, dur: 0.36, ground: true, primary: '#ffd166', secondary: '#d6234a', thickness: 11 })
      g.vfx.spawnLightningStrike(W / 2, 330, W / 2 + rand(-34, 34), GROUND, {
        leaderDur: 0.01, mainDur: 0.22, dur: 0.65, width: 5.8, jitter: 0.18, branches: 3,
        core: '#ffffff', primary: '#ff7096', secondary: '#d6234a', ember: '#ffd166', groundImpact: true,
      })
      spawnShockPair(0.85)
      yield this.P(0.46, 0.32)
    }

    // Majestic ascent & golden dissolution of the Eclipse Bell while Vermilla descends and cathedral lights return
    for (let t = 0; t < 0.42; t += g.dt) {
      const u = clamp(t / 0.42, 0, 1)
      eb.vanish = u
      eb.dark = lerp(0.9, 0, u)
      eb.kaleido = lerp(1, 0, u)
      this.y = lerp(ty, GROUND - this.hover, easeOut(u))
      if (Math.random() < 0.7) {
        eb.motes.push({
          x: eb.x + rand(-110, 110),
          y: eb.y + rand(-80, 130),
          vx: rand(-55, 55),
          vy: rand(-180, -60),
          life: 0.45, max: 0.45, size: rand(2.5, 5.5),
          color: Math.random() < 0.7 ? '#ffe082' : '#ff4d7a',
        })
      }
      yield
    }
    g.eclipseBell = null
    this.y = GROUND - this.hover
    this.setAnim('idle')
    yield 0.55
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
  // --- 剣の雨: Vermilla floats high and arrays 3 concentric horizontal rings of blades around her, raining inner -> outer!
  *swords() {
    const g = this.g
    g.skill('skillSwords')
    this.setAnim('raise')
    g.sound.play('charge')
    // Dramatic leap to exact upper-center arena so all 3 concentric horizontal rings frame Vermilla symmetrically and the 3rd ring spans the full screen width
    const sx = this.x, sy = this.y
    const tx = W / 2
    const ty = GROUND - 325
    g.vfx.spawnShockRing(sx, GROUND + 2, { r0: 14, r1: 145, dur: 0.38, ground: true, primary: '#ff4d7a', secondary: '#8a0e32', thickness: 11 })
    g.vfx.spawnDustPuff(sx, GROUND, 0, 6, '#ffb7d0')
    g.shards(sx, sy - 60, 14, 240)
    g.camera.punch(0, -120, 0)
    let leapMile = 0
    for (let t = 0; t < 0.42; t += g.dt) {
      const u = clamp(t / 0.42, 0, 1)
      const e = easeOut(u)
      this.x = lerp(sx, tx, e)
      this.y = lerp(sy, ty, e)
      while (leapMile < DASH_EASED_MILESTONES.length && u >= DASH_EASED_MILESTONES[leapMile].u) {
        const ms = DASH_EASED_MILESTONES[leapMile++]
        g.afterimage(this, '#ffd0e8', ms.life * 0.9, { stretch: ms.stretch, alphaScale: ms.alpha, color2: '#d6234a', eyeGlint: true })
      }
      yield
    }
    this.x = tx; this.y = ty

    // Center the 3 horizontal rings on Vermilla's torso so the blades truly orbit around her
    const cx = this.x
    const cy = this.y - 108
    const speedMul = this.P(1, 1.25)
    const ringDefs = [
      { rx: 210, ry: 35, count: this.P(9, 11), omega: 0.44 * speedMul },
      { rx: 420, ry: 66, count: this.P(15, 17), omega: -0.34 * speedMul },
      { rx: 632, ry: 96, count: this.P(19, 21), omega: 0.26 * speedMul },
    ]
    const mc = {
      x: cx,
      y: cy,
      t: 0,
      dark: 0,
      darkTarget: 0.28,
      rings: ringDefs.map((d) => ({
        rx: d.rx,
        ry: d.ry,
        count: d.count,
        omega: d.omega,
        rot: rand(0, TAU),
        targetRot: null,
        state: 'hidden', // hidden -> forming -> ready -> locked -> fired
        appear: 0,
        flash: 0,
        fade: 1,
        expand: 1,
      })),
    }
    g.magicCircle = mc

    // Phase 1: Set all 3 horizontal concentric sword rings (inner -> middle -> outer) around Vermilla
    const ringSwords = [[], [], []]
    let spawnSfx = 0
    for (let r = 0; r < 3; r++) {
      const ring = mc.rings[r]
      const N = ring.count
      ring.state = 'forming'
      ring.flash = 0.85
      g.ring(cx, cy, 18, ring.rx * 0.38, r === 0 ? '#ffd166' : '#ff2a55', 0.34)
      const spawnStep = r === 0 ? 0.026 : r === 1 ? 0.021 : 0.017
      for (let i = 0; i < N; i++) {
        const theta0 = (i / N) * TAU
        const sw = g.addRingSword(mc, r, i, theta0)
        ringSwords[r].push(sw)
        if (spawnSfx++ % 2 === 0) g.sound.play('swordSpawn')
        yield spawnStep
      }
      ring.state = 'ready'
      yield 0.07
    }

    // Brief dramatic showcase pause with all 3 horizontal rings orbiting around Vermilla
    yield this.P(0.42, 0.30)

    // Phase 2: Rain down strictly from inner ring -> middle ring -> outer ring!
    const lockDur = this.P(0.54, 0.46)
    const waveGap = this.P(0.56, 0.46)
    for (let r = 0; r < 3; r++) {
      const ring = mc.rings[r]
      const N = ring.count
      // Snap ring smoothly to nearest staggered phase (m + 0.5) * PI / N so front & back blades NEVER share an X coordinate!
      const step = Math.PI / N
      const m = Math.round(ring.rot / step - 0.5)
      ring.targetRot = (m + 0.5) * step
      ring.state = 'locked'
      ring.flash = 1.0
      g.sound.play('charge')
      g.camera.punch(0, 55 + r * 20, 0)
      for (const sw of ringSwords[r]) {
        const finalTheta = sw.theta0 + ring.targetRot
        // Subtle inner-to-outer ripple within each ring (0..0.09s) for crisp rain rhythm
        const ripple = Math.abs(Math.cos(finalTheta)) * 0.09
        sw.lock(ring.targetRot, lockDur, ripple)
      }
      // Wait through lock-on telegraph, then burst the ring halo as the blades drop
      yield lockDur
      ring.state = 'fired'
      ring.flash = 1.0
      g.sound.play('swordSpawn')
      if (r < 2) {
        yield waveGap
      } else {
        yield 0.42
      }
    }

    mc.darkTarget = 0
    yield 0.22
    g.magicCircle = null
    // Gracefully descend back to arena floor
    for (let t = 0; t < 0.45; t += g.dt) {
      this.y = lerp(ty, GROUND - this.hover, easeOut(t / 0.45))
      yield
    }
    this.y = GROUND - this.hover
    this.setAnim('idle')
    yield this.P(0.62, 0.45)
  }
  // --- 砕けた現実: pitch-black cathedral blackout where ONLY glowing mirrors & Vermilla's reflections shine!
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
    g.cutin('vermilla', 'skillUlt', '#d6234a', 1.45)
    g.ult = { dark: 0, crack: 0, converge: 0, shattered: false, t: 0, panels: [], standingMirrors: [] }
    // 4 tall ornate gothic arched mirrors flanking the lower pitch-black cathedral (no overlap with upper shards!)
    const mirrorSpecs = [
      [118, GROUND - 154, 82, 148],
      [W - 118, GROUND - 154, 82, 148],
      [388, GROUND - 166, 76, 136],
      [W - 388, GROUND - 166, 76, 136],
    ]
    for (const [mx, my, mw, mh] of mirrorSpecs) {
      g.ult.standingMirrors.push({ x: mx, y: my, w: mw, h: mh, flash: 0, seed: Math.random() })
    }
    // Faceted large floating mirror shards forming a clean gothic arch across the upper pitch-black sky!
    const panelSpecs = [
      [W * 0.5, 186, 142, 0.0],
      [252, 206, 94, -0.18],
      [W - 252, 206, 94, 0.16],
      [442, 265, 74, 0.12],
      [W - 442, 265, 74, -0.14],
      [108, 258, 66, -0.24],
      [W - 108, 258, 66, 0.24],
    ]
    for (const [px, py, pr, pa] of panelSpecs) {
      g.ult.panels.push({ x: px, y: py, r: pr, a: pa, va: rand(-0.14, 0.14), seed: Math.random(), flash: 0 })
    }
    const pulseNearestMirrors = (tx, ty, power = 1.0) => {
      if (!g.ult) return
      let bestP = null, bestPD = Infinity
      for (const pn of g.ult.panels) {
        const d = Math.hypot(pn.x - tx, pn.y - ty)
        if (d < bestPD) { bestPD = d; bestP = pn }
      }
      if (bestP) bestP.flash = Math.max(bestP.flash, power)
      let bestM = null, bestMD = Infinity
      for (const sm of g.ult.standingMirrors) {
        const d = Math.hypot(sm.x - tx, sm.y - ty)
        if (d < bestMD) { bestMD = d; bestM = sm }
      }
      if (bestM) bestM.flash = Math.max(bestM.flash, power * 0.9)
    }

    // Plunge the cathedral into total pitch-black darkness while Vermilla fades into the glowing mirrors!
    for (let t = 0; t < 1.0; t += g.dt) {
      const u = clamp(t / 1.0, 0, 1)
      const e = easeOut(u)
      g.ult.dark = e * 0.96
      g.ult.crack = e
      this.alpha = lerp(1, 0.2, e)
      yield
    }
    g.ult.dark = 0.96
    g.ult.crack = 1
    this.alpha = 0.2

    // Reflections slash along lines emerging from the glowing mirrors in the dark
    const n = this.ultDone > 1 ? 13 : 10
    for (let i = 0; i < n; i++) {
      const pl = this.player
      const px = clamp(pl.x + rand(-180, 180), 80, W - 80)
      const py = rand(GROUND - 220, GROUND - 15)
      const ang = rand(-1.2, 1.2) + (i % 3 === 0 ? Math.PI / 2 : 0)
      const L = lineThrough(px, py, ang)
      pulseNearestMirrors(px, py, 0.72)
      g.addHazard({ shape: 'line', ...L, w: 20, warn: 0.6, dur: 0.1, dmg: 13, sound: 'zap', draw: drawSlashLine('#ffd0e0'),
        onActive: () => {
          pulseNearestMirrors(px, py, 1.0)
          g.ghostAlong(this, L, '#ffc0d8')
          g.shards(px, py, 8, 220)
          const sx1 = px - Math.cos(ang) * 440, sy1 = py - Math.sin(ang) * 440
          const sx2 = px + Math.cos(ang) * 440, sy2 = py + Math.sin(ang) * 440
          g.vfx.spawnSlashResidue(sx1, sy1, sx2, sy2, { width: 9, dur: 1.0, primary: '#ffd0e8', secondary: '#ff2a55', electric: true })
          g.star(px, py, '#ff6090')
        } })
      yield 0.17
    }
    yield 0.8
    // Final shatter: every mirror blazes & cracks as a ring closes on the player; just-guard (parry) only
    g.sound.play('warn')
    const T = 0.9
    g.addHazard({ shape: 'screen', warn: T, dur: 0.12, dmg: 24, parry: 'none', unblockable: true, sound: 'shatter', draw: drawUltRing(T),
      onActive: () => {
        g.flashScreen('#ffffff', 0.9)
        g.vfx.spawnImpactFrame(W / 2, H / 2, { color: '#ff2a55', accent: '#ffffff', dim: 0.65, dur: 0.35 })
        g.vfx.spawnLightningStrike(0, 80, W, H - 120, { leaderDur: 0.01, mainDur: 0.35, dur: 1.0, width: 8, jitter: 0.12, branches: 5, primary: '#ffd0e8', secondary: '#ff2a55', groundImpact: false })
        g.vfx.spawnLightningStrike(W, 80, 0, H - 120, { leaderDur: 0.01, mainDur: 0.35, dur: 1.0, width: 8, jitter: 0.12, branches: 5, primary: '#ffd0e8', secondary: '#8a3dff', groundImpact: false })
        g.shake(18)
        if (g.ult) {
          for (const pn of g.ult.panels) g.shards(pn.x, pn.y, 10, 280)
          for (const sm of g.ult.standingMirrors) g.shards(sm.x, sm.y, 10, 260)
          g.ult.shattered = true
        }
        for (let i = 0; i < 65; i++) g.shard(rand(0, W), rand(0, H), rand(-240, 240), rand(-340, 120), rand(10, 36), 1.7)
        this.alpha = 1
      } })
    for (let t = 0; t < T; t += g.dt) {
      if (g.ult) g.ult.converge = clamp(t / T, 0, 1)
      yield
    }
    if (g.ult) g.ult.converge = 1
    // Smoothly lift the pitch-black darkness after the mirrors shatter!
    for (let t = 0; t < 0.45; t += g.dt) {
      const u = clamp(t / 0.45, 0, 1)
      if (g.ult) g.ult.dark = lerp(0.96, 0, easeOut(u))
      this.alpha = lerp(this.alpha, 1, easeOut(u))
      yield
    }
    this.alpha = 1
    g.ult = null
    this.intangible = false
    for (let t = 0; t < 0.6; t += g.dt) { this.y = lerp(GROUND - 260, GROUND - this.hover, easeOut(t / 0.6)); yield }
    this.setAnim('hurt')
    yield 1.1 // punish window after the ultimate
    this.setAnim('idle')
  }
  drawSelf(ctx) {
    if (!this.visible || (this.dead && this.alpha <= 0.01)) return
    // Glowing antique Roman numeral clock face behind Vermilla during Hourhand Slash (Image 2 Panel 1)
    if (this.whip) {
      drawClockFace(ctx, this.x - this.dir * 20, this.y - 115, 155, this.t * 0.8 * this.dir, 0.62, '#ffd27d', '#ff2a55')
    }
    // Subtle crimson-gold cathedral aura when casting or raising (suppressed during ultimate blackout so only mirrors shine)
    const ultBlackout = !!(this.g.ult && !this.g.ult.shattered && this.g.ult.dark > 0.4)
    if (!ultBlackout && (this.anim === 'raise' || this.anim === 'cast')) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      glow(ctx, this.x, this.y - 110, 120 + Math.sin(this.t * 10) * 10, '#ff2a55', 0.32)
      ctx.restore()
    }
    super.drawSelf(ctx)
    // whip
    if (this.whip) this.drawWhip(ctx)
    if (this.anim === 'cast' && this.visible) {
      const h = handPos(this.spec, this.pose, this.x, this.y, this.dir)
      ctx.globalCompositeOperation = 'lighter'
      glow(ctx, h.x, h.y, 34 + Math.sin(this.t * 20) * 5, '#ff2a55', 0.85)
      ctx.globalCompositeOperation = 'source-over'
    }
  }
  drawWhip(ctx) {
    const w = this.whip
    const h = handPos(this.spec, this.pose, this.x, this.y, this.dir)
    const d = this.dir
    const SEG = 36
    const pts = []

    // Compute realistic back-swing coil point for normalized segment k in [0..1]
    const backPoint = (k, p) => {
      // As windup p progresses 0 -> 1, whip sweeps overhead and coils far behind Vermilla's back!
      const sweep = easeOut(clamp(p, 0, 1))
      const backReach = 240 * (0.45 + 0.55 * sweep)
      const sway = Math.sin(k * 5.2 - this.t * 9) * 18 * k
      // High arch behind shoulder, dipping down and curling back up at the barbed tail
      const bx = h.x - d * (k * backReach + Math.sin(k * Math.PI * 1.35) * 65 * sweep)
      const by = h.y - Math.sin(k * Math.PI) * (95 * sweep + 25) + k * k * 85 - Math.sin(k * Math.PI * 2.1) * 38 * k + sway
      return [bx, by]
    }

    if (w.mode === 'back') {
      const p = clamp(w.t / Math.max(0.01, w.dur || 0.6), 0, 1)
      for (let i = 0; i <= SEG; i++) {
        pts.push(backPoint(i / SEG, p))
      }
    } else if (w.mode === 'lash') {
      // Traveling S-loop crack wave! The unrolling flex races from handle (k=0) to tip (k=1)
      const u = clamp(w.t / Math.max(0.01, w.crackT || 0.17), 0, 1)
      const front = u * u * (3 - 2 * u) // smoothstep wave propagation
      const postT = Math.max(0, w.t - (w.crackT || 0.17))
      const L = w.len
      for (let i = 0; i <= SEG; i++) {
        const k = i / SEG
        // Target straight forward whipped line (smooth cubic drop with zero kink!)
        const yTarget = lerp(h.y, w.y, 1 - Math.pow(1 - k, 3.2))
        const fx = h.x + d * Math.cos(w.ang) * L * k
        const fy = yTarget + Math.sin(w.ang) * L * k

        // How far this segment has snapped forward past the traveling whip-loop front
        const rel = (front - k) / 0.24
        const snap = clamp((rel + 0.5), 0, 1)
        const sEase = snap * snap * (3 - 2 * snap)

        // Trailing back-coiled position that gets whipped overhead as the loop rolls past
        const [bx, by] = backPoint(k, 1)
        // Dramatic arched S-loop crest right around the traveling wave front (the whip's "しなり"!)
        const loopBand = Math.exp(-Math.pow((k - front * 0.96) / 0.17, 2)) * (1 - Math.min(1, postT * 6))
        const archY = -Math.sin(Math.min(1, front) * Math.PI * 0.92 + 0.15) * 145 * loopBand - 45 * loopBand * Math.sin(k * Math.PI)
        const pullBackX = -d * 115 * loopBand * (1 - sEase * 0.5)

        // Post-crack high-frequency elastic tremor rippling down the extended whip
        const ringWave = postT > 0
          ? Math.sin(k * 11 - postT * 42) * Math.exp(-postT * 7) * 24 * k
          : 0

        const px = lerp(bx, fx, sEase) + pullBackX
        const py = lerp(by, fy, sEase) + archY + ringWave
        pts.push([px, py])
      }
    } else {
      // Recoil: damped elastic sine wave rippling as the whip reels gracefully back
      const recP = clamp(w.t / Math.max(0.01, w.dur || 0.32), 0, 1)
      const ext = Math.max(0, 1 - recP * recP)
      const L = w.len * ext
      for (let i = 0; i <= SEG; i++) {
        const k = i / SEG
        const yBase = lerp(h.y, w.y, 1 - Math.pow(1 - k, 3.2))
        const elastic = Math.sin(k * 10 - w.t * 30) * (1 - recP * 0.5) * 28 * k
        const droop = k * k * 48 * recP
        pts.push([
          h.x + d * Math.cos(w.ang) * L * k,
          yBase + Math.sin(w.ang) * L * k + elastic + droop,
        ])
      }
    }

    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    // Subtle motion-blur ghost trail of previous frame's flexing curve
    if (w.prevPts && w.prevPts.length === pts.length) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = 'rgba(255,42,95,0.28)'
      ctx.lineWidth = 11
      ctx.beginPath()
      w.prevPts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
      ctx.stroke()
      ctx.restore()
    }
    w.prevPts = pts

    // Tapered whip body: thicker near handle, razor-thin glowing lash at tip
    const strokeWhip = (color, baseW, tipW, comp = 'source-over') => {
      ctx.globalCompositeOperation = comp
      ctx.strokeStyle = color
      for (let i = 0; i < pts.length - 1; i++) {
        const k = i / (pts.length - 1)
        ctx.lineWidth = lerp(baseW, tipW, k)
        ctx.beginPath()
        ctx.moveTo(pts[i][0], pts[i][1])
        ctx.lineTo(pts[i + 1][0], pts[i + 1][1])
        ctx.stroke()
      }
    }
    strokeWhip('rgba(255,40,85,0.48)', 16, 6, 'lighter')
    strokeWhip('#1c040a', 8.5, 2.8, 'source-over')
    strokeWhip('#e01e4a', 4.4, 1.5, 'source-over')
    strokeWhip('rgba(255,220,165,0.85)', 1.8, 0.8, 'lighter')

    // Gothic crimson-gold barbs/bone studs along the flexing whip
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = '#f5dfb8'
    for (let i = 3; i < pts.length - 1; i += 3) {
      const r = lerp(2.8, 1.3, i / pts.length)
      ctx.beginPath(); ctx.arc(pts[i][0], pts[i][1], r, 0, TAU); ctx.fill()
    }
    const tip = pts[pts.length - 1]
    ctx.globalCompositeOperation = 'lighter'
    glow(ctx, tip[0], tip[1], w.mode === 'lash' ? 42 : 18, w.cracked ? '#ffd166' : '#ff4d7a', 0.95)
    ctx.restore()
  }
}

// ---------------- hazard drawers ----------------
function drawWarnLine(color) {
  return (h, ctx) => {
    const k = h.t / Math.max(0.001, h.warn)
    if (k >= 1) return
    drawSightline(ctx, h.x1, h.y1, h.x2, h.y2, k, color, h.t)
  }
}
function drawSlashLine(color) {
  const sec = color === '#ffd0e0' ? '#d6234a' : '#8a3dff'
  return (h, ctx) => {
    if (h.t < h.warn) {
      drawSightline(ctx, h.x1, h.y1, h.x2, h.y2, h.t / Math.max(0.001, h.warn), color, h.t)
    } else {
      const k = Math.max(0, 1 - (h.t - h.warn) / Math.max(0.01, h.dur + 0.14))
      drawRazorCut(ctx, h.x1, h.y1, h.x2, h.y2, h.w * 1.1, k, color, sec)
    }
  }
}
// Huge black-cored neon violet flame crescent arc (Image 1 top-right!)
function drawCrescent(h, ctx) {
  const cx = h.x + h.w / 2, cy = h.y + h.h / 2
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(h.dir, 1)
  // Blazing violet flame outer glow
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, 4, 0, 82, '#9b30ff', 0.72)
  glow(ctx, 12, 0, 56, '#e070ff', 0.5)
  // Outer neon violet crescent aura
  ctx.fillStyle = '#b44dff'
  ctx.beginPath()
  ctx.arc(-26, 0, 62, -1.35, 1.35)
  ctx.arc(-44, 0, 52, 1.22, -1.22, true)
  ctx.closePath(); ctx.fill()
  // Razor-bright inner edge
  ctx.fillStyle = '#f5d0ff'
  ctx.beginPath()
  ctx.arc(-25, 0, 58, -1.15, 1.15)
  ctx.arc(-32, 0, 52, 1.05, -1.05, true)
  ctx.closePath(); ctx.fill()
  // Ink-black cursed core (signature look from Image 1 top-right!)
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = '#080312'
  ctx.beginPath()
  ctx.arc(-28, 0, 50, -1.08, 1.08)
  ctx.arc(-41, 0, 44, 0.98, -0.98, true)
  ctx.closePath(); ctx.fill()
  // Hot white leading edge glint
  ctx.globalCompositeOperation = 'lighter'
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2.8
  ctx.beginPath(); ctx.arc(-25, 0, 58, -0.95, 0.95); ctx.stroke()
  // Crackling electric violet-cyan micro-arcs hugging the crescent edge!
  const step = Math.floor(h.t * 24)
  const bolt = buildFractalBolt(14, -46, 14, 46, { detail: 4, jitter: 0.24, roughness: 0.62, branches: 2, branchLength: 0.3, seed: step * 23 + 7 })
  drawFractalBolt(ctx, bolt, { core: '#ffffff', primary: '#7fe8ff', secondary: '#9b30ff', width: 2.2, alpha: 0.85 })
  ctx.restore()
}
// Massive violet-white dimensional rift rising cleave (tapered razor cut + fractal lightning!)
function drawRisingSlash(h, ctx) {
  const k = clamp(h.t / (h.dur + 0.16), 0, 1)
  const a = 1 - k
  const x1 = h.x + h.w * 0.15, y1 = h.y + h.h
  const x2 = h.x + h.w * 0.9, y2 = h.y - 40
  drawRazorCut(ctx, x1, y1, x2, y2, 34 * a + 8, a, '#c060ff', '#5a18cc')
  drawAnamorphicGleam(ctx, (x1 + x2) / 2, (y1 + y2) / 2, 62 * a, '#7fe8ff', '#9b30ff', a, -0.45)
}
// Ornate crimson gothic rose bullet
function drawRoseBullet(h, ctx) {
  h.rot = (h.rot || 0) + 0.06
  ctx.save()
  ctx.translate(h.x, h.y)
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, 0, 0, 26, '#ff1e4a', 0.85)
  ctx.globalCompositeOperation = 'source-over'
  ctx.rotate(h.rot)
  for (let i = 0; i < 6; i++) {
    ctx.rotate(TAU / 6)
    ctx.fillStyle = i % 2 ? '#d61844' : '#ff3a66'
    ctx.beginPath(); ctx.ellipse(5, 0, 6.5, 4.2, 0.25, 0, TAU); ctx.fill()
  }
  ctx.fillStyle = '#ffd6e2'
  ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, TAU); ctx.fill()
  ctx.restore()
}
// Faceted silver-violet reflective mirror shard bullet
function drawGlassBullet(h, ctx) {
  h.rot += 0.16
  ctx.save()
  ctx.translate(h.x, h.y)
  ctx.rotate(h.rot)
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, 0, 0, 24, '#b8c8ff', 0.65)
  ctx.globalCompositeOperation = 'source-over'
  const g = ctx.createLinearGradient(-8, -14, 8, 12)
  g.addColorStop(0, '#ffffff')
  g.addColorStop(0.5, '#b8c6ff')
  g.addColorStop(1, '#583898')
  ctx.fillStyle = g
  ctx.strokeStyle = '#ffd0e8'
  ctx.lineWidth = 1.4
  ctx.beginPath(); ctx.moveTo(0, -15); ctx.lineTo(8, 2); ctx.lineTo(-4, 12); ctx.lineTo(-8, -3); ctx.closePath(); ctx.fill(); ctx.stroke()
  ctx.restore()
}
function drawOrb(h, ctx) {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const c = h.reflected ? '#ffd166' : '#ff1e42'
  glow(ctx, h.x, h.y, 38, c, 0.95)
  ctx.strokeStyle = h.reflected ? '#fff0b0' : '#ff6b90'
  ctx.lineWidth = 1.8
  ctx.beginPath(); ctx.arc(h.x, h.y, 13 + Math.sin(h.t * 16) * 2, 0, TAU); ctx.stroke()
  ctx.fillStyle = h.reflected ? '#ffffff' : '#ffe0e8'
  ctx.beginPath(); ctx.arc(h.x, h.y, 7.5, 0, TAU); ctx.fill()
  ctx.restore()
}
// Surging golden-crimson ground seismic shockwave launched by the central Eclipse Bell!
function drawShockwave(h, ctx) {
  const cx = h.x + h.w / 2
  const by = GROUND + 4
  const d = h.dir || 1
  const ht = h.h * (0.95 + Math.sin(h.t * 36) * 0.08)
  ctx.save()
  ctx.translate(cx, by)
  ctx.scale(d, 1)
  ctx.globalCompositeOperation = 'lighter'

  // Floor seismic glow & trailing energy wake
  glow(ctx, 0, -ht * 0.35, ht * 1.15, '#ff4068', 0.65)
  glow(ctx, 8, -ht * 0.45, ht * 0.78, '#ffd166', 0.75)

  const wake = ctx.createLinearGradient(-115, 0, 28, 0)
  wake.addColorStop(0, 'rgba(255,40,85,0)')
  wake.addColorStop(0.55, 'rgba(255,60,90,0.45)')
  wake.addColorStop(1, 'rgba(255,215,120,0.85)')
  ctx.fillStyle = wake
  ctx.beginPath()
  ctx.moveTo(-115, 0)
  ctx.quadraticCurveTo(-30, -ht * 0.38, 18, -ht * 0.85)
  ctx.quadraticCurveTo(32, -ht * 0.3, 24, 0)
  ctx.closePath()
  ctx.fill()

  // Razor-sharp surging crescent wave crest
  ctx.fillStyle = '#ff3a66'
  ctx.beginPath()
  ctx.moveTo(-26, 0)
  ctx.quadraticCurveTo(8, -ht * 0.95, 24, -ht)
  ctx.quadraticCurveTo(34, -ht * 0.45, 20, 0)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#ffd880'
  ctx.beginPath()
  ctx.moveTo(-10, 0)
  ctx.quadraticCurveTo(14, -ht * 0.86, 23, -ht * 0.96)
  ctx.quadraticCurveTo(28, -ht * 0.4, 16, 0)
  ctx.closePath()
  ctx.fill()

  // Blinding white leading edge
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 2.6
  ctx.beginPath()
  ctx.moveTo(14, 0)
  ctx.quadraticCurveTo(28, -ht * 0.48, 22, -ht * 0.95)
  ctx.stroke()

  // Crackling golden lightning arc along the wave
  drawLightning(ctx, -45, -10, 18, -ht * 0.8, '#ffd166', '#ffffff', 2.4, Math.floor(h.t * 32), 10)
  ctx.restore()
}

function drawUltRing(T) {
  return (h, ctx, g) => {
    if (h.t >= h.warn) return
    const p = g.player
    const k = clamp(h.t / T, 0, 1)
    const cx = p.x, cy = p.y - 64
    const r = lerp(420, 42, k * k)
    ctx.save()
    ctx.translate(cx, cy)
    ctx.globalCompositeOperation = 'lighter'

    // Outer converging fractured crimson-gold mirror reticle (4 rotating shard arcs)
    ctx.save()
    ctx.rotate(k * 2.4)
    for (let i = 0; i < 4; i++) {
      const a0 = i * (Math.PI / 2) + 0.14
      const a1 = a0 + Math.PI / 2 - 0.28
      ctx.strokeStyle = '#ff2a55'
      ctx.lineWidth = 5 + k * 5
      ctx.globalAlpha = 0.35 + k * 0.55
      ctx.beginPath(); ctx.arc(0, 0, r + 4, a0, a1); ctx.stroke()
      ctx.strokeStyle = '#ffd8e8'
      ctx.lineWidth = 2 + k * 2.5
      ctx.globalAlpha = 0.65 + k * 0.35
      ctx.beginPath(); ctx.arc(0, 0, r, a0, a1); ctx.stroke()
    }
    ctx.restore()

    // Inner lock-on gothic diamond sigil (parry timing reference!)
    ctx.save()
    ctx.rotate(-k * 1.4)
    const lr = 42
    ctx.strokeStyle = k > 0.72 ? '#ffd166' : '#ff3a66'
    ctx.lineWidth = k > 0.72 ? 3.2 : 2
    ctx.globalAlpha = 0.75 + 0.25 * Math.sin(h.t * 38)
    ctx.beginPath()
    ctx.moveTo(0, -lr); ctx.lineTo(lr, 0); ctx.lineTo(0, lr); ctx.lineTo(-lr, 0)
    ctx.closePath(); ctx.stroke()
    ctx.restore()

    // Final-frame crimson-gold cross-glint signaling exact shatter timing!
    if (k > 0.68) {
      const fk = (k - 0.68) / 0.32
      drawAnamorphicGleam(ctx, 0, 0, 32 + fk * 46, '#ffd166', '#ff2a55', fk, k * 2)
    }
    ctx.restore()
  }
}

// =====================================================================
// Zangetsu (斬月) — Colossal Half-Screen Crescent Sword & Moon Rain Drawers
// =====================================================================
// Draw a giant luminous moon crescent centered at (0, 0) with horizontal span `spanW` and height `spanH`, facing +X
function drawColossalCrescent(ctx, spanW, spanH, t, palette = {}) {
  const {
    primary = '#7fe8ff',
    secondary = '#8a3dff',
    core = '#ffffff',
    dark = '#09041c',
  } = palette
  const rx = spanW * 0.5
  const ry = spanH * 0.52

  const crescentShape = (sx, sy, innerShift) => {
    ctx.beginPath()
    // Outer sweeping crescent arc (leading edge on +X, sweeping back toward -X)
    ctx.moveTo(-rx * sx, -ry * sy)
    ctx.bezierCurveTo(
      rx * 0.32 * sx, -ry * 1.06 * sy,
      rx * 1.06 * sx, -ry * 0.56 * sy,
      rx * sx, 0
    )
    ctx.bezierCurveTo(
      rx * 1.06 * sx, ry * 0.56 * sy,
      rx * 0.32 * sx, ry * 1.06 * sy,
      -rx * sx, ry * sy
    )
    // Concave inner moon hollow
    ctx.bezierCurveTo(
      rx * (0.04 + innerShift) * sx, ry * 0.66 * sy,
      rx * (0.44 + innerShift) * sx, ry * 0.34 * sy,
      rx * (0.42 + innerShift) * sx, 0
    )
    ctx.bezierCurveTo(
      rx * (0.44 + innerShift) * sx, -ry * 0.34 * sy,
      rx * (0.04 + innerShift) * sx, -ry * 0.66 * sy,
      -rx * sx, -ry * sy
    )
    ctx.closePath()
  }

  ctx.save()
  // Soft atmospheric moon halo
  ctx.globalCompositeOperation = 'lighter'
  glow(ctx, rx * 0.25, 0, Math.max(rx, ry) * 1.08, secondary, 0.52)
  glow(ctx, rx * 0.55, 0, Math.max(rx * 0.72, ry * 0.9), primary, 0.68)

  // Outer violet-cyan energy wake
  ctx.fillStyle = secondary
  ctx.globalAlpha = 0.68
  crescentShape(1.06, 1.08, -0.14)
  ctx.fill()

  // Dark eclipse core backing for sharp anime contrast against night sky
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = dark
  ctx.globalAlpha = 0.88
  crescentShape(0.96, 0.92, -0.02)
  ctx.fill()

  // Main luminous lunar crescent blade body
  ctx.globalCompositeOperation = 'lighter'
  const g = ctx.createLinearGradient(-rx, 0, rx, 0)
  g.addColorStop(0, 'rgba(138,61,255,0.22)')
  g.addColorStop(0.42, primary)
  g.addColorStop(0.84, '#e6fbff')
  g.addColorStop(1, core)
  ctx.fillStyle = g
  ctx.globalAlpha = 0.95
  crescentShape(1.0, 1.0, 0.04)
  ctx.fill()

  // Blinding hot-white razor leading edge
  ctx.strokeStyle = core
  ctx.lineWidth = 4.2
  ctx.globalAlpha = 0.96
  ctx.beginPath()
  ctx.moveTo(-rx * 0.72, -ry * 0.9)
  ctx.bezierCurveTo(rx * 0.36, -ry * 1.03, rx * 1.05, -ry * 0.54, rx, 0)
  ctx.bezierCurveTo(rx * 1.05, ry * 0.54, rx * 0.36, ry * 1.03, -rx * 0.72, ry * 0.9)
  ctx.stroke()

  // Crackling fractal lightning crawling across the massive crescent edge
  const step = Math.floor(t * 26)
  const b1 = buildFractalBolt(-rx * 0.35, -ry * 0.75, rx * 0.95, 0, {
    detail: 4, jitter: 0.16, roughness: 0.6, branches: 2, branchLength: 0.28, seed: step * 19 + 3,
  })
  const b2 = buildFractalBolt(rx * 0.95, 0, -rx * 0.35, ry * 0.75, {
    detail: 4, jitter: 0.16, roughness: 0.6, branches: 2, branchLength: 0.28, seed: step * 29 + 11,
  })
  drawFractalBolt(ctx, b1, { core, primary, secondary, width: 3.0, alpha: 0.9 })
  drawFractalBolt(ctx, b2, { core, primary, secondary, width: 3.0, alpha: 0.9 })

  // Leading-tip anamorphic star glint
  drawAnamorphicGleam(ctx, rx * 0.96, 0, 56, primary, secondary, 0.92, 0)
  ctx.restore()
}

// Telegraph danger band for Zangetsu low (jump over) / high (dash under) sweeps
function drawZangetsuWarn(h, ctx) {
  const k = clamp(h.t / Math.max(0.01, h.warn), 0, 1)
  if (k >= 1) return
  const isLow = h.band === 'low'
  const col = isLow ? '#7fe8ff' : '#d084ff'
  const edgeCol = isLow ? '#bff6ff' : '#ff6ba8'
  const pulse = 0.75 + 0.25 * Math.sin(h.t * 42)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'

  // Soft vertical gradient showing the exact sweep danger zone
  const gr = ctx.createLinearGradient(0, h.y, 0, h.y + h.h)
  gr.addColorStop(0, isLow ? `rgba(127,232,255,${(0.08 + k * 0.2) * pulse})` : `rgba(192,96,255,${(0.06 + k * 0.15) * pulse})`)
  gr.addColorStop(0.5, isLow ? `rgba(138,61,255,${(0.05 + k * 0.14) * pulse})` : `rgba(214,35,106,${(0.07 + k * 0.16) * pulse})`)
  gr.addColorStop(1, isLow ? `rgba(127,232,255,${(0.12 + k * 0.22) * pulse})` : `rgba(255,107,168,${(0.14 + k * 0.26) * pulse})`)
  ctx.fillStyle = gr
  ctx.fillRect(h.x, h.y, h.w, h.h)

  // Converging anime sightlines along the key clearance boundary!
  // Low sweep: top edge (jump above this line); High sweep: bottom edge (dash below this line!)
  drawSightline(ctx, h.x, h.y, h.x + h.w, h.y, k, col, h.t)
  drawSightline(ctx, h.x, h.y + h.h, h.x + h.w, h.y + h.h, k, edgeCol, h.t + 0.2)

  // Sweeping directional chevrons indicating blade direction
  const d = h.sweepDir || 1
  const midY = h.y + h.h * 0.5
  ctx.strokeStyle = col
  ctx.lineWidth = 2.6
  for (let i = 0; i < 6; i++) {
    const u = ((h.t * 1.9 + i / 6) % 1)
    const cx = d > 0 ? lerp(h.x + 40, h.x + h.w - 40, u) : lerp(h.x + h.w - 40, h.x + 40, u)
    const a = Math.sin(u * Math.PI) * (0.35 + k * 0.55)
    ctx.globalAlpha = a
    ctx.beginPath()
    ctx.moveTo(cx - d * 24, midY - 26)
    ctx.lineTo(cx + d * 14, midY)
    ctx.lineTo(cx - d * 24, midY + 26)
    ctx.stroke()
  }
  ctx.restore()
}

// Active colossal half-screen crescent wave sweeping across the arena
function drawZangetsuSweep(h, ctx) {
  const isLow = h.band === 'low'
  const d = h.sweepDir || 1
  const a = h.prog > 0.8 ? clamp((1 - h.prog) / 0.2, 0, 1) : 1
  ctx.save()
  ctx.globalAlpha = a
  ctx.translate(h.cx, h.cy)
  ctx.scale(d, 1)
  drawColossalCrescent(ctx, h.bladeW, h.bladeH, h.t, isLow
    ? { primary: '#7fe8ff', secondary: '#7a3dff', core: '#ffffff', dark: '#08051c' }
    : { primary: '#d49eff', secondary: '#b028ff', core: '#ffffff', dark: '#140420' }
  )
  ctx.restore()
}

// Telegraph for Zangetsu 2nd strike: colossal diagonal overhead cleave from screen edge (only the opposite map edge is safe!)
function drawZangetsuArcWarn(h, ctx) {
  const k = clamp(h.t / Math.max(0.01, h.warn), 0, 1)
  if (k >= 1) return
  const { cx, cy, r, arcDir, startAng, endAng } = h
  const d = arcDir || 1
  const aMin = h.aMin ?? Math.min(startAng, endAng)
  const aMax = h.aMax ?? Math.max(startAng, endAng)
  const pulse = 0.78 + 0.22 * Math.sin(h.t * 40)
  // Exact ground intersection where the danger arc ends and the sole opposite-edge safe zone begins
  const gxSpan = Math.sqrt(Math.max(0, r * r - (GROUND - cy) ** 2))
  const borderX = d > 0 ? cx + gxSpan : cx - gxSpan

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'

  // Clip strictly to the arena above the shrine floor
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, W, GROUND + 8)
  ctx.clip()

  // Radial crimson-violet danger zone filling from Shigure's edge out to the exact cleave arc r
  const rg = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r)
  rg.addColorStop(0, `rgba(138,48,255,${(0.08 + k * 0.12) * pulse})`)
  rg.addColorStop(0.62, `rgba(195,48,210,${(0.10 + k * 0.16) * pulse})`)
  rg.addColorStop(0.90, `rgba(255,54,116,${(0.18 + k * 0.26) * pulse})`)
  rg.addColorStop(1, `rgba(255,148,192,${(0.28 + k * 0.34) * pulse})`)
  ctx.fillStyle = rg
  ctx.beginPath()
  ctx.moveTo(cx, cy)
  ctx.arc(cx, cy, r, aMin, aMax)
  ctx.closePath()
  ctx.fill()

  // Sweeping diagonal timing ray descending from overhead toward the floor so the cleave timing reads accurately!
  const sweepAng = lerp(startAng, endAng, Math.pow(k, 1.35))
  const rayX = cx + Math.cos(sweepAng) * r
  const rayY = cy + Math.sin(sweepAng) * r
  drawSightline(ctx, cx, cy, rayX, rayY, k, '#ff8cc2', h.t)

  // Expanding concentric inner wave converging to the exact safe-zone boundary r
  const innerR = lerp(r * 0.22, r, easeOut(k))
  ctx.strokeStyle = `rgba(255,180,224,${0.28 + k * 0.48})`
  ctx.lineWidth = 2.2 + k * 2.2
  ctx.beginPath()
  ctx.arc(cx, cy, innerR, aMin, aMax)
  ctx.stroke()

  // Razor-crisp outer arc boundary (unblockable crimson-violet telegraph separating danger from the far-edge safe zone!)
  ctx.strokeStyle = '#ff3a72'
  ctx.lineWidth = 8 + k * 6
  ctx.globalAlpha = (0.36 + k * 0.5) * pulse
  ctx.beginPath()
  ctx.arc(cx, cy, r, aMin, aMax)
  ctx.stroke()

  ctx.strokeStyle = k > 0.72 ? '#fff2fa' : '#e6b4ff'
  ctx.lineWidth = 2.8 + k * 2.0
  ctx.globalAlpha = 0.8 + k * 0.2
  ctx.beginPath()
  ctx.arc(cx, cy, r, aMin, aMax)
  ctx.stroke()

  // Dashed outer edge halo marking exact safe-zone clearance on the opposite map edge
  ctx.strokeStyle = 'rgba(255,214,120,0.72)'
  ctx.lineWidth = 1.8
  ctx.setLineDash([12, 12])
  ctx.beginPath()
  ctx.arc(cx, cy, r + 7, aMin, aMax)
  ctx.stroke()
  ctx.setLineDash([])

  // Downward-sweeping diagonal chevrons arcing from overhead down to the ground!
  const skyAng = d > 0 ? -Math.asin(clamp(cy / r, 0, 0.98)) : -Math.PI + Math.asin(clamp(cy / r, 0, 0.98))
  const floorAng = d > 0 ? -0.05 : -Math.PI + 0.05
  ctx.strokeStyle = '#f2ccff'
  ctx.lineWidth = 2.8
  for (let i = 0; i < 6; i++) {
    const u = ((h.t * 1.65 + i / 6) % 1)
    const ang = lerp(skyAng, floorAng, u)
    const rr = r * (0.76 + (i % 2) * 0.14)
    const px = cx + Math.cos(ang) * rr
    const py = cy + Math.sin(ang) * rr
    const tang = ang + (d > 0 ? Math.PI * 0.5 : -Math.PI * 0.5)
    ctx.save()
    ctx.translate(px, py)
    ctx.rotate(tang)
    ctx.globalAlpha = Math.sin(u * Math.PI) * (0.4 + k * 0.56)
    ctx.beginPath()
    ctx.moveTo(-18, -22)
    ctx.lineTo(16, 0)
    ctx.lineTo(-18, 22)
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()

  // Ground boundary pillar at the exact opposite-edge cutoff so the sole safe zone is unmistakable!
  glow(ctx, borderX, GROUND - 4, 56, '#ff3a72', 0.5 + k * 0.42)
  ctx.strokeStyle = k > 0.7 ? '#ffffff' : '#ff70a6'
  ctx.lineWidth = 3.6
  ctx.globalAlpha = 0.75 + k * 0.25
  ctx.beginPath()
  ctx.moveTo(borderX, GROUND + 8)
  ctx.lineTo(borderX, GROUND - 84 - k * 28)
  ctx.stroke()

  // Subtle floor warning stripe inside the danger zone stopping right at borderX
  const edgeStartX = d > 0 ? LEFT : RIGHT
  const flGrad = ctx.createLinearGradient(edgeStartX, GROUND, borderX, GROUND)
  flGrad.addColorStop(0, `rgba(182,60,255,${0.18 + k * 0.22})`)
  flGrad.addColorStop(0.85, `rgba(255,58,114,${0.32 + k * 0.34})`)
  flGrad.addColorStop(1, `rgba(255,214,120,${0.48 + k * 0.38})`)
  ctx.fillStyle = flGrad
  ctx.fillRect(Math.min(edgeStartX, borderX), GROUND - 4, Math.abs(borderX - edgeStartX), 8)

  ctx.restore()
}

// Active Zangetsu 2nd strike: colossal crescent blade cleaving diagonally down from the arena edge!
function drawZangetsuArcSweep(h, ctx) {
  const { cx, cy, r, arcDir, startAng, headAng, prog } = h
  const d = arcDir || 1
  const aMin = h.aMin ?? (-Math.PI - 0.12)
  const aMax = h.aMax ?? 0.12
  const fade = prog > 0.78 ? clamp((1 - prog) / 0.22, 0, 1) : 1
  const trailSpan = Math.min(Math.abs(headAng - startAng), 1.35)
  const trailTail = headAng - d * trailSpan
  const aLo = Math.min(headAng, trailTail)
  const aHi = Math.max(headAng, trailTail)

  ctx.save()
  ctx.globalAlpha = fade
  // Clip cleanly at the arena floor
  ctx.beginPath()
  ctx.rect(0, 0, W, GROUND + 12)
  ctx.clip()

  // Subtle fading reference ring along the exact outer cleave arc r so the safe edge stays crystal clear
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.strokeStyle = 'rgba(255,95,155,0.34)'
  ctx.lineWidth = 2.6
  ctx.beginPath()
  ctx.arc(cx, cy, r, aMin, aMax)
  ctx.stroke()
  ctx.restore()

  // 1. Tapering anime smear ribbon: wide blazing crescent falling from overhead, tapering sharply to the trailing tip!
  const steps = 28
  const buildTaperedArcPath = (outerScale, innerBase, spanFrac = 1) => {
    const span = trailSpan * spanFrac
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) {
      const u = i / steps // 0 = tail, 1 = head
      const ang = headAng - d * span * (1 - u)
      const rr = r * outerScale * (0.95 + 0.05 * Math.sin(u * Math.PI * 0.5))
      const px = cx + Math.cos(ang) * rr
      const py = cy + Math.sin(ang) * rr
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    for (let i = steps; i >= 0; i--) {
      const u = i / steps
      const ang = headAng - d * span * (1 - u)
      const thick = Math.pow(u, 0.7) * (1 - innerBase)
      const rr = r * (outerScale - thick)
      const px = cx + Math.cos(ang) * rr
      const py = cy + Math.sin(ang) * rr
      ctx.lineTo(px, py)
    }
    ctx.closePath()
  }

  // Dark eclipse backing inside the tapered smear for sharp anime contrast
  ctx.fillStyle = 'rgba(12,3,26,0.78)'
  buildTaperedArcPath(0.988, 0.22, 0.94)
  ctx.fill()

  // 2. Luminous multi-layered crimson-violet sweeping crescent smear
  ctx.globalCompositeOperation = 'lighter'
  const rg = ctx.createRadialGradient(cx, cy, r * 0.12, cx, cy, r * 1.03)
  rg.addColorStop(0, 'rgba(138,61,255,0.16)')
  rg.addColorStop(0.45, 'rgba(182,64,255,0.54)')
  rg.addColorStop(0.84, 'rgba(255,75,148,0.86)')
  rg.addColorStop(0.96, '#ffe6ff')
  rg.addColorStop(1, '#ffffff')
  ctx.fillStyle = rg
  buildTaperedArcPath(1.0, 0.14, 1.0)
  ctx.fill()

  // Hot white-pink core inner crescent near the leading blade
  ctx.fillStyle = 'rgba(255,235,250,0.9)'
  buildTaperedArcPath(0.996, 0.62, 0.44)
  ctx.fill()

  // 3. Blinding outer razor arc edge matching exact hitbox radius r!
  ctx.strokeStyle = '#ff4a88'
  ctx.lineWidth = 15
  ctx.globalAlpha = fade * 0.66
  ctx.beginPath()
  ctx.arc(cx, cy, r, aLo, aHi)
  ctx.stroke()

  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 5.0
  ctx.globalAlpha = fade * 0.98
  ctx.beginPath()
  ctx.arc(cx, cy, r, aLo, aHi)
  ctx.stroke()

  // 4. Curved razor-sharp leading crescent blade profile extending diagonally from Shigure's hands to tip!
  const tipX = cx + Math.cos(headAng) * r
  const tipY = cy + Math.sin(headAng) * r
  const hiltAng = headAng - d * 0.08
  const ctrlAng = headAng + d * 0.05
  const midX = cx + Math.cos(headAng) * (r * 0.56)
  const midY = cy + Math.sin(headAng) * (r * 0.56)
  ctx.strokeStyle = '#e6b4ff'
  ctx.lineWidth = 16
  ctx.globalAlpha = fade * 0.45
  ctx.beginPath()
  ctx.moveTo(cx + Math.cos(hiltAng) * (r * 0.1), cy + Math.sin(hiltAng) * (r * 0.1))
  ctx.quadraticCurveTo(
    cx + Math.cos(ctrlAng) * (r * 0.58), cy + Math.sin(ctrlAng) * (r * 0.58),
    tipX, tipY
  )
  ctx.stroke()

  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 6.0
  ctx.globalAlpha = fade * 0.98
  ctx.beginPath()
  ctx.moveTo(cx + Math.cos(hiltAng) * (r * 0.1), cy + Math.sin(hiltAng) * (r * 0.1))
  ctx.quadraticCurveTo(
    cx + Math.cos(ctrlAng) * (r * 0.58), cy + Math.sin(ctrlAng) * (r * 0.58),
    tipX, tipY
  )
  ctx.stroke()

  // Crackling fractal lightning crawling along the giant falling arc and blade edge!
  const step = Math.floor(h.t * 30)
  const midArcAng = (aLo + aHi) * 0.5
  const b1 = buildFractalBolt(
    cx + Math.cos(trailTail) * (r * 0.92), cy + Math.sin(trailTail) * (r * 0.92),
    cx + Math.cos(midArcAng) * (r * 0.96), cy + Math.sin(midArcAng) * (r * 0.96),
    { detail: 4, jitter: 0.15, roughness: 0.6, branches: 2, branchLength: 0.25, seed: step * 17 + 5 }
  )
  const b2 = buildFractalBolt(
    cx + Math.cos(midArcAng) * (r * 0.96), cy + Math.sin(midArcAng) * (r * 0.96),
    tipX, tipY,
    { detail: 4, jitter: 0.15, roughness: 0.6, branches: 2, branchLength: 0.25, seed: step * 23 + 9 }
  )
  const b3 = buildFractalBolt(
    cx + Math.cos(headAng) * (r * 0.22), cy + Math.sin(headAng) * (r * 0.22),
    tipX, tipY,
    { detail: 4, jitter: 0.12, roughness: 0.6, branches: 2, branchLength: 0.22, seed: step * 31 + 13 }
  )
  drawFractalBolt(ctx, b1, { core: '#ffffff', primary: '#e2a6ff', secondary: '#ff3a72', width: 3.2, alpha: fade * 0.88 })
  drawFractalBolt(ctx, b2, { core: '#ffffff', primary: '#e2a6ff', secondary: '#ff3a72', width: 3.6, alpha: fade * 0.95 })
  drawFractalBolt(ctx, b3, { core: '#ffffff', primary: '#bff6ff', secondary: '#c060ff', width: 3.4, alpha: fade * 0.9 })

  // Blinding star gleam at the leading blade tip and mid-blade glow
  glow(ctx, midX, midY, 150, '#d084ff', 0.44 * fade)
  glow(ctx, tipX, tipY, 110, '#ff5a92', 0.68 * fade)
  drawAnamorphicGleam(ctx, tipX, tipY, 72, '#ffffff', '#ff3a72', fade * 0.96, headAng)
  ctx.restore()
}

// Telegraph & impact flash for lightning bolts raining from the shattered moon
function drawMoonBoltWarn(h, ctx) {
  if (h.t < h.warn) {
    const k = clamp(h.t / Math.max(0.01, h.warn), 0, 1)
    drawSightline(ctx, h.skyX, -10, h.lx, GROUND, k, '#7fe8ff', h.t)
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.translate(h.lx, GROUND + 2)
    ctx.scale(1, 0.28)
    ctx.strokeStyle = '#7fe8ff'
    ctx.lineWidth = 2.5 + k * 2
    ctx.globalAlpha = 0.35 + k * 0.6
    ctx.beginPath(); ctx.arc(0, 0, lerp(58, 18, easeOut(k)), 0, TAU); ctx.stroke()
    ctx.restore()
  } else {
    const k = clamp(1 - (h.t - h.warn) / Math.max(0.01, h.dur), 0, 1)
    drawRazorCut(ctx, h.skyX, -10, h.lx, GROUND, 30 * k + 6, k, '#bff6ff', '#8a3dff')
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
    this.vfx = new VfxManager()
    this.camera = new ActionCamera()
    this.hud = this.freshHud()
    this.player = new Player(this)
    this.stats = { time: 0, damage: 0, parries: 0 }
  }
  freshHud() {
    return {
      pShake: 0, pHurtFlash: 0, pGuardFlash: 0,
      bShake: 0, bHitFlash: 0,
      dmgVignette: 0, parryVignette: 0, guardVignette: 0,
      comboCount: 0, comboDmg: 0, comboT: 0, comboPop: 0,
    }
  }
  newRun() {
    this.stats = { time: 0, damage: 0, parries: 0 }
  }
  startPractice() {
    this.stage = -1
    this.mode = 'practice'
    this.player.reset()
    this.player.x = W / 2
    this.boss = null
    this.hazards = []
    this.particles = []
    this.afterimages = []
    this.texts = []
    this.mirrors = []
    this.mirrorDark = 0
    this.mirrorDarkTarget = 0
    this.magicCircle = null
    this.eclipseBell = null
    this.zangetsu = null
    this.ult = null
    this.vfx.clear()
    this.camera.reset()
    this.hud = this.freshHud()
    this.dt = 0
    this.time = 0
    this.hitstop = 0
    this.slowT = 0
    this.shakeAmt = 0
    this.flash = null
    this.banner = null
    this.skillBanner = null
    this.sayLine = null
    this.cutinData = null
    this.state = 'practice'
    this.stateT = 0
    this.controlsOn = true
    this.fade = 0.7
    this.ambient = []
    this.tutorial = 0
    this.practiceTried = { move: false, jump: false, dash: false, attack: false, guard: false }
    this.portals = [
      { id: 'boss1', x: 232, y: 390, labelKey: 'portalBoss1', portrait: 'shigure', color: '#8a4dff', accent: '#7fe8ff', hover: 0 },
      { id: 'boss2', x: W - 232, y: 390, labelKey: 'portalBoss2', portrait: 'vermilla', color: '#d6234a', accent: '#ff6b8a', hover: 0 },
    ]
    this.sound.intensity = 0
    this.sound.playMusic('title')
  }
  activePortal() {
    if (this.mode !== 'practice' || !this.portals) return null
    let best = null, bestD = 165
    for (const pt of this.portals) {
      const d = Math.abs(this.player.x - pt.x)
      if (d < bestD) { bestD = d; best = pt }
    }
    return best
  }
  startBoss(i) {
    this.stage = i
    this.mode = 'boss'
    this.portals = []
    this.player.reset()
    this.boss = i === 0 ? new Shigure(this) : new Vermilla(this)
    if (i === 1) this.boss.y = GROUND - 10
    this.hazards = []
    this.particles = []
    this.afterimages = []
    this.texts = []
    this.mirrors = []
    this.mirrorDark = 0
    this.mirrorDarkTarget = 0
    this.magicCircle = null
    this.eclipseBell = null
    this.zangetsu = null
    this.ult = null
    this.vfx.clear()
    this.camera.reset()
    this.hud = this.freshHud()
    this.dt = 0
    this.time = 0
    this.hitstop = 0
    this.slowT = 0
    this.shakeAmt = 0
    this.flash = null
    this.banner = null
    this.skillBanner = null
    this.sayLine = null
    this.cutinData = null
    this.state = 'intro'
    this.stateT = 0
    this.controlsOn = true
    this.fade = 1
    this.ambient = []
    this.sound.intensity = 0
    this.sound.playMusic(i === 0 ? 'boss1' : 'boss2')
    this.tutorial = i === 0 ? 7 : 0
    this.banner = { t: 0, stage: i === 0 ? 'stage1' : 'stage2', name: this.boss.nameKey }
    this.cutin(i === 0 ? 'shigure' : 'vermilla', this.boss.nameKey, i === 0 ? '#8a4dff' : '#d6234a', 2.1)
  }
  cutin(who, key, color, dur = 1.4) {
    this.cutinData = { who, key, color, t: 0, dur }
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
    Object.assign(pose, { sprite: 'dash', scaleX: 1.1, scaleY: 0.94, aura: 0.9, auraColor: last ? '#ff4a88' : '#7fe8ff' })
    cl.pose = pose
    this.addHazard({ shape: 'line', x1: sx, y1: sy - 50, x2: sx + Math.cos(ang) * dist, y2: sy - 50 + Math.sin(ang) * dist, w: 3, warn, dur: 0, owner: boss, draw: drawWarnLine(last ? '#ffb7d0' : '#7fe8ff') })
    let traveled = 0
    let mileIdx = 0
    this.addHazard({ shape: 'rect', x: sx - 34, y: sy - 126, w: 68, h: 122, warn, dur: 5, dmg: 15, melee: true, rush: true, owner: boss, parry: 'destroy',
      getStunPos: () => ({ x: cl.x, y: cl.y }),
      update: (h, dt) => {
        cl.t += dt
        if (h.t < h.warn) return
        if (h.t - dt < h.warn) {
          g.sound.play('iai')
          g.vfx.spawnSlashResidue(sx, sy - 60, ex, ey - 60, { width: 9, dur: 1.05, primary: last ? '#ffb7d0' : '#7fe8ff', secondary: last ? '#d6234a' : '#8a3dff', electric: true })
          g.camera.punch(Math.cos(ang) * 75, Math.sin(ang) * 45, dir * 0.008)
        }
        const sp = 2800 * dt
        traveled += sp
        cl.x += Math.cos(ang) * sp
        cl.y += Math.sin(ang) * sp
        h.x = cl.x - 34; h.y = cl.y - 126
        // Non-uniform eased clone afterimages ("緩急"): tight launch -> wide high-speed middle gap -> crisp finish!
        const u = clamp(traveled / Math.max(1, dist), 0, 1)
        while (mileIdx < DASH_EASED_MILESTONES.length && u >= DASH_EASED_MILESTONES[mileIdx].u) {
          const m = DASH_EASED_MILESTONES[mileIdx++]
          g.afterimages.push({
            spec: SPECS.shigure, pose: { ...pose }, x: cl.x, y: cl.y, dir,
            life: m.life * 1.05, max: m.life * 1.05,
            color: last ? '#ffb7d0' : '#7fe8ff', color2: last ? '#d6234a' : '#7a3dff',
            stretch: m.stretch * 1.08, alphaScale: m.alpha,
            electric: true, eyeGlint: true, seed: Math.random() * 999,
          })
        }
        if (cl.y > GROUND) cl.y = GROUND
        if (traveled > dist) {
          h.dead = true
          if (last) { boss.x = clamp(cl.x, LEFT + 40, RIGHT - 40); boss.y = GROUND }
        }
      },
      draw: (h, ctx) => {
        const a = h.t < h.warn ? 0.35 + 0.4 * (h.t / h.warn) : 0.92
        drawPhantom(ctx, {
          spec: SPECS.shigure, pose, x: cl.x, y: cl.y, dir, life: a, max: 1,
          color: last ? '#ff85b3' : '#7fe8ff', color2: last ? '#c41c3e' : '#7a3dff',
          electric: true, eyeGlint: true, seed: 42,
        }, g.time)
        ctx.globalAlpha = a * 0.65
        drawCharacter(ctx, SPECS.shigure, pose, cl.x, cl.y, dir, null, cl.t)
        ctx.globalAlpha = 1
      } })
  }
  addRingSword(mc, ringIdx, idx, theta0) {
    const g = this
    const len = 64
    const hitW = 28
    const ring = mc.rings[ringIdx]
    const initTheta = theta0 + ring.rot
    const initX = clamp(mc.x + Math.cos(initTheta) * ring.rx, 8, W - 8)
    const initY = mc.y + Math.sin(initTheta) * ring.ry
    const h = this.addHazard({
      shape: 'rect',
      x: initX - hitW * 0.5,
      y: initY,
      drawY: initY,
      w: hitW,
      h: len,
      warn: 999,
      dur: 4,
      dmg: 13,
      parry: 'destroy',
      landed: false,
      sx: initX,
      sy: initY,
      ringIdx,
      idx,
      theta0,
      depth: Math.sin(initTheta),
      layer: Math.sin(initTheta) < 0 ? 'back' : 'front',
      swordState: 'orbit', // orbit -> lock -> fall -> landed
      lockStart: 0,
      lockDur: 0.54,
      lockedX: initX,
      lockedY: initY,
      fallVy: 0,
      lock: (targetRot, baseDur, ripple = 0) => {
        const th = h.theta0 + targetRot
        h.lockedX = clamp(mc.x + Math.cos(th) * ring.rx, 8, W - 8)
        h.lockedY = mc.y + Math.sin(th) * ring.ry
        h.depth = Math.sin(th)
        h.layer = h.depth < 0 ? 'back' : 'front'
        h.swordState = 'lock'
        h.lockStart = h.t
        h.lockDur = baseDur + ripple
        h.warn = h.t + h.lockDur
        h.dur = 3.6
      },
      update: (h, dt) => {
        if (h.swordState === 'orbit') {
          const th = h.theta0 + ring.rot
          const sx = clamp(mc.x + Math.cos(th) * ring.rx, 8, W - 8)
          const sy = mc.y + Math.sin(th) * ring.ry
          h.sx = sx
          h.sy = sy
          h.x = sx - hitW * 0.5
          h.y = sy
          h.drawY = sy
          h.h = len
          h.depth = Math.sin(th)
          h.layer = h.depth < 0 ? 'back' : 'front'
          return
        }
        if (h.swordState === 'lock') {
          const k = clamp((h.t - h.lockStart) / Math.max(0.01, h.lockDur), 0, 1)
          const snap = Math.min(1, dt * 22)
          h.sx = lerp(h.sx, h.lockedX, snap)
          h.sy = lerp(h.sy, h.lockedY, snap)
          // Subtle upward drawback right before launch for crisp anticipation
          const pullback = Math.sin(k * Math.PI * 0.5) * 14
          h.x = h.sx - hitW * 0.5
          h.y = h.sy - pullback
          h.drawY = h.y
          h.h = len
          if (h.t >= h.warn) {
            h.swordState = 'fall'
            h.sx = h.lockedX
            h.x = h.sx - hitW * 0.5
            h.fallVy = 1500
          }
          return
        }
        if (!h.landed) {
          const prevY = h.drawY
          h.fallVy = Math.min(h.fallVy + 14500 * dt, 4400)
          const nextY = prevY + h.fallVy * dt
          if (nextY + len >= GROUND + 18) {
            const landY = GROUND + 18 - len
            h.drawY = landY
            h.y = prevY
            h.h = len + Math.max(0, landY - prevY)
            h.landed = true
            h.swordState = 'landed'
            h.fallVy = 0
            h.landT = 0
            if (Math.random() < 0.45) g.sound.play('swordLand')
            if (Math.random() < 0.4) g.vfx.spawnGroundScorch(h.sx, 36, { primary: '#ff4d7a', secondary: '#8a0e32', ember: '#ffd166', dur: 0.72 })
            if (Math.random() < 0.38) g.star(h.sx, GROUND - 4, '#ffd0dc')
            for (let i = 0; i < 3; i++) g.spark(h.sx, GROUND, rand(-240, 240), rand(-340, -60), i % 2 ? '#ffd166' : '#ff4d7a', 0.3)
            g.dust(h.sx, GROUND)
          } else {
            h.drawY = nextY
            // Swept vertical hitbox so high-speed blades never tunnel through the player
            h.y = prevY
            h.h = len + Math.max(0, nextY - prevY)
          }
        } else {
          h.landT += dt
          h.harmless = true
          h.y = h.drawY
          h.h = len
          if (h.landT > 0.55) h.dead = true
        }
      },
      draw: (h, ctx) => {
        const dy = h.drawY ?? h.y
        const depthNorm = (h.depth + 1) * 0.5 // 0 = far back, 1 = front
        const depthScale = h.swordState === 'fall' || h.swordState === 'landed' ? 1 : lerp(0.74, 1.12, depthNorm)
        const depthAlpha = h.swordState === 'fall' || h.swordState === 'landed' ? 1 : lerp(0.76, 1.0, depthNorm)
        const spawnK = clamp(h.t / 0.16, 0, 1)
        const alpha = (h.landed ? Math.max(0, 1 - h.landT / 0.55) : spawnK) * depthAlpha

        // Horizontal summon sigil socket on the ring while hovering/locking
        if (h.swordState === 'orbit' || h.swordState === 'lock') {
          const lockK = h.swordState === 'lock' ? clamp((h.t - h.lockStart) / Math.max(0.01, h.lockDur), 0, 1) : 0
          const sigilR = (13 + lockK * 7) * depthScale * easeOut(spawnK)
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          ctx.translate(h.sx, h.sy - 20 * depthScale)
          ctx.scale(1, 0.34)
          ctx.strokeStyle = h.swordState === 'lock' ? '#ffd166' : '#ff4d7a'
          ctx.lineWidth = h.swordState === 'lock' ? 2.4 : 1.5
          ctx.globalAlpha = alpha * (h.swordState === 'lock' ? 0.92 : 0.62)
          ctx.beginPath(); ctx.arc(0, 0, sigilR, 0, TAU); ctx.stroke()
          ctx.fillStyle = h.swordState === 'lock' ? 'rgba(255,220,140,0.45)' : 'rgba(255,60,110,0.28)'
          ctx.beginPath(); ctx.arc(0, 0, sigilR * 0.65, 0, TAU); ctx.fill()
          ctx.restore()
        }

        // Sharp vertical laser telegraph + ground impact marker once this ring locks on
        if (h.swordState === 'lock') {
          const k = clamp((h.t - h.lockStart) / Math.max(0.01, h.lockDur), 0, 1)
          const tipY = dy + len * depthScale
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          // Soft crimson warning corridor
          const beamW = lerp(16, 5, k)
          ctx.fillStyle = `rgba(255,42,85,${(0.07 + k * 0.16).toFixed(3)})`
          ctx.fillRect(h.sx - beamW * 0.5, tipY, beamW, Math.max(0, GROUND - tipY))
          // Crisp targeting sightline core
          ctx.strokeStyle = k > 0.68 ? `rgba(255,232,168,${(0.45 + k * 0.5).toFixed(3)})` : `rgba(255,95,135,${(0.28 + k * 0.45).toFixed(3)})`
          ctx.lineWidth = 1.2 + k * 1.4
          ctx.beginPath(); ctx.moveTo(h.sx, tipY); ctx.lineTo(h.sx, GROUND); ctx.stroke()
          // Ground landing ellipse marker
          ctx.translate(h.sx, GROUND + 1)
          ctx.scale(1, 0.32)
          ctx.strokeStyle = k > 0.65 ? '#ffd166' : '#ff4d7a'
          ctx.lineWidth = 2
          ctx.globalAlpha = 0.35 + k * 0.6
          const mr = lerp(18, 9, k)
          ctx.beginPath(); ctx.arc(0, 0, mr, 0, TAU); ctx.stroke()
          ctx.restore()
        }

        // Motion trail streak while plummeting
        if (h.swordState === 'fall') {
          ctx.save()
          ctx.globalCompositeOperation = 'lighter'
          const trailLen = clamp(h.fallVy * 0.075, 52, 260)
          const gr = ctx.createLinearGradient(h.sx, dy - trailLen, h.sx, dy + len)
          gr.addColorStop(0, 'rgba(255,42,85,0)')
          gr.addColorStop(0.55, 'rgba(255,70,120,0.42)')
          gr.addColorStop(1, 'rgba(255,230,240,0.85)')
          ctx.fillStyle = gr
          ctx.beginPath()
          ctx.moveTo(h.sx - 2, dy - trailLen)
          ctx.lineTo(h.sx + 2, dy - trailLen)
          ctx.lineTo(h.sx + 7, dy + len * 0.85)
          ctx.lineTo(h.sx - 7, dy + len * 0.85)
          ctx.closePath()
          ctx.fill()
          ctx.restore()
        }

        // Draw the ornate gothic sword scaled by orbital depth
        const bob = h.swordState === 'orbit' ? Math.sin(g.time * 4.2 + h.idx * 0.7 + h.ringIdx * 2.1) * 3 : 0
        const jitterX = h.swordState === 'lock' ? Math.sin(g.time * 75 + h.idx * 13) * 1.4 : 0
        const dropIn = (1 - easeOut(spawnK)) * -22
        ctx.save()
        ctx.translate(h.sx + jitterX, dy + bob + dropIn)
        ctx.scale(depthScale, depthScale)
        drawSword(ctx, 0, 0, 0, len, alpha, !h.landed)
        ctx.restore()
      },
    })
    return h
  }
  afterimage(e, color, life, opt = {}) {
    const isShig = e.spec.id === 'shigure'
    const isVerm = e.spec.id === 'vermilla'
    this.afterimages.push({
      spec: e.spec, pose: { ...e.pose }, x: e.x, y: e.y, dir: e.dir,
      life: life * 1.25, max: life * 1.25, color,
      color2: opt.color2 || (isShig ? '#8a3dff' : isVerm ? '#ff1e4a' : '#8a0c2e'),
      stretch: opt.stretch ?? 1,
      alphaScale: opt.alphaScale ?? 1,
      electric: opt.electric ?? isShig,
      eyeGlint: opt.eyeGlint ?? true,
      seed: Math.random() * 999,
    })
    if (this.afterimages.length > 90) this.afterimages.shift()
  }
  ghostAlong(boss, L, color = '#7fe8ff') {
    const isShig = boss.spec.id === 'shigure'
    // Non-uniform anime S-curve spacing ("緩→急→緩"): tight cluster at start/end + wide stretched speed void in middle!
    const stops = buildEasedTrailStops(6, 'easeInOut')
    for (const st of stops) {
      const k = lerp(0.24, 0.78, st.pos)
      const pose = { ...boss.pose, sprite: 'dash' }
      const life = 0.48 * st.lifeScale
      this.afterimages.push({
        spec: boss.spec, pose, x: lerp(L.x1, L.x2, k), y: lerp(L.y1, L.y2, k) + 50,
        dir: L.x2 > L.x1 ? 1 : -1, life, max: life, color,
        color2: isShig ? '#8a3dff' : '#d6234a',
        stretch: st.stretch, alphaScale: st.alphaScale,
        electric: isShig, eyeGlint: true, seed: Math.random() * 999,
      })
    }
  }
  particle(p) {
    if (this.particles.length > 700) this.particles.shift()
    this.particles.push({ vx: 0, vy: 0, g: 0, drag: 0, rot: 0, vr: 0, size: 4, ...p, max: p.life })
  }
  spark(x, y, vx, vy, color, life = 0.35) { this.particle({ type: 'spark', x, y, vx, vy, color, life, drag: 3.4 }) }
  dust(x, y, dir = 0) { this.vfx.spawnDustPuff(x, y, dir, 3) }
  petal(x, y, vx, vy, life = 2) { this.particle({ type: 'petal', x, y, vx, vy, g: 60, drag: 1.2, rot: rand(0, 6), vr: rand(-8, 8), size: rand(3, 5), life, color: '#ffb7d0' }) }
  shard(x, y, vx, vy, size, life = 1) { this.particle({ type: 'shard', x, y, vx, vy, g: 700, rot: rand(0, 6), vr: rand(-10, 10), size, life, seed: Math.random() }) }
  shards(x, y, n, sp) { for (let i = 0; i < n; i++) { const a = rand(0, TAU), s = rand(0.3, 1) * sp; this.shard(x, y, Math.cos(a) * s, Math.sin(a) * s - 100, rand(5, 14), rand(0.6, 1.1)) } }
  ring(x, y, r0, r1, color, life) {
    const sec = color === '#ffd166' ? '#ff2a55' : color === '#7fe8ff' ? '#7a3dff' : '#8a0e32'
    this.vfx.spawnShockRing(x, y, { r0, r1, dur: life, primary: color, secondary: sec, thickness: Math.max(7, (r1 - r0) * 0.08) })
  }
  star(x, y, color) { this.particle({ type: 'star', x, y, color, life: 0.3, size: 40 }) }
  glint(x, y) { this.particle({ type: 'star', x: x + rand(-4, 4), y: y + rand(-4, 4), color: '#ffffff', life: 0.35, size: 26 }) }
  sakuraBurst(x, y, n) { for (let i = 0; i < n; i++) this.petal(x, y, rand(-380, 380), rand(-420, 120), rand(0.8, 1.6)) }
  batBurst(x, y) {
    for (let i = 0; i < 5; i++) this.particle({ type: 'bat', x, y, vx: rand(-200, 200), vy: rand(60, 200), life: 0.5, size: rand(6, 10), rot: 0, drag: 2 })
    this.vfx.spawnShockRing(x, y + 18, { r0: 8, r1: 56, dur: 0.28, ground: true, primary: '#ff3466', secondary: '#7a0e32', thickness: 7 })
  }
  slashFx(p) {
    const d = p.dir
    const k = p.attackKind
    const pal = { core: '#ffffff', primary: '#ff3466', secondary: '#8a0e32', dark: '#18030c' }
    if (k === 3) {
      this.vfx.spawnPierceCone(p.x + d * 22, p.y - 68, d, { len: 185, dur: 0.26, primary: '#ff3466', secondary: '#8a0e32' })
      this.vfx.spawnSlashResidue(p.x + d * 14, p.y - 68, p.x + d * 180, p.y - 68, { width: 9, dur: 0.52, primary: '#ff5a88', secondary: '#b3123d', electric: false })
      this.camera.punch(d * 55, 0, d * 0.007)
    } else {
      const a0 = k === 1 ? -2.05 : k === 2 ? 1.35 : -2.6
      const a1 = k === 1 ? 1.3 : k === 2 ? -1.9 : 2.65
      this.vfx.spawnSlashSmear({ follow: p, ox: d * 18, oy: -66, dir: d, radius: k === 4 ? 102 : 96, a0, a1, dur: 0.24, palette: pal })
      for (let i = 0; i < 6; i++) {
        const a = rand(-1.4, 1.4)
        this.spark(p.x + d * Math.cos(a) * 65, p.y - 66 + Math.sin(a) * 65, d * rand(140, 420), rand(-200, 120), i % 2 ? '#ffffff' : '#ff4d7a', 0.25)
      }
    }
  }
  shake(a) {
    this.shakeAmt = Math.max(this.shakeAmt, a)
    this.camera.addTrauma(a * 0.068)
  }
  flashScreen(color, a) { this.flash = { color, a } }
  skill(key, big = false) { this.skillBanner = { key, t: 0, big } }
  say(key) { this.sayLine = { key, t: 0 } }
  text(x, y, str, color, size = 22, life = 0.8, opt = {}) {
    this.texts.push({
      x, y, str, color, size, life, max: life,
      vx: opt.vx ?? rand(-32, 32),
      vy: opt.vy ?? -115,
      g: opt.g ?? 220,
      pop: opt.pop ?? 1.55,
      crit: !!opt.crit,
    })
  }

  // ---------- combat ----------
  playerHitCheck(p, box) {
    const b = this.boss
    if (!b || b.dead || !b.visible || b.intangible) return
    if (p.hitSet.has(b)) return
    if (!rectRect(box, b.box())) return
    p.hitSet.add(b)
    const dmg = p.attackDamage()
    if (b.damage(dmg)) {
      const heavy = p.attackKind === 3
      const crit = b.stagger > 0 || heavy
      const dealt = Math.round(dmg * (b.stagger > 0 ? 1.5 : 1))
      const hx = (Math.max(box.x, b.box().x) + Math.min(box.x + box.w, b.box().x + b.box().w)) / 2
      const hy = clamp(p.y - 62, b.box().y + 12, b.box().y + b.box().h - 12)
      // Swing vector angle for oriented anime hit-cross!
      const hitAng = p.attackKind === 1 ? (p.dir > 0 ? 0.52 : Math.PI - 0.52)
        : p.attackKind === 2 ? (p.dir > 0 ? -0.45 : Math.PI + 0.45)
        : p.attackKind === 3 ? (p.dir > 0 ? 0 : Math.PI)
        : (p.dir > 0 ? 0.78 : Math.PI - 0.78)

      // Layer 1: Attack Feedback + Boss Hit Reaction (hitstop, directional hit burst, recoil spring, squash, debris!)
      this.hitstop = Math.max(this.hitstop, heavy ? 0.088 : p.attackKind === 4 ? 0.052 : 0.04)
      this.sound.play('hit', { pitch: heavy ? 0.85 : 0.96 + p.combo * 0.07 })
      b.kickRecoil(p.dir * (heavy ? 240 : 145), heavy ? -65 : -30, p.dir * (heavy ? 0.24 : 0.14), heavy ? 0.82 : 0.89, heavy ? 1.16 : 1.09)
      p.kickRecoil(-p.dir * (heavy ? 70 : 32), 0, -p.dir * 0.05, 0.94, 1.05)

      this.vfx.spawnHitBurst(hx, hy, hitAng, {
        heavy,
        size: heavy ? 136 : 86,
        primary: crit ? '#ffd166' : '#ff3466',
        secondary: crit ? '#ff2a55' : '#8a0e32',
      })
      for (let i = 0; i < (heavy ? 14 : 8); i++) {
        this.spark(hx, hy, p.dir * rand(180, 620) + rand(-140, 140), rand(-340, 180), i % 2 ? '#ffd0dc' : (crit ? '#ffd166' : '#ff3466'), 0.3)
      }
      // Boss-themed impact debris!
      if (b instanceof Shigure) {
        for (let i = 0; i < (heavy ? 7 : 3); i++) this.petal(hx, hy, p.dir * rand(120, 360), rand(-260, -40), rand(0.6, 1.1))
      } else {
        for (let i = 0; i < (heavy ? 6 : 2); i++) this.shard(hx, hy, p.dir * rand(120, 340), rand(-240, -40), rand(5, 11), rand(0.45, 0.85))
      }

      // Layer 2 & 3: Directional Camera Punch + Trauma + Zoom Punch + UI Feedback (Boss Bar Shake/Flash + Combo Counter!)
      this.shake(heavy ? 7.5 : 3.6)
      this.camera.punch(p.dir * (heavy ? 135 : 58), heavy ? -22 : 12, p.dir * (heavy ? 0.016 : 0.006))
      if (heavy) {
        this.camera.addZoomPunch(0.048, p.dir * 0.012)
        this.vfx.spawnImpactFrame(hx, hy, { color: '#ff2a55', accent: '#ffffff', dim: 0.34, dur: 0.14 })
      }
      this.hud.bShake = Math.max(this.hud.bShake, heavy ? 10 : 5)
      this.hud.bHitFlash = 1.0
      this.hud.comboCount++
      this.hud.comboDmg += dealt
      this.hud.comboT = 2.6
      this.hud.comboPop = 1.0

      this.text(hx + rand(-12, 12), hy - 22, String(dealt), crit ? '#ffd166' : '#ffffff', crit ? 30 : 22, 0.78, {
        vx: p.dir * rand(45, 110), vy: -145, g: 310, pop: crit ? 1.85 : 1.45, crit,
      })
      // a little vampiric drain
      p.hp = Math.min(p.maxHp, p.hp + 0.5)
    }
  }
  hurtPlayer(h) {
    const p = this.player
    if (p.dead || h.harmless) return
    if (p.iframes > 0 || p.parryIframes > 0 || p.dashIF > 0) return
    h.hitDone = true
    const src = h.shape === 'line' ? { x: (h.x1 + h.x2) / 2 } : h.shape === 'circle' ? { x: h.x } : h.shape === 'arc' ? { x: h.cx } : h.shape === 'rect' ? { x: h.x + h.w / 2 } : { x: W / 2 }
    const from = h.owner ? h.owner.x : src.x
    const pushDir = p.x >= from ? 1 : -1
    if (p.canParry(h)) return this.parry(h)
    if (p.parryShield > 0 && !h.unblockable) return this.shieldBlock(h, pushDir)
    if (p.guarding && !h.unblockable) {
      // Fair Guard Damage Cap: strictly cap chip damage <= 3 per hit, and cut consecutive multi-hit barrage chip to 0!
      const GUARD_DMG_CAP = 3
      const rawChip = Math.min(GUARD_DMG_CAP, Math.max(1, Math.round(h.dmg * 0.1)))
      const chip = p.guardComboT > 0 ? 0 : rawChip
      if (chip > 0) {
        // Non-lethal guard chip when above 1 HP so holding guard never unfairly kills you!
        const nextHp = p.hp > 1 ? Math.max(1, p.hp - chip) : p.hp - chip
        const actualChip = Math.max(0, p.hp - nextHp)
        p.hp = nextHp
        p.hpHold = 0.24
        this.stats.damage += actualChip
      }
      p.guardComboT = 0.52
      p.vx = pushDir * 215
      p.guardFlash = 0.2
      p.kickRecoil(pushDir * 135, 0, -pushDir * 0.12, 0.86, 1.12)
      const gx = p.x + p.dir * 28, gy = p.y - 68
      this.vfx.spawnGuardBlock(gx, gy, p.dir, false)
      this.hitstop = Math.max(this.hitstop, 0.045)
      this.sound.play('guard')
      this.shake(3.4)
      this.camera.punch(pushDir * 95, 0, pushDir * 0.009)
      this.hud.pGuardFlash = 1.0
      this.hud.pShake = Math.max(this.hud.pShake, 5)
      this.hud.guardVignette = 0.75
      const gLabel = chip > 0 ? `${this.env.t('guardTxt')} -${chip}` : this.env.t('guardTxt')
      this.text(p.x, p.y - 118, gLabel, '#9fe8ff', 19, 0.62, { vx: pushDir * 35, vy: -95, g: 140, pop: 1.4 })
      p.iframes = 0.36
      if (h.proj) h.dead = true
      if (p.hp <= 0) this.killPlayer()
      return
    }
    const guardBroken = !!h.unblockable && (p.guarding || p.parryShield > 0)
    if (guardBroken) {
      p.guarding = false
      p.parryAge = 99
      p.parryT = 0
      p.parryShield = 0
      p.parryIframes = 0
      this.sound.play('glass')
      this.shards(p.x + p.dir * 20, p.y - 68, 12, 260)
      this.text(p.x, p.y - 150, this.env.t('guardBreakTxt'), '#ffd166', 22, 0.85, { vx: 0, vy: -120, g: 160, pop: 1.65, crit: true })
    }
    p.hp -= h.dmg
    p.hpHold = 0.32
    this.stats.damage += h.dmg
    p.iframes = 1.0
    p.hurtT = 0.32
    p.attackT = -1
    p.dashT = 0
    p.vx = pushDir * 360
    p.vy = -355
    p.onGround = false
    p.flash = 0.14
    p.kickRecoil(pushDir * 180, -90, -pushDir * 0.26, 0.8, 1.18)
    if (h.proj) h.dead = true
    this.sound.play('hurt')
    this.hitstop = 0.082
    this.shake(9.5)
    this.camera.punch(pushDir * 165, -45, pushDir * 0.022)
    this.camera.addZoomPunch(-0.025, pushDir * 0.01)
    this.vfx.spawnHitBurst(p.x, p.y - 62, pushDir > 0 ? 0.25 : Math.PI - 0.25, {
      heavy: h.dmg >= 16, size: 112, primary: '#ff1638', secondary: '#7a061c',
    })
    this.flashScreen('#ff0030', 0.22)
    this.hud.pHurtFlash = 1.0
    this.hud.pShake = 11
    this.hud.dmgVignette = 1.0
    this.hud.comboCount = 0
    this.text(p.x, p.y - 118, `-${Math.round(h.dmg)}`, '#ff4d6d', 26, 0.78, { vx: pushDir * 55, vy: -140, g: 280, pop: 1.7 })
    for (let i = 0; i < 14; i++) this.particle({ type: 'blood', x: p.x, y: p.y - 54, vx: pushDir * rand(80, 380) + rand(-120, 120), vy: rand(-380, -30), g: 880, life: 0.56, size: rand(3, 6) })
    if (p.hp <= 0) this.killPlayer()
  }
  // after a parry: the crimson shield blocks every hit with no damage and no knockback
  shieldBlock(h, pushDir) {
    const p = this.player
    p.parryIframes = 0.12
    if (h.proj) h.dead = true
    const gx = p.x + pushDir * -26, gy = p.y - 68
    this.vfx.spawnGuardBlock(gx, gy, -pushDir, true)
    for (let i = 0; i < 10; i++) this.spark(gx, gy, rand(-420, 420), rand(-420, 200), i % 2 ? '#ffd166' : '#ff6b8a', 0.32)
    this.hitstop = Math.max(this.hitstop, 0.03)
    this.shake(2.5)
    if (this.time - (this.lastShieldSfx || -1) > 0.08) { this.sound.play('guard'); this.lastShieldSfx = this.time }
    this.text(p.x, p.y - 118, this.env.t('shieldTxt'), '#ffd166', 18, 0.5, { vx: 0, vy: -100, g: 120, pop: 1.3 })
  }
  parry(h) {
    const p = this.player
    this.stats.parries++
    p.parryShield = PARRY_SHIELD
    p.parryIframes = 0.45
    p.parryT = 0
    p.parryAge = 99
    p.parryCue = 0
    p.guardComboT = 0.55
    p.hp = Math.min(p.maxHp, p.hp + 3)
    p.kickRecoil(-p.dir * 75, 0, p.dir * 0.1, 1.12, 0.92)
    this.sound.play('parry')
    this.hitstop = 0.145
    this.slowT = 0.36
    this.shake(8)
    const x = p.x + p.dir * 28, y = p.y - 68
    this.camera.focusMoment(x, y, 1.17, 0.42)
    this.camera.punch(p.dir * 165, -35, p.dir * 0.026)
    this.camera.addZoomPunch(0.085, p.dir * 0.018)
    this.hud.pGuardFlash = 1.0
    this.hud.parryVignette = 1.0
    this.flashScreen('#ffffff', 0.3)
    this.vfx.spawnGuardBlock(x, y, p.dir, true)
    this.vfx.spawnImpactFrame(x, y, { color: '#ffd166', accent: '#ffffff', dim: 0.62, dur: 0.28 })
    this.vfx.spawnLightningStrike(x, y, x + p.dir * 190, y - 90, {
      leaderDur: 0.01, mainDur: 0.22, dur: 0.55, width: 5, jitter: 0.2, branches: 3,
      core: '#ffffff', primary: '#ffd166', secondary: '#ff2a55', groundImpact: false,
    })
    this.star(x, y, '#ffd166')
    for (let i = 0; i < 24; i++) this.spark(x, y, rand(-680, 680), rand(-640, 320), i % 3 ? '#ffd166' : '#ffffff', 0.45)
    this.text(p.x, p.y - 126, this.env.t('parry'), '#ffd166', 36, 0.95, { vx: 0, vy: -120, g: 130, pop: 2.0, crit: true })
    const b = this.boss
    if ((h.melee || h.rush) && b && !b.dead) {
      if (h.rush) {
        const pos = h.getStunPos ? h.getStunPos() : { x: b.x, y: b.y }
        b.staggerFor(1.0, { inPlace: true, x: pos.x, y: pos.y })
        b.kickRecoil(p.dir * 130, -35, p.dir * 0.24, 0.82, 1.16)
        this.sound.play('bigHit')
        this.vfx.spawnShockRing(b.x, b.y - 76, { r0: 14, r1: 145, dur: 0.36, primary: '#ffd166', secondary: '#ff2a55', thickness: 11 })
        if (b instanceof Shigure) this.sakuraBurst(b.x, b.y - 70, 22)
        else this.shards(b.x, b.y - 80, 18, 280)
        this.text(b.x, b.y - b.spec.renderH - 12, this.env.t('stunTxt'), '#ffd166', 28, 1.05, { vx: 0, vy: -85, g: 80, pop: 1.8, crit: true })
      } else {
        b.staggerFor(0.65)
        b.kickRecoil(p.dir * 260, -70, p.dir * 0.28, 0.8, 1.18)
      }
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
    this.shake(15)
    this.camera.focusMoment(b.x, b.y - 100, 1.18, 1.6)
    this.camera.addZoomPunch(0.09, 0.024)
    this.vfx.spawnImpactFrame(b.x, b.y - 90, { color: b instanceof Shigure ? '#7fe8ff' : '#ff2a55', accent: '#ffffff', dim: 0.7, dur: 0.45 })
    this.flashScreen('#ffffff', 0.8)
    this.sound.stopMusic(0.8)
    this.sound.play('bossDown')
    if (b instanceof Vermilla) { this.mirrors = []; this.mirrorDark = 0; this.mirrorDarkTarget = 0; this.ult = null; this.magicCircle = null; this.eclipseBell = null; this.sound.play('shatter') }
    this.zangetsu = null
    for (const h of this.hazards) h.dead = true
    b.whip = null
    for (let i = 0; i < 50; i++) {
      if (b instanceof Shigure) this.petal(b.x, b.y - 60, rand(-500, 500), rand(-600, 100), rand(1, 2.4))
      else this.shard(b.x, b.y - 70, rand(-500, 500), rand(-600, 100), rand(6, 18), rand(1, 2))
    }
  }

  // ---------- update ----------
  update(rawDt, inp) {
    const wideSpectacle = !!(this.ult || this.eclipseBell || this.magicCircle || this.zangetsu || (this.boss && this.boss.anim === 'air'))
    this.camera.update(rawDt, rawDt, {
      player: this.player,
      boss: this.boss,
      wideSpectacle,
      practice: this.mode === 'practice',
    })
    // HUD juice decays smoothly in real-time (even across hitstop!)
    const hd = this.hud
    hd.pShake = Math.max(0, hd.pShake - rawDt * 38)
    hd.bShake = Math.max(0, hd.bShake - rawDt * 38)
    hd.pHurtFlash = Math.max(0, hd.pHurtFlash - rawDt * 3.8)
    hd.pGuardFlash = Math.max(0, hd.pGuardFlash - rawDt * 4.2)
    hd.bHitFlash = Math.max(0, hd.bHitFlash - rawDt * 5.5)
    hd.dmgVignette = Math.max(0, hd.dmgVignette - rawDt * 2.2)
    hd.parryVignette = Math.max(0, hd.parryVignette - rawDt * 2.6)
    hd.guardVignette = Math.max(0, hd.guardVignette - rawDt * 3.8)
    hd.comboPop = Math.max(0, hd.comboPop - rawDt * 5.2)
    if (hd.comboT > 0) {
      hd.comboT -= rawDt
      if (hd.comboT <= 0) { hd.comboCount = 0; hd.comboDmg = 0 }
    }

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
      if (this.stateT > 2.4) { this.state = 'fight'; this.stateT = 0; if (b) b.active = true }
    } else if (this.state === 'practice') {
      this.fade = Math.max(0, this.fade - rawDt * 2.4)
    }
    p.update(dt, inp)
    if (this.mode === 'practice') {
      p.hp = p.maxHp; p.hpShown = p.maxHp
      if (Math.abs(p.vx) > 40) this.practiceTried.move = true
      if (p.jumps >= 2) this.practiceTried.jump = true
      if (p.dashT > 0) this.practiceTried.dash = true
      if (p.attackKind === 3) this.practiceTried.attack = true
      if (p.guarding) this.practiceTried.guard = true
      for (const pt of this.portals) {
        const near = Math.abs(p.x - pt.x) < 140
        pt.hover = lerp(pt.hover, near ? 1 : 0, Math.min(1, dt * 10))
      }
    }
    if (b) {
      b.update(dt)
      if (b.stagger <= 0 && !b.dead && b.anim === 'idle' && !b.routine) b.face()
    }

    // hazards
    const box = p.box()
    const canCue = !p.dead && p.iframes <= 0 && p.parryIframes <= 0 && p.dashIF <= 0 && this.mode !== 'practice'
    for (const h of this.hazards) {
      const prevX = h.x, prevY = h.y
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
            this.sound.play('hit', { pitch: 0.82 })
            this.hitstop = Math.max(this.hitstop, 0.085)
            b.kickRecoil((h.vx >= 0 ? 1 : -1) * 230, -60, (h.vx >= 0 ? 1 : -1) * 0.22, 0.82, 1.15)
            this.vfx.spawnHitBurst(h.x, h.y, Math.atan2(h.vy, h.vx), { heavy: true, size: 132, primary: '#ffd166', secondary: '#ff2a55' })
            this.camera.punch((h.vx >= 0 ? 1 : -1) * 140, -25, 0.014)
            this.hud.bShake = 10; this.hud.bHitFlash = 1
            this.hud.comboCount++; this.hud.comboDmg += 22; this.hud.comboT = 2.6; this.hud.comboPop = 1
            this.text(h.x, h.y - 24, '22', '#ffd166', 30, 0.85, { vy: -150, g: 280, pop: 1.85, crit: true })
          }
        }
        continue
      }
      // Predictive Just-Guard cue: flash Noctia red ~0.22s right before impact!
      if (canCue && !h._cued && h.dmg > 0 && !h.hitDone && !h.harmless && !h.unparryable) {
        let imminent = false
        if (!activeNow) {
          const rem = h.warn - h.t
          if (rem > 0 && rem <= 0.22) {
            if (h.shape === 'screen') imminent = true
            else if (h.shape === 'line') imminent = lineRect(h.x1, h.y1, h.x2, h.y2, h.w + 22, box)
            else if (h.shape === 'rect' && h.sx == null) imminent = rectRect(h, box)
            else if (h.shape === 'arc') imminent = arcRect(h.cx, h.cy, h.r, h.a0, h.a1, box)
          }
        } else if (dt > 0.0001 && !hazardHits(h, box)) {
          if (h.shape === 'arc' && h.startAng != null && h.endAng != null && h.dur > 0) {
            const angSp = (h.endAng - h.startAng) / h.dur
            const span = h.bladeSpan || 0.62
            const dir = h.arcDir || 1
            const aMin = h.aMin ?? (-Math.PI - 0.12)
            const aMax = h.aMax ?? 0.12
            for (const lt of [0.06, 0.12, 0.18, 0.23]) {
              const pBox = { x: box.x + p.vx * lt * 0.4, y: box.y + p.vy * lt * 0.4, w: box.w, h: box.h }
              const fh = (h.headAng ?? h.startAng) + angSp * lt
              const ft = fh - dir * span
              const fa0 = clamp(Math.min(fh, ft), aMin, aMax)
              const fa1 = clamp(Math.max(fh, ft), aMin, aMax)
              if (arcRect(h.cx, h.cy, h.r, fa0, fa1, pBox)) { imminent = true; break }
            }
          } else {
            const mvx = h.vx || (prevX != null && h.x != null ? (h.x - prevX) / dt : 0)
            const mvy = h.vy || h.fallVy || (prevY != null && h.y != null ? (h.y - prevY) / dt : 0)
            if (Math.hypot(mvx, mvy) > 60) {
              for (const lt of [0.06, 0.12, 0.18, 0.23]) {
                const pBox = { x: box.x + p.vx * lt * 0.4, y: box.y + p.vy * lt * 0.4, w: box.w, h: box.h }
                if (h.shape === 'circle') {
                  if (circleRect(h.x + mvx * lt, h.y + mvy * lt, h.r + 4, pBox)) { imminent = true; break }
                } else if (h.shape === 'rect') {
                  if (rectRect({ x: h.x + mvx * lt, y: h.y + mvy * lt, w: h.w, h: h.h }, pBox)) { imminent = true; break }
                }
              }
            }
          }
        }
        if (imminent) {
          h._cued = true
          p.parryCue = 0.19
        }
      }
      if (activeNow && h.dmg > 0 && !h.hitDone && hazardHits(h, box)) this.hurtPlayer(h)
    }
    this.hazards = this.hazards.filter((h) => !h.dead)

    // afterimages
    for (const a of this.afterimages) a.life -= dt
    this.afterimages = this.afterimages.filter((a) => a.life > 0)
    // maneki-vfx engine update
    this.vfx.update(dt)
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
    for (const tx of this.texts) {
      tx.life -= rawDt
      tx.x += (tx.vx || 0) * rawDt
      tx.vy += (tx.g || 0) * rawDt
      tx.y += tx.vy * rawDt
      tx.vx = (tx.vx || 0) * Math.max(0, 1 - 3.5 * rawDt)
    }
    this.texts = this.texts.filter((t) => t.life > 0)

    // ambience
    this.ambientT = (this.ambientT || 0) - dt
    if (this.ambientT <= 0) {
      this.ambientT = this.stage <= 0 ? 0.09 : 0.15
      if (this.stage <= 0) this.particle({ type: 'petal', x: rand(-50, W), y: -10, vx: rand(20, 90), vy: rand(40, 90), g: 0, rot: rand(0, 6), vr: rand(-3, 3), size: rand(2.5, 4.5), life: 9, color: '#ffc4da' })
      else this.particle({ type: 'mote', x: rand(0, W), y: GROUND + rand(-10, 30), vx: rand(-10, 10), vy: rand(-40, -15), life: 5, size: rand(1, 2.4), color: '#ffcf8a' })
    }

    if (this.banner) this.banner.t += rawDt
    if (this.cutinData) { this.cutinData.t += rawDt; if (this.cutinData.t >= this.cutinData.dur) this.cutinData = null }
    if (this.skillBanner) { this.skillBanner.t += rawDt; if (this.skillBanner.t > 1.8) this.skillBanner = null }
    if (this.sayLine) { this.sayLine.t += rawDt; if (this.sayLine.t > 2.4) this.sayLine = null }
    if (this.magicCircle) {
      const mc = this.magicCircle
      mc.t += dt
      const dtgt = mc.darkTarget || 0
      if (dtgt > mc.dark) mc.dark = Math.min(dtgt, mc.dark + dt * 1.4)
      else if (dtgt < mc.dark) mc.dark = Math.max(dtgt, mc.dark - dt * 1.8)
      if (mc.rings) {
        for (const ring of mc.rings) {
          ring.flash = Math.max(0, ring.flash - dt * 2.2)
          if (ring.state !== 'hidden') {
            ring.appear = Math.min(1, ring.appear + dt * 4.5)
          }
          if (ring.state === 'forming' || ring.state === 'ready') {
            ring.rot += ring.omega * dt
          } else if (ring.state === 'locked' && ring.targetRot != null) {
            ring.rot = lerp(ring.rot, ring.targetRot, Math.min(1, dt * 22))
          } else if (ring.state === 'fired') {
            ring.expand += dt * 0.42
            ring.fade = Math.max(0, ring.fade - dt * 2.5)
          }
        }
      }
    }
    for (const m of this.mirrors) m.appear = Math.min(1, m.appear + dt * 3)
    if (this.mirrorDarkTarget > this.mirrorDark) {
      this.mirrorDark = Math.min(this.mirrorDarkTarget, this.mirrorDark + dt * 2.2)
    } else if (this.mirrorDarkTarget < this.mirrorDark) {
      this.mirrorDark = Math.max(this.mirrorDarkTarget, this.mirrorDark - dt * 2.4)
    }
    if (this.eclipseBell) {
      const eb = this.eclipseBell
      eb.t += dt
      eb.tollFlash = Math.max(0, eb.tollFlash - dt * 1.9)
      eb.vib = Math.max(0, eb.vib - dt * 1.55)
      eb.beamT = Math.max(0, eb.beamT - dt * 2.1)
      // Heavy cathedral bell pendulum physics when not being hoisted in windup
      if (eb.targetAngle == null) {
        const accel = -52 * eb.angle - 3.6 * eb.angVel
        eb.angVel += accel * dt
        eb.angle = clamp(eb.angle + eb.angVel * dt, -0.58, 0.58)
      }
      // Expanding sonic resonance rings
      for (const r of eb.rings) {
        r.life -= dt
        const u = 1 - clamp(r.life / r.max, 0, 1)
        r.r = lerp(r.r, r.maxR, Math.min(1, dt * (5.5 + u * 3)))
      }
      eb.rings = eb.rings.filter((r) => r.life > 0)
      // Floating golden & crimson eclipse embers
      for (const m of eb.motes) {
        m.life -= dt
        m.x += m.vx * dt
        m.y += m.vy * dt
        m.vx *= Math.pow(0.25, dt)
        m.vy *= Math.pow(0.35, dt)
      }
      eb.motes = eb.motes.filter((m) => m.life > 0)
    }
    if (this.ult) {
      this.ult.t += dt
      for (const pn of this.ult.panels) {
        if (pn.flash > 0) pn.flash = Math.max(0, pn.flash - dt * 2.6)
      }
      if (this.ult.standingMirrors) {
        for (const sm of this.ult.standingMirrors) {
          if (sm.flash > 0) sm.flash = Math.max(0, sm.flash - dt * 2.6)
        }
      }
    }
    if (this.zangetsu) {
      const z = this.zangetsu
      z.t += dt
      for (const s of z.moonShards) {
        s.life -= dt
        s.vy += 420 * dt
        s.x += s.vx * dt
        s.y += s.vy * dt
        s.rot += s.vr * dt
      }
      z.moonShards = z.moonShards.filter((s) => s.life > 0 && s.y < H + 40)
    }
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
    // Layer 0 (Far Parallax 0.42x): Subtle camera perspective & depth on background illustration (overscanned, zero black edges!)
    ctx.save()
    this.camera.applyParallax(ctx, 0.42)
    ctx.drawImage(this.bgs[this.stage < 0 ? 0 : this.stage], -120, -78, W + 240, H + 156)
    ctx.restore()

    // Layer 1 (Mid Parallax 0.72x): Shrine mist / stained-glass god rays shift gently with depth!
    ctx.save()
    this.camera.applyParallax(ctx, 0.72)
    this.drawAmbience(ctx)
    ctx.restore()

    // Layer 2 (Main Arena World Camera): Dynamic framing, close-clash zoom, directional spring punch, trauma shake & micro-tilt!
    ctx.save()
    this.camera.applyWorld(ctx)
    if (this.mode === 'practice') this.drawPortals(ctx)
    // Atmospheric darkening during Vermilla's Mirror Step so her glowing gothic mirrors shine out of the dark
    if (this.mirrorDark > 0.005) {
      ctx.fillStyle = `rgba(4,1,10,${this.mirrorDark})`
      ctx.fillRect(-200, -160, W + 400, H + 320)
    }
    // mirrors
    const mirrorLum = clamp((this.mirrorDark || 0) * 1.45, 0, 1)
    for (const m of this.mirrors) {
      ctx.globalAlpha = m.appear
      drawMirror(ctx, m.x, m.y, 74, 120, m.glow, this.time, 0, mirrorLum, { seed: m.x * 0.013 })
      ctx.globalAlpha = 1
    }
    if (this.magicCircle) this.drawMagicCircle(ctx, this.magicCircle, 'back')
    if (this.eclipseBell) this.drawCenterBell(ctx, this.eclipseBell)
    if (this.stage <= 0 && !this.zangetsu) this.drawShrineMoon(ctx, 945, 118, 64, 0.78)
    if (this.zangetsu) this.drawZangetsu(ctx, 'back')
    if (this.ult) this.drawUlt(ctx, 'back')
    // ground scorch decals, ground perspective shock rings, & crescent wind-kick dust puffs
    this.vfx.drawGround(ctx)
    // shadows
    this.drawShadow(ctx, this.player.x, this.player.y, 26)
    if (this.boss && this.boss.visible && !this.boss.dead) this.drawShadow(ctx, this.boss.x, this.boss.y, 34)
    // telegraphs & back-half orbital blades (behind Vermilla)
    const backTelegraphs = []
    const frontTelegraphs = []
    for (const h of this.hazards) {
      if (!h.draw || h.t >= h.warn) continue
      if (h.layer === 'front') frontTelegraphs.push(h)
      else backTelegraphs.push(h)
    }
    if (backTelegraphs.length > 1 && this.magicCircle) backTelegraphs.sort((a, b) => (a.sy ?? a.y ?? 0) - (b.sy ?? b.y ?? 0))
    for (const h of backTelegraphs) h.draw(h, ctx, this)
    // stylish chromatic-split velocity-stretched eased phantoms ("緩急＋幻影のかっこよさ"!)
    for (const a of this.afterimages) drawPhantom(ctx, a, this.time)
    if (this.boss) this.boss.drawSelf(ctx)
    // front-half horizontal magic rings & front-half orbital blades (in front of Vermilla!)
    if (this.magicCircle) this.drawMagicCircle(ctx, this.magicCircle, 'front')
    if (frontTelegraphs.length > 1) frontTelegraphs.sort((a, b) => (a.sy ?? a.y ?? 0) - (b.sy ?? b.y ?? 0))
    for (const h of frontTelegraphs) h.draw(h, ctx, this)
    this.player.draw(ctx)
    for (const h of this.hazards) if (h.draw && h.t >= h.warn) h.draw(h, ctx, this)
    this.vfx.drawForeground(ctx)
    this.drawParticles(ctx)
    if (this.zangetsu) this.drawZangetsu(ctx, 'front')
    if (this.ult) this.drawUlt(ctx, 'front')
    // Pop-in floating anime damage numbers & callouts
    for (const t of this.texts) {
      const age = t.max - t.life
      const popT = clamp(age / 0.12, 0, 1)
      const sc = lerp(t.pop || 1.5, 1.0, easeOut(popT))
      ctx.save()
      ctx.translate(t.x, t.y)
      ctx.scale(sc, sc)
      ctx.globalAlpha = clamp((t.life / t.max) * 2.4, 0, 1)
      ctx.font = font(t.size, 900)
      ctx.textAlign = 'center'
      ctx.lineWidth = t.crit ? 5 : 4
      ctx.strokeStyle = 'rgba(8,3,14,0.92)'
      ctx.strokeText(t.str, 0, 0)
      if (t.crit) {
        ctx.shadowColor = '#ff2a55'
        ctx.shadowBlur = 12
      }
      ctx.fillStyle = t.color
      ctx.fillText(t.str, 0, 0)
      ctx.restore()
    }
    ctx.globalAlpha = 1
    ctx.restore()

    // Layer 3 (Screen Space): Impact frames, speed lines, hit/guard/parry vignettes, cut-ins & juicy HUD!
    this.vfx.drawScreen(ctx)
    this.drawVignettes(ctx)
    if (this.cutinData) this.drawCutin(ctx, this.cutinData)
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
  drawVignettes(ctx) {
    const hd = this.hud
    const drawEdge = (col, alpha) => {
      if (alpha <= 0.01) return
      ctx.save()
      const gr = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.28, W * 0.5, H * 0.5, W * 0.68)
      gr.addColorStop(0, 'rgba(0,0,0,0)')
      gr.addColorStop(1, col)
      ctx.globalAlpha = clamp(alpha, 0, 1)
      ctx.fillStyle = gr
      ctx.fillRect(0, 0, W, H)
      ctx.restore()
    }
    if (hd.dmgVignette > 0.01) drawEdge('rgba(215,12,42,0.72)', hd.dmgVignette)
    if (hd.parryVignette > 0.01) drawEdge('rgba(255,210,105,0.52)', hd.parryVignette)
    if (hd.guardVignette > 0.01) drawEdge('rgba(120,225,255,0.34)', hd.guardVignette)
    // Abyssal edge framing during Vermilla's darkness spectacles (Eclipse Bell, Ultimate, Mirror Step)
    const vermillaDark = Math.max(
      this.eclipseBell ? (this.eclipseBell.dark || 0) : 0,
      this.ult ? (this.ult.dark || 0) : 0,
      (this.mirrorDark || 0) * 0.75
    )
    if (vermillaDark > 0.02) {
      drawEdge('rgba(2,0,8,0.78)', vermillaDark * 0.72)
    }
    // Subtle crimson heartbeat vignette when Noctia is critically low (< 30 HP)
    if (this.mode !== 'practice' && !this.player.dead && this.player.hp <= 30) {
      const pulse = 0.22 + 0.16 * Math.sin(this.time * 6.5)
      drawEdge('rgba(180,8,35,0.55)', pulse)
    }
  }
  drawShadow(ctx, x, y, r) {
    const k = clamp(1 - (GROUND - y) / 400, 0.2, 1)
    ctx.fillStyle = `rgba(0,0,0,${0.48 * k})`
    ctx.beginPath(); ctx.ellipse(x, GROUND + 4, r * 1.35 * k, 8 * k, 0, 0, TAU); ctx.fill()
  }
  drawAmbience(ctx) {
    const t = this.time
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    if (this.stage <= 0) {
      // Billowing purple-indigo shrine mist across the stone floor (Image 1 top-right!)
      for (let i = 0; i < 5; i++) {
        const x = ((t * (16 + i * 7) + i * 310) % (W + 520)) - 260
        glow(ctx, x, GROUND - 14 + Math.sin(t + i) * 14, 240 + (i % 2) * 70, i % 2 ? '#6a38c8' : '#4a2e8c', 0.22)
      }
      // Flickering lantern glows positioned right over the painted stone lanterns in bg_shrine.jpg
      glow(ctx, 426, 435, 58 + Math.sin(t * 9) * 5, '#ffb468', 0.42)
      glow(ctx, 854, 435, 58 + Math.sin(t * 8 + 1.3) * 5, '#ffb468', 0.42)
      if (this.boss && this.boss.phase2) {
        glow(ctx, 640, 320, 340, '#8a4dff', 0.14 + Math.sin(t * 3) * 0.05)
      }
    } else {
      // Suppress ambient cathedral god-rays smoothly when Vermilla plunges the cathedral into darkness
      const darkAmt = Math.max(
        this.eclipseBell ? (this.eclipseBell.dark || 0) : 0,
        this.ult ? (this.ult.dark || 0) : 0,
        this.mirrorDark || 0,
        this.magicCircle ? (this.magicCircle.dark || 0) * 0.75 : 0
      )
      const ambVis = clamp(1 - darkAmt * 1.15, 0, 1)
      if (ambVis > 0.01) {
        // Prismatic stained-glass rainbow-gold & crimson god rays streaming from the rose window (Image 2 top-right!)
        const rayCols = [
          'rgba(255,215,120,', 'rgba(255,130,175,', 'rgba(170,130,255,',
          'rgba(130,220,255,', 'rgba(255,190,110,', 'rgba(255,95,140,',
        ]
        const cx = 640, cy = 205
        for (let i = 0; i < 6; i++) {
          const spread = (i - 2.5) * 235 + Math.sin(t * 0.35 + i * 1.4) * 32
          const a = ((this.boss && this.boss.phase2 ? 0.22 : 0.13) + Math.sin(t * 0.8 + i) * 0.03) * ambVis
          const rg = ctx.createLinearGradient(cx, cy, cx + spread, GROUND)
          rg.addColorStop(0, rayCols[i] + (a * 1.4).toFixed(3) + ')')
          rg.addColorStop(0.6, rayCols[i] + (a * 0.7).toFixed(3) + ')')
          rg.addColorStop(1, rayCols[i] + '0)')
          ctx.fillStyle = rg
          ctx.beginPath()
          ctx.moveTo(cx + (i - 2.5) * 18 - 10, cy)
          ctx.lineTo(cx + (i - 2.5) * 18 + 26, cy)
          ctx.lineTo(cx + spread + 90, GROUND + 30)
          ctx.lineTo(cx + spread - 70, GROUND + 30)
          ctx.closePath()
          ctx.fill()
        }
        // Subtle luminous bloom at rose window center & floor reflection
        glow(ctx, cx, cy, 200, '#ff8ab8', (0.18 + Math.sin(t * 1.2) * 0.04) * ambVis)
        glow(ctx, cx, GROUND + 10, 260, '#ffd0a0', 0.12 * ambVis)
      }
    }
    ctx.restore()
  }
  // Soft full moon hanging in the shrine night sky
  drawShrineMoon(ctx, mx, my, r, alpha = 0.78) {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    glow(ctx, mx, my, r * 2.8, '#5868d8', 0.24 * alpha)
    glow(ctx, mx, my, r * 1.55, '#9cd8ff', 0.34 * alpha)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = alpha
    const mg = ctx.createRadialGradient(mx - r * 0.22, my - r * 0.22, r * 0.06, mx, my, r)
    mg.addColorStop(0, '#ffffff')
    mg.addColorStop(0.62, '#e2f1ff')
    mg.addColorStop(0.88, '#a4c4f0')
    mg.addColorStop(1, 'rgba(130,170,235,0.18)')
    ctx.fillStyle = mg
    ctx.beginPath(); ctx.arc(mx, my, r, 0, TAU); ctx.fill()
    // Subtle lunar mare texture clipped inside disc
    ctx.save()
    ctx.beginPath(); ctx.arc(mx, my, r * 0.96, 0, TAU); ctx.clip()
    ctx.fillStyle = 'rgba(92,110,170,0.13)'
    ctx.beginPath(); ctx.arc(mx - r * 0.22, my - r * 0.12, r * 0.32, 0, TAU); ctx.fill()
    ctx.beginPath(); ctx.arc(mx + r * 0.22, my + r * 0.18, r * 0.26, 0, TAU); ctx.fill()
    ctx.beginPath(); ctx.arc(mx + r * 0.1, my - r * 0.28, r * 0.18, 0, TAU); ctx.fill()
    ctx.restore()
    ctx.restore()
  }
  // Zangetsu (斬月) sky moon transformation, flying crescent, colossal clad blade & shattered moon shards
  drawZangetsu(ctx, layer = 'back') {
    const z = this.zangetsu
    const b = this.boss
    if (!z || !b) return
    const { moonX, moonY, moonR } = z

    // Helper: draw a glowing curved crescent sliver of radius R at (0,0)
    const paintCrescentSliver = (R, alpha = 1) => {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = alpha
      glow(ctx, R * 0.35, 0, R * 1.6, '#7fe8ff', 0.65 * alpha)
      glow(ctx, R * 0.25, 0, R * 2.1, '#8a3dff', 0.38 * alpha)
      ctx.fillStyle = '#e8fbff'
      ctx.beginPath()
      ctx.arc(0, 0, R, -Math.PI * 0.48, Math.PI * 0.48)
      ctx.arc(-R * 0.42, 0, R * 0.94, Math.PI * 0.38, -Math.PI * 0.38, true)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2.4
      ctx.stroke()
      ctx.restore()
    }

    if (layer === 'back') {
      // Deep indigo nightfall behind the fighters so the moon & crescent blade blaze vividly
      if (z.dark > 0.01) {
        ctx.fillStyle = `rgba(6,4,22,${z.dark})`
        ctx.fillRect(-160, -120, W + 320, H + 240)
      }

      if (z.moonState === 'full') {
        const pulse = 1 + Math.sin(z.t * 10) * 0.03
        this.drawShrineMoon(ctx, moonX, moonY, moonR * pulse, 0.98)
      } else if (z.moonState === 'slicing') {
        const sep = easeOut(z.sliceP) * 26
        // Darkened left gibbous body
        this.drawShrineMoon(ctx, moonX - sep * 0.25, moonY + sep * 0.15, moonR, 0.85)
        // Bright severed crescent peeling off to the right
        ctx.save()
        ctx.translate(moonX + sep, moonY - sep * 0.35)
        ctx.rotate(sep * 0.01)
        paintCrescentSliver(moonR * 1.04, 1)
        ctx.restore()
        // Blinding diagonal slash cut across the moon face
        drawRazorCut(ctx, moonX - 150, moonY + 105, moonX + 150, moonY - 105, 22 * (1 - z.sliceP * 0.5), 1 - z.sliceP * 0.35, '#bff6ff', '#8a3dff')
      } else if (z.moonState === 'crescent') {
        // Moon now carved into a luminous waning crescent in the night sky!
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        glow(ctx, moonX - moonR * 0.28, moonY, moonR * 1.9, '#6a48e8', 0.34)
        glow(ctx, moonX - moonR * 0.38, moonY, moonR * 1.15, '#8ee8ff', 0.45)
        // Soft night-sky shadow over the missing portion so it blends into the sky
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = 'rgba(10,8,28,0.45)'
        ctx.beginPath(); ctx.arc(moonX, moonY, moonR * 0.98, 0, TAU); ctx.fill()
        // Crisp glowing crescent sliver remaining in the sky
        ctx.globalCompositeOperation = 'lighter'
        ctx.fillStyle = '#d4f2ff'
        ctx.beginPath()
        ctx.arc(moonX, moonY, moonR, Math.PI * 0.52, Math.PI * 1.48)
        ctx.arc(moonX + moonR * 0.42, moonY, moonR * 0.92, -Math.PI * 0.4, Math.PI * 0.4, true)
        ctx.closePath(); ctx.fill()
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 2.0
        ctx.stroke()
        ctx.restore()

        // Flying severed crescent descending from the moon onto Shigure's blade (or flying back up!)
        const hx = b.x + b.dir * 52, hy = b.y - 104
        if (z.flyP < 1) {
          const u = z.flyP
          const arcX = lerp(moonX, hx, u) + Math.sin(u * Math.PI) * (hx < moonX ? -120 : 120)
          const arcY = lerp(moonY, hy, u) - Math.sin(u * Math.PI) * 70
          ctx.save()
          ctx.translate(arcX, arcY)
          ctx.rotate(u * Math.PI * 1.4)
          paintCrescentSliver(lerp(moonR * 1.04, 125, u), 0.98)
          ctx.restore()
        } else if (z.returnP > 0) {
          const u = easeOut(z.returnP)
          const rx = lerp(hx, moonX, u)
          const ry = lerp(hy, moonY, u)
          ctx.save()
          ctx.translate(rx, ry)
          ctx.rotate(-u * Math.PI * 1.2)
          paintCrescentSliver(lerp(135, moonR * 1.15, u), 0.98)
          ctx.restore()
        }
      } else if (z.moonState === 'shattered') {
        // Empty glowing crater ring where the moon shattered
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        glow(ctx, moonX, moonY, moonR * 2.1, '#7fe8ff', 0.24 + Math.sin(z.t * 18) * 0.08)
        ctx.strokeStyle = 'rgba(160,235,255,0.28)'
        ctx.lineWidth = 2
        ctx.setLineDash([12, 16])
        ctx.beginPath(); ctx.arc(moonX, moonY, moonR * 1.12, 0, TAU); ctx.stroke()
        ctx.setLineDash([])
        ctx.restore()
      } else if (z.moonState === 'restoring') {
        this.drawShrineMoon(ctx, moonX, moonY, moonR, (z.restoreP || 0) * 0.72)
      }
      return
    }

    // Front layer: colossal moon crescent clad onto Shigure's katana + cascading shattered moon crystals!
    if (z.bladePower > 0.02 && b.visible && !b.dead && (z.bladeMode === 'lowWarn' || z.bladeMode === 'arcWarn' || (z.flyP >= 1 && z.returnP <= 0))) {
      const d = z.bladeDir || b.dir
      const isArc = z.bladeMode === 'arcWarn'
      const isLow = z.bladeMode === 'lowWarn'
      const sc = isLow || isArc ? 1.0 : 0.72 * z.bladePower
      const bx = isArc ? b.x + d * 48 : b.x + d * (isLow ? 210 : 120)
      const by = isLow ? GROUND - 64 : isArc ? GROUND - 365 : b.y - 115
      ctx.save()
      ctx.globalAlpha = clamp(z.bladePower * 0.92, 0, 1)
      ctx.translate(bx, by)
      ctx.scale(d, 1)
      ctx.rotate(isLow ? 0.06 : isArc ? -1.32 : -0.32)
      drawColossalCrescent(ctx, (isArc ? 460 : 560) * sc, (isArc ? 148 : 126) * sc, z.t, isArc
        ? { primary: '#e0a0ff', secondary: '#ff3a72', core: '#ffffff', dark: '#140420' }
        : { primary: '#7fe8ff', secondary: '#7a3dff', core: '#ffffff', dark: '#08051c' }
      )
      ctx.restore()
    }

    // Cascading glowing moon shards across the arena during the lightning rain!
    if (z.moonShards.length) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      for (const s of z.moonShards) {
        const a = clamp(s.life / 0.6, 0, 1)
        ctx.save()
        ctx.translate(s.x, s.y)
        ctx.rotate(s.rot)
        ctx.globalAlpha = a * 0.92
        glow(ctx, 0, 0, s.size * 2.2, '#7fe8ff', 0.45 * a)
        ctx.fillStyle = '#e8fbff'
        ctx.strokeStyle = '#8cf0ff'
        ctx.lineWidth = 1.4
        ctx.beginPath()
        ctx.moveTo(0, -s.size)
        ctx.lineTo(s.size * 0.62, 0)
        ctx.lineTo(-s.size * 0.18, s.size * 0.85)
        ctx.lineTo(-s.size * 0.58, -s.size * 0.15)
        ctx.closePath()
        ctx.fill(); ctx.stroke()
        ctx.restore()
      }
      ctx.restore()
    }
  }
  drawPortals(ctx) {
    if (!this.portals || !this.portals.length) return
    const t = this.time
    const tr = this.env.t
    for (const pt of this.portals) {
      const h = pt.hover || 0
      const totalH = 532
      const widthScale = 1.46
      const fh = totalH / 2
      const x = pt.x, y = pt.y + Math.sin(t * 2 + x * 0.01) * 2

      ctx.save()
      ctx.translate(x, y)

      // Ground portal rune circle
      ctx.save()
      ctx.translate(0, GROUND - y + 4)
      ctx.scale(1, 0.25)
      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = pt.color
      ctx.globalAlpha = 0.4 + h * 0.5
      ctx.lineWidth = 2.5 + h * 2
      ctx.beginPath(); ctx.arc(0, 0, 185 + h * 22, 0, TAU); ctx.stroke()
      ctx.restore()

      // Outer portal aura
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      glow(ctx, 0, 0, 290 + h * 50, pt.color, 0.22 + h * 0.3)
      ctx.restore()

      // Ornate Rococo Golden Swan & Rose Mirror Portal showing the full boss illustration inside the wide oval glass
      const img = pt.portrait ? ASSETS.portrait[pt.portrait] : null
      drawMirror(ctx, 0, -4, 0, 0, 0, t, 0, 0.32 + h * 0.52, {
        totalH,
        widthScale,
        portrait: img,
        portraitFit: 'contain',
        portraitZoom: 0.94,
        portraitBackdrop: '#07030e',
        portraitAlpha: 0.94 + h * 0.06,
        dimOverlay: 0.10 * (1 - h),
        glassSheen: false,
        shimmerAlpha: 0.12 + h * 0.08,
        accentGlow: 0.16 + h * 0.65,
        accentColor: pt.accent,
        auraColor: pt.color,
        auraAlpha: 0.14 + h * 0.22,
        haloScale: 1.02 + h * 0.12,
        seed: pt.x * 0.01,
      })

      // Nameplate under the mirror (the top of the screen holds the practice HUD)
      ctx.textAlign = 'center'
      ctx.font = font(20, 800)
      ctx.lineWidth = 5
      ctx.strokeStyle = 'rgba(8,3,16,0.92)'
      ctx.strokeText(tr(pt.labelKey), 0, fh + 20)
      ctx.fillStyle = h > 0.3 ? '#ffffff' : '#e9dcff'
      ctx.fillText(tr(pt.labelKey), 0, fh + 20)

      // Interactive prompt when Noctia stands in front of the mirror (floats cleanly at lower rim, below Noctia's feet and above nameplate)
      if (h > 0.1) {
        const bob = Math.sin(t * 7) * 3.5
        ctx.globalAlpha = h
        ctx.fillStyle = 'rgba(12,4,22,0.92)'
        roundRect(ctx, -95, fh - 34 + bob, 190, 30, 4); ctx.fill()
        ctx.strokeStyle = pt.accent
        ctx.lineWidth = 1.6
        ctx.stroke()
        ctx.font = font(14, 700)
        ctx.fillStyle = '#ffd166'
        ctx.fillText(tr('portalEnter'), 0, fh - 14 + bob)
      }
      ctx.restore()
    }
  }
  drawCenterBell(ctx, eb) {
    const a = clamp(eb.appear * (1 - eb.vanish), 0, 1)
    const kaleido = clamp(eb.kaleido ?? a, 0, 1)
    const dark = clamp(eb.dark ?? 0, 0, 1)
    if (a <= 0.005 && kaleido <= 0.005 && dark <= 0.005) return
    const dropY = (1 - eb.appear) * -220 + eb.vanish * -190
    const bellY = eb.y + dropY
    const kaleidoY = 205
    const tollF = eb.tollFlash || 0
    const charge = eb.charge || 0

    ctx.save()
    // 1. Deep cathedral blackout veil with a soft spotlight aperture around the rose-window kaleidoscope
    if (dark > 0.005) {
      const vg = ctx.createRadialGradient(eb.x, kaleidoY, 96, eb.x, kaleidoY, 440)
      vg.addColorStop(0, `rgba(4,1,10,${(dark * 0.16).toFixed(3)})`)
      vg.addColorStop(0.46, `rgba(4,1,10,${(dark * 0.56).toFixed(3)})`)
      vg.addColorStop(0.78, `rgba(3,1,8,${(dark * 0.94).toFixed(3)})`)
      vg.addColorStop(1, `rgba(2,0,6,${Math.min(0.96, dark * 1.03).toFixed(3)})`)
      ctx.fillStyle = vg
      ctx.fillRect(-200, -160, W + 400, H + 320)
    }

    // 2. Radiant stained-glass Kaleidoscope shining brightly out of the darkness behind the bell!
    if (kaleido > 0.005) {
      drawKaleidoscope(ctx, eb.x, kaleidoY, 224 * (0.86 + 0.14 * kaleido) + tollF * 18, eb.t, {
        alpha: kaleido * (0.94 + tollF * 0.06),
        flash: tollF,
        charge,
        spin: 0.22 + charge * 0.35 + tollF * 0.45,
      })
    }

    // 2b. Subtle counter-rotating antique Roman clockwork halos interlocking with the kaleidoscope once the bell arrives
    if (a > 0.005) {
      drawClockFace(ctx, eb.x, bellY - 6, 205 * (0.75 + 0.25 * a) + tollF * 18, eb.t * 0.45, a * (0.48 + tollF * 0.32), '#ffd87a', '#ff2a55')
      drawClockFace(ctx, eb.x, bellY - 6, 132 * (0.8 + 0.2 * a), -eb.t * 0.85, a * (0.3 + charge * 0.32 + tollF * 0.25), '#ff5078', '#ffd166')
    }

    // 3. Resonant golden-crimson acoustic pillar slamming from the bell mouth to the cathedral floor on toll!
    if (a > 0.005 && eb.beamT > 0.01) {
      const bt = eb.beamT
      const mouthY = bellY + 122
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      const beamW = 88 * (0.45 + 0.55 * bt)
      const bg = ctx.createLinearGradient(eb.x - beamW, 0, eb.x + beamW, 0)
      bg.addColorStop(0, 'rgba(255,35,85,0)')
      bg.addColorStop(0.24, `rgba(255,42,85,${0.32 * bt})`)
      bg.addColorStop(0.5, `rgba(255,232,148,${0.62 * bt})`)
      bg.addColorStop(0.76, `rgba(255,42,85,${0.32 * bt})`)
      bg.addColorStop(1, 'rgba(255,35,85,0)')
      ctx.fillStyle = bg
      ctx.fillRect(eb.x - beamW, mouthY, beamW * 2, GROUND - mouthY + 8)

      // Inner blinding golden core beam
      const coreW = 24 * bt
      ctx.fillStyle = `rgba(255,250,224,${0.7 * bt})`
      ctx.fillRect(eb.x - coreW, mouthY, coreW * 2, GROUND - mouthY + 4)

      // Descending acoustic wave discs cascading down the sonic pillar
      for (let i = 0; i < 4; i++) {
        const u = ((1 - bt) * 1.8 + i * 0.25) % 1
        const ry = lerp(mouthY, GROUND, u)
        const rr = lerp(52, 165, u)
        ctx.strokeStyle = i % 2 === 0 ? '#ffe494' : '#ff3c6a'
        ctx.globalAlpha = bt * (1 - u * 0.65) * 0.85
        ctx.lineWidth = 3.2 * bt
        ctx.beginPath()
        ctx.ellipse(eb.x, ry, rr, rr * 0.22, 0, 0, TAU)
        ctx.stroke()
      }
      ctx.restore()
    }

    // 4. Perspective ornate cathedral resonance seal on the stone floor beneath the bell
    if (a > 0.005) {
      ctx.save()
      ctx.translate(eb.x, GROUND + 4)
      ctx.scale(1, 0.24)
      ctx.globalCompositeOperation = 'lighter'
      const sealR = 152 + tollF * 42 + charge * 18
      ctx.globalAlpha = a * (0.42 + tollF * 0.55 + charge * 0.25)
      ctx.strokeStyle = '#ffd87a'
      ctx.lineWidth = 4.5 + tollF * 5
      ctx.beginPath(); ctx.arc(0, 0, sealR, 0, TAU); ctx.stroke()
      ctx.strokeStyle = '#ff2a55'
      ctx.lineWidth = 2.8
      ctx.beginPath(); ctx.arc(0, 0, sealR * 0.72, 0, TAU); ctx.stroke()
      // Rotating gothic octagram inside the floor seal
      ctx.rotate(eb.t * 0.75)
      ctx.strokeStyle = 'rgba(255,216,122,0.75)'
      ctx.lineWidth = 2.2
      ctx.beginPath()
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * TAU
        const a1 = ((i + 3) / 8) * TAU
        ctx.moveTo(Math.cos(a0) * sealR * 0.7, Math.sin(a0) * sealR * 0.7)
        ctx.lineTo(Math.cos(a1) * sealR * 0.7, Math.sin(a1) * sealR * 0.7)
      }
      ctx.stroke()
      ctx.restore()

      // 5. Colossal Golden Gothic Eclipse Bell suspended on cathedral chains!
      drawEclipseBell(ctx, eb.x, bellY, 1.18 * (0.86 + 0.14 * a), {
        swingAng: eb.angle,
        tollFlash: tollF,
        charge,
        vib: eb.vib || 0,
        t: eb.t,
        alpha: a,
        intensity: 1.15 + (eb.tollCount || 0) * 0.14,
      })
    }

    // 6. Expanding multi-layered sonic shockwave rings radiating from the bell's mouth
    if (eb.rings && eb.rings.length) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      for (const r of eb.rings) {
        const k = clamp(r.life / r.max, 0, 1)
        ctx.save()
        ctx.translate(r.x, r.y + dropY)
        ctx.globalAlpha = k * 0.85 * Math.max(a, kaleido)
        ctx.strokeStyle = r.color
        ctx.lineWidth = r.lw * (0.4 + 0.6 * k)
        ctx.beginPath()
        ctx.ellipse(0, 0, r.r, r.r * r.oval, 0, 0, TAU)
        ctx.stroke()
        ctx.restore()
      }
      ctx.restore()
    }

    // 7. Swirling golden, crimson & prismatic kaleidoscope embers
    if (eb.motes && eb.motes.length) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      for (const m of eb.motes) {
        const k = clamp(m.life / m.max, 0, 1)
        ctx.globalAlpha = k * 0.92
        ctx.fillStyle = m.color
        ctx.beginPath()
        ctx.arc(m.x, m.y, m.size * (0.5 + 0.5 * k), 0, TAU)
        ctx.fill()
      }
      ctx.restore()
    }

    // 8. Blinding golden-crimson shock flash at the bell lip on each toll
    if (a > 0.005 && tollF > 0.08) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      glow(ctx, eb.x, bellY + 125, 220 * tollF, '#ffe082', tollF * 0.82)
      glow(ctx, eb.x, bellY + 125, 130 * tollF, '#ffffff', tollF * 0.65)
      drawAnamorphicGleam(ctx, eb.x, bellY + 125, 115 * tollF, '#ffe082', '#ff2a55', tollF * 0.9, eb.angle * 0.4)
      ctx.restore()
    }
    ctx.restore()
  }
  drawMagicCircle(ctx, m, layer = 'back') {
    const k = Math.min(1, m.t * 2.2)
    const isBack = layer === 'back'

    if (isBack) {
      // Subtle atmospheric dim so the 3 glowing horizontal rings & crimson blades stand out crisply
      if (m.dark > 0.005) {
        ctx.fillStyle = `rgba(6,2,16,${clamp(m.dark, 0, 0.45)})`
        ctx.fillRect(-200, -160, W + 400, H + 320)
      }
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      // Warm crimson-gold halo centered behind Vermilla's torso
      glow(ctx, m.x, m.y, 185 * k, '#ff2a55', 0.28 * k)
      glow(ctx, m.x, m.y, 102 * k, '#ffd166', 0.22 * k)
      // Delicate horizontal gothic hexagram filigree beneath the inner ring
      const innerFade = m.rings && m.rings[0] ? m.rings[0].fade : 1
      if (innerFade > 0.02) {
        ctx.save()
        ctx.translate(m.x, m.y)
        ctx.scale(1, 0.22)
        ctx.rotate(m.t * 0.35)
        ctx.strokeStyle = '#ffd166'
        ctx.lineWidth = 2.0
        ctx.globalAlpha = 0.28 * k * innerFade
        const hr = 148 * k
        ctx.beginPath()
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU
          const b = ((i + 2) / 6) * TAU
          ctx.moveTo(Math.cos(a) * hr, Math.sin(a) * hr)
          ctx.lineTo(Math.cos(b) * hr, Math.sin(b) * hr)
        }
        ctx.stroke()
        ctx.restore()
      }
      ctx.restore()
    }

    if (!m.rings || !m.rings.length) return

    // Draw the 3 concentric horizontal orbital rings split cleanly across back (PI..TAU) and front (0..PI)
    const order = isBack ? [2, 1, 0] : [0, 1, 2]
    const a0 = isBack ? Math.PI : 0
    const a1 = isBack ? TAU : Math.PI
    const layerAlpha = isBack ? 0.66 : 0.96
    const ringColors = [
      { outer: '#ffd166', inner: '#ff2a55', glow: '#ff4d7a' },
      { outer: '#ffb4c8', inner: '#ff2a55', glow: '#d6234a' },
      { outer: '#d6a4ff', inner: '#ff2a55', glow: '#9d4edd' },
    ]

    ctx.save()
    ctx.translate(m.x, m.y)
    ctx.globalCompositeOperation = 'lighter'

    for (const rIdx of order) {
      const ring = m.rings[rIdx]
      if (!ring || ring.state === 'hidden' || ring.fade <= 0.01) continue
      const app = easeOut(clamp(ring.appear, 0, 1))
      const sc = app * ring.expand
      const rx = ring.rx * sc
      const ry = ring.ry * sc
      const locked = ring.state === 'locked'
      const pulse = locked ? 0.85 + 0.15 * Math.sin(this.time * 28) : 1
      const baseA = ring.fade * app * layerAlpha * pulse
      const col = ringColors[rIdx]

      // Soft ribbon glow along the orbital band
      ctx.strokeStyle = locked ? '#ffd166' : col.glow
      ctx.lineWidth = (locked ? 12 : 7.5) * (isBack ? 0.82 : 1.05)
      ctx.globalAlpha = baseA * (locked ? 0.34 : 0.16)
      ctx.beginPath()
      ctx.ellipse(0, 0, rx, ry, 0, a0, a1)
      ctx.stroke()

      // Primary ornate outer orbital rim
      ctx.strokeStyle = locked ? '#fff2c2' : col.outer
      ctx.lineWidth = (locked ? 3.2 : 2.1) * (isBack ? 0.85 : 1.08)
      ctx.globalAlpha = baseA * (locked ? 0.96 : 0.78)
      ctx.beginPath()
      ctx.ellipse(0, 0, rx, ry, 0, a0, a1)
      ctx.stroke()

      // Twin inner filigree ellipse
      ctx.strokeStyle = locked ? '#ff4d7a' : col.inner
      ctx.lineWidth = locked ? 2.0 : 1.3
      ctx.globalAlpha = baseA * (locked ? 0.88 : 0.58)
      ctx.beginPath()
      ctx.ellipse(0, 0, rx * 0.94, ry * 0.94, 0, a0, a1)
      ctx.stroke()

      // Rotating gothic rune ticks along the visible half-ellipse so horizontal orbital motion reads immediately
      const ticks = ring.count * 2
      ctx.strokeStyle = locked ? '#ffe6a8' : '#ffd166'
      ctx.lineWidth = locked ? 1.8 : 1.2
      ctx.globalAlpha = baseA * (locked ? 0.85 : 0.52)
      ctx.beginPath()
      for (let i = 0; i < ticks; i++) {
        const th = ring.rot + (i / ticks) * TAU
        const s = Math.sin(th)
        if (isBack ? s >= 0 : s < 0) continue
        const c = Math.cos(th)
        const innerK = i % 2 === 0 ? 0.9 : 0.94
        ctx.moveTo(c * rx * innerK, s * ry * innerK)
        ctx.lineTo(c * rx * 1.02, s * ry * 1.02)
      }
      ctx.stroke()

      // Lock-on & formation burst flash halo
      if (ring.flash > 0.02) {
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 4 + ring.flash * 5
        ctx.globalAlpha = ring.flash * ring.fade * layerAlpha * 0.72
        ctx.beginPath()
        ctx.ellipse(0, 0, rx * (1 + (1 - ring.flash) * 0.04), ry * (1 + (1 - ring.flash) * 0.04), 0, a0, a1)
        ctx.stroke()
      }
    }

    ctx.restore()
    ctx.globalAlpha = 1
  }
  drawUlt(ctx, layer = 'back') {
    const u = this.ult
    const pv = ASSETS.portrait.vermilla
    const conv = u.converge || 0
    if (layer === 'back') {
      // Total pitch-black cathedral blackout so ONLY the glowing mirrors pierce the abyss!
      ctx.fillStyle = `rgba(2,1,6,${clamp(u.dark, 0, 0.98)})`
      ctx.fillRect(-200, -160, W + 400, H + 320)

      // Faint whisper of crimson floor ritual reflection (muted so the mirrors dominate the dark)
      ctx.save()
      ctx.translate(W / 2, GROUND - 8)
      ctx.scale(1, 0.24)
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = clamp(u.dark * 0.22 + conv * 0.32, 0, 0.55)
      ctx.strokeStyle = '#ff2a55'
      ctx.lineWidth = 3
      ctx.beginPath(); ctx.arc(0, 0, 360, 0, TAU); ctx.stroke()
      ctx.rotate(this.time * 0.7)
      ctx.strokeStyle = 'rgba(214,35,74,0.65)'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU
        const b = ((i + 3) / 8) * TAU
        ctx.moveTo(Math.cos(a) * 290, Math.sin(a) * 290)
        ctx.lineTo(Math.cos(b) * 290, Math.sin(b) * 290)
      }
      ctx.stroke()
      ctx.restore()

      // Luminous Ornate Rococo Standing Mirrors shining vividly out of the pitch-black darkness!
      if (!u.shattered && u.standingMirrors && u.standingMirrors.length) {
        const appear = clamp((u.t - 0.1) * 1.45, 0, 1)
        for (const sm of u.standingMirrors) {
          const fl = clamp((sm.flash || 0) + conv * 0.85, 0, 1)
          const jitterX = conv > 0.2 ? Math.sin(this.time * 65 + sm.seed * 19) * conv * 4 : 0
          const bobY = Math.sin(this.time * 1.5 + sm.seed * 8) * 6
          ctx.save()
          ctx.globalAlpha = appear
          drawMirror(ctx, sm.x + jitterX, sm.y + bobY, sm.w, sm.h, fl, this.time, conv * 0.9, 1.0, { seed: sm.seed })
          ctx.restore()
        }
      }

      // Floating Ornate Rococo Mirrors blazing brightly across the pitch-black sky with Vermilla's reflection!
      if (!u.shattered) {
        for (let idx = 0; idx < u.panels.length; idx++) {
          const pn = u.panels[idx]
          pn.a += pn.va * this.dt
          const fl = clamp((pn.flash || 0) + conv * 0.85, 0, 1)
          const alpha = Math.min(1, u.t * 1.45)
          const jx = conv > 0.2 ? Math.sin(this.time * 72 + pn.seed * 23) * conv * 4.5 : 0
          const jy = conv > 0.2 ? Math.cos(this.time * 64 + pn.seed * 17) * conv * 3.5 : 0
          const totalH = pn.r * 1.85
          const eyeShiftX = idx % 2 === 1 ? 0.22 : (idx % 2 === 0 && idx > 0 ? -0.22 : 0)

          ctx.save()
          ctx.globalAlpha = alpha
          drawMirror(
            ctx,
            pn.x + jx,
            pn.y + jy + Math.sin(this.time * 1.8 + pn.seed * 6) * 7,
            0,
            0,
            fl,
            this.time,
            conv * 0.95,
            1.0,
            {
              totalH,
              rot: pn.a,
              portrait: pv,
              portraitAlpha: 0.92,
              portraitZoom: idx === 0 ? 1.12 : 1.45,
              portraitShiftX: eyeShiftX,
              portraitShiftY: -0.05,
              glassSheen: true,
              haloScale: 1.24 + fl * 0.26,
              seed: pn.seed,
            }
          )
          ctx.restore()
        }
      }
      ctx.globalAlpha = 1
      return
    }

    // Front layer: keep pure darkness during slashes, then spiderweb reality cracks burst across the dark as the final ring converges!
    if (!u.shattered && conv > 0.02) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.25 + conv * 0.65
      const cx = this.boss.x, cy = this.boss.y - 100
      ctx.strokeStyle = 'rgba(255,235,245,0.9)'
      ctx.lineWidth = 1.6 + conv * 1.0
      ctx.beginPath()
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU + 0.15
        let x = cx, y = cy
        const L = 980 * easeOut(conv)
        for (let s = 0; s < 7; s++) {
          ctx.moveTo(x, y)
          x += Math.cos(a + Math.sin(i * 7 + s * 1.7) * 0.35) * (L / 7)
          y += Math.sin(a + Math.sin(i * 7 + s * 1.7) * 0.35) * (L / 7)
          ctx.lineTo(x, y)
        }
      }
      ctx.stroke()
      ctx.strokeStyle = `rgba(255,42,95,${0.32 + conv * 0.45})`
      ctx.lineWidth = 4.5 + conv * 3
      ctx.stroke()
      ctx.restore()
    }
  }
  drawCutin(ctx, c) {
    const img = ASSETS.portrait[c.who]
    if (!img) return
    const p = c.t / c.dur
    const enter = easeOut(Math.min(1, p / 0.16))
    const exit = p > 0.78 ? Math.max(0, 1 - (p - 0.78) / 0.22) : 1
    const alpha = Math.min(enter, exit)
    const bandH = 220
    const cy = H * 0.36
    const skew = 42

    ctx.save()
    ctx.globalAlpha = alpha
    // Angled anime cinema cut-in strip
    ctx.beginPath()
    ctx.moveTo(0, cy - bandH / 2 + skew)
    ctx.lineTo(W, cy - bandH / 2 - skew)
    ctx.lineTo(W, cy + bandH / 2 - skew)
    ctx.lineTo(0, cy + bandH / 2 + skew)
    ctx.closePath()

    ctx.save()
    ctx.clip()
    // Dark backing
    ctx.fillStyle = '#07030f'
    ctx.fillRect(0, cy - bandH, W, bandH * 2)
    // Zooming & sliding anime portrait inside the strip
    // keep the portrait's proportions and centre the face (PORTRAIT_FOCUS) in the strip
    const scale = 0.85 + p * 0.08
    const focus = PORTRAIT_FOCUS[c.who] || [0.5, 0.4]
    const dw = W * 0.82 * scale
    const dh = dw * (img.height / img.width)
    const slideX = (1 - enter) * 140
    ctx.drawImage(img, W / 2 - dw * focus[0] + slideX, cy - dh * focus[1], dw, dh)
    // Subtle dark gradient vignette on left/right so text stays crisp
    const vg = ctx.createLinearGradient(0, 0, W, 0)
    vg.addColorStop(0, 'rgba(5,2,12,0.88)')
    vg.addColorStop(0.28, 'rgba(5,2,12,0.12)')
    vg.addColorStop(0.72, 'rgba(5,2,12,0.12)')
    vg.addColorStop(1, 'rgba(5,2,12,0.88)')
    ctx.fillStyle = vg
    ctx.fillRect(0, cy - bandH, W, bandH * 2)
    ctx.restore()

    // Glowing neon border lines along top & bottom edges of cut-in
    ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = c.color
    ctx.lineWidth = 6
    ctx.beginPath()
    ctx.moveTo(0, cy - bandH / 2 + skew); ctx.lineTo(W, cy - bandH / 2 - skew)
    ctx.moveTo(0, cy + bandH / 2 + skew); ctx.lineTo(W, cy + bandH / 2 - skew)
    ctx.stroke()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.8
    ctx.stroke()
    ctx.restore()
  }
  drawParticles(ctx) {
    for (const q of this.particles) {
      const k = q.life / q.max
      switch (q.type) {
        case 'spark': {
          // Upgraded tapered anime diamond-needle spark with hot white core (zero plain 2px lines!)
          const sp = Math.hypot(q.vx, q.vy)
          const ang = Math.atan2(q.vy, q.vx)
          const len = clamp(sp * 0.045, 7, 34) * (0.45 + k * 0.65)
          const w = 2.6 * k + 0.6
          ctx.save()
          ctx.translate(q.x, q.y)
          ctx.rotate(ang)
          ctx.globalCompositeOperation = 'lighter'
          ctx.globalAlpha = k
          ctx.fillStyle = q.color
          ctx.beginPath()
          ctx.moveTo(len * 0.35, 0); ctx.lineTo(0, -w); ctx.lineTo(-len, 0); ctx.lineTo(0, w)
          ctx.closePath(); ctx.fill()
          ctx.fillStyle = '#ffffff'
          ctx.beginPath()
          ctx.moveTo(len * 0.3, 0); ctx.lineTo(0, -w * 0.42); ctx.lineTo(-len * 0.6, 0); ctx.lineTo(0, w * 0.42)
          ctx.closePath(); ctx.fill()
          ctx.restore()
          break
        }
        case 'mote':
          ctx.globalCompositeOperation = 'lighter'
          glow(ctx, q.x, q.y, q.size * 4.5, q.color, Math.min(1, k * 3) * 0.55)
          break
        case 'petal':
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = Math.min(1, k * 4)
          ctx.fillStyle = q.color
          ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot)
          ctx.beginPath(); ctx.ellipse(0, 0, q.size * 1.2, q.size * 0.6 * Math.abs(Math.sin(q.rot * 0.7)) + 0.8, 0, 0, TAU); ctx.fill()
          ctx.restore()
          break
        case 'shard': {
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = Math.min(1, k * 2)
          ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot)
          const s = q.size
          const sg = ctx.createLinearGradient(-s, -s, s, s)
          sg.addColorStop(0, 'rgba(255,255,255,0.92)')
          sg.addColorStop(0.5, 'rgba(180,200,255,0.75)')
          sg.addColorStop(1, 'rgba(110,70,190,0.65)')
          ctx.fillStyle = sg
          ctx.strokeStyle = q.seed > 0.5 ? '#ffd0e0' : '#b9a0ff'
          ctx.lineWidth = 1.2
          ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.65, s * (0.25 + q.seed * 0.4)); ctx.lineTo(-s * 0.55, s * 0.65); ctx.closePath(); ctx.fill(); ctx.stroke()
          ctx.restore()
          break
        }
        case 'blood': {
          // Stylized anime crimson slash teardrop stretched along velocity (zero flat red dots!)
          const ang = Math.atan2(q.vy, q.vx)
          const sp = Math.hypot(q.vx, q.vy)
          const len = clamp(sp * 0.032, q.size * 1.4, q.size * 4.5)
          ctx.save()
          ctx.translate(q.x, q.y)
          ctx.rotate(ang)
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = k * 0.95
          ctx.fillStyle = '#e6143e'
          ctx.beginPath()
          ctx.moveTo(len * 0.5, 0)
          ctx.quadraticCurveTo(0, -q.size * 0.65, -len, 0)
          ctx.quadraticCurveTo(0, q.size * 0.65, len * 0.5, 0)
          ctx.closePath(); ctx.fill()
          ctx.globalCompositeOperation = 'lighter'
          ctx.fillStyle = '#ff6b8a'
          ctx.globalAlpha = k * 0.65
          ctx.beginPath()
          ctx.moveTo(len * 0.35, 0)
          ctx.quadraticCurveTo(0, -q.size * 0.25, -len * 0.55, 0)
          ctx.quadraticCurveTo(0, q.size * 0.25, len * 0.35, 0)
          ctx.closePath(); ctx.fill()
          ctx.restore()
          break
        }
        case 'star': {
          drawStarBurst(ctx, q.x, q.y, q.size * (0.55 + (1 - k) * 0.85), q.color, k)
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
      }
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
  drawHud(ctx) {
    const t = this.env.t
    const p = this.player
    const b = this.boss
    ctx.save()

    // Ornate corner diamond helper
    const diamond = (dx, dy, r, col = '#e8c46a') => {
      ctx.fillStyle = col
      ctx.beginPath()
      ctx.moveTo(dx, dy - r); ctx.lineTo(dx + r, dy); ctx.lineTo(dx, dy + r); ctx.lineTo(dx - r, dy)
      ctx.closePath(); ctx.fill()
    }

    // ---- Player HP (Gothic Obsidian Plate with Layer 2 UI Shake & Hurt/Guard Flash!) ----
    const hd = this.hud
    const pShX = hd.pShake > 0.2 ? Math.sin(this.time * 95) * hd.pShake : 0
    const pShY = hd.pShake > 0.2 ? Math.cos(this.time * 110) * hd.pShake * 0.65 : 0
    const px = 26 + pShX, py = 22 + pShY, pw = 340, ph = 56
    const pbg = ctx.createLinearGradient(px, py, px, py + ph)
    pbg.addColorStop(0, hd.pHurtFlash > 0.05 ? `rgba(110,12,32,${0.88 + hd.pHurtFlash * 0.1})` : 'rgba(18,8,28,0.86)')
    pbg.addColorStop(1, 'rgba(7,3,14,0.88)')
    ctx.fillStyle = pbg
    roundRect(ctx, px, py, pw, ph, 4); ctx.fill()
    ctx.strokeStyle = hd.pHurtFlash > 0.05 ? '#ff2a55' : hd.pGuardFlash > 0.05 ? '#7fe8ff' : 'rgba(232,196,106,0.72)'
    ctx.lineWidth = hd.pHurtFlash > 0.05 || hd.pGuardFlash > 0.05 ? 2.4 : 1.5
    ctx.stroke()
    ctx.strokeStyle = hd.pGuardFlash > 0.05 ? 'rgba(127,232,255,0.65)' : 'rgba(214,35,74,0.45)'
    ctx.lineWidth = 1
    roundRect(ctx, px + 3, py + 3, pw - 6, ph - 6, 2); ctx.stroke()
    diamond(px, py, 4); diamond(px + pw, py, 4); diamond(px, py + ph, 4); diamond(px + pw, py + ph, 4)

    ctx.font = font(15, 700)
    ctx.textAlign = 'left'
    ctx.fillStyle = hd.pHurtFlash > 0.1 ? '#ff8aa0' : '#f8f0ff'
    ctx.fillText('NOCTIA', px + 16, py + 23)
    ctx.textAlign = 'right'
    ctx.fillStyle = p.hp <= 30 ? '#ff4d6d' : '#ffd0dc'
    ctx.font = font(13, 700)
    ctx.fillText(`${t('hp')} ${Math.max(0, Math.ceil(p.hp))} / ${p.maxHp}`, px + pw - 16, py + 23)

    // HP bar track + delayed golden-white damage trail + animated fill
    const bx0 = px + 16, by0 = py + 32, bw0 = pw - 32, bh0 = 13
    ctx.fillStyle = '#140712'
    ctx.fillRect(bx0, by0, bw0, bh0)
    ctx.fillStyle = hd.pHurtFlash > 0.05 ? '#ffffff' : 'rgba(255,215,140,0.9)'
    ctx.fillRect(bx0, by0, bw0 * clamp(p.hpShown / p.maxHp, 0, 1), bh0)
    const hg = ctx.createLinearGradient(bx0, 0, bx0 + bw0, 0)
    hg.addColorStop(0, '#7a0a24'); hg.addColorStop(0.6, '#d61c46'); hg.addColorStop(1, '#ff4d74')
    ctx.fillStyle = hg
    const pFill = bw0 * clamp(p.hp / p.maxHp, 0, 1)
    ctx.fillRect(bx0, by0, pFill, bh0)
    // Specular highlight strip on HP bar
    ctx.fillStyle = 'rgba(255,255,255,0.28)'
    ctx.fillRect(bx0, by0, pFill, 3)
    ctx.strokeStyle = 'rgba(232,196,106,0.45)'
    ctx.lineWidth = 1
    ctx.strokeRect(bx0 - 0.5, by0 - 0.5, bw0 + 1, bh0 + 1)

    // ---- Timer & Animated Hit Combo Counter (hidden in practice hub) ----
    if (this.mode !== 'practice') {
      ctx.textAlign = 'right'
      ctx.font = font(21, 700)
      ctx.fillStyle = '#f8f0ff'
      ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 8
      ctx.fillText(fmtTime(this.stats.time), W - 82, 50)
      ctx.shadowBlur = 0

      if (hd.comboCount >= 2 && hd.comboT > 0) {
        const ca = clamp(hd.comboT / 0.45, 0, 1)
        const csc = 1 + hd.comboPop * 0.34
        ctx.save()
        ctx.translate(W - 82, 92)
        ctx.scale(csc, csc)
        ctx.globalAlpha = ca
        ctx.textAlign = 'right'
        ctx.font = font(34, 900)
        ctx.lineWidth = 5
        ctx.strokeStyle = 'rgba(10,3,18,0.92)'
        const cStr = `${hd.comboCount} HITS`
        ctx.strokeText(cStr, 0, 0)
        ctx.fillStyle = hd.comboCount >= 8 ? '#ffd166' : '#ff5a88'
        ctx.shadowColor = hd.comboCount >= 8 ? '#ffd166' : '#ff2a55'
        ctx.shadowBlur = 12
        ctx.fillText(cStr, 0, 0)
        ctx.shadowBlur = 0
        ctx.font = font(13, 700)
        ctx.fillStyle = '#f3e9ff'
        ctx.fillText(`${hd.comboDmg} DMG`, 0, 18)
        ctx.restore()
      }
    }

    // ---- Practice Sanctuary Header & Live Controls Checklist ----
    if (this.mode === 'practice') {
      const L = this.env.labels()
      // Title & hint banner safely below the top-left HP plate
      ctx.textAlign = 'center'
      ctx.font = font(21, 800)
      ctx.fillStyle = '#f8f0ff'
      ctx.shadowColor = 'rgba(138,77,255,0.85)'; ctx.shadowBlur = 12
      ctx.fillText(t('practiceStage'), W / 2, 46)
      ctx.shadowBlur = 0
      ctx.font = font(13, 600)
      ctx.fillStyle = '#dfd2f8'
      ctx.strokeStyle = 'rgba(6,2,14,0.92)'; ctx.lineWidth = 3.5
      ctx.strokeText(t('practiceHint'), W / 2, 92)
      ctx.fillText(t('practiceHint'), W / 2, 92)

      // Interactive two-line control chips (all bound keys on top, action below) that light up gold when tested
      const chips = [
        ['move', L.move, t('pActMove')],
        ['jump', L.jump, t('pActJump')],
        ['dash', L.dash, t('pActDash')],
        ['attack', L.attack, t('pActAttack')],
        ['guard', L.guard, t('pActGuard')],
      ]
      const gap = 10
      const ch = 46
      const cy = 106
      const widths = chips.map(([, keyTxt, actTxt]) => {
        ctx.font = font(13, 800)
        const kw = ctx.measureText(keyTxt).width
        ctx.font = font(12, 700)
        const aw = ctx.measureText('✦ ' + actTxt).width
        return Math.max(106, Math.ceil(Math.max(kw, aw)) + 26)
      })
      const maxTotalW = 760
      let totalW = widths.reduce((a, b) => a + b, 0) + (chips.length - 1) * gap
      if (totalW > maxTotalW) {
        const s = (maxTotalW - (chips.length - 1) * gap) / (totalW - (chips.length - 1) * gap)
        for (let i = 0; i < widths.length; i++) widths[i] = Math.floor(widths[i] * s)
        totalW = widths.reduce((a, b) => a + b, 0) + (chips.length - 1) * gap
      }
      let cx = (W - totalW) / 2
      for (let i = 0; i < chips.length; i++) {
        const [k, keyTxt, actTxt] = chips[i]
        const cw = widths[i]
        const done = !!(this.practiceTried && this.practiceTried[k])
        ctx.fillStyle = done ? 'rgba(68,26,52,0.88)' : 'rgba(14,7,26,0.82)'
        roundRect(ctx, cx, cy, cw, ch, 5); ctx.fill()
        ctx.strokeStyle = done ? '#ffd166' : 'rgba(200,180,235,0.45)'
        ctx.lineWidth = done ? 1.6 : 1
        ctx.stroke()

        ctx.fillStyle = done ? 'rgba(255,209,102,0.28)' : 'rgba(200,180,235,0.18)'
        ctx.fillRect(cx + 12, cy + 23, cw - 24, 1)

        ctx.font = font(13, 800)
        ctx.fillStyle = done ? '#fff2b2' : '#ffffff'
        ctx.fillText(keyTxt, cx + cw / 2, cy + 17, cw - 12)

        ctx.font = font(12, 700)
        ctx.fillStyle = done ? '#ffd166' : '#d8caf2'
        ctx.fillText((done ? '✦ ' : '') + actTxt, cx + cw / 2, cy + 38, cw - 12)

        cx += cw + gap
      }
    }

    // ---- Boss HP (Grand Bottom Plate with Layer 2 Hit Shake, Flash & Delayed Damage Trail!) ----
    if (b && this.state !== 'done') {
      const bShX = hd.bShake > 0.2 ? Math.sin(this.time * 105) * hd.bShake : 0
      const bShY = hd.bShake > 0.2 ? Math.cos(this.time * 120) * hd.bShake * 0.55 : 0
      const bw = 660, bx = (W - bw) / 2 + bShX, by = H - 44 + bShY
      ctx.globalAlpha = this.state === 'intro' ? clamp(this.stateT - 1, 0, 1) : b.dead ? Math.max(0, 1 - this.stateT) : 1
      const bbg = ctx.createLinearGradient(bx, by - 32, bx, by + 22)
      bbg.addColorStop(0, hd.bHitFlash > 0.08 ? 'rgba(65,18,45,0.9)' : 'rgba(16,7,26,0.86)')
      bbg.addColorStop(1, 'rgba(6,2,12,0.9)')
      ctx.fillStyle = bbg
      roundRect(ctx, bx - 18, by - 32, bw + 36, 54, 4); ctx.fill()
      ctx.strokeStyle = hd.bHitFlash > 0.08 ? '#ffffff' : b.phase2 ? '#ff4d8a' : 'rgba(232,196,106,0.72)'
      ctx.lineWidth = hd.bHitFlash > 0.08 ? 2.4 : 1.5
      ctx.stroke()
      diamond(bx - 18, by - 5, 5); diamond(bx + bw + 18, by - 5, 5)

      ctx.textAlign = 'center'
      ctx.font = font(16, 700)
      ctx.fillStyle = hd.bHitFlash > 0.15 ? '#ffd166' : '#f8f0ff'
      ctx.shadowColor = this.stage === 0 ? 'rgba(138,77,255,0.85)' : 'rgba(214,35,74,0.85)'
      ctx.shadowBlur = 10
      ctx.fillText(t(b.nameKey), W / 2 + bShX, by - 10)
      ctx.shadowBlur = 0

      ctx.fillStyle = '#120718'
      ctx.fillRect(bx, by, bw, 11)
      ctx.fillStyle = hd.bHitFlash > 0.08 ? '#ffffff' : 'rgba(255,220,140,0.92)'
      ctx.fillRect(bx, by, bw * clamp(b.hpShown / b.maxHp, 0, 1), 11)
      const bg = ctx.createLinearGradient(bx, 0, bx + bw, 0)
      if (this.stage <= 0) {
        bg.addColorStop(0, '#3a1a78'); bg.addColorStop(0.55, '#8a4dff'); bg.addColorStop(1, '#7fe8ff')
      } else {
        bg.addColorStop(0, '#4c0a24'); bg.addColorStop(0.55, '#c41c3e'); bg.addColorStop(1, '#ff6b8a')
      }
      ctx.fillStyle = bg
      const bFill = bw * clamp(b.hp / b.maxHp, 0, 1)
      ctx.fillRect(bx, by, bFill, 11)
      if (hd.bHitFlash > 0.05) {
        ctx.fillStyle = `rgba(255,255,255,${hd.bHitFlash * 0.72})`
        ctx.fillRect(bx, by, bFill, 11)
      }
      ctx.fillStyle = 'rgba(255,255,255,0.3)'
      ctx.fillRect(bx, by, bFill, 3)
      ctx.strokeStyle = 'rgba(232,196,106,0.45)'
      ctx.strokeRect(bx - 0.5, by - 0.5, bw + 1, 12)
      // Phase 2 threshold diamond marker
      diamond(bx + bw * 0.5, by + 5.5, 5, '#ffd166')
      ctx.globalAlpha = 1
    }
    // intro banner (harmonized cleanly below the anime cut-in portrait)
    if (this.banner && this.banner.t < 3.2) {
      const k = this.banner.t
      const a = k < 0.45 ? k / 0.45 : k > 2.6 ? Math.max(0, 1 - (k - 2.6) / 0.6) : 1
      ctx.globalAlpha = a
      const y = H * 0.58
      const gr = ctx.createLinearGradient(0, 0, W, 0)
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(8,3,16,0.82)'); gr.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = gr
      ctx.fillRect(0, y - 54, W, 108)
      ctx.strokeStyle = this.stage === 0 ? '#8a4dff' : '#d6234a'
      ctx.lineWidth = 1.6
      const lw = 540 * easeOut(Math.min(1, k * 1.6))
      ctx.beginPath(); ctx.moveTo(W / 2 - lw, y - 52); ctx.lineTo(W / 2 + lw, y - 52); ctx.moveTo(W / 2 - lw, y + 52); ctx.lineTo(W / 2 + lw, y + 52); ctx.stroke()
      ctx.textAlign = 'center'
      ctx.fillStyle = '#e6daf8'
      ctx.font = font(17, 600)
      ctx.fillText(t(this.banner.stage), W / 2, y - 20)
      ctx.fillStyle = '#ffffff'
      ctx.font = font(42, 800)
      ctx.shadowColor = this.stage === 0 ? '#8a4dff' : '#ff2a55'
      ctx.shadowBlur = 22
      ctx.fillText(t(this.banner.name), W / 2 + (1 - easeOut(Math.min(1, k * 2))) * 60, y + 28)
      ctx.shadowBlur = 0
      ctx.globalAlpha = 1
    }
    // skill name banner
    if (this.skillBanner) {
      const k = this.skillBanner.t
      const a = k < 0.15 ? k / 0.15 : k > 1.4 ? Math.max(0, 1 - (k - 1.4) / 0.4) : 1
      ctx.globalAlpha = a
      const big = this.skillBanner.big
      const y = big ? 132 : 98
      const wdt = big ? 520 : 340
      const sg = ctx.createLinearGradient(W / 2 - wdt / 2, 0, W / 2 + wdt / 2, 0)
      sg.addColorStop(0, 'rgba(10,4,18,0.1)')
      sg.addColorStop(0.2, 'rgba(12,4,22,0.86)')
      sg.addColorStop(0.8, 'rgba(12,4,22,0.86)')
      sg.addColorStop(1, 'rgba(10,4,18,0.1)')
      ctx.fillStyle = sg
      ctx.beginPath(); ctx.moveTo(W / 2 - wdt / 2 - 24, y - 24); ctx.lineTo(W / 2 + wdt / 2 + 24, y - 24); ctx.lineTo(W / 2 + wdt / 2, y + 14); ctx.lineTo(W / 2 - wdt / 2, y + 14); ctx.closePath(); ctx.fill()
      ctx.strokeStyle = this.stage === 0 ? '#a855ff' : '#e83058'
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.font = font(big ? 30 : 21, 800)
      ctx.shadowColor = this.stage === 0 ? '#8a4dff' : '#ff2a55'
      ctx.shadowBlur = 12
      ctx.fillStyle = big ? '#ffd6e6' : '#f8f0ff'
      ctx.fillText(t(this.skillBanner.key), W / 2, y + 3)
      ctx.shadowBlur = 0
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
    // tutorial (show cleanly once intro cut-in finishes)
    if (this.tutorial > 0 && this.state === 'fight' && !this.cutinData) {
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
// where the face is in each portrait (fraction of width, height): the cut-in strip centres on it
const PORTRAIT_FOCUS = { shigure: [0.52, 0.2], vermilla: [0.68, 0.6] }
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}
