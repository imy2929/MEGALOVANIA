// Characters are cut-out rigs drawn with paths; backgrounds are painted once into offscreen canvases.
export const W = 1280
export const H = 720
export const GROUND = 620

const TAU = Math.PI * 2
const lerp = (a, b, t) => a + (b - a) * t

// ---------------- character specs ----------------
export const SPECS = {
  noctia: {
    scale: 1.25,
    skin: '#f6e4ea', skinShade: '#d9b8c6',
    hair: '#e9e4f5', hairShade: '#a99cc8', hairTip: '#d6234a',
    eye: '#ff2a55', eyeGlow: '#ff6b8a',
    body: '#1a1022', bodyTrim: '#d6234a', accent: '#8a1630',
    skirt: '#241431', skirtTrim: '#d6234a',
    leg: '#120a18', boot: '#0b0710',
    arm: '#1a1022', cuff: '#e9e4f5',
    cape: '#3a0d1c', capeIn: '#b3123d',
    hairStyle: 'long', clothes: 'dress', weapon: 'rapier',
    line: '#07040c',
  },
  shigure: {
    scale: 1.38,
    skin: '#f3e6e1', skinShade: '#cfb3b0',
    hair: '#17121f', hairShade: '#2d2440', hairTip: '#4a3a6e',
    eye: '#7fe8ff', eyeGlow: '#bff6ff',
    body: '#141019', bodyTrim: '#6b4fb3', accent: '#e7dcff',
    skirt: '#4b2a86', skirtTrim: '#2a1650',
    leg: '#2a1a46', boot: '#1a1222',
    arm: '#141019', cuff: '#141019',
    cape: '#0f0c15', capeIn: '#6b4fb3',
    hairStyle: 'ponytail', clothes: 'hakama', weapon: 'katana',
    line: '#05030a',
  },
  vermilla: {
    scale: 1.6,
    skin: '#f4eef5', skinShade: '#cbbfd6',
    hair: '#f2eef8', hairShade: '#b7aed0', hairTip: '#c9c2e6',
    eye: '#ff1e3c', eyeGlow: '#ff6070',
    body: '#120a12', bodyTrim: '#c41c3e', accent: '#e8c46a',
    skirt: '#1a0a14', skirtTrim: '#a3122f',
    leg: '#120a12', boot: '#0a050a',
    arm: '#120a12', cuff: '#c41c3e',
    cape: '#1b0610', capeIn: '#8e0f2c',
    hairStyle: 'queen', clothes: 'gown', weapon: 'none',
    line: '#06020a',
  },
}

export function basePose() {
  return {
    lean: 0, bob: 0, head: 0,
    legF: 0.05, kneeF: -0.05, legB: -0.05, kneeB: -0.05,
    shF: 0.2, elF: 0.3, shB: -0.15, elB: 0.25,
    wpn: 0.6, wpnOn: true, wind: 0, flutter: 0, squash: 1,
    whip: null, sheathed: false, mouth: 0,
  }
}

function limb(ctx, x, y, a1, l1, a2, l2, w1, w2, col, line, footCol) {
  const kx = x + Math.sin(a1) * l1
  const ky = y + Math.cos(a1) * l1
  const fx = kx + Math.sin(a1 + a2) * l2
  const fy = ky + Math.cos(a1 + a2) * l2
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (line) {
    ctx.strokeStyle = line
    ctx.lineWidth = w1 + 3
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke()
  }
  ctx.strokeStyle = col
  ctx.lineWidth = w1
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(kx, ky); ctx.stroke()
  ctx.lineWidth = w2
  ctx.strokeStyle = footCol || col
  ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke()
  return { kx, ky, fx, fy }
}

// Draw a humanoid at feet position (x,y), facing dir (1 right / -1 left).
// tint: draw everything in one colour (afterimages, hit flash, silhouettes).
export function drawCharacter(ctx, spec, pose, x, y, dir, tint = null, t = 0) {
  const s = spec.scale
  const C = (k) => tint || spec[k]
  const L = tint ? null : spec.line
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(dir * s, s * pose.squash)
  if (pose.squash !== 1) ctx.scale(1 / Math.sqrt(pose.squash), 1)
  ctx.translate(0, pose.bob)

  const hipX = 0, hipY = -44
  const T = 32
  const nx = hipX + Math.sin(pose.lean) * T
  const ny = hipY - Math.cos(pose.lean) * T
  const shX = nx - Math.sin(pose.lean) * 3
  const shY = ny + Math.cos(pose.lean) * 3
  const hx = nx + Math.sin(pose.lean + pose.head) * 14
  const hy = ny - Math.cos(pose.lean + pose.head) * 14
  const wind = pose.wind
  const fl = pose.flutter

  // ---- back hair / cape ----
  if (spec.hairStyle === 'long' || spec.hairStyle === 'queen') {
    const len = spec.hairStyle === 'queen' ? 70 : 58
    ctx.fillStyle = C('hairShade')
    ctx.beginPath()
    ctx.moveTo(hx - 12, hy - 6)
    ctx.quadraticCurveTo(hx - 26 - wind * 10, hy + len * 0.5, hx - 22 - wind * 26 + Math.sin(t * 6) * 3, hy + len)
    ctx.lineTo(hx - 12 - wind * 22 + Math.sin(t * 6 + 1) * 3, hy + len - 6)
    ctx.lineTo(hx - 4 - wind * 18, hy + len + 2)
    ctx.quadraticCurveTo(hx + 2, hy + len * 0.5, hx + 8, hy - 4)
    ctx.closePath()
    ctx.fill()
    if (!tint) {
      ctx.fillStyle = spec.hairTip
      ctx.globalAlpha = 0.85
      ctx.beginPath()
      ctx.moveTo(hx - 24 - wind * 22, hy + len * 0.75)
      ctx.lineTo(hx - 22 - wind * 26 + Math.sin(t * 6) * 3, hy + len)
      ctx.lineTo(hx - 12 - wind * 22 + Math.sin(t * 6 + 1) * 3, hy + len - 6)
      ctx.lineTo(hx - 4 - wind * 18, hy + len + 2)
      ctx.lineTo(hx - 6 - wind * 14, hy + len * 0.75)
      ctx.closePath()
      ctx.fill()
      ctx.globalAlpha = 1
    }
  }
  if (spec.clothes === 'dress' || spec.clothes === 'gown') {
    // cape
    const cl = spec.clothes === 'gown' ? 66 : 44
    ctx.fillStyle = C('cape')
    ctx.beginPath()
    ctx.moveTo(shX - 6, shY - 2)
    ctx.quadraticCurveTo(shX - 22 - wind * 16, shY + cl * 0.5, shX - 28 - wind * 30 + Math.sin(t * 7) * 4, shY + cl)
    ctx.lineTo(shX - 14 - wind * 24 + Math.sin(t * 7 + 2) * 4, shY + cl - 8)
    ctx.lineTo(shX - 2 - wind * 18, shY + cl + 2)
    ctx.lineTo(shX + 6, shY)
    ctx.closePath()
    ctx.fill()
    if (!tint) {
      ctx.strokeStyle = spec.capeIn
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }
  if (spec.clothes === 'hakama') {
    // haori tails flowing behind
    ctx.fillStyle = C('cape')
    ctx.beginPath()
    ctx.moveTo(shX - 4, shY)
    ctx.quadraticCurveTo(shX - 20 - wind * 12, shY + 26, shX - 26 - wind * 26 + Math.sin(t * 8) * 3, shY + 48)
    ctx.lineTo(shX - 6 - wind * 14, shY + 44)
    ctx.lineTo(nx + 4, shY + 30)
    ctx.closePath()
    ctx.fill()
    if (!tint) {
      // sakura crest
      ctx.fillStyle = '#ffb7d0'
      flower(ctx, shX - 16 - wind * 14, shY + 30, 4)
    }
  }
  if (spec.hairStyle === 'ponytail') {
    ctx.strokeStyle = C('hair')
    ctx.lineCap = 'round'
    ctx.lineWidth = 9
    ctx.beginPath()
    ctx.moveTo(hx - 6, hy - 10)
    ctx.quadraticCurveTo(hx - 24 - wind * 10, hy - 6 + Math.sin(t * 7) * 3, hx - 36 - wind * 26, hy + 20 + Math.sin(t * 7 + 1) * 5)
    ctx.stroke()
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.moveTo(hx - 30 - wind * 18, hy + 8)
    ctx.lineTo(hx - 44 - wind * 34, hy + 34 + Math.sin(t * 7 + 1.5) * 5)
    ctx.stroke()
    if (!tint) {
      ctx.fillStyle = '#d6234a'
      ctx.fillRect(hx - 12, hy - 14, 5, 7)
    }
  }

  // ---- back arm ----
  limb(ctx, shX - 2, shY + 2, pose.shB, 15, pose.elB, 14, 6, 5, C('arm'), L, C('skin'))
  // ---- back leg ----
  limb(ctx, hipX - 3, hipY, pose.legB, 22, pose.kneeB, 22, 8, 7, C('leg'), L, C('boot'))

  // ---- skirt / hakama / gown ----
  if (spec.clothes === 'dress') {
    ctx.fillStyle = C('skirt')
    ctx.beginPath()
    ctx.moveTo(hipX - 9, hipY - 6)
    ctx.lineTo(hipX + 9, hipY - 6)
    ctx.lineTo(hipX + 17 + fl * 3, hipY + 14)
    for (let i = 0; i <= 4; i++) ctx.lineTo(hipX + 17 - i * 8.5 - wind * 3, hipY + 14 + (i % 2 ? 4 : 0) + Math.sin(t * 9 + i) * fl)
    ctx.closePath()
    ctx.fill()
    if (L) { ctx.strokeStyle = L; ctx.lineWidth = 1.5; ctx.stroke() }
    if (!tint) {
      ctx.strokeStyle = spec.skirtTrim
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(hipX + 16, hipY + 12)
      ctx.lineTo(hipX - 17 - wind * 3, hipY + 12)
      ctx.stroke()
    }
  } else if (spec.clothes === 'hakama') {
    // wide pleated trousers over legs: draw as two flared shapes following legs
    const lf = { a: pose.legF, b: pose.kneeF }
    const lb = { a: pose.legB, b: pose.kneeB }
    for (const lg of [lb, lf]) {
      const kx = hipX + Math.sin(lg.a) * 22, ky = hipY + Math.cos(lg.a) * 22
      const fx = kx + Math.sin(lg.a + lg.b) * 20, fy = ky + Math.cos(lg.a + lg.b) * 20
      ctx.fillStyle = C('skirt')
      ctx.beginPath()
      ctx.moveTo(hipX - 9, hipY - 4)
      ctx.lineTo(hipX + 9, hipY - 4)
      ctx.lineTo(fx + 12 + fl * 2, fy)
      ctx.lineTo(fx - 12 - wind * 4, fy + 2)
      ctx.closePath()
      ctx.fill()
      if (L) { ctx.strokeStyle = L; ctx.lineWidth = 1.5; ctx.stroke() }
      if (!tint) {
        ctx.strokeStyle = spec.skirtTrim
        ctx.lineWidth = 1.2
        ctx.beginPath(); ctx.moveTo(hipX, hipY); ctx.lineTo(fx, fy); ctx.stroke()
      }
    }
  } else if (spec.clothes === 'gown') {
    ctx.fillStyle = C('skirt')
    ctx.beginPath()
    ctx.moveTo(hipX - 10, hipY - 8)
    ctx.lineTo(hipX + 10, hipY - 8)
    ctx.quadraticCurveTo(hipX + 22, hipY + 20, hipX + 26 + fl * 4, hipY + 44)
    for (let i = 0; i <= 6; i++) ctx.lineTo(hipX + 26 - i * 9 - wind * 6, hipY + 44 + (i % 2 ? 5 : 0) + Math.sin(t * 6 + i) * 2)
    ctx.quadraticCurveTo(hipX - 20, hipY + 20, hipX - 10, hipY - 8)
    ctx.closePath()
    ctx.fill()
    if (L) { ctx.strokeStyle = L; ctx.lineWidth = 1.5; ctx.stroke() }
    if (!tint) {
      ctx.strokeStyle = spec.skirtTrim
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.moveTo(hipX + 25, hipY + 40)
      ctx.lineTo(hipX - 28 - wind * 6, hipY + 40)
      ctx.stroke()
      ctx.strokeStyle = spec.accent
      ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(hipX + 3, hipY - 6); ctx.lineTo(hipX + 8, hipY + 40); ctx.stroke()
    }
  }

  // ---- front leg ----
  if (spec.clothes !== 'gown' && spec.clothes !== 'hakama') limb(ctx, hipX + 3, hipY, pose.legF, 22, pose.kneeF, 22, 8, 7, C('leg'), L, C('boot'))
  if (spec.clothes === 'hakama' && !tint) {
    // sandals
    for (const lg of [{ a: pose.legB, b: pose.kneeB }, { a: pose.legF, b: pose.kneeF }]) {
      const kx = hipX + Math.sin(lg.a) * 22, ky = hipY + Math.cos(lg.a) * 22
      const fx = kx + Math.sin(lg.a + lg.b) * 22, fy = ky + Math.cos(lg.a + lg.b) * 22
      ctx.fillStyle = '#e8e0ef'
      ctx.fillRect(fx - 4, fy - 3, 9, 3)
      ctx.fillStyle = '#2a1a2e'
      ctx.fillRect(fx - 5, fy, 11, 2)
    }
  }

  // ---- torso ----
  ctx.save()
  ctx.translate(hipX, hipY)
  ctx.rotate(pose.lean)
  ctx.fillStyle = C('body')
  ctx.beginPath()
  if (spec.clothes === 'hakama') {
    ctx.moveTo(-10, 2); ctx.lineTo(10, 2); ctx.lineTo(12, -T + 4); ctx.lineTo(-12, -T + 4)
  } else {
    ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.lineTo(11, -T + 6); ctx.lineTo(-11, -T + 6)
  }
  ctx.closePath()
  ctx.fill()
  if (L) { ctx.strokeStyle = L; ctx.lineWidth = 1.5; ctx.stroke() }
  if (!tint) {
    if (spec.clothes === 'hakama') {
      // kimono collar V and obi
      ctx.strokeStyle = spec.accent
      ctx.lineWidth = 2.2
      ctx.beginPath(); ctx.moveTo(-6, -T + 5); ctx.lineTo(3, -12); ctx.lineTo(8, -T + 5); ctx.stroke()
      ctx.fillStyle = spec.bodyTrim
      ctx.fillRect(-10, -9, 21, 6)
    } else {
      ctx.fillStyle = spec.bodyTrim
      ctx.fillRect(-8, -6, 17, 4)
      // corset lacing
      ctx.strokeStyle = spec.bodyTrim
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let i = 0; i < 3; i++) { ctx.moveTo(-3, -9 - i * 5); ctx.lineTo(4, -12 - i * 5); ctx.moveTo(4, -9 - i * 5); ctx.lineTo(-3, -12 - i * 5) }
      ctx.stroke()
      // collar
      ctx.fillStyle = spec.clothes === 'gown' ? spec.accent : spec.cuff
      ctx.beginPath(); ctx.moveTo(-7, -T + 6); ctx.lineTo(0, -T + 12); ctx.lineTo(9, -T + 6); ctx.lineTo(0, -T + 8); ctx.closePath(); ctx.fill()
      // brooch
      ctx.fillStyle = spec.clothes === 'gown' ? '#ff2a55' : '#ff2a55'
      ctx.beginPath(); ctx.arc(1, -T + 11, 2.2, 0, TAU); ctx.fill()
    }
  }
  if (spec.clothes === 'gown' || spec.clothes === 'dress') {
    // high collar cape shoulders
    ctx.fillStyle = C('cape')
    ctx.beginPath()
    ctx.moveTo(-13, -T + 8); ctx.lineTo(-10, -T - 4); ctx.lineTo(-4, -T + 3); ctx.lineTo(13, -T + 8); ctx.lineTo(10, -T + 13); ctx.lineTo(-12, -T + 13)
    ctx.closePath(); ctx.fill()
    if (!tint) { ctx.strokeStyle = spec.capeIn; ctx.lineWidth = 1.5; ctx.stroke() }
  }
  ctx.restore()

  // ---- head ----
  drawHead(ctx, spec, hx, hy, pose, C, L, tint, t, wind)

  // ---- front arm + weapon ----
  const arm = limb(ctx, shX + 2, shY + 2, pose.shF, 15, pose.elF, 14, 6.5, 5.5, C('arm'), L, null)
  if (spec.clothes === 'hakama') {
    // wide haori sleeve
    ctx.fillStyle = C('cape')
    ctx.beginPath()
    const ex = shX + 2 + Math.sin(pose.shF) * 15, ey = shY + 2 + Math.cos(pose.shF) * 15
    ctx.moveTo(shX - 3, shY - 2)
    ctx.lineTo(ex + 6, ey - 2)
    ctx.lineTo(ex + 2 - wind * 6, ey + 14 + Math.sin(t * 8) * 2)
    ctx.lineTo(shX - 6, shY + 12)
    ctx.closePath(); ctx.fill()
    if (!tint) { ctx.strokeStyle = spec.capeIn; ctx.lineWidth = 1; ctx.stroke() }
  }
  ctx.fillStyle = C('skin')
  ctx.beginPath(); ctx.arc(arm.fx, arm.fy, 3.2, 0, TAU); ctx.fill()
  if (!tint && spec.clothes !== 'hakama') {
    ctx.fillStyle = spec.cuff
    ctx.beginPath(); ctx.arc(arm.kx + (arm.fx - arm.kx) * 0.75, arm.ky + (arm.fy - arm.ky) * 0.75, 3.4, 0, TAU); ctx.fill()
  }
  if (pose.wpnOn) drawWeapon(ctx, spec, arm.fx, arm.fy, pose.shF + pose.elF + pose.wpn, tint, pose)
  if (spec.weapon === 'katana' && !tint) {
    // scabbard at hip
    ctx.save()
    ctx.translate(hipX - 2, hipY - 6)
    ctx.rotate(-1.9)
    ctx.fillStyle = '#1b1426'
    ctx.fillRect(-2, -2, 46, 5)
    ctx.fillStyle = '#6b4fb3'
    ctx.fillRect(40, -2, 6, 5)
    if (pose.sheathed) {
      ctx.fillStyle = '#d9d2e8'
      ctx.fillRect(-14, -2.5, 12, 6)
      ctx.fillStyle = '#c9a54a'
      ctx.fillRect(-3, -4, 3, 10)
    }
    ctx.restore()
  }
  ctx.restore()
}

function flower(ctx, x, y, r) {
  ctx.beginPath()
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU - Math.PI / 2
    ctx.ellipse(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.55, r * 0.35, a, 0, TAU)
  }
  ctx.fill()
}

function drawHead(ctx, spec, hx, hy, pose, C, L, tint, t, wind) {
  const R = 12.5
  // hair back volume
  ctx.fillStyle = C('hair')
  ctx.beginPath()
  ctx.ellipse(hx - 2, hy - 2, R + 3, R + 2, 0, 0, TAU)
  ctx.fill()
  if (L) { ctx.strokeStyle = L; ctx.lineWidth = 1.5; ctx.stroke() }
  // face
  ctx.fillStyle = C('skin')
  ctx.beginPath()
  ctx.moveTo(hx - 4, hy - 8)
  ctx.quadraticCurveTo(hx + 12, hy - 10, hx + 11, hy + 2)
  ctx.quadraticCurveTo(hx + 9, hy + 10, hx + 3, hy + 12)
  ctx.quadraticCurveTo(hx - 4, hy + 10, hx - 5, hy + 2)
  ctx.closePath()
  ctx.fill()
  if (!tint) {
    // eye
    ctx.fillStyle = '#fff'
    ctx.beginPath(); ctx.ellipse(hx + 6.2, hy + 1, 2.6, 3.6, 0, 0, TAU); ctx.fill()
    ctx.fillStyle = spec.eye
    ctx.beginPath(); ctx.ellipse(hx + 6.8, hy + 1.4, 2, 3, 0, 0, TAU); ctx.fill()
    ctx.fillStyle = spec.line
    ctx.beginPath(); ctx.ellipse(hx + 7, hy + 1.6, 0.9, 1.7, 0, 0, TAU); ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.fillRect(hx + 6, hy - 0.6, 1.2, 1.2)
    // lash
    ctx.strokeStyle = spec.line
    ctx.lineWidth = 1.6
    ctx.beginPath(); ctx.moveTo(hx + 3.5, hy - 2.5); ctx.lineTo(hx + 9.5, hy - 3); ctx.stroke()
    // glow
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = spec.eyeGlow
    ctx.globalAlpha = 0.35
    ctx.beginPath(); ctx.arc(hx + 7, hy + 1.5, 4.5, 0, TAU); ctx.fill()
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    // mouth / fang
    ctx.strokeStyle = '#a0526a'
    ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(hx + 5, hy + 8); ctx.lineTo(hx + 8, hy + 7.5 + pose.mouth); ctx.stroke()
    if (spec !== SPECS.shigure) {
      ctx.fillStyle = '#fff'
      ctx.beginPath(); ctx.moveTo(hx + 6.5, hy + 8); ctx.lineTo(hx + 7.5, hy + 10); ctx.lineTo(hx + 8, hy + 7.8); ctx.fill()
    }
    // blush
    ctx.fillStyle = 'rgba(255,120,150,0.25)'
    ctx.beginPath(); ctx.ellipse(hx + 4, hy + 5, 2.5, 1.2, 0, 0, TAU); ctx.fill()
  }
  // bangs
  ctx.fillStyle = C('hair')
  ctx.beginPath()
  ctx.moveTo(hx - 12, hy + 4)
  ctx.quadraticCurveTo(hx - 14, hy - 14, hx + 1, hy - 15)
  ctx.quadraticCurveTo(hx + 14, hy - 14, hx + 13, hy - 2)
  ctx.lineTo(hx + 11, hy + 3)
  ctx.lineTo(hx + 9, hy - 4)
  ctx.lineTo(hx + 6, hy + 0)
  ctx.lineTo(hx + 4, hy - 6)
  ctx.lineTo(hx + 0, hy - 1)
  ctx.lineTo(hx - 2, hy - 6)
  ctx.lineTo(hx - 4, hy + 6)
  ctx.lineTo(hx - 7, hy + 2)
  ctx.lineTo(hx - 9, hy + 12)
  ctx.closePath()
  ctx.fill()
  if (L) { ctx.strokeStyle = L; ctx.lineWidth = 1.2; ctx.stroke() }
  if (!tint) {
    // hair shine
    ctx.strokeStyle = spec.hairStyle === 'ponytail' ? '#5b4d80' : '#ffffff'
    ctx.globalAlpha = 0.6
    ctx.lineWidth = 1.5
    ctx.beginPath(); ctx.arc(hx, hy - 4, 9, -2.4, -1.2); ctx.stroke()
    ctx.globalAlpha = 1
    // side lock
    ctx.fillStyle = spec.hairShade
    ctx.beginPath()
    ctx.moveTo(hx - 6, hy - 2); ctx.quadraticCurveTo(hx - 10, hy + 12, hx - 6 - wind * 4, hy + 22); ctx.lineTo(hx - 2, hy + 8); ctx.closePath(); ctx.fill()
    if (spec.hairStyle === 'long') {
      // bat-wing ribbon
      ctx.fillStyle = '#0b0710'
      ctx.beginPath()
      ctx.moveTo(hx - 6, hy - 14)
      ctx.lineTo(hx - 18, hy - 22); ctx.lineTo(hx - 15, hy - 16); ctx.lineTo(hx - 20, hy - 14); ctx.lineTo(hx - 8, hy - 10)
      ctx.lineTo(hx + 2, hy - 22); ctx.lineTo(hx + 1, hy - 16); ctx.lineTo(hx + 6, hy - 15); ctx.closePath(); ctx.fill()
      ctx.fillStyle = '#d6234a'
      ctx.beginPath(); ctx.arc(hx - 6, hy - 13, 2, 0, TAU); ctx.fill()
    }
    if (spec.hairStyle === 'queen') {
      // tiara
      ctx.fillStyle = spec.accent
      ctx.beginPath()
      ctx.moveTo(hx - 9, hy - 12); ctx.lineTo(hx - 6, hy - 20); ctx.lineTo(hx - 2, hy - 14); ctx.lineTo(hx + 1, hy - 24); ctx.lineTo(hx + 4, hy - 14)
      ctx.lineTo(hx + 8, hy - 20); ctx.lineTo(hx + 10, hy - 11); ctx.closePath(); ctx.fill()
      ctx.fillStyle = '#ff1e3c'
      ctx.beginPath(); ctx.arc(hx + 1, hy - 16, 1.8, 0, TAU); ctx.fill()
      // long side curls
      ctx.fillStyle = spec.hair
      ctx.beginPath()
      ctx.moveTo(hx + 8, hy - 2); ctx.quadraticCurveTo(hx + 16, hy + 14, hx + 10, hy + 30); ctx.quadraticCurveTo(hx + 8, hy + 14, hx + 5, hy + 4); ctx.closePath(); ctx.fill()
    }
  }
}

function drawWeapon(ctx, spec, x, y, ang, tint, pose) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-ang + Math.PI / 2)
  // now +x points along the blade
  if (spec.weapon === 'rapier') {
    ctx.fillStyle = tint || '#c9a54a'
    ctx.fillRect(-5, -6, 3, 12) // guard
    ctx.beginPath(); ctx.arc(-3, 0, 5, -1.2, 1.2); ctx.strokeStyle = tint || '#c9a54a'; ctx.lineWidth = 1.5; ctx.stroke()
    ctx.fillStyle = tint || '#3a0d1c'
    ctx.fillRect(-12, -1.8, 8, 3.6)
    const g = tint || (() => { const gr = ctx.createLinearGradient(0, 0, 52, 0); gr.addColorStop(0, '#ff5a7a'); gr.addColorStop(1, '#ffd0dc'); return gr })()
    ctx.fillStyle = g
    ctx.beginPath(); ctx.moveTo(-2, -2); ctx.lineTo(50, -0.6); ctx.lineTo(54, 0); ctx.lineTo(50, 0.6); ctx.lineTo(-2, 2); ctx.closePath(); ctx.fill()
    if (!tint) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.5
      ctx.strokeStyle = '#ff2a55'
      ctx.lineWidth = 5
      ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(50, 0); ctx.stroke()
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
  } else if (spec.weapon === 'katana') {
    if (pose.sheathed) { ctx.restore(); return }
    ctx.fillStyle = tint || '#2a1d3a'
    ctx.fillRect(-14, -2, 12, 4)
    ctx.fillStyle = tint || '#c9a54a'
    ctx.beginPath(); ctx.ellipse(-2, 0, 2, 5, 0, 0, TAU); ctx.fill()
    ctx.fillStyle = tint || '#e6e2f2'
    ctx.beginPath(); ctx.moveTo(0, -2); ctx.quadraticCurveTo(36, -3.5, 64, -7); ctx.lineTo(60, -3); ctx.quadraticCurveTo(34, 1, 0, 1.5); ctx.closePath(); ctx.fill()
    if (!tint) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.globalAlpha = 0.45
      ctx.strokeStyle = '#8a4dff'
      ctx.lineWidth = 5
      ctx.beginPath(); ctx.moveTo(4, -1); ctx.quadraticCurveTo(36, -2.5, 62, -5.5); ctx.stroke()
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
  }
  ctx.restore()
}

// ---------------- props ----------------
export function drawMirror(ctx, x, y, w, h, glow, t, crack = 0) {
  ctx.save()
  ctx.translate(x, y)
  // frame
  const fw = w / 2, fh = h / 2
  ctx.fillStyle = '#2a1a10'
  ctx.strokeStyle = '#e8c46a'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(-fw - 8, fh + 8)
  ctx.lineTo(-fw - 8, -fh + 20)
  ctx.quadraticCurveTo(-fw - 8, -fh - 22, 0, -fh - 30)
  ctx.quadraticCurveTo(fw + 8, -fh - 22, fw + 8, -fh + 20)
  ctx.lineTo(fw + 8, fh + 8)
  ctx.closePath()
  ctx.fill(); ctx.stroke()
  // glass
  const g = ctx.createLinearGradient(-fw, -fh, fw, fh)
  g.addColorStop(0, '#b9c6ff')
  g.addColorStop(0.45, '#4a3a8a')
  g.addColorStop(0.55, '#d8dcff')
  g.addColorStop(1, '#2a1e5a')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.moveTo(-fw, fh)
  ctx.lineTo(-fw, -fh + 20)
  ctx.quadraticCurveTo(-fw, -fh - 14, 0, -fh - 20)
  ctx.quadraticCurveTo(fw, -fh - 14, fw, -fh + 20)
  ctx.lineTo(fw, fh)
  ctx.closePath()
  ctx.fill()
  // shimmer
  ctx.save()
  ctx.clip()
  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = 0.35
  ctx.fillStyle = '#ffffff'
  const sx = ((t * 60) % (w * 2.5)) - w * 1.2
  ctx.beginPath(); ctx.moveTo(sx, -fh - 30); ctx.lineTo(sx + 14, -fh - 30); ctx.lineTo(sx - 26, fh); ctx.lineTo(sx - 40, fh); ctx.fill()
  if (glow > 0) {
    ctx.globalAlpha = glow * 0.8
    ctx.fillStyle = '#ff2a55'
    ctx.fillRect(-fw, -fh - 30, w, h + 40)
  }
  ctx.restore()
  if (crack > 0) {
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = i * 1.1 + 0.3
      ctx.moveTo(0, 0)
      ctx.lineTo(Math.cos(a) * fw * crack, Math.sin(a) * fh * crack)
    }
    ctx.stroke()
  }
  // ornaments
  ctx.fillStyle = '#e8c46a'
  ctx.beginPath(); ctx.arc(0, -fh - 30, 5, 0, TAU); ctx.fill()
  ctx.fillStyle = '#ff1e3c'
  ctx.beginPath(); ctx.arc(0, -fh - 30, 2.5, 0, TAU); ctx.fill()
  ctx.restore()
}

export function drawSword(ctx, x, y, ang, len, alpha = 1, glow = true) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(ang)
  ctx.globalAlpha = alpha
  // blade points +y (down when ang=0)
  if (glow) {
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = 'rgba(255,40,80,0.35)'
    ctx.fillRect(-6, -len * 0.3, 12, len * 1.2)
    ctx.globalCompositeOperation = 'source-over'
  }
  ctx.fillStyle = '#efe9ff'
  ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(4, 0); ctx.lineTo(0.8, len); ctx.lineTo(-0.8, len); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = '#8a4dff'
  ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(0, len - 6); ctx.stroke()
  ctx.fillStyle = '#c9a54a'
  ctx.fillRect(-11, -3, 22, 4)
  ctx.fillStyle = '#2a0d1c'
  ctx.fillRect(-2, -18, 4, 15)
  ctx.fillStyle = '#ff1e3c'
  ctx.beginPath(); ctx.arc(0, -20, 3, 0, TAU); ctx.fill()
  ctx.restore()
}

// ---------------- backgrounds ----------------
function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

function makeCanvas(w = W, h = H) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function stars(ctx, r, n, maxY) {
  for (let i = 0; i < n; i++) {
    const x = r() * W, y = r() * maxY
    const s = r() * 1.6 + 0.3
    ctx.globalAlpha = 0.3 + r() * 0.7
    ctx.fillStyle = r() < 0.15 ? '#ffd6e6' : '#e8e4ff'
    ctx.fillRect(x, y, s, s)
  }
  ctx.globalAlpha = 1
}

function moon(ctx, x, y, R, col, glowCol) {
  const g = ctx.createRadialGradient(x, y, R * 0.6, x, y, R * 3.2)
  g.addColorStop(0, glowCol)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(x - R * 4, y - R * 4, R * 8, R * 8)
  const m = ctx.createRadialGradient(x - R * 0.3, y - R * 0.3, R * 0.1, x, y, R)
  m.addColorStop(0, '#fff1f3')
  m.addColorStop(0.6, col)
  m.addColorStop(1, '#7a0d22')
  ctx.fillStyle = m
  ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill()
  ctx.globalAlpha = 0.18
  ctx.fillStyle = '#5a0616'
  ;[[0.3, -0.2, 0.22], [-0.35, 0.25, 0.18], [0.1, 0.45, 0.12], [-0.2, -0.4, 0.1]].forEach(([a, b, c]) => {
    ctx.beginPath(); ctx.arc(x + a * R, y + b * R, c * R, 0, TAU); ctx.fill()
  })
  ctx.globalAlpha = 1
}

function blossomTree(ctx, r, x, y, s, dark) {
  ctx.strokeStyle = dark ? '#0a0612' : '#1a0f22'
  ctx.lineCap = 'round'
  const branch = (bx, by, ang, len, w, depth) => {
    const ex = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len
    ctx.lineWidth = w
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo((bx + ex) / 2 + (r() - 0.5) * len * 0.3, (by + ey) / 2, ex, ey); ctx.stroke()
    if (depth > 0) {
      branch(ex, ey, ang - 0.35 - r() * 0.3, len * 0.72, w * 0.66, depth - 1)
      branch(ex, ey, ang + 0.3 + r() * 0.3, len * 0.7, w * 0.66, depth - 1)
    } else {
      for (let i = 0; i < 6; i++) {
        const cx = ex + (r() - 0.5) * 50 * s, cy = ey + (r() - 0.5) * 34 * s
        const cr = (14 + r() * 18) * s
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cr)
        g.addColorStop(0, dark ? 'rgba(255,150,190,0.55)' : 'rgba(255,190,215,0.9)')
        g.addColorStop(0.7, dark ? 'rgba(200,80,140,0.35)' : 'rgba(240,120,170,0.6)')
        g.addColorStop(1, 'rgba(120,30,90,0)')
        ctx.fillStyle = g
        ctx.beginPath(); ctx.arc(cx, cy, cr, 0, TAU); ctx.fill()
      }
    }
  }
  branch(x, y, -Math.PI / 2 + (r() - 0.5) * 0.3, 90 * s, 14 * s, 3)
}

export function paintShrine() {
  const c = makeCanvas()
  const ctx = c.getContext('2d')
  const r = rng(7)
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#070615')
  sky.addColorStop(0.45, '#1b1440')
  sky.addColorStop(0.8, '#3a1d4f')
  sky.addColorStop(1, '#130b22')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, H)
  stars(ctx, r, 260, 420)
  moon(ctx, 980, 150, 70, '#ffd9e2', 'rgba(255,150,190,0.35)')
  // distant mountains
  ctx.fillStyle = '#1a1235'
  ctx.beginPath(); ctx.moveTo(0, 470)
  for (let x = 0; x <= W; x += 40) ctx.lineTo(x, 430 - Math.sin(x * 0.006) * 50 - Math.sin(x * 0.017) * 20 - r() * 10)
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill()
  // fog band
  let fg = ctx.createLinearGradient(0, 400, 0, 520)
  fg.addColorStop(0, 'rgba(120,90,190,0)')
  fg.addColorStop(1, 'rgba(120,90,190,0.35)')
  ctx.fillStyle = fg
  ctx.fillRect(0, 400, W, 120)
  // far trees
  for (let i = 0; i < 6; i++) blossomTree(ctx, r, 80 + i * 230 + r() * 60, 520, 0.8, true)
  // shrine hall silhouette
  ctx.fillStyle = '#0d0918'
  ctx.beginPath()
  ctx.moveTo(470, 520); ctx.lineTo(470, 420); ctx.lineTo(430, 420); ctx.lineTo(520, 360); ctx.lineTo(760, 360); ctx.lineTo(850, 420); ctx.lineTo(810, 420); ctx.lineTo(810, 520)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,170,90,0.6)'
  for (let i = 0; i < 4; i++) ctx.fillRect(505 + i * 72, 440, 30, 50)
  // torii
  const torii = (x, y, s, col) => {
    ctx.fillStyle = col
    ctx.fillRect(x - 70 * s, y - 150 * s, 12 * s, 150 * s)
    ctx.fillRect(x + 58 * s, y - 150 * s, 12 * s, 150 * s)
    ctx.beginPath()
    ctx.moveTo(x - 100 * s, y - 165 * s); ctx.quadraticCurveTo(x, y - 150 * s, x + 100 * s, y - 165 * s)
    ctx.lineTo(x + 96 * s, y - 150 * s); ctx.quadraticCurveTo(x, y - 140 * s, x - 96 * s, y - 150 * s); ctx.fill()
    ctx.fillRect(x - 80 * s, y - 128 * s, 160 * s, 9 * s)
  }
  torii(640, 540, 1.25, '#5a0c1e')
  // near trees
  blossomTree(ctx, r, 70, 640, 1.6, false)
  blossomTree(ctx, r, 1230, 640, 1.5, false)
  // stone lanterns
  const lantern = (x) => {
    ctx.fillStyle = '#2b2440'
    ctx.fillRect(x - 6, 560, 12, 60)
    ctx.fillRect(x - 18, 552, 36, 8)
    ctx.fillRect(x - 14, 520, 28, 32)
    ctx.beginPath(); ctx.moveTo(x - 24, 520); ctx.lineTo(x, 500); ctx.lineTo(x + 24, 520); ctx.fill()
    const g = ctx.createRadialGradient(x, 536, 2, x, 536, 60)
    g.addColorStop(0, 'rgba(255,190,110,0.9)')
    g.addColorStop(1, 'rgba(255,120,60,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - 60, 476, 120, 120)
    ctx.fillStyle = '#ffd08a'
    ctx.fillRect(x - 8, 528, 16, 16)
  }
  lantern(300); lantern(980)
  // ground: stone path
  const gg = ctx.createLinearGradient(0, GROUND, 0, H)
  gg.addColorStop(0, '#2a2140')
  gg.addColorStop(1, '#0c0816')
  ctx.fillStyle = gg
  ctx.fillRect(0, GROUND, W, H - GROUND)
  ctx.strokeStyle = 'rgba(160,140,220,0.18)'
  ctx.lineWidth = 1
  for (let i = 0; i < 4; i++) {
    const y = GROUND + 8 + i * i * 9
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke()
  }
  for (let i = -20; i <= 20; i++) {
    ctx.beginPath(); ctx.moveTo(640 + i * 60, GROUND); ctx.lineTo(640 + i * 110, H); ctx.stroke()
  }
  ctx.fillStyle = 'rgba(230,200,255,0.35)'
  ctx.fillRect(0, GROUND, W, 2)
  // spider lilies at the edges
  const lily = (x, y, s) => {
    ctx.strokeStyle = '#2e5a3a'
    ctx.lineWidth = 1.5
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 26 * s); ctx.stroke()
    ctx.strokeStyle = '#ff2448'
    ctx.lineWidth = 1.6
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (i / 8 - 0.5) * 2.6
      ctx.beginPath(); ctx.moveTo(x, y - 26 * s)
      ctx.quadraticCurveTo(x + Math.cos(a) * 10 * s, y - 26 * s + Math.sin(a) * 10 * s, x + Math.cos(a) * 16 * s, y - 22 * s + Math.sin(a) * 14 * s)
      ctx.stroke()
    }
  }
  for (let i = 0; i < 26; i++) {
    const x = i < 13 ? r() * 200 : W - r() * 200
    lily(x, GROUND + 6 + r() * 70, 0.8 + r() * 0.6)
  }
  // petals on the floor
  ctx.fillStyle = 'rgba(255,170,200,0.6)'
  for (let i = 0; i < 120; i++) {
    ctx.beginPath(); ctx.ellipse(r() * W, GROUND + 4 + r() * 90, 2.5, 1.3, r() * 3, 0, TAU); ctx.fill()
  }
  vignette(ctx)
  return c
}

export function paintCathedral() {
  const c = makeCanvas()
  const ctx = c.getContext('2d')
  const r = rng(21)
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#08050f')
  bg.addColorStop(0.6, '#1a0d22')
  bg.addColorStop(1, '#0a0510')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  // rose window
  const cx = 640, cy = 220, R = 170
  const halo = ctx.createRadialGradient(cx, cy, R * 0.5, cx, cy, R * 2.4)
  halo.addColorStop(0, 'rgba(180,60,140,0.35)')
  halo.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = halo
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = '#120914'
  ctx.beginPath(); ctx.arc(cx, cy, R + 16, 0, TAU); ctx.fill()
  const cols = ['#c41c3e', '#6b2fb3', '#2a5fd0', '#d68a1c', '#8a1650', '#3a8fb0']
  for (let ring = 0; ring < 3; ring++) {
    const r0 = R * (ring / 3), r1 = R * ((ring + 1) / 3)
    const n = 8 * (ring + 1)
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU
      ctx.fillStyle = cols[(i + ring * 2) % cols.length]
      ctx.globalAlpha = 0.75 + r() * 0.25
      ctx.beginPath(); ctx.arc(cx, cy, r1 - 3, a0 + 0.02, a1 - 0.02); ctx.arc(cx, cy, r0 + 3, a1 - 0.02, a0 + 0.02, true); ctx.closePath(); ctx.fill()
    }
  }
  ctx.globalAlpha = 1
  ctx.strokeStyle = '#120914'
  ctx.lineWidth = 5
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke()
  }
  ctx.strokeStyle = '#e8c46a'
  ctx.lineWidth = 2
  ctx.beginPath(); ctx.arc(cx, cy, R + 8, 0, TAU); ctx.stroke()
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.33, 0, TAU); ctx.stroke()
  ctx.fillStyle = '#ffdfe8'
  ctx.beginPath(); ctx.arc(cx, cy, 16, 0, TAU); ctx.fill()
  // gothic arches and pillars
  const pillar = (x, w) => {
    const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0)
    g.addColorStop(0, '#0d0812')
    g.addColorStop(0.4, '#2a1d36')
    g.addColorStop(1, '#0a060e')
    ctx.fillStyle = g
    ctx.fillRect(x - w / 2, 0, w, GROUND)
    ctx.fillStyle = '#3a2a48'
    ctx.fillRect(x - w / 2 - 8, GROUND - 30, w + 16, 30)
    ctx.fillRect(x - w / 2 - 6, 120, w + 12, 16)
  }
  ctx.strokeStyle = '#1f1528'
  ctx.lineWidth = 26
  for (const ax of [200, 1080]) {
    ctx.beginPath(); ctx.moveTo(ax - 130, 560); ctx.lineTo(ax - 130, 260); ctx.quadraticCurveTo(ax - 130, 80, ax, 40); ctx.quadraticCurveTo(ax + 130, 80, ax + 130, 260); ctx.lineTo(ax + 130, 560); ctx.stroke()
    // tall lancet windows
    const wg = ctx.createLinearGradient(0, 120, 0, 520)
    wg.addColorStop(0, 'rgba(120,60,200,0.5)')
    wg.addColorStop(1, 'rgba(200,30,70,0.25)')
    ctx.fillStyle = wg
    ctx.beginPath(); ctx.moveTo(ax - 40, 520); ctx.lineTo(ax - 40, 220); ctx.quadraticCurveTo(ax, 120, ax + 40, 220); ctx.lineTo(ax + 40, 520); ctx.fill()
    ctx.strokeStyle = '#120914'; ctx.lineWidth = 3
    ctx.beginPath(); ctx.moveTo(ax, 160); ctx.lineTo(ax, 520); ctx.moveTo(ax - 40, 330); ctx.lineTo(ax + 40, 330); ctx.stroke()
    ctx.strokeStyle = '#1f1528'; ctx.lineWidth = 26
  }
  pillar(40, 70); pillar(380, 56); pillar(900, 56); pillar(1240, 70)
  // curtains
  for (const [x, d] of [[0, 1], [W, -1]]) {
    const g = ctx.createLinearGradient(x, 0, x + d * 140, 0)
    g.addColorStop(0, '#5a0618')
    g.addColorStop(1, 'rgba(90,6,24,0)')
    ctx.fillStyle = g
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + d * 160, 0); ctx.quadraticCurveTo(x + d * 60, 300, x + d * 90, GROUND); ctx.lineTo(x, GROUND); ctx.fill()
  }
  // marble floor
  const fg = ctx.createLinearGradient(0, GROUND, 0, H)
  fg.addColorStop(0, '#2a1d36')
  fg.addColorStop(1, '#07040b')
  ctx.fillStyle = fg
  ctx.fillRect(0, GROUND, W, H - GROUND)
  for (let row = 0; row < 6; row++) {
    const y0 = GROUND + row * row * 3.2 + row * 6
    const y1 = GROUND + (row + 1) * (row + 1) * 3.2 + (row + 1) * 6
    for (let i = -14; i < 14; i++) {
      if ((i + row) % 2) continue
      const x0 = 640 + i * (60 + row * 10), x1 = 640 + (i + 1) * (60 + row * 10)
      const x2 = 640 + (i + 1) * (60 + (row + 1) * 10), x3 = 640 + i * (60 + (row + 1) * 10)
      ctx.fillStyle = 'rgba(200,170,230,0.06)'
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.lineTo(x2, y1); ctx.lineTo(x3, y1); ctx.fill()
    }
  }
  // reflection of the window on the floor
  const rg = ctx.createRadialGradient(640, GROUND + 30, 10, 640, GROUND + 30, 400)
  rg.addColorStop(0, 'rgba(220,80,140,0.25)')
  rg.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = rg
  ctx.fillRect(0, GROUND, W, H - GROUND)
  ctx.fillStyle = 'rgba(232,196,106,0.4)'
  ctx.fillRect(0, GROUND, W, 2)
  vignette(ctx)
  return c
}

export function paintTitle() {
  const c = makeCanvas()
  const ctx = c.getContext('2d')
  const r = rng(99)
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#05040e')
  sky.addColorStop(0.55, '#1e1036')
  sky.addColorStop(1, '#3a0d26')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, H)
  stars(ctx, r, 340, 520)
  moon(ctx, 900, 250, 150, '#ff4a64', 'rgba(255,40,80,0.4)')
  // castle silhouette
  ctx.fillStyle = '#07040c'
  ctx.beginPath()
  ctx.moveTo(560, H)
  const spires = [[600, 470], [660, 380], [720, 430], [780, 300], [850, 410], [930, 260], [1010, 400], [1080, 340], [1150, 450], [1220, 390], [1280, 470]]
  ctx.lineTo(560, 540)
  for (const [x, y] of spires) {
    ctx.lineTo(x - 18, y + 60); ctx.lineTo(x - 18, y + 20); ctx.lineTo(x, y); ctx.lineTo(x + 18, y + 20); ctx.lineTo(x + 18, y + 60)
  }
  ctx.lineTo(W, H)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,160,90,0.7)'
  for (let i = 0; i < 18; i++) ctx.fillRect(620 + r() * 620, 420 + r() * 220, 3, 6)
  // cliff
  ctx.fillStyle = '#0b0712'
  ctx.beginPath(); ctx.moveTo(0, 600)
  for (let x = 0; x <= 620; x += 30) ctx.lineTo(x, 590 + Math.sin(x * 0.02) * 12 + r() * 6)
  ctx.lineTo(700, H); ctx.lineTo(0, H); ctx.fill()
  // lilies on cliff
  ctx.strokeStyle = '#ff2448'
  ctx.lineWidth = 1.4
  for (let i = 0; i < 40; i++) {
    const x = r() * 600, y = 600 + r() * 100
    for (let k = 0; k < 7; k++) {
      const a = -Math.PI / 2 + (k / 6 - 0.5) * 2.4
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 10, y + Math.sin(a) * 9); ctx.stroke()
    }
  }
  vignette(ctx)
  return c
}

function vignette(ctx) {
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95)
  v.addColorStop(0, 'rgba(0,0,0,0)')
  v.addColorStop(1, 'rgba(0,0,0,0.6)')
  ctx.fillStyle = v
  ctx.fillRect(0, 0, W, H)
}

export { lerp }
