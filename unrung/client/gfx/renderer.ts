import type { Mesh, Program, Target, Tex } from './gl.ts'
import { bindInstances, freeTarget, mesh, program, target, texture } from './gl.ts'
import type { GL } from './gl.ts'
import { Geo } from './geo.ts'
import * as S from './shaders.ts'
import { noiseTexture, paintAtlas } from './atlas.ts'
import type { M4, V3 } from './math3.ts'
import { add, cross, inView, invert, lookAt, m4, mul, norm, ortho, perspective, planes, sub } from './math3.ts'

export interface Env {
  sunDir: V3; sunCol: V3; skyTop: V3; skyLow: V3; fogCol: V3; ambUp: V3; ambDn: V3
  /** density, height falloff, base height, sun inscatter */
  fog: [number, number, number, number]
  night: number; exposure: number; rain: number; windDir: [number, number]; wind: number; indoor: boolean; rays: number; warmth: number; leaves: number; fireflies: number; motes: number
}
export interface Light { x: number; y: number; z: number; r: number; c: V3 }
export interface Item { mesh: Mesh; model: M4; tint?: V3; glow?: V3; bright?: number; ghost?: number; bones?: Float32Array; blink?: number; shadow?: boolean; x: number; y: number; z: number; r: number; terrain?: boolean }
export interface Batch { mesh: Mesh; lod?: Mesh; buf: WebGLBuffer; chunks: { first: number; n: number; x: number; y: number; z: number; r: number }[]; far: number; lodAt: number; grass?: boolean; shadow: boolean; ground?: boolean }
export interface Decal { kind: number; x: number; y: number; z: number; r: number; h: number; rot: number; t: number; extra: number; c: V3; a: number }
export interface View { eye: V3; at: V3; fov: number; roll: number }
export interface Fx { hurt: number; hush: number; fade: number; insight: number }
export interface Quality { scale: number; shadow: number; msaa: number; ao: boolean; bloom: boolean; rays: boolean; grass: number; far: number; ambient: number }
export const PRESETS: Record<'low' | 'medium' | 'high' | 'ultra', Quality> = {
  low: { scale: 0.7, shadow: 1024, msaa: 0, ao: false, bloom: true, rays: false, grass: 0.35, far: 0.6, ambient: 0.4 },
  medium: { scale: 0.85, shadow: 1536, msaa: 2, ao: false, bloom: true, rays: true, grass: 0.65, far: 0.8, ambient: 0.7 },
  high: { scale: 1, shadow: 2048, msaa: 4, ao: true, bloom: true, rays: true, grass: 1, far: 1, ambient: 1 },
  ultra: { scale: 1.25, shadow: 3072, msaa: 4, ao: true, bloom: true, rays: true, grass: 1.35, far: 1.35, ambient: 1.2 },
}
const NEAR = 0.12, FAR = 1200, IDENT = m4()

export class Renderer {
  gl: GL
  canvas: HTMLCanvasElement
  q: Quality = PRESETS.high
  w = 0; h = 0
  /** Extra resolution factor steered by the frame-time governor. */
  dyn = 1
  stats = { draws: 0, tris: 0 }
  atlas: Tex; noise: Tex
  private hdr: boolean
  private P: Record<string, Program> = {}
  private ms: { f: WebGLFramebuffer; c: WebGLRenderbuffer; d: WebGLRenderbuffer } | null = null
  private scene!: Target; private depth!: Tex; private aoT: Target[] = []; private bloomT: Target[] = []; private rayT: Target | null = null
  private sm: { f: WebGLFramebuffer; t: Tex; n: number } | null = null
  private box: Mesh; private empty: WebGLVertexArrayObject
  private partBuf: WebGLBuffer; private partVao: WebGLVertexArrayObject
  view = m4(); proj = m4(); vp = m4(); inv = m4()
  private lv = [m4(), m4()]
  eye: V3 = [0, 0, 0]; right: V3 = [1, 0, 0]; up: V3 = [0, 1, 0]

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false })
    if (!gl) throw new Error('This browser does not offer WebGL 2, which the game needs to draw.')
    this.gl = gl; this.canvas = canvas
    this.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float')
    gl.getExtension('OES_texture_float_linear')
    this.atlas = paintAtlas(gl); this.noise = noiseTexture(gl)
    const p = (n: string, v: string, f: string, d: string[] = []) => { this.P[n] = program(gl, n, v, f, d) }
    p('solid', S.WORLD_VS, S.WORLD_FS); p('skin', S.WORLD_VS, S.WORLD_FS, ['SKIN']); p('inst', S.WORLD_VS, S.WORLD_FS, ['INST']); p('grass', S.WORLD_VS, S.WORLD_FS, ['INST', 'GRASS']); p('ground', S.WORLD_VS, S.TERRAIN_FS)
    p('dSolid', S.WORLD_VS, S.DEPTH_FS, ['DEPTH']); p('dSkin', S.WORLD_VS, S.DEPTH_FS, ['DEPTH', 'SKIN']); p('dInst', S.WORLD_VS, S.DEPTH_FS, ['DEPTH', 'INST'])
    p('sky', S.SKY_VS, S.SKY_FS); p('water', S.WATER_VS, S.WATER_FS); p('part', S.PART_VS, S.PART_FS); p('ambi', S.AMBI_VS, S.PART_FS); p('decal', S.DECAL_VS, S.DECAL_FS)
    p('ao', S.QUAD_VS, S.AO_FS); p('blur', S.QUAD_VS, S.BLUR_FS); p('down', S.QUAD_VS, S.DOWN_FS); p('up', S.QUAD_VS, S.UP_FS); p('rays', S.QUAD_VS, S.RAYS_FS); p('final', S.QUAD_VS, S.FINAL_FS)
    const g = new Geo(); g.box(2, 2, 2, 0, -1, 0); this.box = mesh(gl, g)
    this.empty = gl.createVertexArray()!
    this.partBuf = gl.createBuffer()!; this.partVao = gl.createVertexArray()!
    gl.bindVertexArray(this.partVao); bindInstances(gl, this.partBuf, 0); gl.bindVertexArray(null)
    this.resize()
  }
  setQuality(q: Quality) { this.q = q; this.sm = null; this.w = 0; this.resize() }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), cw = Math.max(2, Math.round(this.canvas.clientWidth * dpr)), ch = Math.max(2, Math.round(this.canvas.clientHeight * dpr))
    if (this.canvas.width !== cw || this.canvas.height !== ch) { this.canvas.width = cw; this.canvas.height = ch }
    // Cap internal pixels so high-density screens do not quietly quadruple the cost.
    const k = Math.min(1, Math.sqrt((2560 * 1440) / (cw * ch))) * this.q.scale * this.dyn
    const w = Math.max(2, Math.round(cw * k)), h = Math.max(2, Math.round(ch * k))
    if (w === this.w && h === this.h) return
    this.w = w; this.h = h
    const gl = this.gl
    if (this.ms) { gl.deleteFramebuffer(this.ms.f); gl.deleteRenderbuffer(this.ms.c); gl.deleteRenderbuffer(this.ms.d) }
    if (this.scene) { freeTarget(gl, this.scene); gl.deleteTexture(this.depth.t) }
    for (const t of [...this.aoT, ...this.bloomT, ...(this.rayT ? [this.rayT] : [])]) freeTarget(gl, t)
    this.scene = target(gl, w, h, this.hdr)
    this.depth = texture(gl, w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, { linear: false })
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scene.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth.t, 0)
    const f = gl.createFramebuffer()!, c = gl.createRenderbuffer()!, d = gl.createRenderbuffer()!, fmt = this.hdr ? gl.RGBA16F : gl.RGBA8
    const n = Math.min(this.q.msaa, (gl.getInternalformatParameter(gl.RENDERBUFFER, fmt, gl.SAMPLES) as Int32Array)[0] ?? 0)
    gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmt, w, h)
    gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h)
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d)
    this.ms = { f, c, d }
    this.aoT = this.q.ao ? [target(gl, w / 2, h / 2, false), target(gl, w / 2, h / 2, false)] : []
    this.bloomT = []
    if (this.q.bloom) for (let i = 1; i < 6; i++) this.bloomT.push(target(gl, w >> i, h >> i, this.hdr))
    this.rayT = this.q.rays ? target(gl, w / 4, h / 4, false) : null
  }
  private shadowMap() {
    if (this.sm && this.sm.n === this.q.shadow) return this.sm
    const gl = this.gl, n = this.q.shadow
    const t = texture(gl, n * 2, n, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, { compare: true }), f = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t.t, 0)
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE)
    return (this.sm = { f, t, n })
  }
  private use(n: string): Program { this.gl.useProgram(this.P[n].p); return this.P[n] }
  private bind(p: Program, name: string, t: WebGLTexture, unit: number) { const l = p.u[name]; if (l) { this.gl.activeTexture(this.gl.TEXTURE0 + unit); this.gl.bindTexture(this.gl.TEXTURE_2D, t); this.gl.uniform1i(l, unit) } }
  private common(p: Program, e: Env, time: number, lights: Light[]) {
    const gl = this.gl, u = p.u
    const v3 = (n: string, v: V3) => { if (u[n]) gl.uniform3fv(u[n], v) }
    if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, this.vp)
    if (u.uInv) gl.uniformMatrix4fv(u.uInv, false, this.inv)
    v3('uCam', this.eye); v3('uSunDir', e.sunDir); v3('uSunCol', e.sunCol); v3('uSkyTop', e.skyTop); v3('uSkyLow', e.skyLow); v3('uFogCol', e.fogCol); v3('uAmbUp', e.ambUp); v3('uAmbDn', e.ambDn); v3('uRight', this.right); v3('uUp', this.up)
    if (u.uTime) gl.uniform1f(u.uTime, time)
    if (u.uWind) gl.uniform4f(u.uWind, e.windDir[0], e.windDir[1], e.wind, e.rain)
    if (u.uFog) gl.uniform4fv(u.uFog, e.fog)
    if (u.uNight) gl.uniform1f(u.uNight, e.night)
    if (u.uRes) gl.uniform2f(u.uRes, this.w, this.h)
    if (u.uNF) gl.uniform2f(u.uNF, NEAR, FAR)
    this.bind(p, 'uNoise', this.noise.t, 0); this.bind(p, 'uAtlas', this.atlas.t, 1)
    if (u.uShadow) { const s = this.shadowMap(); this.bind(p, 'uShadow', s.t.t, 2); gl.uniform1f(u.uShadowTex, 1 / (s.n * 2)); const m = new Float32Array(32); m.set(this.lv[0]); m.set(this.lv[1], 16); gl.uniformMatrix4fv(u.uSM, false, m) }
    if (u.uLN) {
      const n = Math.min(12, lights.length), a = new Float32Array(48), b = new Float32Array(36)
      for (let i = 0; i < n; i++) { const l = lights[i]; a.set([l.x, l.y, l.z, l.r], i * 4); b.set(l.c, i * 3) }
      gl.uniform1i(u.uLN, n); if (n) { gl.uniform4fv(u.uLP, a); gl.uniform3fv(u.uLC, b) }
    }
  }
  private drawItem(p: Program, it: Item) {
    const gl = this.gl, u = p.u, w = it.tint ?? [1, 1, 1], g = it.glow ?? [0, 0, 0]
    gl.uniformMatrix4fv(u.uModel, false, it.model)
    if (u.uTint) gl.uniform4f(u.uTint, w[0], w[1], w[2], 1)
    if (u.uGlow) gl.uniform4f(u.uGlow, g[0], g[1], g[2], it.bright ?? 0)
    if (u.uGhost) gl.uniform1f(u.uGhost, it.ghost ?? 0)
    if (u.uFace) gl.uniform2f(u.uFace, it.blink ?? 0, 0)
    if (it.bones && u.uBones) gl.uniform4fv(u.uBones, it.bones)
    gl.bindVertexArray(it.mesh.vao); gl.drawElements(gl.TRIANGLES, it.mesh.n, it.mesh.type, 0)
    this.stats.draws++; this.stats.tris += it.mesh.n / 3
  }
  private drawBatch(b: Batch, pl: Float32Array, far: number, shadow: boolean) {
    const gl = this.gl
    for (const c of b.chunks) {
      const d = Math.hypot(c.x - this.eye[0], c.z - this.eye[2]) - c.r
      if (d > far || !inView(pl, c.x, c.y, c.z, c.r)) continue
      const m = b.lod && (d > b.lodAt * this.q.far || shadow && d > b.lodAt * 0.5) ? b.lod : b.mesh
      gl.bindVertexArray(m.vao); bindInstances(gl, b.buf, c.first)
      gl.drawElementsInstanced(gl.TRIANGLES, m.n, m.type, 0, c.n)
      this.stats.draws++; this.stats.tris += (m.n / 3) * c.n
    }
  }
  private quad() { this.gl.bindVertexArray(this.empty); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3) }

  frame(view: View, env: Env, time: number, items: Item[], batches: Batch[], water: Mesh[], parts: Float32Array, partN: number, decals: Decal[], lights: Light[], fx: Fx) {
    const gl = this.gl
    this.resize(); this.stats.draws = this.stats.tris = 0
    this.eye = view.eye
    const fwd = norm(sub(view.at, view.eye)); this.right = norm(cross(fwd, [0, 1, 0]))
    if (view.roll) this.right = norm(add(this.right, cross(this.right, fwd), view.roll))
    this.up = cross(this.right, fwd)
    const aspect = this.canvas.width / this.canvas.height
    lookAt(this.view, view.eye, view.at, this.up); perspective(this.proj, view.fov, aspect, NEAR, FAR); mul(this.vp, this.proj, this.view); invert(this.inv, this.vp)
    const pl = planes(this.vp)
    this.shadows(env, time, items, batches, fwd)

    // ---- Opaque
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms!.f); gl.viewport(0, 0, this.w, this.h)
    gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE)
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const seen = items.filter((i) => inView(pl, i.x, i.y, i.z, i.r))
    for (const [name, list] of [['solid', seen.filter((i) => !i.bones && !i.terrain)], ['skin', seen.filter((i) => i.bones)], ['ground', seen.filter((i) => i.terrain)]] as const) {
      if (!list.length) continue
      const p = this.use(name); this.common(p, env, time, lights)
      for (const i of list) this.drawItem(p, i)
    }
    if (batches.length) {
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE)
      let p = this.use('inst'); this.common(p, env, time, lights); if (p.u.uGlow) gl.uniform4f(p.u.uGlow, 0, 0, 0, 0); gl.uniform1f(p.u.uGhost, 0)
      for (const b of batches) if (!b.grass) this.drawBatch(b, pl, b.far * this.q.far, false)
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE)
      p = this.use('grass'); this.common(p, env, time, lights); gl.uniform4f(p.u.uGlow, 0, 0, 0, 0); gl.uniform1f(p.u.uGhost, 0)
      for (const b of batches) if (b.grass) { const f = b.far * Math.min(1.25, 0.55 + this.q.grass * 0.45); gl.uniform1f(p.u.uFar, f); this.drawBatch(b, pl, f, false) }
    }
    { const p = this.use('sky'); this.common(p, env, time, []); gl.uniform1f(p.u.uIndoor, env.indoor ? 1 : 0); gl.depthMask(false); this.quad() }
    this.resolve(true)

    // ---- Transparent, reading the resolved scene
    gl.enable(gl.BLEND)
    if (water.length) {
      gl.depthMask(true)
      const p = this.use('water'); this.common(p, env, time, lights); this.bind(p, 'uScene', this.scene.c.t, 3); this.bind(p, 'uDepth', this.depth.t, 4)
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE)
      for (const m of water) { gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, m.type, 0); this.stats.draws++ }
      gl.depthMask(false)
    }
    gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE)
    if (decals.length) {
      const p = this.use('decal'); this.common(p, env, time, []); this.bind(p, 'uDepth', this.depth.t, 4)
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.bindVertexArray(this.box.vao)
      for (const d of decals) {
        gl.uniform4f(p.u.uBox, d.x, d.y, d.z, d.r); gl.uniform4f(p.u.uRot, Math.cos(d.rot), Math.sin(d.rot), d.h, 0); gl.uniform4f(p.u.uTintA, d.c[0], d.c[1], d.c[2], d.a); gl.uniform4f(p.u.uShape, d.kind, d.t, d.extra, 0)
        gl.drawElements(gl.TRIANGLES, this.box.n, this.box.type, 0)
      }
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE)
    }
    if (partN) {
      const p = this.use('part'); this.common(p, env, time, []); this.bind(p, 'uDepth', this.depth.t, 4)
      gl.bindVertexArray(this.partVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf); gl.bufferData(gl.ARRAY_BUFFER, parts.subarray(0, partN * 12), gl.STREAM_DRAW)
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, partN)
    }
    {
      const p = this.use('ambi'); this.common(p, env, time, []); this.bind(p, 'uDepth', this.depth.t, 4); gl.bindVertexArray(this.empty)
      for (const [k, n, a] of [[0, 150, env.leaves], [1, 1500, env.rain], [2, 130, env.fireflies], [3, 260, env.motes]]) if (a > 0.02) { gl.uniform4f(p.u.uKind, k, a, 0, 0); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(n * this.q.ambient)) }
    }
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST)
    this.resolve(false)
    this.post(env, time, fx, aspect, view.fov)
  }
  private resolve(depth: boolean) {
    const gl = this.gl
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms!.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.scene.f)
    gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    if (depth) gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms!.f)
  }
  private shadows(e: Env, time: number, items: Item[], batches: Batch[], fwd: V3) {
    const gl = this.gl, s = this.shadowMap()
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.f); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 2.5); gl.disable(gl.CULL_FACE)
    gl.viewport(0, 0, s.n * 2, s.n); gl.clear(gl.DEPTH_BUFFER_BIT)
    const dir = e.sunDir[1] > 0.04 ? e.sunDir : norm([e.sunDir[0], 0.05, e.sunDir[2]])
    for (let c = 0; c < 2; c++) {
      const R = c ? 95 : 17, off = c ? 62 : 9, ctr = add(this.eye, norm([fwd[0], fwd[1] * 0.4, fwd[2]]), off)
      const V = lookAt(m4(), add(ctr, dir, 170), ctr), Pm = ortho(m4(), R, R, 1, 400)
      // Snap to whole texels so shadows do not shimmer as the camera moves.
      const VP = mul(m4(), Pm, V), t = 2 / s.n
      VP[12] = Math.round(VP[12] / t) * t; VP[13] = Math.round(VP[13] / t) * t
      this.lv[c] = VP
      gl.viewport(c * s.n, 0, s.n, s.n)
      const pl = planes(VP)
      const list = items.filter((i) => i.shadow !== false && inView(pl, i.x, i.y, i.z, i.r))
      for (const [n, l] of [['dSolid', list.filter((i) => !i.bones)], ['dSkin', list.filter((i) => i.bones)]] as const) {
        if (!l.length) continue
        const p = this.use(n); this.common(p, e, time, []); gl.uniformMatrix4fv(p.u.uLVP, false, VP)
        for (const i of l) this.drawItem(p, i)
      }
      const p = this.use('dInst'); this.common(p, e, time, []); gl.uniformMatrix4fv(p.u.uLVP, false, VP)
      for (const b of batches) if (b.shadow && !(b.ground && c)) this.drawBatch(b, pl, c || dir[1] < 0.35 ? 170 : 60, true)
    }
    gl.disable(gl.POLYGON_OFFSET_FILL)
  }
  private pass(name: string, t: Target | null, f: (p: Program) => void) {
    const gl = this.gl, p = this.use(name)
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null); gl.viewport(0, 0, t ? t.w : this.canvas.width, t ? t.h : this.canvas.height)
    f(p); this.quad()
  }
  private post(e: Env, time: number, fx: Fx, aspect: number, fov: number) {
    const gl = this.gl, B = this.bloomT, th = Math.tan(fov / 2)
    if (this.aoT.length) {
      this.pass('ao', this.aoT[0], (p) => { this.bind(p, 'uDepth', this.depth.t, 0); gl.uniform2f(p.u.uRes, this.w, this.h); gl.uniform2f(p.u.uNF, NEAR, FAR); gl.uniform2f(p.u.uTan, th * aspect, th) })
      for (let i = 0; i < 2; i++) this.pass('blur', this.aoT[1 - i], (p) => { this.bind(p, 'uTex', this.aoT[i].c.t, 0); gl.uniform2f(p.u.uDir, i ? 0 : 1.3 / this.aoT[0].w, i ? 1.3 / this.aoT[0].h : 0) })
    }
    if (B.length) {
      for (let i = 0; i < B.length; i++) this.pass('down', B[i], (p) => { const s = i ? B[i - 1] : this.scene; this.bind(p, 'uTex', s.c.t, 0); gl.uniform2f(p.u.uPx, 1 / s.w, 1 / s.h); gl.uniform1f(p.u.uFirst, i ? 0 : 1) })
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE)
      for (let i = B.length - 2; i >= 0; i--) this.pass('up', B[i], (p) => { this.bind(p, 'uTex', B[i + 1].c.t, 0); gl.uniform2f(p.u.uPx, 1 / B[i + 1].w, 1 / B[i + 1].h) })
      gl.disable(gl.BLEND)
    }
    const sp = add(this.eye, e.sunDir, 500), v = this.vp, w = v[3] * sp[0] + v[7] * sp[1] + v[11] * sp[2] + v[15]
    const sx = (v[0] * sp[0] + v[4] * sp[1] + v[8] * sp[2] + v[12]) / w, sy = (v[1] * sp[0] + v[5] * sp[1] + v[9] * sp[2] + v[13]) / w
    const amt = w > 0 && !e.indoor ? e.rays * Math.max(0, 1 - Math.max(Math.abs(sx), Math.abs(sy)) * 0.55) : 0
    if (this.rayT) this.pass('rays', this.rayT, (p) => { this.bind(p, 'uDepth', this.depth.t, 0); gl.uniform2f(p.u.uSun, sx * 0.5 + 0.5, sy * 0.5 + 0.5); gl.uniform1f(p.u.uAmt, amt) })
    this.pass('final', null, (p) => {
      const black = this.black()
      this.bind(p, 'uTex', this.scene.c.t, 0); this.bind(p, 'uBloom', B[0]?.c.t ?? black, 1); this.bind(p, 'uAO', this.aoT[0]?.c.t ?? black, 2); this.bind(p, 'uRays', this.rayT?.c.t ?? black, 3)
      gl.uniform1f(p.u.uHasAO, this.aoT.length ? 1 : 0); gl.uniform1f(p.u.uExp, e.exposure); gl.uniform1f(p.u.uTime, time % 10)
      gl.uniform3fv(p.u.uSunTint, e.sunCol); gl.uniform4f(p.u.uGrade, e.warmth, 0.28, 1.12, 0.42); gl.uniform4f(p.u.uFx, fx.hurt, fx.hush, fx.fade, fx.insight)
    })
  }
  private blackT: Tex | null = null
  private black() { return (this.blackT ??= texture(this.gl, 1, 1, this.gl.RGBA8, this.gl.RGBA, this.gl.UNSIGNED_BYTE, { data: new Uint8Array([0, 0, 0, 255]) })).t }
  /** World point to CSS pixels, or null when behind the camera. */
  project(x: number, y: number, z: number): [number, number, number] | null {
    const v = this.vp, w = v[3] * x + v[7] * y + v[11] * z + v[15]
    if (w <= 0.1) return null
    return [((v[0] * x + v[4] * y + v[8] * z + v[12]) / w * 0.5 + 0.5) * this.canvas.clientWidth, (0.5 - (v[1] * x + v[5] * y + v[9] * z + v[13]) / w * 0.5) * this.canvas.clientHeight, w]
  }
  item(m: Mesh, x: number, y: number, z: number, model: M4 = IDENT, o: Partial<Item> = {}): Item { return { mesh: m, model, x, y: y + m.cy, z, r: m.radius, ...o } }
}
