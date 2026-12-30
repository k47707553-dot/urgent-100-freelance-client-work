import type { Tone } from '../../shared/data/chimes.ts'
import { CHIMES, TONES } from '../../shared/data/chimes.ts'
import { FOES } from '../../shared/data/foes.ts'
import type { CombatSim, SimEvent } from '../../shared/sim/combat.ts'
import type { Sound } from '../audio/audio.ts'
import { CELL } from '../gfx/atlas.ts'
import { hex } from '../gfx/math3.ts'
import type { V3 } from '../gfx/math3.ts'
import type { Decal, Light } from '../gfx/renderer.ts'
import type { Camera } from './camera.ts'

const MAX = 1400
export interface Floater { x: number; y: number; z: number; text: string; kind: string; t: number }
interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; g: number; drag: number; s0: number; s1: number; cell: number; rot: number; spin: number; type: number; asp: number; r: number; gr: number; b: number; a: number; t: number; max: number }
interface Ring { d: Decal; max: number; age: number; from: number; to: number; fade: number }
export const toneCol = (t: Tone, k = 1): V3 => hex(TONES[t].color).map((c) => c * k) as V3
const R = Math.random, spread = (n: number) => (R() - 0.5) * 2 * n

/** Particles, ground marks, short lights and damage numbers. */
export class Effects {
  buf = new Float32Array(MAX * 12); n = 0
  decals: Decal[] = []
  lights: Light[] = []
  floaters: Floater[] = []
  /** Seconds of hit-stop left. Solo only. */
  stop = 0
  insight = 0
  density = 1
  private ps: P[] = []
  private rings: Ring[] = []
  private flashes: { l: Light; t: number; max: number }[] = []
  private snd: Sound
  private cam: Camera
  constructor(snd: Sound, cam: Camera) { this.snd = snd; this.cam = cam }

  add(o: Partial<P> & { x: number; y: number; z: number }) {
    if (this.ps.length >= MAX || R() > this.density) return
    this.ps.push({ vx: 0, vy: 0, vz: 0, g: 0, drag: 1, s0: 0.1, s1: 0.1, cell: CELL.soft, rot: R() * 6.28, spin: 0, type: 1, asp: 1, r: 1, gr: 1, b: 1, a: 1, t: 0, max: 1, ...o })
  }
  spray(n: number, x: number, y: number, z: number, speed: number, c: V3, o: Partial<P> = {}) {
    for (let i = 0; i < n; i++) { const a = R() * 6.28, u = R() * 2 - 1, q = Math.sqrt(1 - u * u), v = speed * (0.4 + R() * 0.8); this.add({ x, y, z, vx: Math.cos(a) * q * v, vy: u * v + speed * 0.3, vz: Math.sin(a) * q * v, r: c[0], gr: c[1], b: c[2], max: 0.35 + R() * 0.35, g: 7, drag: 2.4, s0: 0.07, s1: 0.01, cell: CELL.spark, ...o }) }
  }
  ring(x: number, y: number, z: number, r: number, c: V3, time: number, o: Partial<Decal> & { from?: number; to?: number; fade?: number } = {}) {
    const { from = 0.05, to = 1, fade = 1, ...d } = o
    this.rings.push({ d: { kind: 0, x, y, z, r, h: 2.5, rot: 0, t: from, extra: 0, c, a: 1, ...d }, max: time, age: 0, from, to, fade })
  }
  flash(x: number, y: number, z: number, r: number, c: V3, time = 0.3) { this.flashes.push({ l: { x, y, z, r, c }, t: 0, max: time }) }
  float(x: number, y: number, z: number, text: string, kind: string) { if (this.floaters.length < 40) this.floaters.push({ x: x + spread(0.25), y, z: z + spread(0.25), text, kind, t: 0 }) }
  dust(x: number, y: number, z: number, n = 4, k = 1) { for (let i = 0; i < n; i++) this.add({ x: x + spread(0.2), y: y + 0.08, z: z + spread(0.2), vx: spread(0.7 * k), vy: 0.3 + R() * 0.5 * k, vz: spread(0.7 * k), type: 0, cell: CELL.smoke, r: 0.72, gr: 0.63, b: 0.5, a: 0.24, s0: 0.12 * k, s1: 0.42 * k, max: 0.6 + R() * 0.5, drag: 2, spin: spread(1) }) }
  splash(x: number, y: number, z: number, n = 8) { for (let i = 0; i < n; i++) this.add({ x: x + spread(0.2), y, z: z + spread(0.2), vx: spread(1.2), vy: 1.5 + R() * 1.6, vz: spread(1.2), g: 9, type: 0, cell: CELL.soft, r: 0.8, gr: 0.95, b: 1, a: 0.5, s0: 0.05, s1: 0.09, max: 0.5 }); this.ring(x, y, z, 1.1, [0.35, 0.5, 0.55], 0.7, { h: 0.5 }) }
  smoke(x: number, y: number, z: number) { this.add({ x: x + spread(0.15), y, z: z + spread(0.15), vx: 0.25 + spread(0.1), vy: 0.7 + R() * 0.3, vz: -0.15, type: 0, cell: CELL.smoke, r: 0.5, gr: 0.5, b: 0.52, a: 0.2, s0: 0.25, s1: 1.5, max: 5, drag: 0.1, spin: spread(0.4) }) }
  flame(x: number, y: number, z: number, k = 1) {
    this.add({ x: x + spread(0.13 * k), y, z: z + spread(0.13 * k), vy: 0.9 + R() * 0.8, vx: spread(0.15), vz: spread(0.15), cell: CELL.smoke, r: 3.2, gr: 1.25, b: 0.25, a: 0.6, s0: 0.2 * k, s1: 0.03, max: 0.45 + R() * 0.3, spin: spread(2) })
    if (R() < 0.12) this.add({ x, y: y + 0.3, z, vy: 1.6 + R(), vx: spread(0.5), vz: spread(0.5), cell: CELL.spark, r: 4, gr: 1.8, b: 0.4, a: 1, s0: 0.025, s1: 0.005, max: 1.2, g: -0.6 })
  }
  mist(x: number, y: number, z: number, s: number, a: number) { this.add({ x, y, z, vx: 0.2 + spread(0.25), vy: 0.15 + R() * 0.2, vz: spread(0.25), type: 2, cell: CELL.smoke, r: 0.8, gr: 0.88, b: 0.92, a, s0: s * 0.7, s1: s * 1.6, max: 3 + R() * 2, drag: 0, spin: spread(0.15) }) }

  clear() { this.ps = []; this.rings = []; this.flashes = []; this.floaters = []; this.decals = []; this.lights = []; this.n = 0; this.stop = 0 }

  /** Packs this frame. Sim fields, shots and telegraphs are drawn from their live state. */
  update(dt: number, clock: number, eye: V3, sim: CombatSim | null) {
    this.insight = Math.max(0, this.insight - dt)
    const ps = this.ps; let w = 0
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]; p.t += dt; if (p.t >= p.max) continue
      const d = Math.exp(-p.drag * dt); p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt; ps[w++] = p
    }
    ps.length = w
    if (w > 1) ps.sort((a, b) => (b.x - eye[0]) ** 2 + (b.y - eye[1]) ** 2 + (b.z - eye[2]) ** 2 - ((a.x - eye[0]) ** 2 + (a.y - eye[1]) ** 2 + (a.z - eye[2]) ** 2))
    const o = this.buf; this.n = w
    for (let i = 0; i < w; i++) { const p = ps[i], k = p.t / p.max, a = p.a * Math.min(1, k * 8) * (1 - k * k); o.set([p.x, p.y, p.z, p.s0 + (p.s1 - p.s0) * Math.sqrt(k), p.cell, p.rot, p.type, p.asp, p.r, p.gr, p.b, a], i * 12) }
    this.decals = []; this.lights = []
    this.rings = this.rings.filter((r) => { r.age += dt; const k = r.age / r.max; if (k >= 1) return false; r.d.t = r.from + (r.to - r.from) * (1 - (1 - k) ** 2); r.d.a = r.fade ? 1 - k ** 3 : 1; this.decals.push(r.d); return true })
    this.flashes = this.flashes.filter((f) => { f.t += dt; const k = 1 - f.t / f.max; if (k <= 0) return false; this.lights.push({ ...f.l, c: f.l.c.map((c) => c * k * k) as V3 }); return true })
    this.floaters = this.floaters.filter((f) => (f.t += dt) < 1)
    if (!sim) return
    for (const f of sim.fields) {
      if (f.kind === 'heal') { this.decals.push({ kind: 1, x: f.x, y: f.y, z: f.z, r: f.r, h: 2, rot: 0, t: Math.min(1, f.t * 2, (f.max - f.t) * 4), extra: 0, c: toneCol('yu', 1.4), a: 1 }); if (R() < dt * 26) { const a = R() * 6.28, d = Math.sqrt(R()) * f.r; this.add({ x: f.x + Math.cos(a) * d, y: f.y + 0.1, z: f.z + Math.sin(a) * d, vy: 0.9, r: 0.4, gr: 1.5, b: 1.7, a: 0.8, s0: 0.05, s1: 0.01, max: 1.2 }) } this.lights.push({ x: f.x, y: f.y + 0.7, z: f.z, r: 7, c: [0.15, 0.6, 0.75] }) }
      else if (f.kind === 'hush') { this.decals.push({ kind: 2, x: f.x, y: f.y, z: f.z, r: f.r, h: 3, rot: 0, t: Math.min(1, f.t, (f.max - f.t) * 3), extra: 0, c: [0.5, 0.62, 0.75], a: 1 }); if (R() < dt * 20) { const a = R() * 6.28, d = Math.sqrt(R()) * f.r; this.add({ x: f.x + Math.cos(a) * d, y: f.y + 0.3 + R(), z: f.z + Math.sin(a) * d, vy: 0.2, type: 0, cell: CELL.smoke, r: 0.12, gr: 0.14, b: 0.18, a: 0.35, s0: 0.7, s1: 1.4, max: 1.6 }) } }
      else this.decals.push({ kind: 0, x: f.x, y: f.y, z: f.z, r: f.r, h: 2.5, rot: 0, t: 1 - f.t / f.max, extra: 0, c: [2.2, 1.1, 0.35], a: 1 })
    }
    for (const s of sim.shots) {
      if (s.look === 'ember') { for (let i = 0; i < 2; i++) this.add({ x: s.x + spread(0.1), y: s.y + spread(0.1), z: s.z + spread(0.1), vx: spread(0.6), vy: 0.6 + R() * 0.5, vz: spread(0.6), cell: CELL.smoke, r: 3.4, gr: 1.2, b: 0.2, a: 0.7, s0: 0.26, s1: 0.03, max: 0.35 }); this.lights.push({ x: s.x, y: s.y, z: s.z, r: 9, c: [2.6, 1.0, 0.25] }) }
      else this.add({ x: s.x, y: s.y, z: s.z, cell: CELL.streak, type: 1, r: 1.2, gr: 1.6, b: 1.3, a: 0.9, s0: 0.17, s1: 0.03, max: 0.16, rot: 0 })
    }
    for (const f of sim.foes.values()) {
      if (f.state === 'windup' && f.move === 'charge') this.decals.push({ kind: 3, x: f.x, y: f.y, z: f.z, r: 12, h: 2.2, rot: f.yaw, t: 1 - f.t / 0.95, extra: 0, c: [0.95, 0.2, 0.06], a: 1 })
      else if (f.state === 'windup' && f.kind === 'hushwarden') { const m = f.move; if (m === 'sweep') this.decals.push({ kind: 4, x: f.x, y: f.y, z: f.z, r: 5, h: 2.5, rot: f.yaw, t: Math.min(1, 1 - f.t / 1), extra: 1.3, c: [1.8, 0.5, 0.15], a: 1 }); else if (m === 'slam') this.decals.push({ kind: 5, x: f.x, y: f.y, z: f.z, r: 3.4, h: 2.5, rot: clock, t: 1, extra: 0, c: [1.9, 0.8, 0.2], a: 1 }); else if (m === 'rush') this.decals.push({ kind: 3, x: f.x, y: f.y, z: f.z, r: 14, h: 2.5, rot: f.yaw, t: 1 - f.t, extra: 0, c: [1.9, 0.5, 0.15], a: 1 }) }
      if (f.burnT > 0 && R() < dt * 24) this.flame(f.x + spread(0.4), f.y + R() * FOES[f.kind].h, f.z + spread(0.4), 0.8)
      if (f.seen > 0 && f.kind === 'veilcat' && R() < dt * 10) this.add({ x: f.x + spread(0.5), y: f.y + R(), z: f.z + spread(0.5), vy: 0.6, r: 0.5, gr: 0.9, b: 1.8, a: 0.8, s0: 0.05, s1: 0.01, max: 0.7 })
    }
    for (const p of sim.fighters.values()) if (p.shell > 0) this.decals.push({ kind: 1, x: p.x, y: p.y, z: p.z, r: 0.9, h: 1, rot: 0, t: 1, extra: 0, c: [1.1, 1.0, 0.7], a: 0.8 })
  }

  /** Turns simulation events into light, dust and sound. `me` decides what shakes the camera. */
  event(e: SimEvent, sim: CombatSim, me: number) {
    const c = this.cam.view.eye, S = this.snd
    const at = (x: number, z: number): [number, number] => { const dx = x - c[0], dz = z - c[2], d = Math.hypot(dx, dz), y = this.cam.yaw; return [Math.max(0, 1 - d / 45) ** 1.5, Math.max(-0.8, Math.min(0.8, (-(dx * Math.cos(y) - dz * Math.sin(y)) / (d + 3))))] }
    const say = (n: string, x: number, z: number, k = 1, a = 0) => { const [v, p] = at(x, z); S.play(n, v * k, p, a) }
    switch (e.e) {
      case 'swing': { const p = sim.fighters.get(e.who); if (!p) return; say('swing', p.x, p.z, 1, e.n); if (e.beat && e.who === me) S.play('beat'); break }
      case 'chime': {
        const d = CHIMES[e.chime], col = toneCol(e.tone, 1.6), y = e.y + 1.2, sx = Math.sin(e.yaw), sz = Math.cos(e.yaw), [v] = at(e.x, e.z)
        if (v > 0.05) S.tone(e.tone, e.harmony, 0.5 * v)
        this.flash(e.x + sx, y, e.z + sz, 9, col, 0.35); if (e.harmony) { this.ring(e.x, e.y, e.z, 2.6, toneCol(e.tone, 2), 0.7); if (e.who === me) this.float(e.x, e.y + 2.3, e.z, 'Harmony', 'harmony') }
        const f = d.effect
        if (f.type === 'cone') { this.ring(e.x, e.y, e.z, f.range, col, 0.4, { kind: 4, rot: e.yaw, extra: f.arc }); for (let i = 0; i < 34; i++) { const a = e.yaw + spread(f.arc * 0.85), q = 9 + R() * 8; this.add({ x: e.x + Math.sin(a) * 0.8, y: y + spread(0.35), z: e.z + Math.cos(a) * 0.8, vx: Math.sin(a) * q, vy: spread(0.8), vz: Math.cos(a) * q, drag: 3.2, r: col[0] * 1.4, gr: col[1] * 1.4, b: col[2], cell: CELL.soft, s0: 0.1, s1: 0.26, a: 0.5, max: 0.42 }) } }
        else if (f.type === 'slam') { say('slam', e.x, e.z); this.ring(e.x, e.y, e.z, f.r, col, 0.5); this.ring(e.x, e.y, e.z, f.r * 0.8, col, 0.7); this.dust(e.x, e.y, e.z, 26, 3.2); this.spray(20, e.x, e.y + 0.3, e.z, 7, [0.9, 0.75, 0.4]); if (e.who === me) this.cam.kick(0.55) }
        else if (f.type === 'line') { for (let i = 0; i < 46; i++) { const q = (i / 46) * f.range + 0.6; this.add({ x: e.x + sx * q, y: y + spread(0.05), z: e.z + sz * q, vy: spread(0.3), vx: spread(0.3), vz: spread(0.3), r: 1.6, gr: 1.9, b: 2.1, cell: CELL.streak, s0: 0.12, s1: 0.01, max: 0.2 + q * 0.018 }) } this.ring(e.x, e.y, e.z, f.range, [1.2, 1.4, 1.5], 0.35, { kind: 3, rot: e.yaw, from: 0.4 }) }
        else if (f.type === 'reveal') { this.ring(e.x, e.y, e.z, f.r, [0.4, 0.7, 1.8], 1.1, { h: 5 }); if (e.who === me) this.insight = f.time }
        else if (f.type === 'shell') { say('shell', e.x, e.z); this.spray(22, e.x, y - 0.3, e.z, 2.4, [1.6, 1.4, 0.9], { g: -1, max: 0.8 }) }
        else if (f.type === 'step') { say('step2', e.x, e.z); for (let i = 0; i < 20; i++) this.add({ x: e.x + sx * i * 0.28 + spread(0.2), y: e.y + 0.4 + R() * 1.2, z: e.z + sz * i * 0.28 + spread(0.2), r: 0.5, gr: 1.5, b: 0.7, cell: CELL.leafA, a: 0.8, s0: 0.09, s1: 0.02, max: 0.5 + i * 0.015, spin: spread(6) }) }
        else if (f.type === 'bolt') say('ember', e.x, e.z)
        else if (f.type === 'pool') say('pool', e.x, e.z)
        break
      }
      case 'hit': {
        this.float(e.x, e.y + 0.5, e.z, String(e.dmg), e.crit ? 'crit' : e.by === me ? 'hit' : 'ally'); if (e.by === 0) break
        say(e.heavy ? 'heavy' : 'hit', e.x, e.z); this.spray(e.heavy ? 18 : 9, e.x, e.y, e.z, e.heavy ? 6 : 4, [2.6, 1.7, 0.7]); this.flash(e.x, e.y, e.z, 5, [1.6, 1.0, 0.4], 0.15)
        if (e.by === me) { this.stop = Math.max(this.stop, e.heavy ? 0.07 : 0.035); this.cam.kick(e.heavy ? 0.24 : 0.1) }
        break
      }
      case 'hurt': {
        const mine = e.who === me; say(e.how === 'parry' ? 'parry' : e.how === 'block' || e.how === 'shell' ? 'block' : 'hurt', e.x, e.z)
        if (e.how === 'parry') { this.spray(26, e.x, e.y, e.z, 7, [2.6, 2.2, 1.2]); this.flash(e.x, e.y, e.z, 9, [2.4, 2.0, 1.0], 0.25); if (mine) { this.stop = 0.1; this.cam.kick(0.3); this.float(e.x, e.y + 1, e.z, 'Turned', 'parry') } }
        else if (e.how === 'hit') { this.spray(9, e.x, e.y, e.z, 3.5, [1.8, 0.3, 0.15]); if (mine) { this.cam.kick(Math.min(0.6, 0.15 + e.dmg * 0.016)); this.float(e.x, e.y + 0.8, e.z, '-' + e.dmg, 'hurt') } }
        else { this.spray(8, e.x, e.y, e.z, 4, [1.8, 1.6, 1.0]); if (mine) this.cam.kick(0.14) }
        break
      }
      case 'die': this.spray(26, e.x, e.y + 0.7, e.z, 3, [0.7, 1.8, 1.6], { g: -1.4, max: 1.3, cell: CELL.soft, s0: 0.09 }); this.dust(e.x, e.y, e.z, 10, 1.6); if (e.kind === 'hushwarden') { say('great', e.x, e.z); this.cam.kick(0.9); this.ring(e.x, e.y, e.z, 14, [0.6, 1.8, 1.6], 2) } break
      case 'tell': { const f = sim.foes.get(e.foe); if (f) say(f.kind === 'bristleback' ? (e.move === 'charge' ? 'paw' : 'grunt') : f.kind === 'stalker' ? 'squawk' : f.kind === 'veilcat' ? 'hiss' : e.move === 'hush' ? 'hush' : 'toll', f.x, f.z); break }
      case 'act': { const f = sim.foes.get(e.foe); if (!f) return; if (e.move === 'slam') { say('slam', f.x, f.z); this.dust(f.x, f.y, f.z, 22, 3); const [v] = at(f.x, f.z); this.cam.kick(0.6 * v) } else if (e.move === 'charge' || e.move === 'rush') { say('grunt', f.x, f.z); this.dust(f.x, f.y, f.z, 8, 1.6) } else if (e.move === 'spit') say('dart', f.x, f.z); else if (e.move === 'sweep') say('swing', f.x, f.z, 1.4, 0); break }
      case 'stun': for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; this.add({ x: e.x + Math.cos(a) * 0.4, y: e.y + 0.2, z: e.z + Math.sin(a) * 0.4, vx: Math.cos(a), vz: Math.sin(a), vy: 0.8, cell: CELL.spark, r: 2, gr: 1.7, b: 0.7, s0: 0.1, s1: 0.02, max: 0.7 }) } break
      case 'burst': if (e.look === 'ember') { say('burst', e.x, e.z); this.spray(20, e.x, e.y, e.z, 5, [3.2, 1.2, 0.25]); this.flash(e.x, e.y, e.z, 8, [2.6, 1.0, 0.2]) } else this.spray(6, e.x, e.y, e.z, 2, [1, 1.4, 1.1]); break
      case 'aggro': { const f = sim.foes.get(e.foe); if (f) this.float(f.x, f.y + FOES[f.kind].h + 0.5, f.z, '!', 'aggro'); break }
      case 'mend': { const p = sim.fighters.get(e.who); if (p) this.float(p.x, p.y + 2, p.z, '+' + e.n, 'heal'); break }
      case 'phase': say('toll', c[0], c[2]); this.cam.kick(0.5); break
      case 'hush': this.ring(e.x, e.y, e.z, 7, [0.5, 0.62, 0.8], 0.8); break
      case 'down': case 'ring': break
    }
  }
}
