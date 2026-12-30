import { Renderer, PRESETS } from './gfx/renderer.ts'
import { buildMountain, buildHollow, buildStair } from './world/scene.ts'
import { envAt } from './world/env.ts'
import { Person, Creature } from './char/actor.ts'
import { heroLook } from './char/human.ts'
import { NPCS } from '../shared/data/npcs.ts'
import { mountainHeight } from '../shared/world/terrain.ts'
const c = document.getElementById('view') as HTMLCanvasElement
c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh'
const R = new Renderer(c); R.setQuality(PRESETS.high)
const S: any = {}
;(window as any).shot = async (zone: 'mountain' | 'hollow' | 'stair', eye: any, at: any, time: number, fov = 0.9, cast: any[] = []) => {
  S[zone] ??= zone === 'mountain' ? await buildMountain(R, () => {}) : zone === 'hollow' ? buildHollow(R) : buildStair(R)
  const s = S[zone], env = envAt(time, zone, 5, 1), t0 = performance.now()
  const L = [...s.lamps].sort((a: any, b: any) => Math.hypot(a.x - at[0], a.z - at[2]) - Math.hypot(b.x - at[0], b.z - at[2])).slice(0, 12)
  const extra: any[] = []
  for (const q of cast) {
    const y = zone === 'mountain' ? mountainHeight(q.x, q.z) : 0
    if (q.foe) { const k = new Creature(R, q.foe, 1); const f: any = { state: 'idle', t: 1, move: '', vx: 0, vz: 0, veil: 0, x: q.x, y, z: q.z, yaw: q.yaw ?? 0, burnT: 0, slowT: 0, hp: 1, ...q.s }; for (let i = 0; i < 50; i++) k.update(f, 1 / 40, 0); extra.push(k.item) }
    else { const look = q.who === 'hero' ? heroLook(q.robe ?? 'plain') : { ...(NPCS as any)[q.who].look, tool: q.tool }; const p = new Person(R, q.who, look, 1, q.s); const at0 = q.s?.at ?? 0; for (let i = 0; i < 60; i++) { p.s.at = q.s?.act ? Math.max(0, at0 - (59 - i) / 60) : 0; const act = p.s.act; if (q.s?.act && at0 - (59 - i) / 60 < 0) p.s.act = null; p.update(q.x, y, q.z, q.yaw ?? 0, 1 / 60, q.spin ?? 0); p.s.act = act } p.item.blink = 0; extra.push(p.item) }
  }
  R.frame({ eye, at, fov, roll: 0 }, env, 5, [...s.items, ...extra], s.batches, s.water, new Float32Array(12), 0, [], env.night > 0.2 ? L : [], { hurt: 0, hush: 0, fade: 0, insight: 0 })
  const px = new Uint8Array(4); R.gl.readPixels(0, 0, 1, 1, R.gl.RGBA, R.gl.UNSIGNED_BYTE, px)
  return { ms: Math.round(performance.now() - t0), ...R.stats, err: R.gl.getError() }
}
;(window as any).ready = true
