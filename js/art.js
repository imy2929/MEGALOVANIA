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

// Ornate Gothic Standing Mirror (Image 2: Panel 4 "Mirror Step")
export function drawMirror(ctx, x, y, w, h, glow, t, crack = 0) {
  ctx.save()
  ctx.translate(x, y)
  const fw = w / 2, fh = h / 2

  // Ethereal silver-crimson aura behind mirror
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const aura = ctx.createRadialGradient(0, 0, fw * 0.4, 0, 0, fh * 1.45)
  aura.addColorStop(0, glow > 0 ? `rgba(255,42,95,${0.4 + glow * 0.5})` : 'rgba(150,130,255,0.22)')
  aura.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = aura
  ctx.fillRect(-fw * 2.2, -fh * 1.6, w * 2.2, h * 1.8)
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
  ctx.strokeStyle = glow > 0 ? '#ffd0e0' : 'rgba(230,220,255,0.75)'
  ctx.lineWidth = 1.5
  ctx.stroke()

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

// Giant Ornate Gothic Eclipse Bell (Image 2: Panel 3 "Eclipse Bell" & Right-Middle Bell)
export function drawEclipseBell(ctx, x, y, scale, tollPhase, alpha = 1) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.globalAlpha = alpha

  // Blood-eclipse halo behind bell
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const eg = ctx.createRadialGradient(0, -10, 24, 0, -10, 95)
  eg.addColorStop(0, 'rgba(255,35,85,0.65)')
  eg.addColorStop(0.5, 'rgba(255,180,80,0.3)')
  eg.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = eg
  ctx.beginPath(); ctx.arc(0, -10, 95, 0, TAU); ctx.fill()
  ctx.restore()

  // Dark eclipse disc
  ctx.fillStyle = '#09030e'
  ctx.beginPath(); ctx.arc(0, -12, 46, 0, TAU); ctx.fill()
  ctx.strokeStyle = '#ff4a70'
  ctx.lineWidth = 2.5
  ctx.stroke()

  // Bell body swinging slightly on toll
  ctx.rotate(Math.sin(tollPhase * 18) * 0.12)
  const bg = ctx.createLinearGradient(-46, -50, 46, 50)
  bg.addColorStop(0, '#140c18')
  bg.addColorStop(0.32, '#4a3846')
  bg.addColorStop(0.55, '#1d1222')
  bg.addColorStop(0.8, '#8a6840')
  bg.addColorStop(1, '#0e0712')
  ctx.fillStyle = bg
  ctx.strokeStyle = '#e8c46a'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(-16, -46)
  ctx.bezierCurveTo(-30, -34, -36, 12, -52, 42)
  ctx.quadraticCurveTo(0, 54, 52, 42)
  ctx.bezierCurveTo(36, 12, 30, -34, 16, -46)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  // Gothic gold bands on bell
  ctx.strokeStyle = 'rgba(232,196,106,0.75)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(-28, -14); ctx.quadraticCurveTo(0, -6, 28, -14)
  ctx.moveTo(-42, 24); ctx.quadraticCurveTo(0, 34, 42, 24)
  ctx.stroke()

  // Glowing crimson interior rim + clapper
  ctx.globalCompositeOperation = 'lighter'
  ctx.fillStyle = 'rgba(255,40,80,0.8)'
  ctx.beginPath(); ctx.ellipse(0, 44, 46, 10, 0, 0, TAU); ctx.fill()
  ctx.fillStyle = '#ffd89a'
  ctx.beginPath(); ctx.arc(Math.sin(tollPhase * 18) * 14, 52, 7, 0, TAU); ctx.fill()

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
