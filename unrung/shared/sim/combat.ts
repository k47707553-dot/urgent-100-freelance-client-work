import { damp, dist2, turnToward, wrapAngle } from '../math.ts'
import type { Rng } from '../math.ts'
import { CHIMES, NEXT_TONE } from '../data/chimes.ts'
import type { ChimeId, Tone } from '../data/chimes.ts'
import { FOES } from '../data/foes.ts'
import type { FoeKind } from '../data/foes.ts'
import { blockedAt, groundAt, pushOut } from '../world/zone.ts'
import type { Zone } from '../world/zone.ts'
import { hungerPower, levelPower } from '../rules/chimes.ts'

/** One simulation for solo play and for the server. Rendering and sound listen to `events`. */
export interface Fighter {
  id: number; x: number; y: number; z: number; yaw: number; airborne: boolean
  hp: number; maxHp: number; breath: number; maxBreath: number; regen: number; stamina: number
  strike: number; power: number
  shell: number; shellT: number; guard: boolean; guardT: number; iframe: number
  combo: number; comboT: number; strikeCd: number; busy: number
  lastTone: Tone | null; lastToneT: number; lastChime: ChimeId | null; cds: Partial<Record<ChimeId, number>>
  muted: boolean; hurtT: number; down: boolean; push: { x: number; z: number; t: number } | null
}
export type FoeState = 'idle' | 'approach' | 'circle' | 'windup' | 'act' | 'recover' | 'stagger' | 'flee' | 'home' | 'dead'
export interface Foe {
  id: number; kind: FoeKind; den: string; x: number; y: number; z: number; yaw: number; hx: number; hz: number
  hp: number; maxHp: number; state: FoeState; t: number; move: string; dir: number; vx: number; vz: number
  poise: number; target: number; burn: number; burnT: number; slow: number; slowT: number; seen: number; veil: number; cool: number; hitIds: number[]; firm: number; phase: number; combo: number
}
export interface Shot { id: number; from: 'foe' | 'player'; owner: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; dmg: number; burn: number; t: number; look: 'ember' | 'dart' }
export interface Zoned { id: number; kind: 'heal' | 'hush' | 'ring'; x: number; y: number; z: number; r: number; t: number; max: number; power: number; hit: number[] }
export type SimEvent =
  | { e: 'swing'; who: number; n: number; beat: boolean } | { e: 'chime'; who: number; chime: ChimeId; tone: Tone; harmony: boolean; power: number; x: number; y: number; z: number; yaw: number; pitch: number }
  | { e: 'hit'; foe: number; dmg: number; x: number; y: number; z: number; heavy: boolean; by: number; crit: boolean } | { e: 'hurt'; who: number; dmg: number; x: number; y: number; z: number; how: 'hit' | 'block' | 'parry' | 'shell' }
  | { e: 'die'; foe: number; kind: FoeKind; den: string; x: number; y: number; z: number; by: number } | { e: 'down'; who: number }
  | { e: 'tell'; foe: number; move: string } | { e: 'act'; foe: number; move: string } | { e: 'stun'; foe: number; x: number; y: number; z: number }
  | { e: 'burst'; look: 'ember' | 'dart'; x: number; y: number; z: number } | { e: 'ring'; x: number; y: number; z: number } | { e: 'hush'; x: number; y: number; z: number } | { e: 'aggro'; foe: number }
  | { e: 'mend'; who: number; n: number } | { e: 'phase'; foe: number }

export interface FighterSetup { maxHp: number; hp: number; maxBreath: number; breath: number; regen: number; strike: number; power: number }
export const newFighter = (id: number, s: FighterSetup, x = 0, y = 0, z = 0): Fighter => ({
  id, x, y, z, yaw: 0, airborne: false, ...s, stamina: 100, shell: 0, shellT: 0, guard: false, guardT: 9, iframe: 0, combo: 0, comboT: 9, strikeCd: 0, busy: 0,
  lastTone: null, lastToneT: 9, lastChime: null, cds: {}, muted: false, hurtT: 9, down: false, push: null,
})
export const HARMONY_WINDOW = 4, PARRY = 0.2, STRIKE_GAP = 0.42
const BEAT = [0.42, 0.62] as const

export class CombatSim {
  zone: Zone
  rand: Rng
  fighters = new Map<number, Fighter>()
  foes = new Map<number, Foe>()
  shots: Shot[] = []
  fields: Zoned[] = []
  events: SimEvent[] = []
  private nextId = 1
  /** Counts for achievements and quests. */
  harmonies = 0
  parries = 0

  constructor(zone: Zone, rand: Rng) { this.zone = zone; this.rand = rand }

  spawn(kind: FoeKind, x: number, z: number, den = '', hpMul = 1): Foe {
    const d = FOES[kind]
    const f: Foe = {
      id: this.nextId++, kind, den, x, z, y: this.zone.height(x, z), yaw: this.rand() * 6.28, hx: x, hz: z, hp: d.hp * hpMul, maxHp: d.hp * hpMul, state: 'idle', t: this.rand() * 3, move: '', dir: this.rand() < 0.5 ? -1 : 1,
      vx: 0, vz: 0, poise: 0, target: 0, burn: 0, burnT: 0, slow: 1, slowT: 0, seen: 0, veil: kind === 'veilcat' ? 1 : 0, cool: 1, hitIds: [], firm: 0, phase: 1, combo: 0,
    }
    this.foes.set(f.id, f)
    return f
  }
  inCombat(id: number) { for (const f of this.foes.values()) if (f.target === id && f.state !== 'home' && f.state !== 'idle' && f.state !== 'dead') return true; return false }

  // ---- Player actions ------------------------------------------------------------------------------
  strike(p: Fighter): boolean {
    if (p.down || p.strikeCd > 0 || p.busy > 0.05 || p.stamina < 6) return false
    // Landing each blow inside the beat after the last one is worth breath.
    const beat = p.combo > 0 && p.comboT >= BEAT[0] && p.comboT <= BEAT[1]
    p.combo = p.comboT < 1.0 && p.combo < 3 ? p.combo + 1 : 1
    p.comboT = 0; p.strikeCd = p.combo === 3 ? 0.68 : STRIKE_GAP; p.stamina -= 6; p.guard = false
    this.events.push({ e: 'swing', who: p.id, n: p.combo, beat })
    const third = p.combo === 3, dmg = p.strike * (third ? 1.7 : 1) * (beat ? 1.25 : 1)
    const hits = this.hitCone(p, third ? 2.9 : 2.5, third ? 1.35 : 1.0, dmg, third ? 26 : 12, third)
    if (hits) this.breathe(p, (third ? 4 : 1) + (beat ? 1.5 : 0))
    return true
  }
  private breathe(p: Fighter, n: number) { p.breath = Math.min(p.maxBreath, p.breath + n) }

  guard(p: Fighter, on: boolean) {
    if (p.down) on = false
    if (on && !p.guard && p.busy <= 0.05) { p.guard = true; p.guardT = 0 } else if (!on) p.guard = false
  }
  dodge(p: Fighter, dx: number, dz: number): boolean {
    if (p.down || p.stamina < 22 || p.push || p.busy > 0.1) return false
    const l = Math.hypot(dx, dz)
    if (l < 0.1) { dx = -Math.sin(p.yaw); dz = -Math.cos(p.yaw) } else { dx /= l; dz /= l }
    p.stamina -= 22; p.iframe = 0.32; p.guard = false; p.push = { x: dx * 11, z: dz * 11, t: 0.3 }
    return true
  }
  /** Sounds a chime. Returns why not, or null on success. `pitch` aims bolts up or down. */
  sound(p: Fighter, id: ChimeId, level: number, satiety: number, dir: number, pitch = 0): string | null {
    const d = CHIMES[id]
    if (p.down) return 'You cannot do that now.'
    if (p.muted) return 'Nothing sounds inside the hush.'
    if (satiety <= 0) return `${d.name} is silent. Feed it.`
    if ((p.cds[id] ?? 0) > 0) return `${d.name} is still ringing.`
    if (p.breath < d.cost) return 'Not enough breath.'
    if (p.busy > 0.15) return ''
    if (d.effect.type === 'echo' && (!p.lastChime || CHIMES[p.lastChime].effect.type === 'echo')) return 'There is nothing to repeat yet.'
    const harmony = p.lastTone !== null && p.lastToneT < HARMONY_WINDOW && NEXT_TONE[p.lastTone] === d.tone
    const power = levelPower(level) * hungerPower(satiety) * p.power * (harmony ? 1.35 : 1)
    p.breath -= d.cost; p.cds[id] = d.cd; p.busy = 0.32; p.guard = false; p.yaw = dir
    if (harmony) this.harmonies++
    this.events.push({ e: 'chime', who: p.id, chime: id, tone: d.tone, harmony, power, x: p.x, y: p.y, z: p.z, yaw: dir, pitch })
    if (d.effect.type === 'echo') this.apply(p, p.lastChime!, power * d.effect.power, dir, pitch)
    else { this.apply(p, id, power, dir, pitch); p.lastChime = id }
    p.lastTone = d.tone; p.lastToneT = 0
    return null
  }
  private apply(p: Fighter, id: ChimeId, power: number, dir: number, pitch: number) {
    const f = CHIMES[id].effect
    switch (f.type) {
      case 'cone': this.hitCone(p, f.range, f.arc, f.dmg * power, f.poise * power, true); break
      case 'shell': p.shell = f.absorb * power; p.shellT = f.time; break
      case 'step': p.iframe = Math.max(p.iframe, 0.34); p.push = { x: Math.sin(dir) * f.dist / 0.24, z: Math.cos(dir) * f.dist / 0.24, t: 0.24 }; break
      case 'bolt': {
        const c = Math.cos(pitch)
        this.shots.push({ id: this.nextId++, from: 'player', owner: p.id, x: p.x + Math.sin(dir) * 0.7, y: p.y + 1.25, z: p.z + Math.cos(dir) * 0.7, vx: Math.sin(dir) * f.speed * c, vy: Math.sin(pitch) * f.speed, vz: Math.cos(dir) * f.speed * c, r: 0.45, dmg: f.dmg * power, burn: f.burn * power, t: 1.6, look: 'ember' })
        break
      }
      case 'pool': this.fields.push({ id: this.nextId++, kind: 'heal', x: p.x, y: p.y, z: p.z, r: f.r, t: f.time, max: f.time, power: f.heal * power, hit: [] }); break
      case 'slam':
        for (const e of this.live()) if (dist2(e.x, e.z, p.x, p.z) < f.r + FOES[e.kind].r) { this.damage(e, f.dmg * power, p, 60 * power, true); this.stagger(e, f.stun) }
        break
      case 'line': {
        const sx = Math.sin(dir), sz = Math.cos(dir)
        for (const e of this.live()) {
          const along = (e.x - p.x) * sx + (e.z - p.z) * sz, off = Math.abs((e.x - p.x) * sz - (e.z - p.z) * sx)
          if (along > 0 && along < f.range && off < 0.7 + FOES[e.kind].r) this.damage(e, f.dmg * power, p, 20, false)
        }
        break
      }
      case 'reveal':
        for (const e of this.live()) if (dist2(e.x, e.z, p.x, p.z) < f.r) { e.seen = f.time * Math.min(1.5, power); e.slow = f.slow; e.slowT = f.time }
        break
      case 'echo': break
    }
  }
  private *live() { for (const f of this.foes.values()) if (f.state !== 'dead') yield f }
  private hitCone(p: Fighter, range: number, half: number, dmg: number, poise: number, heavy: boolean): number {
    let n = 0
    for (const e of this.live()) {
      const d = dist2(e.x, e.z, p.x, p.z), r = FOES[e.kind].r
      if (d > range + r || Math.abs(e.y - p.y) > 2.6) continue
      if (d > r + 0.4 && Math.abs(wrapAngle(Math.atan2(e.x - p.x, e.z - p.z) - p.yaw)) > half) continue
      this.damage(e, dmg, p, poise, heavy); n++
    }
    return n
  }
  damage(e: Foe, dmg: number, by: Fighter | null, poise: number, heavy: boolean) {
    if (e.state === 'dead') return
    const d = FOES[e.kind], crit = e.state === 'stagger'
    dmg = Math.round(dmg * (crit ? 1.5 : 1) * (0.94 + this.rand() * 0.12))
    e.hp -= dmg
    e.seen = Math.max(e.seen, 1.2)
    if (by && !e.target) { e.target = by.id; e.state = 'approach'; e.t = 0; this.events.push({ e: 'aggro', foe: e.id }) }
    this.events.push({ e: 'hit', foe: e.id, dmg, x: e.x, y: e.y + d.h * 0.6, z: e.z, heavy, by: by?.id ?? 0, crit })
    if (e.hp <= 0) {
      e.hp = 0; e.state = 'dead'; e.t = 0
      this.events.push({ e: 'die', foe: e.id, kind: e.kind, den: e.den, x: e.x, y: e.y, z: e.z, by: by?.id ?? 0 })
      return
    }
    // Veilcats slip away when struck rather than trade blows.
    if (e.kind === 'veilcat' && (e.state === 'circle' || e.state === 'approach') && this.rand() < 0.4) this.to(e, 'flee', 0.8)
    if (e.firm > 0) return
    e.poise += poise
    if (e.poise >= d.poise && e.state !== 'stagger') this.stagger(e, e.kind === 'hushwarden' ? 2.2 : 0.8)
  }
  private stagger(e: Foe, t: number) {
    if (e.state === 'dead') return
    // The Hushwarden only yields to accumulated poise damage, never to a single slam.
    if (e.kind === 'hushwarden' && e.poise < FOES[e.kind].poise) return
    // A moment of firmness after each stagger, so nobody is locked in place.
    e.firm = t + 3.5; e.state = 'stagger'; e.t = t; e.poise = 0; e.move = ''; e.vx = e.vz = 0
    this.events.push({ e: 'stun', foe: e.id, x: e.x, y: e.y + FOES[e.kind].h, z: e.z })
  }

  /** Resolves a blow against a fighter. Order: invulnerable, parry, guard, shell, flesh. */
  hurt(p: Fighter, dmg: number, sx: number, sz: number, e: Foe | null, knock = 4): boolean {
    if (p.down || p.iframe > 0) return false
    const facing = Math.abs(wrapAngle(Math.atan2(sx - p.x, sz - p.z) - p.yaw)) < 1.25
    const ev = (how: 'hit' | 'block' | 'parry' | 'shell', n: number) => this.events.push({ e: 'hurt', who: p.id, dmg: Math.round(n), x: p.x, y: p.y + 1.2, z: p.z, how })
    if (p.guard && facing) {
      if (p.guardT < PARRY) {
        this.parries++; this.breathe(p, 6); p.stamina = Math.min(100, p.stamina + 20); ev('parry', 0)
        if (e) { e.seen = 5; e.poise += 45; if (e.kind !== 'hushwarden' || e.poise >= FOES[e.kind].poise) { e.poise = Math.max(e.poise, FOES[e.kind].poise); this.stagger(e, 1.8) } }
        return false
      }
      const cost = dmg * 1.3
      if (p.stamina >= cost) { p.stamina -= cost; dmg *= 0.25; knock *= 0.4; ev('block', dmg) } else { p.stamina = 0; p.guard = false; dmg *= 0.7; ev('hit', dmg) }
    } else if (p.shell > 0) {
      const soak = Math.min(p.shell, dmg); p.shell -= soak; dmg -= soak; knock *= 0.3; ev(dmg > 0 ? 'hit' : 'shell', dmg)
    } else ev('hit', dmg)
    p.hp -= dmg; p.hurtT = 0
    if (dmg > 6) { const d = Math.hypot(p.x - sx, p.z - sz) || 1; p.push = { x: ((p.x - sx) / d) * knock, z: ((p.z - sz) / d) * knock, t: 0.16 }; p.combo = 0 }
    if (p.hp <= 0) { p.hp = 0; p.down = true; p.guard = false; this.events.push({ e: 'down', who: p.id }) }
    return true
  }

  // ---- Clock ---------------------------------------------------------------------------------------
  update(dt: number) {
    dt = Math.min(dt, 0.1)
    for (const p of this.fighters.values()) this.tickFighter(p, dt)
    for (const f of this.foes.values()) this.tickFoe(f, dt)
    this.tickShots(dt)
    this.tickFields(dt)
  }
  private tickFighter(p: Fighter, dt: number) {
    p.comboT += dt; p.guardT += dt; p.lastToneT += dt; p.hurtT += dt
    p.strikeCd = Math.max(0, p.strikeCd - dt); p.busy = Math.max(0, p.busy - dt); p.iframe = Math.max(0, p.iframe - dt)
    if (p.shellT > 0 && (p.shellT -= dt) <= 0) p.shell = 0
    if (p.push && (p.push.t -= dt) <= 0) p.push = null
    for (const k in p.cds) p.cds[k as ChimeId] = Math.max(0, p.cds[k as ChimeId]! - dt)
    if (p.down) return
    p.stamina = Math.min(100, p.stamina + (p.guard ? 6 : 24) * dt)
    p.breath = Math.min(p.maxBreath, p.breath + p.regen * dt)
    p.muted = this.fields.some((f) => f.kind === 'hush' && dist2(f.x, f.z, p.x, p.z) < f.r)
  }
  private tickShots(dt: number) {
    this.shots = this.shots.filter((s) => {
      const n = Math.ceil((Math.hypot(s.vx, s.vy, s.vz) * dt) / 0.35)
      for (let k = 0; k < n; k++) {
        s.x += (s.vx * dt) / n; s.y += (s.vy * dt) / n; s.z += (s.vz * dt) / n
        let hit = false
        if (s.from === 'player') {
          for (const e of this.live()) if (dist2(e.x, e.z, s.x, s.z) < FOES[e.kind].r + s.r && s.y > e.y - 0.3 && s.y < e.y + FOES[e.kind].h + 0.4) {
            this.damage(e, s.dmg, this.fighters.get(s.owner) ?? null, 16, false); e.burn = s.burn / 3; e.burnT = 3; hit = true; break
          }
        } else for (const p of this.fighters.values()) if (!p.down && dist2(p.x, p.z, s.x, s.z) < 0.4 + s.r && s.y > p.y && s.y < p.y + 1.9) {
          if (p.iframe > 0) continue
          this.hurt(p, s.dmg, s.x - s.vx * 0.1, s.z - s.vz * 0.1, null, 2); hit = true; break
        }
        if (hit || blockedAt(this.zone, s.x, s.y, s.z, 0.05)) { this.events.push({ e: 'burst', look: s.look, x: s.x, y: s.y, z: s.z }); return false }
      }
      return (s.t -= dt) > 0
    })
  }
  private tickFields(dt: number) {
    this.fields = this.fields.filter((f) => {
      f.t -= dt
      if (f.kind === 'heal') {
        for (const p of this.fighters.values()) if (!p.down && dist2(p.x, p.z, f.x, f.z) < f.r) {
          const was = p.hp; p.hp = Math.min(p.maxHp, p.hp + f.power * dt)
          if (Math.floor(was / 9) !== Math.floor(p.hp / 9)) this.events.push({ e: 'mend', who: p.id, n: 9 })
        }
      } else if (f.kind === 'ring') {
        // Expanding shockwave: jump it, dodge through it, or be caught.
        const r = (1 - f.t / f.max) * f.r
        for (const p of this.fighters.values()) if (!f.hit.includes(p.id) && Math.abs(dist2(p.x, p.z, f.x, f.z) - r) < 0.7) {
          if (p.airborne || p.iframe > 0) continue
          f.hit.push(p.id); this.hurt(p, f.power, f.x, f.z, null, 7)
        }
      }
      return f.t > 0
    })
  }

  // ---- Foes ----------------------------------------------------------------------------------------
  private nearest(f: Foe, r: number): Fighter | null {
    let best: Fighter | null = null, bd = r
    for (const p of this.fighters.values()) { const d = dist2(p.x, p.z, f.x, f.z); if (!p.down && d < bd) { best = p; bd = d } }
    return best
  }
  private walk(f: Foe, dir: number, speed: number, dt: number, turn = 6): boolean {
    f.yaw = turnToward(f.yaw, dir, turn * dt)
    return this.shift(f, Math.sin(dir) * speed * f.slow, Math.cos(dir) * speed * f.slow, dt)
  }
  /** Moves a foe with collision. Returns true when something solid stopped it. */
  private shift(f: Foe, vx: number, vz: number, dt: number): boolean {
    f.vx = vx; f.vz = vz
    let x = f.x + vx * dt, z = f.z + vz * dt, hit = false
    const r = FOES[f.kind].r, b = this.zone.bounds
    for (const c of this.zone.solids.near(x, z, r)) {
      if (c.y1 < f.y + 0.45 || c.y0 > f.y + 2) continue
      const p = pushOut(c, x, z, r)
      if (p) { if (vx * p.nx + vz * p.nz < -0.6 * Math.hypot(vx, vz)) hit = true; x += p.nx * p.depth; z += p.nz * p.depth }
    }
    for (const o of this.live()) if (o !== f) {
      const d = dist2(o.x, o.z, x, z), min = r + FOES[o.kind].r
      if (d < min && d > 0.01) { x += ((x - o.x) / d) * (min - d) * 0.5; z += ((z - o.z) / d) * (min - d) * 0.5 }
    }
    const g = groundAt(this.zone, x, z, f.y, 0.5, 0.2)
    const deep = this.zone.water ? this.zone.water(x, z) - g > 0.8 : false
    if (g - f.y > 1.1 * Math.hypot(x - f.x, z - f.z) + 0.25 || deep || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) return true
    f.x = x; f.z = z; f.y += (g - f.y) * damp(18, dt)
    return hit
  }
  private to(f: Foe, s: FoeState, t: number, move = '') {
    f.state = s; f.t = t; f.move = move; f.hitIds = []
    if (s === 'windup') this.events.push({ e: 'tell', foe: f.id, move })
    if (s === 'act') this.events.push({ e: 'act', foe: f.id, move })
  }
  private bite(f: Foe, reach: number, half: number, dmg: number, knock: number) {
    for (const p of this.fighters.values()) {
      if (f.hitIds.includes(p.id) || p.down) continue
      if (dist2(p.x, p.z, f.x, f.z) > reach + 0.35 || Math.abs(p.y - f.y) > 2) continue
      if (Math.abs(wrapAngle(Math.atan2(p.x - f.x, p.z - f.z) - f.yaw)) > half) continue
      f.hitIds.push(p.id); this.hurt(p, dmg, f.x, f.z, f, knock)
      if (f.state === 'stagger') return
    }
  }
  private tickFoe(f: Foe, dt: number) {
    const d = FOES[f.kind]
    f.t -= dt; f.cool -= dt; f.firm = Math.max(0, f.firm - dt); f.seen = Math.max(0, f.seen - dt); f.poise = Math.max(0, f.poise - dt * 6)
    if (f.slowT > 0 && (f.slowT -= dt) <= 0) f.slow = 1
    if (f.state === 'dead') { if (f.t < -4) this.foes.delete(f.id); return }
    if (f.burnT > 0) {
      const was = Math.ceil(f.burnT); f.burnT -= dt
      if (Math.ceil(f.burnT) < was) { this.damage(f, f.burn, null, 0, false); if ((f as Foe).state === 'dead') return }
    }
    if (f.kind === 'veilcat') f.veil += ((f.seen > 0 || f.state === 'act' || f.state === 'stagger' || f.state === 'idle' ? 0.25 : 1) - f.veil) * damp(4, dt)
    f.vx = f.vz = 0
    let p = f.target ? this.fighters.get(f.target) ?? null : null
    if (p?.down) p = null
    if (f.state === 'stagger') { if (f.t <= 0) this.to(f, 'approach', 0); return }

    if (!p && f.state !== 'home') {
      const seen = this.nearest(f, d.sight)
      if (seen && Math.abs(seen.y - f.y) < 7) { f.target = seen.id; this.to(f, 'approach', 0); this.events.push({ e: 'aggro', foe: f.id }) }
      else {
        f.target = 0
        if (f.state !== 'idle') this.to(f, 'home', 0)
        else {
          // Wander near the den.
          if (f.t <= 0) { f.t = 2 + this.rand() * 4; f.move = this.rand() < 0.5 ? 'roam' : ''; f.dir = dist2(f.x, f.z, f.hx, f.hz) > 5 ? Math.atan2(f.hx - f.x, f.hz - f.z) : this.rand() * 6.28 }
          if (f.move === 'roam') this.walk(f, f.dir, d.speed * 0.32, dt, 2)
          return
        }
      }
    }
    if (f.state === 'home') {
      f.target = 0; f.hp = Math.min(f.maxHp, f.hp + f.maxHp * 0.12 * dt)
      if (dist2(f.x, f.z, f.hx, f.hz) < 1.5 || f.t < -12) { this.to(f, 'idle', 2); f.x = f.t < -12 ? f.hx : f.x }
      else this.walk(f, Math.atan2(f.hx - f.x, f.hz - f.z), d.speed, dt)
      return
    }
    if (!p) return
    if (dist2(f.x, f.z, f.hx, f.hz) > d.leash) { this.to(f, 'home', 0); return }
    const dist = dist2(p.x, p.z, f.x, f.z), at = Math.atan2(p.x - f.x, p.z - f.z)
    // Pack manners: only two foes press the same person at once.
    let pressing = 0
    for (const o of this.live()) if (o !== f && o.target === f.target && (o.state === 'windup' || o.state === 'act')) pressing++
    const mayAttack = f.cool <= 0 && pressing < 2

    if (f.kind === 'bristleback') this.bristleback(f, dist, at, mayAttack, dt, d.dmg)
    else if (f.kind === 'stalker') this.stalker(f, p, dist, at, mayAttack, dt, d.dmg)
    else if (f.kind === 'veilcat') this.veilcat(f, p, dist, at, mayAttack, dt, d.dmg)
    else this.hushwarden(f, p, dist, at, dt, d.dmg)
  }
  private bristleback(f: Foe, dist: number, at: number, may: boolean, dt: number, dmg: number) {
    const sp = FOES.bristleback.speed
    switch (f.state) {
      case 'windup':
        f.yaw = turnToward(f.yaw, at, (f.t > 0.25 ? 4 : 0) * dt)
        if (f.t <= 0) this.to(f, 'act', f.move === 'charge' ? 1.15 : 0.3, f.move)
        return
      case 'act':
        if (f.move === 'gore') { this.bite(f, 1.9, 1, dmg * 0.6, 5); if (f.t <= 0) this.to(f, 'recover', 0.7); return }
        this.bite(f, 1.25, 1.3, dmg, 9)
        if (this.shift(f, Math.sin(f.yaw) * 11.5 * f.slow, Math.cos(f.yaw) * 11.5 * f.slow, dt)) { f.poise = 99; this.stagger(f, 2.4); return }
        if (f.t <= 0) this.to(f, 'recover', 1.0)
        return
      case 'recover': if (f.t <= 0) { f.cool = 1.2 + this.rand() * 1.4; this.to(f, 'circle', 1) } return
      default:
        if (may && dist < 2) this.to(f, 'windup', 0.45, 'gore')
        else if (may && dist > 3.5 && dist < 11) this.to(f, 'windup', 0.95, 'charge')
        else if (dist > 7.5) this.walk(f, at, sp * 1.35, dt)
        else { if (f.t <= 0) { f.t = 1.5 + this.rand() * 2; if (this.rand() < 0.4) f.dir *= -1 } this.walk(f, at + f.dir * (dist < 4.5 ? 2.0 : 1.45), sp * 0.75, dt, 4) }
    }
  }
  private stalker(f: Foe, p: Fighter, dist: number, at: number, may: boolean, dt: number, dmg: number) {
    const sp = FOES.stalker.speed
    switch (f.state) {
      case 'windup':
        f.yaw = turnToward(f.yaw, at, 6 * dt)
        if (f.t <= 0) {
          this.to(f, 'act', 0.2, 'spit')
          const dy = p.y + 1 - (f.y + 1.6), fl = Math.max(2, dist) / 15
          for (const a of [-0.2, 0, 0.2]) this.shots.push({ id: this.nextId++, from: 'foe', owner: f.id, x: f.x + Math.sin(f.yaw) * 0.6, y: f.y + 1.6, z: f.z + Math.cos(f.yaw) * 0.6, vx: Math.sin(f.yaw + a) * 15, vy: dy / fl, vz: Math.cos(f.yaw + a) * 15, r: 0.2, dmg, burn: 0, t: 1.5, look: 'dart' })
        }
        return
      case 'act': if (f.t <= 0) this.to(f, 'recover', 1.5) ; return       // Preening: the opening to close in.
      case 'recover': if (f.t <= 0) { f.cool = 0.8 + this.rand(); this.to(f, 'circle', 1) } return
      case 'flee': if (this.shift(f, -Math.sin(at) * 9, -Math.cos(at) * 9, dt) || f.t <= 0) { f.cool = 0.5; this.to(f, 'circle', 1.4) } f.yaw = turnToward(f.yaw, at, 10 * dt); return
      default:
        if (dist < 3.4 && f.combo <= 0) { f.combo = 1; this.to(f, 'flee', 0.45, 'leap'); this.events.push({ e: 'act', foe: f.id, move: 'leap' }); return }
        if (f.combo > 0) { f.combo -= dt / 5; if (f.combo < 0) f.combo = 0 }
        if (may && dist > 4 && dist < 14) this.to(f, 'windup', 0.7, 'spit')
        else if (dist > 11) this.walk(f, at, sp, dt)
        else { if (f.t <= 0) { f.t = 1.2 + this.rand() * 2; f.dir *= -1 } this.walk(f, at + f.dir * (dist < 6 ? 2.3 : 1.6), sp * 0.7, dt, 8) }
    }
  }
  private veilcat(f: Foe, p: Fighter, dist: number, at: number, may: boolean, dt: number, dmg: number) {
    const sp = FOES.veilcat.speed
    switch (f.state) {
      case 'windup': f.yaw = turnToward(f.yaw, at, 9 * dt); if (f.t <= 0) this.to(f, 'act', 0.42, 'pounce'); return
      case 'act':
        this.bite(f, 1.2, 1.4, dmg, 6)
        if (f.state === 'act') { this.shift(f, Math.sin(f.yaw) * 13 * f.slow, Math.cos(f.yaw) * 13 * f.slow, dt); if (f.t <= 0) this.to(f, 'recover', f.hitIds.length ? 0.4 : 1.1) }
        return
      case 'recover': if (f.t <= 0) { f.cool = 2 + this.rand() * 1.6; this.to(f, 'flee', 1.1) } return
      case 'flee': this.walk(f, at + Math.PI + f.dir * 0.6, sp, dt, 8); if (f.t <= 0) this.to(f, 'circle', 1); return
      default: {
        // Aim for the spot behind the player's back.
        const bx = p.x - Math.sin(p.yaw) * 4.2, bz = p.z - Math.cos(p.yaw) * 4.2
        const behind = Math.abs(wrapAngle(at + Math.PI - p.yaw)) > 1.9
        if (may && dist < 5.5 && (behind || f.t < -4)) this.to(f, 'windup', 0.55, 'pounce')
        else if (dist > 9) this.walk(f, at, sp, dt)
        else { const db = dist2(bx, bz, f.x, f.z); this.walk(f, db > 1 ? (dist < 3 ? at + f.dir * 1.9 : Math.atan2(bx - f.x, bz - f.z)) : at, sp * (db > 1 ? 0.72 : 0.1), dt, 9) }
      }
    }
  }
  private hushwarden(f: Foe, p: Fighter, dist: number, at: number, dt: number, dmg: number) {
    const fast = f.phase === 2 ? 0.75 : 1
    if (f.phase === 1 && f.hp < f.maxHp * 0.5) { f.phase = 2; f.cool = 0; this.events.push({ e: 'phase', foe: f.id }); this.to(f, 'windup', 1.4, 'hush'); return }
    switch (f.state) {
      case 'windup':
        f.yaw = turnToward(f.yaw, at, (f.t > 0.3 ? 2.2 : 0) * dt)
        if (f.t > 0) return
        if (f.move === 'slam') {
          this.fields.push({ id: this.nextId++, kind: 'ring', x: f.x + Math.sin(f.yaw) * 1.8, y: f.y, z: f.z + Math.cos(f.yaw) * 1.8, r: 15, t: 1.5, max: 1.5, power: dmg * 0.8, hit: [] })
          this.events.push({ e: 'ring', x: f.x + Math.sin(f.yaw) * 1.8, y: f.y, z: f.z + Math.cos(f.yaw) * 1.8 })
        } else if (f.move === 'hush') {
          this.fields.push({ id: this.nextId++, kind: 'hush', x: p.x, y: p.y, z: p.z, r: 5.2, t: 7, max: 7, power: 0, hit: [] })
          this.events.push({ e: 'hush', x: p.x, y: p.y, z: p.z })
        }
        this.to(f, 'act', f.move === 'sweep' ? 0.35 : f.move === 'rush' ? 0.8 : 0.4, f.move)
        return
      case 'act':
        if (f.move === 'sweep') this.bite(f, 4.2, 1.25, dmg, 8)
        else if (f.move === 'slam') this.bite(f, 3, 0.8, dmg * 1.2, 8)
        else if (f.move === 'rush') { this.bite(f, 2.2, 1.2, dmg, 10); if (this.shift(f, Math.sin(f.yaw) * 10, Math.cos(f.yaw) * 10, dt)) f.t = 0 }
        if (f.state === 'act' && f.t <= 0) {
          if (f.phase === 2 && f.move === 'slam' && f.combo < 1) { f.combo++; this.to(f, 'windup', 0.7, 'slam') }
          else { f.combo = 0; this.to(f, 'recover', 1.25 * fast) }
        }
        return
      case 'recover': if (f.t <= 0) { f.cool = (0.8 + this.rand()) * fast; this.to(f, 'approach', 0) } return
      default: {
        if (f.cool <= 0) {
          const hush = this.fields.some((x) => x.kind === 'hush'), q = this.rand()
          if (dist < 4.4) this.to(f, 'windup', 0.85 * fast, q < 0.6 ? 'sweep' : 'slam')
          else if (dist > 7 && q < 0.4) this.to(f, 'windup', 0.9 * fast, 'rush')
          else if (!hush && q < 0.6) this.to(f, 'windup', 1.1 * fast, 'hush')
          else if (dist < 11) this.to(f, 'windup', 1.05 * fast, 'slam')
          else this.walk(f, at, FOES.hushwarden.speed * 1.4, dt, 3)
        } else if (dist > 3) this.walk(f, at, FOES.hushwarden.speed, dt, 3)
        else f.yaw = turnToward(f.yaw, at, 2 * dt)
      }
    }
  }
}
