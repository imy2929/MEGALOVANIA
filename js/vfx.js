// maneki-vfx inspired 2D anime VFX & Dynamic Action Camera engine:
// - Dynamic 2.5D Camera: subtle framing/zoom, parallax depth, micro-tilt, directional spring punch & trauma shake
// - Non-uniform Eased Afterimages ("緩急のある残像"): dense launch/brake clusters + high-speed stretch gap
// - Midpoint-displacement fractal lightning with tapering forks, stepped strike_rate & after-flickers
// - Multi-band anime slash smears (slash_smear_2d), piercing lance cones, hit-cross bursts, guard deflects
// - Perspective/radial anime shock rings, ground scorch decals, lingering ionized slash residue, dust puffs
// - Anime impact frames (1-3 frame dim/flash + radial speed lines)

import { W, H, GROUND, drawCharacter } from './art.js'

const TAU = Math.PI * 2
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const lerp = (a, b, t) => a + (b - a) * t
const easeOut = (t) => 1 - Math.pow(1 - t, 3)

// Fast deterministic seeded PRNG (matching maneki-vfx's deterministic strike_rate hashing)
function makeRng(seed) {
  let s = (Math.floor(seed) ^ 0x9e3779b9) >>> 0
  if (s === 0) s = 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

// Cached soft radial glow sprites
const glowCache = new Map()
export function glowSprite(color) {
  let c = glowCache.get(color)
  if (c) return c
  c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  gr.addColorStop(0, color)
  gr.addColorStop(0.32, color + '99')
  gr.addColorStop(0.68, color + '28')
  gr.addColorStop(1, color + '00')
  g.fillStyle = gr
  g.fillRect(0, 0, 64, 64)
  glowCache.set(color, c)
  return c
}
export function drawGlow(ctx, x, y, r, color, a = 1) {
  if (a <= 0.005 || r <= 0.5) return
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = clamp(a, 0, 1)
  ctx.drawImage(glowSprite(color), x - r, y - r, r * 2, r * 2)
  ctx.restore()
}

// Evaluate a stepped (hold) or linear curve [[t, v], ...]
export function sampleCurve(keys, u, hold = false) {
  if (u <= keys[0][0]) return keys[0][1]
  for (let i = 0; i < keys.length - 1; i++) {
    const [t0, v0] = keys[i], [t1, v1] = keys[i + 1]
    if (u <= t1) {
      if (hold) return v0
      const f = (u - t0) / Math.max(1e-5, t1 - t0)
      return v0 + (v1 - v0) * f
    }
  }
  return keys[keys.length - 1][1]
}

// =====================================================================
// 0. Dynamic 2D Action Camera (Perspective Framing, Zoom, Parallax, Directional Punch & Trauma Shake)
// =====================================================================
export class ActionCamera {
  constructor() {
    this.reset()
  }
  reset() {
    this.x = W * 0.5
    this.y = H * 0.5
    this.zoom = 1.04
    this.tx = W * 0.5
    this.ty = H * 0.5
    this.tzoom = 1.04

    // Transient zoom punch & Dutch roll tilt
    this.zoomPunch = 0
    this.zoomPunchV = 0
    this.tilt = 0
    this.tiltV = 0

    // Directional impact recoil punch (spring-damped!)
    this.px = 0
    this.py = 0
    this.pvx = 0
    this.pvy = 0

    // High-frequency trauma shake
    this.trauma = 0
    this.shakeX = 0
    this.shakeY = 0
    this.shakeRot = 0
    this.noiseT = 0

    // Temporary focus override (e.g. Parry clash, Phase 2 awakening, Boss defeat)
    this.overrideT = 0
    this.overrideX = W * 0.5
    this.overrideY = H * 0.5
    this.overrideZoom = 1.12
  }

  // Directional velocity kick (e.g. horizontal on slash, downward on Eclipse Bell slam)
  punch(dx, dy, tiltRad = 0) {
    this.pvx += dx
    this.pvy += dy
    this.tiltV += tiltRad
  }

  // Add rotational + positional camera trauma (0..1+)
  addTrauma(amount) {
    this.trauma = clamp(this.trauma + amount, 0, 1.35)
  }

  // Brief zoom-in punch on heavy hits, parries, finishers
  addZoomPunch(amount, tiltRad = 0) {
    this.zoomPunchV += amount * 9.5
    this.tiltV += tiltRad
  }

  // Briefly lock/bias framing toward an iconic clash point
  focusMoment(x, y, zoom = 1.14, dur = 0.35) {
    this.overrideX = x
    this.overrideY = y
    this.overrideZoom = zoom
    this.overrideT = Math.max(this.overrideT, dur)
  }

  update(dt, rawDt, target = {}) {
    const {
      player = null,
      boss = null,
      wideSpectacle = false,
      practice = false,
    } = target

    this.noiseT += rawDt * 42

    // Compute subtle dynamic framing target
    if (this.overrideT > 0) {
      this.overrideT = Math.max(0, this.overrideT - rawDt)
      this.tx = this.overrideX
      this.ty = this.overrideY
      this.tzoom = this.overrideZoom
    } else if (practice && player) {
      // Gentle tracking across the shrine & boss mirror portals
      this.tx = lerp(W * 0.5, player.x + player.dir * 38, 0.42)
      this.ty = lerp(H * 0.5, player.y - 165, 0.22)
      this.tzoom = 1.055
    } else if (player && boss && boss.visible && !boss.dead) {
      const dist = Math.hypot(player.x - boss.x, (player.y - boss.y) * 0.7)
      // Weighted midpoint slightly favoring Noctia + look-ahead
      const midX = player.x * 0.56 + boss.x * 0.44 + player.dir * 24
      const midY = (player.y * 0.55 + boss.y * 0.45) - 145
      this.tx = lerp(W * 0.5, midX, 0.52)
      this.ty = lerp(H * 0.5, midY, 0.32)

      // Subtle dynamic perspective zoom: tightens in close-quarters, pulls wide during arena ultimates!
      if (wideSpectacle) {
        this.tzoom = 1.02
        this.tx = lerp(this.tx, W * 0.5, 0.5)
        this.ty = lerp(this.ty, H * 0.47, 0.4)
      } else {
        const closeFactor = clamp(1 - (dist - 220) / 560, 0, 1)
        this.tzoom = lerp(1.03, 1.115, closeFactor)
      }
    } else if (player) {
      this.tx = lerp(W * 0.5, player.x + player.dir * 32, 0.45)
      this.ty = H * 0.49
      this.tzoom = 1.05
    }

    // Smooth camera tracking
    const trackRate = 1 - Math.exp(-5.4 * rawDt)
    const zoomRate = 1 - Math.exp(-4.8 * rawDt)
    this.x = lerp(this.x, this.tx, trackRate)
    this.y = lerp(this.y, this.ty, trackRate)
    this.zoom = lerp(this.zoom, this.tzoom, zoomRate)

    // Spring physics for directional impact punch (snappy kick + crisp damped rebound)
    const kSpring = 240
    const kDamp = 18
    this.pvx += (-kSpring * this.px - kDamp * this.pvx) * rawDt
    this.pvy += (-kSpring * this.py - kDamp * this.pvy) * rawDt
    this.px += this.pvx * rawDt
    this.py += this.pvy * rawDt
    this.px = clamp(this.px, -42, 42)
    this.py = clamp(this.py, -34, 34)

    // Spring physics for zoom punch & micro Dutch tilt
    this.zoomPunchV += (-130 * this.zoomPunch - 15 * this.zoomPunchV) * rawDt
    this.zoomPunch = clamp(this.zoomPunch + this.zoomPunchV * rawDt, -0.04, 0.14)

    this.tiltV += (-160 * this.tilt - 14 * this.tiltV) * rawDt
    this.tilt = clamp(this.tilt + this.tiltV * rawDt, -0.036, 0.036)

    // Decaying trauma shake (quadratic falloff feels heavy at start and clean at tail)
    this.trauma = Math.max(0, this.trauma - rawDt * 2.1)
    const sh = this.trauma * this.trauma
    this.shakeX = (Math.sin(this.noiseT * 1.7) * 0.6 + Math.cos(this.noiseT * 3.1) * 0.4) * sh * 22
    this.shakeY = (Math.cos(this.noiseT * 2.3) * 0.6 + Math.sin(this.noiseT * 3.9) * 0.4) * sh * 18
    this.shakeRot = Math.sin(this.noiseT * 2.9) * sh * 0.016
  }

  get effectiveZoom() {
    return clamp(this.zoom + this.zoomPunch, 1.015, 1.24)
  }

  // Clamped view center so zoomed/tilted camera NEVER exposes black edges outside the arena!
  getClampedCenter(z) {
    const halfW = (W * 0.5) / z
    const halfH = (H * 0.5) / z
    const padX = Math.max(0, W * 0.5 - halfW)
    const padY = Math.max(0, H * 0.5 - halfH)
    return {
      cx: clamp(this.x, W * 0.5 - padX, W * 0.5 + padX),
      cy: clamp(this.y, H * 0.5 - padY, H * 0.5 + padY),
    }
  }

  // Apply background parallax transform (subtle 2.5D depth behind fighters!)
  applyParallax(ctx, parallax = 0.42) {
    const z = lerp(1.02, this.effectiveZoom, parallax * 0.85)
    const { cx, cy } = this.getClampedCenter(this.effectiveZoom)
    const ox = (cx - W * 0.5) * parallax
    const oy = (cy - H * 0.5) * parallax
    ctx.translate(W * 0.5 + (this.px + this.shakeX) * parallax, H * 0.5 + (this.py + this.shakeY) * parallax)
    ctx.rotate((this.tilt + this.shakeRot) * parallax)
    ctx.scale(z, z)
    ctx.translate(-(W * 0.5 + ox), -(H * 0.5 + oy))
  }

  // Apply main arena world transform
  applyWorld(ctx) {
    const z = this.effectiveZoom
    const { cx, cy } = this.getClampedCenter(z)
    ctx.translate(W * 0.5 + this.px + this.shakeX, H * 0.5 + this.py + this.shakeY)
    ctx.rotate(this.tilt + this.shakeRot)
    ctx.scale(z, z)
    ctx.translate(-cx, -cy)
  }
}

// =====================================================================
// 1. Non-Uniform Eased Afterimage Helpers ("緩急のある残像")
// =====================================================================
// Generates non-linear anime spacing stops: tight cluster at departure/arrival + wide explosive speed gap!
export function buildEasedTrailStops(count = 6, mode = 'easeInOut') {
  const stops = []
  for (let i = 0; i < count; i++) {
    const u = count <= 1 ? 0.5 : i / (count - 1)
    let pos
    let stretch
    let alphaScale
    if (mode === 'burst') {
      // Explosive launch: tight near origin, accelerating rapidly outward (0, 0.04, 0.14, 0.34, 0.65, 1.0)
      pos = Math.pow(u, 2.35)
      stretch = 1.0 + Math.sin(u * Math.PI) * 0.38
      alphaScale = 0.45 + u * 0.65
    } else if (mode === 'brake') {
      // Sudden arrival brake: wide gap early, dense overlapping echoes as character slams to a halt
      pos = 1 - Math.pow(1 - u, 2.5)
      stretch = 1.0 + Math.pow(1 - u, 1.3) * 0.36
      alphaScale = 0.35 + u * 0.72
    } else {
      // Classic anime S-curve ("緩→急→緩"): tight departure + wide blazing middle gap + crisp brake!
      // Remap u through inverse smoothstep / power S-curve so points cluster at 0 & 1 and separate widely at 0.5!
      pos = u < 0.5
        ? 0.5 * Math.pow(u * 2, 2.15)
        : 1 - 0.5 * Math.pow((1 - u) * 2, 2.15)
      // Peak horizontal speed-stretch right across the wide center void!
      const midSpeed = Math.sin(u * Math.PI)
      stretch = 1.0 + midSpeed * 0.42
      alphaScale = 0.5 + 0.5 * (1 - midSpeed * 0.38)
    }
    stops.push({
      pos,
      stretch,
      alphaScale,
      lifeScale: 0.68 + u * 0.52, // older tail dissolves first so motion reads forward!
    })
  }
  return stops
}

// Normalized progress milestones for real-time dashes/flickers (non-uniform: tight start -> wide middle -> tight brake!)
export const DASH_EASED_MILESTONES = [
  { u: 0.03, stretch: 1.06, life: 0.24, alpha: 0.85 },
  { u: 0.11, stretch: 1.18, life: 0.28, alpha: 0.78 },
  { u: 0.28, stretch: 1.34, life: 0.32, alpha: 0.66 },
  { u: 0.68, stretch: 1.28, life: 0.38, alpha: 0.80 },
  { u: 0.87, stretch: 1.12, life: 0.42, alpha: 0.90 },
  { u: 0.96, stretch: 1.04, life: 0.46, alpha: 0.96 },
]

// =====================================================================
// 2. Midpoint-Displacement Fractal Lightning (maneki-vfx beam shape="jagged")
// =====================================================================
function midpointSubdivide(x1, y1, x2, y2, detail, jitter, roughness, rng) {
  let pts = [[x1, y1], [x2, y2]]
  const len = Math.hypot(x2 - x1, y2 - y1)
  let disp = len * jitter
  for (let d = 0; d < detail; d++) {
    const next = [pts[0]]
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1]
      const mx = (ax + bx) * 0.5, my = (ay + by) * 0.5
      const dx = bx - ax, dy = by - ay
      const segL = Math.hypot(dx, dy) || 1
      const nx = -dy / segL, ny = dx / segL
      const off = (rng() * 2 - 1) * disp
      next.push([mx + nx * off, my + ny * off])
      next.push(pts[i + 1])
    }
    pts = next
    disp *= roughness
  }
  return pts
}

export function buildFractalBolt(x1, y1, x2, y2, opt = {}) {
  const detail = opt.detail ?? 5
  const jitter = opt.jitter ?? 0.16
  const roughness = opt.roughness ?? 0.6
  const branches = opt.branches ?? 3
  const branchLen = opt.branchLength ?? 0.32
  const branchAng = ((opt.branchAngle ?? 42) * Math.PI) / 180
  const rng = makeRng(opt.seed ?? 1)

  const main = midpointSubdivide(x1, y1, x2, y2, detail, jitter, roughness, rng)
  const mainAng = Math.atan2(y2 - y1, x2 - x1)
  const mainLen = Math.hypot(x2 - x1, y2 - y1)
  const forks = []

  for (let b = 0; b < branches; b++) {
    const u = 0.18 + (b / Math.max(1, branches)) * 0.62 + (rng() - 0.5) * 0.12
    const idx = clamp(Math.floor(u * (main.length - 1)), 1, main.length - 2)
    const [sx, sy] = main[idx]
    const side = (b % 2 === 0 ? 1 : -1) * (rng() < 0.8 ? 1 : -1)
    const ang = mainAng + side * (branchAng * (0.65 + rng() * 0.6))
    const flen = mainLen * branchLen * (0.65 + rng() * 0.55)
    const ex = sx + Math.cos(ang) * flen
    const ey = sy + Math.sin(ang) * flen
    const fpts = midpointSubdivide(sx, sy, ex, ey, Math.max(3, detail - 1), jitter * 1.15, roughness, rng)
    forks.push({ u, pts: fpts, widthScale: 0.52 })

    if (flen > 55 && rng() < 0.65) {
      const sidx = Math.floor(fpts.length * (0.35 + rng() * 0.3))
      const [ssx, ssy] = fpts[sidx]
      const sang = ang - side * (branchAng * (0.5 + rng() * 0.5))
      const sflen = flen * (0.42 + rng() * 0.25)
      const spts = midpointSubdivide(ssx, ssy, ssx + Math.cos(sang) * sflen, ssy + Math.sin(sang) * sflen, 3, jitter * 1.1, roughness, rng)
      forks.push({ u: u + 0.08, pts: spts, widthScale: 0.3 })
    }
  }
  return { main, forks }
}

// Draw a 3-layer stacked emission fractal bolt (secondary bloom sheath -> primary -> hot white core)
export function drawFractalBolt(ctx, bolt, opt = {}) {
  const {
    core = '#ffffff',
    primary = '#7fe8ff',
    secondary = '#7a3dff',
    width = 5,
    alpha = 1,
    reach = 1,
    taperEnd = false,
  } = opt
  if (alpha <= 0.01 || reach <= 0.01) return

  const strokePath = (pts, maxU, w, col, a, taper = false) => {
    const count = Math.max(2, Math.ceil(pts.length * clamp(maxU, 0, 1)))
    ctx.strokeStyle = col
    ctx.globalAlpha = clamp(a, 0, 1)
    if (!taper) {
      ctx.lineWidth = w
      ctx.beginPath()
      ctx.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < count; i++) ctx.lineTo(pts[i][0], pts[i][1])
      ctx.stroke()
    } else {
      for (let i = 0; i < count - 1; i++) {
        const k = i / Math.max(1, pts.length - 1)
        ctx.lineWidth = Math.max(0.7, w * (1 - k * 0.78))
        ctx.beginPath()
        ctx.moveTo(pts[i][0], pts[i][1])
        ctx.lineTo(pts[i + 1][0], pts[i + 1][1])
        ctx.stroke()
      }
    }
  }

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  strokePath(bolt.main, reach, width * 4.4, secondary, alpha * 0.32, taperEnd)
  for (const f of bolt.forks) {
    if (reach >= f.u) strokePath(f.pts, (reach - f.u) / Math.max(0.08, 1 - f.u), width * 3.2 * f.widthScale, secondary, alpha * 0.28, true)
  }

  strokePath(bolt.main, reach, width * 1.65, primary, alpha * 0.9, taperEnd)
  for (const f of bolt.forks) {
    if (reach >= f.u) strokePath(f.pts, (reach - f.u) / Math.max(0.08, 1 - f.u), width * 1.3 * f.widthScale, primary, alpha * 0.85, true)
  }

  strokePath(bolt.main, reach, Math.max(1.2, width * 0.52), core, alpha, taperEnd)
  for (const f of bolt.forks) {
    if (reach >= f.u) strokePath(f.pts, (reach - f.u) / Math.max(0.08, 1 - f.u), Math.max(0.8, width * 0.45 * f.widthScale), core, alpha * 0.92, true)
  }

  ctx.restore()
}

// =====================================================================
// 3. Anamorphic 4/8-Point Star Gleam & Sleek Anime Sightlines / Razor Cuts
// =====================================================================
export function drawAnamorphicGleam(ctx, x, y, r, primary = '#7fe8ff', secondary = '#7a3dff', alpha = 1, rot = 0) {
  if (alpha <= 0.01 || r <= 1) return
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.globalCompositeOperation = 'lighter'

  drawGlow(ctx, 0, 0, r * 1.15, secondary, alpha * 0.55)
  drawGlow(ctx, 0, 0, r * 0.6, primary, alpha * 0.85)

  const drawSpike = (ang, len, halfW, col, a) => {
    ctx.save()
    ctx.rotate(ang)
    ctx.globalAlpha = clamp(a, 0, 1)
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.moveTo(-len, 0)
    ctx.quadraticCurveTo(0, -halfW, len, 0)
    ctx.quadraticCurveTo(0, halfW, -len, 0)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  drawSpike(0, r * 1.85, r * 0.14, primary, alpha * 0.85)
  drawSpike(Math.PI / 2, r * 1.2, r * 0.11, primary, alpha * 0.85)
  drawSpike(Math.PI / 4, r * 0.72, r * 0.08, secondary, alpha * 0.65)
  drawSpike(-Math.PI / 4, r * 0.72, r * 0.08, secondary, alpha * 0.65)

  drawSpike(0, r * 1.35, r * 0.06, '#ffffff', alpha)
  drawSpike(Math.PI / 2, r * 0.88, r * 0.055, '#ffffff', alpha)
  ctx.globalAlpha = clamp(alpha, 0, 1)
  ctx.fillStyle = '#ffffff'
  ctx.beginPath(); ctx.arc(0, 0, r * 0.13, 0, TAU); ctx.fill()
  ctx.restore()
}

// Replaces old flat dashed telegraph lines! Converging twin laser hairlines pinching into lock-on + sliding focus diamonds.
export function drawSightline(ctx, x1, y1, x2, y2, k, color = '#7fe8ff', t = 0) {
  const p = clamp(k, 0, 1)
  if (p >= 1) return
  const dx = x2 - x1, dy = y2 - y1
  const len = Math.hypot(dx, dy)
  if (len < 2) return
  const nx = -dy / len, ny = dx / len
  const spread = (1 - easeOut(p)) * 18 // wide twin rails pinch down to 0px right before strike!
  const pulse = 0.72 + 0.28 * Math.sin(t * 44)

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'

  // Soft converging inner ribbon
  ctx.fillStyle = color
  ctx.globalAlpha = (0.04 + p * 0.14) * pulse
  ctx.beginPath()
  ctx.moveTo(x1 + nx * (spread + 2), y1 + ny * (spread + 2))
  ctx.lineTo(x2 + nx * (spread + 2), y2 + ny * (spread + 2))
  ctx.lineTo(x2 - nx * (spread + 2), y2 - ny * (spread + 2))
  ctx.lineTo(x1 - nx * (spread + 2), y1 - ny * (spread + 2))
  ctx.closePath()
  ctx.fill()

  // Twin converging razor rails
  ctx.strokeStyle = color
  ctx.lineWidth = 1.2 + p * 1.4
  ctx.globalAlpha = (0.28 + p * 0.62) * pulse
  for (const s of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(x1 + nx * spread * s, y1 + ny * spread * s)
    ctx.lineTo(x2 + nx * spread * s, y2 + ny * spread * s)
    ctx.stroke()
  }

  // Hot white center lock-on filament sharpening in final 35%
  if (p > 0.45) {
    const lk = (p - 0.45) / 0.55
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 0.8 + lk * 1.6
    ctx.globalAlpha = lk * 0.95
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke()
  }

  // Sliding diamond focus ticks racing down the sightline
  const ticks = 4
  const ang = Math.atan2(dy, dx)
  for (let i = 0; i < ticks; i++) {
    const u = ((t * 1.8 + i / ticks) % 1)
    const tx = x1 + dx * u, ty = y1 + dy * u
    ctx.save()
    ctx.translate(tx, ty)
    ctx.rotate(ang)
    ctx.fillStyle = '#ffffff'
    ctx.globalAlpha = (0.35 + p * 0.55) * Math.sin(u * Math.PI)
    const sz = 4 + p * 4
    ctx.beginPath()
    ctx.moveTo(sz * 1.6, 0); ctx.lineTo(0, sz * 0.45); ctx.lineTo(-sz * 1.6, 0); ctx.lineTo(0, -sz * 0.45)
    ctx.closePath(); ctx.fill()
    ctx.restore()
  }

  ctx.restore()
}

// Replaces old flat straight drawSlashLine! Tapered spindle anime cut-flash with dark contrast cut + blinding razor core!
export function drawRazorCut(ctx, x1, y1, x2, y2, width, k, primary = '#7fe8ff', secondary = '#8a3dff') {
  const a = clamp(k, 0, 1)
  if (a <= 0.01) return
  const dx = x2 - x1, dy = y2 - y1
  const len = Math.hypot(dx, dy)
  if (len < 4) return
  const ang = Math.atan2(dy, dx)
  const mx = (x1 + x2) * 0.5, my = (y1 + y2) * 0.5
  const halfL = len * 0.5
  const halfW = width * (0.35 + a * 0.85)

  const drawSpindle = (hw, fill, alpha, comp) => {
    ctx.globalCompositeOperation = comp
    ctx.globalAlpha = clamp(alpha, 0, 1)
    ctx.fillStyle = fill
    ctx.beginPath()
    ctx.moveTo(-halfL, 0)
    ctx.quadraticCurveTo(0, -hw, halfL, 0)
    ctx.quadraticCurveTo(0, hw, -halfL, 0)
    ctx.closePath()
    ctx.fill()
  }

  ctx.save()
  ctx.translate(mx, my)
  ctx.rotate(ang)
  // Dark void slice backing for anime pop
  drawSpindle(halfW * 1.15, '#070210', a * 0.55, 'source-over')
  // Secondary bloom envelope
  drawSpindle(halfW * 1.85, secondary, a * 0.45, 'lighter')
  // Primary luminous blade tear
  drawSpindle(halfW * 0.95, primary, a * 0.92, 'lighter')
  // Blinding white razor heart
  drawSpindle(Math.max(1.5, halfW * 0.36), '#ffffff', a, 'lighter')
  ctx.restore()
}

// =====================================================================
// 4. Electric Crackle Aura (maneki-vfx electric_crackle_2d around weapon/character)
// =====================================================================
export function drawElectricCrackle(ctx, x, y, radius, time, palette = {}, intensity = 1) {
  const { core = '#ffffff', primary = '#9fe6ff', secondary = '#7a4dff' } = palette
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'

  const flick = 0.62 + 0.38 * Math.sin(Math.floor(time * 14) * 3.7)
  drawGlow(ctx, x, y, radius * 1.25, secondary, 0.34 * flick * intensity)
  drawGlow(ctx, x, y, radius * 0.45, primary, 0.48 * flick * intensity)

  const arcConfigs = [
    { ang: -0.4, len: 1.0, rate: 18, seed: 11, duty: 0.7 },
    { ang: 2.35, len: 0.92, rate: 22, seed: 12, duty: 0.65 },
    { ang: -2.1, len: 0.88, rate: 16, seed: 13, duty: 0.6 },
    { ang: 0.95, len: 0.95, rate: 24, seed: 14, duty: 0.65 },
  ]
  for (const ac of arcConfigs) {
    const step = Math.floor(time * ac.rate)
    const h = Math.sin(step * 12.9898 + ac.seed * 78.233) * 43758.5453
    const frac = h - Math.floor(h)
    if (frac > ac.duty) continue
    const a = ac.ang + (frac - 0.35) * 1.4
    const L = radius * ac.len * (0.7 + frac * 0.55)
    const bolt = buildFractalBolt(x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, {
      detail: 4, jitter: 0.28, roughness: 0.64, branches: 2, branchLength: 0.34,
      seed: step * 31 + ac.seed,
    })
    drawFractalBolt(ctx, bolt, { core, primary, secondary, width: 2.4 * intensity, alpha: (0.65 + 0.35 * frac) * intensity, taperEnd: true })
  }
  ctx.restore()
}

// =====================================================================
// 5. Multi-Band Anime Slash Smear (maneki-vfx slash_smear_2d!)
// =====================================================================
export function drawSlashSmear(ctx, x, y, dir, radius, a0, a1, prog, palette = {}) {
  const {
    core = '#ffffff',
    primary = '#ff3868',
    secondary = '#8a0e32',
    dark = '#14030c',
  } = palette
  const k = clamp(prog, 0, 1)
  const snap = easeOut(Math.min(1, k * 2.15))
  const head = lerp(a0, a1, snap)
  const tail = lerp(a0, a1, Math.pow(clamp((k - 0.14) / 0.86, 0, 1), 1.4))
  const alpha = k < 0.12 ? 1 : clamp(1 - (k - 0.12) / 0.88, 0, 1)
  if (alpha <= 0.01 || Math.abs(head - tail) < 0.04) return

  const ccw = a1 < a0
  const thick = radius * (0.4 * (1 - k * 0.55))

  ctx.save()
  ctx.translate(x, y)
  ctx.scale(dir, 1)

  const crescentPath = (rOut, widthPx, shift = 0) => {
    const N = 22
    ctx.beginPath()
    for (let i = 0; i <= N; i++) {
      const u = i / N
      const ang = lerp(tail, head, u) + shift
      const px = Math.cos(ang) * rOut
      const py = Math.sin(ang) * rOut
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    for (let i = N; i >= 0; i--) {
      const u = i / N
      const ang = lerp(tail, head, u) + shift
      const env = Math.sin(u * Math.PI) * Math.pow(u, 0.35)
      const rIn = Math.max(4, rOut - widthPx * env)
      ctx.lineTo(Math.cos(ang) * rIn, Math.sin(ang) * rIn)
    }
    ctx.closePath()
  }

  // Band 0: Dark contrast backing
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = alpha * 0.58
  ctx.fillStyle = dark
  crescentPath(radius * 0.96, thick * 1.18)
  ctx.fill()

  // Band 1: Outer secondary energy glow
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = alpha * 0.72
  ctx.fillStyle = secondary
  crescentPath(radius * 1.05, thick * 1.28)
  ctx.fill()

  // Band 2: Hard-edged saturated primary body
  ctx.globalAlpha = alpha * 0.94
  ctx.fillStyle = primary
  crescentPath(radius, thick * 0.84)
  ctx.fill()

  // Band 3: Streaking speed-fiber lines inside the smear
  ctx.strokeStyle = core
  ctx.globalAlpha = alpha * 0.58
  ctx.lineWidth = 1.6
  for (let s = 0; s < 3; s++) {
    const rf = radius * (0.76 + s * 0.08)
    const u0 = clamp(0.18 + s * 0.14 + k * 0.35, 0, 0.9)
    const u1 = clamp(0.75 + s * 0.08, u0 + 0.05, 1)
    ctx.beginPath()
    ctx.arc(0, 0, rf, lerp(tail, head, u0), lerp(tail, head, u1), ccw)
    ctx.stroke()
  }

  // Band 4: Hot razor-white leading outer edge
  ctx.globalAlpha = alpha
  ctx.fillStyle = core
  crescentPath(radius * 1.01, Math.max(3.5, thick * 0.25))
  ctx.fill()

  // Echo Arc (2 frames late, stepped fade)
  if (k > 0.1 && k < 0.72) {
    const ek = (k - 0.1) / 0.62
    const eAlpha = ek < 0.33 ? 0.78 : ek < 0.66 ? 0.44 : 0.18
    ctx.globalAlpha = eAlpha
    ctx.fillStyle = primary
    crescentPath(radius * 1.17, Math.max(3, thick * 0.28 * (1 - ek * 0.5)), ccw ? 0.08 : -0.08)
    ctx.fill()
  }

  // Anamorphic 4-point blade-tip gleam
  if (k > 0.08 && k < 0.55) {
    const gk = 1 - Math.abs((k - 0.22) / 0.26)
    if (gk > 0) {
      const tx = Math.cos(head) * radius
      const ty = Math.sin(head) * radius
      drawAnamorphicGleam(ctx, tx, ty, 40 * gk, primary, secondary, gk, head + 0.4)
    }
  }

  ctx.restore()
}

// =====================================================================
// 6. Stylish Chromatic-Split Velocity-Stretched Phantom ("緩急＋幻影のかっこよさ"!)
// =====================================================================
export function drawPhantom(ctx, a, time) {
  const k = clamp(a.life / a.max, 0, 1) // 1 = newborn, 0 = dissolved
  if (k <= 0.01) return

  const c1 = a.color || '#7fe8ff'
  const c2 = a.color2 || (a.spec.id === 'shigure' ? '#8a3dff' : a.spec.id === 'vermilla' ? '#ff1e4a' : '#ff2a55')
  const alphaMult = a.alphaScale ?? 1
  const stretch = a.stretch ?? 1
  const split = ((1 - k) * 16 + 4) * stretch // faster phantoms split wider chromatically!
  const driftX = (a.vx || 0) * (1 - k) * 0.15

  // Build velocity-stretched pose so high-speed middle phantoms visibly elongate!
  const p = stretch !== 1
    ? { ...a.pose, scaleX: (a.pose.scaleX || 1) * stretch, scaleY: (a.pose.scaleY || 1) / Math.sqrt(stretch) }
    : a.pose

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'

  // Back cooler/darker chromatic shadow phantom
  ctx.globalAlpha = k * 0.48 * alphaMult
  drawCharacter(ctx, a.spec, p, a.x - a.dir * split + driftX, a.y - (1 - k) * 4, a.dir, c2, 0)
  // Front bright luminous phantom
  ctx.globalAlpha = k * 0.65 * alphaMult
  drawCharacter(ctx, a.spec, p, a.x + a.dir * (split * 0.45) + driftX, a.y, a.dir, c1, 0)

  // Crisp hot-white core flash on fresh phantoms
  if (k > 0.58) {
    ctx.globalAlpha = (k - 0.58) * 0.95 * alphaMult
    drawCharacter(ctx, a.spec, p, a.x + driftX, a.y, a.dir, '#ffffff', 0)
  }

  // Horizontal anime speed-dissolve slash lines (longer on high-speed stretched phantoms!)
  const cy = a.y - a.spec.renderH * 0.52
  ctx.strokeStyle = c1
  ctx.lineWidth = 1.6
  ctx.globalAlpha = k * 0.68 * alphaMult
  for (let i = 0; i < 4; i++) {
    const sy = cy + (i - 1.5) * 28 + Math.sin(a.seed * 19 + i * 5) * 8
    const slen = (34 + ((a.seed * 97 + i * 31) % 48)) * stretch * (0.45 + k * 0.85)
    const sx = a.x - a.dir * (10 + (1 - k) * 38)
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(sx - a.dir * slen, sy)
    ctx.stroke()
  }

  // Piercing glowing eye glint lingering in the phantom!
  if (k > 0.25 && a.eyeGlint) {
    const ex = a.x + a.dir * 12 * stretch + driftX
    const ey = a.y - a.spec.renderH * 0.78
    drawAnamorphicGleam(ctx, ex, ey, 16 * k, a.spec.eyeGlow || c1, c2, k * 0.88 * alphaMult, 0)
  }

  // Crackling static filament on Shigure's lightning phantoms
  if (a.electric && k > 0.2 && Math.floor(time * 22 + a.seed * 17) % 2 === 0) {
    const bx = a.x + driftX
    const bolt = buildFractalBolt(bx - 18 * stretch, a.y - 25, bx + 22 * stretch, a.y - a.spec.renderH * 0.85, {
      detail: 3, jitter: 0.25, roughness: 0.6, branches: 1, seed: Math.floor(time * 24) + a.seed * 100,
    })
    drawFractalBolt(ctx, bolt, { core: '#ffffff', primary: c1, secondary: c2, width: 1.8, alpha: k * 0.75 * alphaMult })
  }
  ctx.restore()
}

// =====================================================================
// 7. VfxManager: Unified Modern VFX System (Zero Legacy Cheap Primitives!)
// =====================================================================
export class VfxManager {
  constructor() {
    this.clear()
  }
  clear() {
    this.strikes = []    // Multi-stage fractal lightning strikes
    this.residues = []   // Lingering ionized slash scars ("残滓の美しさ")
    this.scorches = []   // Ground burn decals + cooling ember veins
    this.smears = []     // Multi-band anime slash smears
    this.impacts = []    // Full-screen impact frames + radial speed lines
    this.hitBursts = []  // Directional anime hit-cross bursts & guard deflects
    this.shockRings = [] // Stylized anime pressure shock rings (replaces flat ctx.arc rings!)
    this.pierces = []    // Multi-cone piercing lance bursts (replaces flat thrust triangle!)
    this.dustPuffs = []  // Stylized crescent anime ground wind-kicks (replaces blurry dust dots!)
  }

  spawnLightningStrike(x1, y1, x2, y2, opt = {}) {
    const seed = opt.seed ?? Math.floor(Math.random() * 9999)
    const strike = {
      x1, y1, x2, y2,
      t: 0,
      dur: opt.dur ?? 0.92,
      leaderDur: opt.leaderDur ?? 0.08,
      mainDur: opt.mainDur ?? 0.34,
      width: opt.width ?? 6,
      jitter: opt.jitter ?? 0.15,
      branches: opt.branches ?? 4,
      core: opt.core ?? '#ffffff',
      primary: opt.primary ?? '#7fe8ff',
      secondary: opt.secondary ?? '#7a3dff',
      ember: opt.ember ?? '#c084ff',
      seed,
      groundImpact: opt.groundImpact ?? (y2 >= GROUND - 20),
      scorchDone: false,
      frozenBolt: buildFractalBolt(x1, y1, x2, y2, { detail: 5, jitter: opt.jitter ?? 0.15, branches: opt.branches ?? 4, seed }),
    }
    this.strikes.push(strike)
    return strike
  }

  spawnSlashResidue(x1, y1, x2, y2, opt = {}) {
    const seed = Math.floor(Math.random() * 9999)
    const dx = x2 - x1, dy = y2 - y1
    const len = Math.hypot(dx, dy)
    const rng = makeRng(seed)
    const count = Math.min(28, Math.max(8, Math.floor(len / 48)))
    const motes = []
    for (let i = 0; i < count; i++) {
      const u = rng()
      motes.push({
        x: x1 + dx * u + (rng() - 0.5) * 18,
        y: y1 + dy * u + (rng() - 0.5) * 18,
        vx: (rng() - 0.5) * 35,
        vy: -18 - rng() * 48,
        size: 3.5 + rng() * 5.5,
        rot: rng() * TAU,
        vr: (rng() - 0.5) * 6,
        phase: rng() * TAU,
      })
    }
    this.residues.push({
      x1, y1, x2, y2,
      t: 0,
      dur: opt.dur ?? 1.15,
      width: opt.width ?? 10,
      core: opt.core ?? '#ffffff',
      primary: opt.primary ?? '#7fe8ff',
      secondary: opt.secondary ?? '#8a3dff',
      electric: opt.electric ?? true,
      seed,
      motes,
    })
  }

  spawnGroundScorch(x, radius = 95, opt = {}) {
    this.scorches.push({
      x,
      y: GROUND + 4,
      radius,
      t: 0,
      dur: opt.dur ?? 1.45,
      primary: opt.primary ?? '#7fe8ff',
      secondary: opt.secondary ?? '#8a3dff',
      ember: opt.ember ?? '#ffd166',
      seed: Math.floor(Math.random() * 9999),
    })
    if (this.scorches.length > 24) this.scorches.shift()
  }

  spawnSlashSmear(opt) {
    this.smears.push({
      t: 0,
      dur: opt.dur ?? 0.24,
      follow: opt.follow ?? null,
      ox: opt.ox ?? 0,
      oy: opt.oy ?? 0,
      x: opt.x ?? 0,
      y: opt.y ?? 0,
      dir: opt.dir ?? 1,
      radius: opt.radius ?? 95,
      a0: opt.a0 ?? -1.9,
      a1: opt.a1 ?? 1.2,
      palette: opt.palette ?? {},
    })
  }

  spawnImpactFrame(ox, oy, opt = {}) {
    this.impacts.push({
      ox, oy,
      t: 0,
      dur: opt.dur ?? 0.22,
      flashDur: opt.flashDur ?? 0.045,
      dim: opt.dim ?? 0.55,
      color: opt.color ?? '#7fe8ff',
      accent: opt.accent ?? '#ffffff',
      lines: opt.lines ?? true,
      seed: Math.floor(Math.random() * 9999),
    })
  }

  // Layer 1 Feedback: Directional Anime Hit-Cross Burst at exact blade contact point!
  spawnHitBurst(x, y, ang = 0, opt = {}) {
    const heavy = !!opt.heavy
    const seed = Math.floor(Math.random() * 9999)
    const rng = makeRng(seed)
    const shards = []
    const n = heavy ? 12 : 7
    for (let i = 0; i < n; i++) {
      const a = ang + (rng() - 0.5) * 1.45
      const sp = (heavy ? 360 : 240) + rng() * (heavy ? 480 : 320)
      shards.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        len: (heavy ? 24 : 15) + rng() * 20,
        w: 2.2 + rng() * 2.2,
      })
    }
    this.hitBursts.push({
      x, y, ang,
      t: 0,
      dur: opt.dur ?? (heavy ? 0.34 : 0.24),
      size: opt.size ?? (heavy ? 128 : 82),
      primary: opt.primary ?? '#ff3868',
      secondary: opt.secondary ?? '#8a0e32',
      core: opt.core ?? '#ffffff',
      heavy,
      shards,
    })
    this.spawnShockRing(x, y, {
      r0: 10, r1: heavy ? 96 : 58, dur: heavy ? 0.28 : 0.2,
      primary: opt.primary ?? '#ff3868', secondary: opt.secondary ?? '#8a0e32',
      thickness: heavy ? 11 : 7,
    })
  }

  // Layer 1 Feedback: Guard Block / Parry Deflect Flash!
  spawnGuardBlock(x, y, dir, isParry = false) {
    this.hitBursts.push({
      x, y, ang: dir > 0 ? 0 : Math.PI,
      t: 0,
      dur: isParry ? 0.42 : 0.26,
      size: isParry ? 155 : 88,
      primary: isParry ? '#ffd166' : '#7fe8ff',
      secondary: isParry ? '#ff2a55' : '#4a68ff',
      core: '#ffffff',
      heavy: isParry,
      isShield: true,
      dir,
      shards: Array.from({ length: isParry ? 16 : 9 }, (_, i) => {
        const spread = (i / (isParry ? 15 : 8) - 0.5) * 2.1
        const a = (dir > 0 ? 0 : Math.PI) + spread
        const sp = (isParry ? 420 : 280) + Math.random() * 340
        return { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, len: 18 + Math.random() * 18, w: 2.4 }
      }),
    })
    this.spawnShockRing(x, y, {
      r0: 12, r1: isParry ? 165 : 74, dur: isParry ? 0.38 : 0.22,
      primary: isParry ? '#ffd166' : '#8cf0ff',
      secondary: isParry ? '#ff2a55' : '#4a68ff',
      thickness: isParry ? 15 : 8,
    })
  }

  // Replaces ALL old flat ctx.arc rings! Tapered anime shockwave with dark inner cut + specular white crest + echo!
  spawnShockRing(x, y, opt = {}) {
    this.shockRings.push({
      x, y,
      t: 0,
      dur: opt.dur ?? 0.3,
      r0: opt.r0 ?? 10,
      r1: opt.r1 ?? 90,
      ground: !!opt.ground, // true = perspective ground wave (scaleY 0.26)
      primary: opt.primary ?? '#ff3868',
      secondary: opt.secondary ?? '#8a0e32',
      thickness: opt.thickness ?? 10,
      angle: opt.angle ?? 0,
    })
    if (this.shockRings.length > 36) this.shockRings.shift()
  }

  // Replaces old flat thrust triangle! Multi-cone anime piercing lance shock-wave!
  spawnPierceCone(x, y, dir, opt = {}) {
    this.pierces.push({
      x, y, dir,
      t: 0,
      dur: opt.dur ?? 0.26,
      len: opt.len ?? 185,
      primary: opt.primary ?? '#ff3466',
      secondary: opt.secondary ?? '#8a0e32',
    })
  }

  // Replaces old blurry dot dust! Crisp anime crescent ground wind-puffs!
  spawnDustPuff(x, y, dir = 0, count = 4, color = '#cbb8f5') {
    for (let i = 0; i < count; i++) {
      const side = dir !== 0 ? -dir : (i % 2 === 0 ? -1 : 1)
      this.dustPuffs.push({
        x: x + side * (6 + Math.random() * 16),
        y: y - 2 - Math.random() * 6,
        vx: side * (95 + Math.random() * 155),
        vy: -(18 + Math.random() * 48),
        side,
        size: 12 + Math.random() * 14,
        t: 0,
        dur: 0.26 + Math.random() * 0.16,
        color,
      })
    }
    if (this.dustPuffs.length > 48) this.dustPuffs.splice(0, this.dustPuffs.length - 48)
  }

  update(dt) {
    for (const s of this.strikes) {
      s.t += dt
      if (!s.scorchDone && s.groundImpact && s.t >= s.leaderDur) {
        s.scorchDone = true
        this.spawnGroundScorch(s.x2, 85 + s.width * 6, { primary: s.primary, secondary: s.secondary, ember: s.ember })
      }
    }
    this.strikes = this.strikes.filter((s) => s.t < s.dur)

    for (const r of this.residues) {
      r.t += dt
      for (const m of r.motes) {
        m.x += m.vx * dt
        m.y += m.vy * dt
        m.vx *= Math.max(0, 1 - 1.2 * dt)
        m.rot += m.vr * dt
      }
    }
    this.residues = this.residues.filter((r) => r.t < r.dur)

    for (const sc of this.scorches) sc.t += dt
    this.scorches = this.scorches.filter((sc) => sc.t < sc.dur)

    for (const sm of this.smears) sm.t += dt
    this.smears = this.smears.filter((sm) => sm.t < sm.dur)

    for (const im of this.impacts) im.t += dt
    this.impacts = this.impacts.filter((im) => im.t < im.dur)

    for (const hb of this.hitBursts) {
      hb.t += dt
      for (const sh of hb.shards) {
        sh.x += sh.vx * dt
        sh.y += sh.vy * dt
        sh.vx *= Math.max(0, 1 - 5.5 * dt)
        sh.vy *= Math.max(0, 1 - 5.5 * dt)
      }
    }
    this.hitBursts = this.hitBursts.filter((hb) => hb.t < hb.dur)

    for (const sr of this.shockRings) sr.t += dt
    this.shockRings = this.shockRings.filter((sr) => sr.t < sr.dur)

    for (const pc of this.pierces) pc.t += dt
    this.pierces = this.pierces.filter((pc) => pc.t < pc.dur)

    for (const dp of this.dustPuffs) {
      dp.t += dt
      dp.x += dp.vx * dt
      dp.y += dp.vy * dt
      dp.vx *= Math.max(0, 1 - 6 * dt)
      dp.vy *= Math.max(0, 1 - 4 * dt)
    }
    this.dustPuffs = this.dustPuffs.filter((dp) => dp.t < dp.dur)
  }

  // Ground layer (drawn under characters!)
  drawGround(ctx) {
    // 1. Ground Scorch Decals & Cooling Cracks
    for (const sc of this.scorches) {
      const u = sc.t / sc.dur
      const darkA = u < 0.08 ? u / 0.08 : u < 0.72 ? 1 : (1 - u) / 0.28
      const heat = clamp(1 - u * 1.15, 0, 1)
      ctx.save()
      ctx.translate(sc.x, sc.y)
      ctx.scale(1, 0.24)

      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = darkA * 0.72
      const dg = ctx.createRadialGradient(0, 0, 2, 0, 0, sc.radius)
      dg.addColorStop(0, '#040208')
      dg.addColorStop(0.55, 'rgba(6,3,14,0.85)')
      dg.addColorStop(1, 'rgba(6,3,14,0)')
      ctx.fillStyle = dg
      ctx.beginPath(); ctx.arc(0, 0, sc.radius, 0, TAU); ctx.fill()

      if (heat > 0.02) {
        const rng = makeRng(sc.seed)
        ctx.globalCompositeOperation = 'lighter'
        const rays = 9
        for (let i = 0; i < rays; i++) {
          const a = (i / rays) * TAU + (rng() - 0.5) * 0.35
          const maxL = sc.radius * (0.55 + rng() * 0.5) * (0.35 + heat * 0.65)
          const mx = Math.cos(a + 0.14) * maxL * 0.52
          const my = Math.sin(a + 0.14) * maxL * 0.52
          const ex = Math.cos(a) * maxL
          const ey = Math.sin(a) * maxL
          ctx.strokeStyle = heat > 0.5 ? sc.primary : sc.ember
          ctx.globalAlpha = heat * 0.85
          ctx.lineWidth = 4.5 * heat + 1
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(mx, my); ctx.lineTo(ex, ey); ctx.stroke()
          ctx.strokeStyle = '#ffffff'
          ctx.globalAlpha = heat * 0.65
          ctx.lineWidth = 1.6 * heat + 0.5
          ctx.stroke()
        }
        drawGlow(ctx, 0, 0, sc.radius * 0.7 * heat, heat > 0.5 ? sc.primary : sc.secondary, heat * 0.85)
      }
      ctx.restore()
    }

    // 2. Ground Perspective Shock Rings
    for (const sr of this.shockRings) {
      if (!sr.ground) continue
      this._drawShockRing(ctx, sr)
    }

    // 3. Stylized Crescent Ground Wind-Kicks (Dust Puffs)
    for (const dp of this.dustPuffs) {
      const u = dp.t / dp.dur
      const a = (1 - u) * (1 - u)
      const sz = dp.size * (0.65 + easeOut(u) * 0.9)
      ctx.save()
      ctx.translate(dp.x, dp.y)
      ctx.scale(dp.side, 1)
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = a * 0.55
      ctx.fillStyle = dp.color
      // Swept anime wind-curl crescent
      ctx.beginPath()
      ctx.moveTo(-sz * 0.8, 2)
      ctx.quadraticCurveTo(0, -sz * 0.68, sz * 1.05, -sz * 0.15)
      ctx.quadraticCurveTo(sz * 0.15, -sz * 0.12, -sz * 0.8, 2)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
  }

  _drawShockRing(ctx, sr) {
    const u = sr.t / sr.dur
    const e = easeOut(u)
    const fade = Math.pow(clamp(1 - u, 0, 1), 1.25)
    const r = lerp(sr.r0, sr.r1, e)
    const w = sr.thickness * (1 - u * 0.78)
    if (fade <= 0.01 || r <= 1) return

    ctx.save()
    ctx.translate(sr.x, sr.y)
    if (sr.ground) ctx.scale(1, 0.26)
    if (sr.angle) ctx.rotate(sr.angle)

    // Subtle dark backing arc for crisp anime contrast
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = fade * 0.42
    ctx.strokeStyle = '#090312'
    ctx.lineWidth = w * 1.45
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke()

    // Secondary bloom sheath
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = fade * 0.52
    ctx.strokeStyle = sr.secondary
    ctx.lineWidth = w * 1.8
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke()

    // Primary sharp energy crest
    ctx.globalAlpha = fade * 0.92
    ctx.strokeStyle = sr.primary
    ctx.lineWidth = Math.max(1.5, w * 0.85)
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke()

    // Broken razor-white specular highlights around the shock ring (not a flat uniform circle!)
    ctx.globalAlpha = fade
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = Math.max(1, w * 0.34)
    for (let i = 0; i < 3; i++) {
      const a0 = i * (TAU / 3) + u * 0.9
      ctx.beginPath(); ctx.arc(0, 0, r + w * 0.14, a0, a0 + 1.15); ctx.stroke()
    }

    // Delayed inner echo wave
    if (u > 0.12 && u < 0.85) {
      const er = lerp(sr.r0, sr.r1 * 0.74, easeOut((u - 0.12) / 0.73))
      ctx.globalAlpha = fade * 0.45
      ctx.strokeStyle = sr.primary
      ctx.lineWidth = Math.max(1, w * 0.35)
      ctx.beginPath(); ctx.arc(0, 0, er, 0, TAU); ctx.stroke()
    }
    ctx.restore()
  }

  // Foreground VFX layer (drawn over characters!)
  drawForeground(ctx) {
    // 1. Lingering Ionized Slash Residue ("残滓の美しさ")
    for (const r of this.residues) {
      const u = r.t / r.dur
      const fade = u < 0.08 ? 1 : Math.pow(clamp(1 - (u - 0.08) / 0.92, 0, 1), 1.35)
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      const lineCol = u < 0.3 ? r.primary : r.secondary
      ctx.lineCap = 'round'
      ctx.strokeStyle = r.secondary
      ctx.globalAlpha = fade * 0.42
      ctx.lineWidth = r.width * (1.8 - u * 0.9)
      ctx.beginPath(); ctx.moveTo(r.x1, r.y1); ctx.lineTo(r.x2, r.y2); ctx.stroke()
      ctx.strokeStyle = lineCol
      ctx.globalAlpha = fade * 0.85
      ctx.lineWidth = Math.max(1.2, r.width * 0.55 * (1 - u * 0.65))
      ctx.stroke()
      if (u < 0.55) {
        ctx.strokeStyle = r.core
        ctx.globalAlpha = (1 - u / 0.55) * 0.95
        ctx.lineWidth = Math.max(1, r.width * 0.22 * (1 - u))
        ctx.stroke()
      }

      if (r.electric && u < 0.78) {
        const step = Math.floor(r.t * 20)
        const flick = Math.sin(step * 9.7 + r.seed)
        if (flick > -0.25) {
          const bolt = buildFractalBolt(r.x1, r.y1, r.x2, r.y2, {
            detail: 4, jitter: 0.055 + u * 0.04, roughness: 0.62, branches: 2, branchLength: 0.16,
            seed: step * 17 + r.seed,
          })
          drawFractalBolt(ctx, bolt, {
            core: r.core, primary: r.primary, secondary: r.secondary,
            width: Math.max(1.2, r.width * 0.35 * fade), alpha: fade * (0.45 + 0.4 * Math.abs(flick)),
          })
        }
      }

      for (const m of r.motes) {
        const tw = 0.55 + 0.45 * Math.sin(r.t * 18 + m.phase)
        const s = m.size * (0.4 + fade * 0.85) * tw
        ctx.save()
        ctx.translate(m.x, m.y)
        ctx.rotate(m.rot)
        ctx.globalAlpha = fade * tw * 0.92
        ctx.fillStyle = u < 0.35 ? r.core : u < 0.68 ? r.primary : r.secondary
        ctx.beginPath()
        ctx.moveTo(0, -s); ctx.lineTo(s * 0.45, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.45, 0)
        ctx.closePath(); ctx.fill()
        ctx.restore()
      }
      ctx.restore()
    }

    // 2. Full maneki-vfx Lightning Strikes
    const mainFlickCurve = [[0, 1], [0.18, 0.38], [0.26, 1], [0.38, 0.28], [0.48, 0.92], [0.62, 0.22], [0.74, 0.58], [0.88, 0.14], [1, 0]]
    for (const s of this.strikes) {
      const t = s.t
      if (t < s.leaderDur) {
        const lu = t / s.leaderDur
        const reach = Math.floor(lu * 5 + 1) / 5
        const step = Math.floor(t * 24)
        const leaderBolt = buildFractalBolt(s.x1, s.y1, s.x2, s.y2, {
          detail: 5, jitter: s.jitter, roughness: 0.6, branches: 3, branchLength: 0.25,
          seed: step * 19 + s.seed + 50,
        })
        drawFractalBolt(ctx, leaderBolt, {
          core: s.core, primary: s.primary, secondary: s.secondary,
          width: s.width * 0.42, alpha: 0.55 + lu * 0.35, reach,
        })
      } else if (t < s.leaderDur + s.mainDur) {
        const mu = (t - s.leaderDur) / s.mainDur
        const flick = sampleCurve(mainFlickCurve, mu, true)
        const reach = clamp(mu / 0.08, 0.2, 1)
        const w = lerp(s.width * 1.35, s.width * 0.4, easeOut(mu))
        const step = Math.floor(t * 20)
        const bolt = mu < 0.08 ? s.frozenBolt : buildFractalBolt(s.x1, s.y1, s.x2, s.y2, {
          detail: 5, jitter: s.jitter, roughness: 0.6, branches: s.branches, branchLength: 0.32,
          seed: step * 29 + s.seed,
        })
        drawFractalBolt(ctx, bolt, {
          core: s.core, primary: s.primary, secondary: s.secondary, width: w, alpha: flick, reach,
        })

        if (mu < 0.65) {
          const cStep = Math.floor(t * 30)
          if (cStep % 2 === 0) {
            const chan = buildFractalBolt(s.x1, s.y1, s.x2, s.y2, {
              detail: 5, jitter: s.jitter * 1.45, roughness: 0.65, branches: 2, branchLength: 0.22,
              seed: cStep * 41 + s.seed + 7,
            })
            drawFractalBolt(ctx, chan, {
              core: s.core, primary: s.primary, secondary: s.secondary,
              width: s.width * 0.48, alpha: (1 - mu / 0.65) * 0.78,
            })
          }
        }

        if (mu < 0.65) {
          const ik = 1 - mu / 0.65
          drawAnamorphicGleam(ctx, s.x2, s.y2, (62 + s.width * 4) * ik, s.primary, s.secondary, ik, 0)
          if (s.groundImpact) {
            const gStep = Math.floor(t * 28)
            for (const dir of [-1, 1]) {
              const crawlL = (95 + s.width * 10) * easeOut(Math.min(1, mu * 4))
              const cBolt = buildFractalBolt(s.x2, GROUND - 4, s.x2 + dir * crawlL, GROUND - 4, {
                detail: 4, jitter: 0.22, roughness: 0.62, branches: 1, branchLength: 0.3,
                seed: gStep * 13 + s.seed + (dir > 0 ? 3 : 7),
              })
              drawFractalBolt(ctx, cBolt, {
                core: s.core, primary: s.primary, secondary: s.secondary,
                width: s.width * 0.42 * ik, alpha: ik * flick, taperEnd: true,
              })
            }
          }
        }
      } else {
        const at = t - (s.leaderDur + s.mainDur)
        const f1 = at >= 0.04 && at <= 0.11 ? 1 - (at - 0.04) / 0.07 : 0
        const f2 = at >= 0.2 && at <= 0.26 ? (1 - (at - 0.2) / 0.06) * 0.72 : 0
        const fa = Math.max(f1, f2)
        if (fa > 0.02) {
          drawFractalBolt(ctx, s.frozenBolt, {
            core: s.core, primary: s.primary, secondary: s.secondary,
            width: s.width * (f1 > 0 ? 0.65 : 0.42), alpha: fa,
          })
        }
      }
    }

    // 3. Multi-band Anime Slash Smears
    for (const sm of this.smears) {
      const x = sm.follow ? sm.follow.x + sm.ox : sm.x
      const y = sm.follow ? sm.follow.y + sm.oy : sm.y
      drawSlashSmear(ctx, x, y, sm.dir, sm.radius, sm.a0, sm.a1, sm.t / sm.dur, sm.palette)
    }

    // 4. Multi-Cone Piercing Lance Bursts (Noctia Combo 3!)
    for (const pc of this.pierces) {
      const u = pc.t / pc.dur
      const a = Math.pow(clamp(1 - u, 0, 1), 1.15)
      const ext = easeOut(Math.min(1, u * 3.4))
      const L = pc.len * (0.45 + ext * 0.65)
      ctx.save()
      ctx.translate(pc.x, pc.y)
      ctx.scale(pc.dir, 1)

      // Dark backing lance tear
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = a * 0.5
      ctx.fillStyle = '#14030c'
      ctx.beginPath()
      ctx.moveTo(-12, 0); ctx.lineTo(L * 0.45, -18 * a); ctx.lineTo(L * 1.05, 0); ctx.lineTo(L * 0.45, 18 * a); ctx.closePath()
      ctx.fill()

      ctx.globalCompositeOperation = 'lighter'
      // 3 stacked shock-cone rings peeling back along the thrust vector!
      for (let i = 0; i < 3; i++) {
        const rx = L * (0.24 + i * 0.24) + u * 26
        const ry = (34 - i * 8) * (0.55 + u * 0.7)
        ctx.strokeStyle = i === 2 ? '#ffffff' : i === 1 ? pc.primary : pc.secondary
        ctx.globalAlpha = a * (0.85 - i * 0.14)
        ctx.lineWidth = (4 - i * 0.8) * a + 0.8
        ctx.beginPath()
        ctx.ellipse(rx, 0, 7 + u * 6, ry, 0, -Math.PI * 0.65, Math.PI * 0.65)
        ctx.stroke()
      }

      // Main crimson-white piercing lance spear
      const lg = ctx.createLinearGradient(0, 0, L, 0)
      lg.addColorStop(0, 'rgba(180,15,50,0)')
      lg.addColorStop(0.35, pc.primary)
      lg.addColorStop(0.85, '#ffd0e0')
      lg.addColorStop(1, '#ffffff')
      ctx.globalAlpha = a
      ctx.fillStyle = lg
      ctx.beginPath()
      ctx.moveTo(0, -14 * a); ctx.lineTo(L, 0); ctx.lineTo(0, 14 * a); ctx.closePath(); ctx.fill()

      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.moveTo(14, -4 * a); ctx.lineTo(L * 1.04, 0); ctx.lineTo(14, 4 * a); ctx.closePath(); ctx.fill()

      drawAnamorphicGleam(ctx, L * 0.9, 0, 42 * a, pc.primary, pc.secondary, a, 0)
      ctx.restore()
    }

    // 5. Radial Anime Shock Rings
    for (const sr of this.shockRings) {
      if (sr.ground) continue
      this._drawShockRing(ctx, sr)
    }

    // 6. Directional Hit-Cross Bursts & Guard Deflects!
    for (const hb of this.hitBursts) {
      const u = hb.t / hb.dur
      const a = Math.pow(clamp(1 - u, 0, 1), 1.15)
      const pop = easeOut(Math.min(1, u * 4.5))
      const sz = hb.size * (0.45 + pop * 0.65)

      ctx.save()
      ctx.globalCompositeOperation = 'lighter'

      // Oriented impact slash-cross (long razor cut along swing vector + crisp perpendicular cut)
      if (u < 0.72) {
        const ck = 1 - u / 0.72
        const drawBlade = (ang, len, halfW, col, alpha) => {
          ctx.save()
          ctx.translate(hb.x, hb.y)
          ctx.rotate(ang)
          ctx.globalAlpha = clamp(alpha, 0, 1)
          ctx.fillStyle = col
          ctx.beginPath()
          ctx.moveTo(-len, 0)
          ctx.quadraticCurveTo(0, -halfW, len, 0)
          ctx.quadraticCurveTo(0, halfW, -len, 0)
          ctx.closePath()
          ctx.fill()
          ctx.restore()
        }
        drawBlade(hb.ang, sz * 1.05, sz * 0.13 * ck, hb.secondary, ck * 0.75)
        drawBlade(hb.ang, sz * 0.92, sz * 0.08 * ck, hb.primary, ck)
        drawBlade(hb.ang, sz * 0.78, sz * 0.038 * ck, hb.core, ck)

        // Secondary cross blade (angled ~65deg for iconic anime hit X!)
        const crossAng = hb.isShield ? hb.ang + Math.PI / 2 : hb.ang + 1.18
        drawBlade(crossAng, sz * 0.58, sz * 0.075 * ck, hb.primary, ck * 0.9)
        drawBlade(crossAng, sz * 0.45, sz * 0.03 * ck, hb.core, ck)

        drawGlow(ctx, hb.x, hb.y, sz * 0.55, hb.primary, ck * 0.72)
      }

      // Shield crest arc flash on guard/parry
      if (hb.isShield && u < 0.75) {
        const sk = 1 - u / 0.75
        ctx.save()
        ctx.translate(hb.x, hb.y)
        ctx.scale(hb.dir, 1)
        ctx.strokeStyle = hb.primary
        ctx.lineWidth = (hb.heavy ? 8 : 5) * sk + 1
        ctx.globalAlpha = sk
        ctx.beginPath()
        ctx.arc(-16, 0, 42 + u * 48, -1.15, 1.15)
        ctx.stroke()
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 2.2 * sk
        ctx.stroke()
        ctx.restore()
      }

      // Directional tapered needle sparks spraying out the impact exit!
      for (const sh of hb.shards) {
        const sp = Math.hypot(sh.vx, sh.vy)
        if (sp < 4) continue
        const ang = Math.atan2(sh.vy, sh.vx)
        const l = sh.len * (0.4 + a * 0.8)
        ctx.save()
        ctx.translate(sh.x, sh.y)
        ctx.rotate(ang)
        ctx.globalAlpha = a
        ctx.fillStyle = hb.primary
        ctx.beginPath()
        ctx.moveTo(l * 0.4, 0); ctx.lineTo(0, -sh.w * a); ctx.lineTo(-l, 0); ctx.lineTo(0, sh.w * a)
        ctx.closePath(); ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.moveTo(l * 0.35, 0); ctx.lineTo(0, -sh.w * 0.45 * a); ctx.lineTo(-l * 0.65, 0); ctx.lineTo(0, sh.w * 0.45 * a)
        ctx.closePath(); ctx.fill()
        ctx.restore()
      }

      ctx.restore()
    }
  }

  // Full-screen Anime Impact Frames & Speed Lines (drawn over scene, under HUD!)
  drawScreen(ctx) {
    for (const im of this.impacts) {
      const u = im.t / im.dur
      ctx.save()
      if (im.t < im.flashDur) {
        const fk = 1 - im.t / im.flashDur
        ctx.fillStyle = `rgba(4,2,12,${im.dim * fk})`
        ctx.fillRect(0, 0, W, H)
        ctx.globalCompositeOperation = 'lighter'
        drawGlow(ctx, im.ox, im.oy, 260, im.color, 0.55 * fk)
      }

      if (im.lines) {
        const lk = clamp(1 - u, 0, 1)
        const rng = makeRng(im.seed + Math.floor(im.t * 18) * 13)
        ctx.globalCompositeOperation = 'lighter'
        const rays = 36
        for (let i = 0; i < rays; i++) {
          const a = (i / rays) * TAU + (rng() - 0.5) * 0.09
          const rIn = 180 + rng() * 210 + u * 120
          const rOut = 920
          const w = 1.4 + rng() * 3.2
          ctx.strokeStyle = i % 3 === 0 ? im.accent : im.color
          ctx.globalAlpha = lk * (0.28 + rng() * 0.45)
          ctx.lineWidth = w
          ctx.beginPath()
          ctx.moveTo(im.ox + Math.cos(a) * rIn, im.oy + Math.sin(a) * rIn)
          ctx.lineTo(im.ox + Math.cos(a) * rOut, im.oy + Math.sin(a) * rOut)
          ctx.stroke()
        }
      }
      ctx.restore()
    }
  }
}
