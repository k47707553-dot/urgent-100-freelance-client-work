import type { FoeKind } from '../../shared/data/foes.ts'
import type { Foe } from '../../shared/sim/combat.ts'
import type { Item, Renderer } from '../gfx/renderer.ts'
import type { Mesh } from '../gfx/gl.ts'
import { mesh } from '../gfx/gl.ts'
import { m4, mul, trs } from '../gfx/math3.ts'
import type { M4 } from '../gfx/math3.ts'
import { BeastMotion, beastMesh } from './beasts.ts'
import type { Outfit } from './human.ts'
import { human, warden } from './human.ts'
import type { MotionState } from './pose.ts'
import { HumanMotion, still } from './pose.ts'

/** Meshes are built once per look and shared. */
const cache = new WeakMap<Renderer, Map<string, Mesh>>()
function shared(R: Renderer, key: string, make: () => Mesh): Mesh {
  let m = cache.get(R); if (!m) cache.set(R, (m = new Map()))
  let v = m.get(key); if (!v) m.set(key, (v = make()))
  return v
}
const A = m4(), C = m4()

export class Person {
  item: Item
  motion: HumanMotion
  s: MotionState
  private blinkT = 1 + Math.random() * 3
  height: number
  private bulk: number
  constructor(R: Renderer, key: string, look: Outfit, seed: number, o: Partial<MotionState> = {}) {
    const m = shared(R, 'h:' + key + JSON.stringify(look), () => mesh(R.gl, human(look)))
    this.motion = new HumanMotion(seed); this.motion.stepLen = look.height; this.s = still(o); this.height = look.height; this.bulk = 1
    this.item = { mesh: m, model: m4(), bones: this.motion.sk.palette, x: 0, y: 0, z: 0, r: 1.6, blink: 0 }
  }
  relook(R: Renderer, look: Outfit) { this.item.mesh = shared(R, 'h:' + JSON.stringify(look), () => mesh(R.gl, human(look))) }
  /** `spin` tumbles the body about its middle, for rolls. */
  update(x: number, y: number, z: number, yaw: number, dt: number, spin = 0) {
    this.motion.update(this.s, dt)
    const h = this.height
    if (spin) { trs(A, x, y + 0.55 * h, z, yaw, spin, 0, h * this.bulk, h, h * this.bulk); trs(C, 0, -0.62, 0); mul(this.item.model, A, C) } else trs(this.item.model, x, y, z, yaw, 0, 0, h * this.bulk, h, h * this.bulk)
    this.item.x = x; this.item.y = y + 0.9 * h; this.item.z = z
    this.blinkT -= dt; if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 4
    this.item.blink = this.blinkT < 0.12 || this.s.idle === 'meditate' && this.s.speed < 0.1 || this.s.down ? 1 : 0
  }
}

const GIANT = 2.05
export class Creature {
  item: Item
  kind: FoeKind
  private beast: BeastMotion | null = null
  private man: HumanMotion | null = null
  private ms = still({ giant: true })
  private actT = 0; private act = ''
  model: M4 = m4()
  constructor(R: Renderer, kind: FoeKind, seed: number) {
    this.kind = kind
    if (kind === 'hushwarden') { this.man = new HumanMotion(seed); this.man.stepLen = GIANT * 0.9; this.item = { mesh: shared(R, 'warden', () => mesh(R.gl, warden())), model: this.model, bones: this.man.sk.palette, x: 0, y: 0, z: 0, r: 5 } }
    else { this.beast = new BeastMotion(kind, seed); this.item = { mesh: shared(R, kind, () => mesh(R.gl, beastMesh[kind]())), model: this.model, bones: this.beast.sk.palette, x: 0, y: 0, z: 0, r: 2 } }
  }
  update(f: Pick<Foe, 'state' | 't' | 'move' | 'vx' | 'vz' | 'veil' | 'x' | 'y' | 'z' | 'yaw' | 'burnT' | 'slowT' | 'hp'>, dt: number, flash: number) {
    const it = this.item
    if (this.man) {
      const s = this.ms; s.speed = Math.hypot(f.vx, f.vz); s.down = f.state === 'dead'
      const act = f.state === 'windup' || f.state === 'act' ? f.move : ''
      if (act !== this.act || (f.state === 'windup' && this.actT > 1.2)) { this.act = act; this.actT = 0 }
      // Wind-ups last different times; hold the raised pose until the blow itself.
      this.actT = f.state === 'windup' ? Math.min(this.actT + dt * 0.55, 0.42) : f.state === 'act' ? Math.max(this.actT, 0.44) + dt : this.actT + dt
      s.act = act === 'sweep' ? 'mace1' : act === 'slam' ? 'mace2' : act === 'rush' ? 'macerush' : act === 'hush' ? 'machush' : null; s.at = this.actT
      if (f.state === 'stagger') { s.act = 'hit'; s.at = 0.16 }
      this.man.update(s, dt); trs(this.model, f.x, f.y, f.z, f.yaw, 0, 0, GIANT)
      it.x = f.x; it.y = f.y + 1.8; it.z = f.z
    } else { this.beast!.update(f, dt); const k = this.kind === 'bristleback' ? 1.12 : 1.05; trs(this.model, f.x, f.y, f.z, f.yaw, 0, 0, k); it.x = f.x; it.y = f.y + 0.8; it.z = f.z }
    it.ghost = this.kind === 'veilcat' ? f.veil * 0.8 : f.state === 'dead' ? Math.max(0, Math.min(1, (-f.t - 2.4) / 1.4)) : 0
    if (this.kind === 'veilcat' && f.state === 'dead') it.ghost = Math.max(0, Math.min(1, (-f.t - 2.4) / 1.4))
    const burn = f.burnT > 0 ? 0.6 : 0, slow = f.slowT > 0 ? 0.4 : 0
    it.glow = [flash * 2.4 + burn * 1.4, flash * 2.0 + burn * 0.4 + slow * 0.6, flash * 1.5 + slow]
  }
}
