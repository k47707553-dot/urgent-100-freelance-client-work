import type { Geo } from './geo.ts'
export type GL = WebGL2RenderingContext

export interface Program { p: WebGLProgram; u: Record<string, WebGLUniformLocation> }
export function program(gl: GL, name: string, vs: string, fs: string, defs: string[] = []): Program {
  const head = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DShadow;\n' + defs.map((d) => `#define ${d}\n`).join('')
  const sh = (t: number, src: string) => {
    const s = gl.createShader(t)!
    gl.shaderSource(s, head + src); gl.compileShader(s)
    return s
  }
  const p = gl.createProgram()!, a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs)
  gl.attachShader(p, a); gl.attachShader(p, b)
  ATTRS.forEach((n, i) => gl.bindAttribLocation(p, i, n))
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Shader "${name}" failed: ${gl.getShaderInfoLog(a) || gl.getShaderInfoLog(b) || gl.getProgramInfoLog(p)}`)
  const u: Program['u'] = {}
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i)!.name; u[n.replace('[0]', '')] = gl.getUniformLocation(p, n)! }
  return { p, u }
}
export const ATTRS = ['aPos', 'aNor', 'aCol', 'aExt', 'aUv', 'aBone', 'aWgt', 'iA', 'iB', 'iC']

/** Interleaved static mesh. 32 bytes a vertex, 40 with skinning. */
export interface Mesh { vao: WebGLVertexArrayObject; vbo: WebGLBuffer; ibo: WebGLBuffer; n: number; type: number; radius: number; cy: number; skinned: boolean }
export function mesh(gl: GL, g: Geo): Mesh {
  const n = g.pos.length / 3, skinned = g.bones.length > 0, stride = skinned ? 40 : 32
  const buf = new ArrayBuffer(n * stride), f = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf)
  let r = 0, lo = 1e9, hi = -1e9
  for (let i = 0; i < n; i++) { lo = Math.min(lo, g.pos[i * 3 + 1]); hi = Math.max(hi, g.pos[i * 3 + 1]) }
  const cy = (lo + hi) / 2
  for (let i = 0; i < n; i++) {
    const o = i * stride, q = o / 4
    const x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2]
    r = Math.max(r, Math.hypot(x, y - cy, z))
    f[q] = x; f[q + 1] = y; f[q + 2] = z
    for (let k = 0; k < 3; k++) i8[o + 12 + k] = Math.round(g.nor[i * 3 + k] * 127)
    for (let k = 0; k < 4; k++) { u8[o + 16 + k] = Math.max(0, Math.min(255, Math.round(g.col[i * 4 + k] * 255))); u8[o + 20 + k] = g.ext[i * 4 + k] }
    f[q + 6] = g.uv[i * 2]; f[q + 7] = g.uv[i * 2 + 1]
    if (skinned) for (let k = 0; k < 4; k++) { u8[o + 32 + k] = g.bones[i * 4 + k]; u8[o + 36 + k] = Math.round(g.weights[i * 4 + k] * 255) }
  }
  const vao = gl.createVertexArray()!, vbo = gl.createBuffer()!, ibo = gl.createBuffer()!
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW)
  const at = (l: number, s: number, t: number, nm: boolean, o: number) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, t, nm, stride, o) }
  at(0, 3, gl.FLOAT, false, 0); at(1, 3, gl.BYTE, true, 12); at(2, 4, gl.UNSIGNED_BYTE, true, 16); at(3, 4, gl.UNSIGNED_BYTE, false, 20); at(4, 2, gl.FLOAT, false, 24)
  if (skinned) { at(5, 4, gl.UNSIGNED_BYTE, false, 32); at(6, 4, gl.UNSIGNED_BYTE, true, 36) }
  const idx = n > 65535 ? new Uint32Array(g.idx) : new Uint16Array(g.idx)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW)
  gl.bindVertexArray(null)
  return { vao, vbo, ibo, n: g.idx.length, type: n > 65535 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, radius: r, cy, skinned }
}
export function freeMesh(gl: GL, m: Mesh) { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vbo); gl.deleteBuffer(m.ibo) }

/** Points the per-instance attributes (3 x vec4) of a mesh at a range of an instance buffer. */
export function bindInstances(gl: GL, buf: WebGLBuffer, first: number) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buf)
  for (let k = 0; k < 3; k++) { gl.enableVertexAttribArray(7 + k); gl.vertexAttribPointer(7 + k, 4, gl.FLOAT, false, 48, first * 48 + k * 16); gl.vertexAttribDivisor(7 + k, 1) }
}

export interface Tex { t: WebGLTexture; w: number; h: number }
export function texture(gl: GL, w: number, h: number, ifmt: number, fmt: number, type: number, o: { data?: ArrayBufferView | null; img?: TexImageSource; linear?: boolean; mips?: boolean; repeat?: boolean; compare?: boolean } = {}): Tex {
  const t = gl.createTexture()!
  gl.bindTexture(gl.TEXTURE_2D, t)
  if (o.img) gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, fmt, type, o.img); else gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, o.data ?? null)
  const lin = o.linear !== false
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mips ? gl.LINEAR_MIPMAP_LINEAR : lin ? gl.LINEAR : gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, lin ? gl.LINEAR : gl.NEAREST)
  const wr = o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wr); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wr)
  if (o.compare) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL) }
  if (o.mips) gl.generateMipmap(gl.TEXTURE_2D)
  return { t, w, h }
}
export interface Target { f: WebGLFramebuffer; c: Tex; w: number; h: number }
export function target(gl: GL, w: number, h: number, hdr: boolean): Target {
  w = Math.max(1, w | 0); h = Math.max(1, h | 0)
  const c = hdr ? texture(gl, w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT) : texture(gl, w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE)
  const f = gl.createFramebuffer()!
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c.t, 0)
  return { f, c, w, h }
}
export function freeTarget(gl: GL, t: Target) { gl.deleteFramebuffer(t.f); gl.deleteTexture(t.c.t) }
