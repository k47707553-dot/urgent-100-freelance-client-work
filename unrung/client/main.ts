import { Sound } from './audio/audio.ts'
import { heroLook } from './char/human.ts'
import { Game } from './game/game.ts'
import { Input } from './game/input.ts'
import { loadSettings } from './game/store.ts'
import { PRESETS, Renderer } from './gfx/renderer.ts'
import { Net } from './net/net.ts'
import { h } from './ui/dom.ts'
import { UI } from './ui/ui.ts'

const canvas = document.getElementById('view') as HTMLCanvasElement, root = document.getElementById('ui')!
const fill = h('i'), note = h('p', { role: 'status' }, 'Raising the mountain'), boot = h('div.boot', null, h('h1', null, 'Unrung'), h('div.bar', null, fill), note)
root.append(boot)

/** One place where every unexpected failure ends up: visible, with a way forward. */
let dead = false
function fail(title: string, text: string, e?: unknown) {
  if (dead) return; dead = true; console.error(title, e); root.append(boot); boot.classList.remove('go')
  boot.replaceChildren(h('h1', { style: { 'font-size': '44px' } }, title), h('p', null, text), e ? h('pre', null, String((e as Error)?.stack ?? e).slice(0, 1200)) : '', h('div.row', null, h('button.btn', { onclick: () => location.reload() }, 'Reload')))
}
const params = new URLSearchParams(location.search)

async function start() {
  const set = loadSettings(); let R: Renderer
  try { R = new Renderer(canvas) } catch (e) { return fail('This needs WebGL 2', 'Your browser or graphics driver did not provide it. A current Chrome, Edge, Firefox or Safari with hardware acceleration switched on will run the game.', e) }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (game?.mode !== 'title' && !game?.remote) game?.save(); fail('The graphics card let go', 'The browser took the graphics context back, which can happen after sleep or when memory runs short. Your game was saved; reload to carry on.') })
  // Automatic quality starts from what the hardware says and then follows the frame time.
  const small = matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency ?? 8) <= 4, order = ['low', 'medium', 'high'] as const; let auto = small ? 0 : 2, now = ''
  const quality = () => { const q = set.quality === 'auto' ? order[auto] : set.quality; if (q !== now) { now = q; R.setQuality(PRESETS[q]) } if (!set.dynamic && R.dyn !== 1) { R.dyn = 1 } }
  quality()
  const snd = new Sound(), input = new Input(canvas), net = new Net(); snd.apply(set)
  const game = new Game(R, snd, input, set), ui = new UI(root, game, net, snd, input, set); game.shell = ui; ui.onQuality = quality; ui.lookOf = heroLook
  boot.remove(); root.append(boot)
  await game.load((k, t) => { fill.style.width = k * 100 + '%'; note.textContent = t })
  ui.title(); boot.classList.add('go'); setTimeout(() => { if (!dead) boot.remove() }, 900)

  let last = performance.now(), avg = 16, slow = 0, fast = 0, shown = '', count = 0, errors = 0
  const frame = (t: number) => {
    if (dead) return
    requestAnimationFrame(frame)
    const real = Math.min(1, (t - last) / 1000); last = t; const dt = Math.min(0.05, real)
    try { if (dt > 0) { game.update(dt); ui.frame(dt, params.has('fps') ? shown : null) } errors = 0 } catch (e) {
      // One bad frame is logged and survived. A run of them means the game is broken, and says so.
      console.error('Frame failed', e); if (++errors > 8) { let kept = ''; try { if (game.mode !== 'title' && !game.remote && game.save().ok) kept = ' Your game was saved.' } catch (e2) { console.error('Could not save after the failure', e2) } fail('The mountain slipped', 'Something in the game broke and it could not carry on.' + kept + ' Reload to continue.', e) }
    }
    if (document.hidden || real > 0.5) return
    avg += (real * 1000 - avg) * 0.05; if (++count % 20 === 0) shown = `${(1000 / avg).toFixed(0)} fps  ${now}  ×${R.dyn.toFixed(2)}  ${R.stats.draws} draws  ${(R.stats.tris / 1000).toFixed(0)}k tris`
    slow = avg > 22 ? slow + real : 0; fast = avg < 17.4 ? fast + real : 0
    if (slow > 1.5) { slow = 0; if (set.dynamic && R.dyn > 0.62) R.dyn = Math.max(0.6, R.dyn - 0.1); else if (set.quality === 'auto' && auto > 0) { auto--; R.dyn = 1; quality() } }
    if (fast > 8 && R.dyn < 1) { fast = 0; R.dyn = Math.min(1, R.dyn + 0.05) }
  }
  requestAnimationFrame(frame)
  addEventListener('beforeunload', () => { if (game.mode !== 'title' && game.mode !== 'cine' && !game.remote) game.save() })
  addEventListener('unhandledrejection', (e) => console.error('Unhandled', e.reason))
  if (params.has('debug')) Object.assign(window, { unrung: { game, ui, net, R, snd, input } })
}
start().catch((e) => fail('The mountain did not rise', 'Something went wrong while the world was being built.', e))
