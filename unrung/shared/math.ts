export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
/** Frame-rate independent approach factor. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % (Math.PI * 2)
  return a < 0 ? a + Math.PI : a - Math.PI
}
export const turnToward = (from: number, to: number, max: number) => from + clamp(wrapAngle(to - from), -max, max)
export const dist2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz)

export type Rng = () => number
/** Small seeded generator (mulberry32). */
export function rng(seed: number): Rng {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const hash = (x: number, y: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
/** Value noise in 0..1. */
export function noise(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y)
  const fx = x - xi, fy = y - yi
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v)
}
export function fbm(x: number, y: number, octaves = 4): number {
  let sum = 0, amp = 0.5, total = 0
  for (let i = 0; i < octaves; i++) {
    sum += noise(x, y) * amp
    total += amp
    amp *= 0.5
    const nx = x * 1.6 + y * 1.2 + 17.3
    y = y * 1.6 - x * 1.2 + 9.1
    x = nx
  }
  return sum / total
}
export const ridge = (x: number, y: number, o = 4) => 1 - Math.abs(fbm(x, y, o) * 2 - 1)

export type P2 = readonly [number, number]
/** Distance from a point to a polyline, and how far along it (0..1 by index) the closest point is. */
export function polyDist(pts: readonly P2[], x: number, z: number): { d: number; t: number; i: number; f: number } {
  let best = 1e9, bi = 0, bf = 0
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1]
    const dx = bx - ax, dz = bz - az
    const f = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
    const d = Math.hypot(x - ax - dx * f, z - az - dz * f)
    if (d < best) { best = d; bi = i; bf = f }
  }
  return { d: best, t: (bi + bf) / (pts.length - 1), i: bi, f: bf }
}
