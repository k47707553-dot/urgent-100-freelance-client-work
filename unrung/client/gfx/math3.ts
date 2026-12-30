/** Column-major 4x4 matrices and small vector helpers. */
export type M4 = Float32Array
export type V3 = [number, number, number]
export const m4 = (): M4 => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m }
export function mul(o: M4, a: M4, b: M4): M4 {
  for (let c = 0; c < 4; c++) {
    const x = b[c * 4], y = b[c * 4 + 1], z = b[c * 4 + 2], w = b[c * 4 + 3]
    for (let r = 0; r < 4; r++) T[c * 4 + r] = a[r] * x + a[4 + r] * y + a[8 + r] * z + a[12 + r] * w
  }
  o.set(T)
  return o
}
const T = new Float32Array(16)
export function perspective(o: M4, fov: number, aspect: number, near: number, far: number): M4 {
  const f = 1 / Math.tan(fov / 2)
  o.fill(0); o[0] = f / aspect; o[5] = f; o[10] = (far + near) / (near - far); o[11] = -1; o[14] = (2 * far * near) / (near - far)
  return o
}
export function ortho(o: M4, r: number, t: number, n: number, f: number): M4 {
  o.fill(0); o[0] = 1 / r; o[5] = 1 / t; o[10] = -2 / (f - n); o[14] = -(f + n) / (f - n); o[15] = 1
  return o
}
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
export const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
export function lookAt(o: M4, eye: V3, at: V3, up: V3 = [0, 1, 0]): M4 {
  const z = norm(sub(eye, at)), x = norm(cross(up, z)), y = cross(z, x)
  o.set([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1])
  return o
}
export function invert(o: M4, m: M4): M4 {
  const [a, b, c, d, e, f, g, h, i, j, k, l, n, p, q, r] = m
  const A = a * f - b * e, B = a * g - c * e, C = a * h - d * e, D = b * g - c * f, E = b * h - d * f, F = c * h - d * g
  const G = i * p - j * n, H = i * q - k * n, I = i * r - l * n, J = j * q - k * p, K = j * r - l * p, L = k * r - l * q
  const t = 1 / (A * L - B * K + C * J + D * I - E * H + F * G)
  o.set([(f * L - g * K + h * J) * t, (c * K - b * L - d * J) * t, (p * F - q * E + r * D) * t, (k * E - j * F - l * D) * t,
    (g * I - e * L - h * H) * t, (a * L - c * I + d * H) * t, (q * C - n * F - r * B) * t, (i * F - k * C + l * B) * t,
    (e * K - f * I + h * G) * t, (b * I - a * K - d * G) * t, (n * E - p * C + r * A) * t, (j * C - i * E - l * A) * t,
    (f * H - e * J - g * G) * t, (a * J - b * H + c * G) * t, (p * B - n * D - q * A) * t, (i * D - j * B + k * A) * t])
  return o
}
/** Translation, Euler rotation (Y then X then Z) and scale. */
export function trs(o: M4, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx): M4 {
  const cy = Math.cos(ry), sy_ = Math.sin(ry), cx = Math.cos(rx), sx_ = Math.sin(rx), cz = Math.cos(rz), sz_ = Math.sin(rz)
  o[0] = (cy * cz + sy_ * sx_ * sz_) * sx; o[1] = cx * sz_ * sx; o[2] = (-sy_ * cz + cy * sx_ * sz_) * sx; o[3] = 0
  o[4] = (-cy * sz_ + sy_ * sx_ * cz) * sy; o[5] = cx * cz * sy; o[6] = (sy_ * sz_ + cy * sx_ * cz) * sy; o[7] = 0
  o[8] = sy_ * cx * sz; o[9] = -sx_ * sz; o[10] = cy * cx * sz; o[11] = 0
  o[12] = x; o[13] = y; o[14] = z; o[15] = 1
  return o
}
/** Six planes from a view-projection matrix, for culling. */
export function planes(vp: M4): Float32Array {
  const p = new Float32Array(24)
  for (let i = 0; i < 6; i++) {
    const s = i % 2 ? -1 : 1, r = i >> 1
    let l = 0
    for (let k = 0; k < 4; k++) { p[i * 4 + k] = vp[k * 4 + 3] + s * vp[k * 4 + r]; if (k < 3) l += p[i * 4 + k] ** 2 }
    l = Math.sqrt(l)
    for (let k = 0; k < 4; k++) p[i * 4 + k] /= l
  }
  return p
}
export function inView(p: Float32Array, x: number, y: number, z: number, r: number): boolean {
  for (let i = 0; i < 24; i += 4) if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -r) return false
  return true
}
/** sRGB hex to linear RGB. */
export function hex(c: string): V3 {
  const n = parseInt(c.slice(1), 16)
  const f = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
  return [f(n >> 16), f((n >> 8) & 255), f(n & 255)]
}
