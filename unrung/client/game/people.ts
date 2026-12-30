import { NPCS, NPC_IDS } from '../../shared/data/npcs.ts'
import type { Idle, NpcId } from '../../shared/data/npcs.ts'
import type { GameState } from '../../shared/rules/state.ts'
import { hourOf } from '../../shared/rules/state.ts'
import type { P2 } from '../../shared/math.ts'
import { clamp, dist2, turnToward, wrapAngle } from '../../shared/math.ts'
import { blockedAt, groundAt } from '../../shared/world/zone.ts'
import type { Zone } from '../../shared/world/zone.ts'
import { Person } from '../char/actor.ts'
import type { Outfit } from '../char/human.ts'
import { ACT_TIME } from '../char/pose.ts'
import type { Act } from '../char/pose.ts'
import type { Renderer } from '../gfx/renderer.ts'

/** Grid search over walkable ground. Runs only when someone changes post, one search a frame. */
export function findPath(zone: Zone, from: P2, to: P2, cell = 1.4, limit = 9000): P2[] | null {
  const K = (i: number, j: number) => i * 4096 + j, ox = from[0], oz = from[1], gi = Math.round((to[0] - ox) / cell), gj = Math.round((to[1] - oz) / cell)
  const seen = new Map<number, { g: number; p: number }>(), open: [number, number, number][] = [[0, 0, 0]], OFF = 2048
  seen.set(K(OFF, OFF), { g: 0, p: -1 })
  const free = (i: number, j: number) => { const x = ox + i * cell, z = oz + j * cell, y = groundAt(zone, x, z, zone.height(x, z), 0.6); return !blockedAt(zone, x, y + 0.9, z, 0.42) && !((zone.water?.(x, z) ?? -99) - y > 0.35) }
  for (let n = 0; open.length && n < limit; n++) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i
    const [, i, j] = open[bi]; open[bi] = open[open.length - 1]; open.pop()
    if (Math.abs(i - gi) <= 1 && Math.abs(j - gj) <= 1) {
      const out: P2[] = [to]; let k = K(i + OFF, j + OFF); while (k >= 0) { const c = seen.get(k)!; if (c.p >= 0) out.push([ox + (Math.floor(k / 4096) - OFF) * cell, oz + ((k % 4096) - OFF) * cell]); k = c.p }
      return out.reverse()
    }
    const me = seen.get(K(i + OFF, j + OFF))!, h0 = zone.height(ox + i * cell, oz + j * cell)
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) {
      if (!a && !b) continue
      const u = i + a, v = j + b, step = Math.hypot(a, b) * cell, rise = Math.abs(zone.height(ox + u * cell, oz + v * cell) - h0) / step
      if (rise > 0.75 || !free(u, v)) continue
      const g = me.g + step * (1 + rise * 2), k = K(u + OFF, v + OFF), was = seen.get(k)
      if (was && was.g <= g) continue
      seen.set(k, { g, p: K(i + OFF, j + OFF) }); open.push([g + Math.hypot(u - gi, v - gj) * cell, u, v])
    }
  }
  return null
}

export interface Villager { id: NpcId; p: Person; x: number; y: number; z: number; yaw: number; idle: Idle; goal: P2; face: number; path: P2[]; barkT: number; speed: number; talking: boolean }
const TOOL = { cane: 'cane', staff: 'staff' } as const

export class People {
  list: Villager[] = []
  private zone: Zone
  constructor(R: Renderer, zone: Zone, s: GameState) {
    this.zone = zone
    NPC_IDS.forEach((id, i) => {
      const d = NPCS[id], post = this.post(id, s), hammer = id === 'tuo', broom = id === 'v1'
      const look: Outfit = { ...d.look, tool: hammer ? 'hammer' : broom ? 'broom' : undefined }
      const p = new Person(R, id, look, i + 2, { tool: hammer ? 'hammer' : broom ? 'broom' : TOOL[d.look.extra as 'cane'] ?? 'none' })
      this.list.push({ id, p, x: post.at[0], y: this.floor(post.at[0], post.at[1]), z: post.at[1], yaw: post.face, idle: post.idle, goal: post.at, face: post.face, path: [], barkT: 4 + i, speed: 0, talking: false })
    })
  }
  private floor(x: number, z: number) { const h = this.zone.height(x, z); return groundAt(this.zone, x, z, h + 0.6, 0.6) }
  post(id: NpcId, s: GameState) { const d = NPCS[id], h = hourOf(s); return d.moved?.(s) ?? (h >= 6.5 && h < 19.5 ? d.day : d.night) }
  get(id: NpcId) { return this.list.find((v) => v.id === id)! }
  update(dt: number, s: GameState, me: { x: number; y: number; z: number }, near: (v: Villager) => void) {
    let searched = false
    for (const v of this.list) {
      const post = this.post(v.id, s), far = dist2(v.x, v.z, me.x, me.z)
      if ((post.at[0] !== v.goal[0] || post.at[1] !== v.goal[1]) && !v.talking && !searched) {
        const d = dist2(v.x, v.z, post.at[0], post.at[1]); v.goal = post.at; v.face = post.face; v.idle = post.idle
        // Out of sight, or a journey too long to watch: simply be there.
        if (d > 75 || far > 90 && dist2(post.at[0], post.at[1], me.x, me.z) > 60) { v.x = post.at[0]; v.z = post.at[1]; v.yaw = post.face; v.path = [] } else { searched = true; v.path = findPath(this.zone, [v.x, v.z], post.at) ?? []; if (!v.path.length) { v.x = post.at[0]; v.z = post.at[1] } }
      }
      const m = v.p.s; v.speed = 0
      if (v.path.length && !v.talking) {
        const [tx, tz] = v.path[0], d = dist2(v.x, v.z, tx, tz), sp = 1.45 * v.p.height, blocked = dist2(me.x, me.z, v.x + Math.sin(v.yaw) * 0.8, v.z + Math.cos(v.yaw) * 0.8) < 0.6
        if (d < 0.25 + (v.path.length > 1 ? 0.5 : 0)) v.path.shift()
        else if (!blocked) { v.yaw = turnToward(v.yaw, Math.atan2(tx - v.x, tz - v.z), 5 * dt); const k = Math.min(1, (sp * dt) / d); v.x += (tx - v.x) * k; v.z += (tz - v.z) * k; v.speed = sp }
      }
      if (far > 110) continue
      v.y += (this.floor(v.x, v.z) - v.y) * Math.min(1, dt * 12)
      const at = Math.atan2(me.x - v.x, me.z - v.z), home = !v.path.length
      if (v.talking) v.yaw = turnToward(v.yaw, at, 4 * dt)
      else if (home) v.yaw = turnToward(v.yaw, v.face, 3 * dt)
      // People watch you go by.
      const turn = wrapAngle(at - v.yaw), sees = far < 6 && Math.abs(turn) < 1.5
      m.look += ((sees ? clamp(turn, -1.1, 1.1) : 0) - m.look) * Math.min(1, dt * 5); m.lookUp += ((sees ? clamp((me.y + 1.6 - v.y - 1.6 * v.p.height) * -0.3, -0.3, 0.3) : 0) - m.lookUp) * Math.min(1, dt * 5)
      m.speed = v.speed; m.idle = home && !(v.talking && v.idle !== 'sit') ? v.idle : 'stand'; m.talk = v.talking
      v.barkT -= dt; if (sees && far < 4.5 && v.barkT < 0 && !v.talking) { v.barkT = 45 + Math.random() * 40; near(v) }
      v.p.update(v.x, v.y, v.z, v.yaw, far > 45 ? dt : dt)
    }
  }
}

/** Plays one-shot actions on a figure and falls back to idling. */
export class Acting {
  private left = 0
  play(p: Person, a: Act) { p.s.act = a; p.s.at = 0; this.left = ACT_TIME[a] }
  tick(p: Person, dt: number) { if (!p.s.act) return; p.s.at += dt; if ((this.left -= dt) <= 0) p.s.act = null }
  get busy() { return this.left > 0 }
  stop(p: Person) { p.s.act = null; this.left = 0 }
}
