import { clamp } from '../../shared/math.ts'
import type { Tone } from '../../shared/data/chimes.ts'
import { TONES } from '../../shared/data/chimes.ts'

export interface Volumes { master: number; music: number; ambience: number; effects: number; ui: number; mute: boolean }
export type Mood = 'title' | 'day' | 'night' | 'combat' | 'boss' | 'cave' | 'stair' | 'still'
export interface Air { wind: number; water: number; rain: number; cave: number; night: number; birds: number; fire: number }
type Bus = 'music' | 'ambience' | 'effects' | 'ui'
/** The five tones the whole score is built from: D, E, G, A, B-flat's neighbour B. */
const ROOT = 146.83, STEPS = [0, 2, 4, 7, 9]
export const pitch = (degree: number, oct = 0) => ROOT * 2 ** (oct + Math.floor(degree / 5) + STEPS[((degree % 5) + 5) % 5] / 12)

/** Every sound is synthesised here; there are no audio files. */
export class Sound {
  ctx: AudioContext | null = null
  vol: Volumes = { master: 0.8, music: 0.6, ambience: 0.7, effects: 0.85, ui: 0.6, mute: false }
  mood: Mood = 'title'
  private bus = {} as Record<Bus | 'master' | 'verb', GainNode>
  private noise!: AudioBuffer
  private plucks = new Map<number, AudioBuffer>()
  private air: Partial<Record<keyof Air, { g: GainNode; f?: BiquadFilterNode }>> = {}
  private airNow: Air = { wind: 0, water: 0, rain: 0, cave: 0, night: 0, birds: 0, fire: 0 }
  private beat = 0; private next = 0; private phrase = 0; private bar: number[] = []
  private chirp = 2
  private voices = 0
  /** What the last sounds were, for tests and captions. */
  log: string[] = []

  /** Must be called from a click or key press. */
  start() {
    if (this.ctx) { void this.ctx.resume(); return }
    const Ctx = window.AudioContext
    if (!Ctx) return
    const c = (this.ctx = new Ctx())
    const g = (v: number, to: AudioNode) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n }
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -12; lim.ratio.value = 5; lim.release.value = 0.2; lim.connect(c.destination)
    this.bus.master = g(1, lim)
    const conv = c.createConvolver(), len = c.sampleRate * 2.8, ir = c.createBuffer(2, len, c.sampleRate)
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len; i++) { const t = i / len; lp += (Math.random() * 2 - 1 - lp) * (0.65 - t * 0.5); d[i] = lp * (1 - t) ** 3.2 } }
    conv.buffer = ir; conv.connect(this.bus.master); this.bus.verb = g(0.55, conv)
    for (const b of ['music', 'ambience', 'effects', 'ui'] as const) this.bus[b] = g(1, this.bus.master)
    g(0.6, this.bus.verb).gain.value = 1; this.bus.music.connect(this.bus.verb)
    const n = (this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.makeAir(); this.apply(); this.next = c.currentTime + 0.3
  }
  suspend(on: boolean) { if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()) }
  apply(v: Partial<Volumes> = {}) {
    Object.assign(this.vol, v)
    if (!this.ctx) return
    const t = this.ctx.currentTime, V = this.vol
    this.bus.master.gain.setTargetAtTime(V.mute ? 0 : V.master ** 1.6, t, 0.05)
    for (const b of ['music', 'ambience', 'effects', 'ui'] as const) this.bus[b].gain.setTargetAtTime(V[b] ** 1.6, t, 0.05)
  }
  // ---- Building blocks -----------------------------------------------------------------------------
  private env(bus: Bus, peak: number, t: number, a: number, dec: number, wet = 0, pan = 0): GainNode {
    const c = this.ctx!, g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec)
    let out: AudioNode = g; if (pan) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); out = p }
    out.connect(this.bus[bus]); if (wet && bus !== 'music') { const w = c.createGain(); w.gain.value = wet * this.vol[bus]; out.connect(w); w.connect(this.bus.verb) }
    return g
  }
  private osc(type: OscillatorType, f0: number, to: AudioNode, t: number, dur: number, f1 = f0, glide = dur) {
    const o = this.ctx!.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(8, f1), t + glide)
    o.connect(to); o.start(t); o.stop(t + dur + 0.05); this.voices++; o.onended = () => { this.voices-- }
    return o
  }
  private hiss(to: AudioNode, t: number, dur: number, type: BiquadFilterType, f0: number, q = 0.8, f1 = f0) {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur)
    s.connect(f); f.connect(to); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05)
  }
  /** Bronze: slightly inharmonic partials, the hum an octave below ringing longest. */
  bell(freq: number, vol: number, dur = 3, bus: Bus = 'effects', at = 0, pan = 0) {
    if (!this.ctx || this.voices > 90) return
    const t = this.ctx.currentTime + at
    for (const [r, a, d] of [[0.5, 0.55, 1], [1, 1, 0.8], [1.19, 0.42, 0.6], [1.504, 0.3, 0.45], [2.01, 0.42, 0.4], [2.74, 0.2, 0.22], [3.76, 0.12, 0.12], [5.4, 0.07, 0.06]]) this.osc('sine', freq * r * (1 + (Math.random() - 0.5) * 0.002), this.env(bus, vol * a * 0.3, t, 0.003, dur * d, 0.6, pan), t, dur * d)
    this.hiss(this.env(bus, vol * 0.12, t, 0.001, 0.03), t, 0.04, 'highpass', 3000)
  }
  /** Plucked silk string (Karplus-Strong), rendered once per note. */
  private pluck(freq: number, vol: number, at: number, bus: Bus = 'music', pan = 0) {
    const c = this.ctx!, key = Math.round(freq * 4)
    let b = this.plucks.get(key)
    if (!b) {
      const sr = c.sampleRate, n = Math.round(sr / freq), len = Math.round(sr * 2.6), ring = new Float32Array(n)
      b = c.createBuffer(1, len, sr); const d = b.getChannelData(0); let lp = 0
      for (let i = 0; i < n; i++) { lp += (Math.random() * 2 - 1 - lp) * 0.55; ring[i] = lp }
      for (let i = 0; i < len; i++) { const k = i % n, v = ring[k]; d[i] = v; ring[k] = (v * 0.52 + ring[(k + 1) % n] * 0.48) * 0.9975 }
      this.plucks.set(key, b)
    }
    const s = c.createBufferSource(), g = this.env(bus, vol, at, 0.002, 2.4, 0, pan), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600; s.buffer = b; s.connect(f); f.connect(g); s.start(at); s.stop(at + 2.6)
  }
  /** Bamboo flute: a breathy sine with late vibrato. */
  private flute(freq: number, vol: number, at: number, dur: number) {
    const c = this.ctx!, g = c.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.12); g.gain.setValueAtTime(vol, at + dur * 0.6); g.gain.linearRampToValueAtTime(0.0001, at + dur); g.connect(this.bus.music)
    const o = this.osc('sine', freq * 0.985, g, at, dur, freq, 0.12), v = c.createOscillator(), vg = c.createGain(); v.frequency.value = 5.1; vg.gain.setValueAtTime(0, at); vg.gain.linearRampToValueAtTime(freq * 0.008, at + dur * 0.7); v.connect(vg); vg.connect(o.frequency); v.start(at); v.stop(at + dur)
    const h = c.createGain(); h.gain.value = 0.16; h.connect(g); this.osc('triangle', freq * 2, h, at, dur)
    const b = c.createGain(); b.gain.value = 0.1; b.connect(g); this.hiss(b, at, dur, 'bandpass', freq * 2, 2)
  }
  private drum(vol: number, at: number, low = 62) { this.osc('sine', low * 2.2, this.env('music', vol, at, 0.002, 0.42), at, 0.45, low, 0.09); this.hiss(this.env('music', vol * 0.25, at, 0.001, 0.06), at, 0.08, 'lowpass', 900) }
  private pad(freq: number, vol: number, at: number, dur: number) {
    const c = this.ctx!, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + dur * 0.4); g.gain.linearRampToValueAtTime(0.0001, at + dur); f.connect(g); g.connect(this.bus.music)
    for (const k of [1, 1.004, 1.5]) this.osc('sawtooth', freq * k, f, at, dur)
  }
  // ---- Score ---------------------------------------------------------------------------------------
  /** Composes a little ahead of the clock. Phrases walk the five tones and rest often. */
  private compose() {
    const c = this.ctx!, fight = this.mood === 'combat' || this.mood === 'boss', step = fight ? 60 / (this.mood === 'boss' ? 104 : 118) / 2 : 60 / 58 / 2
    while (this.next < c.currentTime + 0.35) {
      const t = this.next, b = this.beat % 16, m = this.mood
      if (b === 0) { this.phrase++; let d = 2 + Math.floor(Math.random() * 5); this.bar = Array.from({ length: 16 }, (_, i) => { const play = fight ? i % 2 === 0 || Math.random() < 0.3 : i % 4 === 0 ? Math.random() < 0.85 : Math.random() < 0.24; d = clamp(d + Math.round((Math.random() - 0.5) * 3.4), 0, 9); return play ? d : -1 }) }
      const n = this.bar[b], rest = !fight && this.phrase % 4 === 3
      if (m === 'still') { /* silence is the point */ }
      else if (fight) {
        if (b % 4 === 0) this.drum(0.5, t, m === 'boss' ? 48 : 60); if (b === 6 || b === 14 || (b === 11 && this.phrase % 2)) this.drum(0.3, t, 84)
        if (n >= 0) this.pluck(pitch(n, m === 'boss' ? -1 : 0), 0.24, t, 'music', Math.sin(b) * 0.4)
        if (b === 0) { this.pad(pitch([0, 3, 1, 4][this.phrase % 4], -1), 0.05, t, step * 17); if (m === 'boss' && this.phrase % 2 === 0) this.bell(pitch(0, -1), 0.25, 5, 'music', t - c.currentTime) }
        if (b % 8 === 4 && this.phrase % 4 > 1) this.flute(pitch((n < 0 ? 4 : n) + 5), 0.05, t, step * 3.5)
      } else {
        if (b === 0) this.pad(pitch([0, 3, 4, 1][this.phrase % 4], m === 'cave' ? -2 : -1), m === 'cave' ? 0.06 : 0.032, t, step * 18)
        if (n >= 0 && !rest && m !== 'cave') this.pluck(pitch(n, 0), m === 'night' ? 0.13 : 0.18, t, 'music', Math.sin(this.beat * 0.7) * 0.5)
        if (n >= 0 && b % 8 === 0 && (m === 'day' || m === 'title') && this.phrase % 3 !== 0) this.pluck(pitch(n, -1), 0.14, t + 0.02, 'music', -0.2)
        if (b === 8 && !rest && this.phrase % 2 === 0 && m !== 'cave' && m !== 'stair') { let d = 5 + Math.floor(Math.random() * 3), q = t; for (let i = 0; i < 4; i++) { const L = step * [3, 1, 2, 5][i]; this.flute(pitch(d), m === 'night' ? 0.045 : 0.06, q, L * 1.05); q += L; d = clamp(d + Math.round((Math.random() - 0.55) * 3), 3, 9) } }
        if ((m === 'cave' || m === 'stair' || m === 'title') && b === 4 && Math.random() < 0.6) this.bell(pitch(Math.floor(Math.random() * 5), m === 'cave' ? 1 : 0), 0.07, 5, 'music', t - c.currentTime, Math.random() - 0.5)
      }
      this.beat++; this.next += step * (fight ? 1 : 1 + (Math.random() - 0.5) * 0.03)
    }
  }
  setMood(m: Mood) { if (m === this.mood) return; const f = (x: Mood) => x === 'combat' || x === 'boss'; if (f(m) !== f(this.mood)) { this.beat = 0; if (this.ctx) this.next = Math.max(this.ctx.currentTime + 0.05, this.next) } this.mood = m }

  // ---- Air -----------------------------------------------------------------------------------------
  private makeAir() {
    const c = this.ctx!
    const bed = (k: keyof Air, type: BiquadFilterType, freq: number, q: number) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.bus.ambience); s.start(0, Math.random() * 2); this.air[k] = { g, f } }
    bed('wind', 'bandpass', 320, 0.5); bed('water', 'bandpass', 780, 0.35); bed('rain', 'highpass', 2400, 0.3); bed('cave', 'lowpass', 120, 1.2); bed('fire', 'bandpass', 620, 0.6)
    const o = c.createOscillator(), a = c.createGain(), lfo = c.createOscillator(), lg = c.createGain(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = 4150; lfo.type = 'square'; lfo.frequency.value = 17; lg.gain.value = 0.5; a.gain.value = 0.5; lfo.connect(lg); lg.connect(a.gain); o.connect(a); a.connect(g); g.gain.value = 0; g.connect(this.bus.ambience); o.start(); lfo.start(); this.air.night = { g }
  }
  update(dt: number, air: Air) {
    if (!this.ctx || this.ctx.state !== 'running') return
    this.compose()
    const t = this.ctx.currentTime, n = this.airNow
    for (const k of Object.keys(air) as (keyof Air)[]) n[k] += (air[k] - n[k]) * Math.min(1, dt * 1.5)
    const gust = 0.6 + 0.4 * Math.sin(t * 0.37) * Math.sin(t * 0.23 + 1), set = (k: keyof Air, v: number) => this.air[k]?.g.gain.setTargetAtTime(v, t, 0.15)
    set('wind', n.wind * 0.22 * gust); this.air.wind?.f?.frequency.setTargetAtTime(240 + 260 * gust * n.wind, t, 0.3)
    set('water', n.water * 0.34); set('rain', n.rain * 0.16); set('cave', n.cave * 0.9); set('fire', n.fire * 0.12 * (0.6 + Math.random() * 0.8)); set('night', n.night * 0.011 * (Math.sin(t * 0.9) > -0.3 ? 1 : 0))
    if ((this.chirp -= dt) < 0) {
      this.chirp = 1.5 + Math.random() * 6
      if (n.birds > 0.3 && Math.random() < n.birds) { const f = 2100 + Math.random() * 1500, p = Math.random() * 1.6 - 0.8; for (let i = 0; i < 2 + Math.random() * 4; i++) this.osc('sine', f * (1 + Math.random() * 0.2), this.env('ambience', 0.022, t + i * 0.13, 0.01, 0.08, 0.5, p), t + i * 0.13, 0.1, f * (0.8 + Math.random() * 0.5)) }
      if (n.cave > 0.3) { const f = 900 + Math.random() * 900; this.osc('sine', f, this.env('ambience', 0.05, t, 0.002, 0.12, 1.4, Math.random() - 0.5), t, 0.14, f * 1.7) }
    }
  }
  // ---- Cues ----------------------------------------------------------------------------------------
  tone(t: Tone, harmony = false, vol = 0.5) { const d = TONES[t].degree; this.log.push('tone:' + t); this.bell(pitch(d, 1), vol, 2.4); if (harmony) { this.bell(pitch(d + 2, 1), vol * 0.7, 2.6, 'effects', 0.07); this.bell(pitch(d + 5, 1), vol * 0.55, 3, 'effects', 0.14) } }
  play(name: string, vol = 1, pan = 0, a = 0) {
    this.log.push(name); if (this.log.length > 60) this.log.shift()
    if (!this.ctx || this.voices > 90 || vol < 0.02) return
    const t = this.ctx.currentTime, r = Math.random, E = (p: number, at: number, d: number, w = 0.15, dl = 0) => this.env('effects', p * vol, t + dl, at, d, w, pan), U = (p: number, at: number, d: number, dl = 0) => this.env('ui', p, t + dl, at, d)
    switch (name) {
      case 'step': { // a: 0 earth, 1 stone, 2 wood, 3 water
        const f = [420, 1100, 520, 700][a] * (0.85 + r() * 0.3); this.hiss(E(0.17, 0.003, a === 3 ? 0.16 : 0.07, 0.05), t, 0.18, a === 3 ? 'bandpass' : 'lowpass', f, 0.7, a === 3 ? f * 1.8 : f * 0.6); if (a === 2) this.osc('sine', 150 + r() * 30, E(0.12, 0.002, 0.07), t, 0.08, 90); if (a === 1) this.hiss(E(0.05, 0.001, 0.02), t, 0.03, 'highpass', 2600); break
      }
      case 'jump': this.hiss(E(0.13, 0.02, 0.16), t, 0.2, 'bandpass', 500, 0.8, 1200); break
      case 'land': this.osc('sine', 110, E(0.3, 0.002, 0.13), t, 0.15, 50); this.hiss(E(0.2, 0.002, 0.11), t, 0.13, 'lowpass', 700); break
      case 'swing': this.hiss(E(0.26, 0.05, 0.15), t, 0.22, 'bandpass', 500 + a * 160, 1.2, 1700 + a * 500); break
      case 'beat': this.bell(1174, 0.13 * vol, 0.5); break
      case 'hit': this.osc('triangle', 190 + r() * 40, E(0.5, 0.001, 0.12), t, 0.14, 70); this.hiss(E(0.42, 0.001, 0.075), t, 0.09, 'bandpass', 1500, 0.7, 500); break
      case 'heavy': this.osc('sine', 150, E(0.75, 0.001, 0.26, 0.3), t, 0.28, 42); this.hiss(E(0.5, 0.001, 0.14, 0.3), t, 0.16, 'lowpass', 2200, 0.7, 300); break
      case 'post': this.osc('triangle', 230 + r() * 30, E(0.45, 0.001, 0.09), t, 0.1, 130); this.hiss(E(0.25, 0.001, 0.04), t, 0.05, 'bandpass', 1200); break
      case 'hurt': this.osc('sawtooth', 160, E(0.22, 0.003, 0.16), t, 0.18, 80); this.hiss(E(0.35, 0.002, 0.12), t, 0.14, 'lowpass', 1400); break
      case 'block': this.osc('triangle', 260, E(0.4, 0.001, 0.09), t, 0.1, 170); this.hiss(E(0.3, 0.001, 0.05), t, 0.06, 'bandpass', 2200); break
      case 'parry': this.bell(880, 0.55 * vol, 1.1, 'effects', 0, pan); this.bell(1320, 0.4 * vol, 0.9, 'effects', 0.03, pan); break
      case 'dodge': this.hiss(E(0.24, 0.04, 0.2), t, 0.26, 'bandpass', 900, 0.8, 350); break
      case 'step2': this.hiss(E(0.35, 0.02, 0.28, 0.5), t, 0.32, 'bandpass', 2400, 1.4, 500); break
      case 'ember': this.hiss(E(0.4, 0.02, 0.5, 0.2), t, 0.55, 'lowpass', 2600, 0.6, 300); break
      case 'burst': this.hiss(E(0.45, 0.002, 0.3, 0.3), t, 0.34, 'lowpass', 3200, 0.6, 200); this.osc('sine', 120, E(0.4, 0.002, 0.2), t, 0.22, 45); break
      case 'dart': this.hiss(E(0.18, 0.005, 0.08), t, 0.1, 'highpass', 3000); break
      case 'slam': this.osc('sine', 95, E(0.95, 0.002, 0.6, 0.6), t, 0.65, 28); this.hiss(E(0.6, 0.002, 0.45, 0.5), t, 0.5, 'lowpass', 1200, 0.6, 120); break
      case 'pool': for (let i = 0; i < 5; i++) this.osc('sine', 700 + r() * 900, E(0.07, 0.01, 0.12, 0.8, i * 0.06), t + i * 0.06, 0.14, 1400 + r() * 900); break
      case 'shell': this.osc('triangle', 220, E(0.25, 0.05, 0.6, 0.5), t, 0.7, 440); break
      case 'hush': this.osc('sine', 70, E(0.6, 0.3, 1.2, 0.3), t, 1.5, 38); this.hiss(E(0.35, 0.5, 0.9, 0.2), t, 1.4, 'lowpass', 1800, 1, 90); break
      case 'grunt': this.osc('sawtooth', 95 + r() * 25, E(0.28, 0.02, 0.24, 0.1), t, 0.28, 62); this.hiss(E(0.16, 0.02, 0.2), t, 0.24, 'bandpass', 380, 2); break
      case 'paw': this.hiss(E(0.22, 0.02, 0.13), t, 0.16, 'lowpass', 900); break
      case 'squawk': this.osc('sawtooth', 620, E(0.14, 0.01, 0.2, 0.4), t, 0.24, 380); this.osc('square', 930, E(0.05, 0.01, 0.16, 0.4), t, 0.2, 560); break
      case 'hiss': this.hiss(E(0.3, 0.08, 0.5, 0.3), t, 0.62, 'highpass', 3400); break
      case 'toll': this.bell(73.4, 0.9 * vol, 7); this.osc('sine', 42, E(0.4, 0.05, 2, 0.5), t, 2.1); break
      case 'great': this.bell(73.4, 1.3 * vol, 11); this.bell(110, 0.5 * vol, 9, 'effects', 0.02); this.osc('sine', 36.7, E(0.7, 0.1, 6, 0.6), t, 6.2); break
      case 'gather': this.hiss(E(0.13, 0.02, 0.12), t, 0.15, 'highpass', 1800); this.bell(pitch(3 + Math.floor(r() * 3), 2), 0.16, 1); break
      case 'chest': this.hiss(E(0.2, 0.02, 0.3, 0.2), t, 0.35, 'bandpass', 400, 3, 700); this.osc('triangle', 130, E(0.3, 0.002, 0.12, 0.2, 0.28), t + 0.28, 0.14, 80); break
      case 'crack': for (let i = 0; i < 4; i++) this.hiss(E(0.5, 0.002, 0.2, 0.4, i * 0.09), t + i * 0.09, 0.24, 'lowpass', 1600 - i * 250, 0.7, 200); break
      case 'door': this.osc('sawtooth', 52, E(0.3, 0.4, 1.8, 0.6), t, 2.3, 40); this.hiss(E(0.35, 0.4, 1.7, 0.6), t, 2.2, 'lowpass', 420); break
      case 'light': this.hiss(E(0.35, 0.05, 0.6, 0.3), t, 0.7, 'bandpass', 700, 0.6, 1600); break
      case 'hammer': this.osc('triangle', 1250 + r() * 60, E(0.2, 0.001, 0.35, 0.3), t, 0.38); this.osc('sine', 2930, E(0.08, 0.001, 0.22, 0.3), t, 0.25); this.hiss(E(0.18, 0.001, 0.03), t, 0.04, 'highpass', 2500); break
      case 'sweep': this.hiss(E(0.07, 0.12, 0.25), t, 0.4, 'bandpass', 2600, 0.7, 1500); break
      case 'breath': this.hiss(E(0.1, 0.9, 1.1, 0.3), t, 2.1, 'bandpass', 480, 0.9, 760); break
      case 'coin': for (const i of [0, 1]) this.osc('triangle', [1980, 2640][i], U(0.12, 0.002, 0.16, i * 0.06), t + i * 0.06, 0.18); break
      case 'hover': this.osc('sine', 880, U(0.022, 0.002, 0.03), t, 0.04); break
      case 'click': this.osc('triangle', 587, U(0.1, 0.002, 0.06), t, 0.07, 440); break
      case 'open': this.hiss(U(0.09, 0.04, 0.16), t, 0.22, 'bandpass', 1500, 0.6, 3200); break
      case 'close': this.hiss(U(0.08, 0.02, 0.13), t, 0.17, 'bandpass', 2800, 0.6, 1200); break
      case 'no': this.osc('triangle', 196, U(0.13, 0.004, 0.12), t, 0.13, 165); break
      case 'talk': this.osc('triangle', 280 * (1 + a) * (0.9 + r() * 0.24), U(0.035, 0.006, 0.05), t, 0.06); break
      case 'quest': [0, 2, 4].forEach((d, i) => this.bell(pitch(d, 1), 0.26, 2, 'ui', i * 0.13)); break
      case 'done': [0, 2, 3, 5].forEach((d, i) => this.bell(pitch(d, 1), 0.3, 2.6, 'ui', i * 0.12)); break
      case 'rise': [0, 1, 2, 3, 4, 5].forEach((d, i) => this.bell(pitch(d, 1), 0.34, 3, 'ui', i * 0.1)); break
      case 'fall': [4, 2, 0].forEach((d, i) => this.bell(pitch(d, 0), 0.25, 2, 'ui', i * 0.17)); break
      case 'ringhit': this.bell(pitch(a, 1), 0.4, 1.8, 'ui'); break
      default: throw new Error('Unknown sound ' + name)
    }
  }
}
