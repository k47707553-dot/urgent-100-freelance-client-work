import type { Robe, ClientMsg, Offer, PartyView, Person, ServerMsg, TradeView } from '../shared/net/protocol.ts'
import { MAX_PARTY, PROTOCOL, readClient } from '../shared/net/protocol.ts'
import { itemDef } from '../shared/data/items.ts'
import type { ItemId } from '../shared/data/items.ts'
import { maxBreath, maxHp, rung } from '../shared/rules/cultivation.ts'
import { count, give, room, take } from '../shared/rules/inventory.ts'
import { applyOp } from '../shared/rules/ops.ts'
import { Run } from './run.ts'
import { makeCode } from './store.ts'
import type { Account, Store } from './store.ts'

/** The transport a player speaks through. `Wire` in production, a plain object in tests. */
export interface Line { send(s: string): void; close(code: number, why: string): void; backlog: number }
class Bucket {
  private n: number; private at = Date.now(); private rate: number; private cap: number
  constructor(rate: number, cap: number) { this.rate = rate; this.cap = cap; this.n = cap }
  take(k = 1) { const now = Date.now(); this.n = Math.min(this.cap, this.n + ((now - this.at) / 1000) * this.rate); this.at = now; if (this.n < k) return false; this.n -= k; return true }
}
interface Player { a: Account; line: Line | null; party: Party | null; ready: boolean; goneAt: number; trade: Trade | null; invites: { code: string; from: number }[]; dirty: boolean }
interface Party { code: string; lead: number; list: Player[]; run: Run | null }
interface Trade { id: number; a: Player; b: Player; open: boolean; oa: Offer; ob: Offer }
interface Conn { line: Line; p: Player | null; all: Bucket; chat: Bucket; ops: Bucket; social: Bucket; bad: number; ip: string; last: number }
const empty = (): Offer => ({ pearls: 0, items: {}, sealed: false })
const GRACE = 60_000

export class Hub {
  private store: Store
  private conns = new Set<Conn>()
  private players = new Map<number, Player>()
  private parties = new Map<string, Party>()
  private births = new Map<string, Bucket>()
  private nextTrade = 1; private acc = 0; private saveT = 0; private tickN = 0
  constructor(store: Store) { this.store = store }
  get stats() { return { connections: this.conns.size, players: this.players.size, parties: this.parties.size, runs: [...this.parties.values()].filter((p) => p.run).length } }

  // ---- Connections ---------------------------------------------------------------------------------
  open(line: Line, ip: string): { text(s: string): void; close(): void } | null {
    if ([...this.conns].filter((c) => c.ip === ip).length >= 24) { line.close(1013, 'Too many connections from here'); return null }
    const c: Conn = { line, p: null, all: new Bucket(50, 100), chat: new Bucket(0.7, 5), ops: new Bucket(8, 16), social: new Bucket(1, 8), bad: 0, ip, last: Date.now() }
    this.conns.add(c)
    return { text: (s) => this.receive(c, s), close: () => this.closed(c) }
  }
  private receive(c: Conn, s: string) {
    c.last = Date.now()
    if (!c.all.take()) { if (++c.bad > 200) c.line.close(1008, 'Too many messages'); return }
    const m = readClient(s)
    if (!m) { if (++c.bad > 12) c.line.close(1008, 'Unreadable messages'); return }
    try { this.handle(c, m) } catch (e) { console.error('message failed:', m.t, e); this.to(c, { t: 'note', text: 'The server could not do that.', bad: true }) }
  }
  private to(c: Conn, m: ServerMsg) { c.line.send(JSON.stringify(m)) }
  private send(p: Player, m: ServerMsg) {
    const l = p.line; if (!l) return
    // A stalled reader misses snapshots rather than growing a queue without end.
    if (m.t === 'snap' && l.backlog > 200_000) return
    if (l.backlog > 2_000_000) { l.close(1013, 'Connection too slow'); return }
    l.send(JSON.stringify(m))
  }
  private note(p: Player, text: string, bad = false) { this.send(p, { t: 'note', text, bad }) }
  private closed(c: Conn) {
    this.conns.delete(c); const p = c.p; if (!p || p.line !== c.line) return
    p.line = null; p.goneAt = Date.now(); if (p.trade) this.endTrade(p.trade, `${p.a.name} lost their connection.`)
    p.party?.run?.away(p.a.id); if (p.party) this.partyNews(p.party); this.friendNews(p); if (p.dirty) this.save(p)
  }
  private save(p: Player) { this.store.save(p.a); p.dirty = false }

  // ---- Views ---------------------------------------------------------------------------------------
  private where(p: Player | undefined): Person['where'] { return !p || !p.line ? 'away' : p.party?.run ? 'stair' : p.party ? 'party' : 'hall' }
  private person(r: { id: number; name: string; robe: Robe }): Person { const p = this.players.get(r.id); return { id: r.id, name: p?.a.name ?? r.name, robe: (p?.a.state.robe ?? r.robe) as Robe, online: !!p?.line, where: this.where(p) } }
  private me(p: Player) { return this.person({ id: p.a.id, name: p.a.name, robe: p.a.state.robe }) }
  private social(p: Player) { this.send(p, { t: 'social', friends: this.store.friends(p.a.id).map((r) => this.person(r)), asks: this.store.asks(p.a.id).map((r) => this.person(r)), invites: p.invites.flatMap((i) => { const f = this.players.get(i.from); return f && this.parties.has(i.code) ? [{ code: i.code, from: this.me(f) }] : [] }), online: [...this.players.values()].filter((q) => q.line).length }) }
  private friendNews(p: Player) { for (const f of this.store.friends(p.a.id)) { const q = this.players.get(f.id); if (q?.line) this.social(q) } }
  private view(q: Party): PartyView { return { code: q.code, lead: q.lead, state: q.run ? 'running' : 'waiting', members: q.list.map((m) => ({ ...this.me(m), ready: m.ready, rung: rung(m.a.state) })) } }
  private partyNews(q: Party) { const v = this.view(q); for (const m of q.list) this.send(m, { t: 'party', p: v }) }
  private satchel(p: Player) { this.send(p, { t: 'satchel', s: p.a.state }) }

  // ---- Messages ------------------------------------------------------------------------------------
  private handle(c: Conn, m: ClientMsg) {
    if (m.t === 'ping') return this.to(c, { t: 'pong', at: m.at })
    if (m.t === 'hello') return this.hello(c, m)
    const p = c.p; if (!p) { c.bad += 3; return }
    const party = p.party, run = party?.run ?? null
    switch (m.t) {
      case 'move': run?.move(p.a.id, m); return
      case 'act': run?.act(p.a.id, m); return
      case 'op': {
        if (!c.ops.take()) return this.send(p, { t: 'did', n: m.n, ok: false, text: 'Slow down a little.' })
        // No shopping half-way down a flooded stair.
        if (run && (m.o.op === 'buy' || m.o.op === 'sell' || m.o.op === 'level')) return this.send(p, { t: 'did', n: m.n, ok: false, text: 'The merchants did not follow you down.' })
        if (run && [...run.members.values()].find((x) => x.r.id === p.a.id)?.f.down) return this.send(p, { t: 'did', n: m.n, ok: false, text: 'You cannot do that now.' })
        run?.before(p.a.id); const r = applyOp(p.a.state, m.o); run?.after(p.a.id)
        if (r.ok) { if (run && m.o.op === 'use') p.a.state.hp = Math.min(p.a.state.hp, maxHp(p.a.state)); p.dirty = true; if (m.o.op !== 'use') this.save(p); this.satchel(p); if (m.o.op === 'use' && itemDef(m.o.item).kind === 'robe' && party) this.partyNews(party) }
        return this.send(p, { t: 'did', n: m.n, ok: r.ok, text: r.ok ? r.value : r.why })
      }
      case 'chat': {
        if (!c.chat.take()) return this.note(p, 'Let the echo settle before you speak again.', true)
        const msg: ServerMsg = { t: 'chat', to: m.to, from: p.a.name, id: p.a.id, text: m.text, at: Date.now() }
        if (m.to === 'party') { if (!party) return this.note(p, 'You are not in a company.', true); for (const q of party.list) this.send(q, msg) } else for (const q of this.players.values()) this.send(q, msg)
        return
      }
      case 'quit': if (run) { run.drop(p.a.id); p.a.state.hp = maxHp(p.a.state); p.a.state.breath = maxBreath(p.a.state); this.save(p); this.send(p, { t: 'over', won: false, lines: [] }); this.leave(p) } return
    }
    // Building an offer is a run of quick taps, so it has the satchel's allowance, not the one that stops friend spam.
    if (!(m.t === 'put' || m.t === 'seal' ? c.ops : c.social).take()) return this.note(p, 'Slow down a little.', true)
    switch (m.t) {
      case 'name': p.a.name = m.name; this.store.rename(p.a.id, m.name); this.send(p, { t: 'note', text: `You are ${m.name} now.` }); if (party) this.partyNews(party); this.friendNews(p); return
      case 'friend': {
        const o = this.store.byCode(m.code); if (!o) return this.note(p, 'Nobody answers to that code.', true); if (o.id === p.a.id) return this.note(p, 'That is your own code.', true)
        const r = this.store.ask(p.a.id, o.id), q = this.players.get(o.id)
        this.note(p, r === 'sent' ? `Asked ${o.name}.` : r === 'now' ? `You and ${o.name} are friends.` : 'You have already asked, or are already friends.', r === 'already'); if (r !== 'already' && q?.line) { this.social(q); this.note(q, r === 'sent' ? `${p.a.name} would like to be your friend.` : `You and ${p.a.name} are friends.`) } return this.social(p)
      }
      case 'befriend': { if (!this.store.answer(p.a.id, m.id, m.ok)) return this.note(p, 'That request is gone.', true); this.social(p); const q = this.players.get(m.id); if (q?.line && m.ok) { this.social(q); this.note(q, `You and ${p.a.name} are friends.`) } return }
      case 'unfriend': { this.store.unlink(p.a.id, m.id); this.social(p); const q = this.players.get(m.id); if (q?.line) this.social(q); return }
      case 'create': { if (party) return this.note(p, 'You are already in a company.', true); let code = makeCode(5); while (this.parties.has(code)) code = makeCode(5); const q: Party = { code, lead: p.a.id, list: [p], run: null }; this.parties.set(code, q); p.party = q; p.ready = false; this.partyNews(q); return this.friendNews(p) }
      case 'join': {
        const q = this.parties.get(m.code); if (!q) return this.note(p, 'No company has that code.', true); if (party) return this.note(p, party === q ? 'You are already here.' : 'Leave your company first.', true); if (q.run) return this.note(p, 'That company is already on the Stair.', true); if (q.list.length >= MAX_PARTY) return this.note(p, 'That company is full.', true)
        q.list.push(p); p.party = q; p.ready = false; p.invites = p.invites.filter((i) => i.code !== m.code); this.partyNews(q); this.social(p); for (const o of q.list) if (o !== p) this.note(o, `${p.a.name} joined.`); return this.friendNews(p)
      }
      case 'leave': return this.leave(p)
      case 'invite': { const q = this.players.get(m.id); if (!party || !q?.line || !this.store.areFriends(p.a.id, m.id)) return this.note(p, 'They cannot be invited right now.', true); if (q.invites.some((i) => i.code === party.code)) return this.note(p, 'Already invited.', true); q.invites = [...q.invites.slice(-4), { code: party.code, from: p.a.id }]; this.social(q); this.note(q, `${p.a.name} invites you to the Drowned Stair.`); return this.note(p, `Invited ${q.a.name}.`) }
      case 'kick': { const q = party?.list.find((o) => o.a.id === m.id); if (!party || party.lead !== p.a.id || !q || q === p || run) return this.note(p, 'You cannot do that.', true); this.note(q, 'You were asked to leave the company.', true); return this.leave(q) }
      case 'ready': if (party && !run) { p.ready = m.on; this.partyNews(party) } return
      case 'start': return this.start(p)
      case 'offer': {
        const q = this.players.get(m.id); if (!party || run || !q || q.party !== party || q === p || !q.line) return this.note(p, 'You can only trade with your company, before setting out.', true); if (p.trade || q.trade) return this.note(p, 'One trade at a time.', true)
        const t: Trade = { id: this.nextTrade++, a: p, b: q, open: false, oa: empty(), ob: empty() }; p.trade = q.trade = t; return this.tradeNews(t)
      }
      case 'accept': { const t = p.trade; if (!t || t.open || t.b !== p) return; if (!m.ok) return this.endTrade(t, `${p.a.name} would rather not trade.`); t.open = true; return this.tradeNews(t) }
      case 'untrade': if (p.trade) this.endTrade(p.trade, `${p.a.name} closed the trade.`); return
      case 'put': {
        const t = p.trade; if (!t?.open) return; const o = t.a === p ? t.oa : t.ob, s = p.a.state
        if (m.pearls > s.pearls || Object.entries(m.items).some(([k, n]) => count(s, k as ItemId) < n! || !['material', 'consumable'].includes(itemDef(k as ItemId).kind))) return this.note(p, 'You cannot offer that.', true)
        // Any change breaks both seals, so nobody can be hurried past a swap.
        o.pearls = m.pearls; o.items = m.items; t.oa.sealed = t.ob.sealed = false; return this.tradeNews(t)
      }
      case 'seal': { const t = p.trade; if (!t?.open) return; (t.a === p ? t.oa : t.ob).sealed = m.on; if (t.oa.sealed && t.ob.sealed) return this.swap(t); return this.tradeNews(t) }
    }
  }
  private hello(c: Conn, m: Extract<ClientMsg, { t: 'hello' }>) {
    if (c.p) return
    if (m.v !== PROTOCOL) { this.to(c, { t: 'bye', why: 'This page is older than the server. Reload it.' }); return c.line.close(1002, 'Version') }
    if (!m.token) { let b = this.births.get(c.ip); if (!b) this.births.set(c.ip, (b = new Bucket(0.02, 30))); if (!b.take()) { this.to(c, { t: 'bye', why: 'Too many new guests from here. Try again later.' }); return c.line.close(1013, 'Limit') } }
    const e = this.store.enter(m.token, m.name); let p = this.players.get(e.a.id)
    if (p) { if (p.line) { const old = p.line; p.line = null; old.send(JSON.stringify({ t: 'bye', why: 'You opened the game somewhere else.' } satisfies ServerMsg)); old.close(4001, 'Replaced') } } else { p = { a: e.a, line: null, party: null, ready: false, goneAt: 0, trade: null, invites: [], dirty: false }; this.players.set(e.a.id, p) }
    p.line = c.line; c.p = p
    this.send(p, { t: 'welcome', me: this.me(p), code: p.a.code, token: e.token, back: e.back }); this.satchel(p); this.social(p); this.send(p, { t: 'party', p: p.party ? this.view(p.party) : null })
    const run = p.party?.run; if (run && run.members.has(p.a.id)) { run.back(p.a.id, this.runner(p)); this.sendRun(p, run) }
    if (p.party) this.partyNews(p.party); this.friendNews(p)
  }
  private leave(p: Player) {
    const q = p.party; if (!q) return
    if (p.trade) this.endTrade(p.trade, `${p.a.name} left.`)
    q.run?.drop(p.a.id); q.list = q.list.filter((o) => o !== p); p.party = null; p.ready = false; this.send(p, { t: 'party', p: null })
    if (!q.list.length) this.parties.delete(q.code); else { if (q.lead === p.a.id) q.lead = (q.list.find((o) => o.line) ?? q.list[0]).a.id; this.partyNews(q); for (const o of q.list) this.note(o, `${p.a.name} left the company.`) }
    this.friendNews(p)
  }

  // ---- Trading -------------------------------------------------------------------------------------
  private tradeNews(t: Trade) { for (const p of [t.a, t.b]) { const mine = p === t.a, v: TradeView = { id: t.id, with: this.me(mine ? t.b : t.a), open: t.open, asked: !mine, mine: mine ? t.oa : t.ob, theirs: mine ? t.ob : t.oa }; this.send(p, { t: 'trade', v }) } }
  private endTrade(t: Trade, why: string) { for (const p of [t.a, t.b]) { p.trade = null; this.send(p, { t: 'trade', v: null }); this.note(p, why) } }
  private swap(t: Trade) {
    const A = t.a.a.state, B = t.b.a.state, rows = (o: Offer) => Object.entries(o.items) as [ItemId, number][]
    const has = (s: typeof A, o: Offer) => s.pearls >= o.pearls && rows(o).every(([k, n]) => count(s, k) >= n), fits = (s: typeof A, get: Offer, lose: Offer) => rows(get).every(([k, n]) => room(s, k) + (lose.items[k] ?? 0) >= n)
    if (!has(A, t.oa) || !has(B, t.ob)) return this.endTrade(t, 'Something offered is no longer there. Nothing changed hands.')
    if (!fits(A, t.ob, t.oa) || !fits(B, t.oa, t.ob)) return this.endTrade(t, 'Somebody\'s satchel is too full. Nothing changed hands.')
    const was = [structuredClone(A), structuredClone(B)]
    const pay = (from: typeof A, o: Offer) => { from.pearls -= o.pearls; for (const [k, n] of rows(o)) take(from, k, n) }, get = (s: typeof A, o: Offer) => { s.pearls += o.pearls; for (const [k, n] of rows(o)) give(s, k, n) }
    pay(A, t.oa); pay(B, t.ob); get(A, t.ob); get(B, t.oa)
    try { this.store.trade(t.a.a, t.b.a, { a: t.oa, b: t.ob }) } catch (e) { console.error('trade was rolled back:', e); Object.assign(A, was[0]); Object.assign(B, was[1]); return this.endTrade(t, 'The trade could not be recorded. Nothing changed hands.') }
    this.endTrade(t, 'The trade is done.'); this.satchel(t.a); this.satchel(t.b)
  }

  // ---- Expeditions ---------------------------------------------------------------------------------
  private runner(p: Player) { return { id: p.a.id, state: p.a.state, send: (m: ServerMsg) => this.send(p, m) } }
  private sendRun(p: Player, run: Run) { const m = run.members.get(p.a.id); if (!m) return; const w = run.welcome(m) as Extract<ServerMsg, { t: 'run' }>; for (const x of w.members) x.name = this.players.get(x.id)?.a.name ?? 'Someone'; this.satchel(p); this.send(p, w) }
  private start(p: Player) {
    const q = p.party; if (!q || q.run) return; if (q.lead !== p.a.id) return this.note(p, 'Only the leader can set out.', true)
    const here = q.list.filter((o) => o.line); if (here.some((o) => o !== p && !o.ready)) return this.note(p, 'Not everyone is ready.', true)
    for (const o of here) if (o.trade) this.endTrade(o.trade, 'The company is setting out.')
    q.run = new Run(here.map((o) => this.runner(o))); for (const o of here) { o.ready = false; this.sendRun(o, q.run) } this.partyNews(q); for (const o of here) this.friendNews(o)
  }
  /** Fixed 30 Hz steps, 15 Hz snapshots. */
  tick(dt: number) {
    this.acc = Math.min(0.25, this.acc + dt); let steps = 0
    while (this.acc >= 1 / 30) { this.acc -= 1 / 30; steps++; this.tickN++; for (const q of this.parties.values()) if (q.run) { q.run.tick(1 / 30); if (this.tickN % 2 === 0) q.run.snap() } }
    if (!steps) return
    for (const q of this.parties.values()) { const run = q.run; if (run?.over) { const won = run.over.won, got = run.settle(); q.run = null; for (const o of [...q.list]) { const lines = got.get(o.a.id); if (!lines) continue; this.store.reward(o.a, { won, lines }); this.satchel(o); this.send(o, { t: 'over', won, lines }) } this.partyNews(q); for (const o of q.list) this.friendNews(o) } }
    if ((this.saveT += dt) > 1) {
      this.saveT = 0; const now = Date.now()
      for (const p of [...this.players.values()]) { if (p.dirty) this.save(p); if (!p.line && now - p.goneAt > GRACE) { this.leave(p); this.save(p); this.players.delete(p.a.id) } }
      for (const c of [...this.conns]) if (now - c.last > 45_000) c.line.close(1001, 'Quiet too long')
    }
  }
  shutdown() { for (const p of this.players.values()) this.store.save(p.a); for (const c of this.conns) { this.to(c, { t: 'bye', why: 'The server is restarting. Your satchel is safe.' }); c.line.close(1012, 'Restart') } }
}
