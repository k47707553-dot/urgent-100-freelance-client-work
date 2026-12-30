import { clamp } from '../../shared/math.ts'

export type Action = 'jump' | 'strike' | 'guard' | 'dodge' | 'use' | 'lock' | 'c1' | 'c2' | 'c3' | 'c4' | 'satchel' | 'chimes' | 'journal' | 'self' | 'map' | 'company' | 'pause' | 'eat'
export const KEYS: Record<string, Action> = {
  Space: 'jump', KeyF: 'strike', KeyR: 'guard', KeyC: 'dodge', ControlLeft: 'dodge', KeyE: 'use', Tab: 'lock', Digit1: 'c1', Digit2: 'c2', Digit3: 'c3', Digit4: 'c4',
  KeyI: 'satchel', KeyK: 'chimes', KeyJ: 'journal', KeyG: 'self', KeyM: 'map', KeyP: 'company', Escape: 'pause', KeyQ: 'eat',
}
/** Keyboard, mouse, touch and gamepad gathered into one state. */
export class Input {
  mx = 0; mz = 0; sprint = false
  lookX = 0; lookY = 0; zoom = 0
  held = new Set<Action>()
  private pressed = new Set<Action>()
  private keys = new Set<string>()
  /** World input only counts while this is on; menus switch it off. */
  live = false
  touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches
  locked = false
  private wantLock = false
  /** Refusals in a row before capture ever worked. Browsers also refuse for a second after Escape, which is not a reason to give up. */
  private refused = 0
  stick = { x: 0, y: 0 }
  private el: HTMLElement
  private drag: { id: number; x: number; y: number } | null = null
  private noLock = false
  onKey: (a: Action) => boolean = () => false
  onDevice: () => void = () => {}
  private padWas = new Set<Action>()
  /** Gamepad buttons while a menu is open. */
  onPad: (b: 'up' | 'down' | 'left' | 'right' | 'ok' | 'back') => void = () => {}
  private menuWas = new Set<number>()

  constructor(el: HTMLElement) {
    this.el = el
    addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement
      if (t.matches?.('input,textarea,select')) return
      const a = KEYS[e.code]
      if (a && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey || a === 'dodge' && !e.repeat) { if (this.onKey(a)) { e.preventDefault(); return } if (this.live) { this.press(a); e.preventDefault() } }
      if (this.live && ['Tab', 'Space'].includes(e.code)) e.preventDefault()
      if (this.live) this.keys.add(e.code)
    })
    addEventListener('keyup', (e) => { this.keys.delete(e.code); const a = KEYS[e.code]; if (a) this.held.delete(a) })
    addEventListener('blur', () => this.clear())
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === el
      // Capture is granted late, so a menu may have opened since it was asked for. Give the pointer straight back.
      if (this.locked) { this.refused = -99; if (!this.wantLock) { this.releasing = true; document.exitPointerLock(); return } }
      if (!this.locked && this.live && !this.releasing) this.onUnlock(); this.releasing = false
    })
    document.addEventListener('pointerlockerror', () => { if (++this.refused >= 2) this.noLock = true })
    el.addEventListener('contextmenu', (e) => e.preventDefault())
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') { if (!this.touch) { this.touch = true; this.onDevice() } if (!this.drag) { this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId) } return }
      if (!this.live) return
      el.focus()
      if (!this.locked && !this.noLock) { this.grab(); return }
      if (e.button === 0) { if (this.noLock) { this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId) } this.press('strike') }
      if (e.button === 2) this.press('guard')
      if (e.button === 1) { this.press('lock'); e.preventDefault() }
    })
    addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') { if (e.button === 0) this.held.delete('strike'); if (e.button === 2) this.held.delete('guard') } if (this.drag?.id === e.pointerId) this.drag = null })
    addEventListener('pointercancel', (e) => { if (this.drag?.id === e.pointerId) this.drag = null })
    el.addEventListener('pointermove', (e) => {
      if (!this.live) return
      if (this.locked) { this.lookX += clamp(e.movementX, -200, 200) * 0.0024; this.lookY += clamp(e.movementY, -200, 200) * 0.0024 }
      else if (this.drag?.id === e.pointerId) { const k = e.pointerType === 'touch' ? 0.0062 : 0.0045; this.lookX += (e.clientX - this.drag.x) * k; this.lookY += (e.clientY - this.drag.y) * k; this.drag.x = e.clientX; this.drag.y = e.clientY }
    })
    el.addEventListener('wheel', (e) => { if (this.live) { this.zoom += Math.sign(e.deltaY); e.preventDefault() } }, { passive: false })
  }
  onUnlock: () => void = () => {}
  private releasing = false
  grab() {
    this.wantLock = true; if (this.touch || this.noLock || this.locked) return
    try { const p = this.el.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => { /* pointerlockerror has already counted it */ }) } catch { this.noLock = true }
  }
  release() { this.wantLock = false; if (this.locked) { this.releasing = true; document.exitPointerLock() } }
  get dragLook() { return this.noLock }
  press(a: Action) { this.pressed.add(a); this.held.add(a) }
  lift(a: Action) { this.held.delete(a) }
  /** True once per press. */
  take(a: Action) { return this.pressed.delete(a) }
  clear() { this.keys.clear(); this.held.clear(); this.pressed.clear(); this.stick.x = this.stick.y = 0; this.drag = null }
  endFrame() { this.pressed.clear(); this.lookX = this.lookY = this.zoom = 0 }

  poll(dt: number) {
    const k = (c: string) => (this.keys.has(c) ? 1 : 0)
    let x = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'), z = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown')
    this.sprint = !!(k('ShiftLeft') || k('ShiftRight'))
    if (k('KeyX')) { x *= 0.4; z *= 0.4 }
    if (this.stick.x || this.stick.y) { x = this.stick.x; z = -this.stick.y; if (Math.hypot(x, z) > 0.96) this.sprint = true }
    const pad = navigator.getGamepads?.().find((g) => g?.connected && g.mapping === 'standard')
    if (pad && !this.live) { for (const [i, b] of [[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right'], [0, 'ok'], [1, 'back'], [9, 'back']] as const) { const on = !!pad.buttons[i]?.pressed; if (on && !this.menuWas.has(i)) { this.menuWas.add(i); this.onPad(b) } else if (!on) this.menuWas.delete(i) } }
    else if (pad) {
      const d = (v: number) => (Math.abs(v) < 0.16 ? 0 : v)
      if (d(pad.axes[0]) || d(pad.axes[1])) { x = d(pad.axes[0]); z = -d(pad.axes[1]) }
      this.lookX += d(pad.axes[2]) * dt * 2.8; this.lookY += d(pad.axes[3]) * dt * 2.1
      if (pad.buttons[10]?.pressed || pad.buttons[4]?.pressed) this.sprint = true
      const map: [number, Action][] = [[0, 'jump'], [2, 'strike'], [1, 'dodge'], [3, 'use'], [6, 'guard'], [11, 'lock'], [12, 'c1'], [15, 'c2'], [13, 'c3'], [14, 'c4'], [9, 'pause'], [8, 'map'], [5, 'eat']]
      for (const [i, a] of map) { const on = !!pad.buttons[i]?.pressed; if (on && !this.padWas.has(a)) { this.padWas.add(a); if (!this.onKey(a) && this.live) this.press(a) } else if (!on && this.padWas.has(a)) { this.padWas.delete(a); this.held.delete(a) } }
    }
    const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l }
    this.mx = this.live ? x : 0; this.mz = this.live ? z : 0
    if (!this.live) { this.sprint = false; this.lookX = this.lookY = 0 }
  }
}
