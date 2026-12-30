import { clamp } from '../math.ts'

/** A solid. Circles are upright cylinders; boxes are rotated about Y. Tops can be stood on. */
export type Collider =
  | { kind: 'circle'; x: number; z: number; r: number; y0: number; y1: number; tag?: string }
  | { kind: 'box'; x: number; z: number; hx: number; hz: number; rot: number; y0: number; y1: number; tag?: string }

export type ZoneId = 'mountain' | 'hollow' | 'stair'

export interface Zone {
  id: ZoneId
  bounds: { x0: number; x1: number; z0: number; z1: number }
  height(x: number, z: number): number
  /** Water surface, or -Infinity. */
  water?(x: number, z: number): number
  solids: SolidIndex
}

const CELL = 8

/** Uniform grid over colliders. */
export class SolidIndex {
  private cells = new Map<number, Collider[]>()
  readonly all = new Set<Collider>()

  constructor(list: Collider[] = []) { for (const c of list) this.add(c) }

  private span(c: Collider): [number, number, number, number] {
    const r = c.kind === 'circle' ? c.r : Math.hypot(c.hx, c.hz)
    return [Math.floor((c.x - r) / CELL), Math.floor((c.x + r) / CELL), Math.floor((c.z - r) / CELL), Math.floor((c.z + r) / CELL)]
  }
  private key(i: number, j: number) { return (i + 4096) * 8192 + (j + 4096) }

  add(c: Collider) {
    this.all.add(c)
    const [a, b, d, e] = this.span(c)
    for (let i = a; i <= b; i++) for (let j = d; j <= e; j++) {
      const k = this.key(i, j)
      const l = this.cells.get(k)
      if (l) l.push(c); else this.cells.set(k, [c])
    }
  }
  remove(c: Collider) {
    this.all.delete(c)
    for (const l of this.cells.values()) {
      const i = l.indexOf(c)
      if (i >= 0) l.splice(i, 1)
    }
  }
  removeTag(tag: string) { for (const c of [...this.all]) if (c.tag === tag) this.remove(c) }

  near(x: number, z: number, r: number): Collider[] {
    const out: Collider[] = []
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const l = this.cells.get(this.key(i, j))
        if (l) for (const c of l) if (!out.includes(c)) out.push(c)
      }
    return out
  }
}

/** Signed push needed to move a circle out of a collider, or null when they do not touch. */
export function pushOut(c: Collider, x: number, z: number, r: number): { nx: number; nz: number; depth: number } | null {
  if (c.kind === 'circle') {
    const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), min = c.r + r
    if (d >= min) return null
    return d < 1e-5 ? { nx: 1, nz: 0, depth: min } : { nx: dx / d, nz: dz / d, depth: min - d }
  }
  const cs = Math.cos(c.rot), sn = Math.sin(c.rot)
  const dx = x - c.x, dz = z - c.z
  // World to box space. Rotation follows the renderer: x' = x cos + z sin.
  const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs
  const qx = clamp(lx, -c.hx, c.hx), qz = clamp(lz, -c.hz, c.hz)
  let ex = lx - qx, ez = lz - qz
  const d = Math.hypot(ex, ez)
  let depth: number
  if (d > 1e-5) {
    if (d >= r) return null
    ex /= d; ez /= d; depth = r - d
  } else {
    const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz)
    if (px < pz) { ex = Math.sign(lx) || 1; ez = 0; depth = px + r } else { ex = 0; ez = Math.sign(lz) || 1; depth = pz + r }
  }
  return { nx: ex * cs + ez * sn, nz: -ex * sn + ez * cs, depth }
}

/** Highest surface at or below `feet + step`: terrain, or the top of a solid. */
export function groundAt(zone: Zone, x: number, z: number, feet: number, step = 0.5, r = 0.18): number {
  let y = zone.height(x, z)
  for (const c of zone.solids.near(x, z, r)) {
    if (c.y1 <= feet + step && c.y1 > y && pushOut(c, x, z, r)) y = c.y1
  }
  return y
}

/** True when a segment at a given height is blocked by terrain or a solid. Used by projectiles, AI sight and the camera. */
export function blockedAt(zone: Zone, x: number, y: number, z: number, r: number): boolean {
  if (y - r < zone.height(x, z)) return true
  for (const c of zone.solids.near(x, z, r)) if (y > c.y0 - r && y < c.y1 + r && pushOut(c, x, z, r)) return true
  return false
}
