import type { ChimeId } from '../../shared/data/chimes.ts'
import { CHIMES } from '../../shared/data/chimes.ts'
import { BARKS } from '../../shared/data/barks.ts'
import { NODES_D, talkNode } from '../../shared/data/dialogue.ts'
import type { Act as TalkAct, Node } from '../../shared/data/dialogue.ts'
import { DENS, FOES } from '../../shared/data/foes.ts'
import { itemDef } from '../../shared/data/items.ts'
import type { ItemId } from '../../shared/data/items.ts'
import type { MerchantId } from '../../shared/data/merchants.ts'
import { NPCS } from '../../shared/data/npcs.ts'
import type { NpcId } from '../../shared/data/npcs.ts'
import { QUEST_IDS, questDef } from '../../shared/data/quests.ts'
import type { QuestId } from '../../shared/data/quests.ts'
import { CACHES, CHESTS, NODES, QUIET_PLACES, STONES, STONE_ORDER, STONE_TONES } from '../../shared/data/world.ts'
import { clamp, dist2, smooth, wrapAngle } from '../../shared/math.ts'
import type { P2 } from '../../shared/math.ts'
import { addChime, hunger, owned, HUNGER_USE } from '../../shared/rules/chimes.ts'
import { breathRegen, chimePower, maxBreath, maxHp, rankName, strikePower, temper } from '../../shared/rules/cultivation.ts'
import { count, give } from '../../shared/rules/inventory.ts'
import { applyOp } from '../../shared/rules/ops.ts'
import type { Op } from '../../shared/rules/ops.ts'
import { atStep, isDone, isOpen, report, settle, start, stepOf } from '../../shared/rules/quests.ts'
import type { QuestNews } from '../../shared/rules/quests.ts'
import { writeSlot } from '../../shared/rules/save.ts'
import { hourOf, newGame, no } from '../../shared/rules/state.ts'
import type { GameState, Result } from '../../shared/rules/state.ts'
import { CombatSim, newFighter } from '../../shared/sim/combat.ts'
import type { Fighter, Foe, SimEvent } from '../../shared/sim/combat.ts'
import { move, newMover } from '../../shared/sim/mover.ts'
import type { Mover } from '../../shared/sim/mover.ts'
import { BRIDGE, FALLS, FLATS, LAKE, LANDMARKS, POOL, SPOTS, STREAM } from '../../shared/world/layout.ts'
import { groundAt } from '../../shared/world/zone.ts'
import type { Zone, ZoneId } from '../../shared/world/zone.ts'
import { CAVE_DOOR, CHIME_STONES, makeZone } from '../../shared/world/zones.ts'
import { pathAt } from '../../shared/world/terrain.ts'
import type { Air, Mood, Sound } from '../audio/audio.ts'
import { Creature, Person } from '../char/actor.ts'
import { heroLook } from '../char/human.ts'
import type { Act } from '../char/pose.ts'
import type { V3 } from '../gfx/math3.ts'
import { trs } from '../gfx/math3.ts'
import type { Item, Light, Renderer } from '../gfx/renderer.ts'
import { envAt, rainAt } from '../world/env.ts'
import { buildHollow, buildMountain, buildStair } from '../world/scene.ts'
import type { Scene } from '../world/scene.ts'
import { Camera } from './camera.ts'
import { Effects } from './fx.ts'
import type { Input } from './input.ts'
import { Acting, People } from './people.ts'
import type { Villager } from './people.ts'
import type { Settings } from './store.ts'
import { store } from './store.ts'

export type Panel = 'pause' | 'satchel' | 'chimes' | 'journal' | 'self' | 'map' | 'company' | 'shop' | 'cast' | 'board' | 'settings' | 'end'
/** What the game asks of the interface. */
export interface Shell {
  toast(text: string, kind?: 'item' | 'warn' | 'good' | 'info'): void
  news(n: QuestNews[]): void
  banner(title: string, sub: string): void
  caption(who: string, text: string, secs?: number): void
  bark(v: Villager, text: string): void
  hint(id: string): void
  open(p: Panel, arg?: string): void
  reading(title: string, text: string): void
  fallen(): void
  talkChanged(): void
  runOver(won: boolean, lines: string[]): void
}
export interface Interact { id: string; x: number; y: number; z: number; r: number; label: string; run: () => void }
export interface Talk { npc: NpcId; node: Node; line: number; choices: { text: string; i: number }[]; closing: boolean }
type Deed = { k: 'strike'; yaw: number } | { k: 'guard'; on: boolean } | { k: 'dodge'; dx: number; dz: number } | { k: 'chime'; slot: number; dir: number; pitch: number } | { k: 'revive'; on: boolean }
/** What a co-op connection must offer the game while an expedition runs. */
export interface Remote {
  id: number; state: GameState; names: Map<number, { name: string; robe: string }>
  move(m: Mover, bits: number): void
  act(a: Deed): void
  op(o: Op): void
  tick(g: Game, dt: number): void
  leave(): void
}
type Mode = 'title' | 'play' | 'talk' | 'cine' | 'sit' | 'fallen'
const HOUR = 60, YARD = [[0, 32], [1, 17], [2, 13], [6, 8], [7, 11]] as const
export const BIT = { guard: 1, air: 2, sprint: 4, armed: 8 }

export class Game {
  R: Renderer; snd: Sound; input: Input; set: Settings; shell!: Shell
  cam = new Camera(); fx: Effects
  solo: GameState = newGame(); slot = 0
  remote: Remote | null = null
  mode: Mode = 'title'
  paused = false
  clock = 0
  scenes = {} as Record<ZoneId, Scene>
  zone!: Zone; scene!: Scene; sim!: CombatSim
  me: Fighter = newFighter(1, { maxHp: 100, hp: 100, maxBreath: 0, breath: 0, regen: 0, strike: 9, power: 1 })
  m: Mover = newMover(0, 0, 0)
  hero!: Person; acting = new Acting()
  others = new Map<number, { p: Person; act: Acting; step: number }>()
  people: People | null = null
  foes = new Map<number, Creature>()
  private flash = new Map<number, number>()
  prompt: Interact | null = null
  talk: Talk | null = null
  lock: number | null = null
  track: QuestId | null = null
  boss: Foe | null = null
  sitting: { gain: number; place: string; k: number; note: string } | null = null
  private armedT = 0; private spin = 0; private fadeV = 1; private fadeTo = 0; private fadeDo: (() => void) | null = null
  private hidden = new Set<Item>(); private drawn: Item[] = []; private extra: Item[] = []
  private later: { t: number; f: () => void }[] = []
  private cine: { t: number; steps: [number, () => void][]; end: () => void } | null = null
  private saveT = 0; private place = ''; private stoneRun: number[] = []; private shotT = 0
  private walkT = 0
  hurtFx = 0
  lastSave = 0
  /** Set when something should be looked at in the interface. */
  dirty = 0

  constructor(R: Renderer, snd: Sound, input: Input, set: Settings) { this.R = R; this.snd = snd; this.input = input; this.set = set; this.fx = new Effects(snd, this.cam) }
  /** The satchel in use: your own, or the company's when on an expedition. */
  get s(): GameState { return this.remote ? this.remote.state : this.solo }
  get inCombat() { return this.sim.inCombat(this.me.id) }

  async load(onStep: (k: number, t: string) => void) {
    this.scenes.mountain = await buildMountain(this.R, onStep)
    onStep(0.97, 'Waking the village'); await new Promise((r) => setTimeout(r, 0))
    this.hero = new Person(this.R, 'hero', heroLook('plain'), 1, { tool: 'staff' })
    this.title()
  }
  title() {
    this.leaveTalk(); this.cine = null; this.remote?.leave(); this.remote = null
    this.mode = 'title'; this.solo = newGame(); this.solo.time = 16.8; this.enter('mountain', SPOTS.start, 0); this.fadeV = 1; this.fadeTo = 0; this.snd.setMood('title')
  }
  begin(s: GameState, slot: number, fresh: boolean) {
    this.solo = s; this.slot = slot; this.mode = 'play'; this.paused = false; this.track = null; this.place = ''; this.lock = null; this.later = []; this.sitting = null; this.cine = null
    this.hero.relook(this.R, heroLook(s.robe))
    this.enter(s.zone, [s.pos[0], s.pos[2]], fresh ? 1.0 : 0, s.pos[1]); this.fadeV = 1; this.fadeTo = 0
    this.news(settle(s))
    if (fresh) this.opening()
  }

  // ---- Zones ---------------------------------------------------------------------------------------
  enter(id: ZoneId, at: P2 | readonly [number, number], yaw: number, y?: number) {
    this.scenes[id] ??= id === 'hollow' ? buildHollow(this.R) : buildStair(this.R)
    this.scene = this.scenes[id]; this.zone = makeZone(id); this.sim = new CombatSim(this.zone, Math.random)
    this.foes.clear(); this.flash.clear(); this.others.clear(); this.fx.clear(); this.boss = null; this.lock = null; this.stoneRun = []; this.prompt = null
    const s = this.s, floor = groundAt(this.zone, at[0], at[1], y ?? this.zone.height(at[0], at[1]) + 0.5, 0.8)
    this.m = newMover(at[0], floor, at[1], yaw)
    this.me = newFighter(this.remote?.id ?? 1, { maxHp: maxHp(s), hp: s.hp, maxBreath: maxBreath(s), breath: s.breath, regen: breathRegen(s), strike: strikePower(s), power: chimePower(s) }, at[0], floor, at[1])
    this.me.yaw = yaw; this.sim.fighters.set(this.me.id, this.me)
    this.people = id === 'mountain' ? new People(this.R, this.zone, s) : null
    this.cam.snap(at[0], floor + 1.5, at[1], yaw); this.cam.want = this.set.dist
    if (id !== 'stair') { this.solo.zone = id; if (s.flags.cracked) this.zone.solids.removeTag('cracked'); if (s.flags.caveOpen) this.zone.solids.removeTag('caveDoor') }
    this.refresh()
  }
  /** Works out which movable things are present. */
  refresh() {
    const s = this.solo, L = this.scene.live, h = this.hidden; h.clear()
    const hide = (n: string, on: unknown) => { if (on && L[n]) h.add(L[n]) }
    for (const n of NODES) hide('n_' + n.id, this.picked(n.id))
    hide('cracked', s.flags.cracked); hide('caveDoor', s.flags.caveOpen); hide('clapper', !s.flags.wardenDead || !atStep(s, 'm8', 1)); hide('crate', !atStep(s, 's1', 0)); hide('deadBell', !atStep(s, 'm4', 2) && !isOpen(s, 'm4') && isDone(s, 'm4'))
    this.drawn = this.scene.items.filter((i) => !h.has(i))
    for (const c of ['shrineChest', 'grottoChest', 'overlookChest']) if (L[c]) L[c].tint = s.flags[c] ? [0.55, 0.55, 0.55] : undefined
  }
  private picked(id: string) { const t = this.solo.gathered[id]; return t !== undefined && Math.floor((t - 5) / 24) >= Math.floor((this.solo.time - 5) / 24) }
  fade(f: () => void) { this.fadeTo = 1; this.fadeDo = f }
  after(t: number, f: () => void) { this.later.push({ t, f }) }

  // ---- State helpers -------------------------------------------------------------------------------
  /** Copies rule results into the fighter. The fighter owns hp and breath between calls. */
  sync() { const s = this.s, f = this.me; f.maxHp = maxHp(s); f.hp = Math.min(s.hp, f.maxHp); f.maxBreath = maxBreath(s); f.breath = Math.min(s.breath, f.maxBreath); f.regen = breathRegen(s); f.strike = strikePower(s); f.power = chimePower(s); this.dirty++ }
  news(n: QuestNews[]) { if (n.length) { this.shell.news(n); this.sync(); this.refresh(); this.saveT = Math.max(this.saveT, 55); if (n.some((q) => q.kind === 'done' && q.id === 'm8')) this.track = null; if (this.track && !isOpen(this.solo, this.track)) this.track = null } }
  tell(type: Parameters<typeof report>[1], target: string, n = 1) { if (!this.remote) this.news(report(this.solo, type, target, n)) }
  op(o: Op): Result<string> {
    if (this.remote) { this.remote.op(o); return { ok: true, value: '' } }
    const r = applyOp(this.solo, o)
    if (r.ok) {
      this.sync()
      if (o.op === 'use') { const k = itemDef(o.item).kind; if (k === 'robe') this.hero.relook(this.R, heroLook(this.solo.robe)); else { this.acting.play(this.hero, 'drink'); this.snd.play('breath', 0.5) } }
      if (o.op === 'feed') this.tell('feed', o.chime); if (o.op === 'wear' && o.chime) this.tell('wear', o.chime)
      if (o.op === 'buy' || o.op === 'sell') this.news(settle(this.solo))
    }
    return r
  }
  /** Accepts work from the notice board. */
  take(id: QuestId): QuestNews[] { return start(this.solo, id) }
  gain(items: Partial<Record<ItemId, number>>, pearls = 0) {
    for (const [k, n] of Object.entries(items) as [ItemId, number][]) { const got = give(this.solo, k, n); if (got) this.shell.toast(`${itemDef(k).name}${got > 1 ? ' ×' + got : ''}`, 'item'); if (got < n) this.shell.toast(`No room for more ${itemDef(k).name.toLowerCase()}.`, 'warn') }
    if (pearls) { this.solo.pearls += pearls; this.solo.tally.earned += pearls; this.shell.toast(`${pearls} pearl${pearls > 1 ? 's' : ''}`, 'item'); this.snd.play('coin') }
    this.news(settle(this.solo)); this.dirty++
  }
  chime(id: ChimeId) { if (addChime(this.solo, id)) { this.shell.toast(`${CHIMES[id].name} answers to you now.`, 'good'); this.snd.tone(CHIMES[id].tone, true); this.sync() } }
  save(slot = this.slot): Result {
    if (this.remote) return no('The company\'s satchel is kept by the server.')
    if (this.mode === 'title') return no('There is nothing to save yet.')
    const s = this.solo; s.pos = [this.m.x, this.m.y, this.m.z]; s.hp = Math.max(1, this.me.hp); s.breath = this.me.breath
    const r = writeSlot(store, slot, s, Date.now()); if (r.ok) { this.saveT = 0; this.lastSave = this.clock }
    return r
  }

  // ---- Talking -------------------------------------------------------------------------------------
  startTalk(id: NpcId) {
    const v = this.people?.get(id); if (!v) return
    this.mode = 'talk'; v.talking = true; this.input.clear(); this.m.vx = this.m.vz = 0
    this.setNode(id, talkNode(this.solo, id))
    const a = Math.atan2(v.x - this.m.x, v.z - this.m.z), h = v.idle === 'sit' ? 0.95 : 1.55 * NPCS[id].look.height, side = 0.62, wide = Math.min(1, Math.max(0, innerWidth / innerHeight - 0.6))
    const cx = Math.cos(a), cz = -Math.sin(a)
    this.cam.shot = { eye: [this.m.x - Math.sin(a) * 0.15 - cx * side * 1.2, this.m.y + 1.66, this.m.z - Math.cos(a) * 0.15 - cz * side * 1.2], at: [v.x + cx * 0.32 * wide, v.y + h - 0.2, v.z + cz * 0.32 * wide], fov: 0.6 + (1 - wide) * 0.12, ease: 4 }
    // Whoever is nearer than the shot keeps the wall behind them out of the way.
    const e = this.cam.shot.eye; for (let i = 0; i < 6 && this.zone.height(e[0], e[2]) + 0.3 > e[1]; i++) e[1] += 0.3
    this.m.yaw = a
  }
  private setNode(npc: NpcId, id: string) {
    const node = NODES_D[id]; this.talk = { npc, node, line: 0, choices: [], closing: false }; this.lineChanged()
  }
  private lineChanged() {
    const t = this.talk!, last = t.line >= t.node.lines.length - 1
    t.choices = last && t.node.ask ? t.node.ask.map((a, i) => ({ text: a.text, i, on: !a.if || a.if(this.solo) })).filter((a) => a.on).map(({ text, i }) => ({ text, i })) : []
    if (last && t.node.do && !t.closing) { t.closing = true; this.doAct(t.node.do) }
    this.shell.talkChanged()
  }
  private doAct(a: TalkAct) {
    if (a.start) this.news(start(this.solo, a.start)); if (a.flag) this.solo.flags[a.flag] = 1; if (a.chime) this.chime(a.chime); if (a.give || a.pearls) this.gain(a.give ?? {}, a.pearls)
    if (a.shop) { const shop: MerchantId = a.shop; this.leaveTalk(); this.shell.open('shop', shop) }
  }
  nextLine() {
    const t = this.talk; if (!t) return
    if (t.line < t.node.lines.length - 1) { t.line++; this.lineChanged() }
    else if (!t.choices.length) { if (t.node.go) this.setNode(t.npc, t.node.go); else this.leaveTalk() }
  }
  choose(i: number) {
    const t = this.talk; if (!t) return
    const a = t.node.ask?.[i]; if (!a) return
    if (a.do) this.doAct(a.do); if (this.talk !== t) return
    if (a.to) this.setNode(t.npc, a.to); else this.leaveTalk()
  }
  leaveTalk() {
    const t = this.talk; if (!t) return
    const v = this.people?.get(t.npc); if (v) { v.talking = false; v.barkT = 60 }
    // Leaving early still counts as having been told.
    if (t.node.do && !t.closing) { t.closing = true; this.doAct(t.node.do) }
    this.talk = null; if (this.mode === 'talk') this.mode = 'play'; this.cam.shot = null; this.shell.talkChanged(); this.tell('talk', t.npc)
  }

  // ---- Set pieces ----------------------------------------------------------------------------------
  private playCine(steps: [number, () => void][], end: () => void) { this.mode = 'cine'; this.input.clear(); this.m.vx = this.m.vz = 0; this.cine = { t: 0, steps, end } }
  /** Skipping still runs every step, so nothing the story needs is lost. */
  skipCine() { const c = this.cine; if (!c) return; this.cine = null; for (const [, f] of c.steps) f(); this.finishCine(c.end) }
  private finishCine(end: () => void) { this.cam.shot = null; this.mode = 'play'; end() }
  private look(eye: V3, at: V3, fov = 0.8, drift?: V3) { this.cam.cut({ eye, at, fov, drift }) }
  private opening() {
    this.playCine([
      [0, () => { this.look([38, 42, 66], [-4, 22, -14], 0.8, [-2.6, -0.7, -1.2]); this.shell.caption('', 'Mount Hanlu, the last week of the leaves.', 4.5) }],
      [5, () => { this.look([-7, 22.2, 9], [0, 23.4, -6], 0.8, [0.35, 0.1, -0.3]); this.shell.caption('', 'The Great Bell has not sounded in sixty years. Nobody will say why, and everybody has a reason.', 6) }],
      [11.2, () => { this.look([-21.6, 21.7, 6.4], [-24.4, 21.45, 5.1], 0.62, [0.1, 0, 0.12]); this.shell.caption('Ren Qiu', 'Tonight the hall listens to me. I should wash the bronze off first.', 4.5) }],
      [15.5, () => {}],
    ], () => { this.shell.hint('move') })
  }
  private rite() {
    const H = this.zone.height(0, -66)
    this.m.x = 0; this.m.z = -63.7; this.m.y = this.zone.height(0, -63.7); this.m.yaw = Math.PI
    this.playCine([
      [0, () => { this.look([3.2, H + 1.8, -61.2], [0, H + 1.4, -65.4], 0.75); this.shell.caption('Elder Sui', 'Once, and gently.', 2.4) }],
      [2, () => { this.acting.play(this.hero, 'ring') }],
      [2.5, () => { this.snd.bell(293.7, 0.7, 5); this.fx.ring(0, H, -66, 5, [1.6, 1.3, 0.6], 1.6); this.fx.flash(0, H + 1.6, -65.5, 8, [1.8, 1.3, 0.6], 0.8) }],
      [4.6, () => { this.look([13, 24.2, 13], [0, 24.4, -6], 0.8, [0.2, 0.1, 0.3]); this.cam.kick(0.1) }],
      [5.6, () => { this.snd.play('great'); this.cam.kick(1); this.fx.ring(0, 20.4, -6, 34, [0.7, 1.7, 1.5], 3.2, { h: 7 }); this.fx.flash(0, 24, -6, 26, [0.9, 1.7, 1.5], 2.4); for (let i = 0; i < 60; i++) this.fx.dust(Math.sin(i) * 5, 20.4 + (i % 7), -6 + Math.cos(i) * 5, 1, 2) }],
      [8.4, () => { this.look([-1.1, H + 1.75, -62.2], [0.15, H + 1.55, -63.8], 0.6); this.shell.caption('', 'Something behind your ribs opens its eyes.', 3.5) }],
      [12, () => { this.look([3.5, H + 1.7, -61], [4.6, H + 1.55, -64], 0.6); this.shell.caption('Elder Sui', '…Come here, child.', 2.6) }],
      [14.4, () => {}],
    ], () => { const s = this.solo; s.flags.awake = 1; s.breath = maxBreath(s); this.sync(); this.snd.play('rise'); this.shell.banner('Your hollow is open', rankName(s)); this.tell('use', 'riteBell'); this.save() })
  }
  decide(ring: boolean) {
    const s = this.solo; this.shell.open('end', 'close')
    const y = 20.4
    this.playCine(ring ? [
      [0, () => { this.look([5, y + 2.4, 7], [2, y + 2.2, -3], 0.8); this.shell.caption('', 'It takes both of you to lift the clapper. He does not let you carry the heavy end.', 5) }],
      [5.4, () => { this.look([1.5, y + 1.7, 0.6], [4, y + 1.5, 2.4], 0.6); this.shell.caption('Elder Sui', 'My name is Sui Wenqing. I would like that written down.', 4.4) }],
      [10, () => { this.look([15, y + 6, 17], [0, y + 4, -6], 0.8); this.snd.play('great'); this.cam.kick(0.9); this.fx.ring(0, y, -6, 46, [2, 1.7, 1], 4, { h: 9 }); this.fx.flash(0, y + 4, -6, 34, [2.4, 1.9, 1.1], 4); s.flags.rung = 1 }],
      [13.2, () => { this.look([30, 52, 110], [0, 12, -10], 0.85); this.shell.caption('', 'A hundred voices, and the last of them unafraid. The mist goes down the mountain like something that has been told.', 6.4) }],
      [20, () => {}],
    ] : [
      [0, () => { this.look([4.6, y + 1.8, 5], [0, y + 1.7, 1.2], 0.75); this.shell.caption('Ren Qiu', 'No more names.', 3) }],
      [3.4, () => { this.look([1.4, y + 1.7, 0.6], [4, y + 1.5, 2.4], 0.6); this.shell.caption('Elder Sui', 'Then light the fires early. And somebody had better tell the houses. …I will tell the houses.', 5.4) }],
      [9, () => { this.look([12, y + 5, 20], [0, y + 3, -6], 0.8); this.snd.play('chest'); this.shell.caption('', 'You lay the clapper on the step beneath the bell, where anyone can read it.', 5); s.flags.unrung = 1 }],
      [14.4, () => { this.look([40, 48, 96], [0, 14, -4], 0.85); this.shell.caption('', 'That night there are forty fires on the lower wall, and nobody on the mountain sleeps, and nobody is alone.', 6.4) }],
      [21, () => {}],
    ], () => { delete s.items.clapper; this.tell('use', 'greatBell'); this.shell.banner(ring ? 'Rung' : 'Unrung', 'The mountain has its answer'); this.save() })
  }
  rest() {
    if (this.inCombat) { this.shell.toast('Not while something is hunting you.', 'warn'); return }
    const s = this.solo, h = hourOf(s), night = h >= 18 || h < 5.5
    this.fade(() => { s.time += night ? ((6.5 - h + 24) % 24) : ((19 - h + 24) % 24); hunger(s, 3); s.hp = maxHp(s); s.breath = maxBreath(s); this.sync(); this.refresh(); this.shell.banner(night ? 'Morning' : 'Evening', `Day ${Math.floor((s.time - 5) / 24) + 1}`); this.save() })
  }
  /** Falling in a fight costs a tenth of your pearls and some time. */
  recover() {
    const s = this.solo, lost = Math.floor(s.pearls * 0.1)
    if (this.remote) return
    this.fade(() => { s.pearls -= lost; s.time += 2; s.hp = Math.round(maxHp(s) * 0.6); this.mode = 'play'; this.enter('mountain', [-21.6, -13.4], 2.4); this.sync(); this.shell.caption('Granny Wen', lost ? `You came home on a handcart. The porter took ${lost} pearls for it.` : 'You came home on a handcart. Drink this.', 5); this.save() })
  }
  sit() {
    if (this.sitting) { this.rise(); return }
    if (!this.s.flags.awake) { this.shell.toast('Your hollow has not been opened yet.', 'warn'); return }
    if (this.remote || this.inCombat || !this.m.grounded || this.m.wade > 0.2) { this.shell.toast(this.remote ? 'There is no quiet on the Stair.' : 'You cannot settle here.', 'warn'); return }
    const p = this.zone.id === 'mountain' ? QUIET_PLACES.find((q) => dist2(q.x, q.z, this.m.x, this.m.z) < q.r) : undefined
    this.sitting = { gain: 0, place: p?.name ?? '', k: p?.k ?? 1, note: '' }; this.mode = 'sit'; this.input.clear(); this.snd.play('breath')
  }
  rise() { if (this.sitting) { this.sitting = null; if (this.mode === 'sit') this.mode = 'play'; this.dirty++ } }
  /** Called by the interface after a breakthrough or a cast. */
  celebrate(good: boolean) { this.sync(); if (good) { this.fx.ring(this.m.x, this.m.y, this.m.z, 9, [1.8, 1.5, 0.8], 1.6); this.fx.flash(this.m.x, this.m.y + 1, this.m.z, 12, [1.8, 1.4, 0.7], 1.4); this.snd.play('rise') } else { this.cam.kick(0.5); this.snd.play('fall') } this.news(settle(this.solo)); this.refresh(); this.save() }

  // ---- Interactions --------------------------------------------------------------------------------
  private *around(): Generator<Interact> {
    const { x, z } = this.m, s = this.solo, H = this.zone.height, near = (a: number, b: number, r: number) => dist2(a, b, x, z) < r
    const I = (id: string, p: readonly [number, number], r: number, label: string, run: () => void, up = 1.2): Interact => ({ id, x: p[0], y: H(p[0], p[1]) + up, z: p[1], r, label, run })
    if (this.zone.id === 'stair') {
      for (const f of this.sim.fighters.values()) if (f.id !== this.me.id && f.down && near(f.x, f.z, 2)) yield { id: 'revive', x: f.x, y: f.y + 0.8, z: f.z, r: 2, label: `Hold to help ${this.remote?.names.get(f.id)?.name ?? 'them'} up`, run: () => {} }
      return
    }
    if (this.zone.id === 'hollow') {
      if (near(0, 6, 3)) yield I('caveExit', [0, 7], 3, 'Go back through the falls', () => this.fade(() => this.enter('mountain', [-109, -125], 0.7)))
      if (!s.flags.caveOpen) { for (let i = 0; i < 4; i++) if (near(CHIME_STONES[i][0], CHIME_STONES[i][1], 1.9)) yield I('cs' + i, CHIME_STONES[i], 1.9, 'Ring the stone', () => this.ringStone(i)) }
      if (atStep(s, 'm8', 1) && near(2, -76, 3)) yield I('clapper', [2, -77], 3, 'Take up the clapper', () => { this.acting.play(this.hero, 'gather'); this.after(0.6, () => { give(s, 'clapper'); this.snd.play('toll'); this.shell.reading('The Great Clapper', 'Ninety-nine names are cut into the bronze, in different hands. The ninety-ninth is Lan, with a line through it. Under it, neatly, by someone who had been hoping: a blank.'); this.tell('use', 'clapper') }) })
      return
    }
    for (const v of this.people!.list) if (near(v.x, v.z, 2.4)) yield { id: v.id, x: v.x, y: v.y + 1.75 * NPCS[v.id].look.height, z: v.z, r: 2.4, label: 'Speak with ' + NPCS[v.id].name, run: () => this.startTalk(v.id) }
    for (const n of NODES) if (near(n.x, n.z, 2.1) && !this.picked(n.id)) yield I('n_' + n.id, [n.x, n.z], 2.1, 'Gather ' + itemDef(n.item).name.toLowerCase(), () => this.gather(n.id, n.item), 0.7)
    for (const q of STONES) if (near(q.x, q.z, 2.3)) yield I(q.id, [q.x, q.z], 2.3, 'Read the stone', () => { this.shell.reading('Listening stone', q.text); if (!s.found.includes('stone:' + q.id)) { s.found.push('stone:' + q.id); this.snd.tone('yu'); this.news(settle(s)) } })
    const S = SPOTS
    if (near(...S.riteBell, 2.8)) yield I('riteBell', S.riteBell, 2.8, atStep(s, 'm1', 1) ? 'Ring the rite bell' : 'Touch the rite bell', () => { if (atStep(s, 'm1', 1)) this.fade(() => this.rite()); else if (atStep(s, 'm1', 0)) this.shell.toast('Master Tuo asked to see you first.', 'warn'); else { this.acting.play(this.hero, 'ring'); this.snd.bell(293.7, 0.4, 4) } })
    if (near(...S.greatBell, 3)) yield I('greatBell', S.greatBell, 3, atStep(s, 'm9', 1) ? 'Decide' : 'Look at the Great Bell', () => { if (atStep(s, 'm9', 1)) this.shell.open('end'); else this.shell.reading('The Great Bell', s.flags.rung ? 'It is warm to the touch. If you put your ear to it you can hear somebody clearing his throat.' : s.flags.unrung ? 'Someone has hung a lantern where the clapper used to be.' : isDone(s, 'm8') ? 'Look up inside. There is a hook, worn bright, and nothing on it.' : isDone(s, 'm1') ? 'It is still trembling, very slightly, like a dog pretending to be asleep.' : 'Tall as two men and green as the river. There is no clapper in it. It has never made a sound in your lifetime.') })
    if (near(...S.anvil, 2.2)) yield I('anvil', S.anvil, 2.2, 'Work at the anvil', () => { if (!s.flags.awake) this.shell.toast('Chimes need breath to cast. The rite comes first.', 'warn'); else this.shell.open('cast') }, 1)
    if (near(...S.homeDoor, 2.1)) yield I('home', S.homeDoor, 2.1, hourOf(s) >= 18 || hourOf(s) < 5.5 ? 'Sleep until morning' : 'Rest until evening', () => this.rest(), 1.3)
    if (near(...S.notices, 2.6)) yield I('board', S.notices, 2.6, 'Read the notice board', () => { this.tell('use', 'board'); this.shell.open('board') }, 1.5)
    if (near(...S.stairStone, 3)) yield I('stairStone', S.stairStone, 3, 'Gather a company for the Drowned Stair', () => this.shell.open('company'), 1.5)
    if (near(...S.caveDoor, 3.4)) yield I('caveDoor', S.caveDoor, 3.4, isOpen(s, 'm7') || isDone(s, 'm7') ? 'Step behind the falls' : 'Look at the falls', () => { if (isOpen(s, 'm7') || isDone(s, 'm7')) { this.fade(() => { this.enter('hollow', [0, 4], Math.PI); this.tell('use', 'caveDoor'); this.shell.banner('The Hush', 'Behind Veil Falls'); this.save() }) } else this.shell.reading('Veil Falls', 'The water is louder than it should be, and lower. You cannot see how anyone would get past it.') })
    for (const q of QUIET_PLACES) if (near(q.x, q.z, Math.min(2.6, q.r)) && s.flags.awake) yield I('quiet', [q.x, q.z], 2.6, 'Sit and temper your hollow', () => this.sit(), 0.9)
    if (atStep(s, 's1', 0) && near(...S.crate, 2.2)) yield I('crate', S.crate, 2.2, 'Take the crate', () => { this.acting.play(this.hero, 'gather'); this.after(0.6, () => { this.gain({ crate: 1 }); this.snd.play('chest') }) }, 0.7)
    if (atStep(s, 'm4', 2) && near(121, 9, 2.6)) yield I('deadBell', [121, 9], 2.6, 'Pick up the humming thing', () => { this.acting.play(this.hero, 'gather'); this.after(0.6, () => { give(s, 'deadBell'); this.snd.bell(587, 0.18, 0.6); this.shell.reading('Mute bell', 'A child-sized chime. It hums until you touch it, and then it stops, as if caught. Inside the rim someone has scratched: "Lan, aged nine".'); this.tell('use', 'deadBell') }) }, 0.6)
    for (const c of ['shrineChest', 'grottoChest', 'overlookChest'] as const) if (!s.flags[c] && near(S[c][0], S[c][1], 2.2) && (c !== 'grottoChest' || s.flags.cracked)) yield I(c, S[c], 2.2, 'Open the chest', () => this.chest(c), 0.8)
    if (this.fx.insight > 0) for (const c of CACHES) if (!s.found.includes('cache:' + c.id) && near(c.x, c.z, 2.2)) yield I(c.id, [c.x, c.z], 2.2, 'Reach into the shimmer', () => { this.acting.play(this.hero, 'gather'); this.after(0.6, () => { s.found.push('cache:' + c.id); this.snd.play('chest'); this.gain(c.items, c.pearls) }) }, 0.8)
    for (const [i, b] of (['brazier1', 'brazier2', 'brazier3'] as const).entries()) if (!s.found.includes('brazier:' + (i + 1)) && near(S[b][0], S[b][1], 2)) yield I(b, S[b], 2, 'Look at the brazier', () => this.shell.toast(owned(s, 'emberthroat') ? 'Cold. Sound Emberthroat at it.' : 'Cold, and flint only skitters off it. It wants a different kind of fire.', 'info'))
    if (!s.flags.cracked && near(...S.crackedRock, 3)) yield I('cracked', S.crackedRock, 3, 'Look at the cracked rock', () => this.shell.toast(owned(s, 'stonevoice') ? 'It is hollow behind. Sound Stonevoice.' : 'It rings hollow. Something heavy and low might bring it down.', 'info'))
  }
  private gather(id: string, item: ItemId) {
    this.acting.play(this.hero, 'gather'); this.snd.play('gather')
    this.after(0.55, () => { const s = this.solo; if (this.picked(id)) return; s.gathered[id] = s.time; s.tally.gathered++; this.gain({ [item]: item === 'lotus' ? 1 : 1 + (Math.random() < 0.45 ? 1 : 0) }); this.refresh() })
  }
  private chest(c: 'shrineChest' | 'grottoChest' | 'overlookChest') {
    const s = this.solo, d = CHESTS[c]
    if (c === 'shrineChest' && s.found.filter((f) => f.startsWith('brazier:')).length < 3) { this.shell.toast('Three bronze tongues hold the lid. All three braziers must burn.', 'warn'); this.snd.play('no'); return }
    this.acting.play(this.hero, 'gather')
    this.after(0.5, () => { s.flags[c] = 1; this.snd.play('chest'); this.gain(d.items, d.pearls); this.shell.caption('', d.text, 5); this.tell('use', c); this.refresh() })
  }
  private ringStone(i: number) {
    const s = this.solo, t = STONE_TONES[i], [x, z] = CHIME_STONES[i], y = this.zone.height(x, z)
    this.acting.play(this.hero, 'ring'); this.snd.tone(t); this.fx.ring(x, y, z, 3, [1, 1.4, 1.2], 0.9); this.fx.flash(x, y + 1.3, z, 7, [0.9, 1.4, 1.2], 0.6)
    const L = this.scene.live['cs' + i]; L.glow = [0.5, 0.5, 0.4]
    if (STONE_ORDER[this.stoneRun.length] === i) { this.stoneRun.push(i); if (this.stoneRun.length === 4) this.after(0.9, () => { s.flags.caveOpen = 1; this.snd.play('door'); this.cam.kick(0.6); this.zone.solids.removeTag('caveDoor'); this.fx.dust(CAVE_DOOR.x, this.zone.height(CAVE_DOOR.x, CAVE_DOOR.z), CAVE_DOOR.z, 40, 3); this.refresh(); this.tell('use', 'caveSolved'); this.shell.toast('The bronze door sinks into the floor.', 'good') }) }
    else { this.stoneRun = STONE_ORDER[0] === i ? [i] : []; this.after(0.35, () => { this.snd.play('no'); this.shell.toast('The stones fall quiet. Each tone feeds the next.', 'info'); for (let k = 0; k < 4; k++) if (!this.stoneRun.includes(k)) this.scene.live['cs' + k].glow = undefined }) }
  }

  // ---- Combat glue ---------------------------------------------------------------------------------
  private aim(range: number, half: number): Foe | null {
    if (this.lock !== null) return this.sim.foes.get(this.lock) ?? null
    let best: Foe | null = null, bs = 1e9; const dir = this.input.mx || this.input.mz ? this.wish() : this.cam.yaw
    for (const f of this.sim.foes.values()) { if (f.state === 'dead') continue; const d = dist2(f.x, f.z, this.m.x, this.m.z); if (d > range) continue; const a = Math.abs(wrapAngle(Math.atan2(f.x - this.m.x, f.z - this.m.z) - dir)); if (a > half && d > 2.2) continue; const k = d + a * 3; if (k < bs) { bs = k; best = f } }
    return best
  }
  /** World heading of the movement keys. */
  private wish() { const y = this.cam.yaw, { mx, mz } = this.input; return Math.atan2(Math.sin(y) * mz - Math.cos(y) * mx, Math.cos(y) * mz + Math.sin(y) * mx) }
  private strike() {
    const t = this.aim(4.6, 1.5); if (t) this.m.yaw = Math.atan2(t.x - this.m.x, t.z - this.m.z); else if (this.input.mx || this.input.mz) this.m.yaw = this.wish()
    this.me.yaw = this.m.yaw; this.armedT = 5
    if (this.remote) { if (this.dry(() => this.sim.strike(this.me))) { this.sim.events.push({ e: 'swing', who: this.me.id, n: this.me.combo, beat: false }); this.remote.act({ k: 'strike', yaw: this.m.yaw }) } return }
    if (this.sim.strike(this.me)) this.posts('strike')
  }
  /** Runs an action against an empty field. In co-op the server decides what it hits. */
  private dry<T>(f: () => T): T {
    const S = this.sim, keep = [S.foes, S.shots, S.fields, S.events] as const; S.foes = new Map(); S.shots = []; S.fields = []; S.events = []
    try { return f() } finally { [S.foes, S.shots, S.fields, S.events] = keep }
  }
  sound(slot: number) {
    const id = this.s.worn[slot]
    if (!this.s.flags.awake) { this.shell.toast('Your hollow is still shut. The rite comes first.', 'warn'); return }
    if (!id) { this.shell.toast('No chime is worn there.', 'warn'); return }
    const o = owned(this.s, id)!, d = CHIMES[id], bolt = d.effect.type === 'bolt', t = this.aim(bolt || d.effect.type === 'line' ? 22 : 8, bolt ? 0.28 : 0.9)
    let dir = d.effect.type === 'step' ? (this.input.mx || this.input.mz ? this.wish() : this.m.yaw) : this.cam.yaw, pitch = 0
    if (d.effect.type !== 'step' && t) dir = Math.atan2(t.x - this.m.x, t.z - this.m.z); else if (d.effect.type === 'cone' && (this.input.mx || this.input.mz)) dir = this.wish()
    if (bolt) { const e = this.cam.view; pitch = t ? Math.atan2(t.y + FOES[t.kind].h * 0.55 - this.m.y - 1.25, Math.max(1, dist2(t.x, t.z, this.m.x, this.m.z))) : clamp(-this.cam.pitch + 0.16, -0.6, 0.9); if (!t && e) dir = this.cam.yaw }
    this.armedT = 5
    if (this.remote) {
      const g: Fighter = { ...this.me, cds: { ...this.me.cds } }, why = this.dry(() => this.sim.sound(g, id, o.level, o.satiety, dir, pitch))
      if (why) { this.shell.toast(why, 'warn'); this.snd.play('no') } else if (why === null) { Object.assign(this.me, g); this.m.yaw = dir; this.remote.act({ k: 'chime', slot, dir, pitch }) }
      return
    }
    const why = this.sim.sound(this.me, id, o.level, o.satiety, dir, pitch)
    if (why) { this.shell.toast(why, 'warn'); this.snd.play('no') }
    else if (why === null) { o.satiety = Math.max(0, o.satiety - HUNGER_USE); this.m.yaw = dir }
  }
  private posts(how: 'strike' | ChimeId) {
    if (this.zone.id !== 'mountain') return
    for (const k of ['drillA', 'drillB', 'drillC'] as const) {
      const [x, z] = SPOTS[k], d = dist2(x, z, this.m.x, this.m.z), a = Math.abs(wrapAngle(Math.atan2(x - this.m.x, z - this.m.z) - this.m.yaw))
      if (d < (how === 'strike' ? 2.7 : 7) && a < 1.2) { this.after(how === 'strike' ? 0.1 : 0.2, () => { this.snd.play('post'); this.fx.spray(8, x, this.zone.height(x, z) + 1.2, z, 3, [1.6, 1.0, 0.5]); const it = this.scene.live[k]; if (it) this.wobble.set(k, 0.5) }); if (how === 'strike') { this.tell('hit', 'post'); this.sim.fighters.get(this.me.id)!.breath = Math.min(this.me.maxBreath, this.me.breath + 1) } else this.tell('sound', how); return }
    }
  }
  private wobble = new Map<string, number>()
  private onEvent(e: SimEvent) {
    this.fx.event(e, this.sim, this.me.id); const mine = 'who' in e && e.who === this.me.id
    if (e.e === 'swing') { const o = mine ? null : this.others.get(e.who); const a = ('strike' + e.n) as Act; if (mine) this.acting.play(this.hero, a); else if (o) o.act.play(o.p, a) }
    else if (e.e === 'chime') { const f = CHIMES[e.chime].effect.type, a: Act = f === 'slam' ? 'slam' : f === 'shell' || f === 'reveal' || f === 'pool' ? 'brace' : 'cast'; if (mine) { if (f !== 'step') this.acting.play(this.hero, a) } else { const o = this.others.get(e.who); if (o) o.act.play(o.p, a) } if (mine && !this.remote) { this.posts(e.chime); if (e.chime === 'stonevoice') this.crack() ; if (e.harmony) this.solo.tally.harmonies++ } }
    else if (e.e === 'hit') { this.flash.set(e.foe, 0.16) }
    else if (e.e === 'hurt') {
      if (mine) { if (e.how === 'hit' && e.dmg > 4) { this.acting.play(this.hero, 'hit'); this.hurtFx = Math.min(1, this.hurtFx + e.dmg * 0.02) } if (e.how === 'parry' && !this.remote) { this.solo.tally.parries++ } this.armedT = 5; if (this.sitting) this.rise(); if (e.how === 'hit') this.shell.hint('guard') }
      else { const o = this.others.get(e.who); if (o && e.how === 'hit') o.act.play(o.p, 'hit') }
    }
    else if (e.e === 'burst' && e.look === 'ember' && !this.remote) this.brazier(e.x, e.z, 2.1)
    else if (e.e === 'aggro') { const f = this.sim.foes.get(e.foe); if (f) this.cc(`${FOES[f.kind].name} ${f.kind === 'bristleback' ? 'grunts' : f.kind === 'stalker' ? 'squawks' : f.kind === 'veilcat' ? 'hisses' : 'tolls'}`, f.x, f.z); this.shell.hint('fight'); if (this.sitting) this.rise() }
    else if (e.e === 'down' && mine) { this.lock = null; if (this.mode === 'talk') this.leaveTalk(); this.mode = 'fallen'; this.snd.play('fall'); if (!this.remote) this.after(1.6, () => this.shell.fallen()) }
    else if (e.e === 'die') { if (this.lock === e.foe) this.lock = null; if (!this.remote) this.killed(e.kind, e.den) }
  }
  /** Written sounds, for players who want them. */
  private cc(what: string, x?: number, z?: number) {
    if (!this.set.captions) return
    const a = x === undefined ? 0 : wrapAngle(Math.atan2(x - this.m.x, z! - this.m.z) - this.cam.yaw), side = x === undefined ? '' : Math.abs(a) < 0.7 ? ' ahead' : Math.abs(a) > 2.4 ? ' behind you' : a < 0 ? ' to your right' : ' to your left'
    this.shell.toast(`[${what}${side}]`, 'info')
  }
  private wasRain = false
  private killed(kind: Foe['kind'], den: string) {
    const s = this.solo, d = FOES[kind], items: Partial<Record<ItemId, number>> = {}
    if (den) s.gathered['den:' + den] = s.time
    for (const q of d.drops) if (Math.random() < q.p) items[q.id] = 1
    s.tally.foes++
    if (kind === 'hushwarden') { s.flags.wardenDead = 1; this.shell.banner('The Hushwarden is quiet', 'Shen of Hanlu, sixty years on watch') }
    this.gain(items, d.pearls[0] + Math.floor(Math.random() * (d.pearls[1] - d.pearls[0] + 1))); this.tell('kill', kind); this.refresh()
  }
  private brazier(x: number, z: number, r: number) {
    if (this.zone.id !== 'mountain') return
    for (const [i, k] of (['brazier1', 'brazier2', 'brazier3'] as const).entries()) { const id = 'brazier:' + (i + 1), [bx, bz] = SPOTS[k]; if (dist2(x, z, bx, bz) < r && !this.solo.found.includes(id)) { this.solo.found.push(id); this.snd.play('light'); this.fx.flash(bx, this.zone.height(bx, bz) + 1.5, bz, 12, [2.6, 1.2, 0.3], 1); const n = this.solo.found.filter((f) => f.startsWith('brazier:')).length; this.shell.toast(n < 3 ? `${n} of 3 braziers burning.` : 'All three braziers burn. Something in the shrine unlocks.', 'good'); this.news(settle(this.solo)) } }
  }
  private crack() {
    const [x, z] = SPOTS.crackedRock; if (this.zone.id !== 'mountain' || this.solo.flags.cracked || dist2(x, z, this.m.x, this.m.z) > 6.5) return
    this.solo.flags.cracked = 1; this.snd.play('crack'); this.cam.kick(0.7); this.fx.dust(x, this.zone.height(x, z), z, 50, 3.5); this.zone.solids.removeTag('cracked'); this.refresh(); this.shell.toast('The rock comes down. There is a room behind it.', 'good')
  }
  private dens() {
    if (this.zone.id === 'hollow') {
      if (this.solo.flags.caveOpen && !this.solo.flags.wardenDead && !this.boss && this.m.z < -46) { this.boss = this.sim.spawn('hushwarden', 2, -68); this.boss.yaw = 0; this.shell.banner('The Hushwarden', 'It would like you to leave'); this.snd.play('toll'); this.cc('A cracked bell tolls', 2, -68); this.shell.hint('boss') }
      return
    }
    if (this.zone.id !== 'mountain') return
    const s = this.solo, night = hourOf(s) >= 19 || hourOf(s) < 5.5
    for (const d of DENS) {
      const dist = dist2(d.x, d.z, this.m.x, this.m.z), here = [...this.sim.foes.values()].find((f) => f.den === d.id)
      if (here) { if (dist > 95 && here.state === 'idle') { this.sim.foes.delete(here.id); this.foes.delete(here.id) } continue }
      const died = s.gathered['den:' + d.id]
      if (dist < 70 && dist > 24 && (!d.night || night) && (died === undefined || s.time - died > 7)) this.sim.spawn(d.kind, d.x, d.z, d.id)
    }
  }

  // ---- Frame ---------------------------------------------------------------------------------------
  update(dt: number) {
    this.clock += dt; const I = this.input, live = this.mode === 'play' && !this.paused && this.fadeTo === 0
    I.live = live && !this.cine; I.poll(dt)
    this.fadeV = clamp(this.fadeV + Math.sign(this.fadeTo - this.fadeV) * dt * 2.6, 0, 1)
    if (this.fadeTo === 1 && this.fadeV >= 1) { const f = this.fadeDo; this.fadeDo = null; this.fadeTo = 0; f?.() }
    if (this.paused && !this.remote) { this.air(dt); this.render(0); I.endFrame(); return }
    if (this.fx.stop > 0 && !this.remote) { this.fx.stop -= dt; dt *= 0.06 }
    this.later = this.later.filter((l) => { if ((l.t -= dt) > 0) return true; l.f(); return false })
    if (this.cine) { const c = this.cine; c.t += dt; while (c.steps.length && c.steps[0][0] <= c.t) c.steps.shift()![1](); if (!c.steps.length && this.cine === c) { this.cine = null; this.finishCine(c.end) } }
    const s = this.s
    if (live) this.controls()
    this.walk(dt, live)
    if (this.mode === 'title') this.titleCam()
    // World time runs while you walk, quicker while you sit.
    if (!this.remote && (live || this.mode === 'sit') && this.mode !== 'title') { const h = (dt / HOUR) * (this.mode === 'sit' ? 10 : 1); s.time += h; hunger(s, h); s.played += dt; const n = Math.floor((s.time - 5) / 24); if (n !== this.day) { this.day = n; this.refresh() } }
    if (this.sitting) this.meditate(dt)
    if (!this.remote) { if ((this.walkT -= dt) < 0) { this.walkT = 0.5; if (this.mode !== 'title') { this.dens(); this.places() } } this.sim.update(dt); s.hp = this.me.hp; s.breath = this.me.breath }
    else this.remote.tick(this, dt)
    const ev = this.sim.events; this.sim.events = []; for (const e of ev) this.onEvent(e)
    if (!this.remote) for (const q of this.sim.shots) if (q.look === 'ember') this.brazier(q.x, q.z, 1.2)
    this.people?.update(dt, this.solo, this.m, (v) => { if (this.mode === 'play' && !this.inCombat) { const b = BARKS[v.id]?.find((q) => !q.if || q.if(this.solo)); if (b) this.shell.bark(v, b.say[Math.floor(Math.random() * b.say.length)]) } })
    this.figures(dt); this.pickPrompt(live); this.ambient(dt)
    this.hurtFx = Math.max(0, this.hurtFx - dt * 1.6)
    if (!this.remote && live && (this.saveT += dt) > 60 && !this.inCombat && this.m.grounded) { const r = this.save(); if (!r.ok) { this.saveT = 0; this.shell.toast(r.why, 'warn') } }
    this.mood(); this.air(dt); this.render(dt); I.endFrame()
  }
  private day = -1
  private controls() {
    const I = this.input, f = this.me
    if (I.take('strike')) this.strike()
    const g = I.held.has('guard'); if (g !== f.guard && !f.down) { this.sim.guard(f, g); if (g) this.armedT = 5; this.remote?.act({ k: 'guard', on: g }) }
    if (I.take('dodge')) { const w = I.mx || I.mz ? this.wish() : null, dx = w === null ? 0 : Math.sin(w), dz = w === null ? 0 : Math.cos(w); f.yaw = this.m.yaw; if (this.sim.dodge(f, dx, dz)) { this.acting.play(this.hero, 'roll'); this.spin = 0.0001; this.snd.play('dodge'); this.fx.dust(this.m.x, this.m.y, this.m.z, 5, 1.2); const p = f.push!; this.m.yaw = Math.atan2(p.x, p.z); this.remote?.act({ k: 'dodge', dx, dz }) } }
    for (let i = 0; i < 4; i++) if (I.take(('c' + (i + 1)) as 'c1')) this.sound(i)
    if (I.take('lock')) { if (this.lock !== null) this.lock = null; else { const t = this.aim(22, 1.2); if (t) this.lock = t.id; else this.cam.yaw = this.m.yaw } }
    if (I.take('eat')) this.quickEat()
    const p = this.prompt; if (I.take('use') && p) { if (p.id !== 'revive') p.run() }
    if (p?.id === 'revive' && this.remote) { if (I.held.has('use')) this.remote.act({ k: 'revive', on: true }) }
  }
  /** Q eats or drinks whatever helps most. */
  quickEat() {
    const s = this.s, miss = maxHp(s) - s.hp
    const id: ItemId | null = miss > 60 && count(s, 'salve') ? 'salve' : miss > 5 && count(s, 'riceCake') ? 'riceCake' : miss > 5 && count(s, 'salve') ? 'salve' : maxBreath(s) - s.breath > 8 && count(s, 'tea') ? 'tea' : null
    if (!id) { this.shell.toast(miss > 5 ? 'No food or salve left.' : 'Nothing to mend.', 'warn'); return }
    const r = this.op({ op: 'use', item: id }); if (r.ok) { if (r.value) this.shell.toast(r.value, 'good') } else this.shell.toast(r.why, 'warn')
  }
  private walk(dt: number, live: boolean) {
    const I = this.input, f = this.me, m = this.m, y = this.cam.yaw, reed = this.s.worn.includes('reedstep')
    const t = this.lock !== null ? this.sim.foes.get(this.lock) : undefined; if (this.lock !== null && (!t || t.state === 'dead' || dist2(t.x, t.z, m.x, m.z) > 30)) this.lock = null
    let mx = 0, mz = 0; if (live) { mx = Math.sin(y) * I.mz - Math.cos(y) * I.mx; mz = Math.cos(y) * I.mz + Math.sin(y) * I.mx }
    const busy = f.busy > 0.1 || (this.acting.busy && ['gather', 'ring', 'slam', 'brace'].includes(this.hero.s.act ?? '')), sprint = live && I.sprint && !f.guard && f.stamina > 3
    if (sprint && this.inCombat && (mx || mz)) f.stamina = Math.max(0, f.stamina - 34 * dt)
    const swing = f.strikeCd > 0.16, face = f.guard || (t && (f.strikeCd > 0 || I.held.has('guard'))) ? (t ? Math.atan2(t.x - m.x, t.z - m.z) : y) : null
    move(m, { mx, mz, sprint, jump: live && I.take('jump'), guard: f.guard, push: f.push, face, speedMul: swing || busy ? 0.32 : reed && sprint ? 1.16 : 1, jumpMul: reed ? 1.14 : 1, locked: !live && this.mode !== 'fallen' ? true : f.down }, this.zone, dt)
    f.x = m.x; f.y = m.y; f.z = m.z; if (!f.busy) f.yaw = m.yaw; f.airborne = !m.grounded
    if (m.jumped) { m.jumped = false; this.snd.play('jump') }
    if (m.landed > 0) {
      const v = m.landed; m.landed = 0
      if (v > 4) { this.snd.play(m.wade > 0.1 ? 'step' : 'land', Math.min(1, v / 14), 0, 3); if (m.wade > 0.1) this.fx.splash(m.x, m.y + m.wade, m.z, 14); else this.fx.dust(m.x, m.y, m.z, 4 + v * 0.4, 0.6 + v * 0.06); if (!this.acting.busy && v > 7) this.acting.play(this.hero, 'land') }
      if (v > 17.5 && !this.remote) { const d = Math.round((v - 17) * 7); this.me.iframe = 0; this.sim.hurt(this.me, d, m.x, m.z, null, 0); this.cam.kick(0.5) }
    }
    if (m.y < -20 && !this.remote) this.recover()
    const target = t ? { x: t.x, y: t.y + 1, z: t.z } : null, sp = Math.hypot(m.vx, m.vz)
    this.cam.fov = this.set.fov; this.cam.shakeAmount = this.set.shake
    const k = this.set.sens * (this.set.invert ? -1 : 1)
    this.cam.update(dt, { x: m.x, y: m.y, z: m.z, speed: sp, sprint, sitting: this.mode === 'sit' }, { x: I.lookX * this.set.sens, y: I.lookY * k, zoom: I.zoom }, this.zone, live ? target : null, this.inCombat)
  }
  private surface(x: number, z: number, y: number, wade: number): number {
    if (wade > 0.08) return 3
    if (this.zone.id !== 'mountain') return 1
    if (y - this.zone.height(x, z) > 0.25) return Math.abs(x - BRIDGE.x) < BRIDGE.len / 2 + 1 && Math.abs(z - BRIDGE.z) < 4 ? 2 : 1
    return YARD.some(([i, r]) => dist2(FLATS[i].x, FLATS[i].z, x, z) < r) || pathAt(x, z) > 0.6 && y > 27 ? 1 : 0
  }
  private figures(dt: number) {
    const h = this.hero, m = this.m, f = this.me, sp = Math.hypot(m.vx, m.vz); this.armedT -= dt
    const c = h.s; c.speed = sp; c.grounded = m.grounded; c.vy = m.vy; c.wade = m.wade; c.armed = this.armedT > 0 || this.inCombat; c.guard = f.guard; c.down = f.down; c.idle = this.mode === 'sit' ? 'meditate' : 'stand'; c.talk = false
    const near = this.prompt && (this.talk || !c.armed) ? wrapAngle(Math.atan2(this.prompt.x - m.x, this.prompt.z - m.z) - m.yaw) : 0
    c.look += ((Math.abs(near) < 1.5 ? near * 0.8 : 0) - c.look) * Math.min(1, dt * 5)
    this.acting.tick(h, dt)
    if (this.spin > 0) { this.spin += dt / 0.36; if (this.spin >= 1) this.spin = 0 }
    h.update(m.x, m.y, m.z, m.yaw, dt, this.spin > 0 ? this.spin * 6.283 : 0)
    if (h.motion.step) { h.motion.step = 0; if (m.grounded && this.mode !== 'title') { const a = this.surface(m.x, m.z, m.y, m.wade); this.snd.play('step', f.guard ? 0.4 : 0.55 + sp * 0.07, 0, a); if (a === 3) this.fx.splash(m.x, m.y + m.wade, m.z, 5); else if (a === 0 && sp > 4) this.fx.dust(m.x, m.y, m.z, 2, 0.6) } }
    h.item.ghost = this.cam.close ? 0.85 : f.iframe > 0.34 ? 0.35 : 0
    for (const [id, g] of this.sim.fighters) {
      if (id === f.id) continue
      let o = this.others.get(id); if (!o) { const r = this.remote?.names.get(id)?.robe ?? 'plain'; o = { p: new Person(this.R, 'hero', heroLook(r), id + 3, { tool: 'staff' }), act: new Acting(), step: 0 }; this.others.set(id, o) }
      const v = g as Fighter & { speed?: number; armed?: boolean }; o.p.s.speed = v.speed ?? 0; o.p.s.grounded = !g.airborne; o.p.s.vy = g.airborne ? 2 : 0; o.p.s.guard = g.guard; o.p.s.down = g.down; o.p.s.armed = v.armed ?? true; o.act.tick(o.p, dt); o.p.update(g.x, g.y, g.z, g.yaw, dt); if (o.p.motion.step) { o.p.motion.step = 0; this.snd.play('step', 0.35 * Math.max(0, 1 - dist2(g.x, g.z, m.x, m.z) / 25), 0, 1) }
    }
    for (const id of this.others.keys()) if (!this.sim.fighters.has(id)) this.others.delete(id)
    this.boss = null
    for (const e of this.sim.foes.values()) {
      let k = this.foes.get(e.id); if (!k) this.foes.set(e.id, (k = new Creature(this.R, e.kind, e.id)))
      if (e.kind === 'hushwarden' && e.state !== 'dead') this.boss = e
      const fl = Math.max(0, (this.flash.get(e.id) ?? 0) - dt); this.flash.set(e.id, fl)
      if (dist2(e.x, e.z, m.x, m.z) < 90) k.update(e, dt, fl / 0.16)
    }
    for (const id of this.foes.keys()) if (!this.sim.foes.has(id)) { this.foes.delete(id); this.flash.delete(id) }
    for (const [k, v] of this.wobble) { const it = this.scene.live[k]; const n = v - dt; if (it) trs(it.model, it.x, it.y, it.z, 0, Math.sin(this.clock * 42) * Math.max(0, n) * 0.16, Math.cos(this.clock * 37) * Math.max(0, n) * 0.1); if (n <= 0) this.wobble.delete(k); else this.wobble.set(k, n) }
  }
  private pickPrompt(live: boolean) {
    if (!live || this.me.down) { if (this.mode !== 'talk') this.prompt = null; return }
    let best: Interact | null = null, bs = 1e9
    for (const i of this.around()) { const d = dist2(i.x, i.z, this.m.x, this.m.z), a = Math.abs(wrapAngle(Math.atan2(i.x - this.m.x, i.z - this.m.z) - this.m.yaw)), k = d + (d > 0.8 ? a * 0.7 : 0); if (k < bs) { bs = k; best = i } }
    if (best && this.inCombat && best.id !== 'revive' && !best.id.startsWith('cs')) best = null
    this.prompt = best
  }
  private places() {
    const s = this.solo; if (this.zone.id !== 'mountain') return
    const p = LANDMARKS.find((l) => dist2(l.x, l.z, this.m.x, this.m.z) < l.r)
    if (p && p.id !== this.place) {
      this.place = p.id; const first = !s.found.includes('place:' + p.id); if (first) s.found.push('place:' + p.id)
      if (this.mode === 'play') this.shell.banner(p.name, first ? 'Discovered' : ''); this.dirty++
    } else if (!p) this.place = ''
    if (p) this.tell('reach', p.id)
    if (hourOf(s) > 19) this.shell.hint('night'); if (this.s.chimes.some((c) => c.satiety < 25)) this.shell.hint('hungry'); if (isOpen(s, 'm2') && s.quests.m2!.step === 1) this.shell.hint('gather'); if (isOpen(s, 'm2') && s.quests.m2!.step === 2) this.shell.hint('feed'); if (atStep(s, 'm3', 2)) this.shell.hint('chime'); if (isOpen(s, 'm6')) this.shell.hint('temper')
  }
  private meditate(dt: number) {
    const q = this.sitting!, s = this.solo, was = s.breath; this.me.breath = s.breath
    const r = temper(s, dt, q.k); if (r.ok) { q.gain += r.value; q.note = '' } else q.note = r.why
    this.me.breath += s.breath - was
    if (Math.random() < dt * 16) { const a = Math.random() * 6.28; this.fx.add({ x: this.m.x + Math.cos(a) * 1.6, y: this.m.y + 0.2 + Math.random() * 1.4, z: this.m.z + Math.sin(a) * 1.6, vx: -Math.cos(a) * 1.1, vz: -Math.sin(a) * 1.1, r: 0.6, gr: 1.5, b: 1.3, a: r.ok ? 0.8 : 0.2, s0: 0.05, s1: 0.015, max: 1.3, drag: 0 }) }
    if (this.inCombat) this.rise()
    if (Math.floor(this.clock / 5) !== Math.floor((this.clock - dt) / 5)) this.snd.play('breath', 0.7)
  }
  /** Where the tracked quest wants you, in the current zone. */
  goal(): { x: number; y: number; z: number } | null {
    if (this.remote || this.mode === 'title') return null
    const s = this.solo, id = this.track ?? QUEST_IDS.find((q) => isOpen(s, q) && questDef(q).kind === 'main') ?? null, st = id && stepOf(s, id); if (!st || st.hidden) return null
    const inCave = ['caveSolved', 'hushwarden', 'clapper'].includes(st.target)
    let p: readonly [number, number] | null = st.at ?? null
    if (this.zone.id === 'hollow') p = !inCave ? [0, 7] : st.target === 'caveSolved' ? [0, -27] : [2, -72]
    else if (inCave) p = SPOTS.caveDoor
    else if (st.type === 'talk') { const v = this.people?.get(st.target as NpcId); if (v) return { x: v.x, y: v.y + 2.1, z: v.z } }
    else if (st.type === 'have' && st.target === 'dewgrass') { const n = this.nearestNode('dewgrass'); if (n) p = n } else if (st.type === 'have' && this.nearestNode(st.target as ItemId)) p = this.nearestNode(st.target as ItemId)
    return p ? { x: p[0], y: this.zone.height(p[0], p[1]) + 1.8, z: p[1] } : null
  }
  private nearestNode(item: ItemId): P2 | null { let b: P2 | null = null, bd = 1e9; for (const n of NODES) if (n.item === item && !this.picked(n.id)) { const d = dist2(n.x, n.z, this.m.x, this.m.z); if (d < bd) { bd = d; b = [n.x, n.z] } } return b }

  private ambient(dt: number) {
    const s = this.solo, R = Math.random, { x, z } = this.m, H = this.zone.height, near = (a: number, b: number, r: number) => dist2(a, b, x, z) < r
    if (this.zone.id !== 'mountain') return
    if (near(-25, 20, 70)) { const h = hourOf(s); if (h > 6 && h < 20) { if (R() < dt * 5) this.fx.smoke(-27.5, 26.6, 19); if (R() < dt * 18) this.fx.flame(-24.6, H(-24.6, 20) + 1.05, 20.2, 0.7) } const v = this.people?.get('tuo'); if (v && v.idle === 'hammer' && !v.path.length && (this.shotT -= dt) < 0) { this.shotT = 0.95; const d = dist2(v.x, v.z, x, z); if (d < 30 && !v.talking) { this.snd.play('hammer', 0.5 * (1 - d / 30) ** 1.5); this.fx.spray(5, -21.4, H(-21.4, 21.6) + 1.0, 21.6, 2.4, [3, 1.5, 0.4]) } } }
    if (near(POOL.x, POOL.z, 70) && R() < dt * 14) this.fx.mist(FALLS.x + 3 + R() * 8, POOL.y + 0.5 + R() * 3, FALLS.z + 5 + R() * 9, 2.6, 0.12)
    for (let i = 1; i < 4; i++) if (s.found.includes('brazier:' + i)) { const [bx, bz] = SPOTS[('brazier' + i) as 'brazier1']; if (near(bx, bz, 60)) { if (R() < dt * 26) this.fx.flame(bx, H(bx, bz) + 1.25, bz, 1.2); this.fx.lights.push({ x: bx, y: H(bx, bz) + 1.8, z: bz, r: 11, c: [2.2 + R() * 0.3, 0.95, 0.25] }) } }
    if (s.flags.unrung) for (let i = 0; i < 9; i++) { const a = 0.6 + i * 0.24, bx = Math.sin(a) * 47, bz = 4 + Math.cos(a) * 47; if (near(bx, bz, 60) && R() < dt * 18) this.fx.flame(bx, H(bx, bz) + 0.3, bz, 1.5) }
    if (this.fx.insight > 0) for (const c of CACHES) if (!s.found.includes('cache:' + c.id) && near(c.x, c.z, 40) && R() < dt * 30) this.fx.add({ x: c.x + (R() - 0.5) * 1.2, y: H(c.x, c.z) + R() * 1.6, z: c.z + (R() - 0.5) * 1.2, vy: 0.4, r: 0.6, gr: 0.9, b: 2, a: 1, s0: 0.07, s1: 0.01, max: 1 })
    const w = this.zone.water?.(x, z) ?? -99; if (this.m.wade > 0.1 && Math.hypot(this.m.vx, this.m.vz) > 1 && R() < dt * 5) this.fx.ring(x, w, z, 1, [0.25, 0.36, 0.4], 0.8, { h: 0.4 })
  }
  private mood() {
    if (this.mode === 'title') return
    const s = this.solo, h = hourOf(s), hush = this.me.muted, m: Mood = hush ? 'still' : this.boss && this.boss.target ? 'boss' : this.inCombat ? 'combat' : this.zone.id === 'hollow' ? 'cave' : this.zone.id === 'stair' ? 'stair' : h >= 19 || h < 5.5 ? 'night' : 'day'
    this.snd.setMood(m)
  }
  private air(dt: number) {
    const s = this.solo, { x, z, y } = this.m, h = hourOf(s), out = this.zone.id === 'mountain', night = h >= 19 || h < 5.5
    let d = Math.max(0, dist2(x, z, LAKE.x, LAKE.z) - LAKE.r) * 1.3; for (let i = 0; i < STREAM.length - 1; i++) { const [a, b] = STREAM[i], [c, e] = STREAM[i + 1], t = clamp(((x - a) * (c - a) + (z - b) * (e - b)) / ((c - a) ** 2 + (e - b) ** 2), 0, 1); d = Math.min(d, dist2(x, z, a + (c - a) * t, b + (e - b) * t)) }
    const falls = Math.max(0, 1 - dist2(x, z, FALLS.x, FALLS.z) / 80) ** 2 * 1.5, rain = out ? rainAt(s.time) : 0
    if (out && this.mode === 'play' && (rain > 0.35) !== this.wasRain) { this.wasRain = rain > 0.35; this.cc(this.wasRain ? 'Rain begins to fall' : 'The rain stops') }
    const a: Air = out ? { wind: 0.3 + smooth(24, 50, y) * 0.6 + rain * 0.2, water: Math.max(falls, Math.max(0, 1 - d / 32) ** 2 * 0.55), rain, cave: 0, night: night ? 1 - rain : 0, birds: night ? 0 : (1 - rain) * 0.9, fire: Math.max(0, 1 - dist2(x, z, -25, 20) / 22) } : this.zone.id === 'hollow' ? { wind: 0.05, water: Math.max(0, 0.6 + z * 0.02), rain: 0, cave: 1, night: 0, birds: 0, fire: 0.1 } : { wind: 0.4, water: 0.35, rain: 0, cave: 0.5, night: 0, birds: 0, fire: 0 }
    if (this.me.muted) for (const k of Object.keys(a) as (keyof Air)[]) a[k] *= 0.05
    this.snd.update(dt, a)
  }
  private titleCam() { const t = this.clock * 0.022 + 0.75; this.cam.shot = { eye: [Math.sin(t) * 41, 33 + Math.sin(t * 2) * 2.5, 2 + Math.cos(t) * 41], at: [0, 25.5, -9], fov: 0.82, ease: 1000 } }

  private render(dt: number) {
    const s = this.solo, id = this.zone.id, env = envAt(this.remote ? 12 : s.time, id, this.clock, s.flags.rung ? 0.4 : s.flags.unrung ? 1.3 : 1), V = this.cam.view, x = V.eye[0], z = V.eye[2]
    if (id === 'mountain') env.fireflies = env.night * (1 - env.rain)
    this.fx.update(dt, this.clock, V.eye, this.sim)
    const ex = this.extra; ex.length = 0
    if (this.mode !== 'title') ex.push(this.hero.item)
    if (this.people) for (const v of this.people.list) if (dist2(v.x, v.z, x, z) < 110) ex.push(v.p.item)
    for (const o of this.others.values()) ex.push(o.p.item)
    for (const c of this.foes.values()) if ((c.item.ghost ?? 0) < 0.99) ex.push(c.item)
    const lamps: Light[] = [...this.fx.lights], nk = id === 'mountain' ? smooth(0.12, 0.75, env.night) : 1
    if (nk > 0.02) for (const l of [...this.scene.lamps].sort((a, b) => dist2(a.x, a.z, this.m.x, this.m.z) - dist2(b.x, b.z, this.m.x, this.m.z)).slice(0, 12)) { const fl = nk * (0.92 + 0.08 * Math.sin(this.clock * 9 + l.x * 7) * Math.sin(this.clock * 5.3 + l.z)); lamps.push({ ...l, c: [l.c[0] * fl, l.c[1] * fl, l.c[2] * fl] }) }
    const g = this.goal(), D = this.fx.decals; if (g && this.mode === 'play' && dist2(g.x, g.z, this.m.x, this.m.z) < 45 && !this.inCombat) D.push({ kind: 5, x: g.x, y: g.y - 1.8, z: g.z, r: 1.3, h: 1.6, rot: this.clock * 0.4, t: 0.55, extra: 0, c: [1.4, 0.95, 0.35], a: 0.8 })
    if (this.lock !== null) { const f = this.sim.foes.get(this.lock); if (f) D.push({ kind: 5, x: f.x, y: f.y, z: f.z, r: FOES[f.kind].r + 0.7, h: 1.4, rot: -this.clock, t: 1, extra: 0, c: [1.8, 0.45, 0.2], a: 1 }) }
    this.R.frame(V, env, this.clock, [...this.drawn, ...ex], this.scene.batches, this.scene.water, this.fx.buf, this.fx.n, D, lamps, { hurt: Math.max(this.hurtFx, this.me.down ? 0.8 : this.me.hp < this.me.maxHp * 0.25 && this.mode !== 'title' ? 0.35 + 0.15 * Math.sin(this.clock * 4) : 0), hush: this.me.muted ? 1 : 0, fade: this.fadeV, insight: Math.min(1, this.fx.insight) })
  }
}
