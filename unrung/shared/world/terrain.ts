import { clamp, fbm, lerp, noise, polyDist, ridge, smooth } from '../math.ts'
import { FALLS, FLATS, HALF, LAKE, PATHS, POOL, STREAM, STREAM_Y, WORLD } from './layout.ts'

export const CELLS = 384
const STEP = WORLD / CELLS

function streamAt(x: number, z: number) {
  const s = polyDist(STREAM, x, z)
  return { d: s.d, y: lerp(STREAM_Y[s.i], STREAM_Y[s.i + 1], s.f) }
}
/** Water surface height near the stream, or -Infinity where there is none. */
export function waterAt(x: number, z: number): number {
  if (Math.hypot(x - POOL.x, z - POOL.z) < POOL.r) return POOL.y
  if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r) return LAKE.y
  const s = streamAt(x, z)
  return s.d < 4.5 ? s.y - 0.35 : -Infinity
}

function raw(x: number, z: number): number {
  // The mountain climbs to the north; the valley opens to the south.
  let h = 17 - z * 0.075 + (fbm(x * 0.012 + 4, z * 0.012 + 9, 4) - 0.5) * 26
  h += smooth(-90, -230, z) * 46
  h += (fbm(x * 0.05, z * 0.05, 3) - 0.5) * 3.2

  // Rim: steep ridges on three sides, softer hills to the south.
  const ex = Math.abs(x) / HALF, ez = z < 0 ? -z / HALF : (z / HALF) * 0.93
  const rim = smooth(0.78, 1.02, Math.max(ex, ez) + (noise(x * 0.03, z * 0.03) - 0.5) * 0.12)
  h += rim * (26 + 34 * ridge(x * 0.018, z * 0.018, 4))

  // Cliff that the falls drop from.
  const cliff = smooth(24, 6, Math.hypot((x - FALLS.x) * 0.8, z - (FALLS.z - 20)))
  h = Math.max(h, lerp(h, FALLS.top + (noise(x * 0.2, z * 0.2) - 0.5) * 4, cliff))

  // Terraces cut into the slope between the village and the academy.
  for (const f of FLATS) {
    const d = Math.hypot(x - f.x, z - f.z) + (noise(x * 0.11, z * 0.11) - 0.5) * 3
    h = lerp(f.h, h, smooth(f.r, f.r + f.fall, d))
  }
  return h
}

function carve(x: number, z: number, h: number): number {
  const s = streamAt(x, z)
  const bank = 3 + noise(x * 0.09, z * 0.09) * 2
  h = lerp(s.y - 1.5, h, smooth(bank * 0.55, bank + 6, s.d))
  const pd = Math.hypot(x - POOL.x, z - POOL.z)
  h = lerp(POOL.y - 2.4 + pd * 0.06, h, smooth(POOL.r * 0.72, POOL.r + 4, pd))
  const ld = Math.hypot(x - LAKE.x, z - LAKE.z)
  h = lerp(LAKE.y - 3.4, h, smooth(LAKE.r * 0.62, LAKE.r + 12, ld))
  return h
}

let grid: Float32Array | null = null
/** Path strength 0..1 on the same grid, used for colouring and to keep plants off the track. */
let pathGrid: Float32Array | null = null

function build() {
  const n = CELLS + 1
  const g = new Float32Array(n * n)
  const p = new Float32Array(n * n)
  // Path heights are smoothed samples of the uncut ground, so tracks are walkable everywhere.
  const paths = PATHS.map((pts) => {
    const hs = pts.map(([x, z]) => raw(x, z))
    for (let k = 0; k < 2; k++) for (let i = 1; i < hs.length - 1; i++) hs[i] = (hs[i - 1] + hs[i] * 2 + hs[i + 1]) / 4
    return { pts, hs }
  })
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * STEP - HALF, z = j * STEP - HALF
    let h = raw(x, z), w = 0
    for (const { pts, hs } of paths) {
      const s = polyDist(pts, x, z)
      if (s.d > 11) continue
      const target = lerp(hs[s.i], hs[s.i + 1], s.f)
      h = lerp(target, h, smooth(1.8, 10, s.d))
      w = Math.max(w, smooth(3 + noise(x * 0.5, z * 0.5) * 1.3, 1.1, s.d))
    }
    g[j * n + i] = carve(x, z, h)
    p[j * n + i] = w
  }
  grid = g
  pathGrid = p
}

/** Interpolates on the same triangles the renderer draws, so feet meet the visible ground. */
function sample(a: Float32Array, x: number, z: number): number {
  const n = CELLS + 1
  const fx = clamp((x + HALF) / STEP, 0, CELLS - 1e-4), fz = clamp((z + HALF) / STEP, 0, CELLS - 1e-4)
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j
  const h00 = a[j * n + i], h10 = a[j * n + i + 1], h01 = a[(j + 1) * n + i], h11 = a[(j + 1) * n + i + 1]
  return u + v < 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v)
}
export function mountainHeight(x: number, z: number): number {
  if (!grid) build()
  return sample(grid!, x, z)
}
export function pathAt(x: number, z: number): number {
  if (!pathGrid) build()
  return sample(pathGrid!, x, z)
}
/** Up component of the ground normal: 1 is level. */
export function slopeAt(x: number, z: number, e = 0.9): number {
  const dx = (mountainHeight(x + e, z) - mountainHeight(x - e, z)) / (2 * e)
  const dz = (mountainHeight(x, z + e) - mountainHeight(x, z - e)) / (2 * e)
  return 1 / Math.sqrt(1 + dx * dx + dz * dz)
}
