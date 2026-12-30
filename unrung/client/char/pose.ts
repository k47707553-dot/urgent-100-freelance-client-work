import type { Idle } from '../../shared/data/npcs.ts'
import { clamp, damp, lerp, smooth } from '../../shared/math.ts'
import type { V3 } from '../gfx/math3.ts'
import { norm } from '../gfx/math3.ts'
import type { BoneName } from './rig.ts'
import { B, CH, HUMAN, NCH, Skeleton } from './rig.ts'

export type Act = 'strike1' | 'strike2' | 'strike3' | 'cast' | 'slam' | 'brace' | 'roll' | 'hit' | 'land' | 'gather' | 'ring' | 'drink' | 'mace1' | 'mace2' | 'macerush' | 'machush'
export interface MotionState {
  speed: number; grounded: boolean; vy: number; wade: number; armed: boolean; guard: boolean; down: boolean
  act: Act | null; at: number; idle: Idle | 'meditate'; talk: boolean; tool: 'staff' | 'cane' | 'hammer' | 'broom' | 'none'; look: number; lookUp: number; giant?: boolean; lean: number
}
export const still = (o: Partial<MotionState> = {}): MotionState => ({ speed: 0, grounded: true, vy: 0, wade: 0, armed: false, guard: false, down: false, act: null, at: 0, idle: 'stand', talk: false, tool: 'none', look: 0, lookUp: 0, lean: 0, ...o })
export const ACT_TIME: Record<Act, number> = { strike1: 0.42, strike2: 0.42, strike3: 0.62, cast: 0.5, slam: 0.6, brace: 0.5, roll: 0.36, hit: 0.32, land: 0.26, gather: 1.0, ring: 1.0, drink: 0.9, mace1: 0.9, mace2: 0.9, macerush: 0.9, machush: 1 }

type Key = [number, Partial<Record<BoneName, V3>> & { h?: V3; d?: V3; l?: V3; y?: number; gs?: number }]
/** Authored strikes. Hands and staff are placed in chest space; the arms follow by inverse kinematics. */
const STRIKES: Record<'strike1' | 'strike2' | 'strike3', Key[]> = {
  strike1: [
    [0, { h: [-0.24, 1.32, 0.1], d: [-0.8, 0.5, -0.35], chest: [0.05, -0.45, 0], spine: [0.08, -0.25, 0], thighL: [-0.35, 0, 0.05], shinL: [0.4, 0, 0], thighR: [0.2, 0, -0.1], shinR: [0.35, 0, 0] }],
    [0.1, { h: [-0.06, 1.22, 0.42], d: [-0.15, 0.12, 1], chest: [0.12, 0.05, 0], spine: [0.16, 0.05, 0], thighL: [-0.75, 0, 0.05], shinL: [0.75, 0, 0], thighR: [0.5, 0, -0.1], shinR: [0.25, 0, 0] }],
    [0.18, { h: [0.14, 1.14, 0.36], d: [0.9, -0.1, 0.4], chest: [0.12, 0.4, 0.04], spine: [0.16, 0.25, 0], thighL: [-0.8, 0, 0.05], shinL: [0.8, 0, 0], thighR: [0.55, 0, -0.1], shinR: [0.25, 0, 0] }],
    [0.42, { h: [0.16, 1.12, 0.3], d: [0.95, -0.15, 0.05], chest: [0.08, 0.35, 0.03], spine: [0.12, 0.2, 0], thighL: [-0.55, 0, 0.05], shinL: [0.6, 0, 0], thighR: [0.35, 0, -0.1], shinR: [0.35, 0, 0] }],
  ],
  strike2: [
    [0, { h: [0.17, 1.12, 0.3], d: [0.9, -0.3, 0], chest: [0.1, 0.45, 0], spine: [0.12, 0.25, 0], thighL: [-0.5, 0, 0.05], shinL: [0.6, 0, 0], thighR: [0.2, 0, -0.1], shinR: [0.4, 0, 0] }],
    [0.1, { h: [0, 1.2, 0.44], d: [0.15, 0.1, 1], chest: [0.12, 0, 0], spine: [0.15, 0, 0], thighL: [0.1, 0, 0.05], shinL: [0.35, 0, 0], thighR: [-0.55, 0, -0.1], shinR: [0.65, 0, 0] }],
    [0.18, { h: [-0.2, 1.3, 0.34], d: [-0.85, 0.35, 0.4], chest: [0.02, -0.45, -0.05], spine: [0.1, -0.25, 0], thighL: [0.4, 0, 0.05], shinL: [0.3, 0, 0], thighR: [-0.8, 0, -0.1], shinR: [0.8, 0, 0] }],
    [0.42, { h: [-0.22, 1.34, 0.22], d: [-0.9, 0.45, 0], chest: [0, -0.4, -0.04], spine: [0.08, -0.2, 0], thighL: [0.3, 0, 0.05], shinL: [0.35, 0, 0], thighR: [-0.6, 0, -0.1], shinR: [0.65, 0, 0] }],
  ],
  strike3: [
    [0, { h: [-0.08, 1.6, 0.16], d: [-0.2, 0.8, -0.5], chest: [-0.15, -0.1, 0], spine: [-0.12, 0, 0], y: 0.1, thighL: [-0.6, 0, 0.05], shinL: [0.9, 0, 0], thighR: [0.1, 0, -0.1], shinR: [0.6, 0, 0] }],
    [0.08, { h: [-0.04, 1.62, 0.26], d: [0, 1, 0.1], chest: [-0.1, 0, 0], spine: [-0.05, 0, 0], y: 0.12, thighL: [-0.9, 0, 0.05], shinL: [0.9, 0, 0], thighR: [0.3, 0, -0.1], shinR: [0.6, 0, 0] }],
    [0.17, { h: [0, 1.12, 0.5], d: [0, -0.05, 1], chest: [0.3, 0, 0], spine: [0.35, 0, 0], y: 0, thighL: [-1.1, 0, 0.05], shinL: [1.1, 0, 0], thighR: [0.7, 0, -0.1], shinR: [0.35, 0, 0] }],
    [0.4, { h: [0, 1.08, 0.48], d: [0, -0.12, 1], chest: [0.3, 0, 0], spine: [0.35, 0, 0], thighL: [-1.1, 0, 0.05], shinL: [1.15, 0, 0], thighR: [0.7, 0, -0.1], shinR: [0.4, 0, 0] }],
    [0.62, { h: [-0.08, 1.05, 0.34], d: [0.2, 0.5, 0.8], chest: [0.1, 0, 0], spine: [0.12, 0, 0], thighL: [-0.5, 0, 0.05], shinL: [0.6, 0, 0], thighR: [0.3, 0, -0.1], shinR: [0.4, 0, 0] }],
  ],
}
const ease = (t: number) => t * t * (3 - 2 * t)

/** Procedural human motion: a target pose is written every frame, then followed smoothly so nothing snaps. */
export class HumanMotion {
  sk = new Skeleton(HUMAN)
  private out = new Float32Array(NCH)
  private tgt = new Float32Array(NCH)
  private phase = 0
  private armed = 0
  private first = true
  /** Set when a foot lands: 1 left, 2 right. Cleared by the reader. */
  step = 0
  private last = 0
  clock: number
  stepLen = 1
  constructor(seed = 0) { this.clock = seed * 7.3 }

  private set(b: BoneName, x: number, y = 0, z = 0) { const i = B[b] * 3, p = this.tgt; p[i] = x; p[i + 1] = y; p[i + 2] = z }
  private add(b: BoneName, x: number, y = 0, z = 0) { const i = B[b] * 3, p = this.tgt; p[i] += x; p[i + 1] += y; p[i + 2] += z }
  private hold(h: V3, d: V3, grip = 1, gs = -0.22) { const p = this.tgt; p[CH.wk] = 1; p[CH.hx] = h[0]; p[CH.hy] = h[1]; p[CH.hz] = h[2]; p[CH.dx] = d[0]; p[CH.dy] = d[1]; p[CH.dz] = d[2]; p[CH.lk] = grip; p[CH.lg] = grip; p[CH.gs] = gs }
  private left(l: V3, k = 1) { const p = this.tgt; p[CH.lk] = k; p[CH.lg] = 0; p[CH.lx] = l[0]; p[CH.ly] = l[1]; p[CH.lz] = l[2] }

  update(s: MotionState, dt: number): Float32Array {
    const p = this.tgt, sp = s.speed / this.stepLen
    this.clock += dt
    const t = this.clock, br = Math.sin(t * 1.7), slow = Math.sin(t * 0.53 + 1)
    p.fill(0); p[CH.dy] = 1; p[CH.hx] = -0.28; p[CH.hy] = 0.9; p[CH.hz] = 0.05; p[CH.lx] = 0.27; p[CH.ly] = 0.9; p[CH.lz] = 0.05
    let rate = 14
    const run = smooth(2.6, 4.4, sp), dash = smooth(5.4, 7.2, sp), go = smooth(0.15, 0.9, sp)
    // Stride length grows with speed, so feet track the ground instead of skating.
    this.phase += (dt * sp * Math.PI * 2) / lerp(1.45, lerp(2.7, 3.7, dash), run)
    const f = this.phase, S = Math.sin(f), C = Math.cos(f)
    const half = Math.floor(f / Math.PI)
    if (half !== this.last) { if (go > 0.3 && s.grounded) this.step = half % 2 ? 1 : 2; this.last = half }

    // ---- Standing
    const w0 = 1 - go
    this.set('spine', 0.02 + 0.012 * br, 0, 0.015 * slow); this.set('chest', 0.01 * br, 0.03 * slow * w0, 0)
    this.set('armL', 0.04 + 0.01 * br, 0, 0.05); this.set('armR', 0.04 + 0.01 * br, 0, -0.05); this.set('foreL', -0.18); this.set('foreR', -0.18)
    this.set('thighL', -0.03 * w0, 0.12 * w0, 0.035 * w0); this.set('thighR', 0.03 * w0, -0.12 * w0, -0.035 * w0); this.set('shinL', 0.05 * w0); this.set('shinR', 0.03 * w0)
    this.set('hips', 0, 0, 0.02 * slow * w0); p[CH.x] = 0.012 * slow * w0; p[CH.plant] = 1
    // ---- Moving
    if (go > 0) {
      const A = lerp(0.42, lerp(0.78, 1.0, dash), run) * go, off = lerp(0.04, 0.22, run) * go
      const leg = (side: 'L' | 'R', q: number) => {
        const s1 = Math.sin(q), c1 = Math.cos(q + 0.3 * run), th = -A * s1 - off, kn = lerp(0.1 + 0.8 * Math.max(0, c1) ** 1.4, 0.3 + lerp(1.35, 1.7, dash) * Math.max(0, c1) ** 1.2, run) * go
        this.set(`thigh${side}`, th); this.set(`shin${side}`, kn); this.set(`foot${side}`, clamp(-(th + kn) * 0.45 + (s1 < -0.4 ? 0.35 : 0), -0.4, 0.6) * go)
      }
      leg('L', f); leg('R', f + Math.PI)
      const arm = lerp(0.34, lerp(0.75, 0.95, dash), run) * go
      this.set('armL', S * arm + 0.05, 0, lerp(0.07, 0.16, run)); this.set('armR', -S * arm + 0.05, 0, -lerp(0.07, 0.16, run))
      this.set('foreL', -lerp(0.3, 1.25, run) - S * 0.15 * -1); this.set('foreR', -lerp(0.3, 1.25, run) + S * 0.15 * -1)
      const tw = lerp(0.1, 0.2, run) * go
      this.set('hips', lerp(0.02, 0.06, run) * go, -S * tw, C * 0.035 * go - s.lean * 0.5); this.set('spine', lerp(0.05, lerp(0.16, 0.26, dash), run) * go, S * tw * 0.8, -C * 0.025 * go - s.lean * 0.3); this.set('chest', 0.05 * run, S * tw * 1.3, 0); this.set('head', -lerp(0.03, 0.2, run) * go, -S * tw * 0.7, s.lean * 0.4)
      p[CH.y] = lerp(0, -0.075 + 0.07 * Math.abs(S), run) * go; p[CH.plant] = 1 - run; rate = lerp(14, 26, run)
    }
    this.set('hair', 0.05 + sp * 0.075 + 0.05 * Math.sin(t * 7) * go + 0.03 * br, 0, 0.04 * slow + S * 0.1 * go)
    // ---- Tools and stance
    if (s.tool === 'staff') {
      if (s.armed) {
        if (sp < 0.4) { this.hold([-0.1, 1.06, 0.3], [0.32, 0.72, 0.5], 1, -0.16); this.set('chest', 0.05 + 0.012 * br, -0.28, 0); this.set('head', 0, 0.3, 0); this.set('thighL', -0.42, 0.1, 0.1); this.set('shinL', 0.5); this.set('footL', -0.08); this.set('thighR', 0.1, -0.35, -0.14); this.set('shinR', 0.42); this.set('footR', -0.4) }
        else { this.hold([-0.27, 1.02, 0.1 + S * 0.1 * go], [0.12, 0.2, 1], 0, 0.0) }
      } else if (s.idle === 'lean' || s.talk) { /* holstered */ }
    } else if (s.tool === 'cane') { const g = go > 0.2 ? Math.sin(f) * 0.12 : 0; this.hold([-0.27, 0.9, 0.2 + g], [0, 1, g * 0.6], 0, 0); this.add('spine', 0.08); this.add('head', -0.04) }
    else if (s.giant) { this.hold([-0.34, 0.98, 0.16], [0.1, 0.55, 0.8], 0, -0.1); this.add('spine', 0.14 + 0.02 * br); this.add('head', 0.04 + 0.03 * slow); this.add('armL', 0, 0, 0.16) }
    if (s.idle === 'hammer' && !s.talk && go < 0.1) {
      const q = (t * 0.85) % 1, up = q < 0.55 ? ease(q / 0.55) : 1 - ease(clamp((q - 0.55) / 0.13, 0, 1))
      this.hold([-0.16, 1.02 + up * 0.52, 0.42 - up * 0.2], [0.1, 0.25 + up * 0.9, 1 - up * 1.2], 0, 0); this.left([0.16, 1.03, 0.4]); this.set('spine', 0.28 - up * 0.2, 0, 0); this.set('chest', 0.1, -up * 0.2, 0); this.set('head', 0.24, 0.05, 0); rate = 22
      this.set('thighL', -0.3, 0, 0.08); this.set('shinL', 0.3)
    } else if (s.tool === 'hammer') this.hold([-0.29, 0.86, 0.08], [0, 0.25, 1], 0, 0)
    if (s.tool === 'broom') {
      if (s.talk || s.idle !== 'sweep') this.hold([-0.26, 1.12, 0.2], [0, 1, 0.02], 0, 0.2)
      else { const q = Math.sin(t * 2.1); this.hold([-0.05 + q * 0.1, 1.12, 0.3], [-0.05 - q * 0.42, 1, -0.45], 1, 0.35); this.set('spine', 0.2, q * 0.2, 0); this.set('head', 0.25, 0, 0) }
    }
    if ((s.idle === 'sit' || s.idle === 'meditate') && go < 0.1) {
      for (const [side, k] of [['L', 1], ['R', -1]] as const) { this.set(`thigh${side}`, -1.42, 0, k * 0.82); this.set(`shin${side}`, 0.12, 0, k * -2.15); this.set(`foot${side}`, 0.5, 0, 0) }
      p[CH.y] = -0.79 + 0.004 * br; p[CH.plant] = 0; this.set('skF', -1.25); this.set('skB', 0.25); this.set('skL', 0, 0, 1.0); this.set('skR', 0, 0, -1.0)
      const m = s.idle === 'meditate'; this.set('spine', m ? 0.03 + 0.02 * br : 0.14, 0, 0); this.set('chest', m ? -0.02 + 0.015 * br : 0.05, 0, 0); this.set('head', m ? 0.12 : 0.05 + 0.05 * slow, m ? 0 : 0.2 * slow, 0)
      this.left([0.055, 0.98 + (m ? 0.02 * br : 0), 0.19]); p[CH.wk] = 1; p[CH.hx] = -0.055; p[CH.hy] = 0.975; p[CH.hz] = 0.21; p[CH.gs] = 0
    } else if (s.idle === 'lean' && go < 0.1) { this.set('spine', -0.04, 0, 0.06); this.left([-0.08, 1.2, 0.17]); p[CH.wk] = 1; p[CH.hx] = 0.09; p[CH.hy] = 1.17; p[CH.hz] = 0.19; this.set('thighR', -0.22, -0.15, -0.02); this.set('shinR', 0.3) }
    if (s.talk) {
      const g = Math.max(0, Math.sin(t * 1.3)) * (0.6 + 0.4 * Math.sin(t * 3.1))
      if (s.idle !== 'sit') this.left([0.2 + 0.04 * Math.sin(t * 2.3), 1.04 + g * 0.2, 0.24 + g * 0.1], 0.9)
      this.add('head', 0.05 * Math.sin(t * 2.6), 0.05 * Math.sin(t * 1.1), 0.04 * slow); this.add('chest', 0, 0.05 * Math.sin(t * 0.9), 0)
    }
    this.add('neck', clamp(s.lookUp, -0.4, 0.4) * 0.4, clamp(s.look, -1, 1) * 0.35); this.add('head', clamp(s.lookUp, -0.5, 0.5) * 0.6, clamp(s.look, -1, 1) * 0.55)
    if (s.guard) {
      this.hold([-0.2, 1.3, 0.34], [0.96, 0.22, 0.12], 1, -0.3); this.set('chest', 0.12, -0.05, 0); this.set('spine', 0.12, 0, 0); this.set('head', 0.02, 0.05, 0); rate = 30
      if (go < 0.3) { this.set('thighL', -0.6, 0.1, 0.12); this.set('shinL', 0.75); this.set('footL', -0.15); this.set('thighR', 0.05, -0.3, -0.16); this.set('shinR', 0.7); this.set('footR', -0.5) }
    }
    if (s.wade > 0.95 && !s.down) { const q = t * 3; this.set('armL', -0.9 + 0.3 * Math.sin(q), 0, 0.7 + 0.3 * Math.cos(q)); this.set('armR', -0.9 + 0.3 * Math.sin(q + 2), 0, -0.7 - 0.3 * Math.cos(q + 2)); this.set('foreL', -0.6); this.set('foreR', -0.6); this.set('spine', 0.15 + go * 0.35); this.set('head', -0.2 - go * 0.2); this.set('thighL', -0.4 + 0.4 * Math.sin(q)); this.set('thighR', -0.4 - 0.4 * Math.sin(q)); this.set('shinL', 0.6); this.set('shinR', 0.6); p[CH.wk] = p[CH.lk] = 0; p[CH.plant] = 0; p[CH.y] = 0.03 * Math.sin(q) }
    else if (!s.grounded && !s.down) {
      const up = smooth(-3, 4, s.vy), k = 1 - up
      this.set('thighL', lerp(-0.35, -0.95, up)); this.set('shinL', lerp(0.55, 1.15, up)); this.set('thighR', lerp(-0.1, 0.25, up)); this.set('shinR', lerp(0.4, 0.55, up)); this.set('footL', 0.4); this.set('footR', 0.5)
      this.set('armL', lerp(-0.3, -0.9, up), 0, lerp(0.95, 0.35, up)); this.set('armR', lerp(-0.3, 0.3, up), 0, -lerp(0.95, 0.35, up)); this.set('foreL', -0.5); this.set('foreR', -0.5)
      this.set('spine', 0.12 - k * 0.05); this.set('chest', 0.05); this.set('hair', -0.3 * k + 0.5 * up); p[CH.plant] = 0; p[CH.y] = 0; rate = 16; if (s.tool === 'staff' && s.armed) this.hold([-0.32, 1.1, 0.12], [0.1, 0.35, 0.9], 0, 0)
    }
    if (s.act && !s.down) rate = this.action(s, rate)
    if (s.down) {
      p.fill(0); p[CH.dy] = 1; this.set('hips', -1.52); p[CH.y] = -0.8; this.set('spine', 0.08); this.set('head', -0.05, 0.5); this.set('armL', 0.1, 0, 0.9); this.set('armR', 0.1, 0, -0.7); this.set('foreL', -0.4); this.set('foreR', -0.5); this.set('thighL', -0.25, 0, 0.14); this.set('shinL', 0.5); this.set('thighR', 0.02, 0, -0.1); this.set('shinR', 0.1); rate = 9
    }
    // Cloth follows the legs, then the air.
    if (s.idle !== 'sit' && s.idle !== 'meditate' || go > 0.1) {
      const a = p[B.thighL * 3], b = p[B.thighR * 3], z = Math.max(0.03, Math.abs(p[B.thighL * 3 + 2]))
      this.set('skF', Math.min(a, b, 0.02) * 0.72, 0, 0); this.set('skB', Math.max(a, b, 0) * 0.62 + sp * 0.035 + 0.02 * br, 0, 0); this.set('skL', (a + p[CH.x]) * 0.3, 0, z + 0.03 * run); this.set('skR', b * 0.3, 0, -z - 0.03 * run)
    }
    this.set('sash', p[B.skF * 3] * 1.05 + 0.05 * Math.sin(t * 5) * (0.2 + go), 0, 0.05 * slow + 0.12 * S * go)

    const k = this.first ? 1 : damp(rate, dt), kw = this.first ? 1 : damp(Math.max(rate, 20), dt)
    for (let i = 0; i < NCH; i++) this.out[i] += (p[i] - this.out[i]) * (i >= CH.wk ? kw : k)
    this.first = false
    this.armed += (((s.armed || s.guard) && s.tool === 'staff' && !s.down ? 1 : 0) - this.armed) * damp(11, dt)
    return this.solve(s)
  }
  private action(s: MotionState, rate: number): number {
    const p = this.tgt, a = s.act!, t = s.at, dur = ACT_TIME[a], q = clamp(t / dur, 0, 1), bell = Math.sin(q * Math.PI)
    switch (a) {
      case 'strike1': case 'strike2': case 'strike3': {
        const K = STRIKES[a]; let i = 0; while (i < K.length - 2 && K[i + 1][0] < t) i++
        const [t0, A] = K[i], [t1, Z] = K[i + 1], e = ease(clamp((t - t0) / (t1 - t0), 0, 1)), m = (x: V3 = [0, 0, 0], y: V3 = [0, 0, 0]): V3 => [lerp(x[0], y[0], e), lerp(x[1], y[1], e), lerp(x[2], y[2], e)]
        const moving = s.speed > 1.5
        for (const b of ['spine', 'chest', 'thighL', 'shinL', 'thighR', 'shinR'] as const) if (!moving || b === 'spine' || b === 'chest') this.set(b, ...m(A[b], Z[b]))
        this.set('head', -0.1, -(p[B.chest * 3 + 1] + p[B.spine * 3 + 1]) * 0.8, 0); if (!moving) { this.set('footL', -0.1); this.set('footR', -0.2); p[CH.plant] = 1; p[CH.y] = lerp(A.y ?? 0, Z.y ?? 0, e) }
        this.hold(m(A.h, Z.h), norm(m(A.d, Z.d)), 1, -0.28)
        return 46
      }
      case 'cast': { const e = smooth(0, 0.22, q) * (1 - smooth(0.72, 1, q)); this.hold([-0.32, 1.08, 0.06], [0.05, 1, 0.12], 0, 0.1); this.left([0.1 + 0.1 * (1 - e), 1.12 + 0.3 * e, 0.2 + 0.36 * e]); this.set('chest', 0, -0.3 * e, 0); this.set('spine', 0.06 * e, -0.12 * e, 0); this.set('head', 0, 0.35 * e, 0); return 24 }
      case 'slam': { const down = smooth(0.12, 0.3, q); this.hold([-0.05, 1.5 - down * 0.42, 0.34], [0, 1, 0.02], 1, 0.12 - down * 0.02); this.set('spine', -0.1 + down * 0.4); this.set('chest', down * 0.12); this.set('thighL', -0.4 - down * 0.7, 0, 0.12); this.set('shinL', 0.4 + down * 0.8); this.set('thighR', 0.1 + down * 0.2, 0, -0.14); this.set('shinR', 0.4 + down * 0.7); return 30 }
      case 'brace': { const e = bell; this.hold([-0.12, 1.22, 0.3], [0.5, 0.85, 0.1], 0, 0); this.left([-0.02, 1.32, 0.3]); this.set('spine', 0.18 * e); this.set('thighL', -0.4 * e, 0, 0.1); this.set('shinL', 0.55 * e); this.set('shinR', 0.35 * e); return 22 }
      case 'roll': { this.set('spine', 0.75); this.set('chest', 0.4); this.set('head', 0.55); this.set('thighL', -1.95); this.set('thighR', -1.75); this.set('shinL', 2.05); this.set('shinR', 1.95); this.set('armL', -1.1, 0, 0.1); this.set('armR', -1.1, 0, -0.1); this.set('foreL', -1.5); this.set('foreR', -1.5); p[CH.wk] = p[CH.lk] = 0; p[CH.plant] = 0; p[CH.y] = -0.1; return q > 0.8 ? 18 : 34 }
      case 'hit': { this.add('spine', -0.28 * bell); this.add('chest', -0.1 * bell, 0.3 * bell, 0); this.add('head', 0.3 * bell, -0.2 * bell, 0); this.add('shinL', 0.3 * bell); this.add('shinR', 0.35 * bell); return 26 }
      case 'land': { const e = 1 - q; this.add('thighL', -0.75 * e); this.add('shinL', 1.15 * e); this.add('thighR', -0.5 * e); this.add('shinR', 1.1 * e); this.add('spine', 0.3 * e); this.add('armL', 0, 0, 0.35 * e); this.add('armR', 0, 0, -0.35 * e); return 28 }
      case 'gather': { const e = smooth(0, 0.25, q) * (1 - smooth(0.8, 1, q)); this.set('thighL', -1.5 * e, 0, 0.1); this.set('shinL', 1.6 * e); this.set('thighR', -0.15 * e, 0, -0.06); this.set('shinR', 1.9 * e); this.set('footR', 0.6 * e); this.set('spine', 0.55 * e); this.set('chest', 0.25 * e); this.set('head', 0.1); const r = 0.06 * Math.sin(t * 9); this.left([0.12 + r, 0.86, 0.46], e); p[CH.wk] = e; p[CH.hx] = -0.12 + r; p[CH.hy] = 0.84; p[CH.hz] = 0.46; p[CH.gs] = 0; return 14 }
      case 'ring': { const e = smooth(0, 0.35, q) * (1 - smooth(0.75, 1, q)); this.left([0.02, 1.2 + 0.2 * e, 0.2 + 0.36 * e], e); this.set('spine', 0.1 * e); this.set('chest', 0, -0.25 * e, 0); return 14 }
      case 'drink': { this.left([0.03, 1.2 + 0.32 * bell, 0.2], Math.min(1, bell * 2)); this.set('head', -0.3 * bell); return 16 }
      case 'mace1': { const up = 1 - smooth(0.5, 0.68, q); this.hold([lerp(0.3, -0.42, up), 1.2, lerp(0.35, -0.02, up)], [lerp(1, -0.9, up), lerp(-0.05, 0.45, up), lerp(0.35, -0.2, up)], 0, -0.35); this.set('chest', 0.1, lerp(0.8, -0.8, up), 0); this.set('spine', 0.18, lerp(0.35, -0.35, up), 0); this.set('thighL', -0.5, 0, 0.15); this.set('shinL', 0.55); this.set('thighR', 0.35, 0, -0.15); this.set('shinR', 0.35); return 16 }
      case 'mace2': { const up = 1 - smooth(0.55, 0.7, q); this.hold([-0.06, lerp(0.95, 1.66, up), lerp(0.5, 0.05, up)], [0, lerp(-0.5, 0.75, up), lerp(1, -0.6, up)], 1, -0.35); this.set('spine', lerp(0.55, -0.22, up)); this.set('chest', lerp(0.3, -0.15, up)); this.set('head', lerp(-0.2, 0.1, up)); this.set('thighL', -0.7 + up * 0.4, 0, 0.15); this.set('shinL', 0.8 - up * 0.4); this.set('thighR', 0.3, 0, -0.15); this.set('shinR', 0.5); return 16 }
      case 'macerush': { this.hold([-0.4, 1.1, 0.25], [0.1, 0.1, 1], 0, -0.3); this.set('spine', 0.55); this.set('head', -0.3); return 12 }
      case 'machush': { this.hold([-0.42, 1.15, 0.1], [0, 1, 0], 0, 0); this.left([0.3, 1.75, 0.3]); this.set('spine', -0.14); this.set('head', -0.18); this.set('chest', 0, 0.2, 0); return 9 }
    }
    return rate
  }
  private solve(s: MotionState): Float32Array {
    const p = this.out, sk = this.sk
    sk.fk(p, p[CH.x], p[CH.y], p[CH.z])
    if (p[CH.plant] > 0.01) {
      // Rest the lower sole on the ground.
      const l = Math.min(sk.point(B.footL, 0.102, 0.0, 0.0)[1], sk.point(B.footL, 0.102, 0.0, 0.12)[1]), r = Math.min(sk.point(B.footR, -0.102, 0.0, 0.0)[1], sk.point(B.footR, -0.102, 0.0, 0.12)[1])
      sk.fk(p, p[CH.x], p[CH.y] - Math.min(l, r) * p[CH.plant] + p[CH.lift], p[CH.z])
    }
    const o = B.chest * 12, w = sk.w, turn = (d: V3): V3 => [w[o] * d[0] + w[o + 1] * d[1] + w[o + 2] * d[2], w[o + 4] * d[0] + w[o + 5] * d[1] + w[o + 6] * d[2], w[o + 8] * d[0] + w[o + 9] * d[1] + w[o + 10] * d[2]]
    const cane = s.tool === 'cane' || s.tool === 'broom', H = sk.pos(B.handR), h0 = sk.point(B.chest, p[CH.hx], p[CH.hy], p[CH.hz]), wk = p[CH.wk], T: V3 = [lerp(H[0], h0[0], wk), lerp(H[1], h0[1], wk), lerp(H[2], h0[2], wk)]
    if (wk > 0.01) sk.reach(B.armR, B.foreR, B.handR, T)
    const hand = sk.point(B.handR, -0.265, 0.855, 0.035), dir = cane ? norm([p[CH.dx], p[CH.dy], p[CH.dz]]) : turn(norm([p[CH.dx], p[CH.dy], p[CH.dz]]))
    let at: V3 = [hand[0] - dir[0] * p[CH.gs], hand[1] - dir[1] * p[CH.gs], hand[2] - dir[2] * p[CH.gs]], d = dir
    if (s.tool === 'staff') {
      // Slung across the back until it is needed.
      const e = smooth(0.15, 0.85, this.armed), bp = sk.point(B.chest, 0.02, 1.16, -0.185), bd = turn(norm([0.62, 0.78, 0.03]))
      at = [lerp(bp[0], at[0], e), lerp(bp[1], at[1], e), lerp(bp[2], at[2], e)]; d = norm([lerp(bd[0], dir[0], e), lerp(bd[1], dir[1], e), lerp(bd[2], dir[2], e)])
    }
    sk.place(B.weapon, at, d)
    const lk = p[CH.lk]
    if (lk > 0.01) {
      const L = sk.pos(B.handL), e = sk.point(B.chest, p[CH.lx], p[CH.ly], p[CH.lz]), g = p[CH.lg]
      // The rear hand holds 36 cm behind the leading one.
      const gx: V3 = [hand[0] - d[0] * 0.36, hand[1] - d[1] * 0.36, hand[2] - d[2] * 0.36]
      sk.reach(B.armL, B.foreL, B.handL, [0, 1, 2].map((i) => lerp(L[i], lerp(e[i], gx[i], g), lk)) as V3)
    }
    return sk.finish()
  }
}
