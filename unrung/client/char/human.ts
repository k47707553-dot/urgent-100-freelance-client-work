import type { NpcLook } from '../../shared/data/npcs.ts'
import { clamp, noise, rng, smooth } from '../../shared/math.ts'
import { Geo, MAT } from '../gfx/geo.ts'
import { cross, hex, mix3, norm, sub } from '../gfx/math3.ts'
import type { V3 } from '../gfx/math3.ts'
import { B } from './rig.ts'

type W = [number, number][]
export interface Ring { c: V3; u: V3; v: V3 }
export const ring = (x: number, y: number, z: number, rx: number, rz: number): Ring => ({ c: [x, y, z], u: [rx, 0, 0], v: [0, 0, rz] })
/** Skin surface through rings. `col` may tint each vertex; `fold` ripples the radius for cloth. */
export function loft(g: Geo, rings: Ring[], seg: number, o: { col?: (a: number, t: number) => V3; fold?: (a: number, t: number) => number; cap?: boolean } = {}) {
  const from = g.pos.length / 3, L = rings.length
  rings.forEach((r, j) => {
    const t = j / (L - 1)
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), k = o.fold ? o.fold(a, t) : 1
      g.vert([r.c[0] + (r.u[0] * s + r.v[0] * c) * k, r.c[1] + (r.u[1] * s + r.v[1] * c) * k, r.c[2] + (r.u[2] * s + r.v[2] * c) * k], [0, 1, 0], i / seg, t, o.col ? o.col(a, t) : g.c)
    }
  })
  const w = seg + 1
  for (let j = 0; j < L - 1; j++) for (let i = 0; i < seg; i++) { const a = from + j * w + i; g.idx.push(a, a + 1, a + w + 1, a, a + w + 1, a + w) }
  if (o.cap) for (const e of [0, L - 1]) { const c = g.vert(rings[e].c, [0, 1, 0], 0.5, e ? 1 : 0, o.col ? o.col(0, e ? 1 : 0) : g.c); for (let i = 0; i < seg; i++) { const b = from + e * w + i; g.idx.push(c, b, b + 1) } }
  g.renormal(from)
}
/** Weights that slide along a chain of bones by height. */
export const chain = (list: [number, number][], soft = 0.05) => (p: V3): W => {
  for (let i = 0; i < list.length - 1; i++) {
    const y = list[i + 1][1]
    if (p[1] > y - soft) { const t = smooth(y + soft, y - soft, p[1]); return t <= 0 ? [[list[i][0], 1]] : [[list[i][0], 1 - t], [list[i + 1][0], t]] }
  }
  return [[list[list.length - 1][0], 1]]
}
const only = (b: number) => (): W => [[b, 1]]
const lum = (c: V3) => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1
const dark = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k]

export interface Outfit extends NpcLook { hero?: boolean; tight?: boolean; tool?: 'hammer' | 'broom' }
export const heroLook = (robe: string): Outfit => {
  const c: Record<string, [string, string, string]> = { plain: ['#40525e', '#d9cdb2', '#9c3f26'], robeRust: ['#b4502a', '#ecd9b0', '#33413f'], robeCeladon: ['#86ac9a', '#f2ead6', '#4a5f68'], robeInk: ['#23262c', '#a98a4a', '#8d2f26'] }
  const [a, b, d] = c[robe] ?? c.plain
  return { robe: a, trim: b, sash: d, hair: '#1b1719', skin: '#d6a37c', height: 1, bulk: 1, hairStyle: 'topknot', hero: true, tight: true }
}
const headShape = (n: V3): V3 => {
  const jaw = Math.max(0, -n[1]), k = 1 - 0.3 * jaw ** 1.6
  return [n[0] * 0.083 * k * (1 + 0.05 * (1 - Math.abs(n[1]))), 1.635 + n[1] * 0.118, 0.012 + n[2] * (n[2] > 0 ? 0.092 * (1 - 0.1 * jaw) : 0.1) * (1 - 0.12 * jaw) + jaw * 0.012]
}
function head(g: Geo, skin: V3) {
  g.skin = only(B.head)
  const N = 22, M = 16
  for (const [mat, a0, a1] of [[MAT.face, -1.5708, 1.5708], [MAT.skin, 1.5708, 4.7124]]) {
    g.paint(skin, mat); const from = g.pos.length / 3
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      const a = a0 + ((a1 - a0) * i) / N, b = (j / M) * Math.PI, n: V3 = [Math.sin(a) * Math.sin(b), -Math.cos(b), Math.cos(a) * Math.sin(b)], p = headShape(n)
      if (mat === MAT.face) {
        // Eye sockets sink, cheeks and brow stand out a little.
        const ex = Math.abs(p[0]) - 0.033, ey = p[1] - 1.642; p[2] -= 0.0075 * Math.exp(-(ex * ex) / 0.0002 - (ey * ey) / 0.00012)
      }
      g.vert(p, [0, 0, 1], clamp(0.125 + (-p[0] / 0.2) * -0.25, 0.004, 0.246), clamp(0.5 + ((1.735 - p[1]) / 0.205) * 0.25, 0.503, 0.747))
    }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = from + j * (N + 1) + i; g.idx.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1) }
    g.renormal(from)
  }
  // Both halves meet at the ears; weld their shading there.
  g.paint(skin, MAT.skin)
  g.at(0, 1.622, 0.1, () => { const f = g.pos.length / 3; g.push(0, 0, 0, 0, -0.18); g.lathe([[0.0105, -0.014], [0.0095, -0.006], [0.0055, 0.016], [0.0015, 0.03]], 8, 0.8); g.pop(); g.renormal(f) })
  for (const s of [-1, 1]) g.at(s * 0.083, 1.632, 0.004, () => g.blob(0.011, 0.028, 0.018, 8), 0, 0, s * -0.12)
  g.skin = chain([[B.head, 0], [B.neck, 1.545], [B.chest, 1.45]], 0.03)
  loft(g, [ring(0, 1.57, 0, 0.046, 0.05), ring(0, 1.5, -0.006, 0.043, 0.046), ring(0, 1.42, -0.012, 0.062, 0.055)], 12)
}
function hair(g: Geo, l: Outfit) {
  if (l.hairStyle === 'bald') return
  const c = dark(hex(l.hair), lum(hex(l.hair)) > 0.4 ? 0.55 : 1)
  g.paint(c, MAT.hair); g.skin = only(B.head)
  const N = 30, M = 18, from = g.pos.length / 3
  for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2, b = (j / M) * Math.PI, n: V3 = [Math.sin(a) * Math.sin(b), -Math.cos(b), Math.cos(a) * Math.sin(b)]
    // Hairline: high over the brow with a soft peak, down past the ears, low on the nape.
    const f = Math.cos(a), line = f > 0.15 ? 0.52 + 0.12 * Math.abs(Math.sin(a * 2)) - 0.05 * Math.cos(a * 6) * 0.5 : f > -0.25 ? -0.12 : -0.52
    const cover = smooth(line - 0.12, line + 0.1, n[1]), p = headShape(n), k = 0.9 + cover * (0.215 + 0.018 * Math.sin(a * 23 + n[1] * 4))
    g.vert([p[0] * k, 1.635 + (p[1] - 1.635) * (0.93 + cover * 0.17), 0.006 + (p[2] - 0.006) * k], n, (i / N) * 8, j / M, dark(c, 0.75 + cover * 0.3))
  }
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = from + j * (N + 1) + i; g.idx.push(a, a + 1, a + N + 2, a, a + N + 2, a + N + 1) }
  g.renormal(from)
  const lock = (pts: V3[], r: number[], skin: (p: V3) => W) => { g.skin = skin; g.paint(c, MAT.hair); g.tube(pts, r, 7) }
  const fall = (p: V3): W => { const t = smooth(1.64, 1.3, p[1]); return [[B.head, 1 - t], [B.hair, t]] }
  if (l.hairStyle === 'topknot') {
    g.at(0, 1.772, -0.03, () => g.blob(0.042, 0.04, 0.042, 12, (n) => 1 + 0.06 * Math.sin(Math.atan2(n[0], n[2]) * 6)))
    g.paint(hex(l.sash), MAT.cloth); g.at(0, 1.742, -0.028, () => g.lathe([[0.03, -0.01], [0.034, 0], [0.03, 0.012]], 12))
    g.paint('#c9a45a', MAT.bronze); g.push(0, 1.772, -0.03, 0.2, 0, Math.PI / 2); g.cyl(0.0045, 0.003, 0.17, 6, 0, -0.085, 0); g.pop()
    if (l.hero) { // A long tail from the knot, and two loose strands.
      lock([[0, 1.79, -0.06], [0, 1.8, -0.1], [0.005, 1.72, -0.145], [0.012, 1.55, -0.15], [0.006, 1.38, -0.155], [0, 1.24, -0.15]], [0.018, 0.026, 0.032, 0.032, 0.024, 0.004], fall)
      for (const s of [-1, 1]) lock([[s * 0.05, 1.735, 0.07], [s * 0.074, 1.69, 0.085], [s * 0.083, 1.62, 0.07], [s * 0.08, 1.56, 0.062]], [0.006, 0.009, 0.007, 0.001], only(B.head))
    }
  } else if (l.hairStyle === 'bun') {
    g.at(0, 1.72, -0.095, () => g.blob(0.055, 0.052, 0.05, 12, (n) => 1 + 0.05 * Math.sin(n[1] * 14))); g.at(0, 1.765, -0.05, () => g.blob(0.04, 0.035, 0.04, 10))
    g.paint('#c9a45a', MAT.bronze); g.push(0, 1.73, -0.1, 0, 0.3, 1.2); g.cyl(0.0045, 0.003, 0.18, 6, 0, -0.09, 0); g.pop(); g.paint('#a8322a', MAT.glow); g.paint(dark(hex('#a8322a'), 0.9), MAT.matte); g.at(0.085, 1.765, -0.1, () => g.blob(0.011, 0.011, 0.011, 6))
  } else if (l.hairStyle === 'long') {
    g.skin = fall; loft(g, [ring(0, 1.7, -0.07, 0.07, 0.045), ring(0, 1.58, -0.09, 0.086, 0.04), ring(0, 1.42, -0.115, 0.092, 0.03), ring(0, 1.24, -0.13, 0.08, 0.022), ring(0, 1.1, -0.135, 0.045, 0.012)], 14, { fold: (a) => 1 + 0.05 * Math.sin(a * 9), cap: true })
    for (const s of [-1, 1]) lock([[s * 0.07, 1.72, 0.05], [s * 0.088, 1.62, 0.045], [s * 0.095, 1.48, 0.05], [s * 0.09, 1.34, 0.07]], [0.008, 0.013, 0.012, 0.002], fall)
  } else { // bob
    g.skin = only(B.head); loft(g, [ring(0, 1.71, -0.02, 0.09, 0.1), ring(0, 1.62, -0.03, 0.105, 0.098), ring(0, 1.535, -0.035, 0.1, 0.09), ring(0, 1.51, -0.035, 0.085, 0.078)], 26, { fold: (a) => (Math.cos(a) > 0.42 ? 0.72 : 1) + 0.02 * Math.sin(a * 17) })
  }
  if (l.beard) {
    const k = l.beard; g.skin = (p) => { const t = smooth(1.55, 1.36, p[1]) * 0.35; return [[B.head, 1 - t], [B.chest, t]] }; g.paint(c, MAT.hair)
    for (const [x, w] of [[0, 1], [-0.022, 0.8], [0.022, 0.8]]) g.tube([[x * 0.8, 1.55, 0.088], [x, 1.52, 0.1], [x * 0.9, 1.52 - 0.1 * k * w, 0.108], [x * 0.3, 1.52 - 0.26 * k * w, 0.1]], [0.012, 0.018, 0.015, 0.001], 6)
    for (const s of [-1, 1]) g.tube([[s * 0.004, 1.585, 0.107], [s * 0.026, 1.578, 0.1], [s * 0.04, 1.55 - 0.02 * k, 0.09]], [0.004, 0.005, 0.0008], 5)
  }
}

/** A clothed person. Everything is one mesh so a crowd stays cheap. */
export function human(l: Outfit): Geo {
  const g = new Geo(), robe = hex(l.robe), trim = dark(hex(l.trim), 0.72), sash = hex(l.sash), skin = hex(l.skin), k = l.bulk, under = hex('#b9ad93')
  head(g, skin); hair(g, l)
  // Torso
  const torso = chain([[B.chest, 9], [B.spine, 1.17], [B.hips, 1.03]], 0.09)
  g.skin = torso; g.paint(robe, MAT.cloth)
  loft(g, [ring(0, 1.47, -0.014, 0.03, 0.03), ring(0, 1.474, -0.014, 0.058, 0.053), ring(0, 1.456, -0.012, 0.098 * k, 0.066 * k), ring(0, 1.425, -0.008, 0.146 * k, 0.082 * k), ring(0, 1.35, 0, 0.158 * k, 0.108 * k), ring(0, 1.25, 0.004, 0.153 * k, 0.114 * k), ring(0, 1.13, 0.004, 0.14 * k, 0.106 * k), ring(0, 1.02, 0, 0.138 * k, 0.108 * k), ring(0, 0.94, 0, 0.145 * k, 0.112 * k)], 22, { fold: (a, t) => 1 + 0.014 * Math.sin(a * 11 + t * 5) + 0.02 * smooth(0.55, 0.85, t) * Math.sin(a * 16 + 2), col: (a, t) => dark(robe, 0.72 + 0.28 * smooth(1.0, 0.35, Math.abs(Math.sin(a)) * smooth(0.1, 0.4, t)) - 0.12 * smooth(0.55, 0.85, t) * (0.5 + 0.5 * Math.sin(a * 16))) })
  // Crossed collars: pale under-robe, then the trim, left over right.
  const strip = (s: number, off: number, w: number, c: V3) => {
    g.paint(c, MAT.cloth); const f = g.pos.length / 3
    const P: V3[] = [[s * 0.042, 1.492, -0.05], [s * 0.056, 1.488, -0.01], [s * 0.052, 1.462, 0.04], [s * 0.036, 1.41, 0.084 * k], [s * 0.004, 1.32, 0.111 * k], [s * -0.04, 1.2, 0.114 * k], [s * -0.078, 1.06, 0.094 * k]]
    P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], z = P[Math.min(P.length - 1, i + 1)], d = norm(sub(z, a)), n = norm([p[0] * 0.5, 0.05, i < 1 ? -0.4 : Math.max(0.05, p[2])]), e = norm(cross(d, n)); for (const [u, h] of [[-1, -0.004], [-0.8, 0.008], [0.8, 0.008], [1, -0.004]]) g.vert([p[0] + e[0] * u * w + n[0] * (h + off), p[1] + e[1] * u * w + n[1] * (h + off), p[2] + e[2] * u * w + n[2] * (h + off)], n, u, i / 6) })
    for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < 3; j++) { const a = f + i * 4 + j; g.idx.push(a, a + 1, a + 5, a, a + 5, a + 4) } g.renormal(f)
  }
  for (const s of [-1, 1]) strip(s, 0.004, 0.031, under)
  strip(-1, 0.008, 0.0215, trim); strip(1, 0.0125, 0.0215, trim)
  // Skirt of the robe: four hem bones plus a pull from the nearer thigh.
  const hem = l.tight ? 0.46 : 0.17, top = 1.0
  const skirtSkin = (p: V3): W => {
    const t = smooth(top, 0.62, p[1]), a = Math.atan2(p[0], p[2]), f = Math.cos(a), s = Math.sin(a), side = s > 0 ? B.thighL : B.thighR, fb = f > 0 ? B.skF : B.skB, lr = s > 0 ? B.skL : B.skR
    const q = 0.42 * t * Math.abs(s) ** 0.5 * (l.tight ? 1 : 0.8), r = t - q
    return [[B.hips, 1 - t], [side, q], [fb, r * f * f], [lr, r * s * s]]
  }
  g.skin = skirtSkin; g.paint(robe, MAT.cloth)
  const rows = 9, rg: Ring[] = []
  for (let j = 0; j <= rows; j++) { const t = j / rows, y = top + 0.02 - (top + 0.02 - hem) * t, w = 0.143 * k + (l.tight ? 0.1 : 0.12) * t ** 0.85, d = 0.112 * k + (l.tight ? 0.1 : 0.13) * t ** 0.85; rg.push(ring(0, y, 0, w, d)) }
  loft(g, rg, 34, { fold: (a, t) => 1 + t * (0.06 * Math.sin(a * 9 + 1) + 0.026 * Math.sin(a * 17)), col: (a, t) => { const edge = t > 0.93 || (Math.abs(a - 0.42) < 0.12 && t > 0.05); return edge ? trim : dark(robe, 0.62 + 0.42 * (0.5 + 0.5 * Math.sin(a * 9 + 1)) ** 0.8) } })
  // A paler under-skirt gives the hem depth.
  if (!l.tight) { g.paint(mix3(trim, [0.6, 0.55, 0.45], 0.5), MAT.cloth); loft(g, [ring(0, 0.5, 0, 0.2 * k, 0.18 * k), ring(0, 0.13, 0, 0.235 * k, 0.215 * k)], 22) }
  // Sash, knot and tails
  g.skin = chain([[B.spine, 9], [B.hips, 1.05]], 0.05); g.paint(sash, MAT.cloth)
  loft(g, [ring(0, 1.085, 0.002, 0.139 * k, 0.108 * k), ring(0, 1.075, 0.002, 0.149 * k, 0.118 * k), ring(0, 1.04, 0, 0.149 * k, 0.12 * k), ring(0, 0.985, 0, 0.153 * k, 0.123 * k), ring(0, 0.972, 0, 0.144 * k, 0.115 * k)], 22)
  g.at(0.045, 1.03, 0.12 * k, () => g.blob(0.03, 0.026, 0.02, 9))
  g.skin = (p) => { const t = smooth(1.02, 0.84, p[1]); return [[B.hips, 1 - t], [B.sash, t]] }
  for (const [x, len, w] of [[0.034, 0.46, 0.03], [0.07, 0.38, 0.026]]) { const f = g.pos.length / 3; loft(g, [0, 0.25, 0.5, 0.75, 1].map((t) => ring(x + t * 0.02, 1.02 - len * t, 0.125 * k + t * 0.09, w * (0.7 + t * 0.5), 0.005)), 8, { cap: true }); g.renormal(f) }
  // Legs, bound calves, shoes
  for (const [s, th, sh, ft] of [[1, B.thighL, B.shinL, B.footL], [-1, B.thighR, B.shinR, B.footR]]) {
    g.skin = (p) => (p[1] > 0.42 ? chain([[th, 9], [sh, 0.5]], 0.06)(p) : chain([[sh, 9], [ft, 0.1]], 0.035)(p))
    g.paint(l.tight ? dark(robe, 0.55) : hex('#5a5348'), MAT.cloth)
    loft(g, [ring(s * 0.088, 0.95, 0, 0.088, 0.095), ring(s * 0.092, 0.8, 0.004, 0.088, 0.094), ring(s * 0.097, 0.62, 0.008, 0.075, 0.08), ring(s * 0.1, 0.5, 0.014, 0.066, 0.07), ring(s * 0.101, 0.4, 0.002, 0.07, 0.074), ring(s * 0.101, 0.33, -0.006, 0.068, 0.072), ring(s * 0.101, 0.3, -0.006, 0.055, 0.06)], 14, { fold: (a, t) => 1 + 0.025 * Math.sin(a * 7 + t * 20) })
    g.paint(l.tight ? '#cdbf9f' : '#3a332c', MAT.cloth)
    loft(g, [ring(s * 0.101, 0.35, -0.006, 0.06, 0.065), ring(s * 0.101, 0.3, -0.008, 0.062, 0.067), ring(s * 0.102, 0.2, -0.012, 0.05, 0.054), ring(s * 0.102, 0.1, -0.012, 0.042, 0.048)], 14, { fold: (_a, t) => 1 + 0.035 * Math.sin(t * 44) })
    g.skin = only(ft); g.paint('#2a2320', MAT.cloth)
    loft(g, [[-0.075, 0.052, 0.034, 0.045], [-0.06, 0.05, 0.043, 0.05], [0.0, 0.052, 0.046, 0.052], [0.06, 0.042, 0.05, 0.042], [0.11, 0.032, 0.047, 0.032], [0.145, 0.03, 0.03, 0.022], [0.155, 0.03, 0.008, 0.008]].map(([z, y, w, h]) => ({ c: [s * 0.103, y, z], u: [w, 0, 0], v: [0, h, 0] }) as Ring), 12, { cap: true, col: (a) => (Math.cos(a) < -0.6 ? hex('#cbbf9f') : hex('#2a2320')) })
  }
  // Arms
  for (const [s, up, lo, hd] of [[1, B.armL, B.foreL, B.handL], [-1, B.armR, B.foreR, B.handR]]) {
    const arm = chain([[up, 9], [lo, 1.14]], 0.055)
    g.skin = (p) => { const t = smooth(0.115, 0.19, Math.abs(p[0])); return p[1] > 1.3 && t < 1 ? [[B.chest, 1 - t], [up, t]] : arm(p) }
    g.paint(robe, MAT.cloth); const kk = Math.sqrt(k), S = (y: number, off: number, rx: number, rz: number) => { const t = (1.405 - y) / 0.51; return ring(s * (0.17 * kk + t * 0.095 + off), y, -0.005 + (y < 1.14 ? (1.14 - y) * 0.12 : 0), rx * kk, rz * kk) }
    if (l.tight) {
      loft(g, [S(1.462, -0.075, 0.004, 0.02), S(1.455, -0.05, 0.03, 0.045), S(1.435, -0.024, 0.05, 0.058), S(1.39, -0.006, 0.058, 0.066), S(1.3, -0.002, 0.056, 0.062), S(1.2, 0, 0.053, 0.058), S(1.14, 0, 0.056, 0.06), S(1.08, 0, 0.06, 0.064), S(1.045, 0, 0.05, 0.053)], 16, { fold: (a, t) => 1 + 0.035 * Math.sin(a * 5 + t * 26), col: (a, t) => dark(robe, 0.86 + 0.16 * Math.sin(a * 5 + t * 26)) })
      g.paint('#6b4630', MAT.wood); loft(g, [S(1.075, 0, 0.044, 0.047), S(1.06, 0, 0.049, 0.052), S(0.98, 0, 0.043, 0.046), S(0.92, 0, 0.037, 0.04), S(0.912, 0, 0.032, 0.036)], 14, { col: (a, t) => (Math.abs((t * 5) % 1 - 0.5) < 0.1 && Math.cos(a) > -0.3 ? hex('#c9a45a') : hex('#5c3b28')) })
    } else {
      // Hanging sleeves: the cuff drops behind the wrist.
      const C = (y: number, back: number, rx: number, rz: number): Ring => { const q = S(y, 0, rx, rz); q.c[2] -= back; q.v = [0, -rz * 0.55, rz * 0.9]; return q }
      loft(g, [S(1.462, -0.075, 0.004, 0.02), S(1.455, -0.05, 0.03, 0.045), S(1.435, -0.024, 0.052, 0.06), S(1.39, -0.006, 0.06, 0.068), S(1.28, 0, 0.061, 0.068), S(1.16, 0, 0.068, 0.078), C(1.06, 0.012, 0.07, 0.092), C(0.98, 0.024, 0.072, 0.112), C(0.925, 0.034, 0.074, 0.126)], 18, { fold: (a, t) => 1 + 0.035 * t * Math.sin(a * 6 + t * 9), col: (a, t) => (t > 0.93 ? trim : dark(robe, 0.86 + 0.16 * Math.sin(a * 6 + t * 9))) })
      g.paint(dark(robe, 0.22), MAT.cloth); loft(g, [C(0.925, 0.034, 0.072, 0.123), C(1.0, 0.02, 0.05, 0.07)], 16)
      g.paint(under, MAT.cloth); loft(g, [S(1.0, 0, 0.034, 0.038), S(0.915, 0, 0.035, 0.038)], 12)
    }
    // Hand: palm, four fingers with a natural curl, thumb.
    g.skin = only(hd); g.paint(skin, MAT.skin)
    const hx = s * 0.265
    g.at(hx, 0.862, 0.024, () => g.blob(0.021, 0.044, 0.036, 10))
    for (let i = 0; i < 4; i++) { const z = 0.05 - i * 0.0175, n = [0.052, 0.058, 0.054, 0.043][i]; g.tube([[hx, 0.836, z], [hx - s * 0.004, 0.836 - n * 0.55, z + 0.001], [hx - s * 0.017, 0.836 - n, z + 0.002]], [0.0098, 0.0088, 0.0066], 6) }
    g.tube([[hx - s * 0.004, 0.872, 0.05], [hx - s * 0.012, 0.848, 0.07], [hx - s * 0.018, 0.82, 0.074]], [0.012, 0.0105, 0.0075], 6)
  }
  extras(g, l, k)
  return g
}
function extras(g: Geo, l: Outfit, k: number) {
  if (l.hero) {
    // Chimes on a cord at the left hip.
    g.skin = (p) => { const t = smooth(0.98, 0.85, p[1]); return [[B.hips, 1 - t], [B.skL, t]] }
    for (let i = 0; i < 3; i++) { const a = 0.75 + i * 0.36, x = Math.sin(a) * 0.17, z = Math.cos(a) * 0.145, y = 0.87 - (i % 2) * 0.03; g.paint('#7c2d20', MAT.cloth); g.cyl(0.003, 0.003, 0.985 - y, 4, x, y, z, false); g.paint(['#c49a48', '#8f9a8a', '#b0703c'][i], MAT.bronze); g.at(x, y - 0.045, z, () => g.lathe([[0.024, 0], [0.021, 0.008], [0.0175, 0.028], [0.012, 0.042], [0, 0.046]], 10)) }
    // Bedroll strap across the chest.
    g.skin = chain([[B.chest, 9], [B.spine, 1.17]], 0.08); g.paint('#5c3b28', MAT.wood)
    g.tube([[-0.12, 1.452, -0.02], [-0.115, 1.43, 0.06], [-0.05, 1.33, 0.122], [0.05, 1.18, 0.125], [0.13, 1.09, 0.06], [0.13, 1.1, -0.06], [0.04, 1.24, -0.125], [-0.06, 1.38, -0.115], [-0.12, 1.452, -0.03]], Array(9).fill(0.0125), 5, false)
  }
  if (l.extra === 'apron') {
    g.paint('#4a3324', MAT.wood); g.skin = chain([[B.chest, 9], [B.spine, 1.15], [B.hips, 1.02], [B.skF, 0.8]], 0.08)
    const f = g.pos.length / 3, R = [[1.38, 0.09, 0.122], [1.25, 0.12, 0.13], [1.05, 0.15, 0.135], [0.9, 0.16, 0.16], [0.7, 0.165, 0.205], [0.48, 0.16, 0.25]]
    R.forEach(([y, w, z]) => { for (let i = 0; i <= 6; i++) { const u = i / 3 - 1; g.vert([u * w * k, y, z * k - u * u * 0.05], [0, 0, 1], i / 6, y) } })
    for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) { const a = f + j * 7 + i; g.idx.push(a, a + 7, a + 1, a + 1, a + 7, a + 8) } g.renormal(f)
  }
  if (l.extra === 'hat') { g.skin = only(B.head); g.paint('#b8965a', MAT.wood); const f = g.pos.length / 3; g.at(0, 1.705, 0, () => { g.lathe([[0.3, -0.03], [0.17, 0.05], [0.02, 0.135], [0, 0.14]], 22); g.lathe([[0.3, -0.032], [0.1, 0.04]], 22) }); g.renormal(f) }
  if (l.extra === 'cane') { g.skin = only(B.weapon); g.paint('#5b3a26', MAT.wood); g.tube([[0, -0.86, 0], [0.01, -0.4, 0.01], [-0.005, 0, 0], [0, 0.22, 0], [0.03, 0.3, 0], [0.07, 0.3, 0]], [0.011, 0.013, 0.014, 0.015, 0.017, 0.012], 7) }
  if (l.extra === 'staff' || l.hero) staff(g)
  if (l.tool === 'hammer') { g.skin = only(B.weapon); g.paint('#6e4a2e', MAT.wood); g.tube([[0, -0.1, 0], [0, 0.34, 0]], [0.014, 0.013], 7); g.paint('#5c5a58', MAT.bronze); g.push(0, 0.33, 0, 0, Math.PI / 2); g.cyl(0.038, 0.038, 0.15, 10, 0, -0.075, 0); g.pop() }
  if (l.tool === 'broom') { g.skin = only(B.weapon); g.paint('#8a6a44', MAT.wood); g.tube([[0, -0.6, 0], [0, 0.8, 0]], [0.014, 0.013], 7); g.paint('#b89a5a', MAT.hair); loft(g, [ring(0, -0.55, 0, 0.02, 0.02), ring(0, -0.64, 0, 0.045, 0.03), ring(0, -0.95, 0, 0.13, 0.05)], 14, { cap: true, fold: (a, t) => 1 + t * 0.1 * Math.sin(a * 13) }) }
  if (l.extra === 'roll') { g.skin = only(B.chest); for (const [x, y, c] of [[0.02, 1.36, '#e6dcc0'], [-0.03, 1.3, '#d3bd8a']] as const) { g.paint(c, MAT.cloth); g.push(x, y, -0.16, 0, 0, 1.0); g.cyl(0.03, 0.03, 0.5, 10, 0, -0.25, 0); g.paint('#5b3a26', MAT.wood); for (const e of [-0.27, 0.25]) g.cyl(0.015, 0.015, 0.03, 8, 0, e, 0); g.pop() } }
}
export function staff(g: Geo) {
  g.skin = only(B.weapon); g.paint('#6e4a2e', MAT.wood); g.tube([[0, -0.85, 0], [0.004, -0.3, 0], [-0.003, 0.3, 0], [0, 0.82, 0]], [0.0165, 0.0175, 0.0175, 0.016], 9)
  g.paint('#a98238', MAT.bronze); for (const y of [-0.87, 0.74]) g.at(0, y, 0, () => g.lathe([[0.0165, 0], [0.024, 0.006], [0.023, 0.1], [0.026, 0.107], [0.026, 0.12], [0.018, 0.128]], 11)); g.at(0, 0.86, 0, () => g.blob(0.02, 0.03, 0.02, 8))
  g.paint('#a8322a', MAT.cloth); for (let i = 0; i < 3; i++) g.at(0, -0.09 + i * 0.085, 0, () => g.lathe([[0.0185, 0], [0.0205, 0.008], [0.0205, 0.03], [0.0185, 0.038]], 9))
  g.tube([[0.02, 0.74, 0], [0.05, 0.68, 0.01], [0.055, 0.58, 0.01]], [0.004, 0.006, 0.012], 5)
}
/** The Hushwarden: a drowned bell-keeper whose head has become a bell. Uses the human skeleton at twice the size. */
export function warden(): Geo {
  const g = new Geo(), r = rng(31), cloth = hex('#2c3836'), bz = hex('#6f7a5c')
  g.skin = chain([[B.chest, 9], [B.spine, 1.17], [B.hips, 1.03]], 0.09); g.paint(bz, MAT.bronze)
  loft(g, [ring(0, 1.5, -0.02, 0.09, 0.09), ring(0, 1.46, -0.02, 0.2, 0.14), ring(0, 1.38, 0, 0.25, 0.17), ring(0, 1.26, 0.01, 0.235, 0.18), ring(0, 1.14, 0, 0.2, 0.15), ring(0, 1.04, 0, 0.19, 0.145), ring(0, 0.94, 0, 0.21, 0.165)], 24, { fold: (a, t) => 1 + 0.02 * Math.sin(t * 40) + 0.015 * Math.sin(a * 12) })
  g.paint('#8a6b34', MAT.bronze); for (const y of [1.06, 1.3]) g.at(0, y, 0, () => { g.push(0, 0, 0, 0, 0, 0, y > 1.2 ? 0.247 : 0.2, 1, y > 1.2 ? 0.188 : 0.158); g.lathe([[1, -0.02], [1.05, 0], [1.05, 0.03], [1, 0.05]], 24); g.pop() })
  g.at(0, 1.27, 0.175, () => { g.push(0, 0, 0, 0, Math.PI / 2); g.lathe([[0.09, 0], [0.085, 0.03], [0.05, 0.045], [0, 0.05]], 18); g.pop() })
  // Bell for a head, dark inside, with two cold lights.
  g.skin = only(B.head); g.paint('#5f7a62', MAT.bronze); g.at(0, 1.5, 0.02, () => { g.lathe([[0.215, -0.02], [0.2, 0.03], [0.165, 0.12], [0.15, 0.24], [0.135, 0.32], [0.09, 0.375], [0, 0.39]], 26); g.lathe([[0.215, -0.02], [0.18, 0.02], [0.14, 0.14], [0.05, 0.22]], 22); g.paint('#8a6b34', MAT.bronze); for (const y of [0.03, 0.13, 0.27]) g.lathe([[0.205 - y * 0.25, y], [0.215 - y * 0.25, y + 0.008], [0.2 - y * 0.25, y + 0.02]], 26); g.tube([[-0.05, 0.38, 0], [-0.045, 0.46, 0], [0.045, 0.46, 0], [0.05, 0.38, 0]], [0.02, 0.022, 0.022, 0.02], 7) })
  g.paint([0.35, 1.9, 1.7], MAT.glow); for (const s of [-1, 1]) g.at(s * 0.055, 1.64, 0.172, () => { g.push(0, 0, 0, 0, -0.2, s * 0.25); g.box(0.055, 0.016, 0.012); g.pop() })
  // Waterlogged robe in strips
  const skirt = (p: V3): W => { const t = smooth(1.0, 0.62, p[1]), a = Math.atan2(p[0], p[2]), f = Math.cos(a), s = Math.sin(a), q = 0.35 * t * Math.abs(s); return [[B.hips, 1 - t], [s > 0 ? B.thighL : B.thighR, q], [f > 0 ? B.skF : B.skB, (t - q) * f * f], [s > 0 ? B.skL : B.skR, (t - q) * s * s]] }
  g.skin = skirt; g.paint(cloth, MAT.cloth)
  loft(g, Array.from({ length: 9 }, (_, j) => { const t = j / 8; return ring(0, 1.0 - t * 0.88, 0, 0.2 + t * 0.12, 0.155 + t * 0.14) }), 36, { fold: (a, t) => 1 + t * (0.07 * Math.sin(a * 11) + 0.05 * noise(a * 6, t * 4)), col: (a, t) => dark(cloth, 0.6 + 0.6 * noise(a * 4, t * 7)) })
  for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; g.paint(i % 3 ? '#3a4a44' : '#5a4a34', MAT.cloth); loft(g, [0, 0.35, 0.7, 1].map((t) => ring(Math.sin(a) * (0.21 + t * 0.13), 0.98 - t * (0.45 + r() * 0.35), Math.cos(a) * (0.17 + t * 0.14), 0.05 * (1 - t * 0.55), 0.012)), 7, { cap: true }) }
  g.skin = (p) => { const t = smooth(1.36, 0.9, p[1]); return [[B.chest, 1 - t], [B.skB, t]] }; g.paint('#1f2b2b', MAT.cloth)
  { const f = g.pos.length / 3; for (let j = 0; j <= 10; j++) for (let i = 0; i <= 12; i++) { const u = i / 6 - 1, t = j / 10; g.vert([u * (0.24 + t * 0.16), 1.46 - t * (1.18 + 0.14 * noise(i * 0.9, 2)), -0.12 - t * 0.24 - (1 - u * u) * 0.08 + Math.sin(i * 1.7) * 0.02 * t], [0, 0, -1], u, t) } for (let j = 0; j < 10; j++) for (let i = 0; i < 12; i++) { if (j > 6 && noise(i * 1.3, 7) < (j - 6) * 0.17) continue; const a = f + j * 13 + i; g.idx.push(a, a + 1, a + 13, a + 1, a + 14, a + 13) } g.renormal(f) }
  for (const [s, up, lo, hd, th, sh, ft] of [[1, B.armL, B.foreL, B.handL, B.thighL, B.shinL, B.footL], [-1, B.armR, B.foreR, B.handR, B.thighR, B.shinR, B.footR]]) {
    g.skin = chain([[up, 9], [lo, 1.14]], 0.05); g.paint(cloth, MAT.cloth)
    loft(g, [ring(s * 0.17, 1.47, 0, 0.05, 0.06), ring(s * 0.2, 1.4, 0, 0.09, 0.09), ring(s * 0.215, 1.28, 0, 0.078, 0.08), ring(s * 0.235, 1.14, -0.01, 0.07, 0.072), ring(s * 0.25, 1.0, 0.01, 0.066, 0.07), ring(s * 0.262, 0.9, 0.02, 0.05, 0.055)], 14)
    g.skin = only(up); g.paint(bz, MAT.bronze); g.at(s * 0.215, 1.43, 0, () => { for (let i = 0; i < 3; i++) { g.push(s * i * 0.022, -i * 0.062, 0, 0, 0, s * (-0.5 - i * 0.12)); g.lathe([[0.15 - i * 0.012, -0.03], [0.142 - i * 0.012, 0.012], [0.09, 0.075], [0, 0.092]], 16); g.pop() } })
    g.skin = only(lo); g.paint(bz, MAT.bronze); loft(g, [ring(s * 0.24, 1.1, 0, 0.07, 0.074), ring(s * 0.245, 1.07, 0, 0.082, 0.086), ring(s * 0.258, 0.93, 0.016, 0.064, 0.07), ring(s * 0.26, 0.91, 0.018, 0.055, 0.06)], 14)
    g.skin = only(hd); g.paint('#4a5a54', MAT.skin); g.at(s * 0.265, 0.855, 0.024, () => g.blob(0.034, 0.055, 0.05, 9)); for (let i = 0; i < 4; i++) g.tube([[s * 0.265, 0.82, 0.062 - i * 0.025], [s * 0.255, 0.78, 0.064 - i * 0.025], [s * 0.235, 0.752, 0.064 - i * 0.025]], [0.015, 0.013, 0.008], 6)
    g.skin = chain([[th, 9], [sh, 0.5], [ft, 0.1]], 0.05); g.paint('#3a4642', MAT.cloth); loft(g, [ring(s * 0.095, 0.95, 0, 0.1, 0.11), ring(s * 0.1, 0.5, 0.012, 0.075, 0.08), ring(s * 0.1, 0.1, -0.01, 0.055, 0.062)], 12)
    g.paint(bz, MAT.bronze); loft(g, [ring(s * 0.1, 0.46, 0.016, 0.082, 0.09), ring(s * 0.1, 0.42, 0.012, 0.09, 0.098), ring(s * 0.102, 0.14, -0.01, 0.07, 0.076)], 14)
    g.skin = only(ft); g.at(s * 0.103, 0.045, 0.04, () => g.blob(0.062, 0.05, 0.13, 10))
  }
  // Its weapon: a clapper on a haft.
  g.skin = only(B.weapon); g.paint('#4a3426', MAT.wood); g.tube([[0, -0.62, 0], [0, 0.55, 0]], [0.021, 0.024], 9)
  g.paint('#8a6b34', MAT.bronze); g.at(0, 0.5, 0, () => g.lathe([[0.03, 0], [0.05, 0.03], [0.045, 0.07], [0.1, 0.15], [0.135, 0.25], [0.12, 0.35], [0.06, 0.41], [0, 0.42]], 16)); g.at(0, -0.66, 0, () => g.lathe([[0, -0.03], [0.04, 0], [0.024, 0.06]], 10))
  g.paint([0.2, 1.1, 1], MAT.glow); g.at(0, 0.745, 0, () => g.lathe([[0.1355, -0.006], [0.1385, 0], [0.1355, 0.006]], 16))
  return g
}
