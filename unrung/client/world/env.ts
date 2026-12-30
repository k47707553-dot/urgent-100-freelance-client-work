import { clamp, lerp, noise, smooth } from '../../shared/math.ts'
import type { ZoneId } from '../../shared/world/zone.ts'
import type { Env } from '../gfx/renderer.ts'
import { hex, mix3, norm } from '../gfx/math3.ts'
import type { V3 } from '../gfx/math3.ts'

interface Key { h: number; sun: V3; top: V3; low: V3; fog: V3; up: V3; dn: V3; dens: number; ins: number; warm: number; rays: number; exp: number }
const k = (h: number, sun: string, si: number, top: string, low: string, fog: string, up: string, ui: number, dn: string, dens: number, ins: number, warm: number, rays: number, exp: number): Key => {
  const s = (c: string, v: number): V3 => hex(c).map((q) => q * v) as V3
  return { h, sun: s(sun, si), top: s(top, 1), low: s(low, 1), fog: s(fog, 1), up: s(up, ui), dn: s(dn, ui), dens, ins, warm, rays, exp }
}
/** A day in late autumn: pearl dawns, honeyed afternoons, long blue dusk. */
const KEYS: Key[] = [
  k(0, '#8fb0e0', 0.55, '#0b1730', '#1d3350', '#1b2c42', '#5b7fae', 0.42, '#26323c', 0.0075, 0.2, 0, 0, 1.35),
  k(5, '#8fa8d8', 0.45, '#142544', '#4a5a78', '#34455c', '#6b86ae', 0.46, '#2c343c', 0.011, 0.3, 0, 0, 1.3),
  k(6.4, '#ffb27a', 1.7, '#4a6a96', '#e8b896', '#b9a9a6', '#9fb0cc', 0.72, '#5a5048', 0.013, 0.9, 0.8, 1, 1.12),
  k(8.5, '#ffdcae', 3.0, '#5b8ab8', '#d8d4c4', '#b9c4c4', '#a9c0d8', 0.8, '#6a5f50', 0.0068, 0.8, 0.5, 0.9, 1.0),
  k(12.5, '#fff0d8', 3.5, '#4a80b8', '#c4d4d8', '#aebfc6', '#a4c0dc', 0.85, '#6e6450', 0.0042, 0.45, 0.35, 0.5, 0.95),
  k(16, '#ffd296', 3.3, '#5a88b4', '#e4d2b0', '#c4bfae', '#a8b8cc', 0.8, '#6e5c46', 0.005, 0.9, 0.8, 0.95, 1.0),
  k(17.8, '#ff9850', 2.5, '#5a6a98', '#f0a874', '#c89a84', '#9c98b4', 0.72, '#6a4c3c', 0.0072, 1.1, 1, 1, 1.08),
  k(19, '#e0708a', 0.75, '#2a3866', '#a87a88', '#6a6278', '#7a80a8', 0.6, '#3c343c', 0.0085, 0.6, 0.5, 0.4, 1.2),
  k(20.3, '#8fb0e0', 0.5, '#101e3c', '#2c4262', '#253850', '#5f80ae', 0.46, '#28323c', 0.0075, 0.2, 0, 0, 1.32),
  k(24, '#8fb0e0', 0.55, '#0b1730', '#1d3350', '#1b2c42', '#5b7fae', 0.42, '#26323c', 0.0075, 0.2, 0, 0, 1.35),
]
/** Weather is a slow function of story time, so it survives saving and loading. */
export const rainAt = (time: number) => smooth(0.66, 0.78, noise(time * 0.11 + 31.7, 4.2))

export function envAt(time: number, zone: ZoneId, clock: number, mist: number): Env {
  if (zone !== 'mountain') return zone === 'hollow' ? HOLLOW(clock) : STAIR
  const h = ((time % 24) + 24) % 24
  let i = 0; while (KEYS[i + 1].h < h) i++
  const a = KEYS[i], b = KEYS[i + 1], t = (h - a.h) / (b.h - a.h), m = (x: V3, y: V3) => mix3(x, y, t), n = (x: number, y: number) => lerp(x, y, t)
  const day = h > 5.8 && h < 18.9, u = day ? (h - 5.8) / 13.1 : ((h < 12 ? h + 24 : h) - 18.9) / 10.9, el = Math.sin(u * Math.PI)
  // The sun swings through the south; at night the same slot lights the scene as the moon.
  const az = lerp(1.35, -1.35, u), sunDir = norm([Math.sin(az) * 1.0, 0.1 + el * (day ? 0.85 : 0.9), Math.cos(az) * 0.72 + 0.18])
  const rain = rainAt(time), grey: V3 = [0.36, 0.41, 0.44], night = clamp(1 - smooth(5.6, 6.8, h) + smooth(17.7, 19.2, h), 0, 1), dim = 1 - rain * 0.72, lum = lerp(1, 0.13, night)
  const g = (c: V3, q = 0.75): V3 => mix3(c, [grey[0] * lum, grey[1] * lum, grey[2] * lum], rain * q)
  return {
    sunDir, sunCol: m(a.sun, b.sun).map((c) => c * dim) as V3, skyTop: g(m(a.top, b.top)), skyLow: g(m(a.low, b.low)), fogCol: g(m(a.fog, b.fog)), ambUp: m(a.up, b.up).map((c) => c * (1 - rain * 0.12)) as V3, ambDn: m(a.dn, b.dn),
    fog: [n(a.dens, b.dens) * (1 + rain * 1.6) * mist, 0.034, 16, n(a.ins, b.ins) * dim], night, exposure: n(a.exp, b.exp), rain, windDir: [0.86, -0.51], wind: 0.45 + 0.35 * noise(clock * 0.07, 1) + rain * 0.4, indoor: false,
    rays: n(a.rays, b.rays) * dim, warmth: n(a.warm, b.warm), leaves: 1 - rain * 0.6, fireflies: 0, motes: day ? 0.8 * dim : 0,
  }
}
const HOLLOW = (clock: number): Env => ({
  sunDir: norm([0.25, 1, 0.3]), sunCol: [0.16, 0.24, 0.26], skyTop: [0.02, 0.05, 0.06], skyLow: [0.04, 0.09, 0.1], fogCol: [0.012, 0.034, 0.038], ambUp: [0.11, 0.17, 0.185], ambDn: [0.07, 0.085, 0.085],
  fog: [0.024, 0.02, 0, 0], night: 1, exposure: 1.4, rain: 0, windDir: [1, 0], wind: 0.1 + 0.04 * Math.sin(clock), indoor: true, rays: 0, warmth: 0.1, leaves: 0, fireflies: 0.5, motes: 0,
})
const STAIR: Env = {
  sunDir: norm([0.5, 0.62, 0.45]), sunCol: [0.95, 1.12, 1.18], skyTop: [0.05, 0.11, 0.14], skyLow: [0.17, 0.27, 0.29], fogCol: [0.13, 0.215, 0.225], ambUp: [0.3, 0.42, 0.45], ambDn: [0.13, 0.17, 0.17],
  fog: [0.014, 0.06, 0, 0.35], night: 0.8, exposure: 1.2, rain: 0, windDir: [0.7, 0.7], wind: 0.3, indoor: true, rays: 0, warmth: 0.05, leaves: 0, fireflies: 0.4, motes: 0.3,
}
