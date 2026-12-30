import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeHollow, makeMountain, makeStair, CAVE_DOOR, CHIME_STONES, STAIR_ROOMS } from '../../shared/world/zones.ts'
import { BRIDGE, PATHS, SPOTS } from '../../shared/world/layout.ts'
import { NODES, STONES } from '../../shared/data/world.ts'
import { DENS } from '../../shared/data/foes.ts'
import { NPCS } from '../../shared/data/npcs.ts'
import { pushOut } from '../../shared/world/zone.ts'
import { move, newMover, SPEED, BODY_R } from '../../shared/sim/mover.ts'
import type { Zone } from '../../shared/world/zone.ts'

const zone = makeMountain()
const idle = { mx: 0, mz: 0, sprint: false, jump: false, guard: false }
const at = (z: Zone, x: number, zz: number) => { const m = newMover(x, z.height(x, zz), zz); for (let i = 0; i < 20; i++) move(m, { ...idle }, z, 1 / 60); return m }
/** Walks toward a point as a player would, and reports how close it got. */
function walk(z: Zone, m: ReturnType<typeof newMover>, x: number, zz: number, secs: number, sprint = false) {
  let best = 1e9
  for (let i = 0; i < secs * 60; i++) {
    const dx = x - m.x, dz = zz - m.z, d = Math.hypot(dx, dz)
    best = Math.min(best, d)
    if (d < 0.8) break
    move(m, { ...idle, mx: dx / d, mz: dz / d, sprint }, z, 1 / 60)
    assert.ok(Number.isFinite(m.x + m.y + m.z))
    assert.ok(m.y > z.height(m.x, m.z) - 0.4, `fell through ground at ${m.x},${m.z}`)
  }
  return best
}

test('runs at the intended speed, stops quickly, does not drift', () => {
  const m = at(zone, 6, 6)
  for (let i = 0; i < 40; i++) move(m, { ...idle, mz: 1 }, zone, 1 / 60)
  assert.ok(Math.abs(Math.hypot(m.vx, m.vz) - SPEED.run) < 0.1)
  for (let i = 0; i < 15; i++) move(m, { ...idle }, zone, 1 / 60)
  assert.ok(Math.hypot(m.vx, m.vz) < 0.01)
  const x = m.x; for (let i = 0; i < 120; i++) move(m, { ...idle }, zone, 1 / 60)
  assert.ok(Math.abs(m.x - x) < 1e-3)
})
test('movement does not depend on frame rate', () => {
  const run = (fps: number) => { const m = at(zone, 6, 6); for (let i = 0; i < fps * 2; i++) move(m, { ...idle, mz: 1 }, zone, 1 / fps); return m }
  const a = run(30), b = run(120)
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.15)
})
test('jumps about 1.3 m, lands, and reports the landing once', () => {
  const m = at(zone, 6, 6), y0 = m.y
  let top = 0
  move(m, { ...idle, jump: true }, zone, 1 / 60)
  assert.ok(m.jumped && !m.grounded)
  for (let i = 0; i < 90; i++) { move(m, { ...idle }, zone, 1 / 60); top = Math.max(top, m.y - y0) }
  assert.ok(top > 1.1 && top < 1.5, String(top))
  assert.ok(m.grounded && m.landed > 3)
})
test('cannot pass through any building wall or tree from any side', () => {
  for (const c of [...zone.solids.all].filter((c) => c.y1 - zone.height(c.x, c.z) > 1.2).slice(0, 260)) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const r = (c.kind === 'circle' ? c.r : Math.hypot(c.hx, c.hz)) + 1.5
    const m = at(zone, c.x + dx * r, c.z + dz * r)
    if (pushOut(c, m.x, m.z, BODY_R)) continue
    for (let i = 0; i < 90; i++) move(m, { ...idle, mx: -dx, mz: -dz, sprint: true }, zone, 1 / 30)
    if (m.y > c.y1 - 0.5 || c.y0 > m.y + 1.7) continue
    const p = pushOut(c, m.x, m.z, BODY_R)
    assert.ok(!p || p.depth < 0.06, `inside a solid at ${c.x.toFixed(1)},${c.z.toFixed(1)}`)
  }
})
test('every path can be walked end to end, both ways', () => {
  for (const p of PATHS) for (const pts of [p, [...p].reverse()]) {
    const m = at(zone, pts[0][0], pts[0][1])
    for (const [x, z] of pts.slice(1)) { const d = walk(zone, m, x, z, 40); assert.ok(d < 1.6, `stuck ${d.toFixed(1)} m from ${x},${z} at ${m.x.toFixed(1)},${m.z.toFixed(1)}`) }
  }
})
test('the bridge carries you above the stream', () => {
  const m = at(zone, -52, 12.5)
  walk(zone, m, -66, 13, 12)
  assert.ok(Math.abs(m.y - BRIDGE.y) < 0.1, String(m.y))
})
test('the rim cannot be climbed out of', () => {
  for (let a = 0; a < 6.28; a += 0.4) {
    const m = at(zone, Math.cos(a) * 170, Math.sin(a) * 170)
    for (let i = 0; i < 900; i++) move(m, { ...idle, mx: Math.cos(a), mz: Math.sin(a), sprint: true, jump: i % 30 === 0 }, zone, 1 / 30)
    assert.ok(Math.abs(m.x) <= 228.01 && Math.abs(m.z) <= 228.01)
  }
})
test('quest spots, people, plants and dens stand on open, reachable ground', () => {
  const pts: [string, number, number][] = [
    ...Object.entries(NPCS).flatMap(([k, n]) => [[k, ...n.day.at], [k + ' night', ...n.night.at]] as [string, number, number][]),
    ...DENS.map((d) => [d.id, d.x, d.z] as [string, number, number]), ['start', ...SPOTS.start],
    ['deadBell', 121, 9], ['crate', ...SPOTS.crate],
  ]
  for (const [k, x, z] of pts) for (const c of zone.solids.near(x, z, 0.3)) if (c.y1 > zone.height(x, z) + 0.6 && c.y0 < zone.height(x, z) + 1.5) assert.ok(!pushOut(c, x, z, 0.3), `${k} is inside a solid`)
  // Gather nodes and stones must be reachable within arm's length from some side.
  for (const n of [...NODES, ...STONES]) {
    const free = [0, 1, 2, 3, 4, 5, 6, 7].some((i) => { const x = n.x + Math.cos(i * 0.785) * 1.2, z = n.z + Math.sin(i * 0.785) * 1.2; return !zone.solids.near(x, z, BODY_R).some((c) => c.y1 > zone.height(x, z) + 0.5 && pushOut(c, x, z, BODY_R)) })
    assert.ok(free, `${n.id} is walled in`)
  }
})
test('the hollow is closed until the bronze door opens', () => {
  const h = makeHollow()
  const m = at(h, 0, 2)
  walk(h, m, -3, -14, 10); walk(h, m, 0, -26, 10); walk(h, m, 3, -44, 10)
  assert.ok(m.z > CAVE_DOOR.z, 'walked through the door')
  h.solids.removeTag('caveDoor')
  walk(h, m, 2.6, -37, 10); walk(h, m, 4, -44, 10); assert.ok(walk(h, m, 2, -60, 15) < 1.6)
  for (const [x, z] of CHIME_STONES) assert.ok(h.height(x, z) < 1.8, 'a chime stone is in the wall')
})
test('the Drowned Stair can be walked from top to bottom without falling in', () => {
  const s = makeStair(), m = at(s, 0, 0)
  for (const r of STAIR_ROOMS) { assert.ok(walk(s, m, r.x, r.z, 25) < 1); assert.ok(Math.abs(m.y - r.y) < 0.2) }
  for (let a = 0; a < 6.28; a += 0.3) { const q = at(s, 0, -92); for (let i = 0; i < 300; i++) move(q, { ...idle, mx: Math.cos(a), mz: Math.sin(a), sprint: true, jump: i % 20 === 0 }, s, 1 / 30); assert.ok(q.y > -0.6, `fell in at ${a}`) }
})
