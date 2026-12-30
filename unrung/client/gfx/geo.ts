import type { M4, V3 } from './math3.ts'
import { cross, hex, m4, mul, norm, sub, trs } from './math3.ts'

/** Surface kinds understood by the world shader. */
export const MAT = { matte: 0, wood: 1, plaster: 2, tile: 3, stone: 4, bronze: 5, lantern: 6, cloth: 7, leaf: 8, skin: 9, bark: 10, face: 11, window: 12, glow: 13, grass: 14, rock: 15, hair: 16, fur: 17, sheet: 18 } as const
export type Mat = (typeof MAT)[keyof typeof MAT]

/** Mesh builder: a pen with a transform, a colour and a surface. */
export class Geo {
  pos: number[] = []; nor: number[] = []; col: number[] = []; ext: number[] = []; uv: number[] = []; idx: number[] = []
  bones: number[] = []; weights: number[] = []
  private m: M4 = m4()
  private stack: M4[] = []
  c: V3 = [1, 1, 1]
  mat: number = 0
  wind = 0
  ao = 1
  /** Bone influences applied to each new vertex when skinning. */
  skin: ((p: V3) => [number, number][]) | null = null

  paint(c: string | V3, mat: number = this.mat, wind = 0) { this.c = typeof c === 'string' ? hex(c) : c; this.mat = mat; this.wind = wind; return this }
  push(x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, s = 1, sy = s, sz = s) { this.stack.push(this.m); this.m = mul(m4(), this.m, trs(m4(), x, y, z, ry, rx, rz, s, sy, sz)); return this }
  pop() { this.m = this.stack.pop()!; return this }
  at(x: number, y: number, z: number, f: () => void, ry = 0, rx = 0, rz = 0, s = 1) { this.push(x, y, z, ry, rx, rz, s); f(); this.pop() }

  vert(p: V3, n: V3, u = 0, v = 0, c: V3 = this.c, ao = this.ao, wind = this.wind): number {
    const m = this.m, i = this.pos.length / 3
    const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
    // Normals use the cofactor so uneven scales still shade correctly.
    const sx = 1 / (m[0] ** 2 + m[1] ** 2 + m[2] ** 2), sy = 1 / (m[4] ** 2 + m[5] ** 2 + m[6] ** 2), sz = 1 / (m[8] ** 2 + m[9] ** 2 + m[10] ** 2)
    const q = norm([m[0] * n[0] * sx + m[4] * n[1] * sy + m[8] * n[2] * sz, m[1] * n[0] * sx + m[5] * n[1] * sy + m[9] * n[2] * sz, m[2] * n[0] * sx + m[6] * n[1] * sy + m[10] * n[2] * sz])
    this.pos.push(x, y, z); this.nor.push(...q)
    // Colours are stored with a square-root curve to keep dark tones smooth in 8 bits.
    this.col.push(Math.sqrt(Math.max(0, c[0])), Math.sqrt(Math.max(0, c[1])), Math.sqrt(Math.max(0, c[2])), ao); this.ext.push(this.mat, Math.round(Math.min(1, wind) * 255), 0, 0); this.uv.push(u, v)
    if (this.skin) { const w = this.skin([x, y, z]); for (let k = 0; k < 4; k++) { this.bones.push(w[k]?.[0] ?? 0); this.weights.push(w[k]?.[1] ?? 0) } }
    return i
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c) }
  quad(a: V3, b: V3, c: V3, d: V3, n?: V3, uv: [number, number, number, number] = [0, 0, 1, 1]) {
    const q = n ?? norm(cross(sub(b, a), sub(d, a)))
    const i = this.vert(a, q, uv[0], uv[3]); this.vert(b, q, uv[2], uv[3]); this.vert(c, q, uv[2], uv[1]); this.vert(d, q, uv[0], uv[1])
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  /** Box centred on x,z, standing on y, with metre-scaled UVs and softened lower edges. */
  box(w: number, h: number, d: number, x = 0, y = 0, z = 0, taper = 1) {
    const X = w / 2, Z = d / 2, a = X * taper, b = Z * taper
    this.push(x, y, z)
    const f = (p: V3, q: V3, r: V3, s: V3, u: number, v: number) => this.quad(p, q, r, s, undefined, [0, 0, u, v])
    f([-X, 0, Z], [X, 0, Z], [a, h, b], [-a, h, b], w, h); f([X, 0, -Z], [-X, 0, -Z], [-a, h, -b], [a, h, -b], w, h)
    f([X, 0, Z], [X, 0, -Z], [a, h, -b], [a, h, b], d, h); f([-X, 0, -Z], [-X, 0, Z], [-a, h, b], [-a, h, -b], d, h)
    f([-a, h, b], [a, h, b], [a, h, -b], [-a, h, -b], w, d); f([-X, 0, -Z], [X, 0, -Z], [X, 0, Z], [-X, 0, Z], w, d)
    this.pop()
  }
  /** Surface of revolution from [radius, height] pairs, optionally squashed in Z. */
  lathe(pts: [number, number][], seg = 12, squash = 1, smoothN = true, wob?: (a: number, t: number) => number) {
    const start = this.pos.length / 3, L = pts.length
    for (let j = 0; j < L; j++) {
      const p0 = pts[Math.max(0, j - 1)], p1 = pts[Math.min(L - 1, j + 1)]
      const tr = p1[0] - p0[0], ty = p1[1] - p0[1], l = Math.hypot(tr, ty) || 1
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), r = pts[j][0] * (wob ? wob(a, j / (L - 1)) : 1)
        this.vert([s * r, pts[j][1], c * r * squash], norm([s * ty / l, -tr / l, (c * ty / l) / squash]), i / seg, j / (L - 1))
      }
    }
    const w = seg + 1
    for (let j = 0; j < L - 1; j++) for (let i = 0; i < seg; i++) { const a = start + j * w + i; this.idx.push(a, a + 1, a + w + 1, a, a + w + 1, a + w) }
    if (!smoothN) this.flat(start)
  }
  cyl(r0: number, r1: number, h: number, seg = 8, x = 0, y = 0, z = 0, caps = true) {
    this.push(x, y, z)
    this.lathe([[r0, 0], [r1, h]], seg)
    if (caps) { this.disc(r1, h, 1, seg); this.disc(r0, 0, -1, seg) }
    this.pop()
  }
  disc(r: number, y: number, up: number, seg = 12) {
    const n: V3 = [0, up, 0], c = this.vert([0, y, 0], n, 0.5, 0.5)
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; this.vert([Math.sin(a) * r, y, Math.cos(a) * r], n, 0.5 + Math.sin(a) / 2, 0.5 + Math.cos(a) / 2); if (i) up > 0 ? this.tri(c, c + i, c + i + 1) : this.tri(c, c + i + 1, c + i) }
  }
  /** Tube through points with a radius at each. */
  tube(pts: V3[], rad: number[], seg = 6, cap = true) {
    const start = this.pos.length / 3
    let ref: V3 = Math.abs(norm(sub(pts[1], pts[0]))[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], v = 0
    for (let j = 0; j < pts.length; j++) {
      const d = norm(sub(pts[Math.min(pts.length - 1, j + 1)], pts[Math.max(0, j - 1)])), s = norm(cross(ref, d)), t = cross(d, s)
      ref = t
      if (j) v += Math.hypot(...sub(pts[j], pts[j - 1]))
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), n: V3 = [s[0] * c + t[0] * q, s[1] * c + t[1] * q, s[2] * c + t[2] * q]
        this.vert([pts[j][0] + n[0] * rad[j], pts[j][1] + n[1] * rad[j], pts[j][2] + n[2] * rad[j]], n, i / seg, v)
      }
    }
    const w = seg + 1
    for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < seg; i++) { const a = start + j * w + i; this.idx.push(a, a + 1, a + w + 1, a, a + w + 1, a + w) }
    if (cap) for (const e of [0, pts.length - 1]) {
      const d = norm(sub(pts[e], pts[e ? e - 1 : 1])), c = this.vert(pts[e], d), b = start + e * w
      for (let i = 0; i < seg; i++) e ? this.tri(c, b + i, b + i + 1) : this.tri(c, b + i + 1, b + i)
    }
  }
  /** Rounded lump: a subdivided sphere pushed about by a function. */
  blob(rx: number, ry: number, rz: number, seg = 10, bump?: (n: V3) => number, flat = false) {
    const start = this.pos.length / 3, rows = Math.max(4, Math.round(seg * 0.7)), w = seg + 1
    const P: V3[] = []
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, b = (j / rows) * Math.PI, n: V3 = [Math.sin(a) * Math.sin(b), -Math.cos(b), Math.cos(a) * Math.sin(b)], k = bump ? bump(n) : 1
      P.push([n[0] * rx * k, n[1] * ry * k, n[2] * rz * k]); this.vert(P[P.length - 1], norm([n[0] / rx, n[1] / ry, n[2] / rz]), i / seg, j / rows)
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = start + j * w + i; if (j) this.idx.push(a, a + 1, a + w + 1); if (j < rows - 1) this.idx.push(a, a + w + 1, a + w) }
    if (flat) this.flat(start); else if (bump) this.renormal(start)
  }
  /** Recomputes smooth normals for vertices added since `from`, welding coincident points. */
  renormal(from: number) {
    const acc = new Map<string, V3>(), key = (i: number) => `${this.pos[i * 3].toFixed(4)},${this.pos[i * 3 + 1].toFixed(4)},${this.pos[i * 3 + 2].toFixed(4)}`
    for (let k = 0; k < this.idx.length; k += 3) {
      const [a, b, c] = [this.idx[k], this.idx[k + 1], this.idx[k + 2]]
      if (a < from) continue
      const n = cross(sub(this.p(b), this.p(a)), sub(this.p(c), this.p(a)))
      for (const v of [a, b, c]) { const h = key(v), o = acc.get(h) ?? [0, 0, 0]; acc.set(h, [o[0] + n[0], o[1] + n[1], o[2] + n[2]]) }
    }
    for (let i = from; i < this.pos.length / 3; i++) { const n = acc.get(key(i)); if (n) { const q = norm(n); this.nor[i * 3] = q[0]; this.nor[i * 3 + 1] = q[1]; this.nor[i * 3 + 2] = q[2] } }
  }
  p(i: number): V3 { return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]] }
  /** Splits triangles added since `from` so each has a flat normal. */
  flat(from: number) {
    const first = this.idx.findIndex((v) => v >= from), tris = this.idx.splice(first)
    const take = (a: number[], n: number, i: number) => a.slice(i * n, i * n + n)
    const src = { pos: this.pos.splice(from * 3), col: this.col.splice(from * 4), ext: this.ext.splice(from * 4), uv: this.uv.splice(from * 2) }
    this.nor.length = from * 3
    const bones = this.bones.splice(from * 4), weights = this.weights.splice(from * 4)
    for (let k = 0; k < tris.length; k += 3) {
      const P = [0, 1, 2].map((q) => take(src.pos, 3, tris[k + q] - from) as V3), n = norm(cross(sub(P[1], P[0]), sub(P[2], P[0])))
      for (let q = 0; q < 3; q++) {
        const v = tris[k + q] - from
        this.idx.push(this.pos.length / 3); this.pos.push(...P[q]); this.nor.push(...n); this.col.push(...take(src.col, 4, v)); this.ext.push(...take(src.ext, 4, v)); this.uv.push(...take(src.uv, 2, v))
        if (bones.length) { this.bones.push(...take(bones, 4, v)); this.weights.push(...take(weights, 4, v)) }
      }
    }
  }
  /** Leaf card: a quad showing an atlas cell (4x4), lit as if part of a round crown. */
  card(c: V3, right: V3, up: V3, cell: number, n: V3) {
    const u = (cell % 4) / 4 + 0.004, v = Math.floor(cell / 4) / 4 + 0.004, s = 0.242
    const P = (a: number, b: number): V3 => [c[0] + right[0] * a + up[0] * b, c[1] + right[1] * a + up[1] * b, c[2] + right[2] * a + up[2] * b]
    const i = this.vert(P(-1, -1), n, u, v + s); this.vert(P(1, -1), n, u + s, v + s); this.vert(P(1, 1), n, u + s, v); this.vert(P(-1, 1), n, u, v)
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
}
