import { rng } from '../../shared/math.ts'
import type { GL, Tex } from './gl.ts'
import { texture } from './gl.ts'

type Ctx = CanvasRenderingContext2D
const TAU = Math.PI * 2
/** Cells of the 4x4 atlas, all drawn here at start-up. */
export const CELL = { maple: 0, ginkgo: 1, pine: 2, bamboo: 3, fern: 4, bush: 5, reed: 6, lotus: 7, faceOpen: 8, soft: 9, smoke: 10, leafA: 11, faceShut: 12, streak: 13, web: 14, spark: 15 } as const

function mapleLeaf(c: Ctx, r: number) {
  c.beginPath()
  const P: [number, number][] = [[0, -1], [0.16, -0.55], [0.55, -0.66], [0.42, -0.26], [0.95, -0.12], [0.55, 0.12], [0.62, 0.5], [0.2, 0.32], [0, 0.42]]
  c.moveTo(0, -r)
  for (const [x, y] of P.slice(1)) c.lineTo(x * r, y * r)
  for (const [x, y] of [...P].reverse().slice(1)) c.lineTo(-x * r, y * r)
  c.closePath(); c.fill()
  c.lineWidth = r * 0.07; c.beginPath(); c.moveTo(0, r * 0.3); c.lineTo(0, r * 0.95); c.stroke()
}
function ginkgoLeaf(c: Ctx, r: number) {
  c.beginPath(); c.moveTo(0, r * 0.55)
  c.quadraticCurveTo(-r * 0.8, r * 0.1, -r * 0.95, -r * 0.35); c.quadraticCurveTo(-r * 0.5, -r * 0.85, -r * 0.08, -r * 0.72); c.lineTo(0, -r * 0.35); c.lineTo(r * 0.08, -r * 0.72)
  c.quadraticCurveTo(r * 0.5, -r * 0.85, r * 0.95, -r * 0.35); c.quadraticCurveTo(r * 0.8, r * 0.1, 0, r * 0.55); c.fill()
  c.lineWidth = r * 0.07; c.beginPath(); c.moveTo(0, r * 0.5); c.lineTo(0, r); c.stroke()
}
const blade = (c: Ctx, len: number, w: number) => { c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(w, -len * 0.35, 0, -len); c.quadraticCurveTo(-w, -len * 0.35, 0, 0); c.fill() }

function face(c: Ctx, open: boolean) {
  // Drawn at chest-portrait scale: brows, eyes, nose shadow, lips. Transparent elsewhere so skin shows through.
  const eye = (s: number) => {
    c.save(); c.translate(128 + s * 45, 116); c.scale(s, 1)
    c.fillStyle = 'rgba(70,30,20,.20)'; c.beginPath(); c.ellipse(1, -5, 28, 15, 0, 0, TAU); c.fill()
    if (open) {
      const lid = () => { c.beginPath(); c.moveTo(-21, 4); c.quadraticCurveTo(-7, -13, 12, -10); c.quadraticCurveTo(22, -7, 27, -1); c.quadraticCurveTo(12, 9, -4, 9); c.quadraticCurveTo(-14, 9, -21, 4); c.closePath() }
      lid(); c.fillStyle = '#e9e2d6'; c.fill(); c.save(); lid(); c.clip()
      c.fillStyle = '#2b1a12'; c.beginPath(); c.arc(2, -1, 10.5, 0, TAU); c.fill(); c.fillStyle = '#5b3a24'; c.beginPath(); c.arc(2, 2, 7, 0, TAU); c.fill(); c.fillStyle = '#0b0706'; c.beginPath(); c.arc(2, -1, 5, 0, TAU); c.fill()
      c.fillStyle = 'rgba(40,20,14,.35)'; c.fillRect(-26, -14, 60, 7); c.fillStyle = '#fff'; c.beginPath(); c.arc(5, -4, 2.4, 0, TAU); c.fill(); c.restore()
      c.strokeStyle = '#1a0f0c'; c.lineWidth = 4.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(-21, 4); c.quadraticCurveTo(-7, -13, 12, -10.5); c.quadraticCurveTo(23, -8, 30, -3); c.stroke()
    } else { c.strokeStyle = '#1a0f0c'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); c.moveTo(-21, 3); c.quadraticCurveTo(2, 12, 28, 1); c.stroke() }
    c.fillStyle = '#1c1311'; c.beginPath(); c.moveTo(-23, -21); c.quadraticCurveTo(4, -37, 32, -25); c.quadraticCurveTo(6, -29, -22, -14); c.closePath(); c.fill()
    c.restore()
  }
  eye(1); eye(-1)
  c.strokeStyle = 'rgba(90,40,26,.5)'; c.lineWidth = 3; c.beginPath(); c.moveTo(119, 158); c.quadraticCurveTo(128, 164, 137, 158); c.stroke()
  c.fillStyle = '#9a4a3c'; c.beginPath(); c.moveTo(108, 186); c.quadraticCurveTo(122, 180, 128, 183); c.quadraticCurveTo(134, 180, 148, 186); c.quadraticCurveTo(128, 200, 108, 186); c.fill()
  c.strokeStyle = 'rgba(60,20,16,.85)'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(106, 186); c.quadraticCurveTo(128, 190, 150, 186); c.stroke()
}

export function paintAtlas(gl: GL, size = 1024): Tex {
  const cv = document.createElement('canvas'); cv.width = cv.height = size
  const c = cv.getContext('2d')!, r = rng(5), S = size / 4, k = S / 256
  const cell = (i: number, f: () => void) => { c.save(); c.translate((i % 4) * S, Math.floor(i / 4) * S); c.scale(k, k); c.beginPath(); c.rect(1, 1, 254, 254); c.clip(); f(); c.restore() }
  const grey = (v: number, w = 0) => `rgb(${Math.min(255, v + w)},${v},${Math.max(0, v - w)})`
  const spray = (n: number, draw: (r: number) => void, lo: number, hi: number, spread = 104) => {
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * spread, v = 105 + (i / n) * 130
      c.save(); c.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); c.rotate(r() * TAU); c.scale(1, 0.62 + r() * 0.38)
      c.fillStyle = c.strokeStyle = grey(v + r() * 20 - 10, r() * 24 - 8); draw(lo + r() * (hi - lo)); c.restore()
    }
  }
  cell(CELL.maple, () => spray(46, (s) => mapleLeaf(c, s), 17, 27, 100))
  cell(CELL.ginkgo, () => spray(54, (s) => ginkgoLeaf(c, s), 14, 21, 102))
  cell(CELL.pine, () => {
    for (let j = 0; j < 15; j++) {
      const x = 40 + r() * 176, y = 50 + r() * 160
      for (let i = 0; i < 46; i++) { c.save(); c.translate(x, y); c.rotate(r() * TAU); c.strokeStyle = grey(95 + j * 7 + r() * 45, 5); c.lineWidth = 1.9; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(3, -18, 0, -30 - r() * 12); c.stroke(); c.restore() }
    }
  })
  cell(CELL.bamboo, () => {
    for (let j = 0; j < 13; j++) {
      const x = 128 + (r() - 0.5) * 150, y = 18 + r() * 120
      for (let i = 0; i < 6; i++) { c.save(); c.translate(x, y); c.rotate(Math.PI + (r() - 0.5) * 2.1); c.fillStyle = grey(120 + j * 7 + r() * 40, 6); blade(c, 66 + r() * 44, 9); c.restore() }
    }
  })
  cell(CELL.fern, () => {
    for (let j = 0; j < 7; j++) {
      const a = (j - 3) * 0.36 + (r() - 0.5) * 0.1, L = 205 - Math.abs(j - 3) * 14
      c.save(); c.translate(128, 250); c.rotate(a)
      for (let i = 3; i < 26; i++) { const t = i / 26, y = -t * L, bend = t * t * 34 * Math.sign(a || 0.1); for (const s of [-1, 1]) { c.save(); c.translate(bend, y); c.rotate(s * (1.15 - t * 0.35)); c.fillStyle = grey(105 + t * 110 + r() * 20, 8); blade(c, 36 * Math.sin(Math.min(1, t * 1.4 + 0.15) * 2.6) + 4, 6); c.restore() } }
      c.restore()
    }
  })
  cell(CELL.bush, () => spray(90, (s) => { c.beginPath(); c.ellipse(0, 0, s * 0.48, s, 0, 0, TAU); c.fill() }, 11, 17, 104))
  cell(CELL.reed, () => {
    for (let i = 0; i < 26; i++) { c.save(); c.translate(84 + r() * 88, 256); c.rotate((r() - 0.5) * 0.75); c.fillStyle = grey(110 + r() * 80, 10); blade(c, 150 + r() * 95, 6); c.restore() }
    for (let i = 0; i < 7; i++) { c.save(); c.translate(90 + r() * 76, 256); c.rotate((r() - 0.5) * 0.4); c.strokeStyle = grey(170, 20); c.lineWidth = 2.5; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -190); c.stroke(); c.fillStyle = grey(225, 22); for (let j = 0; j < 26; j++) { c.save(); c.translate((r() - 0.5) * 10, -170 - r() * 62); c.rotate(r() - 0.5); blade(c, 18, 4); c.restore() } c.restore() }
  })
  cell(CELL.lotus, () => { for (const [n, L, v] of [[9, 118, 175], [8, 92, 215], [6, 62, 245]] as const) for (let i = 0; i < n; i++) { c.save(); c.translate(128, 150); c.rotate(((i + 0.5) / n - 0.5) * 3.5); const g = c.createLinearGradient(0, 0, 0, -L); g.addColorStop(0, '#fff6e8'); g.addColorStop(1, `rgb(${v},${v * 0.62},${v * 0.64})`); c.fillStyle = g; blade(c, L, 34); c.restore() } c.fillStyle = '#e0b24a'; c.beginPath(); c.arc(128, 142, 14, 0, TAU); c.fill() })
  cell(CELL.soft, () => { const g = c.createRadialGradient(128, 128, 0, 128, 128, 126); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.55)'); g.addColorStop(0.6, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256) })
  cell(CELL.smoke, () => { for (let i = 0; i < 60; i++) { const a = r() * TAU, d = r() * 70, s = 18 + r() * 38, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, 'rgba(255,255,255,.17)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256) } })
  cell(CELL.leafA, () => { c.translate(128, 128); c.fillStyle = c.strokeStyle = '#fff'; mapleLeaf(c, 118) })
  // The closed-eye face sits directly beneath the open one, so a blink is a quarter-texture step in V.
  cell(CELL.faceOpen, () => face(c, true))
  cell(CELL.faceShut, () => face(c, false))
  cell(CELL.streak, () => { const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.ellipse(128, 128, 120, 126, 0, 0, TAU); c.fill() })
  cell(CELL.web, () => { c.strokeStyle = 'rgba(255,255,255,.95)'; c.lineWidth = 3; const A = Array.from({ length: 11 }, (_, i) => (i / 11) * TAU + r() * 0.2); for (const a of A) { c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.cos(a) * 126, 128 + Math.sin(a) * 126); c.stroke() } for (let j = 1; j < 9; j++) { c.beginPath(); A.forEach((a, i) => { const q = j * 14 + r() * 3; i ? c.lineTo(128 + Math.cos(a) * q, 128 + Math.sin(a) * q) : c.moveTo(128 + Math.cos(a) * q, 128 + Math.sin(a) * q) }); c.closePath(); c.stroke() } })
  cell(CELL.spark, () => { c.translate(128, 128); for (const [n, R, w] of [[4, 124, 10], [4, 70, 9]] as const) for (let i = 0; i < n; i++) { c.save(); c.rotate((i / n) * TAU + (R < 100 ? TAU / 8 : 0)); c.fillStyle = '#fff'; blade(c, R, w); c.restore() } const g = c.createRadialGradient(0, 0, 0, 0, 0, 60); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(-60, -60, 120, 120) })
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  return texture(gl, size, size, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, { img: cv, mips: true })
}

/** Four channels of tiling noise: broad clouds, streaky fibre, cells, fine cloud. */
export function noiseTexture(gl: GL, n = 256): Tex {
  const r = rng(77), out = new Uint8Array(n * n * 4)
  const lattice = (f: number) => { const g = new Float32Array(f * f).map(() => r()); return (x: number, y: number) => { const X = x * f, Y = y * f, i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), q = (p: number, s: number) => g[(((s % f) + f) % f) * f + (((p % f) + f) % f)]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b } }
  const octs = (f: number, o: number) => { const L = Array.from({ length: o }, (_, i) => lattice(f * 2 ** i)); return (x: number, y: number) => { let s = 0, a = 0.5, t = 0; for (const l of L) { s += l(x, y) * a; t += a; a *= 0.55 } return s / t } }
  const A = octs(4, 6), B = octs(7, 5), C = octs(12, 4), pts = Array.from({ length: 90 }, () => [r(), r()])
  const norm = (v: number) => Math.max(0, Math.min(255, ((v - 0.5) * 1.75 + 0.5) * 255))
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, o = (y * n + x) * 4
    let d1 = 9, d2 = 9
    for (const p of pts) { let dx = Math.abs(p[0] - u), dy = Math.abs(p[1] - v); if (dx > 0.5) dx = 1 - dx; if (dy > 0.5) dy = 1 - dy; const d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d } else if (d < d2) d2 = d }
    out[o] = norm(A(u, v)); out[o + 1] = norm(B(u, v)); out[o + 2] = Math.min(255, (Math.sqrt(d2) - Math.sqrt(d1)) * 255 * 9); out[o + 3] = norm(C(u, v))
  }
  return texture(gl, n, n, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, { data: out, mips: true, repeat: true })
}
