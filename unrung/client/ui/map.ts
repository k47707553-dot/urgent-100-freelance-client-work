import { BRIDGE, BUILDINGS, HALF, LAKE, LANDMARKS, PATHS, SPOTS, STREAM } from '../../shared/world/layout.ts'
import { mountainHeight, slopeAt, waterAt } from '../../shared/world/terrain.ts'
import { blockedAt } from '../../shared/world/zone.ts'
import type { Zone, ZoneId } from '../../shared/world/zone.ts'
import type { Game } from '../game/game.ts'
import { h } from './dom.ts'

export interface Chart { cv: HTMLCanvasElement; x0: number; z0: number; k: number }
const made = new Map<ZoneId, Chart>()
/** Paints a zone as an ink map. Done once per zone, from the same heights the world is built from. */
export function chart(zone: Zone): Chart {
  const old = made.get(zone.id); if (old) return old
  const b = zone.bounds, big = zone.id === 'mountain', w = b.x1 - b.x0, d = b.z1 - b.z0, k = big ? 2.4 : 9, cv = document.createElement('canvas'); cv.width = Math.round(w * k); cv.height = Math.round(d * k)
  const g = cv.getContext('2d')!, n = big ? 2 : 3, img = g.createImageData(Math.ceil(cv.width / n), Math.ceil(cv.height / n))
  for (let j = 0; j < img.height; j++) for (let i = 0; i < img.width; i++) {
    const x = b.x0 + (i * n) / k, z = b.z0 + (j * n) / k, o = (j * img.width + i) * 4; let c: number[]
    if (big) {
      const y = mountainHeight(x, z), s = slopeAt(x, z, 1.6), wet = waterAt(x, z) > y, lit = (mountainHeight(x + 2, z + 2) - y) * 0.11, band = (y / 5) % 1 < 0.1 && s > 0.12 ? 14 : 0, ink = Math.min(95, Math.max(0, s - 0.35) * 95)
      c = wet ? [108, 150, 146] : [226 - ink - band + lit * 60 - y * 0.25, 228 - ink * 0.92 - band + lit * 60 - y * 0.16, 206 - ink * 0.85 - band + lit * 55]
      const e = Math.min(HALF - Math.abs(x), HALF - Math.abs(z)); if (e < 54) { const m = Math.max(0, (e - 8) / 46) ** 1.5; c = c.map((v, q) => v * m + [218, 220, 203][q] * (1 - m)) }
    } else { const y = zone.height(x, z), shut = y < -1 || blockedAt(zone, x, y + 0.9, z, 0.1); c = shut ? [70, 84, 80] : [200 + y * 2, 204 + y * 2, 186 + y * 2] }
    img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255
  }
  const t = document.createElement('canvas'); t.width = img.width; t.height = img.height; t.getContext('2d')!.putImageData(img, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, cv.width, cv.height)
  if (big) {
    const P = (x: number, z: number): [number, number] => [(x - b.x0) * k, (z - b.z0) * k], line = (p: readonly (readonly [number, number])[], c: string, l: number, dash: number[] = []) => { g.beginPath(); p.forEach(([x, z], i) => (i ? g.lineTo(...P(x, z)) : g.moveTo(...P(x, z)))); g.strokeStyle = c; g.lineWidth = l; g.lineJoin = g.lineCap = 'round'; g.setLineDash(dash); g.stroke(); g.setLineDash([]) }
    line(STREAM, '#6f9690', 7); for (const p of PATHS) { line(p, '#e9e6d2', 7); line(p, '#7a6a4c', 2.4, [7, 6]) }
    g.beginPath(); g.arc(...P(LAKE.x, LAKE.z), 1, 0, 7); g.fill()
    for (const q of BUILDINGS) { g.save(); g.translate(...P(q.x, q.z)); g.rotate(-q.rot); g.fillStyle = '#2b3735'; g.fillRect((-q.w / 2) * k, (-q.d / 2) * k, q.w * k, q.d * k); g.fillStyle = '#a93420'; g.fillRect((-q.w / 2) * k, -1, q.w * k, 2); g.restore() }
    g.save(); g.translate(...P(BRIDGE.x, BRIDGE.z)); g.rotate(-BRIDGE.rot); g.fillStyle = '#8a4a30'; g.fillRect((-BRIDGE.len / 2) * k, -3.5, BRIDGE.len * k, 7); g.restore()
    g.fillStyle = '#276459'; g.beginPath(); g.arc(...P(SPOTS.greatBell[0], SPOTS.greatBell[1] - 7), 7, 0, 7); g.fill()
  }
  const c = { cv, x0: b.x0, z0: b.z0, k }; made.set(zone.id, c); return c
}
const arrow = (g: CanvasRenderingContext2D, s: number) => { g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.68, s * 0.8); g.lineTo(0, s * 0.4); g.lineTo(-s * 0.68, s * 0.8); g.closePath(); g.fillStyle = '#a93420'; g.fill(); g.lineWidth = s * 0.2; g.strokeStyle = '#f3f3e6'; g.stroke() }
/** The round map in the corner: turned so that up is where you are looking. */
export function minimap(cv: HTMLCanvasElement, G: Game) {
  const px = Math.round(cv.clientWidth * Math.min(2, devicePixelRatio)); if (!px) return; if (cv.width !== px) cv.width = cv.height = px
  const g = cv.getContext('2d')!, c = chart(G.zone), m = G.m, R = px / 2, span = G.zone.id === 'mountain' ? 46 : 26, k = R / span, a = G.cam.yaw
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#46544f'; g.fillRect(0, 0, px, px); g.translate(R, R); g.rotate(a - Math.PI); g.save(); g.scale(k / c.k, k / c.k); g.drawImage(c.cv, -(m.x - c.x0) * c.k, -(m.z - c.z0) * c.k); g.restore()
  const dot = (x: number, z: number, col: string, r: number, edge = false) => { let dx = (x - m.x) * k, dz = (z - m.z) * k; const l = Math.hypot(dx, dz), lim = R - 7; if (l > lim) { if (!edge) return; dx *= lim / l; dz *= lim / l } g.beginPath(); g.arc(dx, dz, (r * px) / 148, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = px / 120; g.strokeStyle = '#17201fcc'; g.stroke() }
  if (G.people) for (const v of G.people.list) dot(v.x, v.z, '#f0ecd4', 2.6)
  for (const f of G.sim.foes.values()) if (f.state !== 'dead' && (f.target || f.kind !== 'veilcat' && Math.hypot(f.x - m.x, f.z - m.z) < 26)) dot(f.x, f.z, '#d2492c', 3.4)
  for (const f of G.sim.fighters.values()) if (f.id !== G.me.id) dot(f.x, f.z, f.down ? '#ff8f6e' : '#7fd3b8', 4, true)
  const t = G.goal(); if (t) dot(t.x, t.z, '#f2b93e', 5, true)
  g.save(); g.rotate(Math.PI - m.yaw); arrow(g, px * 0.052); g.restore()
  const n = R - px * 0.055; g.rotate(0); g.save(); g.translate(0, -n); g.rotate(Math.PI - a); g.font = `700 ${px * 0.09}px "Alegreya Sans",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = px * 0.025; g.strokeStyle = '#17201f'; g.strokeText('N', 0, 0); g.fillStyle = '#f3f3e6'; g.fillText('N', 0, 0); g.restore()
}
/** Label offsets in metres, so names sit beside what they name. */
const SHIFT: Record<string, [number, number]> = { village: [0, 34], academy: [2, -22], drill: [40, -2], spring: [-46, 6], falls: [-6, -34], bamboo: [6, 18], shrine: [6, -34], overlook: [6, -26], mo: [-6, 26], weir: [44, 10], grotto: [34, 14], stair: [-16, 22] }
export function mapPanel(G: Game): Node[] {
  const c = chart(G.zone), s = G.solo, big = G.zone.id === 'mountain', cv = document.createElement('canvas'); cv.width = c.cv.width; cv.height = c.cv.height
  const g = cv.getContext('2d')!; g.drawImage(c.cv, 0, 0)
  const at = (x: number, z: number) => ({ left: ((x - c.x0) * c.k / c.cv.width) * 100 + '%', top: ((z - c.z0) * c.k / c.cv.height) * 100 + '%' }), t = G.goal(), me = document.createElement('canvas'); me.width = me.height = 60; const q = me.getContext('2d')!; q.translate(30, 30); q.rotate(Math.PI - G.m.yaw); arrow(q, 20)
  const known = LANDMARKS.filter((l) => s.found.includes('place:' + l.id)), near = (l: { x: number; z: number }) => { const d = Math.hypot(l.x - G.m.x, l.z - G.m.z), a = (Math.atan2(l.x - G.m.x, -(l.z - G.m.z)) / 6.283 + 1) % 1; return `${Math.round(d / 5) * 5} m ${['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(a * 8) % 8]}` }
  return [h('div.mapbox', null, h('div.sheet', { style: { 'aspect-ratio': `${c.cv.width}/${c.cv.height}` } }, cv, big && LANDMARKS.map((l) => h('div.pin', { class: known.includes(l) ? '' : 'un', style: at(l.x + (SHIFT[l.id]?.[0] ?? 0), l.z + (SHIFT[l.id]?.[1] ?? 14)) }, known.includes(l) ? l.name : '?')), t && h('div.pin.goal', { style: at(t.x, t.z), title: 'Where your quest leads' }), h('div.pin.me', { style: { ...at(G.m.x, G.m.z), width: '30px', height: '30px' } }, me)),
    h('div', null, big ? [h('h3.sub', null, 'Places', h('small', null, `${known.length} of ${LANDMARKS.length}`)), h('div.list', null, known.map((l) => h('div', { style: { padding: '5px 0' } }, h('b', null, l.name), h('div.dim', null, near(l))))), known.length < LANDMARKS.length && h('p.dim', { style: { 'margin-top': '10px' } }, 'Question marks are places the village talks about and you have not seen.')] : [h('h3.sub', null, G.zone.id === 'hollow' ? 'The Hush' : 'The Drowned Stair'), h('p', null, G.zone.id === 'hollow' ? 'A cave behind Veil Falls. The way out is to the south.' : 'Three terraces, each lower than the last. The way is down.')], h('p.dim', { style: { 'margin-top': '14px' } }, 'The orange mark is where the quest you are following leads.')))]
}
