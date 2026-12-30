import { CHIMES } from '../shared/data/chimes.ts'
import { FOES } from '../shared/data/foes.ts'
import type { FoeKind } from '../shared/data/foes.ts'
import type { ItemId } from '../shared/data/items.ts'
import { clamp, dist2 } from '../shared/math.ts'
import type { ClientMsg, FieldRow, FighterRow, FoeRow, ServerMsg, ShotRow, Snap } from '../shared/net/protocol.ts'
import { owned, HUNGER_USE } from '../shared/rules/chimes.ts'
import { breathRegen, chimePower, maxBreath, maxHp, strikePower } from '../shared/rules/cultivation.ts'
import type { GameState } from '../shared/rules/state.ts'
import { CombatSim, newFighter } from '../shared/sim/combat.ts'
import type { Fighter, SimEvent } from '../shared/sim/combat.ts'
import { blockedAt, groundAt } from '../shared/world/zone.ts'
import { STAIR_ROOMS, makeStair } from '../shared/world/zones.ts'

export interface Runner { id: number; state: GameState; send(m: ServerMsg): void }
interface Member { r: Runner; f: Fighter; here: boolean; budget: number; speed: number; armed: boolean; reviveT: number; helped: number; sent: number; pulled: number }
/** Extra distance a legitimate sprint, slope and network jitter can need. */
const TOP = 9.4, BUDGET = 5
const WAVES: FoeKind[][] = [['bristleback', 'stalker', 'bristleback'], ['veilcat', 'stalker', 'bristleback', 'veilcat'], ['hushwarden']]
const EXTRA: FoeKind[][] = [['stalker', 'bristleback', 'stalker'], ['stalker', 'veilcat', 'bristleback'], []]
const TOUGH = [1, 1.35, 1.7, 2.0], BOSS = [0.55, 0.95, 1.35, 1.7]
const r1 = (n: number) => Math.round(n * 100) / 100

/** One expedition down the Drowned Stair. Owns every position, blow and reward in it. */
export class Run {
  sim: CombatSim
  members = new Map<number, Member>()
  stage = 0
  over: { won: boolean } | null = null
  private armed = [false, false, false]
  private lostT = 0; private emptyT = 0; private age = 0; private half = false; private winT = -1
  private events: SimEvent[] = []
  private n: number
  private rand: () => number
  constructor(list: Runner[], rand: () => number = Math.random) {
    this.rand = rand; this.sim = new CombatSim(makeStair(), rand); this.n = list.length
    list.forEach((r, i) => {
      const s = r.state, x = (i - (list.length - 1) / 2) * 1.8, z = 8; s.hp = maxHp(s); s.breath = maxBreath(s)
      const f = newFighter(r.id, { maxHp: maxHp(s), hp: s.hp, maxBreath: maxBreath(s), breath: s.breath, regen: breathRegen(s), strike: strikePower(s), power: chimePower(s) }, x, this.sim.zone.height(x, z), z)
      f.yaw = Math.PI; this.sim.fighters.set(r.id, f)
      this.members.set(r.id, { r, f, here: true, budget: BUDGET, speed: 0, armed: false, reviveT: 0, helped: 0, sent: 0, pulled: 0 })
    })
  }
  private pull(m: Member) { m.pulled++; m.budget = 1; m.r.send({ t: 'pull', p: [r1(m.f.x), r1(m.f.y), r1(m.f.z)] }) }

  /** A claimed position is accepted only if this fighter could have walked there. */
  move(id: number, q: Extract<ClientMsg, { t: 'move' }>) {
    const m = this.members.get(id); if (!m || m.f.down) return
    const [x, y, z, yaw] = q.p, f = m.f, d = dist2(x, z, f.x, f.z), Z = this.sim.zone, b = Z.bounds, g = groundAt(Z, x, z, y, 0.6)
    if (d > m.budget || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1 || y > g + 3.6 || y < g - 0.8 || y - f.y > 2.2 || blockedAt(Z, x, y + 0.9, z, 0.15)) return this.pull(m)
    m.budget -= d; f.x = x; f.y = y; f.z = z; if (!f.busy) f.yaw = yaw
    f.airborne = y > g + 0.22; m.speed = clamp(q.s, 0, 12); m.armed = !!(q.b & 8)
  }
  act(id: number, q: Extract<ClientMsg, { t: 'act' }>) {
    const m = this.members.get(id); if (!m) return
    const f = m.f, s = m.r.state
    switch (q.k) {
      case 'strike': f.yaw = q.yaw; this.sim.strike(f); break
      case 'guard': this.sim.guard(f, q.on); break
      case 'dodge': if (this.sim.dodge(f, q.dx, q.dz)) m.budget += 3.8; break
      case 'revive': m.reviveT = q.on ? 0.35 : 0; break
      case 'chime': {
        const c = s.worn[q.slot], o = c && owned(s, c); if (!c || !o) return
        const why = this.sim.sound(f, c, o.level, o.satiety, q.dir, q.pitch)
        if (why === null) { o.satiety = Math.max(0, o.satiety - HUNGER_USE / 2); if (CHIMES[c].effect.type === 'step') m.budget += 7 }
      }
    }
  }
  /** Satchel changes made mid-run flow through the fighter, never around it. */
  before(id: number) { const m = this.members.get(id); if (m) { m.r.state.hp = m.f.hp; m.r.state.breath = m.f.breath } }
  after(id: number) { const m = this.members.get(id); if (m && !m.f.down) { m.f.hp = m.r.state.hp; m.f.breath = m.r.state.breath } }

  /** A dropped connection leaves the field; the place is kept for them. */
  away(id: number) { const m = this.members.get(id); if (m) { m.here = false; this.sim.fighters.delete(id); for (const e of this.sim.foes.values()) if (e.target === id) e.target = 0 } }
  back(id: number, r: Runner) {
    const m = this.members.get(id); if (!m) return
    m.r = r; m.here = true; const ally = [...this.members.values()].find((o) => o !== m && o.here && !o.f.down); if (ally) { m.f.x = ally.f.x; m.f.y = ally.f.y; m.f.z = ally.f.z }
    m.f.iframe = 2; m.f.push = null; m.budget = BUDGET; this.sim.fighters.set(id, m.f)
  }
  drop(id: number) { this.away(id); this.members.delete(id) }
  welcome(m: Member): ServerMsg { return { t: 'run', members: [...this.members.values()].map((o) => ({ id: o.r.id, name: '', robe: o.r.state.robe })), you: [m.f.x, m.f.y, m.f.z] } }

  tick(dt: number) {
    if (this.over) return
    this.age += dt
    const S = this.sim, here = [...this.members.values()].filter((m) => m.here)
    for (const m of this.members.values()) { m.budget = Math.min(BUDGET + 6, m.budget + (TOP + (m.f.push ? 10 : 0)) * dt); m.reviveT = Math.max(0, m.reviveT - dt) }
    S.update(dt)
    for (const m of here) {
      if (!m.f.down) { m.helped = 0; continue }
      const helper = here.find((o) => o !== m && !o.f.down && o.reviveT > 0 && dist2(o.f.x, o.f.z, m.f.x, m.f.z) < 2.4)
      m.helped = helper ? m.helped + dt / 2.6 : Math.max(0, m.helped - dt * 0.6)
      if (m.helped >= 1) { m.helped = 0; m.f.down = false; m.f.hp = m.f.maxHp * 0.45; m.f.iframe = 1.5; m.f.hurtT = 9; this.events.push({ e: 'mend', who: m.r.id, n: Math.round(m.f.hp) }) }
    }
    this.waves(here)
    for (const e of S.events) if (e.e === 'die') { for (const m of here) { m.r.state.tally.foes++; m.r.state.pearls += 1 } }
    this.events.push(...S.events); S.events = []
    // The company falls when nobody is left standing, and the run closes if everyone has gone.
    this.lostT = here.length && here.every((m) => m.f.down) ? this.lostT + dt : 0; this.emptyT = here.length ? 0 : this.emptyT + dt
    if (this.lostT > 2.5 || this.emptyT > 60 || this.age > 1800) this.over = { won: false }
    if (this.winT >= 0 && (this.winT += dt) > 4) this.over = { won: true }
  }
  private waves(here: Member[]) {
    if (this.stage > 2) return
    const room = STAIR_ROOMS[this.stage], S = this.sim
    if (!this.armed[this.stage]) {
      if (this.stage === 0 ? this.age < 2.5 : !here.some((m) => dist2(m.f.x, m.f.z, room.x, room.z) < room.r - 1)) return
      this.armed[this.stage] = true
      const list = [...WAVES[this.stage], ...EXTRA[this.stage].slice(0, this.n - 1)]
      list.forEach((k, i) => { const a = Math.PI + (i - (list.length - 1) / 2) * 0.55, d = k === 'hushwarden' ? 3 : room.r * 0.62; const f = S.spawn(k, room.x + Math.sin(a) * d, room.z + Math.cos(a) * d, 's' + this.stage, (k === 'hushwarden' ? BOSS : TOUGH)[this.n - 1]); f.yaw = 0 })
      return
    }
    const live = [...S.foes.values()].filter((f) => f.state !== 'dead'), boss = live.find((f) => f.kind === 'hushwarden')
    // Half-way through, the warden is not alone.
    if (boss && !this.half && boss.hp < boss.maxHp * 0.5) { this.half = true; for (let i = 0; i < this.n; i++) S.spawn('stalker', room.x + (i % 2 ? 9 : -9), room.z + 6 - i * 3, 'add', 0.8) }
    if (!live.length) {
      this.stage++
      for (const m of here) { m.r.state.pearls += 3; m.r.send({ t: 'note', text: this.stage < 3 ? 'The terrace is quiet. +3 pearls. The stair goes down.' : 'The Stair is quiet.' }); if (m.f.down) { m.f.down = false; m.f.hp = m.f.maxHp * 0.3; m.f.iframe = 1 } }
      if (this.stage === 3) this.winT = 0
    }
  }
  /** Decides and grants what each member earned. Called once, when the run closes. */
  settle(): Map<number, string[]> {
    const out = new Map<number, string[]>()
    for (const m of this.members.values()) {
      const s = m.r.state, lines: string[] = []
      if (this.over?.won && m.here) {
        const got: Partial<Record<ItemId, number>> = {}, add = (id: ItemId, n: number) => { got[id] = (got[id] ?? 0) + n }
        s.pearls += 18; add('lotus', 1); for (const id of ['horn', 'plume', 'whisker', 'silk'] as const) if (this.rand() < 0.6) add(id, 1 + Math.floor(this.rand() * 2)); if (this.rand() < 0.2) add('marrow', 1)
        lines.push('18 pearls'); for (const [k, n] of Object.entries(got) as [ItemId, number][]) { s.items[k] = Math.min(40, (s.items[k] ?? 0) + n); lines.push(`${k}:${n}`) }
        const c = (s.flags.clears = (s.flags.clears ?? 0) + 1), stage = c >= 6 ? 3 : c >= 2 ? 2 : 1
        if (stage > s.stage) { s.stage = stage; lines.push('stage:' + stage) }
      }
      s.hp = maxHp(s); s.breath = maxBreath(s); out.set(m.r.id, lines)
    }
    return out
  }
  private shared: Omit<Snap, 'cds' | 'mine'> | null = null
  snap() {
    const S = this.sim, left = [...S.foes.values()].filter((f) => f.state !== 'dead').length
    const f: FighterRow[] = [...S.fighters.values()].map((p) => { const m = this.members.get(p.id)!; return [p.id, r1(p.x), r1(p.y), r1(p.z), r1(p.yaw), r1(m.speed), (p.guard ? 1 : 0) | (p.airborne ? 2 : 0) | (p.down ? 4 : 0) | (m.armed ? 8 : 0), Math.round(p.hp), p.maxHp, r1(p.breath), p.maxBreath, Math.round(p.stamina), Math.round(p.shell), r1(m.helped)] })
    const e: FoeRow[] = [...S.foes.values()].map((q) => [q.id, q.kind, r1(q.x), r1(q.y), r1(q.z), r1(q.yaw), r1(q.vx), r1(q.vz), q.state, r1(q.t), q.move, Math.round(q.hp), Math.round(q.maxHp), r1(q.veil), r1(q.seen), q.target, r1(q.burnT), r1(q.slowT)])
    const s: ShotRow[] = S.shots.map((q) => [q.id, q.look, r1(q.x), r1(q.y), r1(q.z), r1(q.vx), r1(q.vy), r1(q.vz), q.from === 'foe' ? 0 : 1])
    const d: FieldRow[] = S.fields.map((q) => [q.id, q.kind, r1(q.x), r1(q.y), r1(q.z), q.r, r1(q.t), q.max])
    this.shared = { t: 'snap', at: Math.round(this.age * 1000), f, e, s, d, ev: this.events, stage: this.stage, left }; this.events = []
    for (const m of this.members.values()) if (m.here) m.r.send({ ...this.shared, cds: m.f.cds, mine: { muted: m.f.muted, iframe: r1(m.f.iframe) } })
  }
  get title() { return FOES.hushwarden.name }
}
