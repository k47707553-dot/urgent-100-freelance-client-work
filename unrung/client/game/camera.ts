import { clamp, damp, lerp, wrapAngle } from '../../shared/math.ts'
import { pushOut } from '../../shared/world/zone.ts'
import type { Zone } from '../../shared/world/zone.ts'
import type { View } from '../gfx/renderer.ts'
import type { V3 } from '../gfx/math3.ts'

/** `drift` moves the eye steadily, in metres a second. */
export interface Shot { eye: V3; at: V3; fov?: number; ease?: number; drift?: V3 }
/** Third-person orbit camera. Pulls in ahead of walls, never through them, and eases back out. */
export class Camera {
  yaw = 0; pitch = 0.22; dist = 5; want = 5; fov = 58
  view: View = { eye: [0, 0, 0], at: [0, 0, 1], fov: 1, roll: 0 }
  private x = 0; private y = 0; private z = 0
  private shake = 0; private shakeT = 0
  shakeAmount = 0.6
  private side = 0
  private fight = 0
  /** A framed shot for dialogue and cinematics. Null returns to play. */
  shot: Shot | null = null
  private mixIn = 0
  /** Input goes quiet for this long after the player last moved the view. */
  idle = 0

  snap(x: number, y: number, z: number, yaw: number) { this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.dist = this.want; this.mixIn = 0; this.shot = null }
  /** A hard cut to a framed shot. */
  cut(s: Shot) { this.shot = this.last = s; this.mixIn = 1; this.fovNow = s.fov ?? this.fovNow }
  kick(n: number) { this.shake = Math.min(1, this.shake + n) }

  update(dt: number, p: { x: number; y: number; z: number; speed: number; sprint: boolean; sitting?: boolean }, look: { x: number; y: number; zoom: number }, zone: Zone, lock: { x: number; y: number; z: number } | null, combat: boolean) {
    this.want = clamp(this.want + look.zoom * 0.6, 2.2, 9)
    this.yaw = wrapAngle(this.yaw - look.x); this.pitch = clamp(this.pitch + look.y, -0.9, 1.25)
    this.idle = look.x || look.y ? 0 : this.idle + dt
    this.fight += ((combat ? 1 : 0) - this.fight) * damp(2.5, dt)
    if (lock) { const w = Math.atan2(lock.x - p.x, lock.z - p.z); this.yaw += wrapAngle(w - this.yaw) * damp(7, dt); this.pitch += (0.26 - this.pitch) * damp(3, dt) }
    // The focus trails a little, vertically more than sideways, which softens steps and landings.
    const k = damp(18, dt), ky = damp(10, dt), h = p.sitting ? 0.95 : 1.5
    this.x += (p.x - this.x) * k; this.z += (p.z - this.z) * k; this.y += (p.y + h - this.y) * ky
    this.y = clamp(this.y, p.y + h - 1.4, p.y + h + 1.4)
    const cp = Math.cos(this.pitch), dir: V3 = [-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp]
    this.side += ((this.fight * 0.35 + 0.28) * clamp(this.want / 5, 0.4, 1) - this.side) * damp(4, dt)
    let sx = -Math.cos(this.yaw) * this.side, sz = Math.sin(this.yaw) * this.side
    if (this.hit(zone, this.x + sx, this.y, this.z + sz, 0.25)) { sx = 0; sz = 0 }
    const fx = this.x + sx, fy = this.y, fz = this.z + sz, full = this.want * (1 + this.fight * 0.18 + (p.sprint ? 0.08 : 0))
    let free = full
    for (let d = 0.3; d <= full; d += 0.12) if (this.hit(zone, fx + dir[0] * d, fy + dir[1] * d, fz + dir[2] * d, 0.22)) { free = Math.max(0.45, d - 0.14); break }
    this.dist = free < this.dist ? free : this.dist + (free - this.dist) * damp(4.5, dt)
    const eye: V3 = [fx + dir[0] * this.dist, fy + dir[1] * this.dist, fz + dir[2] * this.dist]
    eye[1] = Math.max(eye[1], zone.height(eye[0], eye[2]) + 0.25); const w = zone.water?.(eye[0], eye[2]) ?? -Infinity; if (w > -100) eye[1] = Math.max(eye[1], w + 0.2)
    this.shake = Math.max(0, this.shake - dt * 2.4); this.shakeT += dt * 38
    const s = this.shake ** 2 * 0.13 * this.shakeAmount, V = this.view
    const at: V3 = [fx + Math.sin(this.shakeT) * s, fy + Math.sin(this.shakeT * 1.3 + 1) * s, fz + Math.cos(this.shakeT * 0.9) * s]
    this.mixIn += ((this.shot ? 1 : 0) - this.mixIn) * damp(this.shot?.ease ?? 5, dt)
    if (this.shot) { this.last = this.shot; const d = this.shot.drift; if (d) for (let i = 0; i < 3; i++) this.shot.eye[i] += d[i] * dt }
    const m = this.mixIn < 0.003 ? 0 : this.mixIn, S = this.last, fov = (this.fov + (p.sprint && p.speed > 6 ? 4 : 0)) * Math.PI / 180
    V.eye = m && S ? [lerp(eye[0], S.eye[0], m), lerp(eye[1], S.eye[1], m), lerp(eye[2], S.eye[2], m)] : eye
    V.at = m && S ? [lerp(at[0], S.at[0], m), lerp(at[1], S.at[1], m), lerp(at[2], S.at[2], m)] : at
    this.fovNow += (lerp(fov, S?.fov ?? fov, m) - this.fovNow) * damp(5, dt); V.fov = this.fovNow
  }
  private last: Shot | null = null
  private fovNow = 1
  /** True when the player model would fill the screen. */
  get close() { return this.dist < 1.15 && this.mixIn < 0.4 }
  private hit(zone: Zone, x: number, y: number, z: number, r: number): boolean {
    if (y - r < zone.height(x, z)) return true
    for (const c of zone.solids.near(x, z, r)) if ((c.kind === 'box' || c.r > 0.55) && y > c.y0 - r && y < c.y1 + r && pushOut(c, x, z, r)) return true
    return false
  }
}
