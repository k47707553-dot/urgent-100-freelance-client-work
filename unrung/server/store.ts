import { createHash, randomBytes, randomInt } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type { StatementSync } from 'node:sqlite'
import type { Robe } from '../shared/net/protocol.ts'
import { addChime } from '../shared/rules/chimes.ts'
import { maxBreath, maxHp } from '../shared/rules/cultivation.ts'
import { checksum, sanitise } from '../shared/rules/save.ts'
import { newGame } from '../shared/rules/state.ts'
import type { GameState } from '../shared/rules/state.ts'

export interface Account { id: number; name: string; code: string; state: GameState }
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const makeCode = (n: number) => Array.from({ length: n }, () => ABC[randomInt(ABC.length)]).join('')
const hash = (token: string) => createHash('sha256').update('unrung:' + token).digest('hex')

/** What a new arrival at the Stairhead is lent. It has nothing to do with a solo save. */
export function companyState(): GameState {
  const s = newGame()
  s.flags = { awake: 1 }; s.stage = 1; s.pearls = 24; s.quests = {}; s.items = { riceCake: 4, salve: 2, tea: 2, dewgrass: 4, copperGrit: 6, resin: 4, springDew: 3, horn: 1 }
  for (const c of ['firstlight', 'bronzeskin', 'emberthroat', 'dewmother'] as const) addChime(s, c)
  s.worn = ['firstlight', 'bronzeskin', 'dewmother', null]
  s.hp = maxHp(s); s.breath = maxBreath(s)
  return s
}
/** Accounts, friendships and server-owned satchels, in SQLite. */
export class Store {
  private db: DatabaseSync
  private q: Record<'byToken' | 'byId' | 'byCode' | 'add' | 'save' | 'name' | 'friends' | 'asks' | 'link' | 'getLink' | 'accept' | 'unlink' | 'log', StatementSync>
  constructor(file: string) {
    const db = (this.db = new DatabaseSync(file))
    db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS account(id INTEGER PRIMARY KEY, token TEXT UNIQUE NOT NULL, name TEXT NOT NULL, code TEXT UNIQUE NOT NULL, state TEXT NOT NULL, sum TEXT NOT NULL, seen INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS friend(a INTEGER NOT NULL REFERENCES account(id), b INTEGER NOT NULL REFERENCES account(id), ok INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(a,b));
      CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL, a INTEGER NOT NULL, b INTEGER, body TEXT NOT NULL);`)
    const p = (s: string) => db.prepare(s)
    this.q = {
      byToken: p('SELECT * FROM account WHERE token=?'), byId: p('SELECT * FROM account WHERE id=?'), byCode: p('SELECT * FROM account WHERE code=?'),
      add: p('INSERT INTO account(token,name,code,state,sum,seen) VALUES(?,?,?,?,?,?)'), save: p('UPDATE account SET state=?, sum=?, seen=? WHERE id=?'), name: p('UPDATE account SET name=? WHERE id=?'),
      friends: p('SELECT a.id,a.name,a.state FROM friend f JOIN account a ON a.id=CASE WHEN f.a=? THEN f.b ELSE f.a END WHERE (f.a=? OR f.b=?) AND f.ok=1 ORDER BY a.name LIMIT 60'), asks: p('SELECT a.id,a.name,a.state FROM friend f JOIN account a ON a.id=f.a WHERE f.b=? AND f.ok=0 LIMIT 20'),
      link: p('INSERT OR IGNORE INTO friend(a,b,ok) VALUES(?,?,0)'), getLink: p('SELECT * FROM friend WHERE (a=? AND b=?) OR (a=? AND b=?)'), accept: p('UPDATE friend SET ok=1 WHERE a=? AND b=?'), unlink: p('DELETE FROM friend WHERE (a=? AND b=?) OR (a=? AND b=?)'),
      log: p('INSERT INTO ledger(at,kind,a,b,body) VALUES(?,?,?,?,?)'),
    }
  }
  private read(r: Record<string, unknown> | undefined): Account | null {
    if (!r) return null
    const text = r.state as string
    // A row that fails its checksum is reported, then rebuilt field by field.
    if (checksum(text) !== r.sum) console.error(`account ${r.id}: stored satchel failed its checksum and was sanitised`)
    let raw: unknown = null; try { raw = JSON.parse(text) } catch { console.error(`account ${r.id}: stored satchel was unreadable`) }
    const state = raw ? sanitise(raw) : companyState(); delete state.quests.m1
    return { id: r.id as number, name: r.name as string, code: r.code as string, state }
  }
  /** Returns the account for a token, or makes a new guest and the token that proves it. */
  enter(token: string | null, name: string): { a: Account; token: string; back: boolean } {
    const old = token ? this.read(this.q.byToken.get(hash(token)) as Record<string, unknown> | undefined) : null
    if (old) return { a: old, token: token!, back: true }
    const fresh = randomBytes(24).toString('hex'), st = JSON.stringify(companyState())
    for (let i = 0; ; i++) { try { this.q.add.run(hash(fresh), name || 'Guest ' + makeCode(3), makeCode(6), st, checksum(st), Date.now()); break } catch (e) { if (i > 4) throw e } }
    return { a: this.read(this.q.byToken.get(hash(fresh)) as Record<string, unknown>)!, token: fresh, back: false }
  }
  byCode(code: string) { return this.read(this.q.byCode.get(code) as Record<string, unknown> | undefined) }
  save(...list: Account[]) { this.tx(() => { for (const a of list) { const t = JSON.stringify(a.state); this.q.save.run(t, checksum(t), Date.now(), a.id) } }) }
  /** Both sides of a trade are written in one transaction, so neither can exist without the other. */
  trade(a: Account, b: Account, body: unknown) { this.tx(() => { for (const x of [a, b]) { const t = JSON.stringify(x.state); this.q.save.run(t, checksum(t), Date.now(), x.id) } this.q.log.run(Date.now(), 'trade', a.id, b.id, JSON.stringify(body)) }) }
  reward(a: Account, body: unknown) { this.tx(() => { const t = JSON.stringify(a.state); this.q.save.run(t, checksum(t), Date.now(), a.id); this.q.log.run(Date.now(), 'reward', a.id, null, JSON.stringify(body)) }) }
  private tx(f: () => void) { this.db.exec('BEGIN IMMEDIATE'); try { f(); this.db.exec('COMMIT') } catch (e) { this.db.exec('ROLLBACK'); throw e } }
  rename(id: number, name: string) { this.q.name.run(name, id) }
  private row = (r: Record<string, unknown>) => { let robe: Robe = 'plain'; try { robe = (JSON.parse(r.state as string) as GameState).robe } catch { /* the satchel is checked, and reported, when its owner signs in */ } return { id: r.id as number, name: r.name as string, robe } }
  friends(id: number) { return (this.q.friends.all(id, id, id) as Record<string, unknown>[]).map(this.row) }
  asks(id: number) { return (this.q.asks.all(id) as Record<string, unknown>[]).map(this.row) }
  ask(from: number, to: number): 'sent' | 'already' | 'now' {
    const l = this.q.getLink.get(from, to, to, from) as { a: number; ok: number } | undefined
    if (l?.ok || l?.a === from) return 'already'
    if (l) { this.q.accept.run(to, from); return 'now' }
    this.q.link.run(from, to); return 'sent'
  }
  answer(me: number, from: number, yes: boolean): boolean {
    const l = this.q.getLink.get(from, me, me, from) as { a: number; ok: number } | undefined
    if (!l || l.ok || l.a !== from) return false
    if (yes) this.q.accept.run(from, me); else this.q.unlink.run(from, me, me, from)
    return true
  }
  areFriends(a: number, b: number) { return !!(this.q.getLink.get(a, b, b, a) as { ok: number } | undefined)?.ok }
  unlink(a: number, b: number) { this.q.unlink.run(a, b, b, a) }
  close() { this.db.close() }
}
