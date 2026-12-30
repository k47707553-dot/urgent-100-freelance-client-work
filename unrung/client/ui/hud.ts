import { CHIMES, NEXT_TONE } from '../../shared/data/chimes.ts'
import { FOES } from '../../shared/data/foes.ts'
import { QUEST_IDS, questDef } from '../../shared/data/quests.ts'
import { owned } from '../../shared/rules/chimes.ts'
import { rankName, wornSlots } from '../../shared/rules/cultivation.ts'
import { isOpen, progress, stepOf } from '../../shared/rules/quests.ts'
import { HARMONY_WINDOW } from '../../shared/sim/combat.ts'
import type { Game } from '../game/game.ts'
import type { Villager } from '../game/people.ts'
import type { Net } from '../net/net.ts'
import type { Tab } from './ctx.ts'
import { bar, chimeIcon, clock, h, svg } from './dom.ts'
import { minimap } from './map.ts'

const cut = (el: HTMLElement, k: number) => { const w = Math.round(Math.max(0, Math.min(1, k)) * 500) / 5 + '%'; if (el.dataset.w !== w) { el.dataset.w = w; el.style.width = w } }
const text = (el: Element, s: string) => { if (el.textContent !== s) el.textContent = s }
const QUICK: [Tab | 'pause', string, string][] = [['satchel', 'Satchel', '<path d="M7 11h18l2 16H5zM11 11c0-8 10-8 10 0" fill="none" stroke="currentColor" stroke-width="2.600"/>'], ['journal', 'Journal', '<path d="M6 6h9l1 2 1-2h9v20h-9l-1 2-1-2H6zM16 8v18" fill="none" stroke="currentColor" stroke-width="2.600"/>'], ['pause', 'Pause', '<path d="M11 6v20M21 6v20" stroke="currentColor" stroke-width="4"/>']]

/** Everything drawn over the world while you play. Values are pushed only when they change. */
export class Hud {
  el: HTMLElement
  private hp = h('i'); private lag = h('i.lag'); private shell = h('i'); private st = h('i'); private stBar = h('div.bar.st', null, this.st)
  private num = h('span'); private ring: SVGElement; private rank = h('span'); private hpNum = h('span'); private fxs = h('div.effects')
  private worn = h('div.worn', { role: 'group', 'aria-label': 'Worn chimes' }); private slots: { b: HTMLElement; cool: HTMLElement; id: string }[] = []
  private track = h('div.track'); private mini = document.createElement('canvas'); private when = h('div.when')
  private prompt = h('div.prompt', { hidden: true }); private boss = h('div.boss', { hidden: true }); private bossBar = h('i', { style: { '--c': '#a93420' } }); private bossName = h('h3')
  private floats = h('div.floats', { 'aria-hidden': 'true' }); private barks = h('div.barks'); private said = new Map<Villager, { el: HTMLElement; t: number }>()
  private mates = h('div.mates', { hidden: true }); private info = h('div.stairinfo', { hidden: true }); private lost = h('div.net', { hidden: true, role: 'alert' }, 'Reconnecting…')
  private frame = 0; private pool: HTMLElement[] = []; private lastPrompt = ''; private away = h('p.away')
  constructor(open: (t: Tab | 'pause') => void, tap: (slot: number) => void, use: () => void) {
    this.ring = svg('<circle cx="50" cy="50" r="43" fill="#0c1413b8"/><circle cx="50" cy="50" r="41" fill="none" stroke="#dfe4d42e" stroke-width="7"/><circle class="lv" cx="50" cy="50" r="41" fill="none" stroke="#7fc4b0" stroke-width="7" stroke-dasharray="0 999" transform="rotate(-90 50 50)"/>', 100)
    this.mini.setAttribute('aria-label', 'Map of what is near you'); this.mini.onclick = () => open('map')
    this.prompt.onclick = use
    for (let i = 0; i < 4; i++) { const cool = h('div.cool'), b = h('button.slot', { type: 'button', tabindex: -1, onpointerdown: (e: Event) => { e.preventDefault(); tap(i) } }, h('div.bell', null, chimeIcon(null), cool), h('kbd', null, i + 1), h('span.nm')); this.slots.push({ b, cool, id: '?' }); this.worn.append(b) }
    this.boss.append(this.bossName, h('div.bar', null, this.bossBar))
    this.el = h('div.hud.off', null, h('div.vitals', null, h('div.hollow', null, this.ring, h('b', null, this.num, h('small', null, 'breath'))), h('div.bars', null, h('div.rank', null, this.rank, this.hpNum), h('div.bar.hp', { 'aria-hidden': 'true' }, this.lag, this.hp, h('div.bar.sh', null, this.shell)), this.stBar, this.fxs)), this.worn, this.track, this.mates, this.info,
      h('div.mini', null, this.mini, this.when, h('div.quick', null, QUICK.map(([t, n, d]) => h('button', { type: 'button', tabindex: -1, 'aria-label': n, title: n, onclick: () => open(t) }, svg(d))))), this.prompt, this.boss, this.floats, this.barks, this.lost)
  }
  bark(v: Villager, s: string) { this.said.get(v)?.el.remove(); const el = h('span', null, s); this.barks.append(el); this.said.set(v, { el, t: 2.4 + s.length * 0.05 }) }
  clear() { for (const q of this.said.values()) q.el.remove(); this.said.clear() }

  update(G: Game, net: Net, dt: number, on: boolean) {
    this.el.classList.toggle('off', !on); if (!on) { for (const q of this.said.values()) q.el.style.opacity = '0'; return }
    const s = G.s, me = G.me, f = this.frame++, W = innerWidth, H = innerHeight
    cut(this.hp, me.hp / me.maxHp); cut(this.lag, me.hp / me.maxHp); cut(this.shell, me.shell / me.maxHp); cut(this.st, me.stamina / 100); this.stBar.style.opacity = me.stamina < 99 ? '1' : '0'
    text(this.hpNum, `${Math.ceil(me.hp)} / ${me.maxHp}`); text(this.rank, s.flags.awake ? rankName(s) : 'Not yet heard')
    text(this.num, s.flags.awake ? String(Math.floor(me.breath)) : '–'); const lv = this.ring.querySelector('.lv')!, da = `${((me.maxBreath ? me.breath / me.maxBreath : 0) * 257.6).toFixed(0)} 999`; if (lv.getAttribute('stroke-dasharray') !== da) lv.setAttribute('stroke-dasharray', da)
    if (f % 6 === 0) { const e: string[] = []; if (me.muted) e.push('Hushed: chimes cannot sound'); if (me.shell > 0) e.push(`Bronze skin ${Math.ceil(me.shell)}`); if (G.fx.insight > 0) e.push('Seeing true'); if (G.lock !== null) e.push('Locked on'); text(this.fxs, e.join(' · ')) }
    // Chimes
    const next = me.lastTone && me.lastToneT < HARMONY_WINDOW ? NEXT_TONE[me.lastTone] : null, open = wornSlots(s)
    this.worn.hidden = !s.flags.awake
    this.slots.forEach((q, i) => {
      const id = s.worn[i] ?? null, key = `${id}${i < open}`; if (q.id !== key) { q.id = key; q.b.querySelector('.chime')!.replaceWith(chimeIcon(id)); text(q.b.querySelector('.nm')!, id ? CHIMES[id].name : ''); q.b.setAttribute('aria-label', id ? `Sound ${CHIMES[id].name}` : 'Empty slot'); q.b.hidden = i >= open }
      const d = id && CHIMES[id], o = id && owned(s, id), cd = id ? me.cds[id] ?? 0 : 0; q.cool.style.setProperty('--k', d && cd > 0 ? (cd / d.cd).toFixed(3) : '0')
      q.b.classList.toggle('next', !!d && d.tone === next && cd <= 0); q.b.classList.toggle('poor', !!d && (me.breath < d.cost || !o || o.satiety <= 0 || me.muted)); const hungry = !!o && o.satiety < 25; if (!!q.b.querySelector('.hung') !== hungry) { if (hungry) q.b.append(h('i.hung', { title: 'Hungry' })); else q.b.querySelector('.hung')!.remove() }
    })
    if (f % 10 === 0) { this.tracker(G); text(this.when, G.remote ? 'The Drowned Stair' : `${clock(G.solo.time)}  Day ${Math.floor((G.solo.time - 5) / 24) + 1}`); this.team(G, net) }
    if (f % 2 === 0) minimap(this.mini, G)
    // Things pinned to the world
    const put = (el: HTMLElement, x: number, y: number, z: number, dx = 0) => { const p = G.R.project(x, y, z), ok = !!p && p[0] > -60 && p[0] < W + 60 && p[1] > -40 && p[1] < H + 40; el.style.opacity = ok ? '1' : '0'; if (ok) el.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px) translate(${dx}%,-50%)`; return ok }
    const p = G.prompt && G.mode === 'play' ? G.prompt : null; this.prompt.hidden = !p
    if (p) { const k = p.id + p.label; if (k !== this.lastPrompt) { this.lastPrompt = k; this.prompt.replaceChildren(h('kbd', null, 'E'), p.label) } put(this.prompt, p.x, p.y + 0.15, p.z, 4); const R = G.R.project(p.x, p.y + 0.15, p.z); if (R) { const w = this.prompt.offsetWidth, x = Math.max(16, Math.min(W - w - (R[1] < 270 ? 200 : 16), R[0] + 18)), y = Math.max(70, Math.min(H - 170, R[1])); this.prompt.style.opacity = '1'; this.prompt.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translateY(-50%)` } }
    const b = G.boss; this.boss.hidden = !b || !b.target && b.hp >= b.maxHp; if (b) { text(this.bossName, FOES[b.kind].name); cut(this.bossBar, b.hp / b.maxHp) }
    const F = G.fx.floaters; while (this.pool.length < F.length) { const e = h('span'); this.pool.push(e); this.floats.append(e) }
    this.pool.forEach((e, i) => { const q = F[i]; if (!q) { e.hidden = true; return } e.hidden = false; if (e.className !== q.kind) e.className = q.kind; text(e, q.text); if (put(e, q.x, q.y + q.t * 0.9, q.z, -50)) e.style.opacity = String(Math.min(1, (1 - q.t) * 2.5)) })
    for (const [v, q] of this.said) { q.t -= dt; if (q.t < 0) { q.el.remove(); this.said.delete(v) } else put(q.el, v.x, v.y + 2.15, v.z, -50) }
    this.lost.hidden = net.status !== 'lost'
  }
  private tracker(G: Game) {
    this.track.hidden = !!G.remote; if (G.remote) return
    const s = G.solo, id = G.track ?? QUEST_IDS.find((q) => isOpen(s, q) && questDef(q).kind === 'main') ?? QUEST_IDS.find((q) => isOpen(s, q)), st = id && stepOf(s, id); this.track.hidden = !st; if (!id || !st) return
    const [a, b] = progress(s, id), g = G.goal(), k = `${id}${st.text}${a}`; if (this.track.dataset.v !== k) { this.track.dataset.v = k; this.track.replaceChildren(h('h3', null, questDef(id).title), h('p', null, st.text, b > 1 && h('b', null, ` ${a}/${b}`)), this.away) }
    const d = g ? Math.hypot(g.x - G.m.x, g.z - G.m.z) : 0; text(this.away, g && d > 8 ? `${Math.round(d)} m away` : '')
  }
  private team(G: Game, net: Net) {
    this.mates.hidden = this.info.hidden = !G.remote; if (!G.remote) return
    const list = [...G.sim.fighters.values()].filter((f) => f.id !== G.me.id)
    this.mates.replaceChildren(...list.map((f) => { const r = net.revive.get(f.id); return h('div.mate', { class: f.down ? 'down' : '' }, h('div.n', null, h('span', null, G.remote!.names.get(f.id)?.name ?? ''), f.down && h('span', null, r ? 'Getting up' : 'Down')), bar(f.down ? r ?? 0 : f.hp / f.maxHp, 'hp')) }))
    text(this.info, net.stage > 2 ? 'The Stair is quiet' : net.left ? `Terrace ${net.stage + 1} of 3 · ${net.left} left` : `Terrace ${net.stage + 1} of 3`); if (this.boss.hidden === false) this.info.hidden = true
  }
}
