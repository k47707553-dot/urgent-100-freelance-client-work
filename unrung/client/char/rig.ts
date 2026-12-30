import type { V3 } from '../gfx/math3.ts'
import { cross, dot, norm, sub } from '../gfx/math3.ts'
import { clamp } from '../../shared/math.ts'

/** A skeleton whose rest pose has no rotation, so a skin matrix is just world * translate(-rest). */
export interface Rig { parent: number[]; rest: V3[] }
export const rig = (list: [number, number, number, number][]): Rig => ({ parent: list.map((l) => l[0]), rest: list.map((l) => [l[1], l[2], l[3]]) })

/** Human bones. +X is the figure's left. */
export const B = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, armL: 5, foreL: 6, handL: 7, armR: 8, foreR: 9, handR: 10, thighL: 11, shinL: 12, footL: 13, thighR: 14, shinR: 15, footR: 16, skF: 17, skB: 18, skL: 19, skR: 20, hair: 21, sash: 22, weapon: 23 } as const
export type BoneName = keyof typeof B
export const HUMAN = rig([
  [-1, 0, 0.95, 0], [0, 0, 1.07, 0], [1, 0, 1.22, 0], [2, 0, 1.46, -0.01], [3, 0, 1.54, 0],
  [2, 0.18, 1.405, -0.005], [5, 0.232, 1.14, -0.012], [6, 0.262, 0.895, 0.02], [2, -0.18, 1.405, -0.005], [8, -0.232, 1.14, -0.012], [9, -0.262, 0.895, 0.02],
  [0, 0.092, 0.93, 0], [11, 0.1, 0.5, 0.012], [12, 0.102, 0.085, -0.012], [0, -0.092, 0.93, 0], [14, -0.1, 0.5, 0.012], [15, -0.102, 0.085, -0.012],
  [0, 0, 0.98, 0.09], [0, 0, 0.98, -0.09], [0, 0.13, 0.98, 0], [0, -0.13, 0.98, 0], [4, 0, 1.66, -0.1], [0, 0.05, 1.0, 0.13], [-1, 0, 0, 0],
])
/** Channels after the bone rotations: root offset, lift, weapon hold. */
export const NB = 24
export const CH = { x: NB * 3, y: NB * 3 + 1, z: NB * 3 + 2, lift: NB * 3 + 3, wk: NB * 3 + 4, hx: NB * 3 + 5, hy: NB * 3 + 6, hz: NB * 3 + 7, dx: NB * 3 + 8, dy: NB * 3 + 9, dz: NB * 3 + 10, lk: NB * 3 + 11, lx: NB * 3 + 12, ly: NB * 3 + 13, lz: NB * 3 + 14, plant: NB * 3 + 15, lg: NB * 3 + 16, gs: NB * 3 + 17 } as const
export const NCH = NB * 3 + 18

/** World transforms: 12 numbers per bone, three rows of [rotation | position]. */
export class Skeleton {
  rig: Rig
  w: Float32Array
  /** Ready to upload: 32 bones x 3 rows. */
  palette = new Float32Array(96 * 4)
  constructor(r: Rig) { this.rig = r; this.w = new Float32Array(r.parent.length * 12) }

  fk(p: Float32Array, x = 0, y = 0, z = 0) {
    const { parent, rest } = this.rig, w = this.w
    for (let b = 0; b < parent.length; b++) {
      const rx = p[b * 3], ry = p[b * 3 + 1], rz = p[b * 3 + 2]
      const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz)
      const m0 = cy * cz + sy * sx * sz, m1 = -cy * sz + sy * sx * cz, m2 = sy * cx, m3 = cx * sz, m4 = cx * cz, m5 = -sx, m6 = -sy * cz + cy * sx * sz, m7 = sy * sz + cy * sx * cz, m8 = cy * cx
      const o = b * 12, q = parent[b]
      if (q < 0) { w[o] = m0; w[o + 1] = m1; w[o + 2] = m2; w[o + 3] = rest[b][0] + x; w[o + 4] = m3; w[o + 5] = m4; w[o + 6] = m5; w[o + 7] = rest[b][1] + y; w[o + 8] = m6; w[o + 9] = m7; w[o + 10] = m8; w[o + 11] = rest[b][2] + z; continue }
      const a = q * 12, tx = rest[b][0] - rest[q][0], ty = rest[b][1] - rest[q][1], tz = rest[b][2] - rest[q][2]
      for (let r = 0; r < 3; r++) {
        const i = a + r * 4, j = o + r * 4, A = w[i], C = w[i + 1], D = w[i + 2]
        w[j] = A * m0 + C * m3 + D * m6; w[j + 1] = A * m1 + C * m4 + D * m7; w[j + 2] = A * m2 + C * m5 + D * m8; w[j + 3] = A * tx + C * ty + D * tz + w[i + 3]
      }
    }
  }
  pos(b: number): V3 { const o = b * 12, w = this.w; return [w[o + 3], w[o + 7], w[o + 11]] }
  setPos(b: number, p: V3) { const o = b * 12, w = this.w; w[o + 3] = p[0]; w[o + 7] = p[1]; w[o + 11] = p[2] }
  /** Transforms a rest-space point by a bone. */
  point(b: number, x: number, y: number, z: number): V3 {
    const o = b * 12, w = this.w, r = this.rig.rest[b], a = x - r[0], c = y - r[1], d = z - r[2]
    return [w[o] * a + w[o + 1] * c + w[o + 2] * d + w[o + 3], w[o + 4] * a + w[o + 5] * c + w[o + 6] * d + w[o + 7], w[o + 8] * a + w[o + 9] * c + w[o + 10] * d + w[o + 11]]
  }
  /** Turns a bone by the smallest rotation that carries direction `a` onto `b`. */
  aim(bone: number, a: V3, b: V3) {
    const v = cross(a, b), c = dot(a, b), k = 1 / Math.max(1e-3, 1 + c), o = bone * 12, w = this.w
    const R = [c + k * v[0] * v[0], k * v[0] * v[1] - v[2], k * v[0] * v[2] + v[1], k * v[0] * v[1] + v[2], c + k * v[1] * v[1], k * v[1] * v[2] - v[0], k * v[0] * v[2] - v[1], k * v[1] * v[2] + v[0], c + k * v[2] * v[2]]
    for (let i = 0; i < 3; i++) { const x = w[o + i], y = w[o + 4 + i], z = w[o + 8 + i]; for (let r = 0; r < 3; r++) w[o + r * 4 + i] = R[r * 3] * x + R[r * 3 + 1] * y + R[r * 3 + 2] * z }
  }
  /** Two-bone reach. Keeps the elbow or knee on the side it already bends toward. */
  reach(up: number, lo: number, end: number, T: V3) {
    const S = this.pos(up), E = this.pos(lo), H = this.pos(end), l1 = Math.hypot(...sub(E, S)), l2 = Math.hypot(...sub(H, E))
    let d = sub(T, S); const D = clamp(Math.hypot(...d), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.004); d = norm(d)
    const goal: V3 = [S[0] + d[0] * D, S[1] + d[1] * D, S[2] + d[2] * D]
    const e = sub(E, S), k = dot(e, d); let pole: V3 = [e[0] - d[0] * k, e[1] - d[1] * k, e[2] - d[2] * k]
    if (Math.hypot(...pole) < 0.02) { pole = [0, -1, 0]; const q = dot(pole, d); pole = [-d[0] * q, -1 - d[1] * q, -d[2] * q] }
    pole = norm(pole)
    const a = (l1 * l1 + D * D - l2 * l2) / (2 * D), h = Math.sqrt(Math.max(0, l1 * l1 - a * a))
    const N: V3 = [S[0] + d[0] * a + pole[0] * h, S[1] + d[1] * a + pole[1] * h, S[2] + d[2] * a + pole[2] * h]
    const oldLo = norm(sub(H, E)), newLo = norm(sub(goal, N))
    this.aim(up, norm(e), norm(sub(N, S)))
    this.setPos(lo, N); this.aim(lo, oldLo, newLo)
    this.setPos(end, goal); this.aim(end, oldLo, newLo)
  }
  finish(): Float32Array {
    const { rest } = this.rig, w = this.w, p = this.palette
    for (let b = 0; b < rest.length; b++) for (let r = 0; r < 3; r++) {
      const i = b * 12 + r * 4
      p[i] = w[i]; p[i + 1] = w[i + 1]; p[i + 2] = w[i + 2]
      p[i + 3] = w[i + 3] - w[i] * rest[b][0] - w[i + 1] * rest[b][1] - w[i + 2] * rest[b][2]
    }
    return p
  }
  /** Points a bone's +Y along `dir` at `at`, for held things. */
  place(b: number, at: V3, dir: V3) {
    const o = b * 12, w = this.w, y = norm(dir), x = norm(Math.abs(y[1]) > 0.95 ? cross(y, [0, 0, 1]) : cross(y, [0, 1, 0])), z = cross(x, y)
    for (let r = 0; r < 3; r++) { w[o + r * 4] = x[r]; w[o + r * 4 + 1] = y[r]; w[o + r * 4 + 2] = z[r]; w[o + r * 4 + 3] = at[r] }
  }
}
