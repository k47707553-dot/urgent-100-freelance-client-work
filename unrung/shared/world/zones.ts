import { clamp, fbm, noise, rng, smooth } from '../math.ts'
import { BRIDGE, BUILDINGS, FLATS, HALF, SPOTS, STREAM } from './layout.ts'
import type { Building } from './layout.ts'
import { mountainHeight, pathAt, slopeAt, waterAt } from './terrain.ts'
import { SolidIndex } from './zone.ts'
import type { Collider, Zone } from './zone.ts'

export type PlantKind = 'maple' | 'ginkgo' | 'pine' | 'bamboo' | 'rock' | 'bush' | 'fern' | 'reed'
export interface Plant { kind: PlantKind; x: number; y: number; z: number; s: number; yaw: number; v: number }

const local = (b: Building, lx: number, lz: number): [number, number] => {
  const c = Math.cos(b.rot), s = Math.sin(b.rot)
  return [b.x + lx * c + lz * s, b.z - lx * s + lz * c]
}

/** Colliders for a building. Kept beside the layout so server, tests and client agree. */
export function buildingSolids(b: Building): Collider[] {
  const y = mountainHeight(b.x, b.z)
  const box = (lx: number, lz: number, hx: number, hz: number, y0: number, y1: number): Collider => {
    const [x, z] = local(b, lx, lz)
    return { kind: 'box', x, z, hx, hz, rot: b.rot, y0, y1 }
  }
  const post = (lx: number, lz: number, r: number, h: number): Collider => {
    const [x, z] = local(b, lx, lz)
    return { kind: 'circle', x, z, r, y0: y - 1, y1: y + h }
  }
  const hw = b.w / 2, hd = b.d / 2
  const plinth = box(0, 0, hw + 0.7, hd + 0.7, y - 2, y + 0.4)
  switch (b.kind) {
    case 'house': case 'hall':
      return [plinth, box(0, 0, hw, hd, y - 1, y + b.h + 1.5)]
    case 'foundry':
      return [plinth, box(0, -hd + 0.15, hw, 0.15, y, y + b.h), box(-hw + 0.15, 0, 0.15, hd, y, y + b.h), box(hw - 0.15, 0, 0.15, hd, y, y + b.h),
        post(-hw / 3, hd - 0.2, 0.2, b.h), post(hw / 3, hd - 0.2, 0.2, b.h),
        box(-2.6, -1.7, 1.5, 1.3, y, y + 3), box(0.9, 0.2, 0.6, 0.35, y, y + 1.15)]
    case 'pavilion':
      return [plinth, ...[-1, 1].flatMap((i) => [-1, 1].map((j) => post(i * (hw - 0.4), j * (hd - 0.4), 0.3, b.h)))]
    case 'stall':
      return [box(0, 0.35, hw - 0.2, 0.45, y - 0.5, y + 1), ...[-1, 1].flatMap((i) => [-1, 1].map((j) => post(i * hw, j * hd, 0.1, b.h)))]
    case 'gate':
      return [post(-hw + 0.3, 0, 0.42, b.h), post(hw - 0.3, 0, 0.42, b.h)]
    case 'pagoda':
      return [plinth, ...[0, 1, 2, 3, 4, 5].map((i) => post(Math.cos(i * Math.PI / 3) * (hw - 0.4), Math.sin(i * Math.PI / 3) * (hw - 0.4), 0.24, b.h))]
    case 'shrine':
      return [box(0, 0, hw, hd, y - 1, y + 0.35), box(0, -hd * 0.3, hw * 0.55, hd * 0.45, y, y + b.h)]
  }
}

function clearOfBuildings(x: number, z: number, m: number) {
  for (const b of BUILDINGS) if (Math.hypot(x - b.x, z - b.z) < Math.hypot(b.w, b.d) / 2 + m) return false
  for (const s of Object.values(SPOTS)) if (Math.hypot(x - s[0], z - s[1]) < 2.6) return false
  return true
}

let plants: Plant[] | null = null
/** Every tree, stalk and boulder: deterministic, so collision and rendering share one list. */
export function mountainPlants(): Plant[] {
  if (plants) return plants
  const r = rng(90210)
  const out: Plant[] = []
  const put = (kind: PlantKind, x: number, z: number, s: number) => out.push({ kind, x, z, y: mountainHeight(x, z), s, yaw: r() * 6.283, v: r() })
  const far = (x: number, z: number, d: number, kinds?: PlantKind[]) => {
    for (let i = out.length - 1; i >= 0; i--) {
      const p = out[i]
      if ((!kinds || kinds.includes(p.kind)) && Math.abs(p.x - x) < d && Math.abs(p.z - z) < d) return false
    }
    return true
  }
  const trees: PlantKind[] = ['maple', 'ginkgo', 'pine', 'rock']
  // Hand-placed trees that frame the village and landmarks.
  for (const [k, x, z, s] of [
    ['ginkgo', 13, -14, 1.5], ['maple', -13, 9, 1.15], ['maple', 34, 26, 1.2], ['maple', -36, -12, 1.25], ['pine', 14, -60, 1.2], ['pine', -14, -60, 1.1],
    ['maple', -9, 48, 1.2], ['maple', 11, 49, 1.05], ['ginkgo', -58, -84, 1.2], ['maple', -46, -66, 1.0], ['pine', 66, -136, 1.3], ['maple', 51, -150, 1.1],
    ['maple', 143, -74, 1.2], ['maple', 158, -73, 1.25], ['ginkgo', 52, 128, 1.2], ['maple', -90, -128, 1.3], ['maple', -84, -118, 1.0], ['pine', -160, 28, 1.3], ['pine', -158, 4, 1.2],
    ['maple', -112, 86, 1.1], ['ginkgo', -20, -68, 1.25], ['maple', 21, -70, 1.15],
  ] as const) put(k, x, z, s)

  for (let i = 0; i < 9000 && out.length < 900; i++) {
    const x = (r() - 0.5) * (WORLD_IN * 2), z = (r() - 0.5) * (WORLD_IN * 2)
    const n = slopeAt(x, z)
    if (n < 0.72 || pathAt(x, z) > 0.05 || !clearOfBuildings(x, z, 2.5) || waterAt(x, z) > mountainHeight(x, z) - 0.4) continue
    if (FLATS.some((f) => Math.hypot(x - f.x, z - f.z) < f.r)) continue
    if (Math.hypot(x - 104, z - 8) < 44) continue
    if (fbm(x * 0.02 + 50, z * 0.02, 3) < 0.44 || !far(x, z, 4.6, trees)) continue
    const alt = mountainHeight(x, z), k = noise(x * 0.025 + 7, z * 0.025)
    put(alt > 44 || k > 0.68 ? 'pine' : k < 0.24 ? 'ginkgo' : 'maple', x, z, 0.75 + r() * 0.65)
  }
  // Bamboo grove in drifts, with a clearing.
  for (let i = 0; i < 5200; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 46
    const x = 108 + Math.cos(a) * d * 1.05, z = 6 + Math.sin(a) * d
    if (Math.hypot(x - 118, z - 6) < 12 || pathAt(x, z) > 0.02 || slopeAt(x, z) < 0.7 || !clearOfBuildings(x, z, 2)) continue
    if (noise(x * 0.13, z * 0.13) < 0.42 || !far(x, z, 1.15)) continue
    put('bamboo', x, z, 0.8 + r() * 0.5)
  }
  for (let i = 0; i < 2600; i++) {
    const x = (r() - 0.5) * WORLD_IN * 2, z = (r() - 0.5) * WORLD_IN * 2, n = slopeAt(x, z)
    if (pathAt(x, z) > 0.03 || !clearOfBuildings(x, z, 1.5) || FLATS.some((f) => Math.hypot(x - f.x, z - f.z) < f.r - 1)) continue
    const wet = waterAt(x, z) > -100, q = r()
    if (wet) { if (q < 0.5 && far(x, z, 1.5)) put(q < 0.3 ? 'rock' : 'reed', x, z, 0.5 + r() * 0.8); continue }
    if (n < 0.8 ? q < 0.5 : q < 0.1) { if (far(x, z, 3.2, trees)) put('rock', x, z, 0.6 + r() * r() * 2.6) }
    else if (q < 0.55) put('bush', x, z, 0.7 + r() * 0.7)
    else put('fern', x, z, 0.7 + r() * 0.6)
  }
  // Boulders that line the stream and the foot of the falls.
  for (let i = 0; i < 60; i++) {
    const s = STREAM[1 + Math.floor(r() * (STREAM.length - 2))], a = r() * 6.28
    const x = s[0] + Math.cos(a) * (4 + r() * 3), z = s[1] + Math.sin(a) * (4 + r() * 8)
    if (pathAt(x, z) < 0.05 && Math.hypot(x - BRIDGE.x, z - BRIDGE.z) > 6) put('rock', x, z, 0.5 + r() * 0.9)
  }
  // Boulders bed into a slope, and none hang on a cliff face.
  for (const p of out) if (p.kind === 'rock') { const n = slopeAt(p.x, p.z); p.y -= Math.min(0.85, (Math.sqrt(Math.max(0, 1 - n * n)) / Math.max(n, 0.2)) * 0.55) * p.s }
  return (plants = out.filter((p) => p.kind !== 'rock' || slopeAt(p.x, p.z) > 0.58))
}
const WORLD_IN = HALF - 14

export function plantSolid(p: Plant): Collider | null {
  const c = (r: number, h: number): Collider => ({ kind: 'circle', x: p.x, z: p.z, r: r * p.s, y0: p.y - 1, y1: p.y + h * p.s })
  switch (p.kind) {
    case 'maple': return c(0.34, 6)
    case 'ginkgo': return c(0.4, 8)
    case 'pine': return c(0.36, 8)
    case 'bamboo': return c(0.09, 9)
    case 'rock': return p.s > 0.75 ? c(0.82, 0.72) : null
    default: return null
  }
}

export function makeMountain(): Zone {
  const solids: Collider[] = BUILDINGS.flatMap(buildingSolids)
  for (const p of mountainPlants()) { const s = plantSolid(p); if (s) solids.push(s) }
  const b = BRIDGE
  solids.push({ kind: 'box', x: b.x, z: b.z, hx: b.len / 2, hz: b.w / 2, rot: b.rot, y0: b.y - 0.5, y1: b.y })
  for (const s of [-1, 1]) solids.push({ kind: 'box', x: b.x + Math.sin(b.rot) * s * b.w / 2, z: b.z + s * b.w / 2, hx: b.len / 2 - 0.3, hz: 0.1, rot: b.rot, y0: b.y - 0.3, y1: b.y + 1 })
  // The cracked rock that Stonevoice opens, and the walls of its alcove.
  solids.push({ kind: 'circle', x: 126, z: 96.5, r: 1.7, y0: 0, y1: 22, tag: 'cracked' })
  for (const [x, z, r] of [[122.6, 97.5, 2.2], [129.8, 97.5, 2.2], [121.8, 101.6, 2.6], [131.6, 101.6, 2.6], [126.6, 105.6, 3.4]]) solids.push({ kind: 'circle', x, z, r, y0: 0, y1: 24 })
  for (const s of ['brazier1', 'brazier2', 'brazier3'] as const) solids.push({ kind: 'circle', x: SPOTS[s][0], z: SPOTS[s][1], r: 0.4, y0: 0, y1: 40 })
  for (const s of ['drillA', 'drillB', 'drillC'] as const) solids.push({ kind: 'circle', x: SPOTS[s][0], z: SPOTS[s][1], r: 0.28, y0: 0, y1: 26 })
  for (const [x, z, r] of [[-116.5, -128, 2.4], [-107.5, -130.5, 2.4]]) solids.push({ kind: 'circle', x, z, r, y0: 0, y1: 40 })
  const e = HALF - 12
  return { id: 'mountain', bounds: { x0: -e, x1: e, z0: -e, z1: e }, height: mountainHeight, water: waterAt, solids: new SolidIndex(solids) }
}

// ---- The hollow behind the falls ---------------------------------------------------------------
/** Rooms joined by passages: signed distance to open floor, negative inside. */
export const CAVE_ROOMS: readonly (readonly [number, number, number])[] = [[0, 0, 7], [0, -26, 9], [2, -64, 17]]
const CAVE_HALLS: readonly (readonly [number, number, number, number, number])[] = [[0, 0, -3, -14, 3], [-3, -14, 0, -26, 3.2], [0, -26, 4, -44, 3], [4, -44, 2, -64, 3.4]]
export const CAVE_DOOR = { x: 2.6, z: -37.5 }
export function caveSdf(x: number, z: number): number {
  let d = 1e9
  for (const [cx, cz, r] of CAVE_ROOMS) d = Math.min(d, Math.hypot(x - cx, z - cz) - r)
  for (const [ax, az, bx, bz, w] of CAVE_HALLS) {
    const dx = bx - ax, dz = bz - az, f = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
    d = Math.min(d, Math.hypot(x - ax - dx * f, z - az - dz * f) - w)
  }
  return d + (noise(x * 0.4, z * 0.4) - 0.5) * 1.4
}
const caveFloor = (x: number, z: number) => -z * -0.05 + (fbm(x * 0.2, z * 0.2, 3) - 0.5) * 0.5
export function caveHeight(x: number, z: number): number {
  return caveFloor(x, z) + smooth(0, 1.6, caveSdf(x, z)) * 9
}
export const CHIME_STONES: readonly (readonly [number, number])[] = [[-5.2, -23], [-2.6, -31], [3.6, -32], [6.2, -24]]
export const PILLARS: readonly (readonly [number, number])[] = [[-7, -56], [11, -57], [-8, -71], [12, -72]]
export function makeHollow(): Zone {
  const solids: Collider[] = []
  for (const [x, z] of CHIME_STONES) solids.push({ kind: 'circle', x, z, r: 0.5, y0: -9, y1: 3 })
  for (const [x, z] of PILLARS) solids.push({ kind: 'circle', x, z, r: 1.1, y0: -9, y1: 9 })
  solids.push({ kind: 'box', x: CAVE_DOOR.x, z: CAVE_DOOR.z, hx: 4.4, hz: 0.5, rot: 0.2, y0: -9, y1: 9, tag: 'caveDoor' })
  return { id: 'hollow', bounds: { x0: -24, x1: 28, z0: -88, z1: 12 }, height: caveHeight, solids: new SolidIndex(solids) }
}

// ---- The Drowned Stair: co-op expedition -------------------------------------------------------
/** Three round terraces descending into a flooded ruin. */
export const STAIR_ROOMS: readonly { x: number; z: number; r: number; y: number }[] = [{ x: 0, z: 0, r: 13, y: 6 }, { x: 0, z: -42, r: 15, y: 3 }, { x: 0, z: -92, r: 21, y: 0 }]
export function stairHeight(x: number, z: number): number {
  let d = 1e9
  for (const s of STAIR_ROOMS) d = Math.min(d, Math.hypot(x - s.x, z - s.z) - s.r)
  if (z < 0 && z > -92) d = Math.min(d, Math.abs(x) - 3.4)
  const flat = z > -11 ? 6 : z > -29 ? 6 - 3 * smooth(-12, -28, z) : z > -55 ? 3 : z > -73 ? 3 - 3 * smooth(-56, -72, z) : 0
  return flat - smooth(0, 1.2, d) * (4 + flat)
}
export const STAIR_PILLARS: readonly (readonly [number, number])[] = [[-8, -36], [8, -36], [-8, -49], [8, -49], [-12, -82], [12, -82], [-12, -102], [12, -102]]
export function makeStair(): Zone {
  const solids: Collider[] = STAIR_PILLARS.map(([x, z]) => ({ kind: 'circle', x, z, r: 0.95, y0: -5, y1: 12 }))
  // Balustrades keep feet out of the water: rings of short walls with gaps at the stairs.
  for (const s of STAIR_ROOMS) {
    const n = Math.round(s.r * 2.2)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, x = s.x + Math.cos(a) * (s.r - 0.35), z = s.z + Math.sin(a) * (s.r - 0.35)
      const opensN = z < s.z && s.z !== -92, opensS = z > s.z && s.z !== 0
      if (Math.abs(x) < 3.1 && (opensN || opensS)) continue
      solids.push({ kind: 'box', x, z, hx: (Math.PI * s.r) / n + 0.1, hz: 0.25, rot: Math.PI / 2 - a, y0: s.y - 3, y1: s.y + 3.2 })
    }
  }
  for (const [z0, z1] of [[-12, -28], [-56, -72]]) for (const sx of [-1, 1]) solids.push({ kind: 'box', x: sx * 3.6, z: (z0 + z1) / 2, hx: 0.4, hz: (z0 - z1) / 2 + 1.9, rot: 0, y0: -4, y1: 9 })
  return { id: 'stair', bounds: { x0: -24, x1: 24, z0: -114, z1: 14 }, height: stairHeight, solids: new SolidIndex(solids) }
}
export const makeZone = (id: Zone['id']): Zone => (id === 'mountain' ? makeMountain() : id === 'hollow' ? makeHollow() : makeStair())
