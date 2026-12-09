// High-detail anime sprite loader, silhouette tint cache, backgrounds, and ornate gothic/shrine VFX props.
export const W = 1280
export const H = 720
export const GROUND = 620

const TAU = Math.PI * 2
export const lerp = (a, b, t) => a + (b - a) * t

// ---------------- character specs ----------------
export const SPECS = {
  noctia: {
    id: 'noctia',
    scale: 1.25,
    renderH: 158,
    accent: '#ff2a55',
    glow: '#ff5a7a',
    eyeGlow: '#ff2a55',
  },
  shigure: {
    id: 'shigure',
    scale: 1.38,
    renderH: 184,
    accent: '#8a4dff',
    glow: '#7fe8ff',
    eyeGlow: '#7fe8ff',
  },
  vermilla: {
    id: 'vermilla',
    scale: 1.6,
    renderH: 214,
    accent: '#d6234a',
    glow: '#ff4d7a',
    eyeGlow: '#ff1e3c',
  },
}

// ---------------- asset loader ----------------
export const ASSETS = {
  ready: false,
  bg: { title: null, shrine: null, cathedral: null },
  portrait: { shigure: null, vermilla: null },
  props: { eclipseBell: null },
  sprites: { noctia: {}, shigure: {}, vermilla: {} },
  meta: null,
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => {
      console.warn('Asset failed to load:', src)
      resolve(null)
    }
    img.src = src
  })
}

export async function loadAssets() {
  if (ASSETS.ready) return ASSETS
  let meta = null
  try {
    const res = await fetch('./assets/sprites/manifest.json')
    if (res.ok) meta = await res.json()
  } catch (e) {
    console.warn('manifest load failed', e)
  }
  ASSETS.meta = meta || {}

  const jobs = [
    loadImage('./assets/bg_title.jpg?v=2').then((im) => { ASSETS.bg.title = im }),
    loadImage('./assets/bg_shrine.jpg').then((im) => { ASSETS.bg.shrine = im }),
    loadImage('./assets/bg_cathedral.jpg').then((im) => { ASSETS.bg.cathedral = im }),
    loadImage('./assets/portrait_shigure.jpg').then((im) => { ASSETS.portrait.shigure = im }),
    loadImage('./assets/portrait_vermilla.jpg').then((im) => { ASSETS.portrait.vermilla = im }),
    loadImage('./assets/eclipse_bell.png').then((im) => { ASSETS.props.eclipseBell = im }),
  ]

  for (const charId of ['noctia', 'shigure', 'vermilla']) {
    const poses = ASSETS.meta[charId] ? Object.keys(ASSETS.meta[charId]) : []
    for (const pose of poses) {
      jobs.push(
        loadImage(`./assets/sprites/${charId}/${pose}.png`).then((im) => {
          if (im) ASSETS.sprites[charId][pose] = im
        })
      )
    }
  }
  await Promise.all(jobs)
  ASSETS.ready = true
  return ASSETS
}

// ---------------- silhouette tint cache ----------------
const tintCache = new Map()
function getTintedSprite(charId, poseName, img, color) {
  const key = `${charId}:${poseName}:${color}`
  let c = tintCache.get(key)
  if (c) return c
  c = document.createElement('canvas')
  c.width = img.naturalWidth || img.width
  c.height = img.naturalHeight || img.height
  const g = c.getContext('2d')
  g.drawImage(img, 0, 0)
  g.globalCompositeOperation = 'source-in'
  g.fillStyle = color
  g.fillRect(0, 0, c.width, c.height)
  tintCache.set(key, c)
  return c
}

// ---------------- pose descriptor ----------------
export function basePose() {
  return {
    sprite: 'idle',
    lean: 0,
    bob: 0,
    squash: 1,
    scaleX: 1,
    scaleY: 1,
    rot: 0,
    ox: 0,
    oy: 0,
    aura: 0,
    auraColor: null,
    // keep legacy fields harmlessly for any code referencing them
    head: 0,
    legF: 0, kneeF: 0, legB: 0, kneeB: 0,
    shF: 0.2, elF: 0.3, shB: -0.15, elB: 0.25,
    wpn: 0.6, wpnOn: true, wind: 0, flutter: 0,
    whip: null, sheathed: false, mouth: 0,
  }
}

// Draw anime character sprite anchored at feet (x, y), facing dir (1 right / -1 left).
export function drawCharacter(ctx, spec, pose, x, y, dir, tint = null, t = 0) {
  const charId = spec.id
  const charSprites = ASSETS.sprites[charId]
  const charMeta = ASSETS.meta && ASSETS.meta[charId]
  const poseName = (pose.sprite && charSprites && charSprites[pose.sprite]) ? pose.sprite : 'idle'
  const img = charSprites && charSprites[poseName]
  const m = charMeta && charMeta[poseName]
  const idleM = charMeta && charMeta.idle

  if (!img || !m || !idleM) {
    // minimal fallback while loading
    ctx.save()
    ctx.fillStyle = tint || spec.accent
    ctx.fillRect(x - 20, y - 120, 40, 120)
    ctx.restore()
    return
  }

  // Uniform scale tied to character's idle reference height so all poses keep rock-solid proportions!
  const baseScale = spec.renderH / idleM.h
  const dw = m.w * baseScale
  const dh = m.h * baseScale
  const ax = dw * m.ax
  const ay = dh * m.ay

  // Subtle breathing + dynamic squash/stretch
  const breathe = poseName === 'idle' ? 1 + Math.sin(t * 2.8) * 0.012 : 1
  const sx = (pose.scaleX || 1) / Math.sqrt(pose.squash || 1)
  const sy = (pose.scaleY || 1) * (pose.squash || 1) * breathe

  ctx.save()
  ctx.translate(x + (pose.ox || 0) * dir, y + (pose.bob || 0) + (pose.oy || 0))
  ctx.scale(dir * sx, sy)
  if (pose.rot) ctx.rotate(pose.rot)

  if (tint) {
    const tinted = getTintedSprite(charId, poseName, img, tint)
    ctx.drawImage(tinted, -ax, -ay, dw, dh)
  } else {
    // Subtle rim-light aura behind the sprite in intense states / phase 2
    if (pose.aura > 0) {
      const auraCol = pose.auraColor || spec.glow
      const tinted = getTintedSprite(charId, poseName, img, auraCol)
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = Math.min(0.55, pose.aura * 0.45)
      const pulse = 1.04 + Math.sin(t * 14) * 0.018
      ctx.translate(0, -ay * 0.5)
      ctx.scale(pulse, pulse)
      ctx.translate(0, ay * 0.5)
      ctx.drawImage(tinted, -ax, -ay, dw, dh)
      ctx.restore()
    }
    ctx.drawImage(img, -ax, -ay, dw, dh)
  }
  ctx.restore()
}

// ---------------- ornate props & concept-art visual elements ----------------

// Detailed Red Spider Lily (Higanbana / 彼岸花) matching Shigure concept art!
export function drawSpiderLily(ctx, x, y, r, rot = 0, alpha = 1) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rot)
  ctx.globalAlpha = alpha
  // Outer soft crimson glow
  ctx.globalCompositeOperation = 'lighter'
  const g = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 1.5)
  g.addColorStop(0, 'rgba(255,36,72,0.55)')
  g.addColorStop(1, 'rgba(255,0,40,0)')
  ctx.fillStyle = g
  ctx.beginPath(); ctx.arc(0, 0, r * 1.5, 0, TAU); ctx.fill()
  ctx.globalCompositeOperation = 'source-over'

  // Curled crimson petals (6 radiating swept petals)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU
    ctx.save()
    ctx.rotate(a)
    ctx.fillStyle = i % 2 === 0 ? '#e6183c' : '#ff2e58'
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.bezierCurveTo(r * 0.35, -r * 0.22, r * 0.78, -r * 0.14, r * 0.95, r * 0.12)
    ctx.bezierCurveTo(r * 0.65, r * 0.18, r * 0.28, r * 0.1, 0, 0)
    ctx.fill()
    ctx.restore()
  }
  // Long curling spider-like stamens
  ctx.strokeStyle = '#ff6b8a'
  ctx.lineWidth = Math.max(0.8, r * 0.055)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + 0.18
    const len = r * (1.1 + (i % 3) * 0.18)
    const cx = Math.cos(a + 0.25) * len * 0.65
    const cy = Math.sin(a + 0.25) * len * 0.65
    const ex = Math.cos(a) * len
    const ey = Math.sin(a) * len
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.quadraticCurveTo(cx, cy, ex, ey)
    ctx.stroke()
    ctx.fillStyle = '#ffd6df'
    ctx.beginPath(); ctx.arc(ex, ey, Math.max(0.9, r * 0.06), 0, TAU); ctx.fill()
  }
  // Center heart
  ctx.fillStyle = '#6a061c'
  ctx.beginPath(); ctx.arc(0, 0, r * 0.18, 0, TAU); ctx.fill()
  ctx.restore()
}

// Ornate Gothic Standing Mirror (Image 2: Panel 4 "Mirror Step" & Luminous Blackout Ultimate)
export function drawMirror(ctx, x, y, w, h, glow, t, crack = 0, luminous = 0) {
  ctx.save()
  ctx.translate(x, y)
  const fw = w / 2, fh = h / 2

  // Ethereal silver-crimson aura behind mirror (focused & luminous in pitch-black darkness!)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const haloScale = 1.35 + luminous * 0.52
  const aura = ctx.createRadialGradient(0, 0, fw * 0.35, 0, 0, fh * haloScale)
  if (luminous > 0.05) {
    aura.addColorStop(0, glow > 0.05
      ? `rgba(255,95,145,${Math.min(0.88, 0.42 + glow * 0.42)})`
      : `rgba(225,220,255,${Math.min(0.68, 0.28 + luminous * 0.24)})`)
    aura.addColorStop(0.45, glow > 0.05
      ? `rgba(255,35,90,${0.22 + glow * 0.28})`
      : `rgba(175,145,255,${0.16 * luminous})`)
    aura.addColorStop(0.78, `rgba(214,35,74,${0.06 * luminous + glow * 0.1})`)
  } else {
    aura.addColorStop(0, glow > 0 ? `rgba(255,42,95,${0.4 + glow * 0.5})` : 'rgba(150,130,255,0.22)')
  }
  aura.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = aura
  ctx.beginPath(); ctx.arc(0, 0, fh * haloScale, 0, TAU); ctx.fill()
  ctx.restore()

  // Pointed gothic arch path helper
  const archPath = (pw, ph, tip) => {
    ctx.beginPath()
    ctx.moveTo(-pw, ph)
    ctx.lineTo(-pw, -ph * 0.35)
    ctx.quadraticCurveTo(-pw, -ph * 0.92, 0, -ph - tip)
    ctx.quadraticCurveTo(pw, -ph * 0.92, pw, -ph * 0.35)
    ctx.lineTo(pw, ph)
    ctx.closePath()
  }

  // Outer carved gothic iron & gilded frame
  archPath(fw + 10, fh + 10, 26)
  const fg = ctx.createLinearGradient(-fw - 10, -fh - 26, fw + 10, fh + 10)
  fg.addColorStop(0, '#5a4a78')
  fg.addColorStop(0.3, '#e8d49c')
  fg.addColorStop(0.55, '#3b2b4a')
  fg.addColorStop(0.8, '#d4b46a')
  fg.addColorStop(1, '#22142e')
  ctx.fillStyle = fg
  ctx.fill()
  ctx.strokeStyle = '#f5e4b8'
  ctx.lineWidth = 2
  ctx.stroke()

  // Ornate gothic side finials & spires
  ctx.fillStyle = '#d4b46a'
  for (const s of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(s * (fw + 10), -fh * 0.35)
    ctx.lineTo(s * (fw + 17), -fh * 0.55)
    ctx.lineTo(s * (fw + 8), -fh * 0.65)
    ctx.closePath(); ctx.fill()
  }
  // Crown spire at apex
  ctx.beginPath()
  ctx.moveTo(-10, -fh - 22)
  ctx.lineTo(0, -fh - 46)
  ctx.lineTo(10, -fh - 22)
  ctx.closePath(); ctx.fill()

  // Inner reflective mirror glass
  archPath(fw, fh, 16)
  const glass = ctx.createLinearGradient(-fw, -fh - 16, fw, fh)
  glass.addColorStop(0, '#c8d6ff')
  glass.addColorStop(0.28, '#382a6e')
  glass.addColorStop(0.52, '#e6ecff')
  glass.addColorStop(0.76, '#23164a')
  glass.addColorStop(1, '#583d8f')
  ctx.fillStyle = glass
  ctx.fill()

  // Clipped interior reflection shimmer + ghostly Vermilla hint + crimson activation glow
  ctx.save()
  ctx.clip()
  // Diagonal sweeping glass reflection bands
  ctx.globalCompositeOperation = 'lighter'
  const sx = ((t * 75) % (w * 2.8)) - w * 1.4
  ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.beginPath()
  ctx.moveTo(sx, -fh - 24); ctx.lineTo(sx + 16, -fh - 24)
  ctx.lineTo(sx - 28, fh + 10); ctx.lineTo(sx - 44, fh + 10)
  ctx.closePath(); ctx.fill()
  ctx.fillStyle = 'rgba(200,220,255,0.22)'
  ctx.beginPath()
  ctx.moveTo(sx + 24, -fh - 24); ctx.lineTo(sx + 30, -fh - 24)
  ctx.lineTo(sx - 14, fh + 10); ctx.lineTo(sx - 20, fh + 10)
  ctx.closePath(); ctx.fill()

  // Ghostly crimson eyes / silhouette hint when charging!
  if (glow > 0.05) {
    const pv = ASSETS.portrait.vermilla
    if (pv) {
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = glow * 0.72
      const aspect = pv.width / pv.height
      const ph2 = h * 1.15
      const pw2 = ph2 * aspect
      ctx.drawImage(pv, -pw2 / 2, -ph2 * 0.45, pw2, ph2)
    }
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = glow * 0.65
    const cg = ctx.createRadialGradient(0, 0, 4, 0, 0, fh)
    cg.addColorStop(0, '#ff8aa8')
    cg.addColorStop(0.5, '#ff1e4a')
    cg.addColorStop(1, 'rgba(180,0,60,0)')
    ctx.fillStyle = cg
    ctx.fillRect(-fw - 10, -fh - 30, w + 20, h + 50)
  }
  ctx.restore()

  // Inner metallic rim highlight
  archPath(fw, fh, 16)
  ctx.strokeStyle = glow > 0 ? '#ffd0e0' : luminous > 0.2 ? '#ffffff' : 'rgba(230,220,255,0.75)'
  ctx.lineWidth = luminous > 0.2 ? 2.2 : 1.5
  ctx.stroke()
  if (luminous > 0.2) {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    archPath(fw + 10, fh + 10, 26)
    ctx.strokeStyle = glow > 0.1 ? `rgba(255,110,160,${0.6 + glow * 0.4})` : `rgba(235,225,255,${0.45 * luminous})`
    ctx.lineWidth = 3.5 + glow * 3
    ctx.stroke()
    ctx.restore()
  }

  // Glass fracture lines
  if (crack > 0) {
    ctx.strokeStyle = 'rgba(255,240,250,0.88)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    for (let i = 0; i < 7; i++) {
      const a = i * 0.92 + 0.25
      ctx.moveTo(0, -10)
      ctx.lineTo(Math.cos(a) * fw * 0.6 * crack, -10 + Math.sin(a) * fh * 0.5 * crack)
      ctx.lineTo(Math.cos(a + 0.14) * fw * crack, -10 + Math.sin(a + 0.14) * fh * crack)
    }
    ctx.stroke()
  }

  // Ruby jewel at top arch
  ctx.fillStyle = '#ff1e42'
  ctx.beginPath(); ctx.arc(0, -fh - 25, 4.5, 0, TAU); ctx.fill()
  ctx.fillStyle = '#ffd6e0'
  ctx.beginPath(); ctx.arc(-1.2, -fh - 26.2, 1.5, 0, TAU); ctx.fill()

  ctx.restore()
}

// Ornate Gothic Spectral Sword (Rain of Blades)
export function drawSword(ctx, x, y, ang, len, alpha = 1, glow = true) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(ang)
  ctx.globalAlpha = alpha
  if (glow) {
    ctx.globalCompositeOperation = 'lighter'
    const gr = ctx.createLinearGradient(0, -24, 0, len + 12)
    gr.addColorStop(0, 'rgba(255,40,90,0)')
    gr.addColorStop(0.5, 'rgba(255,45,100,0.45)')
    gr.addColorStop(1, 'rgba(255,200,220,0.75)')
    ctx.fillStyle = gr
    ctx.beginPath()
    ctx.moveTo(-10, -4); ctx.lineTo(10, -4); ctx.lineTo(3, len + 10); ctx.lineTo(-3, len + 10)
    ctx.closePath(); ctx.fill()
    ctx.globalCompositeOperation = 'source-over'
  }
  // Faceted metallic blade (left bright, right shaded)
  ctx.fillStyle = '#fff5fa'
  ctx.beginPath(); ctx.moveTo(-4.5, 0); ctx.lineTo(0, 0); ctx.lineTo(0, len); ctx.lineTo(-1, len - 5); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#c5b8e8'
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(4.5, 0); ctx.lineTo(1, len - 5); ctx.lineTo(0, len); ctx.closePath(); ctx.fill()
  // Glowing crimson fuller
  ctx.strokeStyle = '#ff2a55'
  ctx.lineWidth = 1.4
  ctx.beginPath(); ctx.moveTo(0, 3); ctx.lineTo(0, len * 0.72); ctx.stroke()
  // Ornate gothic winged crossguard
  ctx.fillStyle = '#e8c46a'
  ctx.beginPath()
  ctx.moveTo(-16, -5); ctx.lineTo(-4, -1); ctx.lineTo(0, 5); ctx.lineTo(4, -1); ctx.lineTo(16, -5)
  ctx.lineTo(12, 1); ctx.lineTo(0, 7); ctx.lineTo(-12, 1)
  ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#2a0d1c'
  ctx.fillRect(-2.2, -20, 4.4, 17)
  ctx.fillStyle = '#ff1e3c'
  ctx.beginPath(); ctx.arc(0, -22, 3.8, 0, TAU); ctx.fill()
  ctx.fillStyle = '#ffd6df'
  ctx.beginPath(); ctx.arc(-1, -23, 1.3, 0, TAU); ctx.fill()
  ctx.restore()
}

// Antique Glowing Roman Numeral Clock Face (Image 2: Panel 1 "Hourhand Slash" & Panel 3 "Eclipse Bell")
const ROMANS = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']
export function drawClockFace(ctx, x, y, r, rot = 0, alpha = 1, color = '#ffd27d', accent = '#ff2a55') {
  ctx.save()
  ctx.translate(x, y)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = alpha

  // Outer celestial halo
  const halo = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.25)
  halo.addColorStop(0, 'rgba(255,50,90,0.22)')
  halo.addColorStop(0.7, 'rgba(255,200,120,0.12)')
  halo.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = halo
  ctx.beginPath(); ctx.arc(0, 0, r * 1.25, 0, TAU); ctx.fill()

  ctx.rotate(rot)
  // Concentric antique rings
  ctx.strokeStyle = color
  ctx.lineWidth = 2.5
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke()
  ctx.lineWidth = 1.2
  ctx.beginPath(); ctx.arc(0, 0, r * 0.92, 0, TAU); ctx.stroke()
  ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, TAU); ctx.stroke()

  // Tick marks & Roman numerals
  ctx.fillStyle = color
  ctx.font = `700 ${Math.max(10, Math.round(r * 0.13))}px "Cinzel", serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU - Math.PI / 2
    ctx.save()
    ctx.rotate(a + Math.PI / 2)
    ctx.fillText(ROMANS[i], 0, -r * 0.82)
    ctx.restore()
  }
  ctx.strokeStyle = accent
  ctx.lineWidth = 1.2
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * TAU
    const len = i % 3 === 0 ? r * 0.08 : r * 0.04
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * (r * 0.72 - len), Math.sin(a) * (r * 0.72 - len))
    ctx.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72)
    ctx.stroke()
  }

  // Inner gothic filigree star
  ctx.strokeStyle = accent
  ctx.lineWidth = 1.5
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU
    const b = ((i + 3) / 8) * TAU
    ctx.moveTo(Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56)
    ctx.lineTo(Math.cos(b) * r * 0.56, Math.sin(b) * r * 0.56)
  }
  ctx.stroke()

  // Ornate clock hands
  ctx.strokeStyle = '#fff5e0'
  ctx.lineWidth = 3
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -r * 0.66); ctx.stroke()
  ctx.strokeStyle = accent
  ctx.lineWidth = 4
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 0.44, r * 0.18); ctx.stroke()

  ctx.restore()
}

// Giant Ornate Gothic Eclipse Bell — uses the high-detail golden bell asset suspended by cathedral chains
// with swinging crown pivot, eclipse corona, crimson interior glow, and resonant sonic shock cones!
export function drawEclipseBell(ctx, x, y, scale, tollPhaseOrOpts = 0, alphaArg = 1) {
  const opts = typeof tollPhaseOrOpts === 'object' && tollPhaseOrOpts !== null
    ? tollPhaseOrOpts
    : { swingAng: Math.sin(tollPhaseOrOpts * 18) * 0.14, tollFlash: 0, charge: 0, vib: 0, t: 0, alpha: alphaArg }
  const alpha = opts.alpha ?? alphaArg ?? 1
  const swingAng = opts.swingAng ?? 0
  const tollFlash = opts.tollFlash ?? 0
  const charge = opts.charge ?? 0
  const vib = opts.vib ?? 0
  const t = opts.t ?? 0
  const intensity = opts.intensity ?? 1

  const bellImg = ASSETS.props && ASSETS.props.eclipseBell
  // Rendered bell dimensions in local (unscaled) units; crown pivot is at top hanging ring (y = -pivotY)
  const bellH = 268
  const bellW = bellImg ? bellH * (bellImg.width / bellImg.height) : 224
  // Measured geometry of assets/eclipse_bell.png (655x784):
  // crown center x = 0.490, crown ring hole y = 0.056, mouth center y = 0.82
  const crownFracX = 0.49
  const crownFracY = 0.056
  const pivotOffsetY = bellH * 0.44 // pivot sits above visual center (0, 0)

  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.globalAlpha = alpha

  // 1. Cataclysmic Blood-Eclipse Halo & Coronal Flare behind the bell
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const haloR = 175 + tollFlash * 55 + charge * 26
  const eg = ctx.createRadialGradient(0, -6, 36, 0, -6, haloR)
  eg.addColorStop(0, `rgba(255,40,85,${(0.45 + tollFlash * 0.42 + charge * 0.25) * intensity})`)
  eg.addColorStop(0.42, `rgba(255,190,75,${0.26 + tollFlash * 0.36 + charge * 0.16})`)
  eg.addColorStop(0.74, `rgba(160,18,52,${0.14 + tollFlash * 0.18})`)
  eg.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = eg
  ctx.beginPath(); ctx.arc(0, -6, haloR, 0, TAU); ctx.fill()

  // Rotating gothic golden filigree rays peeking from behind the eclipse disc
  const rayCount = 12
  ctx.save()
  ctx.translate(0, -8)
  ctx.rotate(t * 0.32)
  for (let i = 0; i < rayCount; i++) {
    const a = (i / rayCount) * TAU
    const rLen = (i % 2 === 0 ? 150 : 118) + tollFlash * 42 + Math.sin(t * 6 + i) * 7
    ctx.save()
    ctx.rotate(a)
    const rg = ctx.createLinearGradient(0, 0, rLen, 0)
    rg.addColorStop(0, 'rgba(255,215,115,0.45)')
    rg.addColorStop(0.55, 'rgba(255,55,95,0.22)')
    rg.addColorStop(1, 'rgba(255,55,95,0)')
    ctx.fillStyle = rg
    ctx.beginPath()
    ctx.moveTo(48, -5)
    ctx.lineTo(rLen, 0)
    ctx.lineTo(48, 5)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  ctx.restore()
  ctx.restore()

  // 2. Translucent Eclipse Ring framed by a burning crimson-gold solar corona (lets the kaleidoscope shine through!)
  ctx.save()
  const discGrad = ctx.createRadialGradient(0, -8, 12, 0, -8, 86)
  discGrad.addColorStop(0, 'rgba(8,2,16,0.18)')
  discGrad.addColorStop(0.68, 'rgba(8,2,16,0.44)')
  discGrad.addColorStop(1, 'rgba(8,2,16,0.72)')
  ctx.fillStyle = discGrad
  ctx.beginPath(); ctx.arc(0, -8, 86, 0, TAU); ctx.fill()
  ctx.globalCompositeOperation = 'lighter'
  ctx.strokeStyle = tollFlash > 0.15 ? '#ffe08a' : '#ff3a66'
  ctx.lineWidth = 3.2 + tollFlash * 3.5 + charge * 2
  ctx.beginPath(); ctx.arc(0, -8, 86, 0, TAU); ctx.stroke()
  ctx.strokeStyle = 'rgba(255,215,120,0.68)'
  ctx.lineWidth = 1.6
  ctx.beginPath(); ctx.arc(0, -8, 94 + tollFlash * 8, 0, TAU); ctx.stroke()
  ctx.restore()

  // 3. Heavy Cathedral Iron & Gold Suspension Chain descending from the dark vault overhead
  const chainTopY = -440
  const chainEndY = -pivotOffsetY + 2
  const chainLinks = 18
  ctx.save()
  // Soft golden aura along the chain
  ctx.globalCompositeOperation = 'lighter'
  const chainGlow = ctx.createLinearGradient(0, chainTopY, 0, chainEndY)
  chainGlow.addColorStop(0, 'rgba(255,195,95,0)')
  chainGlow.addColorStop(0.5, `rgba(255,195,95,${0.18 + charge * 0.22 + tollFlash * 0.3})`)
  chainGlow.addColorStop(1, `rgba(255,220,130,${0.42 + tollFlash * 0.4})`)
  ctx.strokeStyle = chainGlow
  ctx.lineWidth = 18
  ctx.beginPath(); ctx.moveTo(0, chainTopY); ctx.lineTo(0, chainEndY); ctx.stroke()
  ctx.globalCompositeOperation = 'source-over'

  // Individual alternating sculpted metallic chain links
  const stepY = (chainEndY - chainTopY) / chainLinks
  for (let i = 0; i < chainLinks; i++) {
    const ly = chainTopY + (i + 0.5) * stepY
    const swayX = Math.sin((i / chainLinks) * Math.PI) * swingAng * 12
    const wide = i % 2 === 0
    ctx.save()
    ctx.translate(swayX, ly)
    if (wide) {
      ctx.strokeStyle = '#2d1c10'
      ctx.lineWidth = 6.5
      ctx.beginPath(); ctx.ellipse(0, 0, 8.5, stepY * 0.62, 0, 0, TAU); ctx.stroke()
      ctx.strokeStyle = '#e5b85c'
      ctx.lineWidth = 3.2
      ctx.beginPath(); ctx.ellipse(0, 0, 8.5, stepY * 0.62, 0, 0, TAU); ctx.stroke()
      ctx.strokeStyle = '#fff3c4'
      ctx.lineWidth = 1.1
      ctx.beginPath(); ctx.ellipse(-1.5, -1, 7.2, stepY * 0.52, 0, -Math.PI * 0.7, Math.PI * 0.2); ctx.stroke()
    } else {
      ctx.fillStyle = '#382414'
      ctx.fillRect(-3.6, -stepY * 0.58, 7.2, stepY * 1.16)
      ctx.fillStyle = '#f0c86e'
      ctx.fillRect(-2.0, -stepY * 0.55, 4.0, stepY * 1.1)
      ctx.fillStyle = '#fff7d6'
      ctx.fillRect(-1.4, -stepY * 0.5, 1.3, stepY * 1.0)
    }
    ctx.restore()
  }
  ctx.restore()

  // 4. Swinging Golden Cathedral Bell anchored precisely at its upper crown ring!
  const vibX = vib > 0.01 ? Math.sin(t * 95) * vib * 4.5 : 0
  const vibY = vib > 0.01 ? Math.cos(t * 112) * vib * 2.0 : 0
  ctx.save()
  ctx.translate(vibX, -pivotOffsetY + vibY)
  ctx.rotate(swingAng)

  const imgX = -bellW * crownFracX
  const imgY = -bellH * crownFracY
  const mouthY = imgY + bellH * 0.84
  const mouthRX = bellW * 0.44

  // Crimson-gold eclipse light pouring downward out of the bell's hollow mouth
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const coneLen = 190 + tollFlash * 150 + charge * 75
  const coneSpread = mouthRX * (1.2 + tollFlash * 0.9 + charge * 0.35)
  const coneGrad = ctx.createLinearGradient(0, mouthY - 12, 0, mouthY + coneLen)
  coneGrad.addColorStop(0, `rgba(255,215,115,${0.32 + tollFlash * 0.55 + charge * 0.35})`)
  coneGrad.addColorStop(0.32, `rgba(255,45,95,${0.2 + tollFlash * 0.38 + charge * 0.2})`)
  coneGrad.addColorStop(1, 'rgba(255,30,75,0)')
  ctx.fillStyle = coneGrad
  ctx.beginPath()
  ctx.moveTo(-mouthRX * 0.82, mouthY - 10)
  ctx.lineTo(mouthRX * 0.82, mouthY - 10)
  ctx.lineTo(coneSpread, mouthY + coneLen)
  ctx.lineTo(-coneSpread, mouthY + coneLen)
  ctx.closePath()
  ctx.fill()
  ctx.restore()

  if (bellImg) {
    // Subtle dark drop shadow behind bell to ground it in the bright eclipse halo
    ctx.save()
    ctx.globalAlpha = alpha * 0.45
    const darkSil = getTintedSprite('prop', 'eclipseBell', bellImg, '#09030e')
    ctx.drawImage(darkSil, imgX - 4, imgY + 6, bellW + 8, bellH + 8)
    ctx.restore()

    // Rim-light silhouette aura behind the golden bell when charging or tolling
    if (charge > 0.04 || tollFlash > 0.04) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      const auraCol = tollFlash > 0.25 ? '#ffe48c' : '#ff3c6a'
      const auraSil = getTintedSprite('prop', 'eclipseBell', bellImg, auraCol)
      ctx.globalAlpha = Math.min(0.75, charge * 0.48 + tollFlash * 0.72)
      const pad = 1.045 + tollFlash * 0.045
      ctx.drawImage(
        auraSil,
        imgX - bellW * (pad - 1) * 0.5,
        imgY - bellH * (pad - 1) * 0.5,
        bellW * pad,
        bellH * pad
      )
      ctx.restore()
    }

    // Crisp, rich golden cathedral bell artwork!
    ctx.drawImage(bellImg, imgX, imgY, bellW, bellH)

    // Metallic specular flash & crimson eclipse sheen right over the ornate reliefs on toll
    if (tollFlash > 0.02 || charge > 0.05) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      if (charge > 0.05) {
        const cSil = getTintedSprite('prop', 'eclipseBell', bellImg, '#ff4068')
        ctx.globalAlpha = charge * 0.22
        ctx.drawImage(cSil, imgX, imgY, bellW, bellH)
      }
      if (tollFlash > 0.02) {
        const gSil = getTintedSprite('prop', 'eclipseBell', bellImg, '#fff0b8')
        ctx.globalAlpha = tollFlash * 0.52
        ctx.drawImage(gSil, imgX, imgY, bellW, bellH)
      }
      ctx.restore()
    }
  } else {
    // Fallback if image is still loading
    ctx.fillStyle = '#c89b3c'
    ctx.beginPath()
    ctx.moveTo(-24, 12)
    ctx.bezierCurveTo(-56, 40, -76, 150, -102, 224)
    ctx.quadraticCurveTo(0, 250, 102, 224)
    ctx.bezierCurveTo(76, 150, 56, 40, 24, 12)
    ctx.closePath()
    ctx.fill()
  }

  // Luminous golden-crimson resonance glint inside the mouth & clapper strike flash
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const mouthPulse = 0.45 + charge * 0.45 + tollFlash * 0.75 + Math.sin(t * 14) * 0.08
  const mg = ctx.createRadialGradient(0, mouthY - 6, 4, 0, mouthY - 6, mouthRX * 1.1)
  mg.addColorStop(0, `rgba(255,248,210,${Math.min(1, 0.35 + tollFlash * 0.7 + charge * 0.4)})`)
  mg.addColorStop(0.4, `rgba(255,195,80,${Math.min(0.9, 0.25 + tollFlash * 0.55 + charge * 0.3)})`)
  mg.addColorStop(0.75, `rgba(255,35,85,${Math.min(0.8, 0.22 * mouthPulse)})`)
  mg.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = mg
  ctx.beginPath(); ctx.ellipse(0, mouthY - 4, mouthRX * 1.05, mouthRX * 0.38, 0, 0, TAU); ctx.fill()

  // Crisp bright rim shock ring right at the lip of the bell when struck
  if (tollFlash > 0.05) {
    ctx.strokeStyle = '#fff5cc'
    ctx.lineWidth = 2.5 + tollFlash * 4.5
    ctx.globalAlpha = tollFlash * 0.9
    ctx.beginPath()
    ctx.ellipse(0, mouthY + 2, mouthRX * (0.96 + (1 - tollFlash) * 0.35), mouthRX * (0.28 + (1 - tollFlash) * 0.14), 0, 0, TAU)
    ctx.stroke()
  }
  ctx.restore()

  ctx.restore()
  ctx.restore()
}

// Radiant Gothic Stained-Glass Kaleidoscope blooming behind the Eclipse Bell in the dark cathedral
export function drawKaleidoscope(ctx, x, y, r, t = 0, opts = {}) {
  const alpha = opts.alpha ?? 1
  if (alpha <= 0.005) return
  const flash = opts.flash ?? 0
  const charge = opts.charge ?? 0
  const spin = opts.spin ?? 0.24
  const sym = 12
  const seg = TAU / sym
  const jewelCols = [
    ['rgba(255,212,110,', 'rgba(214,35,74,'],
    ['rgba(196,120,255,', 'rgba(92,38,205,'],
    ['rgba(126,228,255,', 'rgba(54,96,232,'],
    ['rgba(255,134,186,', 'rgba(182,24,78,'],
  ]

  ctx.save()
  ctx.translate(x, y)
  ctx.globalAlpha = alpha

  // 1. Restrained cathedral bloom & volumetric stained-glass shafts spilling softly into the dark hall
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const outerBloom = ctx.createRadialGradient(0, 0, r * 0.35, 0, 0, r * (1.58 + flash * 0.22))
  outerBloom.addColorStop(0, `rgba(255,215,135,${Math.min(0.45, 0.16 + flash * 0.18 + charge * 0.08)})`)
  outerBloom.addColorStop(0.42, `rgba(218,68,142,${Math.min(0.42, 0.18 + flash * 0.16 + charge * 0.08)})`)
  outerBloom.addColorStop(0.72, `rgba(124,62,235,${Math.min(0.32, 0.14 + flash * 0.12)})`)
  outerBloom.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = outerBloom
  ctx.beginPath(); ctx.arc(0, 0, r * (1.58 + flash * 0.22), 0, TAU); ctx.fill()

  // Subtle volumetric light shafts piercing outward from the rose window into the darkness
  ctx.save()
  ctx.rotate(t * spin * 0.35)
  for (let i = 0; i < sym; i++) {
    const a = i * seg
    const rayR = r * (1.36 + (i % 2 ? 0.2 : 0.05) + flash * 0.22 + Math.sin(t * 2.2 + i) * 0.04)
    const [c1, c2] = jewelCols[i % jewelCols.length]
    ctx.save()
    ctx.rotate(a)
    const rg = ctx.createLinearGradient(r * 0.65, 0, rayR, 0)
    rg.addColorStop(0, `${c1}${(0.16 + flash * 0.14).toFixed(3)})`)
    rg.addColorStop(0.5, `${c2}${(0.1 + flash * 0.09).toFixed(3)})`)
    rg.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = rg
    ctx.beginPath()
    ctx.moveTo(r * 0.62, -r * 0.08)
    ctx.lineTo(rayR, -r * 0.16)
    ctx.lineTo(rayR, r * 0.16)
    ctx.lineTo(r * 0.62, r * 0.08)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }
  ctx.restore()
  ctx.restore()

  // 2. Deep stained-glass jewel backing disc (rich gothic glass contrast so kaleidoscope facets stay vivid, never white-washed!)
  ctx.save()
  const backGrad = ctx.createRadialGradient(0, 0, r * 0.05, 0, 0, r)
  backGrad.addColorStop(0, 'rgba(38,14,56,0.52)')
  backGrad.addColorStop(0.55, 'rgba(22,8,40,0.46)')
  backGrad.addColorStop(1, 'rgba(10,4,22,0.22)')
  ctx.fillStyle = backGrad
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill()

  // Outer 12-fold stained-glass rosette petals (clockwise slow kaleidoscope turn, crisp leaded glass)
  ctx.save()
  ctx.rotate(t * spin)
  for (let i = 0; i < sym; i++) {
    const [c1, c2] = jewelCols[i % jewelCols.length]
    const shimmer = 0.58 + 0.16 * Math.sin(t * 3.1 + i * 1.3) + flash * 0.22 + charge * 0.1
    ctx.save()
    ctx.rotate(i * seg)
    const pg = ctx.createLinearGradient(r * 0.24, 0, r * 0.96, 0)
    pg.addColorStop(0, `${c1}${(shimmer * 0.72).toFixed(3)})`)
    pg.addColorStop(0.52, `${c2}${(shimmer * 0.92).toFixed(3)})`)
    pg.addColorStop(0.88, `${c1}${(shimmer * 0.88).toFixed(3)})`)
    pg.addColorStop(1, `rgba(255,232,168,${(shimmer * 0.78).toFixed(3)})`)
    ctx.fillStyle = pg
    ctx.beginPath()
    ctx.moveTo(r * 0.22, 0)
    ctx.quadraticCurveTo(r * 0.56, -r * 0.21, r * 0.95, 0)
    ctx.quadraticCurveTo(r * 0.56, r * 0.21, r * 0.22, 0)
    ctx.closePath()
    ctx.fill()

    // Dark gothic leaded mullion + luminous gold-rose inner filigree edge
    ctx.strokeStyle = 'rgba(14,5,24,0.78)'
    ctx.lineWidth = 3.2
    ctx.stroke()
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,224,148,0.88)' : 'rgba(255,180,218,0.82)'
    ctx.lineWidth = 1.2
    ctx.stroke()

    // Inner faceted kaleidoscope diamond jewel inside each petal
    const pulse = 0.88 + 0.12 * Math.sin(t * 3.8 + i * 1.1)
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,234,166,0.76)' : `${c1}0.78)`
    ctx.beginPath()
    ctx.moveTo(r * 0.46, 0)
    ctx.lineTo(r * 0.65, -r * 0.08 * pulse)
    ctx.lineTo(r * 0.83, 0)
    ctx.lineTo(r * 0.65, r * 0.08 * pulse)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,250,235,0.75)'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()

  // 3. Counter-rotating mid kaleidoscope mirror prisms (shifting stained-glass reflections!)
  ctx.save()
  ctx.rotate(-t * spin * 1.65)
  const midR = r * 0.69
  for (let i = 0; i < sym; i++) {
    const [c1, c2] = jewelCols[(i + 2) % jewelCols.length]
    const shift = Math.sin(t * 2.5 + i * 0.9) * r * 0.04
    ctx.save()
    ctx.rotate(i * seg + seg * 0.5)
    const sg = ctx.createLinearGradient(r * 0.14, 0, midR, 0)
    sg.addColorStop(0, `${c1}0.62)`)
    sg.addColorStop(0.55, `${c2}0.78)`)
    sg.addColorStop(1, `${c1}0.85)`)
    ctx.fillStyle = sg
    ctx.beginPath()
    ctx.moveTo(r * 0.15, 0)
    ctx.lineTo(midR * 0.6 + shift, -r * 0.115)
    ctx.lineTo(midR + shift, 0)
    ctx.lineTo(midR * 0.6 + shift, r * 0.115)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = 'rgba(18,6,30,0.72)'
    ctx.lineWidth = 2.4
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255,238,200,0.82)'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()

  // 4. Intricate Gothic Rose-Window Ring Tracery & Crisp Kaleidoscope Core Mandala
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = alpha * (0.76 + flash * 0.24)
  ctx.strokeStyle = '#ffe4a0'
  ctx.lineWidth = 2.6 + flash * 1.4
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke()
  ctx.strokeStyle = 'rgba(255,120,175,0.82)'
  ctx.lineWidth = 1.8
  ctx.beginPath(); ctx.arc(0, 0, r * 0.92, 0, TAU); ctx.stroke()
  ctx.strokeStyle = 'rgba(148,225,255,0.72)'
  ctx.lineWidth = 1.4
  ctx.beginPath(); ctx.arc(0, 0, r * 0.64, 0, TAU); ctx.stroke()
  ctx.strokeStyle = 'rgba(255,216,138,0.68)'
  ctx.lineWidth = 1.3
  ctx.beginPath(); ctx.arc(0, 0, r * 0.36, 0, TAU); ctx.stroke()

  // Outer ring of 24 luminous stained-glass medallions along the rim
  ctx.save()
  ctx.rotate(t * spin * 0.5)
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU
    const mx = Math.cos(a) * r * 0.96
    const my = Math.sin(a) * r * 0.96
    ctx.fillStyle = i % 3 === 0 ? '#ffe8a0' : i % 3 === 1 ? '#ff6ea0' : '#9eeeff'
    ctx.beginPath(); ctx.arc(mx, my, i % 2 === 0 ? 4.2 : 2.6, 0, TAU); ctx.fill()
  }
  ctx.restore()

  // Crisp hollow-cored 12-point kaleidoscope crystal star (jewel outline without blinding white center)
  ctx.save()
  ctx.rotate(t * spin * 2.1)
  const starR = r * (0.34 + flash * 0.06 + charge * 0.03)
  ctx.fillStyle = `rgba(255,220,150,${(0.24 + flash * 0.2).toFixed(3)})`
  ctx.strokeStyle = '#ffeec4'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU
    const rad = i % 2 === 0 ? starR : starR * 0.44
    const px = Math.cos(a) * rad, py = Math.sin(a) * rad
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()
  ctx.restore()

  ctx.restore()
  ctx.restore()
}

// Translucent Stained-Glass Prism Wing (Image 2: Bottom-Right Panel)
export function drawPrismWing(ctx, x, y, side, scale, t, alpha = 1) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(side * scale, scale)
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = alpha
  const cols = ['#ff5a8a', '#ffd166', '#7fe8ff', '#b57aff', '#ff9ae0']
  for (let i = 0; i < 5; i++) {
    const a = -0.75 + i * 0.34 + Math.sin(t * 4 + i) * 0.04
    const len = 115 - i * 10
    ctx.save()
    ctx.rotate(a)
    const g = ctx.createLinearGradient(0, 0, len, 0)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.35, cols[i])
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(len * 0.55, -14)
    ctx.lineTo(len, 0)
    ctx.lineTo(len * 0.55, 14)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'
    ctx.lineWidth = 1.2
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

// ---------------- background providers (with smooth procedural fallback) ----------------
function makeFallback(c1, c2) {
  const c = document.createElement('canvas')
  c.width = W; c.height = H
  const g = c.getContext('2d')
  const gr = g.createLinearGradient(0, 0, 0, H)
  gr.addColorStop(0, c1); gr.addColorStop(1, c2)
  g.fillStyle = gr; g.fillRect(0, 0, W, H)
  return c
}
export function paintShrine() { return ASSETS.bg.shrine || makeFallback('#070615', '#1d1438') }
export function paintCathedral() { return ASSETS.bg.cathedral || makeFallback('#08050f', '#1a0d22') }
export function paintTitle() { return ASSETS.bg.title || makeFallback('#05040e', '#3a0d26') }
