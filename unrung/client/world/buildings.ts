import type { Building } from '../../shared/world/layout.ts'
import { rng } from '../../shared/math.ts'
import { Geo, MAT } from '../gfx/geo.ts'
import { hex, mix3 } from '../gfx/math3.ts'
import type { V3 } from '../gfx/math3.ts'

const WOOD = '#5b3a26', DARK = '#2e1f18', LACQ = '#7c2d20', STONE = '#8f8b80', TILE = '#3b444a', PLASTER = '#d9cfb8'
export interface Lamp { x: number; y: number; z: number; r: number }

/** Hipped roof with a concave sweep and lifted corners, laid in rows of tile. */
export function roof(g: Geo, w: number, d: number, y: number, h: number, ridgeW: number, lift: number, tile = TILE, thin = false) {
  const hw = w / 2, hd = d / 2, rh = ridgeW / 2, N = thin ? 6 : 10, M = thin ? 5 : 7
  const P = (u: number, t: number, side: number): V3 => {
    const top = h * ((1 - t) * 0.42 + (1 - t) ** 2 * 0.58) + lift * t * t * Math.abs(u) ** 5
    const ex = rh + (hw - rh) * t, ez = hd * t, k = 1 + 0.05 * t * Math.abs(u) ** 5
    return side < 2 ? [u * ex * k, y + top, (side ? -1 : 1) * ez * k] : [(side === 2 ? 1 : -1) * ex * k, y + top, u * ez * k]
  }
  for (let s = 0; s < 4; s++) {
    const from = g.pos.length / 3, W = s < 2 ? w : d
    g.paint(tile, MAT.tile)
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const u = (i / N) * 2 - 1, t = j / M, p = P(u, t, s); g.vert(p, [0, 1, 0], (u * 0.5 + 0.5) * W * (s < 2 ? (ridgeW / w) * (1 - t) + t : t) + s * 3.1, t * Math.hypot(h, s < 2 ? hd : hw - rh), undefined, 1) }
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = from + j * (N + 1) + i, b = a + 1, c = a + N + 2, e = a + N + 1; (s === 0 || s === 3) ? g.idx.push(a, e, c, a, c, b) : g.idx.push(a, c, e, a, b, c) }
    g.renormal(from)
    // Orient outward regardless of winding.
    for (let i = from; i < g.pos.length / 3; i++) if (g.nor[i * 3 + 1] < 0) for (let k = 0; k < 3; k++) g.nor[i * 3 + k] *= -1
    // Underside boards, a fascia and round tile ends along the eave.
    g.paint(DARK, MAT.wood); g.ao = 0.55
    for (let i = 0; i < N; i++) { const a = P((i / N) * 2 - 1, 1, s), b = P(((i + 1) / N) * 2 - 1, 1, s), c = P(((i + 1) / N) * 2 - 1, 0.45, s), e = P((i / N) * 2 - 1, 0.45, s), dn = (p: V3, q = 0.13): V3 => [p[0], p[1] - q, p[2]]; g.quad(dn(a), dn(b), dn(c, 0.16), dn(e, 0.16), [0, -1, 0]); g.quad(a, b, dn(b), dn(a)) }
    g.ao = 1
    if (!thin) {
      const n = Math.round(W / 0.3)
      g.paint(mix3(hex(tile), [0.3, 0.32, 0.32], 0.3), MAT.matte)
      for (let i = 0; i < n; i++) { const p = P(((i + 0.5) / n) * 2 - 1, 1, s); g.at(p[0], p[1] - 0.02, p[2], () => { g.push(0, 0, 0, 0, Math.PI / 2); g.lathe([[0.07, -0.05], [0.075, 0.05], [0, 0.055]], 6); g.pop() }, [0, Math.PI, Math.PI / 2, -Math.PI / 2][s]) }
    }
  }
  // Ridges: one along the top, four down the hips, with upturned finials.
  g.paint(mix3(hex(tile), [0.02, 0.03, 0.03], 0.35), MAT.stone)
  if (rh > 0.05) {
    g.tube([[-rh - 0.12, y + h + 0.2, 0], [-rh, y + h + 0.08, 0], [0, y + h + 0.05, 0], [rh, y + h + 0.08, 0], [rh + 0.12, y + h + 0.2, 0]], [0.09, 0.13, 0.13, 0.13, 0.09], 6)
    for (const s of [-1, 1]) g.tube([[s * rh, y + h + 0.1, 0], [s * (rh + 0.14), y + h + 0.34, 0], [s * (rh + 0.02), y + h + 0.58, 0], [s * (rh - 0.18), y + h + 0.62, 0]], [0.13, 0.1, 0.07, 0.02], 6)
  } else g.at(0, y + h - 0.05, 0, () => g.lathe([[0.22, 0], [0.16, 0.12], [0.24, 0.26], [0.1, 0.42], [0.16, 0.56], [0.02, 0.86]], 8))
  for (const sx of [-1, 1]) for (const s of [0, 1]) {
    const pts: V3[] = []; for (let j = 0; j <= 6; j++) { const p = P(sx, j / 6, s); pts.push([p[0], p[1] + 0.05, p[2]]) }
    const e = pts[6]; pts.push([e[0] * 1.03, e[1] + 0.16, e[2] * 1.03]); g.tube(pts, [0.09, 0.1, 0.1, 0.1, 0.1, 0.1, 0.09, 0.03], 5)
  }
}
function plinth(g: Geo, w: number, d: number, h = 0.4) {
  g.paint(STONE, MAT.stone); g.box(w + 1.4, h + 2, d + 1.4, 0, -2, 0); g.paint('#a39d8e', MAT.stone); g.box(w + 1.56, 0.1, d + 1.56, 0, h - 0.09, 0)
}
function steps(g: Geo, z: number, w = 1.9, h = 0.4) { g.paint('#9b9587', MAT.stone); for (let i = 0; i < 2; i++) g.box(w, h * (i + 1) / 3 + 0.3, 0.34, 0, -0.3, z + 0.52 - i * 0.34) }
const post = (g: Geo, x: number, z: number, y: number, h: number, r = 0.15, c = LACQ) => { g.paint('#7f7b70', MAT.stone); g.at(x, y, z, () => g.lathe([[r * 1.75, 0], [r * 1.7, 0.08], [r * 1.25, 0.16]], 10)); g.paint(c, MAT.wood); g.cyl(r, r * 0.92, h, 10, x, y + 0.12, z, false) }
/** Bracket cluster between a post and the beam. */
const bracket = (g: Geo, x: number, y: number, z: number) => { g.paint('#3f5a50', MAT.wood); g.box(0.26, 0.14, 0.26, x, y, z, 1.3); g.box(0.95, 0.12, 0.16, x, y + 0.14, z); g.box(0.16, 0.12, 0.95, x, y + 0.14, z); for (const s of [-1, 1]) { g.box(0.18, 0.12, 0.18, x + s * 0.4, y + 0.26, z, 1.2); g.box(0.18, 0.12, 0.18, x, y + 0.26, z + s * 0.4, 1.2) } }
export function lantern(g: Geo, x: number, y: number, z: number, s = 1, c = '#d8502a', lamps?: Lamp[]) {
  g.push(x, y, z, 0, 0, 0, s); g.paint(DARK, MAT.wood); g.cyl(0.006, 0.006, 0.34, 3, 0, 0.2, 0, false); g.cyl(0.09, 0.09, 0.05, 8, 0, 0.17, 0); g.cyl(0.08, 0.08, 0.05, 8, 0, -0.24, 0)
  g.paint(c, MAT.lantern, 0.02); g.lathe([[0.08, -0.2], [0.19, -0.12], [0.225, 0], [0.19, 0.12], [0.08, 0.18]], 12); g.paint('#a33a22', MAT.cloth, 0.05); g.cyl(0.02, 0.035, 0.26, 5, 0, -0.5, 0, false); g.pop()
  lamps?.push({ x, y, z, r: 7 * s })
}
function windowAt(g: Geo, x: number, y: number, z: number, w: number, h: number) {
  g.paint([1, 1, 1], MAT.window); g.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], [0, 0, 1])
  g.paint(WOOD, MAT.wood); g.box(w + 0.18, 0.1, 0.12, x, y - 0.1, z); g.box(w + 0.18, 0.1, 0.12, x, y + h, z); for (const s of [-1, 1]) g.box(0.09, h, 0.12, x + s * (w / 2 + 0.045), y, z)
}
/** One wall between posts: wainscot, plaster, beam. Faces +Z. */
function wall(g: Geo, w: number, h: number, open: 'door' | 'window' | 'plain') {
  g.paint(PLASTER, MAT.plaster); g.quad([-w / 2, 0.75, 0], [w / 2, 0.75, 0], [w / 2, h, 0], [-w / 2, h, 0], [0, 0, 1], [0, 0, w, h])
  g.paint('#4a3022', MAT.wood); g.box(w, 0.75, 0.09, 0, 0, 0); g.box(w, 0.08, 0.14, 0, 0.72, 0); g.box(w, 0.12, 0.13, 0, h * 0.8, 0)
  if (open === 'window') windowAt(g, 0, 1.0, 0.06, Math.min(1.5, w * 0.68), h * 0.8 - 1.12)
  if (open === 'door') { g.paint(DARK, MAT.wood); g.box(1.9, 2.25, 0.12, 0, 0, 0.02); for (const s of [-1, 1]) { g.paint([1, 1, 1], MAT.window); g.quad([s * 0.44 - 0.36, 0.85, 0.1], [s * 0.44 + 0.36, 0.85, 0.1], [s * 0.44 + 0.36, 2.08, 0.1], [s * 0.44 - 0.36, 2.08, 0.1], [0, 0, 1]); g.paint('#6b4128', MAT.wood); g.box(0.78, 0.68, 0.05, s * 0.44, 0.08, 0.08); g.paint('#8d6a35', MAT.bronze); g.at(s * 0.1, 1.05, 0.13, () => g.lathe([[0.05, -0.02], [0.045, 0.02], [0, 0.03]], 8), 0, Math.PI / 2) } }
}
function persimmons(g: Geo, x: number, y: number, z: number, n: number) { g.paint('#6b5a40', MAT.matte); g.cyl(0.006, 0.006, n * 0.15, 3, x, y - n * 0.15, z, false); for (let i = 0; i < n; i++) { g.paint(i % 3 ? '#d8661c' : '#b94a16', MAT.matte); g.at(x, y - 0.1 - i * 0.15, z, () => g.blob(0.065, 0.055, 0.065, 6)) } }
export const jar = (g: Geo, x: number, y: number, z: number, s = 1, c = '#5a3f30') => { g.paint(c, MAT.matte); g.push(x, y, z, 0, 0, 0, s); g.lathe([[0.02, 0], [0.2, 0], [0.31, 0.2], [0.33, 0.42], [0.24, 0.62], [0.17, 0.68], [0.2, 0.73], [0.14, 0.73], [0.13, 0.6]], 12); g.pop() }
export const crate = (g: Geo, x: number, y: number, z: number, s = 0.7, ry = 0) => g.at(x, y, z, () => { g.paint('#7a5a3a', MAT.wood); g.box(s, s, s); g.paint('#4f3825', MAT.wood); for (const a of [-1, 1]) for (const b of [-1, 1]) { g.box(0.09, s + 0.03, 0.09, a * (s / 2 - 0.02), -0.01, b * (s / 2 - 0.02)); g.box(s + 0.04, 0.09, 0.05, 0, a > 0 ? s - 0.09 : 0, b * (s / 2 + 0.01)) } }, ry)
const basket = (g: Geo, x: number, y: number, z: number, fill: string, r = 0.3) => { g.paint('#9a7a48', MAT.wood); g.at(x, y, z, () => g.lathe([[r * 0.7, 0], [r, 0.24], [r * 0.93, 0.25], [r * 0.85, 0.16]], 12)); for (let i = 0; i < 13; i++) { g.paint(mix3(hex(fill), [0.1, 0.05, 0.02], (i % 4) * 0.08), MAT.matte); const a = i * 2.4, d = r * 0.62 * Math.sqrt(i / 13); g.at(x + Math.cos(a) * d, y + 0.22 + (i < 5 ? 0.06 : 0), z + Math.sin(a) * d, () => g.blob(0.075, 0.065, 0.075, 6)) } }
const woodpile = (g: Geo, x: number, y: number, z: number, ry: number) => g.at(x, y, z, () => { for (let j = 0; j < 4; j++) for (let i = 0; i < 6 - j; i++) { g.paint(j % 2 ? '#6b4c33' : '#7d5b3d', MAT.bark); g.push(0, 0.12 + j * 0.2, (i - (5 - j) / 2) * 0.24, 0, 0, Math.PI / 2); g.cyl(0.115, 0.115, 1.1, 7, 0, -0.55, 0); g.pop() } }, ry)

/** The Great Bell, hanging. Also used, much smaller, for chimes and props. */
export function bell(g: Geo, r: number, h: number, detail = true, c = '#8a6b34') {
  g.paint(c, MAT.bronze)
  g.lathe([[r * 0.9, 0], [r, 0], [r * 1.02, h * 0.03], [r * 0.96, h * 0.09], [r * 0.9, h * 0.2], [r * 0.85, h * 0.45], [r * 0.8, h * 0.7], [r * 0.7, h * 0.86], [r * 0.46, h * 0.96], [r * 0.16, h], [0, h]], detail ? 32 : 14)
  g.lathe([[r * 0.88, 0], [r * 0.8, h * 0.4], [r * 0.6, h * 0.84], [0, h * 0.92]], detail ? 24 : 10)
  if (!detail) { g.tube([[-r * 0.2, h * 0.98, 0], [-r * 0.16, h * 1.16, 0], [r * 0.16, h * 1.16, 0], [r * 0.2, h * 0.98, 0]], [r * 0.07, r * 0.07, r * 0.07, r * 0.07], 5); return }
  for (const y of [0.13, 0.3, 0.52, 0.74]) { const k = y < 0.2 ? 0.955 : y < 0.4 ? 0.895 : y < 0.6 ? 0.85 : 0.8; g.lathe([[r * k, h * y], [r * (k + 0.035), h * (y + 0.01)], [r * (k + 0.035), h * (y + 0.025)], [r * k, h * (y + 0.035)]], 32) }
  for (let j = 0; j < 3; j++) for (let i = 0; i < 24; i++) { if (i % 6 === 5) continue; const a = (i / 24) * 6.283, y = h * (0.58 + j * 0.05), q = r * (0.845 - j * 0.012); g.at(Math.sin(a) * q, y, Math.cos(a) * q, () => g.lathe([[0.045 * r, 0], [0.035 * r, 0.05 * r], [0, 0.07 * r]], 6), a, Math.PI / 2) }
  g.tube([[-r * 0.3, h * 0.96, 0], [-r * 0.36, h * 1.12, 0], [-r * 0.12, h * 1.24, 0], [r * 0.12, h * 1.24, 0], [r * 0.36, h * 1.12, 0], [r * 0.3, h * 0.96, 0]], Array(6).fill(r * 0.075), 8)
}

export function building(b: Building, lamps: Lamp[]): Geo {
  const g = new Geo(), hw = b.w / 2, hd = b.d / 2, r = rng(b.x * 91 + b.z * 13 + 5), own: Lamp[] = []
  const hang = (x: number, y: number, z: number, s = 1, c?: string) => lantern(g, x, y, z, s, c, own)
  if (b.kind === 'house' || b.kind === 'hall') {
    const hall = b.kind === 'hall', y = 0.4, H = b.h, bays = Math.max(3, Math.round(b.w / 2.7)) | 1, bw = b.w / bays, tile = hall ? '#2f4a48' : mixHex(TILE, '#5a4a40', (b.tone ?? 0) * 0.5)
    plinth(g, b.w, b.d); steps(g, hd + 0.7)
    for (let i = 0; i <= bays; i++) for (const s of [-1, 1]) { post(g, -hw + i * bw, s * hd, y, H - 0.3, hall ? 0.19 : 0.14, hall ? LACQ : WOOD); if (hall || i % 2 === 0) bracket(g, -hw + i * bw, y + H - 0.3, s * hd) }
    for (let i = 0; i < bays; i++) {
      const x = -hw + (i + 0.5) * bw, mid = i === (bays - 1) / 2
      g.at(x, y, hd - 0.02, () => wall(g, bw, H, mid ? 'door' : 'window')); g.at(x, y, -hd + 0.02, () => wall(g, bw, H, i % 2 ? 'window' : 'plain'), Math.PI)
    }
    const sb = Math.max(2, Math.round(b.d / 2.8)); for (const s of [-1, 1]) for (let i = 0; i < sb; i++) g.at(s * (hw - 0.02), y, -hd + (i + 0.5) * (b.d / sb), () => wall(g, b.d / sb, H, i === 0 ? 'window' : 'plain'), s * Math.PI / 2)
    g.paint(hall ? '#5c2a20' : '#4a3022', MAT.wood); for (const s of [-1, 1]) { g.box(b.w + 0.5, 0.24, 0.2, 0, y + H - 0.02, s * hd); g.box(0.2, 0.24, b.d + 0.5, s * hw, y + H - 0.02, 0) }
    if (hall) { roof(g, b.w + 3.4, b.d + 3.2, y + H + 0.5, 2.0, b.w * 0.74, 0.55, tile); g.at(0, 0, 0, () => roof(g, b.w * 0.86, b.d * 0.62, y + H + 2.1, 1.7, b.w * 0.56, 0.45, tile)) }
    else roof(g, b.w + 2.3, b.d + 2.2, y + H + 0.18, 2.3, b.w * 0.55, 0.42, tile)
    for (const s of [-1, 1]) hang(s * (bw * 0.5 + 0.35), y + H - 0.55, hd + 0.75, hall ? 1.35 : 1)
    if (hall) { g.paint('#20302e', MAT.wood); g.box(2.4, 0.75, 0.1, 0, y + H - 0.42, hd + 0.34); g.paint('#c79a3e', MAT.bronze); for (let i = 0; i < 3; i++) glyph(g, -0.72 + i * 0.72, y + H - 0.05, hd + 0.4, i + b.w) }
    else {
      for (let i = 0; i < 5; i++) if (r() < 0.7) persimmons(g, -hw * 0.8 + i * hw * 0.4, y + H - 0.1, hd + 0.62, 4 + Math.floor(r() * 4))
      jar(g, hw + 0.35, y, hd - 0.4, 0.95); jar(g, hw + 0.3, y, hd - 1.05, 0.7, '#6d5a48'); if (r() < 0.6) woodpile(g, -hw - 0.42, y, 0.4, Math.PI / 2); if (r() < 0.6) crate(g, hw + 0.2, 0.4, -hd + 0.5, 0.6, 0.3); basket(g, -hw + 0.3, y, hd + 0.45, '#c9611f', 0.26)
    }
  } else if (b.kind === 'foundry') {
    const y = 0.4, H = b.h; plinth(g, b.w, b.d)
    for (const [x, z] of [[-hw, hd], [-hw / 3, hd], [hw / 3, hd], [hw, hd], [-hw, -hd], [hw, -hd]]) { post(g, x, z - Math.sign(z) * 0.2, y, H - 0.2, 0.17, WOOD); bracket(g, x, y + H - 0.22, z - Math.sign(z) * 0.2) }
    g.paint('#7d776a', MAT.stone); g.box(b.w, 1.3, 0.3, 0, y, -hd + 0.15); g.box(0.3, 1.3, b.d, -hw + 0.15, y, 0); g.box(0.3, 1.3, b.d, hw - 0.15, y, 0)
    g.paint('#b9ab8d', MAT.plaster); g.box(b.w, H - 1.3, 0.16, 0, y + 1.3, -hd + 0.15); g.box(0.16, H - 1.3, b.d, -hw + 0.15, y + 1.3, 0); g.box(0.16, H - 1.3, b.d, hw - 0.15, y + 1.3, 0)
    g.paint('#4a3022', MAT.wood); for (const s of [-1, 1]) { g.box(b.w + 0.4, 0.24, 0.22, 0, y + H, s * (hd - 0.2)); g.box(0.22, 0.24, b.d, s * hw, y + H, 0) }
    roof(g, b.w + 2.6, b.d + 2.6, y + H + 0.2, 2.5, b.w * 0.5, 0.4, '#4a4642')
    // Furnace, with a mouth that glows, and a chimney through the roof.
    g.paint('#6a5145', MAT.stone); g.at(-2.6, y, -1.7, () => { g.lathe([[1.35, 0], [1.42, 0.5], [1.3, 1.3], [0.85, 2.1], [0.5, 2.6], [0.46, 6.9], [0.56, 7.0], [0.56, 7.2], [0.3, 7.2]], 12); g.paint('#2a1c17', MAT.stone); g.box(1.1, 1.15, 0.5, 0, 0.1, 1.18); g.paint([3.2, 0.95, 0.16], MAT.glow); g.quad([-0.36, 0.2, 1.45], [0.36, 0.2, 1.45], [0.3, 0.95, 1.45], [-0.3, 0.95, 1.45], [0, 0, 1]) })
    own.push({ x: -2.6, y: y + 0.9, z: 0.5, r: -9 })
    // Anvil on a stump, casting pit, moulds, hanging finished bells.
    g.paint('#5a4330', MAT.bark); g.cyl(0.42, 0.38, 0.62, 10, 0.9, y, 0.2); g.paint('#4b4d50', MAT.bronze); g.at(0.9, y + 0.62, 0.2, () => { g.box(0.5, 0.16, 0.3, 0, 0, 0); g.box(0.28, 0.16, 0.2, 0, 0.14, 0); g.box(0.66, 0.2, 0.32, 0, 0.3, 0); g.tube([[0.33, 0.42, 0], [0.62, 0.45, 0]], [0.11, 0.02], 8) })
    g.paint(WOOD, MAT.wood); g.box(4.4, 0.16, 0.16, 2.6, y + 2.75, -2.6); for (const x of [0.6, 4.6]) g.box(0.16, 2.8, 0.16, x, y, -2.6)
    for (let i = 0; i < 6; i++) { const s = 0.13 + (i % 3) * 0.05; g.at(0.95 + i * 0.66, y + 2.55 - s * 2.3, -2.6, () => bell(g, s, s * 1.9, false, i % 2 ? '#9a7434' : '#7d5f33')) }
    g.paint('#4a3a2c', MAT.wood); g.box(2.4, 0.85, 0.8, 3.7, y, 1.6); for (let i = 0; i < 4; i++) { g.paint('#a08060', MAT.plaster); g.at(2.8 + i * 0.55, y + 0.85, 1.6, () => g.lathe([[0.2, 0], [0.19, 0.24], [0.08, 0.3], [0, 0.3]], 10)) }
    jar(g, -4.8, y, 1.8, 1.1); jar(g, -4.7, y, 2.6, 0.8, '#77604a'); woodpile(g, -4.7, y, 0.1, Math.PI / 2); crate(g, 4.7, y, -0.6, 0.75, 0.2); basket(g, 4.6, y, 0.4, '#b0643c', 0.36)
    hang(-hw / 3 - 0.1, y + H - 0.55, hd + 0.65, 1.2); hang(hw / 3 + 0.1, y + H - 0.55, hd + 0.65, 1.2)
  } else if (b.kind === 'pavilion') {
    const y = 0.4, H = b.h; plinth(g, b.w, b.d); steps(g, hd + 0.7, 2.6)
    g.paint('#a39d8e', MAT.stone); g.box(b.w - 1.2, 0.12, b.d - 1.2, 0, y - 0.02, 0)
    for (const i of [-1, 1]) for (const j of [-1, 1]) { post(g, i * (hw - 0.4), j * (hd - 0.4), y, H, 0.27); bracket(g, i * (hw - 0.4), y + H - 0.05, j * (hd - 0.4)) }
    g.paint(LACQ, MAT.wood); for (const s of [-1, 1]) { g.box(b.w, 0.34, 0.26, 0, y + H - 0.3, s * (hd - 0.4)); g.box(0.26, 0.34, b.d, s * (hw - 0.4), y + H - 0.3, 0); g.box(b.w - 1, 0.1, 0.1, 0, y + H - 0.85, s * (hd - 0.4)); g.box(0.1, 0.1, b.d - 1, s * (hw - 0.4), y + H - 0.85, 0) }
    g.paint(WOOD, MAT.wood); g.box(b.w, 0.42, 0.42, 0, y + H + 0.05, 0)
    roof(g, b.w + 3.4, b.d + 3.4, y + H + 0.5, 2.1, 3.2, 0.7, '#2f4a48'); roof(g, 4.8, 4.8, y + H + 2.35, 2.2, 0, 0.45, '#2f4a48')
    for (const i of [-1, 1]) for (const j of [-1, 1]) hang(i * (hw + 0.75), y + H - 0.35, j * (hd + 0.75), 1.25)
  } else if (b.kind === 'stall') {
    const cl = ['#b4502c', '#7b2f4a', '#4f7a72'][b.tone ?? 0], H = b.h
    g.paint(WOOD, MAT.wood); for (const i of [-1, 1]) for (const j of [-1, 1]) g.cyl(0.07, 0.06, H + (j < 0 ? 0.5 : 0), 7, i * hw, 0, j * hd, false)
    g.box(b.w, 0.85, 0.75, 0, 0, 0.4); g.paint('#8b6844', MAT.wood); g.box(b.w + 0.2, 0.07, 0.95, 0, 0.85, 0.4); g.box(b.w, 0.06, 0.5, 0, 0.7, -hd + 0.2); g.box(b.w, 0.06, 0.5, 0, 1.35, -hd + 0.15)
    // Striped awning that sags between its poles.
    for (let i = 0; i < 9; i++) { g.paint(i % 2 ? '#e3d6b6' : cl, MAT.sheet, 0.03); const x0 = -hw - 0.35 + (i / 9) * (b.w + 0.7), x1 = x0 + (b.w + 0.7) / 9; let p: V3 | null = null, q: V3 | null = null; for (let j = 0; j <= 5; j++) { const t = j / 5, yy = H + 0.55 - t * 0.75 - Math.sin(t * 3.14) * 0.12, z = -hd - 0.25 + t * (b.d + 1.0), a: V3 = [x0, yy, z], c: V3 = [x1, yy, z]; if (p && q) g.quad(p, a, c, q); p = a; q = c } g.quad([x0, H - 0.2, hd + 0.75], [x0, H - 0.5 - (i % 2) * 0.06, hd + 0.77], [x1, H - 0.5 - (i % 2) * 0.06, hd + 0.77], [x1, H - 0.2, hd + 0.75]) }
    if (b.tone === 0) { basket(g, -1.6, 0.92, 0.4, '#c9611f'); basket(g, -0.85, 0.92, 0.45, '#8f9a4a'); basket(g, 0.95, 0.92, 0.42, '#e9dfc4'); for (let i = 0; i < 4; i++) jar(g, -1.6 + i * 0.6, 1.41, -hd + 0.15, 0.42, ['#5a3f30', '#7d8a72', '#8a5a38', '#44545a'][i]); jar(g, 1.7, 0.92, 0.35, 0.5, '#7d8a72') }
    else if (b.tone === 1) { g.paint('#3a2230', MAT.cloth); g.box(b.w - 0.6, 0.03, 0.8, 0, 0.92, 0.42); for (let i = 0; i < 5; i++) { const s = 0.11 + (i % 3) * 0.035; g.at(-1.5 + i * 0.72, 0.95, 0.4, () => bell(g, s, s * 1.8, false, ['#a98238', '#7f8f8a', '#8a5a34', '#5f8a7a', '#b89040'][i])) } g.paint(WOOD, MAT.wood); g.box(b.w - 0.4, 0.05, 0.05, 0, H - 0.35, 0.2); for (let i = 0; i < 7; i++) g.at(-1.7 + i * 0.56, H - 0.62, 0.2, () => bell(g, 0.09, 0.17, false)) }
    else for (let i = 0; i < 5; i++) { g.paint(['#c65a2e', '#7fa693', '#d9a441', '#4a6a7a', '#a8324a'][i], MAT.cloth); g.box(0.62, 0.12, 0.42, -1.45 + i * 0.72, 0.92, 0.4); g.box(0.6, 0.1, 0.4, -1.45 + i * 0.72, 1.04, 0.4) }
    hang(-hw - 0.05, H - 0.3, hd + 0.35, 0.9); hang(hw + 0.05, H - 0.3, hd + 0.35, 0.9); crate(g, hw + 0.7, 0, -0.4, 0.6, 0.4)
  } else if (b.kind === 'gate') {
    const H = b.h, mo = b.id === 'gateMo', c = mo ? '#3a3a3e' : LACQ
    for (const s of [-1, 1]) { g.paint(STONE, MAT.stone); g.box(1.0, 1.4, 1.0, s * (hw - 0.3), -0.9, 0, 0.86); g.paint(c, MAT.wood); g.cyl(0.27, 0.24, H, 12, s * (hw - 0.3), 0.3, 0, false); for (const q of [-1, 1]) g.tube([[s * (hw - 0.3), 1.9, 0], [s * (hw - 0.3), 0.2, q * 0.95]], [0.09, 0.1], 6) }
    g.paint(c, MAT.wood); g.box(b.w + 1.2, 0.36, 0.32, 0, H - 0.4, 0); g.box(b.w + 0.2, 0.26, 0.24, 0, H - 1.25, 0); for (let i = -2; i <= 2; i++) g.box(0.16, 0.6, 0.16, i * b.w * 0.16, H - 1, 0)
    roof(g, b.w + 2.4, 2.6, H + 0.05, 0.95, b.w * 0.86, 0.4, mo ? '#2b2d31' : '#2f4a48', true)
    g.paint('#20302e', MAT.wood); g.box(1.9, 0.72, 0.1, 0, H - 1.12, 0.2); g.paint('#c79a3e', MAT.bronze); for (let i = 0; i < 2; i++) glyph(g, -0.4 + i * 0.8, H - 0.76, 0.26, i * 3 + b.w + b.z)
    hang(-hw + 0.75, H - 1.7, 0.1, 1.15); hang(hw - 0.75, H - 1.7, 0.1, 1.15)
  } else if (b.kind === 'pagoda') {
    const y = 0.4; plinth(g, b.w, b.d); steps(g, hd + 0.7, 2.2)
    for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3, x = Math.cos(a) * (hw - 0.4), z = Math.sin(a) * (hw - 0.4); post(g, x, z, y, b.h, 0.18) ; bracket(g, x, y + b.h - 0.05, z) }
    g.paint(LACQ, MAT.wood); for (let i = 0; i < 6; i++) { const a = ((i + 0.5) * Math.PI) / 3, q = (hw - 0.4) * Math.cos(Math.PI / 6); g.at(Math.cos(a) * q, 0, Math.sin(a) * q, () => { g.box(hw - 0.4, 0.22, 0.18, 0, y + b.h, 0); if (i !== 1) { g.box(hw - 0.4, 0.09, 0.1, 0, y + 0.8, 0); g.box(hw - 0.4, 0.07, 0.07, 0, y + 0.3, 0); for (let k = -3; k <= 3; k++) g.box(0.05, 0.5, 0.05, k * 0.4, y + 0.3, 0) } }, Math.PI / 2 - a) }
    let yy = y + b.h + 0.25, s = b.w + 2.4; for (let i = 0; i < 3; i++) { roof(g, s, s, yy, 1.35, i === 2 ? 0 : s * 0.42, 0.5, '#2f4a48', i > 0); if (i < 2) { g.paint(PLASTER, MAT.plaster); g.box(s * 0.44, 1.5, s * 0.44, 0, yy + 0.7, 0); for (let k = 0; k < 4; k++) g.at(0, yy + 1.25, 0, () => windowAt(g, 0, 0, s * 0.22 + 0.02, 1, 0.75), k * Math.PI / 2) } yy += 1.75; s *= 0.74 }
    for (const i of [1, 5, 2, 4]) { const a = (i * Math.PI) / 3; hang(Math.cos(a) * hw * 1.12, y + b.h - 0.25, Math.sin(a) * hw * 1.12, 1.1) }
  } else {
    g.paint(STONE, MAT.stone); g.box(b.w, 1.35, b.d, 0, -1, 0); g.box(b.w * 0.7, 0.2, 0.4, 0, 0, hd + 0.2)
    g.push(0, 0.35, -hd * 0.3); const w = b.w * 0.5, d = b.d * 0.42; g.paint('#77726a', MAT.stone); g.box(w * 1.9, 0.3, d * 1.9); for (const s of [-1, 1]) g.box(0.24, b.h - 1.3, d * 1.6, s * w * 0.82, 0.3, 0); g.box(w * 1.7, b.h - 1.3, 0.2, 0, 0.3, -d * 0.7); roof(g, w * 2.7, d * 3, b.h - 1, 1.1, w * 1.1, 0.35, '#565f5c', true)
    g.at(0, 0.3, 0, () => bell(g, 0.3, 0.6, false, '#6f7a5a')); g.pop()
    if (b.id === 'springp') hang(0.2, 1.7, hd + 0.1, 0.9, '#7fb6a8')
  }
  const cs = Math.cos(b.rot), sn = Math.sin(b.rot)
  for (const l of own) lamps.push({ x: l.x * cs + l.z * sn, y: l.y, z: -l.x * sn + l.z * cs, r: l.r })
  return g
}
/** Invented sign-writing: strokes on a grid. Decorative, not a real script. */
export function glyph(g: Geo, x: number, y: number, z: number, seed: number, s = 0.46) {
  const r = rng(seed * 97 + 3); const bar = (cx: number, cy: number, w: number, h: number, a = 0) => { g.push(x + cx * s, y + cy * s, z, 0, 0, a); g.box(w * s, h * s, 0.03, 0, -h * s / 2, 0); g.pop() }
  bar(0, 0.3, 0.9, 0.09); bar(0, -0.36, 1, 0.1); bar((r() - 0.5) * 0.3, 0, 0.1, 0.9); if (r() < 0.6) bar(0, 0.02, 0.7, 0.08); if (r() < 0.6) bar(-0.3, -0.05, 0.09, 0.5, 0.25); if (r() < 0.6) bar(0.3, -0.05, 0.09, 0.5, -0.3)
}
const mixHex = (a: string, b: string, t: number): string => { const p = (c: string, i: number) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16); return '#' + [0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, '0')).join('') }
