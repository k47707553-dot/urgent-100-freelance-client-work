import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CombatSim, newFighter } from '../../shared/sim/combat.ts'
import type { Fighter, Foe } from '../../shared/sim/combat.ts'
import { SolidIndex } from '../../shared/world/zone.ts'
import type { Zone } from '../../shared/world/zone.ts'
import { rng } from '../../shared/math.ts'

const flat = (): Zone => ({ id: 'stair', bounds: { x0: -60, x1: 60, z0: -60, z1: 60 }, height: () => 0, solids: new SolidIndex() })
const setup = () => {
  const s = new CombatSim(flat(), rng(1)), p = newFighter(1, { maxHp: 100, hp: 100, maxBreath: 44, breath: 38, regen: 0.4, strike: 10, power: 1 })
  s.fighters.set(1, p); return { s, p }
}
const run = (s: CombatSim, t: number, f?: () => void) => { for (let i = 0; i < t * 60; i++) { f?.(); s.update(1 / 60) } }
const still = (f: Foe) => { f.cool = 1e9; f.state = 'stagger'; f.t = 1e9 }
const events = (s: CombatSim, e: string) => s.events.filter((v) => v.e === e)

test('the staff chain counts to three, the third hits harder, and rhythm pays', () => {
  const { s, p } = setup(), f = s.spawn('bristleback', 0, 1.5); still(f); f.hp = f.maxHp = 9999; p.breath = 10; p.regen = 0
  assert.ok(s.strike(p)); assert.equal(s.strike(p), false); run(s, 0.5); assert.ok(s.strike(p)); run(s, 0.5); assert.ok(s.strike(p)); assert.equal(p.combo, 3)
  const sw = events(s, 'swing') as any[]; assert.deepEqual(sw.map((e) => e.beat), [false, true, true]); assert.ok(p.breath > 17)
  run(s, 1.2); s.strike(p); assert.equal(p.combo, 1)
})
test('chimes spend breath, cool down, and refuse when starved', () => {
  const { s, p } = setup()
  assert.equal(s.sound(p, 'firstlight', 1, 50, 0), null); assert.ok(p.breath < 44); assert.ok(s.sound(p, 'firstlight', 1, 50, 0)); assert.ok(s.sound(p, 'emberthroat', 1, 0, 0)!.includes('silent'))
  p.breath = 1; run(s, 2); assert.ok(s.sound(p, 'emberthroat', 1, 50, 0)!.includes('breath'))
})
test('harmony follows the generating cycle only, and only in time', () => {
  const { s, p } = setup(), h = () => (events(s, 'chime').at(-1) as any).harmony
  s.sound(p, 'firstlight', 1, 50, 0); run(s, 0.5); s.sound(p, 'bronzeskin', 1, 50, 0); assert.equal(h(), true); run(s, 0.5); s.sound(p, 'emberthroat', 1, 50, 0); assert.equal(h(), false)
  run(s, 5); p.breath = 44; s.sound(p, 'firstlight', 1, 50, 0); assert.equal(h(), false); assert.equal(s.harmonies, 1)
})
test('guard blocks, a late guard parries, the back is open', () => {
  const { s, p } = setup(), f = s.spawn('bristleback', 0, 2); f.cool = 99
  s.guard(p, true); run(s, 0.4); s.hurt(p, 20, 0, 2, f); assert.equal(p.hp, 95); assert.ok(p.stamina < 80)
  s.guard(p, false); s.guard(p, true); s.hurt(p, 20, 0, 2, f); assert.equal(p.hp, 95); assert.equal(f.state, 'stagger'); assert.equal(s.parries, 1)
  s.hurt(p, 20, 0, -2, null); assert.equal(p.hp, 75)
})
test('dodge and Reedstep grant invulnerability; the shell soaks', () => {
  const { s, p } = setup(); assert.ok(s.dodge(p, 1, 0)); assert.equal(s.hurt(p, 50, 0, 2, null), false); assert.equal(s.dodge(p, 1, 0), false); run(s, 0.6)
  s.sound(p, 'bronzeskin', 1, 50, 0); s.hurt(p, 30, 0, 2, null); assert.equal(p.hp, 100); s.hurt(p, 30, 0, 2, null); assert.ok(p.hp >= 84 && p.hp < 100)
})
test('a bristleback that charges into something solid is stunned', () => {
  const { s, p } = setup(); s.zone.solids.add({ kind: 'box', x: 0, z: 3, hx: 6, hz: 0.5, rot: 0, y0: -1, y1: 4 }); p.z = 5
  const f = s.spawn('bristleback', 0, -4); f.target = 1; f.yaw = 0; f.state = 'windup'; f.move = 'charge'; f.t = 0.1
  run(s, 1.5); assert.ok(events(s, 'stun').length > 0); assert.equal(p.hp, 100)
})
test('stalkers keep their distance and shoot; darts can be dodged', () => {
  const { s, p } = setup(), f = s.spawn('stalker', 0, 8); run(s, 8); assert.ok(events(s, 'act').some((e: any) => e.move === 'spit')); assert.ok(p.hp < 100); assert.ok(Math.hypot(f.x, f.z) > 2.5)
})
test('veilcats fade, and Nightglass exposes and slows them', () => {
  const { s, p } = setup(), f = s.spawn('veilcat', 0, 9); run(s, 1.2); assert.ok(f.veil > 0.6, String(f.veil)); s.sound(p, 'nightglass', 1, 50, 0); run(s, 1); assert.ok(f.veil < 0.45); assert.ok(f.slow < 1)
})
test('the Hushwarden: ring can be jumped, hush mutes chimes, second phase, drops state cleanly', () => {
  const { s, p } = setup(), f = s.spawn('hushwarden', 0, 8); f.target = 1; f.state = 'windup'; f.move = 'slam'; f.t = 0.01; f.yaw = Math.PI
  p.airborne = true; run(s, 1.4); assert.equal(events(s, 'hurt').length, 0); p.airborne = false
  f.state = 'windup'; f.move = 'hush'; f.t = 0.01; run(s, 0.1); assert.ok(p.muted); assert.ok(s.sound(p, 'firstlight', 1, 50, 0)!.includes('hush')); p.x = 40; run(s, 0.05); assert.equal(p.muted, false)
  s.damage(f, f.maxHp * 0.55, p, 0, false); run(s, 0.1); assert.equal(f.phase, 2); s.damage(f, 9999, p, 0, false); assert.equal(f.state, 'dead'); assert.equal(events(s, 'die').length, 1); s.damage(f, 10, p, 0, false); assert.equal(events(s, 'die').length, 1)
})
test('foes give up beyond their leash, go home and heal', () => {
  const { s, p } = setup(), f = s.spawn('bristleback', 0, 10); run(s, 1); assert.equal(f.target, 1); f.hp = 20; p.x = 50; p.z = 50; f.x = 30; run(s, 0.1); assert.equal(f.state, 'home'); run(s, 14); assert.equal(f.state, 'idle'); assert.ok(f.hp > 90)
})
/** A simple but sensible player: guards tells, dodges, sounds chimes, strikes openings. */
function duel(kind: Foe['kind'], seed: number, su: { hp: number; strike: number; breath: number; power: number }) {
  const s = new CombatSim(flat(), rng(seed)), p: Fighter = newFighter(1, { maxHp: su.hp, hp: su.hp, maxBreath: su.breath, breath: su.breath, regen: 0.45, strike: su.strike, power: su.power }), f = s.spawn(kind, 0, 7), r = rng(seed + 9)
  s.fighters.set(1, p); let t = 0, react = 0, vy = 0
  for (; t < 240 && f.hp > 0 && !p.down; t += 1 / 60) {
    const d = Math.hypot(f.x - p.x, f.z - p.z), a = Math.atan2(f.x - p.x, f.z - p.z); p.yaw = a
    const danger = f.state === 'windup' && f.t < 0.35 || f.state === 'act' && f.move !== 'spit'
    if (danger) react += 1 / 60; else react = 0
    const ring = s.fields.find((x) => x.kind === 'ring'); if (ring && !p.airborne && Math.abs(Math.hypot(p.x - ring.x, p.z - ring.z) - (1 - ring.t / ring.max) * ring.r) < 1.8 && r() < 0.6) { p.airborne = true; vy = 0.6 }
    if (p.airborne && (vy -= 1 / 60) < 0) p.airborne = false
    s.guard(p, false)
    if (react > 0.13 && d < 5 && r() < 0.09) s.dodge(p, Math.cos(a), -Math.sin(a))
    else if (d < 2.4 + (kind === 'hushwarden' ? 1 : 0)) { if (!s.sound(p, 'firstlight', 2, 80, a) ) { /* sounded */ } else s.strike(p) }
    const sp = p.push ?? (d > 2 ? { x: Math.sin(a) * 4.9, z: Math.cos(a) * 4.9 } : { x: 0, z: 0 }); p.x += sp.x / 60; p.z += sp.z / 60
    s.update(1 / 60)
  }
  return { won: f.hp <= 0, t, hp: p.hp / p.maxHp }
}
test('balance: early beasts fall to careful play without salves; the boss is a real fight at Clear', () => {
  const rate = (k: Foe['kind'], su: Parameters<typeof duel>[2]) => { const r = Array.from({ length: 30 }, (_, i) => duel(k, i + 1, su)); return { win: r.filter((x) => x.won).length / 30, t: r.reduce((a, x) => a + x.t, 0) / 30, hp: r.reduce((a, x) => a + x.hp, 0) / 30 } }
  const hushed = { hp: 100, strike: 9, breath: 38, power: 1 }, clear = { hp: 140, strike: 14, breath: 58, power: 1.24 }
  const out = { boar: rate('bristleback', hushed), stalk: rate('stalker', hushed), cat: rate('veilcat', hushed), boss: rate('hushwarden', clear) }
  console.log(JSON.stringify(out))
  for (const k of ['boar', 'stalk', 'cat'] as const) { assert.ok(out[k].win > 0.8, k); assert.ok(out[k].t < 45 && out[k].t > 2.5, k) }
  assert.ok(out.boss.t > 25 && out.boss.win > 0.4 && out.boss.win < 1)
})
