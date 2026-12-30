import { clamp, damp, turnToward } from '../math.ts'
import { groundAt, pushOut } from '../world/zone.ts'
import type { Zone } from '../world/zone.ts'

/** Kinematic capsule: responsive acceleration, real gravity, slopes, steps, sliding along walls. */
export const BODY_R = 0.34, BODY_H = 1.7
export const SPEED = { walk: 2.1, run: 4.9, sprint: 7.4, guard: 1.9, wade: 2.6 }
const GRAVITY = 23, JUMP = 7.7, STEP_UP = 0.5, MIN_SLOPE = 0.6
const SWIM = 1.15

export interface Mover {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number
  grounded: boolean; air: number; coyote: number; buffer: number; sliding: boolean; wade: number
  /** Speed of the last landing, for the landing pose and sound. Cleared by the reader. */
  landed: number; jumped: boolean
}
export interface MoveInput {
  /** Desired direction in the world, length 0..1. */
  mx: number; mz: number; sprint: boolean; jump: boolean; guard: boolean
  /** Overrides steering for dodges, steps and knock-back. */
  push?: { x: number; z: number } | null
  face?: number | null
  speedMul?: number; jumpMul?: number; locked?: boolean
}
export const newMover = (x: number, y: number, z: number, yaw = 0): Mover => ({ x, y, z, vx: 0, vy: 0, vz: 0, yaw, grounded: true, air: 0, coyote: 0, buffer: 0, sliding: false, wade: 0, landed: 0, jumped: false })

export function move(m: Mover, i: MoveInput, zone: Zone, dt: number) {
  let left = Math.min(dt, 0.1)
  while (left > 1e-5) { const h = Math.min(left, 1 / 60); step(m, i, zone, h); left -= h; i.jump = false }
}

function step(m: Mover, i: MoveInput, zone: Zone, dt: number) {
  const len = Math.hypot(i.mx, i.mz), amt = i.locked ? 0 : Math.min(1, len)
  const top = (i.guard ? SPEED.guard : i.sprint && amt > 0.5 ? SPEED.sprint : amt < 0.55 ? SPEED.walk * (amt / 0.55) : SPEED.run) * (i.speedMul ?? 1)
  const max = m.wade > 0.25 ? Math.min(top, SPEED.wade + (1 - clamp(m.wade, 0, 1)) * 2) : top
  const wx = len > 0.01 ? (i.mx / len) * max * (amt > 0 ? 1 : 0) : 0, wz = len > 0.01 ? (i.mz / len) * max * (amt > 0 ? 1 : 0) : 0

  if (i.push) { m.vx = i.push.x; m.vz = i.push.z }
  else if (!m.sliding) {
    // Accelerate toward the wanted velocity: brisk on the ground, limited in the air.
    const dx = wx - m.vx, dz = wz - m.vz, d = Math.hypot(dx, dz)
    const braking = wx * m.vx + wz * m.vz < 0 || amt === 0
    const rate = (m.grounded ? (braking ? 38 : 26) : amt === 0 ? 3 : 11) * dt
    if (d > 1e-6) { const k = Math.min(1, rate / d); m.vx += dx * k; m.vz += dz * k }
  }
  const want = i.face ?? (amt > 0.05 ? Math.atan2(i.mx, i.mz) : null)
  if (want !== null && !i.push) m.yaw = turnToward(m.yaw, want, (m.grounded ? 12 : 5) * dt)

  if (i.jump) m.buffer = 0.13
  m.buffer = Math.max(0, m.buffer - dt)
  m.coyote = m.grounded && !m.sliding ? 0.1 : Math.max(0, m.coyote - dt)
  if (m.buffer > 0 && m.coyote > 0 && !i.locked) {
    m.vy = JUMP * (i.jumpMul ?? 1) * (m.wade > 0.7 ? 0.75 : 1)
    m.grounded = false; m.coyote = 0; m.buffer = 0; m.jumped = true
  }
  if (!m.grounded) m.vy = Math.max(-32, m.vy - GRAVITY * dt)

  let nx = m.x + m.vx * dt, nz = m.z + m.vz * dt
  const b = zone.bounds
  nx = clamp(nx, b.x0, b.x1); nz = clamp(nz, b.z0, b.z1)

  // Walls: push the circle out and remove the velocity that points into the surface.
  for (let pass = 0; pass < 3; pass++) {
    let hit = false
    for (const c of zone.solids.near(nx, nz, BODY_R)) {
      if (c.y1 <= m.y + STEP_UP || c.y0 >= m.y + BODY_H) continue
      const p = pushOut(c, nx, nz, BODY_R)
      if (!p) continue
      hit = true
      nx += p.nx * p.depth; nz += p.nz * p.depth
      const into = m.vx * p.nx + m.vz * p.nz
      if (into < 0) { m.vx -= p.nx * into; m.vz -= p.nz * into }
    }
    if (!hit) break
  }

  // Terrain steeper than a person can climb behaves like a wall going up and a slide going down.
  const e = 0.35, h0 = zone.height(nx, nz)
  const gx = (zone.height(nx + e, nz) - zone.height(nx - e, nz)) / (2 * e), gz = (zone.height(nx, nz + e) - zone.height(nx, nz - e)) / (2 * e)
  const up = 1 / Math.sqrt(1 + gx * gx + gz * gz)
  const g = Math.hypot(gx, gz)
  let ground = groundAt(zone, nx, nz, m.y, STEP_UP, 0.2)
  const onTerrain = ground <= h0 + 0.02
  m.sliding = false
  if (up < MIN_SLOPE && onTerrain && m.y < h0 + 0.3) {
    const ux = gx / g, uz = gz / g, climb = m.vx * ux + m.vz * uz
    if (climb > 0) {
      m.vx -= ux * climb; m.vz -= uz * climb
      nx = m.x + m.vx * dt; nz = m.z + m.vz * dt
      if (zone.height(nx, nz) > m.y + 0.35) { nx = m.x; nz = m.z }
      ground = groundAt(zone, nx, nz, m.y, STEP_UP, 0.2)
    }
    if (m.grounded && !i.push) {
      m.sliding = true
      const k = damp(3, dt), s = 6.5
      m.vx += (-ux * s - m.vx) * k; m.vz += (-uz * s - m.vz) * k
    }
  }
  // Last word: a boulder or a slope on the border must not nudge anyone past it.
  m.x = clamp(nx, b.x0, b.x1); m.z = clamp(nz, b.z0, b.z1)

  const surf = zone.water ? zone.water(nx, nz) : -Infinity
  // Deep water carries the swimmer at chest height.
  if (surf - ground > SWIM) ground = surf - SWIM
  const ny = m.y + (m.grounded ? 0 : m.vy * dt)
  if (m.grounded) {
    if (ground >= m.y - 0.45) m.y += (ground - m.y) * (ground > m.y ? damp(26, dt) : damp(34, dt))
    else { m.grounded = false; m.vy = 0; m.y = ny }
    if (m.y < ground - 0.3) m.y = ground - 0.3
  } else if (ny <= ground && m.vy <= 0) {
    m.landed = -m.vy; m.vy = 0; m.y = ground; m.grounded = true; m.air = 0
  } else {
    m.y = ny; m.air += dt
    if (m.y < ground) m.y = ground
  }
  m.wade = clamp(surf - m.y, 0, 2)
}
