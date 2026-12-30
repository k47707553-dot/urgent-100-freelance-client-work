import { clamp, fbm, lerp, noise, polyDist, rng, smooth } from '../../shared/math.ts'
import { BRIDGE, BUILDINGS, FALLS, FLATS, HALF, LAKE, POOL, SPOTS, STREAM, STREAM_Y, WORLD } from '../../shared/world/layout.ts'
import { CELLS, mountainHeight, pathAt, slopeAt, waterAt } from '../../shared/world/terrain.ts'
import { CAVE_DOOR, CHIME_STONES, PILLARS, STAIR_PILLARS, STAIR_ROOMS, caveHeight, caveSdf, mountainPlants, stairHeight } from '../../shared/world/zones.ts'
import type { PlantKind } from '../../shared/world/zones.ts'
import type { ZoneId } from '../../shared/world/zone.ts'
import { NODES, STONES, STONE_TONES } from '../../shared/data/world.ts'
import { TONES } from '../../shared/data/chimes.ts'
import type { GL, Mesh } from '../gfx/gl.ts'
import { mesh } from '../gfx/gl.ts'
import { Geo, MAT } from '../gfx/geo.ts'
import { CELL } from '../gfx/atlas.ts'
import type { Batch, Item, Light, Renderer } from '../gfx/renderer.ts'
import { hex, m4, mix3, norm, trs } from '../gfx/math3.ts'
import type { V3 } from '../gfx/math3.ts'
import * as P from './plants.ts'
import { bell, building, crate, jar, lantern } from './buildings.ts'
import type { Lamp } from './buildings.ts'

export interface Scene {
  zone: ZoneId; items: Item[]; batches: Batch[]; water: Mesh[]; lamps: Light[]
  /** Things that change during play, by name. */
  live: Record<string, Item>
}
const step = () => new Promise<void>((r) => setTimeout(r, 0))
const V = (x: number, z: number, h: (x: number, z: number) => number, e = 0.6): V3 => norm([h(x - e, z) - h(x + e, z), 2 * e, h(x, z - e) - h(x, z + e)])

/** Stone-paved ground inside the village and the halls. */
function yardAt(x: number, z: number): number {
  let y = 0
  for (const [i, r] of [[0, 30], [1, 16], [2, 12], [6, 7.5], [7, 11]] as const) { const f = FLATS[i]; y = Math.max(y, smooth(r + 5, r - 3, Math.hypot(x - f.x, z - f.z) + (noise(x * 0.18, z * 0.18) - 0.5) * 9)) }
  return Math.max(y, polyDist([[0, -34], [0, -66]], x, z).d < 2.2 ? 1 : 0, polyDist([[0, 30], [0, 48]], x, z).d < 2 ? 0.9 : 0)
}
function grassAt(x: number, z: number): number {
  const h = mountainHeight(x, z)
  if (waterAt(x, z) > h - 0.15) return 0
  return smooth(0.76, 0.88, slopeAt(x, z)) * (1 - smooth(0.05, 0.4, pathAt(x, z))) * (1 - smooth(0.1, 0.5, yardAt(x, z))) * smooth(0.22, 0.46, fbm(x * 0.05 + 3, z * 0.05, 3))
}
function sheet(gl: GL, x0: number, z0: number, x1: number, z1: number, n: number, m: number, h: (x: number, z: number) => number, col: (x: number, z: number, nr: V3) => [number, number, number, number], skirt = 1.5): Mesh {
  const g = new Geo(), at = (i: number, j: number, dy = 0) => { const x = lerp(x0, x1, i / n), z = lerp(z0, z1, j / m), nr = V(x, z, h), c = col(x, z, nr); return g.vert([x, h(x, z) - dy, z], nr, 0, 0, [c[0] ** 2, c[1] ** 2, c[2] ** 2], c[3]) }
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) at(i, j)
  // Split along the same diagonal the height sampler uses.
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; g.idx.push(a, c, b, b, c, d) }
  if (skirt) { const edge = (pts: [number, number][]) => { for (let k = 0; k < pts.length - 1; k++) { const [i, j] = pts[k], [p, q] = pts[k + 1], a = at(i, j), b = at(p, q), c = at(i, j, skirt), d = at(p, q, skirt); g.idx.push(a, c, b, b, c, d) } }
    const N = Array.from({ length: n + 1 }, (_, i) => i), M = Array.from({ length: m + 1 }, (_, j) => j)
    edge(N.map((i) => [i, 0])); edge(N.map((i) => [i, m])); edge(M.map((j) => [0, j])); edge(M.map((j) => [n, j])) }
  return mesh(gl, g)
}
interface Inst { x: number; y: number; z: number; s: number; yaw: number; sy: number; c: V3 }
function batch(gl: GL, m: Mesh, lod: Mesh | undefined, list: Inst[], far: number, lodAt: number, o: { grass?: boolean; shadow?: boolean; ground?: boolean; cell?: number } = {}): Batch {
  const cell = o.cell ?? 40, by = new Map<string, Inst[]>()
  for (const i of list) { const k = `${Math.floor(i.x / cell)},${Math.floor(i.z / cell)}`; const l = by.get(k); if (l) l.push(i); else by.set(k, [i]) }
  const data = new Float32Array(list.length * 12), chunks: Batch['chunks'] = []
  let n = 0
  for (const l of by.values()) {
    let x = 0, y = 0, z = 0; const first = n
    for (const i of l) { data.set([i.x, i.y, i.z, i.s, i.yaw, i.sy, i.x * 0.7 + i.z, 0, i.c[0], i.c[1], i.c[2], 1], n++ * 12); x += i.x; y += i.y; z += i.z }
    x /= l.length; y = y / l.length + m.cy; z /= l.length
    let r = 0; for (const i of l) r = Math.max(r, Math.hypot(i.x - x, i.y + m.cy - y, i.z - z) + m.radius * i.s * Math.max(1, i.sy))
    chunks.push({ first, n: l.length, x, y, z, r })
  }
  const buf = gl.createBuffer()!
  gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
  return { mesh: m, lod, buf, chunks, far, lodAt, grass: o.grass, shadow: o.shadow ?? true, ground: o.ground }
}

function waterMeshes(gl: GL): Mesh[] {
  const out: Mesh[] = [], g = new Geo(), n = 90
  // Stream ribbon: colour carries [falling?, froth, flow x, flow z].
  const at = (t: number) => { const q = t * (STREAM.length - 1), i = Math.min(STREAM.length - 2, Math.floor(q)), f = q - i; const c = (k: number) => STREAM[clamp(k, 0, STREAM.length - 1)], cr = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f ** 3); return { x: lerp(cr(c(i - 1)[0], c(i)[0], c(i + 1)[0], c(i + 2)[0]), lerp(c(i)[0], c(i + 1)[0], f), 0.75), z: lerp(cr(c(i - 1)[1], c(i)[1], c(i + 1)[1], c(i + 2)[1]), lerp(c(i)[1], c(i + 1)[1], f), 0.75), y: lerp(STREAM_Y[i], STREAM_Y[i + 1], f) - 0.35 } }
  for (let j = 0; j <= n; j++) {
    const a = at(0.075 + (j / n) * 0.86), b = at(Math.min(1, 0.075 + (j / n) * 0.86 + 0.008)), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l
    for (let i = 0; i <= 6; i++) { const s = (i / 6 - 0.5) * 13; g.vert([a.x + fz * s, a.y, a.z - fx * s], [0, 1, 0], i / 6, j, [0, 0, (fx * 0.5 + 0.5) ** 2], fz * 0.5 + 0.5) }
    if (j < n) for (let i = 0; i < 6; i++) { const k = j * 7 + i; g.idx.push(k, k + 1, k + 7, k + 1, k + 8, k + 7) }
  }
  out.push(mesh(gl, g))
  const disc = (cx: number, cy: number, cz: number, r: number, froth: (x: number, z: number) => number, flow: [number, number]) => { const d = new Geo(), R = 14, S = 40; for (let j = 0; j <= R; j++) for (let i = 0; i <= S; i++) { const a = (i / S) * 6.2832, q = (j / R) * r, x = cx + Math.sin(a) * q, z = cz + Math.cos(a) * q; d.vert([x, cy, z], [0, 1, 0], 0, 0, [0, froth(x, z) ** 2, (flow[0] * 0.5 + 0.5) ** 2], flow[1] * 0.5 + 0.5) } for (let j = 0; j < R; j++) for (let i = 0; i < S; i++) { const k = j * (S + 1) + i; d.idx.push(k, k + 1, k + S + 1, k + 1, k + S + 2, k + S + 1) } out.push(mesh(gl, d)) }
  disc(POOL.x, POOL.y, POOL.z, POOL.r + 1.5, (x, z) => smooth(9, 1.5, Math.hypot(x - FALLS.x - 1.2, z - FALLS.z - 5.5)), [0.25, 0.3])
  disc(LAKE.x, LAKE.y, LAKE.z, LAKE.r + 6, () => 0, [0.05, 0.12])
  // The falls: three overlapping sheets that lean out from the cliff.
  const f = new Geo()
  for (const [ox, oz, w, ph] of [[0, 0, 7.4, 0], [-1.6, 0.6, 3.4, 0.37], [1.9, 0.7, 2.8, 0.71]]) {
    const b = f.pos.length / 3
    for (let j = 0; j <= 16; j++) for (let i = 0; i <= 6; i++) { const t = j / 16, y = lerp(FALLS.top - 1.5, POOL.y - 0.1, t), s = (i / 6 - 0.5) * w * (0.82 + t * 0.4), z = FALLS.z - 3.2 + oz + Math.sqrt(t) * 7.4; f.vert([FALLS.x + ox + s * 0.97, y, z + s * -0.2], [0, 0, 1], i / 6, ph + (1 - t) * 12, [1, (t * t) ** 2, 0.25], 0.5) }
    for (let j = 0; j < 16; j++) for (let i = 0; i < 6; i++) { const k = b + j * 7 + i; f.idx.push(k, k + 1, k + 7, k + 1, k + 8, k + 7) }
  }
  out.push(mesh(gl, f))
  return out
}
function stoneLantern(g: Geo, lamps: Lamp[] | null, x: number, y: number, z: number) {
  g.at(x, y, z, () => { g.paint('#8d897d', MAT.stone); g.box(0.62, 0.2, 0.62, 0, -0.1, 0, 0.9); g.lathe([[0.13, 0.1], [0.11, 0.9], [0.3, 1.0]], 8); g.box(0.52, 0.1, 0.52, 0, 0.98, 0); g.box(0.09, 0.4, 0.09, -0.19, 1.08, -0.19); g.box(0.09, 0.4, 0.09, 0.19, 1.08, -0.19); g.box(0.09, 0.4, 0.09, -0.19, 1.08, 0.19); g.box(0.09, 0.4, 0.09, 0.19, 1.08, 0.19); g.box(0.92, 0.3, 0.92, 0, 1.46, 0, 0.28); g.at(0, 1.74, 0, () => g.lathe([[0.1, 0], [0.13, 0.08], [0, 0.22]], 8)); g.paint('#ffb45a', MAT.lantern); g.box(0.26, 0.32, 0.26, 0, 1.1, 0) })
  lamps?.push({ x, y: y + 1.3, z, r: 6.5 })
}
function banner(g: Geo, x: number, y: number, z: number, c: string, h = 4.6) {
  g.at(x, y, z, () => { g.paint('#4a3426', MAT.wood); g.cyl(0.05, 0.035, h, 6, 0, -0.2, 0); g.box(0.95, 0.05, 0.05, 0.42, h - 0.42, 0); g.paint(c, MAT.sheet); for (let i = 0; i < 6; i++) { const a = i / 6, b = (i + 1) / 6, q = (t: number, s: number): V3 => [0.1 + s * 0.72, h - 0.42 - t * 2.5, 0]; const n: V3 = [0, 0, 1], v = [[a, 0], [a, 1], [b, 1], [b, 0]].map(([t, s]) => g.vert(q(t, s), n, s, t, undefined, 1, t * 0.55)); g.idx.push(v[0], v[1], v[2], v[0], v[2], v[3]) } })
}
function fence(g: Geo, pts: [number, number][], h: (x: number, z: number) => number, c = '#6b4a32') {
  for (let k = 0; k < pts.length - 1; k++) { const [ax, az] = pts[k], [bx, bz] = pts[k + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 1.9)); for (let i = 0; i <= n; i++) { const x = lerp(ax, bx, i / n), z = lerp(az, bz, i / n), y = h(x, z); g.paint(c, MAT.wood); g.cyl(0.07, 0.055, 1.05, 6, x, y - 0.1, z); if (i < n) { const X = lerp(ax, bx, (i + 1) / n), Z = lerp(az, bz, (i + 1) / n), Y = h(X, Z); for (const q of [0.42, 0.78]) g.tube([[x, y + q, z], [X, Y + q, Z]], [0.038, 0.034], 5, false) } } }
}
function bridge(g: Geo) {
  const b = BRIDGE; g.push(b.x, b.y, b.z, b.rot)
  const n = 62; for (let i = 0; i < n; i++) { g.paint(i % 3 ? '#7a563c' : '#6b4a34', MAT.wood); g.box(b.len / n - 0.025, 0.1, b.w - 0.1, -b.len / 2 + (i + 0.5) * b.len / n, -0.1, 0) }
  g.paint('#7c2d20', MAT.wood); for (const s of [-1, 1]) { for (let i = 0; i <= 12; i++) { const x = -b.len / 2 + 0.3 + (i / 12) * (b.len - 0.6); g.box(0.16, 1.15, 0.16, x, -0.2, s * b.w / 2); g.box(0.24, 0.08, 0.24, x, 0.95, s * b.w / 2, 0.6) } g.box(b.len - 0.4, 0.1, 0.13, 0, 0.78, s * b.w / 2); g.box(b.len - 0.4, 0.07, 0.07, 0, 0.42, s * b.w / 2); g.paint('#4a3022', MAT.wood); g.box(b.len, 0.34, 0.26, 0, -0.44, s * (b.w / 2 - 0.4)); g.paint('#7c2d20', MAT.wood) }
  g.paint('#7f7b70', MAT.stone); for (const x of [-4.4, 4.4]) g.box(1.1, 6, b.w + 0.3, x, -6.4, 0, 0.8)
  g.pop()
}

export async function buildMountain(R: Renderer, onStep: (t: number, what: string) => void): Promise<Scene> {
  const gl = R.gl, items: Item[] = [], batches: Batch[] = [], lamps: Light[] = [], live: Record<string, Item> = {}, H = mountainHeight
  onStep(0.02, 'Raising the mountain'); await step(); H(0, 0)
  const N = 12, S = WORLD / N, q = CELLS / N
  const paint = (x: number, z: number, n: V3): [number, number, number, number] => {
    const h = H(x, z), w = waterAt(x, z), hollow = (H(x + 5, z) + H(x - 5, z) + H(x, z + 5) + H(x, z - 5)) / 4 - h
    return [pathAt(x, z), yardAt(x, z), w > -100 ? smooth(1.1, -0.1, h - w) : 0, clamp(1 - Math.max(0, hollow) * 0.12 - (1 - n[1]) * 0.15, 0.35, 1)]
  }
  for (let j = 0; j < N; j++) {
    onStep(0.05 + 0.3 * (j / N), 'Raising the mountain'); await step()
    for (let i = 0; i < N; i++) { const x = -HALF + i * S, z = -HALF + j * S, d = Math.hypot(x + S / 2, z + S / 2), n = d > 170 ? q / 2 : q; const m = sheet(gl, x, z, x + S, z + S, n, n, H, paint); items.push(ground(m, x + S / 2, z + S / 2, S)) }
  }
  onStep(0.36, 'Planting the forest'); await step()
  const kinds: Record<PlantKind, { make: (s: number, lod: boolean) => Geo; n: number; far: number; lod: number; ground?: boolean }> = {
    maple: { make: P.maple, n: 3, far: 330, lod: 48 }, ginkgo: { make: P.ginkgo, n: 2, far: 330, lod: 48 }, pine: { make: P.pine, n: 3, far: 330, lod: 48 }, bamboo: { make: P.bamboo, n: 3, far: 190, lod: 34 }, rock: { make: P.rock, n: 4, far: 190, lod: 40 },
    bush: { make: (s) => P.bush(s), n: 2, far: 95, lod: 999, ground: true }, fern: { make: (s) => P.fern(s), n: 2, far: 75, lod: 999, ground: true }, reed: { make: (s) => P.reeds(s), n: 2, far: 95, lod: 999, ground: true },
  }
  const all = mountainPlants(), extra = rng(3)
  for (const [k, d] of Object.entries(kinds)) {
    const list = all.filter((p) => p.kind === k)
    for (let v = 0; v < d.n; v++) {
      const m = mesh(gl, d.make(v * 17 + 4, false)), l = d.lod < 900 ? mesh(gl, d.make(v * 17 + 4, true)) : undefined
      const ins = list.filter((_, i) => i % d.n === v).map((p): Inst => { const w = 0.82 + p.v * 0.34, c: V3 = k === 'maple' ? [w * 1.05, w * (0.78 + ((p.v * 7) % 1) * 0.55), w * 0.9] : [w, w * (0.94 + ((p.v * 5) % 1) * 0.12), w * 0.95]; return { x: p.x, y: p.y - (k === 'rock' ? 0.12 : 0.02), z: p.z, s: p.s, yaw: p.yaw, sy: k === 'rock' ? 0.75 + p.v * 0.5 : 0.9 + p.v * 0.22, c } })
      if (ins.length) batches.push(batch(gl, m, l, ins, d.far, d.lod, { ground: d.ground }))
    }
    await step()
  }
  onStep(0.55, 'Growing grass'); await step()
  const tuft = [0, 1, 2].map((s) => mesh(gl, P.grass(s + 1, 15))), gi: Inst[][] = [[], [], []]
  for (let i = 0; i < 105000; i++) { const x = (extra() - 0.5) * 420, z = (extra() - 0.5) * 420, d = grassAt(x, z); if (extra() > d) continue; const w = 0.72 + extra() * 0.5, dry = fbm(x * 0.03, z * 0.03 + 8, 2); gi[i % 3].push({ x, y: H(x, z) - 0.02, z, s: 0.85 + extra() * 0.75, yaw: extra() * 6.28, sy: 0.7 + extra() * 0.7, c: mix3([w * 0.8, w * 0.98, w * 0.8], [w * 1.25, w * 0.98, w * 0.8], smooth(0.35, 0.65, dry)) }) }
  tuft.forEach((m, i) => batches.push(batch(gl, m, undefined, gi[i], 62, 999, { grass: true, shadow: false, cell: 18 })))

  onStep(0.68, 'Raising the village'); await step()
  for (const b of BUILDINGS) {
    const own: Lamp[] = [], m = mesh(gl, building(b, own)), y = H(b.x, b.z), it = R.item(m, b.x, y, b.z, trs(m4(), b.x, y, b.z, b.rot))
    items.push(it); live['b_' + b.id] = it
    for (const l of own) lamps.push({ x: b.x + l.x, y: y + l.y, z: b.z + l.z, r: Math.abs(l.r) + 2, c: l.r < 0 ? [3.4, 1.15, 0.28] : [1.9, 0.85, 0.3] })
  }
  onStep(0.8, 'Hanging lanterns'); await step()
  const g = new Geo(), pl: Lamp[] = [], put = (f: (x: number, y: number, z: number) => void, x: number, z: number) => f(x, H(x, z), z)
  bridge(g)
  for (const [x, z] of [[-2.6, -55], [2.6, -55], [-2.6, -44], [2.6, -44], [-5, 30], [5, 30], [-40, 7], [-88, 12], [-82, 17], [36, 1], [58, 5.5], [106, 3], [-48, -70], [-57, -70], [62, -138], [146, -58], [154, -58], [-101, 88], [-107, 88], [54, 130], [-148, 13], [-148, 19]]) put((a, y, b) => stoneLantern(g, pl, a, y, b), x, z)
  for (const [x, z, c] of [[-4.4, 44, '#a8322a'], [6, 48.6, '#a8322a'], [40, -36, '#33363f'], [62, -36, '#a8322a'], [-155, 10, '#b0643c'], [-155, 22, '#33363f'], [54, 126, '#5a8a9a'], [70, 128, '#5a8a9a'], [-9, -63, '#3d6a62'], [9, -63, '#3d6a62']] as const) put((a, y, b) => banner(g, a, y, b, c), x, z)
  fence(g, [[-38, 22], [-32, 31], [-22, 36]], H); fence(g, [[-36, -2], [-38, -10], [-32, -20]], H); fence(g, [[34, 4], [38, 14], [34, 28], [26, 36]], H); fence(g, [[40, -54], [44, -60], [54, -62], [64, -58], [68, -48], [64, -38]], H, '#4a3426')
  // Well, notice board, carts of the marketplace, drying racks, drill rack, survey gear, weir.
  put((x, y, z) => g.at(x, y, z, () => { g.paint('#8d897d', MAT.stone); g.lathe([[0.95, -0.3], [0.95, 0.75], [0.72, 0.78], [0.7, -0.3]], 14); g.paint('#5b3a26', MAT.wood); for (const s of [-1, 1]) g.cyl(0.08, 0.07, 2.1, 6, s * 0.95, 0, 0); g.push(0, 1.6, 0, 0, 0, Math.PI / 2); g.cyl(0.09, 0.09, 1.9, 8, 0, -0.95, 0); g.pop(); g.cyl(0.01, 0.01, 0.9, 3, 0.1, 0.7, 0); g.at(0.1, 0.72, 0, () => g.lathe([[0.12, -0.12], [0.17, 0.12], [0.15, 0.12], [0.11, -0.08]], 9)) }), -8, 16)
  put((x, y, z) => g.at(x, y, z, () => { g.paint('#5b3a26', MAT.wood); for (const s of [-1, 1]) g.box(0.12, 2.2, 0.12, s * 0.95, -0.2, 0); g.box(1.9, 1.05, 0.07, 0, 0.75, 0); g.box(2.4, 0.06, 0.7, 0, 1.98, 0); const r = rng(8); for (let i = 0; i < 7; i++) { g.paint(i % 3 ? '#e6dcc0' : '#d3bd8a', MAT.matte); g.push(-0.72 + (i % 4) * 0.46, 0.86 + Math.floor(i / 4) * 0.46, 0.045, 0, 0, (r() - 0.5) * 0.2); g.quad([-0.16, 0, 0], [0.16, 0, 0], [0.16, 0.38, 0], [-0.16, 0.38, 0]); g.paint('#3a2a20', MAT.matte); for (let k = 0; k < 3; k++) g.quad([-0.1 + k * 0.08, 0.08, 0.004], [-0.075 + k * 0.08, 0.08, 0.004], [-0.075 + k * 0.08, 0.3, 0.004], [-0.1 + k * 0.08, 0.3, 0.004]); g.pop() } }, -0.7), SPOTS.notices[0], SPOTS.notices[1])
  const cart = (x: number, y: number, z: number, ry: number) => g.at(x, y, z, () => { g.paint('#6b4a32', MAT.wood); g.box(1.1, 0.08, 1.9, 0, 0.62, 0); for (const s of [-1, 1]) { g.box(0.06, 0.32, 1.9, s * 0.55, 0.66, 0); g.tube([[s * 0.42, 0.62, 0.9], [s * 0.4, 0.5, 2.3]], [0.045, 0.035], 5); g.push(s * 0.68, 0.5, -0.1, 0, 0, Math.PI / 2); g.lathe([[0.5, -0.04], [0.5, 0.04], [0.42, 0.04], [0.42, -0.04], [0.5, -0.04]], 16); for (let k = 0; k < 4; k++) { g.push(0, 0, 0, k * 0.785); g.box(0.05, 0.04, 0.88, 0, -0.02, 0); g.pop() } g.pop() } for (let i = 0; i < 14; i++) { g.paint(['#c9611f', '#d8772a', '#a84a18'][i % 3], MAT.matte); g.at(((i % 4) - 1.5) * 0.24, 0.78 + (i > 9 ? 0.16 : 0), (Math.floor(i / 4) - 1.2) * 0.4, () => g.blob(0.13, 0.11, 0.13, 7)) } }, ry)
  put((x, y, z) => cart(x, y, z, 0.6), 28, 5); put((x, y, z) => cart(x, y, z, 2.2), 8.5, 45)
  put((x, y, z) => { crate(g, x, y, z, 0.8, 0.2); crate(g, x + 0.9, y, z + 0.1, 0.65, 0.5); crate(g, x + 0.3, y + 0.8, z, 0.55, 0.9); jar(g, x - 0.8, y, z + 0.3, 1) }, 27.5, 16.4)
  for (const [x, z, ry] of [[-14, 14, 0.5], [-16.5, 11, 0.7]]) put((a, y, b) => g.at(a, y, b, () => { g.paint('#6b4a32', MAT.wood); for (const s of [-1, 1]) for (const t of [-1, 1]) g.tube([[s * 1.2, 0, t * 0.4], [s * 1.2, 1.7, 0]], [0.04, 0.035], 5); g.tube([[-1.35, 1.65, 0], [1.35, 1.65, 0]], [0.035, 0.035], 5); for (let i = 0; i < 9; i++) for (let k = 0; k < 5; k++) { g.paint(k % 2 ? '#d8661c' : '#c0501a', MAT.matte); g.at(-1.05 + i * 0.26, 1.5 - k * 0.17, 0, () => g.blob(0.07, 0.06, 0.07, 6)) } }, ry), x, z)
  put((x, y, z) => g.at(x, y, z, () => { g.paint('#4a3426', MAT.wood); g.box(2.6, 0.1, 0.12, 0, 1.0, 0); g.box(2.6, 0.1, 0.3, 0, 0.1, 0); for (const s of [-1, 1]) g.box(0.1, 1.2, 0.1, s * 1.2, 0, 0); for (let i = 0; i < 7; i++) { g.paint('#8a6a44', MAT.wood); g.tube([[-0.95 + i * 0.32, 0.15, 0.1], [-0.95 + i * 0.32, 1.95, -0.1]], [0.022, 0.022], 5) } }, -0.6), 42, -52)
  // House Yun's weir: timber sluices across the shallows.
  g.at(48, 4.4, 148, () => { for (let i = 0; i < 9; i++) { g.paint('#5b4634', MAT.wood); g.box(0.3, 5, 0.3, -9 + i * 2.2, -3, 0); if (i < 8) { g.paint(i % 2 ? '#6b5440' : '#4f7a86', MAT.wood); g.box(1.9, 1.4, 0.14, -7.9 + i * 2.2, -1 + (i % 3) * 0.3, 0) } } g.paint('#6b5440', MAT.wood); g.box(20, 0.14, 1.1, 0, 1.5, 0); g.box(20, 0.08, 0.08, 0, 2.4, 0.5) }, 0.5)
  // Cave mouth behind the falls, grotto alcove, stairhead, spring basin and mats.
  const gr = (x: number, z: number, s: number, sy = 1, y = H(x, z), sd = 3) => { const r = rng(sd + x); g.paint('#5f665f', MAT.rock); g.at(x, y, z, () => g.blob(s, s * sy, s, 12, (n) => 0.8 + noise(n[0] * 2 + x, n[1] * 2 + n[2] * 2) * 0.4, true), r() * 6) }
  const sill = H(-111.5, -127.5); gr(-115.6, -129.4, 2.5, 1.9, sill + 0.6); gr(-108.2, -130.4, 2.5, 1.8, sill + 0.6); gr(-112, -131.6, 3.6, 0.7, sill + 5.4); gr(-117.4, -131.4, 2.8, 1.6, sill + 3); gr(-106.4, -132.4, 2.8, 1.6, sill + 3)
  g.paint([0.004, 0.006, 0.007], MAT.matte); g.at(-112, H(-111.5, -127.5) - 0.3, -130, () => { g.box(5, 5, 0.4) }, 0.14)
  for (const [x, z, s, h] of [[122.6, 97.5, 2.4, 1.3], [129.8, 97.5, 2.4, 1.4], [121.8, 101.6, 2.9, 1.5], [131.6, 101.6, 2.9, 1.3], [126.6, 105.6, 3.7, 1.3]]) gr(x, z, s, h)
  gr(126.6, 101.4, 5.4, 0.52, H(126, 101) + 4.3)
  put((x: number, y: number, z: number) => { g.paint('#6f7a72', MAT.stone); for (let i = 0; i < 7; i++) g.box(3.4, 0.5, 0.6, x, y - 0.35 - i * 0.24, z - 1.5 - i * 0.55); for (const s of [-1, 1]) { g.box(0.6, 2.7, 0.6, x + s * 2.1, y - 0.3, z - 1.2, 0.85); g.box(0.4, 0.8, 5, x + s * 2, y - 0.9, z - 3.6) } g.box(5.4, 0.5, 0.7, x, y + 2.3, z - 1.2); g.paint([0.004, 0.008, 0.009], MAT.matte); g.quad([x - 1.8, y + 0.02, z - 2], [x + 1.8, y + 0.02, z - 2], [x + 1.8, y + 0.02, z - 5.6], [x - 1.8, y + 0.02, z - 5.6], [0, 1, 0]) }, SPOTS.stairStone[0], SPOTS.stairStone[1] - 2.5)
  put((x, y, z) => { g.paint('#6d8a8a', MAT.stone); g.at(x, y, z, () => { g.box(0.9, 1.5, 0.3, 0, -0.1, 0, 0.8); g.paint([0.2, 1.1, 1.0], MAT.glow); g.at(0, 0.95, 0.16, () => g.lathe([[0.16, 0], [0.19, 0.015], [0.16, 0.03]], 18), 0, Math.PI / 2) }) }, SPOTS.stairStone[0], SPOTS.stairStone[1])
  put((x, y, z) => { g.at(x - 1.6, y, z - 2.6, () => { g.paint('#7f8a80', MAT.stone); for (let i = 0; i < 13; i++) { const a = (i / 13) * 6.283; g.at(Math.cos(a) * 2.5, -0.15, Math.sin(a) * 2, () => g.blob(0.55, 0.36, 0.5, 8, undefined, true), a) } }) }, SPOTS.spring[0], SPOTS.spring[1])
  for (const [x, z] of [SPOTS.spring, SPOTS.mat]) put((a, y, b) => { g.paint('#b89a5a', MAT.cloth); g.at(a, y + 0.02, b, () => { g.lathe([[0.02, 0.09], [0.46, 0.09], [0.52, 0.045], [0.46, 0]], 20); g.paint('#7c2d20', MAT.cloth); g.lathe([[0.3, 0.094], [0.34, 0.096], [0.38, 0.094]], 20) }) }, x, z)
  // Yun Zhi's level on its tripod.
  put((x, y, z) => g.at(x, y, z, () => { g.paint('#6b4a32', MAT.wood); for (let i = 0; i < 3; i++) g.tube([[0, 1.25, 0], [Math.cos(i * 2.1) * 0.45, 0, Math.sin(i * 2.1) * 0.45]], [0.03, 0.025], 5); g.paint('#b08a40', MAT.bronze); g.push(0, 1.32, 0, 0, 0, Math.PI / 2); g.cyl(0.06, 0.05, 0.6, 9, 0, -0.3, 0); g.pop() }), -92.6, -110.4)
  const pm = mesh(gl, g); items.push(R.item(pm, 0, 0, 0, undefined, { r: 9999 }))
  for (const l of pl) lamps.push({ x: l.x, y: l.y, z: l.z, r: l.r + 2, c: [1.7, 0.85, 0.32] })

  // Things that change.
  const single = (name: string, x: number, y: number, z: number, f: (g: Geo) => void, ry = 0, o: Partial<Item> = {}) => { const q = new Geo(); f(q); const m = mesh(gl, q), it = R.item(m, x, y, z, trs(m4(), x, y, z, ry), o); items.push(it); live[name] = it; return it }
  const top = (s: readonly [number, number]) => H(s[0], s[1])
  single('greatBell', 0, H(0, -6) + 2.0, -6, (q) => bell(q, 1.55, 2.7))
  single('riteBell', SPOTS.riteBell[0], top(SPOTS.riteBell), SPOTS.riteBell[1], (q) => { q.paint('#7c2d20', MAT.wood); for (const s of [-1, 1]) { q.box(0.12, 1.9, 0.12, s * 0.62, 0, 0); q.box(0.14, 0.12, 0.8, s * 0.62, 0, 0) } q.box(1.7, 0.14, 0.16, 0, 1.86, 0); q.at(0, 1.02, 0, () => bell(q, 0.3, 0.58, false, '#a98238')) })
  for (const [i, s] of (['drillA', 'drillB', 'drillC'] as const).entries()) single(s, SPOTS[s][0], top(SPOTS[s]), SPOTS[s][1], (q) => { q.paint('#6b4a32', MAT.bark); q.cyl(0.17, 0.15, 1.9, 9, 0, -0.2, 0); q.paint('#c2a468', MAT.cloth); q.at(0, 0.85, 0, () => q.lathe([[0.18, 0], [0.27, 0.08], [0.28, 0.5], [0.2, 0.6]], 12)); q.paint('#7c2d20', MAT.cloth); for (const y of [0.95, 1.3]) q.at(0, y, 0, () => q.lathe([[0.285, 0], [0.295, 0.03], [0.285, 0.06]], 12)); q.paint('#6b4a32', MAT.wood); q.tube([[-0.6, 1.2, 0], [0.6, 1.25, 0]], [0.045, 0.045], 6) }, i * 0.7)
  for (const s of ['brazier1', 'brazier2', 'brazier3'] as const) single(s, SPOTS[s][0], top(SPOTS[s]), SPOTS[s][1], (q) => { q.paint('#6a5a40', MAT.bronze); q.lathe([[0.3, 0], [0.12, 0.12], [0.1, 0.65], [0.2, 0.75], [0.46, 0.95], [0.5, 1.1], [0.42, 1.08], [0.3, 0.92], [0, 0.88]], 14); for (let k = 0; k < 3; k++) q.tube([[Math.cos(k * 2.1) * 0.1, 0.3, Math.sin(k * 2.1) * 0.1], [Math.cos(k * 2.1) * 0.42, 0, Math.sin(k * 2.1) * 0.42]], [0.04, 0.05], 5) })
  single('cracked', 126, H(126, 96.5) - 0.2, 96.5, (q) => { q.paint('#7d7a6e', MAT.rock); q.at(0, 1.3, 0, () => q.blob(1.9, 1.9, 1.1, 14, (n) => 0.82 + noise(n[0] * 3 + 4, n[1] * 3 + n[2]) * 0.35, true)); q.paint([0.9, 0.5, 0.12], MAT.glow); q.tube([[-0.5, 2.5, 0.9], [-0.1, 1.9, 1.12], [-0.35, 1.4, 1.2], [0.15, 0.9, 1.18], [0, 0.3, 1.1]], [0.012, 0.022, 0.022, 0.022, 0.01], 4); q.tube([[-0.3, 1.45, 1.2], [0.5, 1.7, 1.02]], [0.02, 0.008], 4) })
  const chest = (n: string, s: readonly [number, number], ry: number) => { const y = H(s[0], s[1]) + (n === 'shrineChest' ? 0.35 : 0); single(n, s[0], y, s[1], (q) => { q.paint('#4a2f22', MAT.wood); q.box(0.86, 0.42, 0.52); q.paint('#5b3a28', MAT.wood); q.box(0.9, 0.2, 0.56, 0, 0.42, 0, 0.86); q.paint('#a98238', MAT.bronze); for (const x of [-0.3, 0.3]) q.box(0.07, 0.64, 0.6, x, 0, 0); q.box(0.16, 0.2, 0.05, 0, 0.3, 0.28) }, ry) }
  chest('shrineChest', SPOTS.shrineChest, 0); chest('grottoChest', SPOTS.grottoChest, 3.0); chest('overlookChest', SPOTS.overlookChest, -0.6)
  single('crate', SPOTS.crate[0], top(SPOTS.crate), SPOTS.crate[1], (q) => crate(q, 0, 0, 0, 0.62, 0.4))
  single('deadBell', 121, H(121, 9), 9, (q) => { q.push(0, 0.1, 0, 0.6, 0, 1.15); bell(q, 0.16, 0.3, false, '#4f5a50'); q.pop() })
  // Gathering nodes share one mesh per look.
  const looks = nodeMeshes(gl)
  for (const n of NODES) { const m = looks[n.look], y = n.look === 'lotus' || n.look === 'water' ? H(n.x, n.z) + 0.25 : H(n.x, n.z), it = R.item(m, n.x, y, n.z, trs(m4(), n.x, y, n.z, n.x * 3 + n.z)); items.push(it); live['n_' + n.id] = it }
  { const q = new Geo(), r = rng(12); q.paint('#7d8378', MAT.rock); q.at(0, 0.9, 0, () => q.blob(0.5, 1.25, 0.26, 12, (n) => 0.86 + noise(n[0] * 2.4 + 2, n[1] * 2 + 5) * 0.28, true)); q.paint([0.25, 0.75, 0.68], MAT.glow); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const y = 1.55 - i * 0.26, x = -0.1 + j * 0.2; q.push(x, y, 0.255, 0, 0, (r() - 0.5) * 0.3); q.box(0.1, 0.016, 0.02); q.box(0.016, 0.12, 0.02, (r() - 0.5) * 0.06, -0.05, 0); q.pop() } const m = mesh(gl, q); for (const s of STONES) { const y = H(s.x, s.z), it = R.item(m, s.x, y, s.z, trs(m4(), s.x, y, s.z, Math.atan2(s.x, s.z + 6))); items.push(it); live[s.id] = it } }
  onStep(0.94, 'Letting the water in'); await step()
  return { zone: 'mountain', items, batches, water: waterMeshes(gl), lamps, live }
}
const ground = (m: Mesh, x: number, z: number, s: number): Item => ({ mesh: m, model: m4(), terrain: true, x, y: m.cy, z, r: Math.hypot(s * 0.75, 45) })

function nodeMeshes(gl: GL): Record<string, Mesh> {
  const mk = (f: (g: Geo) => void) => { const g = new Geo(); f(g); return mesh(gl, g) }
  const cards = (g: Geo, n: number, w: number, h: number, cell: number, c: [string, string], wind = 0.25) => { const r = rng(9); for (let i = 0; i < n; i++) { const a = (i / n) * 3.14; g.paint(mix3(hex(c[0]), hex(c[1]), r()), MAT.leaf, wind); g.card([0, h * 0.95, 0], [Math.cos(a) * w, 0, Math.sin(a) * w], [0, h, 0], cell, [0, 1, 0]) } }
  const dots = (g: Geo, n: number, R: number, y0: number, y1: number, c: V3, s = 0.018) => { const r = rng(4); g.paint(c, MAT.glow); for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * R; g.at(Math.cos(a) * d, y0 + r() * (y1 - y0), Math.sin(a) * d, () => g.blob(s, s, s, 5)) } }
  return {
    grass: mk((g) => { cards(g, 4, 0.42, 0.34, CELL.fern, ['#8fd0a8', '#c8f0c0']); dots(g, 14, 0.3, 0.2, 0.6, [1.2, 2.2, 1.9]) }),
    reed: mk((g) => { cards(g, 5, 0.5, 0.8, CELL.reed, ['#d8d070', '#fff0a0']); dots(g, 6, 0.25, 0.6, 1.3, [1.8, 1.6, 0.7]) }),
    ore: mk((g) => { g.paint('#6f7068', MAT.rock); g.at(0, 0.25, 0, () => g.blob(0.62, 0.55, 0.55, 11, (n) => 0.8 + noise(n[0] * 3, n[1] * 3 + n[2]) * 0.4, true)); const r = rng(6); for (let i = 0; i < 9; i++) { const a = r() * 6.28; g.paint(i % 2 ? '#c8743c' : '#3f9a86', MAT.bronze); g.push(Math.cos(a) * 0.42, 0.3 + r() * 0.35, Math.sin(a) * 0.38, a, r(), r()); g.box(0.13, 0.22, 0.12, 0, -0.05, 0, 0.35); g.pop() } }),
    sap: mk((g) => { g.paint('#4a382c', MAT.bark); g.cyl(0.24, 0.2, 1.5, 9, 0, -0.2, 0); g.at(0, 1.28, 0, () => g.disc(0.2, 0.02, 1, 9)); g.paint([1.6, 0.62, 0.06], MAT.glow); for (const [x, y, s] of [[0, 0.95, 0.06], [0.05, 0.75, 0.075], [-0.04, 0.6, 0.05], [0.09, 1.08, 0.04]]) g.at(x, y, 0.22, () => g.blob(s, s * 1.5, s * 0.7, 8)); g.paint('#b0905a', MAT.wood); g.at(0.04, 0.28, 0.32, () => g.lathe([[0.1, 0], [0.14, 0.16], [0.12, 0.16], [0.09, 0.03]], 10)) }),
    lotus: mk((g) => { g.paint('#3f6a4a', MAT.matte); for (let i = 0; i < 4; i++) g.at(Math.cos(i * 1.7) * 0.42, 0.02 + i * 0.006, Math.sin(i * 1.7) * 0.42, () => g.disc(0.3, 0, 1, 14)); for (let i = 0; i < 3; i++) { const a = i * 1.05; g.paint([1.1, 1.05, 1.05], MAT.leaf, 0.03); g.card([0, 0.27, 0], [Math.cos(a) * 0.28, 0, Math.sin(a) * 0.28], [0, 0.28, 0], CELL.lotus, [0, 1, 0]) } dots(g, 10, 0.35, 0.2, 0.7, [2.4, 1.5, 1.4]) }),
    water: mk((g) => { dots(g, 26, 0.5, 0.0, 0.55, [0.7, 1.9, 2.1], 0.022) }),
    moss: mk((g) => { g.paint('#6a7070', MAT.rock); g.at(0, 0.15, 0, () => g.blob(0.6, 0.4, 0.5, 10, (n) => 0.85 + noise(n[0] * 3 + 8, n[2] * 3) * 0.3, true)); const r = rng(2); for (let i = 0; i < 16; i++) { const a = r() * 6.28, d = r() * 0.42; g.paint(mix3([0.12, 0.25, 0.42], [0.3, 0.55, 0.85], r()), MAT.glow); g.at(Math.cos(a) * d, 0.46 - d * 0.35, Math.sin(a) * d, () => g.blob(0.075, 0.045, 0.075, 6)) } }),
    web: mk((g) => { g.paint('#5a6a3a', MAT.matte); for (const s of [-1, 1]) g.tube([[s * 0.55, -0.2, 0], [s * 0.5, 1.9, 0]], [0.04, 0.03], 6); g.paint([1.6, 1.6, 1.5], MAT.leaf, 0.05); g.card([0, 1.05, 0], [0.62, 0, 0], [0, 0.62, 0], CELL.web, [0, 0.4, 1]); dots(g, 9, 0.35, 0.7, 1.4, [1.6, 1.7, 1.9], 0.013) }),
  }
}

export function buildHollow(R: Renderer): Scene {
  const gl = R.gl, items: Item[] = [], live: Record<string, Item> = {}, lamps: Light[] = []
  items.push(ground(sheet(gl, -26, -92, 30, 14, 112, 212, caveHeight, (x, z) => { const d = caveSdf(x, z); return [0.3 + noise(x * 0.16 + 9, z * 0.16) * 0.7, smooth(-5, -9, d) * 0.8 * (z < -45 ? 1 : 0), 0.45 * smooth(-0.2, -2.5, d), clamp(0.55 - d * 0.1, 0.25, 1)] }, 0), 2, -39, 130))
  const g = new Geo(), r = rng(44)
  // Roof, stalactites and stalagmites along the walls.
  const from = g.pos.length / 3; g.paint('#4a544f', MAT.rock); const n = 40, m = 76
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const x = lerp(-26, 30, i / n), z = lerp(14, -92, j / m), d = caveSdf(x, z); g.vert([x, 4.4 + clamp(-d, 0, 12) * 0.48 + noise(x * 0.35, z * 0.35) * 1.8, z], [0, -1, 0]) }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = from + j * (n + 1) + i; g.idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1) } g.flat(from)
  for (let i = 0; i < 900; i++) { const x = -26 + r() * 56, z = -90 + r() * 102, d = caveSdf(x, z); if (d > 0.3 || d < -2.2 || Math.abs(z - CAVE_DOOR.z) < 2) continue; const up = r() < 0.35, h = 0.5 + r() * 2.2; g.paint('#59635d', MAT.rock); if (up) { if (d > -0.9) g.at(x, caveHeight(x, z) - 0.1, z, () => g.lathe([[0.28, 0], [0.18, h * 0.4], [0.08, h * 0.75], [0.01, h]], 6, 1, false)) } else g.at(x, 5.0 - d * 0.4, z, () => g.lathe([[0.01, -h], [0.09, -h * 0.7], [0.2, -h * 0.25], [0.34, 0.6]], 6, 1, false)) }
  // Glowing fungi give the paths their own light.
  for (let i = 0; i < 260; i++) { const a = r() * 6.28, z = 6 - r() * 90, x = Math.cos(a) * 14 + 2, d = caveSdf(x, z); if (d > 0.2 || d < -1.6) continue; const y = caveHeight(x, z); for (let k = 0; k < 4; k++) { const px = x + (r() - 0.5) * 0.6, pz = z + (r() - 0.5) * 0.6, s = 0.05 + r() * 0.08; g.paint('#8a9a94', MAT.matte); g.cyl(0.015, 0.012, s * 2.4, 5, px, y - 0.03, pz, false); g.paint([0.15, 0.95, 0.85], MAT.glow); g.at(px, y + s * 2.2, pz, () => g.lathe([[s, 0], [s * 0.8, s * 0.45], [0, s * 0.7]], 8)) } if (lamps.length < 16 && r() < 0.5) lamps.push({ x, y: y + 0.8, z, r: 7, c: [0.10, 0.62, 0.56] }) }
  for (const [x, z] of PILLARS) { g.paint('#6d756e', MAT.stone); g.at(x, caveHeight(x, z) - 0.2, z, () => { g.box(2.3, 0.5, 2.3); g.lathe([[0.95, 0.5], [0.88, 0.7], [0.82, 9]], 12); g.paint('#8a6b34', MAT.bronze); for (const y of [1.4, 3.6]) g.at(0, y, 0, () => g.lathe([[0.9, 0], [0.98, 0.08], [0.98, 0.3], [0.9, 0.38]], 14)) }); lamps.push({ x: x * 0.8, y: 2.6, z: z * 0.99, r: 9, c: [0.95, 0.62, 0.22] }); g.paint([2.2, 1.1, 0.3], MAT.glow); g.at(x, 3.0, z, () => { for (let k = 0; k < 4; k++) { const a = k * 1.571 + 0.78; g.at(Math.cos(a) * 1.05, 0, Math.sin(a) * 1.05, () => g.lathe([[0.04, 0], [0.09, 0.1], [0, 0.3]], 7)) } }) }
  // Small mute bells hang in the warden's chamber: one for every voice.
  for (let i = 0; i < 100; i++) { const a = i * 2.39996, d = 3.5 + Math.sqrt(i / 100) * 11, x = 2 + Math.cos(a) * d, z = -64 + Math.sin(a) * d, h = 5 + r() * 2.6; g.paint('#3a322a', MAT.matte); g.cyl(0.008, 0.008, 10.5 - h, 3, x, h, z, false); g.at(x, h - 0.26, z, () => bell(g, 0.12, 0.24, false, '#5f6a58'), r() * 6) }
  g.paint('#6d756e', MAT.stone); g.at(2, caveHeight(2, -76), -77.5, () => { g.box(3, 0.7, 1.6, 0, -0.1, 0); g.box(2.2, 0.35, 1.2, 0, 0.6, 0) })
  items.push(R.item(mesh(gl, g), 0, 0, 0, undefined, { r: 999, shadow: false }))
  const single = (name: string, x: number, y: number, z: number, ry: number, f: (g: Geo) => void, o: Partial<Item> = {}) => { const q = new Geo(); f(q); const me = mesh(gl, q), it = R.item(me, x, y, z, trs(m4(), x, y, z, ry), o); items.push(it); live[name] = it }
  CHIME_STONES.forEach(([x, z], i) => { const c = hex(TONES[STONE_TONES[i]].color); single('cs' + i, x, caveHeight(x, z), z, Math.atan2(-x, -26 - z), (q) => { q.paint('#6d756e', MAT.stone); q.box(1.0, 0.3, 0.8, 0, -0.1, 0); q.paint('#5a625c', MAT.rock); q.at(0, 1.1, 0, () => q.blob(0.46, 1.05, 0.24, 12, (n) => 0.9 + noise(n[0] * 2 + i * 5, n[1] * 2) * 0.2, true)); q.paint([c[0] * 1.6, c[1] * 1.6, c[2] * 1.6], MAT.glow); toneMark(q, STONE_TONES[i], 1.25, 0.235) }); lamps.push({ x: x * 0.8, y: 1.6, z: z + 0.4, r: 4.5, c: [c[0] * 1.2, c[1] * 1.2, c[2] * 1.2] }) })
  single('caveDoor', CAVE_DOOR.x, caveHeight(CAVE_DOOR.x, CAVE_DOOR.z) - 0.4, CAVE_DOOR.z, 0.2, (q) => { q.paint('#5f7a6a', MAT.bronze); q.box(8.8, 7, 0.7); q.paint('#8a6b34', MAT.bronze); q.at(0, 2.4, 0.36, () => { q.push(0, 0, 0, 0, Math.PI / 2); for (const s of [1.7, 1.25, 0.5]) q.lathe([[s - 0.09, 0], [s - 0.06, 0.09], [s + 0.06, 0.09], [s + 0.09, 0]], 30); q.pop(); (['gong', 'shang', 'yu', 'jue', 'zhi'] as const).forEach((t, i) => { const a = Math.PI / 2 - (i / 5) * 6.283; q.push(Math.cos(a) * 1.48, Math.sin(a) * 1.48 - 0.25, 0.06, 0, 0, 0, 0.62); const c = hex(TONES[t].color); q.paint(i < 4 ? [c[0] * 0.9, c[1] * 0.9, c[2] * 0.9] : [0.03, 0.03, 0.03], MAT.glow); toneMark(q, t, 0.4, 0); q.pop() }) }) })
  single('clapper', 2, caveHeight(2, -76) + 1.0, -77.5, 0.3, (q) => { q.paint('#a98238', MAT.bronze); q.push(0, 0.15, 0, 0, 0, Math.PI / 2 - 0.12); q.lathe([[0, -0.75], [0.12, -0.7], [0.17, -0.55], [0.12, -0.4], [0.06, -0.3], [0.05, 0.6], [0.09, 0.66], [0.06, 0.74], [0, 0.76]], 14); q.pop() }, { glow: [0.25, 0.18, 0.05] })
  lamps.push({ x: 2, y: 3, z: -75, r: 10, c: [1.5, 0.95, 0.35] }, { x: 0, y: 2.5, z: 6, r: 14, c: [0.5, 0.75, 0.82] })
  return { zone: 'hollow', items, batches: [], water: [], lamps, live }
}
/** Tone marks: five simple shapes, used wherever a tone must be told apart without colour. */
export function toneMark(g: Geo, t: string, y: number, z: number, s = 0.2) {
  g.push(0, y, z, 0, 0, 0, s); const b = (x: number, yy: number, w: number, h: number, a = 0) => { g.push(x, yy, 0, 0, 0, a); g.box(w, h, 0.25, 0, -h / 2, 0); g.pop() }
  if (t === 'gong') { b(0, 0.7, 1.4, 0.18); b(0, -0.7, 1.4, 0.18); b(-0.7, 0, 0.18, 1.55); b(0.7, 0, 0.18, 1.55) } else if (t === 'shang') { b(-0.42, 0, 0.18, 1.7); b(0.42, 0, 0.18, 1.7) } else if (t === 'jue') { b(0, 0, 0.18, 1.7); b(-0.35, 0.3, 0.18, 0.9, 0.8); b(0.35, 0.3, 0.18, 0.9, -0.8) } else if (t === 'zhi') { b(-0.38, -0.1, 0.18, 1.5, -0.45); b(0.38, -0.1, 0.18, 1.5, 0.45); b(0, -0.72, 1.4, 0.18) } else for (const q of [0.5, 0, -0.5]) { b(-0.35, q, 0.75, 0.17, 0.35); b(0.35, q, 0.75, 0.17, -0.35) }
  g.pop()
}

export function buildStair(R: Renderer): Scene {
  const gl = R.gl, items: Item[] = [], lamps: Light[] = [], live: Record<string, Item> = {}
  items.push(ground(sheet(gl, -26, -116, 26, 16, 104, 264, stairHeight, (x, z) => [0, 1, clamp(0.7 - stairHeight(x, z) * 0.15, 0, 1) * 0.5, 0.9]), 0, -50, 140))
  const g = new Geo(), r = rng(70)
  for (const s of STAIR_ROOMS) { const n = Math.round(s.r * 2.2); for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, x = s.x + Math.cos(a) * (s.r - 0.35), z = s.z + Math.sin(a) * (s.r - 0.35); if (Math.abs(x) < 3.1 && ((z < s.z && s.z !== -92) || (z > s.z && s.z !== 0))) continue; g.at(x, s.y, z, () => { g.paint('#7d8a84', MAT.stone); const L = (6.283 * s.r) / n; g.box(L, 0.22, 0.42, 0, 0, 0); if (r() < 0.82) { g.box(L * 0.92, 0.55, 0.16, 0, 0.22, 0); g.box(L, 0.16, 0.34, 0, 0.77, 0) } g.box(0.3, 1.25, 0.36, L / 2, 0, 0); g.box(0.36, 0.14, 0.42, L / 2, 1.2, 0, 0.6) }, Math.PI / 2 - a) } }
  for (const [z0, z1, y0, y1] of [[-12, -28, 6, 3], [-56, -72, 3, 0]]) { for (const s of [-1, 1]) { g.paint('#7d8a84', MAT.stone); for (let i = 0; i < 9; i++) { const t = i / 8; g.box(0.5, 1.5, 2.1, s * 3.6, lerp(y0, y1, t) - 0.5, lerp(z0, z1, t)) } } }
  for (const [x, z] of STAIR_PILLARS) { const h = 5 + r() * 4, y = stairHeight(x, z); g.at(x, y, z, () => { g.paint('#83908a', MAT.stone); g.box(2.1, 0.45, 2.1); g.lathe([[0.88, 0.45], [0.8, 0.7], [0.76, h], [0.5, h + 0.2], [0, h + 0.1]], 12); g.paint('#6a7f70', MAT.bronze); g.at(0, 2.1, 0, () => g.lathe([[0.8, 0], [0.88, 0.07], [0.88, 0.3], [0.8, 0.37]], 14)) }); g.paint([0.4, 1.9, 1.7], MAT.glow); g.at(x, y + 2.75, z, () => { for (let k = 0; k < 4; k++) g.at(Math.cos(k * 1.57) * 0.86, 0, Math.sin(k * 1.57) * 0.86, () => g.lathe([[0.03, 0], [0.09, 0.1], [0, 0.32]], 6)) }); lamps.push({ x: x * 0.86, y: y + 2.8, z, r: 10, c: [0.28, 1.05, 0.95] }) }
  // Drowned roofs and broken towers out in the flood.
  for (let i = 0; i < 16; i++) { const a = r() * 6.28, d = 32 + r() * 34, x = Math.cos(a) * d, z = -50 + Math.sin(a) * d * 1.4; if (Math.abs(x) < 25 && z < 20 && z > -118) continue; g.at(x, -1.5 - r() * 2, z, () => { const w = 6 + r() * 6; g.paint('#4a5a54', MAT.stone); g.box(w * 0.7, 3, w * 0.55); g.paint('#3b444a', MAT.tile); const f = g.pos.length / 3; g.box(w, 2.6, w * 0.8, 0, 3, 0, 0.25); g.renormal(f) }, r() * 6, (r() - 0.5) * 0.3, (r() - 0.5) * 0.3) }
  g.at(0, stairHeight(0, -110) + 2.2, -108.5, () => { bell(g, 1.3, 2.3, true, '#4f6a5a') }, 0, 0.35, 0.4)
  for (const s of [-1, 1]) lantern(g, s * 2.4, 8.4, 9.8, 1.3, '#7fd0c0')
  items.push(R.item(mesh(gl, g), 0, 0, 0, undefined, { r: 999 }))
  const w = new Geo(); for (let j = 0; j <= 20; j++) for (let i = 0; i <= 20; i++) w.vert([lerp(-190, 190, i / 20), -0.75, lerp(-240, 140, j / 20)], [0, 1, 0], 0, 0, [0, 0, 0.36], 0.55)
  for (let j = 0; j < 20; j++) for (let i = 0; i < 20; i++) { const a = j * 21 + i; w.idx.push(a, a + 21, a + 1, a + 1, a + 21, a + 22) }
  return { zone: 'stair', items, batches: [], water: [mesh(gl, w)], lamps, live }
}
