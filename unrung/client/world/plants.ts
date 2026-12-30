import { rng } from '../../shared/math.ts'
import type { Rng } from '../../shared/math.ts'
import { Geo, MAT } from '../gfx/geo.ts'
import { CELL } from '../gfx/atlas.ts'
import { add, cross, hex, mix3, norm } from '../gfx/math3.ts'
import type { V3 } from '../gfx/math3.ts'

const ball = (r: Rng): V3 => { const z = r() * 2 - 1, a = r() * 6.283, s = Math.sqrt(1 - z * z); return [Math.cos(a) * s, z, Math.sin(a) * s] }

/** A crown pad: leaf cards on the shell of a flattened ellipsoid, darker beneath and inside. */
function pad(g: Geo, r: Rng, c: V3, rx: number, ry: number, n: number, size: number, cell: number, crown: V3, lo: V3, hi: V3, droop = 0.3) {
  for (let i = 0; i < n; i++) {
    const d = ball(r), k = 0.55 + r() * 0.5
    if (d[1] < -0.35) d[1] *= -0.6
    const p: V3 = [c[0] + d[0] * rx * k, c[1] + d[1] * ry * k, c[2] + d[2] * rx * k]
    const out = norm([p[0] - crown[0], (p[1] - crown[1]) * 1.2 + 0.4, p[2] - crown[2]])
    const f = norm(add([d[0], Math.abs(d[1]) + 0.5, d[2]], ball(r), 0.7)), right = norm(cross([0, 1, 0.01], f)), up = norm(add(cross(f, right), [0, -1, 0], droop))
    const s = size * (0.75 + r() * 0.5), h = Math.max(0, Math.min(1, d[1] * 0.5 + 0.5))
    g.paint(mix3(lo, hi, Math.min(1, h * 0.75 + r() * 0.35)), MAT.leaf, 0.10 + 0.1 * k)
    g.ao = 0.45 + 0.55 * h
    g.card(p, [right[0] * s, right[1] * s, right[2] * s], [up[0] * s, up[1] * s, up[2] * s], cell, out)
  }
  g.ao = 1
}
interface Limb { end: V3; r: number }
function limb(g: Geo, r: Rng, from: V3, dir: V3, len: number, rad: number, up: number, seg = 5, sides = 6): Limb {
  const pts: V3[] = [from], rs = [rad]
  let d = dir
  for (let i = 1; i <= seg; i++) { d = norm(add(add(d, ball(r), 0.28), [0, 1, 0], up)); pts.push(add(pts[i - 1], d, len / seg)); rs.push(rad * (1 - (i / seg) * 0.62)) }
  g.tube(pts, rs, sides)
  return { end: pts[seg], r: rs[seg] }
}

export function maple(seed: number, lod: boolean): Geo {
  const g = new Geo(), r = rng(seed)
  g.paint('#3f342c', MAT.bark)
  // Root flare, a leaning trunk and wide, layered pads.
  g.tube([[0, -0.4, 0], [0, 0.15, 0], [0.05, 0.6, 0.02]], [0.52, 0.36, 0.27], lod ? 5 : 9, false)
  const t = limb(g, r, [0.05, 0.55, 0.02], norm([r() - 0.5, 2.4, r() - 0.5]), 1.7, 0.26, 0.15, 4, lod ? 4 : 8)
  const crown: V3 = [t.end[0], 3.4, t.end[2]], lo = hex('#6e1f0e'), hi = hex('#e0652a'), n = 6
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + r() * 0.6, b = limb(g, r, t.end, norm([Math.cos(a), 0.55 + r() * 0.5, Math.sin(a)]), 1.7 + r() * 0.8, 0.13, 0.12, 4, lod ? 3 : 5)
    if (!lod) for (let j = 0; j < 2; j++) limb(g, r, b.end, norm([Math.cos(a + j * 1.6 - 0.8), 0.3, Math.sin(a + j * 1.6 - 0.8)]), 0.9, 0.05, 0.08, 3, 3)
    pad(g, r, add(b.end, [0, 0.15, 0]), 1.35 + r() * 0.35, 0.55, lod ? 11 : 30, lod ? 0.78 : 0.48, CELL.maple, crown, lo, hi)
  }
  pad(g, r, add(t.end, [0, 1.9, 0]), 1.5, 0.75, lod ? 14 : 38, lod ? 0.8 : 0.5, CELL.maple, crown, lo, hi)
  return g
}
export function ginkgo(seed: number, lod: boolean): Geo {
  const g = new Geo(), r = rng(seed)
  g.paint('#5a5043', MAT.bark)
  g.tube([[0, -0.4, 0], [0, 0.2, 0], [0.02, 0.8, 0]], [0.5, 0.36, 0.3], lod ? 5 : 9, false)
  const pts: V3[] = [[0.02, 0.75, 0]]; for (let i = 1; i < 8; i++) pts.push([(r() - 0.5) * 0.25, 0.75 + i * 0.85, (r() - 0.5) * 0.25])
  g.tube(pts, pts.map((_, i) => 0.3 * (1 - i / 8.6)), lod ? 4 : 8)
  const crown: V3 = [0, 4.4, 0], lo = hex('#8f6410'), hi = hex('#f2c53a')
  for (let i = 0; i < 13; i++) {
    const h = 1.9 + (i / 13) * 5, a = i * 2.4 + r(), L = 2.0 * Math.sin(Math.min(1, (7.6 - h) / 5.2) * 1.5) + 0.35
    const at: V3 = [0, h, 0]; let e: V3 = add(at, norm([Math.cos(a), 0.65, Math.sin(a)]), L)
    if (!lod) e = limb(g, r, at, norm([Math.cos(a), 0.6, Math.sin(a)]), L, 0.08, 0.1, 3, 4).end
    pad(g, r, e, 0.95, 0.7, lod ? 6 : 17, lod ? 0.72 : 0.44, CELL.ginkgo, crown, lo, hi)
  }
  return g
}
export function pine(seed: number, lod: boolean): Geo {
  const g = new Geo(), r = rng(seed)
  g.paint('#4b3527', MAT.bark)
  // Mountain pine: a bent trunk with flat, wind-combed shelves.
  const lean = (r() - 0.3) * 1.1, pts: V3[] = []
  for (let i = 0; i < 9; i++) { const t = i / 8; pts.push([Math.sin(t * 3.4) * lean * 0.7 + t * lean * 0.8, -0.4 + t * 7.4, Math.cos(t * 2.6) * 0.3 * lean]) }
  g.tube(pts, pts.map((_, i) => 0.34 * (1 - i / 10.5)), lod ? 5 : 8)
  const lo = hex('#16241a'), hi = hex('#4f6a3c')
  for (let i = 0; i < 9; i++) {
    const t = 0.36 + (i / 9) * 0.64, b = pts[Math.min(8, Math.round(t * 8))], a = i * 2.3 + r(), L = (1.2 - t) * 2.5 + 0.5
    const e = lod ? add(b, [Math.cos(a), 0.12, Math.sin(a)], L) : limb(g, r, b, norm([Math.cos(a), 0.12, Math.sin(a)]), L, 0.08, 0.02, 3, 4).end
    pad(g, r, add(e, [0, 0.12, 0]), 1.05 + (1 - t) * 0.5, 0.25, lod ? 8 : 20, lod ? 0.7 : 0.46, CELL.pine, [b[0], b[1] - 1.2, b[2]], lo, hi, 0)
  }
  pad(g, r, add(pts[8], [0, 0.1, 0]), 0.9, 0.4, lod ? 7 : 18, 0.5, CELL.pine, [pts[8][0], 5, 0], lo, hi, 0)
  return g
}
export function bamboo(seed: number, lod: boolean): Geo {
  const g = new Geo(), r = rng(seed), H = 9.5, n = lod ? 5 : 13, bend = 0.5 + r() * 0.8, a0 = r() * 6.28
  const at = (t: number): V3 => [Math.cos(a0) * bend * t * t * 1.6, t * H, Math.sin(a0) * bend * t * t * 1.6]
  const lo = hex('#3d5a34'), hi = hex('#8ea05a')
  for (let i = 0; i < n; i++) {
    const t = i / n, u = (i + 1) / n, q = mix3(hi, lo, t * 0.6 + r() * 0.3), rad = 0.085 * (1 - t * 0.72)
    g.paint(q, MAT.matte, t * t * 0.5); g.tube([at(t), at(u)], [rad, rad * 0.97], lod ? 4 : 7, false)
    if (!lod) { g.paint(mix3(q, [0.75, 0.75, 0.6], 0.4), MAT.matte, t * t * 0.5); g.tube([at(u - 0.004), at(u + 0.002)], [rad * 1.22, rad * 1.22], 7, false) }
  }
  for (let i = 0; i < (lod ? 9 : 22); i++) {
    const t = 0.42 + r() * 0.6, p = at(Math.min(1, t)), a = r() * 6.28, s = (lod ? 1.0 : 0.72) * (0.8 + r() * 0.4), dir: V3 = [Math.cos(a), 0, Math.sin(a)]
    g.paint(mix3(hex('#46662c'), hex('#a3b35a'), r()), MAT.leaf, 0.3 + t * 0.4); g.ao = 0.55 + 0.45 * t
    const c = add(add(p, dir, s * 0.75), [0, -0.12, 0]); g.card(c, [dir[0] * s, -0.12 * s, dir[2] * s], [dir[2] * 0.25 * s, s * 0.9, -dir[0] * 0.25 * s], CELL.bamboo, norm([dir[0], 0.8, dir[2]]))
  }
  return g
}
export function rock(seed: number, lod: boolean): Geo {
  const g = new Geo(), r = rng(seed), f = Array.from({ length: 7 }, () => ({ n: ball(r), d: 0.62 + r() * 0.3 }))
  g.paint(mix3(hex('#8b8a80'), hex('#77807d'), r()), MAT.rock)
  // Cut by random planes so it reads as split stone rather than a pebble.
  g.push(0, 0.1, 0, r() * 6)
  g.blob(1.0, 0.82, 0.86, lod ? 7 : 14, (n) => { let k = 1; for (const p of f) { const d = n[0] * p.n[0] + n[1] * p.n[1] + n[2] * p.n[2]; if (d > 0) k = Math.min(k, p.d / d) } return k * (0.97 + r() * 0.03) }, true)
  g.pop()
  return g
}
export function bush(seed: number): Geo {
  const g = new Geo(), r = rng(seed)
  for (let i = 0; i < 3; i++) pad(g, r, [(r() - 0.5) * 0.7, 0.35 + r() * 0.2, (r() - 0.5) * 0.7], 0.5, 0.4, 10, 0.36, CELL.bush, [0, -0.2, 0], hex('#2f3a1c'), i === 1 ? hex('#9a5a26') : hex('#7d8a3c'))
  return g
}
const crossCards = (g: Geo, r: Rng, n: number, w: number, h: number, cell: number, lo: V3, hi: V3, wind: number, lean = 0) => {
  for (let i = 0; i < n; i++) { const a = (i / n) * 3.14 + r() * 0.5, d: V3 = [Math.cos(a), 0, Math.sin(a)]; g.paint(mix3(lo, hi, r()), MAT.leaf, wind); g.card([(r() - 0.5) * 0.2, h * 0.94, (r() - 0.5) * 0.2], [d[0] * w, 0, d[2] * w], [-d[2] * lean, h, d[0] * lean], cell, [0, 1, 0]) }
}
export function fern(seed: number): Geo { const g = new Geo(), r = rng(seed); crossCards(g, r, 4, 0.55, 0.42, CELL.fern, hex('#4a5a24'), hex('#a0803a'), 0.16, 0.2); return g }
export function reeds(seed: number): Geo { const g = new Geo(), r = rng(seed); crossCards(g, r, 5, 0.6, 0.95, CELL.reed, hex('#7a7a3a'), hex('#d8b878'), 0.3); return g }
/** A tuft of blades, each a tapering strip. */
export function grass(seed: number, blades: number): Geo {
  const g = new Geo(), r = rng(seed)
  for (let i = 0; i < blades; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * 0.34, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.26 + r() * 0.3, w = 0.014 + r() * 0.011, f = r() * 6.28, cx = Math.cos(f), cz = Math.sin(f), l = 0.1 + r() * 0.2
    const q = mix3(hex('#6d7434'), hex('#c69a4a'), r() * r()), n = norm([cz * 0.5, 1, -cx * 0.5]), at = (t: number, s: number): V3 => [x + cx * w * s * (1 - t) - cz * l * t * t, h * t, z + cz * w * s * (1 - t) + cx * l * t * t]
    g.paint(q, MAT.grass)
    const v = (t: number, s: number) => g.vert(at(t, s), n, s * 0.5 + 0.5, t, q, 1, t * t * 0.3)
    const p = [v(0, -1), v(0, 1), v(0.5, -1), v(0.5, 1), v(1, 0)]
    g.idx.push(p[0], p[1], p[3], p[0], p[3], p[2], p[2], p[3], p[4])
  }
  return g
}
