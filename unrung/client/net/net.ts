import type { ChimeId } from '../../shared/data/chimes.ts'
import { lerp, wrapAngle } from '../../shared/math.ts'
import { PROTOCOL } from '../../shared/net/protocol.ts'
import type { ClientMsg, PartyView, Person, ServerMsg, Snap, TradeView } from '../../shared/net/protocol.ts'
import type { Op } from '../../shared/rules/ops.ts'
import type { GameState } from '../../shared/rules/state.ts'
import { newGame } from '../../shared/rules/state.ts'
import type { Fighter, Foe } from '../../shared/sim/combat.ts'
import { newFighter } from '../../shared/sim/combat.ts'
import type { Mover } from '../../shared/sim/mover.ts'
import type { Game, Remote } from '../game/game.ts'
import { store } from '../game/store.ts'

export interface ChatLine { to: 'hall' | 'party'; from: string; id: number; text: string; at: number }
/** How far behind live the others are shown, so movement stays smooth between snapshots. */
const DELAY = 0.13

/** The connection to a co-op server, and everything it has told us. */
export class Net implements Remote {
  status: 'off' | 'connecting' | 'on' | 'lost' = 'off'
  why = ''
  me: Person | null = null; code = ''
  state: GameState = newGame()
  names = new Map<number, { name: string; robe: string }>()
  friends: Person[] = []; asks: Person[] = []; invites: { code: string; from: Person }[] = []; online = 0
  party: PartyView | null = null; trade: TradeView | null = null
  chat: ChatLine[] = []; muted = new Set<number>()
  ping = 0; stage = 0; left = 0; running = false; revive = new Map<number, number>()
  onChange: () => void = () => {}
  onNote: (text: string, bad: boolean) => void = () => {}
  onRun: (you: [number, number, number]) => void = () => {}
  onOver: (won: boolean, lines: string[]) => void = () => {}
  onChat: (c: ChatLine) => void = () => {}
  private ws: WebSocket | null = null; private want = false; private tries = 0; private timer = 0; private pingT = 0; private n = 0
  private snaps: { at: number; s: Snap }[] = []; private moveT = 0; private pullTo: [number, number, number] | null = null; private wantUrl = ''
  get id() { return this.me?.id ?? 0 }

  /** The page's own server when it has one. */
  static defaultUrl(): string { const saved = store.get('unrung.server'); if (saved) return saved; return /^https?:$/.test(location.protocol) ? `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws` : '' }
  static tidyUrl(v: string): string | null { let s = v.trim(); if (!s) return null; if (!/^\w+:\/\//.test(s)) s = (/^(localhost|127\.|\[::1\])/.test(s) ? 'ws://' : 'wss://') + s; try { const u = new URL(s.replace(/^http/, 'ws')); if (!/^wss?:$/.test(u.protocol)) return null; if (u.pathname === '/') u.pathname = '/ws'; return u.href } catch { return null } }
  connect(url: string, name: string) { this.want = true; this.tries = 0; this.wantUrl = url; this.name = name; this.dial() }
  private name = ''
  private dial() {
    clearTimeout(this.timer); this.status = this.running ? 'lost' : 'connecting'; this.why = ''; this.onChange()
    let ws: WebSocket
    try { ws = new WebSocket(this.wantUrl) } catch (e) { this.want = false; this.status = 'off'; this.why = 'That address cannot be used: ' + (e as Error).message; this.onChange(); return }
    this.ws = ws; const late = window.setTimeout(() => { if (ws.readyState === 0) ws.close() }, 8000)
    ws.onopen = () => { clearTimeout(late); this.send({ t: 'hello', v: PROTOCOL, token: store.get('unrung.token@' + this.host), name: this.name }) }
    ws.onmessage = (e) => { let m: ServerMsg; try { m = JSON.parse(e.data as string) as ServerMsg } catch (err) { console.error('Unreadable server message', err); return } this.hear(m) }
    ws.onclose = () => {
      clearTimeout(late); if (this.ws !== ws) return
      this.ws = null; clearInterval(this.pingT); const was = this.status
      if (!this.want) { this.status = 'off'; this.onChange(); return }
      // Keep trying while there is a place to go back to; otherwise say so and stop.
      if ((this.running || this.party || was === 'on') && this.tries < 9) { this.status = 'lost'; this.tries++; this.timer = window.setTimeout(() => this.dial(), Math.min(8000, 500 * 1.7 ** this.tries) * (0.8 + Math.random() * 0.4)) }
      else { this.want = false; this.status = 'off'; this.why ||= 'No co-op server answered at that address.'; this.party = null; if (this.running) { this.running = false; this.onOver(false, ['The connection was lost.']) } }
      this.onChange()
    }
  }
  private get host() { try { return new URL(this.wantUrl).host } catch { return '' } }
  close() { this.want = false; clearTimeout(this.timer); clearInterval(this.pingT); this.ws?.close(); this.ws = null; this.status = 'off'; this.party = null; this.trade = null; this.running = false; this.onChange() }
  send(m: ClientMsg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)) }
  private hear(m: ServerMsg) {
    switch (m.t) {
      case 'welcome': store.set('unrung.token@' + this.host, m.token); this.me = m.me; this.code = m.code; this.status = 'on'; this.tries = 0; clearInterval(this.pingT); this.pingT = window.setInterval(() => this.send({ t: 'ping', at: Math.round(performance.now()) }), 4000); break
      case 'satchel': this.state = m.s; break
      case 'social': this.friends = m.friends; this.asks = m.asks; this.invites = m.invites; this.online = m.online; break
      case 'party': this.party = m.p; if (!m.p) this.trade = null; break
      case 'chat': { const c: ChatLine = m; if (this.muted.has(c.id)) return; this.chat.push(c); if (this.chat.length > 80) this.chat.shift(); this.onChat(c); break }
      case 'did': if (m.text) this.onNote(m.text, !m.ok); break
      case 'note': this.onNote(m.text, !!m.bad); return
      case 'trade': this.trade = m.v; break
      case 'run': this.names.clear(); for (const p of m.members) this.names.set(p.id, p); this.running = true; this.snaps = []; this.pullTo = null; this.onRun(m.you); break
      case 'snap': this.snaps.push({ at: performance.now() / 1000, s: m }); if (this.snaps.length > 12) this.snaps.shift(); this.fresh.push(m); if (m.stage !== this.stage || m.left !== this.left) { this.stage = m.stage; this.left = m.left } return
      case 'pull': this.pullTo = m.p; return
      case 'over': this.running = false; this.onOver(m.won, m.lines); break
      case 'pong': this.ping = Math.round(performance.now() - m.at); return
      case 'bye': this.want = false; this.why = m.why; if (this.running) { this.running = false; this.onOver(false, [m.why]) } break
    }
    this.onChange()
  }
  // ---- Remote --------------------------------------------------------------------------------------
  private fresh: Snap[] = []
  op(o: Op) { this.send({ t: 'op', n: ++this.n, o }) }
  act(a: Parameters<Remote['act']>[0]) { this.send({ t: 'act', ...a } as ClientMsg) }
  move(m: Mover, bits: number) { this.send({ t: 'move', p: [r2(m.x), r2(m.y), r2(m.z), r2(m.yaw)], s: r2(Math.min(40, Math.hypot(m.vx, m.vz))), b: bits }) }
  leave() { if (this.running) { this.running = false; this.send({ t: 'quit' }) } }
  private others = new Map<number, Fighter & { speed: number; armed: boolean }>()

  tick(g: Game, dt: number) {
    const S = g.sim, me = g.me
    if (this.pullTo) { [g.m.x, g.m.y, g.m.z] = this.pullTo; g.m.vx = g.m.vz = g.m.vy = 0; this.pullTo = null }
    S.tickFighter(me, dt)
    if ((this.moveT -= dt) < 0) { this.moveT = 1 / 15; this.move(g.m, (me.guard ? 1 : 0) | (me.airborne ? 2 : 0) | (g.hero.s.armed ? 8 : 0)) }
    for (const q of this.fresh) {
      for (const e of q.ev) if (!(e.e === 'swing' && e.who === this.id)) S.events.push(e)
      const f = q.f.find((r) => r[0] === this.id); if (f) { const down = !!(f[6] & 4); me.hp = f[7]; me.maxHp = f[8]; me.breath = f[9]; me.maxBreath = f[10]; me.stamina = me.stamina + (f[11] - me.stamina) * 0.3; me.shell = f[12]; if (me.down && !down && g.mode === 'fallen') g.mode = 'play'; me.down = down }
      if (q.cds) for (const [k, v] of Object.entries(q.cds) as [ChimeId, number][]) me.cds[k] = Math.max(v, 0); if (q.mine) me.muted = q.mine.muted
      this.revive.clear(); for (const r of q.f) if (r[13] > 0) this.revive.set(r[0], r[13])
    }
    this.fresh = []; this.state.hp = me.hp; this.state.breath = me.breath
    const L = this.snaps; if (!L.length) return
    const want = performance.now() / 1000 - DELAY; let i = L.length - 1; while (i > 0 && L[i].at > want) i--
    const A = L[i], B = L[Math.min(L.length - 1, i + 1)], k = A === B ? 0 : Math.min(1, Math.max(0, (want - A.at) / (B.at - A.at))), mix = (a: number, b: number) => lerp(a, b, k), ang = (a: number, b: number) => a + wrapAngle(b - a) * k
    const seen = new Set<number>([this.id])
    for (const b of B.s.f) {
      const id = b[0]; if (id === this.id) continue; seen.add(id); const a = A.s.f.find((r) => r[0] === id) ?? b
      let f = this.others.get(id); if (!f || S.fighters.get(id) !== f) { f = Object.assign(newFighter(id, { maxHp: b[8], hp: b[7], maxBreath: b[10], breath: b[9], regen: 0, strike: 0, power: 0 }), { speed: 0, armed: true }); this.others.set(id, f); S.fighters.set(id, f) }
      f.x = mix(a[1], b[1]); f.y = mix(a[2], b[2]); f.z = mix(a[3], b[3]); f.yaw = ang(a[4], b[4]); f.speed = b[5]; f.guard = !!(b[6] & 1); f.airborne = !!(b[6] & 2); f.down = !!(b[6] & 4); f.armed = !!(b[6] & 8); f.hp = b[7]; f.maxHp = b[8]; f.breath = b[9]; f.maxBreath = b[10]; f.shell = b[12]
    }
    for (const id of S.fighters.keys()) if (!seen.has(id)) { S.fighters.delete(id); this.others.delete(id) }
    const live = new Set<number>()
    for (const b of B.s.e) {
      const id = b[0], a = A.s.e.find((r) => r[0] === id) ?? b; live.add(id)
      let f = S.foes.get(id); if (!f) S.foes.set(id, (f = { id, kind: b[1], den: '', x: b[2], y: b[3], z: b[4], yaw: b[5], hx: 0, hz: 0, hp: b[11], maxHp: b[12], state: b[8], t: b[9], move: b[10], dir: 1, vx: 0, vz: 0, poise: 0, target: b[15], burn: 0, burnT: 0, slow: 1, slowT: 0, seen: 0, veil: b[13], cool: 0, hitIds: [], firm: 0, phase: 1, combo: 0 } satisfies Foe))
      f.x = mix(a[2], b[2]); f.y = mix(a[3], b[3]); f.z = mix(a[4], b[4]); f.yaw = ang(a[5], b[5]); f.vx = b[6]; f.vz = b[7]; f.t = f.state === b[8] && f.move === b[10] ? Math.min(f.t - dt, b[9] + 0.1) : b[9]; f.state = b[8]; f.move = b[10]; f.hp = b[11]; f.veil = mix(a[13], b[13]); f.seen = b[14]; f.target = b[15]; f.burnT = b[16]; f.slowT = b[17]
    }
    for (const id of S.foes.keys()) if (!live.has(id)) S.foes.delete(id)
    const on = Math.min(0.2, performance.now() / 1000 - B.at + DELAY * 0.4)
    S.shots = B.s.s.map((q) => ({ id: q[0], look: q[1], from: q[8] ? 'player' : 'foe', owner: 0, x: q[2] + q[5] * on, y: q[3] + q[6] * on, z: q[4] + q[7] * on, vx: q[5], vy: q[6], vz: q[7], r: 0.3, dmg: 0, burn: 0, t: 1 }))
    S.fields = B.s.d.map((q) => ({ id: q[0], kind: q[1], x: q[2], y: q[3], z: q[4], r: q[5], t: Math.max(0, q[6] - on), max: q[7], power: 0, hit: [] }))
  }
}
const r2 = (n: number) => Math.round(n * 100) / 100
