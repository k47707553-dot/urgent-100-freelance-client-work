import { CHIMES } from '../../shared/data/chimes.ts'
import type { ChimeId } from '../../shared/data/chimes.ts'
import { ITEMS, itemDef } from '../../shared/data/items.ts'
import type { ItemId } from '../../shared/data/items.ts'
import { MERCHANTS } from '../../shared/data/merchants.ts'
import type { MerchantId } from '../../shared/data/merchants.ts'
import { NPCS } from '../../shared/data/npcs.ts'
import { questDef } from '../../shared/data/quests.ts'
import type { QuestId } from '../../shared/data/quests.ts'
import { STAGES, rankName } from '../../shared/rules/cultivation.ts'
import type { Op } from '../../shared/rules/ops.ts'
import type { QuestNews } from '../../shared/rules/quests.ts'
import { eraseSlot, readSlot } from '../../shared/rules/save.ts'
import { newGame } from '../../shared/rules/state.ts'
import { LANDMARKS } from '../../shared/world/layout.ts'
import type { Sound } from '../audio/audio.ts'
import type { Game, Panel, Shell } from '../game/game.ts'
import type { Action, Input } from '../game/input.ts'
import type { Villager } from '../game/people.ts'
import type { Settings } from '../game/store.ts'
import { kept, saveSettings, store } from '../game/store.ts'
import type { Net } from '../net/net.ts'
import { company, tradePanel } from './company.ts'
import type { Ctx, Tab } from './ctx.ts'
import { chimeIcon, defs, h, itemIcon, pearl, put, span, svg } from './dom.ts'
import { Hud } from './hud.ts'
import { mapPanel } from './map.ts'
import { board, btn, chimes, controls, journal, satchel, self, settings, shop } from './panels.ts'
import { breakPanel, castPanel } from './trials.ts'

const SLOTS = [1, 2, 3], TABS: [Tab, string, string][] = [['self', 'Self', 'G'], ['satchel', 'Satchel', 'I'], ['chimes', 'Chimes', 'K'], ['journal', 'Journal', 'J'], ['map', 'Map', 'M'], ['company', 'Company', 'P'], ['settings', 'Settings', '']]
const HEAD: Record<string, string> = { self: 'Ren Qiu', satchel: 'Satchel', chimes: 'Chimes', journal: 'Journal', map: 'Mount Hanlu', company: 'Company', settings: 'Settings', board: 'Notice board', cast: 'The anvil', trade: 'Trade' }
const tabbed = (t: string) => TABS.some(([q]) => q === t)
const X = () => svg('<path d="M7 7l18 18M25 7 7 25" stroke="currentColor" stroke-width="3" fill="none"/>')
const HINTS: Record<string, [keys: string, touch: string]> = {
  move: ['<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to walk, mouse to look, <kbd>Shift</kbd> to run. Master Tuo is at the foundry, south of you.', 'Left thumb to walk, push further to run. Drag anywhere else to look.'],
  gather: ['Dewgrass is the pale tufted grass beside the paths. Stand close and press <kbd>E</kbd>.', 'Dewgrass is the pale tufted grass beside the paths. Stand close and tap the label.'],
  feed: ['Press <kbd>K</kbd> to open your chimes and feed Firstlight.', 'Open the satchel, then Chimes, to feed Firstlight.'],
  chime: ['<kbd>1</kbd> sounds your first chime. It costs breath, shown bottom left.', 'Tap a bell to sound it. It costs breath.'],
  fight: ['<kbd>Left click</kbd> strikes, <kbd>C</kbd> dodges, <kbd>Tab</kbd> locks on.', 'Strike, Dodge and Guard are on the right. Tap Lock to face one beast.'],
  guard: ['Hold <kbd>Right click</kbd> or <kbd>R</kbd> to guard. Raise it at the last instant to turn the blow back.', 'Hold Guard. Raise it at the last instant to turn the blow back.'],
  night: ['It is night. Other things use the paths after dark. You can sleep at your door.', 'It is night. Other things use the paths after dark. You can sleep at your door.'],
  hungry: ['A chime is hungry and sounding weakly. Each eats one thing; see <kbd>K</kbd>.', 'A chime is hungry and sounding weakly. See Chimes for what it eats.'],
  temper: ['Sit anywhere quiet from <kbd>G</kbd> to thicken your hollow. The spring is quicker than the road.', 'Open Self to sit and thicken your hollow. The spring is quicker than the road.'],
  boss: ['Jump the ring as it reaches you. Step out of the grey circle or your chimes go quiet.', 'Jump the ring as it reaches you. Step out of the grey circle or your chimes go quiet.'],
}
interface Layer { el: HTMLElement; held?: () => boolean; onClose?: () => void }

/** Owns every screen. The game talks to it only through `Shell`. */
export class UI implements Shell, Ctx {
  game: Game; net: Net; snd: Sound; input: Input; set: Settings
  sel: Record<string, string> = {}
  private root: HTMLElement; private hud: Hud
  private titleEl: HTMLElement | null = null
  private menuEl: HTMLElement | null = null; private tab: Tab | 'shop' | 'board' | 'cast' | 'trade' = 'self'; private shopId: MerchantId = 'peng'
  private stack: Layer[] = []
  private talkEl: HTMLElement | null = null; private typed = 0; private line: HTMLElement | null = null; private full = ''; private blip = 0
  private toasts = h('div.toasts', { role: 'status' }); private capEl = h('div.cap', { hidden: true, role: 'status' }); private capT = 0; private banEl: HTMLElement | null = null
  private hintEl = h('div.hint', { hidden: true }); private hintT = 0; private hintQ: string[] = []; private hinted: Set<string>
  private cineEl = h('div.bars2', { hidden: true }); private savedEl = h('div.saved', null, 'Saved'); private lastSave = 0
  private touchEl: HTMLElement; private fpsEl = h('div.fps', { hidden: true })
  onQuality: () => void = () => {}

  constructor(root: HTMLElement, game: Game, net: Net, snd: Sound, input: Input, set: Settings) {
    this.root = root; this.game = game; this.net = net; this.snd = snd; this.input = input; this.set = set
    this.hinted = new Set((store.get('unrung.hints') ?? '').split(','))
    this.hud = new Hud((t) => (t === 'pause' ? this.pause() : this.open(t)), (i) => { if (this.input.live) this.input.press(('c' + (i + 1)) as Action); setTimeout(() => this.input.lift(('c' + (i + 1)) as Action), 60) }, () => { if (this.input.live) this.input.press('use') })
    this.touchEl = this.touchPads(); root.append(defs(), this.hud.el, this.touchEl, this.cineEl, this.capEl, this.hintEl, this.toasts, this.savedEl, this.fpsEl)
    this.device(); input.onDevice = () => this.device(); this.applySettings()
    input.onKey = (a) => this.key(a); input.onPad = (b) => this.pad(b)
    input.onUnlock = () => { if (!this.busy && game.mode === 'play') this.pause() }
    root.addEventListener('pointerover', (e) => { const b = (e.target as HTMLElement).closest?.('button'); if (b && b !== this.lastHover && !(b as HTMLButtonElement).disabled) { this.lastHover = b; if (this.busy || this.titleEl) snd.play('hover') } })
    root.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest?.('button')) snd.play('click') }, true)
    addEventListener('keydown', (e) => this.navKey(e))
    addEventListener('blur', () => { if (game.mode === 'play' && !this.busy && !game.remote) this.pause() })
    document.addEventListener('visibilitychange', () => { snd.suspend(document.hidden) })
    net.onChange = () => { if (this.menuEl && this.tab === 'company') this.redraw(); this.tradeCheck(); if (game.remote) game.sync() }
    net.onNote = (t, bad) => this.toast(t, bad ? 'warn' : 'good')
    net.onChat = (c) => { if (this.menuEl && this.tab === 'company') this.redraw(); else this.toast(`${c.from}: ${c.text}`, 'info'); snd.play('talk', 0.4) }
    net.onRun = (you) => this.toStair(you)
    net.onOver = (won, lines) => this.runOver(won, lines)
  }
  private lastHover: Element | null = null
  get busy() { return !!this.menuEl || this.stack.length > 0 }

  // ---- Ctx -----------------------------------------------------------------------------------------
  s() { return this.sel.own === 'co' || this.game.remote ? this.net.state : this.game.solo }
  op(o: Op) {
    if (this.sel.own === 'co' || this.game.remote) { this.net.op(o); return }
    const r = this.game.op(o); if (r.ok) { if (r.value) this.toast(r.value, 'good'); this.snd.play(o.op === 'buy' || o.op === 'sell' ? 'coin' : o.op === 'use' || o.op === 'feed' ? 'gather' : 'click') } else { this.toast(r.why, 'warn'); this.snd.play('no') } this.redraw()
  }
  track(id: QuestId) { this.game.track = id; this.redraw() }
  shop(m: MerchantId) { this.shopId = m; this.sel.own = 'co'; this.sel.shopTab = 'buy'; this.sel.ware = '0'; this.sel.qty = '1'; this.show('shop') }
  breakthrough() { breakPanel(this) }
  applySettings() {
    const s = this.set; saveSettings(s); this.snd.apply(s); document.documentElement.style.setProperty('--t', String(s.text)); this.game.cam.want = s.dist; this.onQuality()
  }
  confirm(title: string, text: string, yes: string, f: () => void, bad = false) { this.push(h('div.slip', { role: 'alertdialog', 'aria-label': title }, h('h2', null, title), h('p', null, text), h('div.row.end.gap', null, btn('Cancel', '', () => this.pop()), h('button.btn', { class: bad ? 'bad' : 'main', type: 'button', 'data-auto': true, onclick: () => { this.pop(); f() } }, yes)))) }

  // ---- Layers --------------------------------------------------------------------------------------
  push(inner: HTMLElement, held?: () => boolean, onClose?: () => void) {
    const el = h('div.veil', null, inner); inner.setAttribute('aria-modal', 'true'); if (!inner.hasAttribute('role')) inner.setAttribute('role', 'dialog'); this.root.append(el); this.stack.push({ el, held, onClose }); this.sync(); ((inner.querySelector('[data-auto]') ?? inner.querySelector('button:not(:disabled),input')) as HTMLElement | null)?.focus()
  }
  pop() { const l = this.stack.pop(); if (!l) return; l.el.remove(); l.onClose?.(); this.sync(); this.refocus() }
  private refocus() { const top = this.stack.at(-1)?.el ?? this.menuEl; if (top) (top.querySelector('[data-auto],[aria-selected=true],button:not(:disabled)') as HTMLElement | null)?.focus(); else if (this.titleEl) (this.titleEl.querySelector('nav button') as HTMLElement | null)?.focus(); else this.game.R.canvas.focus() }
  private sync() { const b = this.busy; this.game.paused = b; if (b) { this.input.release(); this.input.clear() } }
  /** Back to the world: the click or key that closed the menu is allowed to take the pointer again. */
  private resume() { if (!this.busy && this.game.mode === 'play' && !this.titleEl) this.input.grab() }
  open(t: Panel | Tab, arg?: string): void {
    if (t === 'end') return arg === 'close' ? this.closeAll() : this.ending()
    if (t === 'pause') return this.pause()
    if (t === 'shop') { this.shopId = arg as MerchantId; this.sel.own = ''; this.sel.shopTab = 'buy'; this.sel.ware = '0'; this.sel.qty = '1'; return this.show('shop') }
    this.show(t)
  }
  private show(t: UI['tab']) {
    if (t !== 'company' && t !== 'satchel' && t !== 'chimes' && t !== 'shop' && t !== 'self' && t !== 'trade') this.sel.own = ''
    if (!this.menuEl) { this.snd.play('open'); this.menuEl = h('div.veil'); this.menuEl.addEventListener('pointerdown', (e) => { if (e.target === this.menuEl) this.close() }); this.root.append(this.menuEl) }
    if (t === 'journal') this.sel.journal ??= 'open'
    this.tab = t; this.draw(); this.sync(); (this.menuEl.querySelector(tabbed(t) ? '[role=tab][aria-selected=true]' : '.body [aria-selected=true],.body button:not(:disabled)') as HTMLElement | null)?.focus()
  }
  close() { if (!this.menuEl) return; this.menuEl.remove(); this.menuEl = null; this.sel.own = ''; this.snd.play('close'); this.sync(); this.refocus(); this.resume(); if (this.titleEl) this.titleEl.hidden = false }
  private closeAll() { while (this.stack.length) this.pop(); this.close() }
  redraw() {
    if (!this.menuEl) return
    const a = document.activeElement as HTMLElement | null, k = this.menuEl.contains(a) ? a?.dataset.k : undefined, inp = a instanceof HTMLInputElement && a.type === 'text' ? [a.selectionStart, a.selectionEnd] : null, top = this.menuEl.querySelector('.body')?.scrollTop ?? 0
    this.draw(); this.menuEl.querySelector('.body')!.scrollTop = top
    if (k) { const e = this.menuEl.querySelector<HTMLElement>(`[data-k="${CSS.escape(k)}"]`); if (e && !(e as HTMLButtonElement).disabled) { e.focus({ preventScroll: true }); if (inp) (e as HTMLInputElement).setSelectionRange(inp[0], inp[1]) } else (this.menuEl.querySelector('[role=tab][aria-selected=true]') as HTMLElement | null)?.focus({ preventScroll: true }) }
  }
  private draw() {
    const t = this.tab, tabs = TABS.some(([q]) => q === t), co = (this.sel.own === 'co' || !!this.game.remote) && ['satchel', 'chimes', 'self', 'shop'].includes(t), shopT = (this.sel.shopTab ?? 'buy') as 'buy' | 'sell' | 'past', M = MERCHANTS[this.shopId]
    const body = t === 'self' ? self(this) : t === 'satchel' ? satchel(this) : t === 'chimes' ? chimes(this) : t === 'journal' ? journal(this) : t === 'map' ? mapPanel(this.game) : t === 'company' ? company(this) : t === 'settings' ? settings(this) : t === 'shop' ? shop(this, this.shopId, shopT) : t === 'board' ? board(this) : t === 'cast' ? castPanel(this) : this.net.trade ? tradePanel(this) : [h('p.empty', null, 'The trade is over.')]
    const head = t === 'shop' ? M.name : HEAD[t], purse = ['satchel', 'chimes', 'shop', 'cast', 'trade'].includes(t), only = this.titleEl ? TABS.filter(([q]) => q === 'company' || q === 'settings') : this.game.remote ? TABS.filter(([q]) => q !== 'journal') : TABS
    this.menuEl!.replaceChildren(h('div.scroll', { role: 'dialog', 'aria-modal': 'true', 'aria-label': head, class: tabs ? '' : 'bare' },
      tabs && h('div.tabs', { role: 'tablist', 'aria-orientation': 'vertical' }, only.map(([q, n, k]) => h('button', { role: 'tab', 'aria-selected': String(q === t), 'data-k': 'tab' + q, tabindex: q === t ? 0 : -1, onclick: () => { if (q !== 'satchel' && q !== 'chimes') this.sel.own = ''; this.show(q) } }, n, k && !this.titleEl && h('kbd', null, k)))),
      h('div', { style: { display: 'grid', 'grid-template-rows': 'auto 1fr', 'min-height': 0, 'min-width': 0 } }, h('div.head', null, h('h2', null, head, co && h('small.dim', { style: { 'font-size': '18px', 'font-weight': 500, 'margin-left': '12px' } }, 'company satchel')), purse && pearl(this.s().pearls), h('button.x', { 'aria-label': 'Close', type: 'button', onclick: () => this.close() }, X())),
        h('div.body', { role: tabs ? 'tabpanel' : null, 'aria-label': head }, t === 'shop' && h('p', { style: { 'margin-bottom': '14px', font: 'italic 500 19px/1.3 var(--serif)' } }, `“${M.greet}”`), body))))
    const sc = this.menuEl!.querySelector<HTMLElement>('.scroll')!; if (this.drawn) sc.style.animation = 'none'; this.drawn = true; requestAnimationFrame(() => { this.drawn = !!this.menuEl })
  }
  private drawn = false
  private tradeCheck() { const t = this.net.trade; if (t && !(this.menuEl && this.tab === 'trade')) { this.show('trade') } else if (this.menuEl && this.tab === 'trade') { if (t) this.redraw(); else this.show('company') } }

  // ---- Keys ----------------------------------------------------------------------------------------
  private key(a: Action): boolean {
    const G = this.game
    if (this.titleEl && !this.busy) return false
    if (a === 'pause') {
      if (this.stack.length) { if (!this.stack.at(-1)!.held?.()) { this.pop(); this.resume() } } else if (this.menuEl) this.close(); else if (G.mode === 'talk') G.leaveTalk(); else if (G.mode === 'cine') G.skipCine(); else if (G.mode === 'sit') G.rise(); else if (G.mode === 'play') this.pause()
      return true
    }
    if (this.stack.length) return false
    const tab = ({ satchel: 'satchel', chimes: 'chimes', journal: 'journal', self: 'self', map: 'map', company: 'company' } as Partial<Record<Action, Tab>>)[a]
    if (tab && (G.mode === 'play' || G.mode === 'sit' || this.menuEl)) { if (this.menuEl && this.tab === tab) this.close(); else if (!this.titleEl && !(G.remote && tab === 'journal')) { this.sel.own = ''; this.show(tab) } return true }
    if (this.menuEl) return false
    if (G.mode === 'talk') { if (a === 'use' || a === 'jump') { this.advance(); return true } const i = ['c1', 'c2', 'c3', 'c4'].indexOf(a); if (i >= 0 && this.lineDone) { const c = G.talk?.choices[i]; if (c) G.choose(c.i); return true } return a !== 'eat' }
    if (G.mode === 'sit' && (a === 'use' || a === 'jump')) { G.rise(); return true }
    return false
  }
  private pad(b: 'up' | 'down' | 'left' | 'right' | 'ok' | 'back') {
    const G = this.game
    if (!this.busy && !this.titleEl) { if (b === 'back') this.key('pause'); else if (b === 'ok') this.key('use'); else if (G.mode === 'talk') this.moveFocus(b); return }
    if (b === 'back') { this.key('pause'); return } if (b === 'ok') { (document.activeElement as HTMLElement | null)?.click?.(); return } this.moveFocus(b)
  }
  private navKey(e: KeyboardEvent) {
    const d = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string, 'up' | 'down' | 'left' | 'right' | undefined>)[e.key], t = e.target as HTMLElement
    if (e.key === 'Tab' && this.busy) { const f = this.focusables(); if (!f.length) return; const i = f.indexOf(document.activeElement as HTMLElement); if (i < 0 || (e.shiftKey ? i === 0 : i === f.length - 1)) { f[e.shiftKey ? f.length - 1 : 0].focus(); e.preventDefault() } return }
    if (!d || !(this.busy || this.titleEl || this.game.mode === 'talk' || this.game.mode === 'fallen') || t.matches?.('input[type=text]') || (t.matches?.('input[type=range]') && (d === 'left' || d === 'right'))) return
    this.moveFocus(d); e.preventDefault()
  }
  private focusables() { const top: HTMLElement | null = this.stack.at(-1)?.el ?? this.menuEl ?? this.talkEl ?? this.titleEl; return top ? [...top.querySelectorAll<HTMLElement>('button:not(:disabled),input')].filter((e) => e.offsetParent !== null) : [] }
  /** Arrow keys go to the nearest control in that direction. */
  private moveFocus(d: 'up' | 'down' | 'left' | 'right') {
    const all = this.focusables(), from = document.activeElement as HTMLElement; if (!all.includes(from)) { all[0]?.focus(); return }
    const a = from.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2; let best: HTMLElement | null = null, bs = 1e9
    for (const e of all) { if (e === from) continue; const b = e.getBoundingClientRect(), dx = b.left + b.width / 2 - ax, dy = b.top + b.height / 2 - ay, main = d === 'up' ? -dy : d === 'down' ? dy : d === 'left' ? -dx : dx, off = d === 'up' || d === 'down' ? Math.max(0, Math.abs(dx) - (a.width + b.width) / 2) + Math.abs(dx) * 0.15 : Math.max(0, Math.abs(dy) - (a.height + b.height) / 2) * 2 + Math.abs(dy) * 0.4; if (main < 4) continue; const s = main + off * 2; if (s < bs) { bs = s; best = e } }
    best?.focus(); best?.scrollIntoView({ block: 'nearest' }); if (best) this.snd.play('hover')
  }

  // ---- Screens -------------------------------------------------------------------------------------
  private slots() { return SLOTS.map((n) => ({ n, r: readSlot(store, n) })) }
  title() {
    this.closeAll(); this.titleEl?.remove(); this.hud.clear()
    const S = this.slots(), good = S.flatMap((q) => (q.r?.ok ? [{ n: q.n, v: q.r.value }] : [])).sort((a, b) => b.v.savedAt - a.v.savedAt), last = good[0]
    const go = (t: string, sub: string, f: () => void) => h('button', { onclick: f, type: 'button' }, t, sub && h('small', null, sub))
    this.titleEl = h('div.title', null, h('div.in', null, h('h1', null, 'Unrung'), h('div.of', null, 'The Bells of Mount Hanlu', h('span.stamp', { 'aria-hidden': 'true' }, h('i', null, '寒'), h('i', null, '露'))),
      h('nav', { 'aria-label': 'Main menu' }, last && go('Continue', this.describe(last.v.state), () => this.load(last.n)), go('New game', '', () => this.newGame()), S.some((q) => q.r) && go('Load', '', () => this.loadList()), go('Play together', '', () => { this.snd.start(); this.show('company') }), go('Settings', '', () => this.show('settings')), go('Credits', '', () => this.credits())),
      h('p.foot', null, kept ? 'Best with sound, a keyboard and a mouse. Touch and gamepads work too.' : 'This browser is not letting the page keep files, so saves last only until you close it.')))
    this.root.insertBefore(this.titleEl, this.capEl); (this.titleEl.querySelector('nav button') as HTMLElement).focus()
  }
  private describe(s: ReturnType<typeof newGame>) { const p = LANDMARKS.find((l) => Math.hypot(l.x - s.pos[0], l.z - s.pos[2]) < l.r + 8); return `${s.zone === 'hollow' ? 'The Hush' : p?.name ?? 'On the mountain'}, ${s.flags.awake ? (s.tone === 2 ? 'Second Tone' : STAGES[s.stage]) : 'before the rite'}, ${span(s.played)}` }
  private enter(f: () => void) { this.snd.start(); this.titleEl?.remove(); this.titleEl = null; this.closeAll(); f(); this.lastSave = this.game.lastSave; this.game.R.canvas.focus(); this.input.grab() }
  private load(n: number) {
    const r = readSlot(store, n); if (!r) return this.toast('That save is gone.', 'warn'); if (!r.ok) return this.toast(r.why, 'warn')
    this.enter(() => { this.game.begin(r.value.state, n, false); if (r.value.recovered) this.toast('The newest save was damaged, so an earlier copy was opened.', 'warn') })
  }
  private newGame() {
    const free = this.slots().find((q) => !q.r), go = (n: number) => this.enter(() => { this.hinted.clear(); store.del('unrung.hints'); this.game.begin(newGame(), n, true) })
    if (free) go(free.n); else this.push(h('div.slip.wide', { 'aria-label': 'Choose a save to replace' }, h('h2', null, 'All three saves are in use'), h('p', null, 'Choose one to replace.'), h('div.list', { style: { 'margin-top': '14px' } }, this.slots().map((q) => this.slotRow(q, 'Replace', () => this.confirm(`Replace save ${q.n}?`, 'What is in it now will be lost.', 'Replace', () => { eraseSlot(store, q.n); go(q.n) }, true)))), h('div.row.end.gap', null, btn('Back', '', () => this.pop()))))
  }
  private slotRow(q: ReturnType<UI['slots']>[number], act: string, f: () => void, del?: () => void) { const v = q.r?.ok ? q.r.value : null; return h('div.li', null, h('div.grow', null, h('h4', null, `Save ${q.n}`), h('small', null, !q.r ? 'Empty' : v ? `${this.describe(v.state)}. ${new Date(v.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : 'Cannot be opened. ' + (q.r as { why: string }).why)), btn(act, 'small main', f, act === 'Load' ? !v : false, act + q.n), del && q.r && btn('Erase', 'small bad', del, false, 'del' + q.n)) }
  private loadList() {
    this.push(h('div.slip.wide', { 'aria-label': 'Load a save' }, h('h2', null, 'Load'), h('div.list', { style: { 'margin-top': '14px' } }, this.slots().map((q) => this.slotRow(q, 'Load', () => { if (this.titleEl) this.load(q.n); else this.confirm('Load this save?', 'Anything since your last save here will be lost.', 'Load', () => this.load(q.n)) }, () => this.confirm(`Erase save ${q.n}?`, 'This cannot be undone.', 'Erase', () => { eraseSlot(store, q.n); this.pop(); if (this.titleEl) this.title(); this.loadList() }, true)))), h('div.row.end.gap', null, btn('Back', '', () => this.pop()))))
  }
  private saveList() { this.push(h('div.slip.wide', { 'aria-label': 'Save' }, h('h2', null, 'Save'), h('div.list', { style: { 'margin-top': '14px' } }, this.slots().map((q) => this.slotRow(q, 'Save here', () => { const go = () => { const r = this.game.save(q.n); if (r.ok) { this.game.slot = q.n; this.toast(`Saved to ${q.n}.`, 'good'); this.pop(); this.pop() } else this.toast(r.why, 'warn') }; if (q.r && q.n !== this.game.slot) this.confirm(`Replace save ${q.n}?`, 'What is in it now will be lost.', 'Replace', go, true); else go() }))), h('div.row.end.gap', null, btn('Back', '', () => this.pop())))) }
  pause() {
    if (this.busy || this.titleEl) return
    const G = this.game, co = !!G.remote, item = (t: string, f: () => void, off = false) => h('button', { onclick: f, disabled: off, type: 'button' }, t); this.snd.play('open')
    this.push(h('div.slip', { 'aria-label': 'Paused' }, h('h2', null, co ? 'The Stair does not wait' : 'Paused'), co ? h('p', null, 'The others are still fighting.') : h('p.dim', null, `Playing in save ${G.slot}. The game also saves itself every minute.`), h('div.menu', null, item('Return', () => { this.pop(); this.resume() }), !co && [item('Save', () => this.saveList()), item('Load', () => this.loadList())], item('Settings', () => { this.pop(); this.show('settings') }), item('Controls', () => this.push(h('div.slip.wide', { 'aria-label': 'Controls' }, h('h2', null, 'Controls'), controls(), h('div.row.end.gap', null, btn('Back', 'main', () => this.pop()))))),
      co ? item('Leave the Stair', () => this.confirm('Leave the Stair?', 'You leave your company, and this descent pays nothing.', 'Leave', () => { this.closeAll(); this.net.leave() }, true)) : item('Quit to the title', () => { const r = G.save(); if (r.ok) this.toTitle(); else this.confirm('Quit without saving?', r.why, 'Quit', () => this.toTitle(), true) }))), undefined, undefined)
  }
  private toTitle() { this.closeAll(); this.game.title(); this.title() }
  private credits() { this.push(h('div.slip.read', { 'aria-label': 'Credits' }, h('h2', null, 'Credits'), h('p', null, 'An original story and world. Every hill, robe, bell and bar of music here is made by code as the game runs; no stock models, textures or recordings were used.'), h('p', null, 'Design, writing, programming, art and sound: Claude, by Anthropic, for the owner of this project.'), h('p', null, 'Type: Alegreya and Alegreya Sans by Juan Pablo del Peral, Huerta Tipográfica. Ma Shan Zheng by Ma ShanZheng. All under the SIL Open Font License.'), h('div.row.end.gap', null, btn('Back', 'main', () => this.pop())))) }
  private ending() {
    this.push(h('div.slip.wide.read', { 'aria-label': 'The Great Bell' }, h('h2', null, 'The Great Bell'), h('p', null, 'The clapper is heavier than it looks. Elder Sui stands with one hand on the bronze and does not tell you what to do.'), h('p', null, 'Ring it, with a name freely given, and the mist goes back down the mountain for a hundred years. Leave it, and there is no hundredth name; there are fires, and watches, and everyone awake.'),
      h('div.menu', null, h('button', { onclick: () => this.confirm('Ring the bell?', 'Elder Sui will give his own name. This decides the end of the chapter.', 'Ring it', () => this.game.decide(true)) }, 'Let Elder Sui give his name, and ring it'), h('button', { onclick: () => this.confirm('Leave it unrung?', 'The mountain will have to keep itself awake. This decides the end of the chapter.', 'Leave it', () => this.game.decide(false)) }, 'Set the clapper down. No more names'), h('button', { onclick: () => { this.pop(); this.resume() } }, 'Not yet'))))
  }

  // ---- Shell ---------------------------------------------------------------------------------------
  toast(text: string, kind: 'item' | 'warn' | 'good' | 'info' = 'info') {
    const item = kind === 'item' && (Object.keys(ITEMS) as ItemId[]).find((i) => text.startsWith(itemDef(i).name)), chime = (Object.keys(CHIMES) as ChimeId[]).find((i) => kind === 'good' && text.startsWith(CHIMES[i].name))
    this.note(h('div.toast', { class: kind }, item ? itemIcon(item) : chime ? chimeIcon(chime) : null, text), 3200)
  }
  private note(el: HTMLElement, ms: number) { while (this.toasts.childElementCount > 5) this.toasts.firstElementChild!.remove(); this.toasts.append(el); setTimeout(() => el.classList.add('go'), ms); setTimeout(() => el.remove(), ms + 450) }
  news(list: QuestNews[]) {
    for (const n of list) {
      const d = questDef(n.id); if (n.kind === 'step') { this.snd.play('quest', 0.5); continue }
      const r = d.reward, pay = [r.pearls && pearl(r.pearls), ...Object.entries(r.items ?? {}).map(([k, q]) => h('span', null, itemIcon(k as ItemId), ' ×' + q)), r.chime && h('span', null, chimeIcon(r.chime), ' ', CHIMES[r.chime].name)].filter(Boolean) as Node[]
      this.snd.play(n.kind === 'done' ? 'done' : 'quest'); this.note(h('div.toast.quest', null, h('h3', null, n.kind === 'done' ? `Finished: ${d.title}` : d.title), n.kind === 'done' ? pay.length > 0 && h('div.recipe', null, pay) : h('p', null, d.steps[0].text)), n.kind === 'done' ? 5200 : 4200)
    }
    if (this.menuEl) this.redraw()
  }
  banner(t: string, sub: string) { this.banEl?.remove(); this.banEl = h('div.banner', { role: 'status' }, h('h2', null, t), sub && h('p', null, sub)); this.hud.el.append(this.banEl); const e = this.banEl; setTimeout(() => e.remove(), 3700) }
  caption(who: string, text: string, secs = 4) { this.capEl.replaceChildren(who && h('b', null, who + '  '), text); this.capEl.hidden = false; this.capT = secs }
  bark(v: Villager, text: string) { this.hud.bark(v, text) }
  hint(id: string) { if (this.hinted.has(id) || !HINTS[id]) return; this.hinted.add(id); store.set('unrung.hints', [...this.hinted].join(',')); this.hintQ.push(id) }
  reading(title: string, text: string) { this.snd.play('open'); this.push(h('div.slip.read', { 'aria-label': title }, h('h2', null, title), h('p', null, text), h('div.row.end.gap', null, h('button.btn.main', { type: 'button', 'data-auto': true, onclick: () => { this.pop(); this.resume() } }, 'Close')))) }
  fallen() { this.closeAll(); this.push(h('div.slip', { 'aria-label': 'You fell' }, h('h2', null, 'The path goes dark'), h('p', null, 'Somebody will find you. It will cost a tenth of your pearls and a couple of hours.'), h('div.menu', null, h('button', { type: 'button', 'data-auto': true, onclick: () => { this.pop(); this.game.recover() } }, 'Wake at Granny Wen’s'), h('button', { type: 'button', onclick: () => this.confirm('Load your last save?', 'Everything since then will be lost.', 'Load', () => this.load(this.game.slot)) }, 'Load the last save'))), () => true) }
  private toStair(you: [number, number, number]) {
    if (this.titleEl) { this.titleEl.remove(); this.titleEl = null } else if (!this.game.remote) { const r = this.game.save(); if (!r.ok) this.toast(r.why, 'warn') }
    const back = this.soloWas ?? (this.game.mode === 'title' ? 'title' : 'play'); this.soloWas = back; this.closeAll(); const G = this.game; G.leaveTalk(); G.rise(); G.remote = this.net; G.mode = 'play'; G.hero.relook(G.R, this.lookOf(this.net.state.robe)); G.enter('stair', [you[0], you[2]], Math.PI, you[1]); G.sync(); this.snd.start(); this.banner('The Drowned Stair', 'Three terraces down'); this.input.grab(); G.R.canvas.focus()
  }
  private soloWas: 'title' | 'play' | null = null
  lookOf!: (robe: string) => Parameters<Game['hero']['relook']>[1]
  runOver(won: boolean, lines: string[]) {
    const G = this.game, was = this.soloWas; if (!was) return; this.soloWas = null; this.closeAll(); G.remote = null
    const s = G.solo; if (was === 'title') { G.title(); this.title() } else { G.mode = 'play'; G.hero.relook(G.R, this.lookOf(s.robe)); G.enter(s.zone, [s.pos[0], s.pos[2]], 0, s.pos[1]); G.sync() }
    if (won) this.snd.play('done')
    const say = lines.map((l) => { const [k, n] = l.split(':'); return k === 'stage' ? h('span.good', null, `Your stage is now ${STAGES[+n]}`) : n && Object.hasOwn(ITEMS, k) ? h('span', null, itemIcon(k as ItemId), `${itemDef(k as ItemId).name} ×${n}`) : h('span', null, l) })
    this.push(h('div.slip', { 'aria-label': won ? 'The Stair is quiet' : 'The descent is over' }, h('h2', null, won ? 'The Stair is quiet' : 'The descent is over'), h('p', null, won ? 'You climb out into the evening with your pockets full of river.' : 'You are hauled out by the collar, one after another.'), say.length > 0 && h('div.recipe', null, say), h('div.row.end.gap', null, this.net.status === 'on' && btn('To your company', '', () => { this.pop(); this.show('company') }), btn('Go on', 'main', () => { this.pop(); this.resume() }))))
  }

  // ---- Dialogue ------------------------------------------------------------------------------------
  private get lineDone() { return this.typed >= this.full.length }
  private advance() { if (!this.lineDone) { this.typed = this.full.length; return } if (!this.game.talk?.choices.length) this.game.nextLine() }
  talkChanged() {
    const t = this.game.talk; this.talkEl?.remove(); this.talkEl = null; if (!t) { if (this.game.mode === 'play' && !this.busy) this.resume(); return }
    this.input.release()
    let raw = t.node.lines[t.line], who = NPCS[t.npc].name; const role = NPCS[t.npc].role, m = /^([A-Z][\w' ]{2,24}): (.*)$/s.exec(raw); if (m) { who = m[1]; raw = m[2] }
    this.full = raw.replace(/\*/g, ''); this.typed = 0; this.line = h('p'); this.blip = 0; this.lineSrc = raw
    this.talkEl = h('div.talk', { role: 'dialog', 'aria-label': who }, h('div.picks', { hidden: true }), h('div.sheet', { onclick: () => this.advance() }, h('h3', null, who, who === NPCS[t.npc].name && role && h('small', null, role)), this.line, h('span.more', null, t.choices.length ? '' : this.input.touch ? 'Tap to go on' : [h('kbd', null, 'E'), ' to go on'])), h('p.sr', { 'aria-live': 'polite' }, this.full))
    this.root.insertBefore(this.talkEl, this.toasts); this.snd.play('talk', 0.6)
  }
  private lineSrc = ''
  /** Stage directions, written between asterisks, are set in italics. */
  private spell(n: number) { const out: Node[] = []; let left = n, em = false; for (const part of this.lineSrc.split('*')) { const s = part.slice(0, Math.max(0, left)); left -= part.length; if (s) out.push(em ? h('i', null, s) : document.createTextNode(s)); em = !em } return out }
  private talkTick(dt: number) {
    const t = this.game.talk; if (!t || !this.line || !this.talkEl) return
    const picks = this.talkEl.querySelector<HTMLElement>('.picks')!
    if (this.drawnTo !== this.full || this.typed < this.full.length) { this.drawnTo = this.full; this.typed = Math.min(this.full.length, this.typed + dt * 58); if ((this.blip += dt) > 0.085 && this.typed < this.full.length) { this.blip = 0; this.snd.play('talk', 0.25) } this.line.replaceChildren(...this.spell(Math.floor(this.typed))) }
    if (this.lineDone && t.choices.length && picks.hidden) { picks.hidden = false; put(picks, t.choices.map((c, i) => h('button', { type: 'button', onclick: () => this.game.choose(c.i) }, h('kbd', null, i + 1), c.text))); this.line.replaceChildren(...this.spell(this.full.length)); (picks.firstElementChild as HTMLElement).focus() }
  }
  private drawnTo = ''

  // ---- Touch ---------------------------------------------------------------------------------------
  private device() { document.documentElement.classList.toggle('is-touch', this.input.touch) }
  private touchPads() {
    const I = this.input, knob = h('i'), stick = h('div.stick', { 'aria-label': 'Move' }, knob); let id = -1
    const at = (e: PointerEvent) => { const r = stick.getBoundingClientRect(), R = r.width / 2, x = (e.clientX - r.left - R) / (R * 0.72), y = (e.clientY - r.top - R) / (R * 0.72), l = Math.max(1, Math.hypot(x, y)); I.stick.x = x / l; I.stick.y = y / l; knob.style.transform = `translate(${(x / l) * R * 0.72}px,${(y / l) * R * 0.72}px)` }, off = (e: PointerEvent) => { if (e.pointerId === id) { id = -1; I.stick.x = I.stick.y = 0; knob.style.transform = '' } }
    stick.onpointerdown = (e) => { id = e.pointerId; stick.setPointerCapture(id); at(e); e.preventDefault() }; stick.onpointermove = (e) => { if (e.pointerId === id) at(e) }; stick.onpointerup = stick.onpointercancel = off
    const pad = (t: string, a: Action, x: number, y: number, big = false) => { const b = h('button', { type: 'button', class: big ? 'big' : '', style: { left: x + 'px', top: y + 'px' }, tabindex: -1 }, t); b.onpointerdown = (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); if (I.live) I.press(a) }; b.onpointerup = b.onpointercancel = () => { b.classList.remove('on'); I.lift(a) }; b.oncontextmenu = (e) => e.preventDefault(); return b }
    return h('div.touch', { hidden: true }, stick, h('div.pads', null, pad('Strike', 'strike', 128, 128, true), pad('Jump', 'jump', 54, 150), pad('Dodge', 'dodge', 62, 76), pad('Guard', 'guard', 126, 52), pad('Lock', 'lock', 8, 90), pad('Eat', 'eat', 68, 4)))
  }

  frame(dt: number, fps: string | null) {
    const G = this.game, play = !this.titleEl && (G.mode === 'play' || G.mode === 'sit' || G.mode === 'fallen') && !(this.menuEl && G.remote === null)
    this.hud.update(G, this.net, dt, play && !G.cam.shot); this.touchEl.hidden = !(play && !this.busy && G.mode === 'play'); this.talkTick(dt)
    this.cineEl.hidden = G.mode !== 'cine'
    if (this.capT > 0 && !this.busy) { if ((this.capT -= dt) <= 0) this.capEl.hidden = true }
    if (G.mode === 'sit' && G.sitting && this.capT <= 0 && !this.busy) { const q = G.sitting, b = G.solo; this.capEl.hidden = false; this.sitT -= dt; if (this.sitT < 0) { this.sitT = 0.25; this.capEl.replaceChildren(q.note ? q.note : `${q.place ? q.place + '. ' : ''}Lining ${b.lining.toFixed(1)}, breath ${Math.floor(b.breath)}.`, h('div', { style: { 'margin-top': '12px', 'pointer-events': 'auto', 'text-shadow': 'none' } }, h('button.btn', { type: 'button', style: { background: '#0d1514e0', color: '#eef1e6' }, onclick: () => G.rise() }, 'Stand up'))) } } else if (this.capT <= 0 && !this.capEl.hidden) this.capEl.hidden = true
    if (this.hintT > 0) { if (!this.busy && (this.hintT -= dt) <= 0) this.hintEl.hidden = true } else if (this.hintQ.length && !this.banEl?.isConnected && G.mode === 'play' && !this.busy) { const d = HINTS[this.hintQ.shift()!]; this.hintEl.innerHTML = d[this.input.touch ? 1 : 0]; this.hintEl.hidden = false; this.hintT = 9 }
    if (this.hintEl.style.opacity !== (play && !this.busy ? '1' : '0')) this.hintEl.style.opacity = play && !this.busy ? '1' : '0'
    if (G.lastSave !== this.lastSave) { this.lastSave = G.lastSave; this.savedEl.classList.add('on'); setTimeout(() => this.savedEl.classList.remove('on'), 1600) }
    if (this.menuEl && G.dirty !== this.dirtWas && G.remote && ['satchel', 'chimes', 'self'].includes(this.tab)) this.redraw(); this.dirtWas = G.dirty
    this.fpsEl.hidden = !fps; if (fps && this.fpsEl.textContent !== fps) this.fpsEl.textContent = fps
  }
  private sitT = 0; private dirtWas = 0
}
export { rankName }
