import { Renderer, PRESETS } from './gfx/renderer.ts'
import { buildMountain, buildHollow, buildStair } from './world/scene.ts'
import { envAt } from './world/env.ts'
const c = document.getElementById('view') as HTMLCanvasElement
c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh'
const R = new Renderer(c); R.setQuality(PRESETS.high)
const S: any = {}
;(window as any).shot = async (zone: 'mountain' | 'hollow' | 'stair', eye: any, at: any, time: number, fov = 0.9) => {
  S[zone] ??= zone === 'mountain' ? await buildMountain(R, () => {}) : zone === 'hollow' ? buildHollow(R) : buildStair(R)
  const s = S[zone], env = envAt(time, zone, 5, 1), t0 = performance.now()
  const L = [...s.lamps].sort((a: any, b: any) => Math.hypot(a.x - at[0], a.z - at[2]) - Math.hypot(b.x - at[0], b.z - at[2])).slice(0, 12)
  R.frame({ eye, at, fov, roll: 0 }, env, 5, s.items, s.batches, s.water, new Float32Array(12), 0, [], env.night > 0.2 ? L : [], { hurt: 0, hush: 0, fade: 0, insight: 0 })
  const px = new Uint8Array(4); R.gl.readPixels(0, 0, 1, 1, R.gl.RGBA, R.gl.UNSIGNED_BYTE, px)
  return { ms: Math.round(performance.now() - t0), ...R.stats, err: R.gl.getError() }
}
;(window as any).ready = true
