import type { FoeKind } from '../../shared/data/foes.ts'
import type { Foe } from '../../shared/sim/combat.ts'
import { clamp, damp, lerp, rng, smooth } from '../../shared/math.ts'
import { Geo, MAT } from '../gfx/geo.ts'
import { hex, mix3 } from '../gfx/math3.ts'
import type { V3 } from '../gfx/math3.ts'
import type { Rig } from './rig.ts'
import { rig, Skeleton } from './rig.ts'
import type { Ring } from './human.ts'
import { loft } from './human.ts'

type W = [number, number][]
const zr = (z: number, y: number, rx: number, ry: number, x = 0): Ring => ({ c: [x, y, z], u: [rx, 0, 0], v: [0, ry, 0] })
/** Blend along Z between bones placed at given stations (front to back). */
const along = (list: [number, number][], soft: number) => (p: V3): W => {
  for (let i = 0; i < list.length - 1; i++) { const z = list[i + 1][1]; if (p[2] > z - soft) { const t = smooth(z + soft, z - soft, p[2]); return [[list[i][0], 1 - t], [list[i + 1][0], t]] } }
  return [[list[list.length - 1][0], 1]]
}
const down = (a: number, b: number, y: number, soft = 0.05) => (p: V3): W => { const t = smooth(y + soft, y - soft, p[1]); return [[a, 1 - t], [b, t]] }
const only = (b: number) => (): W => [[b, 1]]
const Q = { body: 0, chest: 1, neck: 2, head: 3, jaw: 4, fl: 5, fl2: 6, fr: 7, fr2: 8, bl: 9, bl2: 10, br: 11, br2: 12, t1: 13, t2: 14, t3: 15, earL: 16, earR: 17 } as const

const BOAR = rig([[-1, 0, 0.62, -0.25], [0, 0, 0.68, 0.18], [1, 0, 0.7, 0.42], [2, 0, 0.66, 0.6], [3, 0, 0.56, 0.68], [1, 0.2, 0.5, 0.32], [5, 0.2, 0.27, 0.34], [1, -0.2, 0.5, 0.32], [7, -0.2, 0.27, 0.34], [0, 0.18, 0.52, -0.42], [9, 0.18, 0.28, -0.46], [0, -0.18, 0.52, -0.42], [11, -0.18, 0.28, -0.46], [0, 0, 0.72, -0.62], [13, 0, 0.64, -0.72], [14, 0, 0.55, -0.76], [3, 0.12, 0.84, 0.56], [3, -0.12, 0.84, 0.56]])
function boar(): Geo {
  const g = new Geo(), r = rng(11), fur = hex('#4a382c'), pale = hex('#7a6248')
  g.skin = along([[Q.neck, 9], [Q.chest, 0.42], [Q.body, 0.02]], 0.16); g.paint(fur, MAT.fur)
  loft(g, [zr(0.62, 0.66, 0.17, 0.2), zr(0.5, 0.68, 0.24, 0.29), zr(0.3, 0.7, 0.32, 0.37), zr(0.1, 0.68, 0.33, 0.37), zr(-0.15, 0.64, 0.3, 0.33), zr(-0.4, 0.62, 0.28, 0.31), zr(-0.58, 0.63, 0.2, 0.23), zr(-0.68, 0.66, 0.05, 0.07)], 20, { cap: true, col: (a) => mix3(fur, pale, clamp(-Math.cos(a) * 0.8 + 0.1, 0, 0.8)), fold: (a, t) => 1 + 0.02 * Math.sin(a * 9 + t * 20) })
  g.skin = only(Q.head); g.paint(fur, MAT.fur)
  loft(g, [zr(0.5, 0.68, 0.2, 0.24), zr(0.64, 0.67, 0.18, 0.21), zr(0.78, 0.62, 0.13, 0.155), zr(0.92, 0.565, 0.088, 0.1), zr(1.0, 0.55, 0.08, 0.085)], 16, { col: (a, t) => mix3(fur, pale, clamp(t * 0.7 - Math.cos(a) * 0.3, 0, 1)) })
  g.paint('#5a3a34', MAT.skin); g.at(0, 0.55, 1.0, () => { g.push(0, 0, 0, 0, Math.PI / 2); g.lathe([[0.08, -0.02], [0.085, 0.01], [0.07, 0.025], [0, 0.028]], 14); g.pop() }); g.paint('#1a100e', MAT.matte); for (const s of [-1, 1]) g.at(s * 0.03, 0.55, 1.026, () => g.blob(0.013, 0.02, 0.008, 7))
  g.skin = only(Q.jaw); g.paint(pale, MAT.fur); loft(g, [zr(0.66, 0.52, 0.12, 0.07), zr(0.82, 0.49, 0.075, 0.045), zr(0.95, 0.485, 0.05, 0.03)], 12, { cap: true })
  g.paint('#d8cba8', MAT.skin); for (const s of [-1, 1]) g.tube([[s * 0.06, 0.5, 0.86], [s * 0.115, 0.52, 0.93], [s * 0.15, 0.62, 0.98], [s * 0.145, 0.73, 0.96]], [0.026, 0.025, 0.018, 0.002], 8)
  g.skin = only(Q.head); g.paint([1.5, 0.62, 0.12], MAT.glow); for (const s of [-1, 1]) g.at(s * 0.128, 0.7, 0.755, () => g.blob(0.018, 0.018, 0.018, 8)); g.paint(fur, MAT.fur); for (const s of [-1, 1]) g.at(s * 0.115, 0.735, 0.75, () => g.blob(0.05, 0.022, 0.06, 8), 0, 0, s * -0.4)
  for (const [s, b] of [[1, Q.earL], [-1, Q.earR]]) { g.skin = only(b); g.push(s * 0.13, 0.83, 0.56, s * 0.5, 0.2, s * -0.5); g.lathe([[0.055, -0.03], [0.06, 0.04], [0.035, 0.12], [0, 0.17]], 8, 0.35); g.pop() }
  for (const [s, up, lo, z, fw] of [[1, Q.fl, Q.fl2, 0.33, 1], [-1, Q.fr, Q.fr2, 0.33, 1], [1, Q.bl, Q.bl2, -0.44, 0], [-1, Q.br, Q.br2, -0.44, 0]]) {
    const x = s * (fw ? 0.2 : 0.18), o = (y: number, dz: number, rx: number, rz: number): Ring => ({ c: [x, y, z + dz], u: [rx, 0, 0], v: [0, 0, rz] })
    g.skin = down(up, lo, 0.27); g.paint(fur, MAT.fur); loft(g, [o(0.68, 0, 0.1, 0.16), o(0.5, 0, 0.12, fw ? 0.15 : 0.19), o(0.36, fw ? 0.01 : -0.03, 0.078, 0.09), o(0.26, fw ? 0 : -0.04, 0.056, 0.062), o(0.14, 0, 0.044, 0.048), o(0.07, 0.01, 0.05, 0.056)], 12)
    g.skin = only(lo); g.paint('#241a16', MAT.matte); loft(g, [o(0.08, 0.012, 0.05, 0.056), o(0.0, 0.028, 0.062, 0.075)], 10, { cap: true })
  }
  // Copper bristles along the spine: longest over the shoulders.
  for (let i = 0; i < 120; i++) { const t = r(), z = lerp(0.6, -0.6, t), a = (r() - 0.5) * 1.5, R = 0.36 * (z > 0 ? 1 : 0.88), y = 0.66 + Math.cos(a) * R * 0.95, x = Math.sin(a) * R * 0.85, L = (0.12 + 0.24 * Math.exp(-((z - 0.2) ** 2) / 0.09)) * (0.7 + r() * 0.5) * (1 - Math.abs(a) * 0.4); g.skin = along([[Q.neck, 9], [Q.chest, 0.42], [Q.body, 0.02]], 0.16); g.paint(r() < 0.6 ? '#b0703c' : '#5f8a72', MAT.bronze); g.push(x, y - 0.03, z, 0, -0.75 - r() * 0.25, -a * 0.9); g.lathe([[0.02, 0], [0.014, L * 0.5], [0, L]], 5); g.pop() }
  g.skin = along([[Q.t1, 9], [Q.t2, -0.72]], 0.05); g.paint(fur, MAT.fur); g.tube([[0, 0.72, -0.62], [0, 0.66, -0.73], [0, 0.55, -0.77], [0, 0.46, -0.76]], [0.03, 0.02, 0.016, 0.03], 6)
  return g
}

const CAT = rig([[-1, 0, 0.6, -0.3], [0, 0, 0.62, 0.15], [1, 0, 0.68, 0.36], [2, 0, 0.78, 0.52], [3, 0, 0.72, 0.58], [1, 0.12, 0.54, 0.28], [5, 0.12, 0.29, 0.26], [1, -0.12, 0.54, 0.28], [7, -0.12, 0.29, 0.26], [0, 0.12, 0.54, -0.42], [9, 0.12, 0.3, -0.36], [0, -0.12, 0.54, -0.42], [11, -0.12, 0.3, -0.36], [0, 0, 0.66, -0.54], [13, 0, 0.58, -0.82], [14, 0, 0.62, -1.1], [3, 0.07, 0.88, 0.5], [3, -0.07, 0.88, 0.5]])
function cat(): Geo {
  const g = new Geo(), fur = hex('#5d5a78'), pale = hex('#a9a6bf'), ink = hex('#2a2838')
  const stripe = (a: number, t: number) => mix3(mix3(fur, pale, clamp(-Math.cos(a) * 0.9, 0, 1)), ink, 0.75 * smooth(0.55, 0.8, Math.sin(t * 38 + Math.sin(a * 2) * 1.2)) * clamp(Math.cos(a) + 0.7, 0, 1))
  g.skin = along([[Q.neck, 9], [Q.chest, 0.34], [Q.body, -0.05]], 0.14); g.paint(fur, MAT.fur)
  loft(g, [zr(0.52, 0.76, 0.095, 0.11), zr(0.42, 0.72, 0.11, 0.13), zr(0.28, 0.64, 0.15, 0.19), zr(0.08, 0.61, 0.145, 0.18), zr(-0.14, 0.62, 0.125, 0.145), zr(-0.36, 0.62, 0.145, 0.17), zr(-0.5, 0.63, 0.11, 0.13), zr(-0.58, 0.65, 0.03, 0.04)], 18, { cap: true, col: stripe })
  g.skin = only(Q.head)
  loft(g, [zr(0.42, 0.79, 0.09, 0.1), zr(0.5, 0.8, 0.115, 0.115), zr(0.58, 0.79, 0.112, 0.105), zr(0.65, 0.765, 0.078, 0.075), zr(0.71, 0.75, 0.05, 0.05), zr(0.735, 0.752, 0.03, 0.03)], 16, { cap: true, col: (a, t) => mix3(fur, pale, clamp(t * 0.9 - Math.cos(a) * 0.4, 0, 1)) })
  g.paint('#d8a0a8', MAT.skin); g.at(0, 0.768, 0.735, () => g.blob(0.016, 0.011, 0.011, 7))
  g.paint([0.55, 1.5, 1.9], MAT.glow); for (const s of [-1, 1]) g.at(s * 0.058, 0.812, 0.647, () => g.blob(0.022, 0.0165, 0.012, 9), s * 0.6, 0, s * 0.35)
  g.paint([0.01, 0.01, 0.02], MAT.matte); for (const s of [-1, 1]) g.at(s * 0.063, 0.812, 0.659, () => g.blob(0.004, 0.0145, 0.005, 6), s * 0.6)
  g.paint([0.7, 0.75, 1.1], MAT.glow); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) g.tube([[s * 0.035, 0.752, 0.7], [s * 0.13, 0.765 - i * 0.02, 0.68], [s * 0.24, 0.79 - i * 0.05, 0.6]], [0.0022, 0.0018, 0.0006], 3)
  for (const [s, b] of [[1, Q.earL], [-1, Q.earR]]) { g.skin = only(b); g.paint(fur, MAT.fur); g.push(s * 0.075, 0.875, 0.5, s * 0.35, 0.1, s * -0.35); g.lathe([[0.05, -0.02], [0.045, 0.05], [0.02, 0.13], [0, 0.17]], 8, 0.4); g.paint(pale, MAT.fur); g.at(0, 0.01, 0.014, () => g.lathe([[0.034, -0.01], [0.028, 0.05], [0, 0.12]], 7, 0.3)); g.pop() }
  g.skin = only(Q.jaw); g.paint(pale, MAT.fur); loft(g, [zr(0.56, 0.715, 0.065, 0.035), zr(0.66, 0.708, 0.045, 0.026), zr(0.71, 0.715, 0.022, 0.015)], 10, { cap: true })
  for (const [s, up, lo, z, fw] of [[1, Q.fl, Q.fl2, 0.28, 1], [-1, Q.fr, Q.fr2, 0.28, 1], [1, Q.bl, Q.bl2, -0.42, 0], [-1, Q.br, Q.br2, -0.42, 0]]) {
    const x = s * 0.115, o = (y: number, dz: number, rx: number, rz: number): Ring => ({ c: [x, y, z + dz], u: [rx, 0, 0], v: [0, 0, rz] })
    g.skin = down(up, lo, 0.29); g.paint(fur, MAT.fur); loft(g, fw ? [o(0.66, 0, 0.05, 0.09), o(0.5, 0, 0.065, 0.085), o(0.32, -0.02, 0.042, 0.05), o(0.16, 0, 0.033, 0.036), o(0.05, 0.015, 0.036, 0.042)] : [o(0.66, 0.02, 0.06, 0.12), o(0.5, 0.03, 0.075, 0.13), o(0.34, 0.06, 0.048, 0.065), o(0.22, -0.02, 0.034, 0.042), o(0.05, 0, 0.036, 0.042)], 11, { col: (_a, t) => mix3(fur, ink, smooth(0.65, 1, t) * 0.8) })
    g.skin = only(lo); g.paint(ink, MAT.fur); g.at(x, 0.032, z + 0.035, () => g.blob(0.044, 0.034, 0.07, 9))
  }
  g.skin = along([[Q.t1, 9], [Q.t2, -0.82], [Q.t3, -1.1]], 0.1); g.paint(fur, MAT.fur)
  loft(g, [zr(-0.5, 0.67, 0.045, 0.045), zr(-0.7, 0.6, 0.042, 0.042), zr(-0.9, 0.58, 0.05, 0.05), zr(-1.1, 0.62, 0.062, 0.062), zr(-1.28, 0.7, 0.05, 0.05), zr(-1.4, 0.78, 0.008, 0.008)], 11, { col: (_a, t) => mix3(fur, ink, Math.sin(t * 30) > 0.2 ? 0.7 : t * 0.5) })
  return g
}

const S = { body: 0, n1: 1, n2: 2, head: 3, jaw: 4, wL: 5, wL2: 6, wR: 7, wR2: 8, lL: 9, lL2: 10, lL3: 11, lR: 12, lR2: 13, lR3: 14, tail: 15, crest: 16 } as const
const HERON = rig([[-1, 0, 1.05, 0], [0, 0, 1.15, 0.24], [1, 0, 1.46, 0.36], [2, 0, 1.74, 0.3], [3, 0, 1.73, 0.38], [0, 0.17, 1.17, 0.14], [5, 0.24, 1.12, -0.12], [0, -0.17, 1.17, 0.14], [7, -0.24, 1.12, -0.12], [0, 0.09, 0.95, -0.02], [9, 0.1, 0.58, 0.05], [10, 0.1, 0.05, -0.02], [0, -0.09, 0.95, -0.02], [12, -0.1, 0.58, 0.05], [13, -0.1, 0.05, -0.02], [0, 0, 1.08, -0.34], [3, 0, 1.8, 0.22]])
function heron(): Geo {
  const g = new Geo(), a0 = hex('#5f8286'), pale = hex('#d5d8cc'), ink = hex('#1f2c33'), r = rng(23)
  g.skin = only(S.body); g.paint(a0, MAT.fur)
  loft(g, [zr(0.34, 1.2, 0.06, 0.08), zr(0.24, 1.14, 0.13, 0.15), zr(0.08, 1.07, 0.175, 0.19), zr(-0.12, 1.05, 0.165, 0.17), zr(-0.3, 1.06, 0.1, 0.1), zr(-0.4, 1.08, 0.03, 0.035)], 16, { cap: true, col: (a) => mix3(a0, pale, clamp(-Math.cos(a) * 1.2, 0, 1)) })
  g.skin = (p) => { const y = p[1]; return y < 1.4 ? down(S.n1, S.body, 1.14, 0.08)(p) : y < 1.66 ? down(S.n2, S.n1, 1.46, 0.09)(p) : down(S.head, S.n2, 1.73, 0.05)(p) }
  g.paint(pale, MAT.fur); g.tube([[0, 1.08, 0.2], [0, 1.2, 0.33], [0, 1.34, 0.4], [0, 1.48, 0.375], [0, 1.6, 0.3], [0, 1.74, 0.29]], [0.1, 0.075, 0.056, 0.047, 0.043, 0.05], 12)
  g.paint(ink, MAT.fur); for (const s of [-1, 1]) g.tube([[s * 0.05, 1.3, 0.42], [s * 0.036, 1.46, 0.405], [s * 0.034, 1.6, 0.325]], [0.008, 0.012, 0.006], 5)
  g.skin = only(S.head); g.paint(pale, MAT.fur); g.at(0, 1.77, 0.33, () => g.blob(0.06, 0.062, 0.095, 12)); g.paint(ink, MAT.fur); g.at(0, 1.8, 0.31, () => g.blob(0.056, 0.045, 0.09, 12))
  g.paint([1.7, 1.0, 0.15], MAT.glow); for (const s of [-1, 1]) g.at(s * 0.054, 1.782, 0.365, () => g.blob(0.012, 0.014, 0.014, 8))
  g.paint('#b08038', MAT.skin); g.tube([[0, 1.77, 0.4], [0, 1.755, 0.56], [0, 1.735, 0.76]], [0.027, 0.017, 0.002], 8); g.skin = only(S.jaw); g.tube([[0, 1.748, 0.39], [0, 1.735, 0.55], [0, 1.73, 0.72]], [0.02, 0.012, 0.002], 7)
  const feather = (P: V3[], w: number, c: V3, tip: V3) => { const f = g.pos.length / 3; loft(g, P.map((p, i) => { const t = i / (P.length - 1); return { c: p, u: [w * Math.sin(Math.PI * (0.18 + t * 0.8)), 0, 0], v: [0, 0.006, 0] } as Ring }), 6, { col: (_a, t) => mix3(c, tip, smooth(0.55, 1, t)) }); g.renormal(f) }
  g.skin = only(S.crest); g.paint(ink, MAT.fur); for (const s of [-0.5, 0, 0.5]) feather([[s * 0.03, 1.83, 0.26], [s * 0.05, 1.86, 0.12], [s * 0.08, 1.82, -0.04], [s * 0.1, 1.72, -0.16]], 0.016, ink, hex('#7fb8b8'))
  for (const [s, w1, w2] of [[1, S.wL, S.wL2], [-1, S.wR, S.wR2]]) {
    const wing = (p: V3): W => { const t = smooth(0.05, -0.2, p[2]); return [[w1, 1 - t], [w2, t]] }
    g.skin = wing; g.paint(a0, MAT.fur); loft(g, [zr(0.26, 1.17, 0.03, 0.06, s * 0.14), zr(0.14, 1.14, 0.045, 0.14, s * 0.185), zr(-0.06, 1.11, 0.045, 0.16, s * 0.2), zr(-0.26, 1.09, 0.035, 0.11, s * 0.17), zr(-0.4, 1.08, 0.012, 0.04, s * 0.13)], 12, { cap: true })
    for (let i = 0; i < 7; i++) { const y = 1.2 - i * 0.033, L = 0.42 + r() * 0.14; const f = g.pos.length / 3; loft(g, [0, 0.3, 0.7, 1].map((t) => ({ c: [s * (0.205 - t * 0.05), y - t * 0.05, -0.02 - t * L], u: [0.008, 0, 0], v: [0, 0.03 * Math.sin(Math.PI * (0.2 + t * 0.76)), 0] }) as Ring), 6, { col: (_a, t) => mix3(i < 3 ? a0 : hex('#3f5a62'), ink, t) }); g.renormal(f) }
  }
  g.skin = only(S.tail); for (let i = 0; i < 6; i++) { const u = i / 2.5 - 1; feather([[u * 0.03, 1.09, -0.3], [u * 0.08, 1.06, -0.45], [u * 0.13, 1.0, -0.62]], 0.035, a0, ink) }
  for (const [s, a, b, c] of [[1, S.lL, S.lL2, S.lL3], [-1, S.lR, S.lR2, S.lR3]]) {
    g.skin = (p) => (p[1] > 0.3 ? down(a, b, 0.58, 0.04)(p) : down(b, c, 0.06, 0.03)(p)); g.paint(a0, MAT.fur); loft(g, [[0.98, -0.02, 0.07], [0.85, 0, 0.055], [0.7, 0.03, 0.028]].map(([y, z, w]) => ({ c: [s * 0.095, y, z], u: [w, 0, 0], v: [0, 0, w * 1.1] }) as Ring), 9)
    g.paint('#8a7a48', MAT.skin); g.tube([[s * 0.097, 0.74, 0.025], [s * 0.1, 0.58, 0.05], [s * 0.1, 0.3, 0.012], [s * 0.1, 0.03, -0.02]], [0.017, 0.022, 0.014, 0.015], 7)
    g.skin = only(c); for (const q of [-0.45, 0, 0.45, 3.14]) g.tube([[s * 0.1, 0.03, -0.02], [s * 0.1 + Math.sin(q) * 0.08, 0.018, -0.02 + Math.cos(q) * 0.08], [s * 0.1 + Math.sin(q) * (q === 3.14 ? 0.1 : 0.17), 0.006, -0.02 + Math.cos(q) * (q === 3.14 ? 0.1 : 0.17)]], [0.013, 0.01, 0.003], 5)
  }
  return g
}
export const beastMesh = { bristleback: boar, veilcat: cat, stalker: heron }
const RIGS: Record<Exclude<FoeKind, 'hushwarden'>, Rig> = { bristleback: BOAR, veilcat: CAT, stalker: HERON }

/** Poses a beast from its simulation state. */
export class BeastMotion {
  sk: Skeleton
  kind: Exclude<FoeKind, 'hushwarden'>
  private out = new Float32Array(18 * 3 + 2); private tgt = new Float32Array(18 * 3 + 2)
  private phase = 0; private clock: number; private deadT = 0
  constructor(kind: Exclude<FoeKind, 'hushwarden'>, seed: number) { this.kind = kind; this.sk = new Skeleton(RIGS[kind]); this.clock = seed * 3.1 }
  private set(b: number, x: number, y = 0, z = 0) { const p = this.tgt; p[b * 3] = x; p[b * 3 + 1] = y; p[b * 3 + 2] = z }
  update(f: Pick<Foe, 'state' | 't' | 'move' | 'vx' | 'vz'>, dt: number): Float32Array {
    this.clock += dt
    const p = this.tgt, Y = 54, R = 55, t = this.clock, v = Math.hypot(f.vx, f.vz), br = Math.sin(t * 2.2); p.fill(0)
    let rate = 14
    if (this.kind === 'stalker') rate = this.heron(f, v, t, dt)
    else {
      const cat = this.kind === 'veilcat', gallop = smooth(4.4, 7, v), go = smooth(0.1, 0.8, v)
      this.phase += (dt * v * 6.283) / lerp(cat ? 1.25 : 1.0, cat ? 3.2 : 2.3, gallop)
      const q = this.phase, amp = lerp(cat ? 0.42 : 0.4, 0.95, gallop) * go
      const leg = (a: number, b: number, ph: number, back: boolean) => { const s = Math.sin(ph), c = Math.max(0, Math.cos(ph)); this.set(a, -s * amp); this.set(b, back ? -(0.1 + c * (0.7 + gallop * 0.6)) * go + 0.0 : (c * (0.8 + gallop * 0.5)) * go) }
      const L = (w: number, g2: number) => q + lerp(w, g2, gallop)
      leg(Q.fl, Q.fl2, L(0, 0.35), false); leg(Q.fr, Q.fr2, L(Math.PI, -0.35), false); leg(Q.bl, Q.bl2, L(Math.PI, Math.PI + 0.3), true); leg(Q.br, Q.br2, L(0, Math.PI - 0.3), true)
      p[Y] = gallop * 0.07 * Math.sin(q * 1) + 0.012 * Math.sin(q * 2) * go
      this.set(Q.body, gallop * 0.13 * Math.sin(q + 1), 0, 0.03 * Math.sin(q) * go * (1 - gallop)); this.set(Q.chest, -gallop * 0.18 * Math.sin(q + 1) + 0.01 * br, 0.04 * Math.sin(q) * go, 0)
      this.set(Q.neck, 0.05 + 0.02 * br, 0.12 * Math.sin(t * 0.7) * (1 - go)); this.set(Q.head, 0.04 * Math.sin(q * 2) * go, 0.15 * Math.sin(t * 0.7 + 0.5) * (1 - go)); this.set(Q.jaw, 0.05 + 0.03 * br)
      const wag = Math.sin(t * (cat ? 1.6 : 4)); this.set(Q.t1, cat ? 0.15 : 0, 0.3 * wag, 0); this.set(Q.t2, cat ? -0.3 : 0, 0.4 * Math.sin(t * 1.6 - 0.8)); this.set(Q.t3, cat ? -0.4 : 0, 0.5 * Math.sin(t * 1.6 - 1.6))
      this.set(Q.earL, 0, 0, 0.06 * Math.sin(t * 3.3) ** 9); this.set(Q.earR, 0, 0, -0.06 * Math.sin(t * 2.9 + 1) ** 9)
      if (f.state === 'windup') {
        rate = 16
        if (cat) { p[Y] = -0.17; this.set(Q.body, 0.12); this.set(Q.chest, 0.1); this.set(Q.neck, -0.25); this.set(Q.head, 0.1); for (const [a, b, k] of [[Q.fl, Q.fl2, 1], [Q.fr, Q.fr2, 1], [Q.bl, Q.bl2, -1], [Q.br, Q.br2, -1]]) { this.set(a, -0.75); this.set(b, 1.15 * (k > 0 ? 1 : 1.05)) } this.set(Q.earL, -0.9); this.set(Q.earR, -0.9); this.set(Q.jaw, 0.4); this.set(Q.t1, -0.4, 0.5 * Math.sin(t * 14)) }
        else { const paw = Math.sin(t * 13); this.set(Q.neck, 0.35); this.set(Q.head, 0.32); this.set(Q.chest, 0.12); this.set(Q.fr, -0.5 + paw * 0.4); this.set(Q.fr2, 0.6 - paw * 0.4); p[Y] = -0.03; this.set(Q.jaw, 0.25) }
      } else if (f.state === 'act') {
        rate = 24
        if (cat) { this.set(Q.body, -0.12); this.set(Q.fl, -1.35, 0, 0.12); this.set(Q.fr, -1.35, 0, -0.12); this.set(Q.fl2, 0.1); this.set(Q.fr2, 0.1); this.set(Q.bl, 1.0); this.set(Q.br, 1.0); this.set(Q.bl2, 0); this.set(Q.br2, 0); this.set(Q.jaw, 0.65); this.set(Q.neck, -0.2); this.set(Q.t1, -0.2); this.set(Q.t2, 0.1); this.set(Q.t3, 0.1); p[Y] = 0.3 * Math.sin(clamp(1 - f.t / 0.42, 0, 1) * Math.PI) }
        else if (f.move === 'gore') { const u = clamp(1 - f.t / 0.3, 0, 1); this.set(Q.neck, 0.45 - u * 1.0); this.set(Q.head, 0.4 - u * 0.9); this.set(Q.chest, 0.1 - u * 0.25) } else { this.set(Q.neck, 0.35); this.set(Q.head, 0.3) }
      } else if (f.state === 'stagger') { this.set(Q.neck, 0.3, 0.3 * Math.sin(t * 5)); this.set(Q.head, 0.35, 0.3 * Math.sin(t * 5 + 1), 0.2 * Math.sin(t * 4)); this.set(Q.body, 0.06, 0, 0.08 * Math.sin(t * 5)); p[Y] = -0.06; this.set(Q.jaw, 0.35) }
      else if (f.state === 'recover') { this.set(Q.neck, 0.22 + 0.05 * Math.sin(t * 9)); this.set(Q.jaw, 0.3 + 0.1 * Math.sin(t * 9)) }
      if (f.state === 'dead') { this.deadT += dt; p[R] = 1.45; p[Y] = cat ? -0.44 : -0.36; this.set(Q.neck, 0.1, 0, 0); this.set(Q.head, 0.2); for (const a of [Q.fl, Q.fr]) this.set(a, -0.4); for (const a of [Q.bl, Q.br]) this.set(a, 0.35); rate = 8 }
    }
    const k = damp(rate, dt); for (let i = 0; i < p.length; i++) this.out[i] += (p[i] - this.out[i]) * k
    const o = this.out, b = o[2]; o[2] += o[R]; this.sk.fk(o, 0, o[Y], 0); o[2] = b
    return this.sk.finish()
  }
  private heron(f: Pick<Foe, 'state' | 't' | 'move' | 'vx' | 'vz'>, v: number, t: number, dt: number): number {
    const p = this.tgt, Y = 54, R = 55, go = smooth(0.1, 1, v), br = Math.sin(t * 1.9); let rate = 13
    this.phase += (dt * v * 6.283) / lerp(1.3, 2.4, smooth(2.5, 5, v)); const q = this.phase
    const leg = (a: number, b: number, c: number, ph: number) => { const s = Math.sin(ph), k = Math.max(0, Math.cos(ph)); this.set(a, (-s * 0.55 - k * 0.5) * go); this.set(b, (0.1 + k * 1.15) * go); this.set(c, (-k * 0.4 + s * 0.4) * go) }
    leg(S.lL, S.lL2, S.lL3, q); leg(S.lR, S.lR2, S.lR3, q + Math.PI); p[Y] = 0.02 * Math.sin(q * 2) * go - 0.02 * go
    this.set(S.body, 0.02 * br + 0.05 * go); const bob = Math.sin(q * 2) * 0.12 * go
    this.set(S.n1, 0.05 + bob, 0.15 * Math.sin(t * 0.6)); this.set(S.n2, -0.05 - bob * 1.4, 0.2 * Math.sin(t * 0.6 + 0.4)); this.set(S.head, bob * 0.5, 0.25 * Math.sin(t * 0.9), 0.1 * Math.sin(t * 0.7)); this.set(S.crest, 0.1 * br); this.set(S.wL, 0, 0, 0.03 + 0.02 * br); this.set(S.wR, 0, 0, -0.03 - 0.02 * br)
    if (f.state === 'windup') { const u = clamp(1 - f.t / 0.7, 0, 1); this.set(S.n1, -0.5 * u); this.set(S.n2, -0.55 * u); this.set(S.head, 0.95 * u); this.set(S.crest, -1.1); this.set(S.wL, -0.2, 0.3, 0.95); this.set(S.wR, -0.2, -0.3, -0.95); this.set(S.wL2, 0, -0.5); this.set(S.wR2, 0, 0.5); this.set(S.body, -0.2); this.set(S.lL, 0.2); this.set(S.lR, 0.2); rate = 17 }
    else if (f.state === 'act' && f.move === 'spit') { this.set(S.n1, 0.75); this.set(S.n2, 0.55); this.set(S.head, -1.05); this.set(S.jaw, 0.5); this.set(S.wL, 0, 0.2, 0.7); this.set(S.wR, 0, -0.2, -0.7); this.set(S.body, 0.15); rate = 34 }
    else if (f.state === 'recover') { this.set(S.n1, 0.1, 0.9); this.set(S.n2, 0.7, 0.9); this.set(S.head, 0.9 + 0.2 * Math.sin(t * 12), 0.4); this.set(S.wL, 0, 0, 0.35) }
    else if (f.state === 'flee') { this.set(S.wL, 0, 0.2, 1.5 + 0.7 * Math.sin(t * 22)); this.set(S.wR, 0, -0.2, -1.5 - 0.7 * Math.sin(t * 22)); this.set(S.lL, 0.5); this.set(S.lR, 0.3); this.set(S.lL2, 0.6); this.set(S.lR2, 0.8); p[Y] = 0.55 * Math.sin(clamp(1 - f.t / 0.45, 0, 1) * Math.PI); rate = 26 }
    else if (f.state === 'stagger') { this.set(S.n1, 0.5, 0.4 * Math.sin(t * 5)); this.set(S.n2, 0.6, 0.5 * Math.sin(t * 5 + 1)); this.set(S.head, 0.4, 0, 0.4 * Math.sin(t * 6)); this.set(S.wL, 0, 0, 0.6); this.set(S.wR, 0, 0, -0.5); p[Y] = -0.12; this.set(S.lL, -0.4); this.set(S.lL2, 0.7); this.set(S.lR, -0.35); this.set(S.lR2, 0.65) }
    if (f.state === 'dead') { p[R] = 1.4; p[Y] = -0.88; this.set(S.n1, 0.5); this.set(S.n2, 0.5); this.set(S.wL, 0, 0, 0.5); this.set(S.lL, 0.3); this.set(S.lR, -0.3); rate = 8 }
    return rate
  }
}
