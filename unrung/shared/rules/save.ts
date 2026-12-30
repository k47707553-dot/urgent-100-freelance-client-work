import { CHIMES } from '../data/chimes.ts'
import type { ChimeId } from '../data/chimes.ts'
import { ITEMS, itemDef } from '../data/items.ts'
import type { ItemId } from '../data/items.ts'
import { QUESTS } from '../data/quests.ts'
import type { QuestId } from '../data/quests.ts'
import { maxBreath, maxHp } from './cultivation.ts'
import { newGame, no, ok } from './state.ts'
import type { GameState, Result } from './state.ts'

export const SAVE_VERSION = 2
export interface SaveFile { game: 'unrung'; version: number; savedAt: number; sum: string; data: GameState }

export function checksum(text: string): string {
  let a = 0x811c9dc5, b = 0x1b873593
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193)
    b = Math.imul(b + text.charCodeAt(i), 0x5bd1e995) ^ (b >>> 13)
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36)
}
export function encode(s: GameState, now: number): string {
  const f: SaveFile = { game: 'unrung', version: SAVE_VERSION, savedAt: now, sum: checksum(JSON.stringify(s)), data: s }
  return JSON.stringify(f)
}
/** Older layouts are lifted one version at a time. */
const MIGRATIONS: Record<number, (d: any) => any> = {
  1: (d) => ({ ...d, trades: d.trades ?? [], tally: { ...newGame().tally, ...d.tally } }),
}
const num = (v: unknown, a: number, b: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d)
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

/** Rebuilds a state field by field, so nothing unknown or out of range reaches the game. */
export function sanitise(raw: any): GameState {
  const s = newGame()
  const d = rec(raw)
  s.tone = d.tone === 2 ? 2 : 1
  s.stage = Math.floor(num(d.stage, 0, 3, 0))
  s.flags = {}
  for (const [k, v] of Object.entries(rec(d.flags))) if (typeof v === 'number') s.flags[k] = v
  s.lining = num(d.lining, 0, 240, 0)
  s.pearls = Math.floor(num(d.pearls, 0, 99999, 0))
  s.items = {}
  for (const [k, v] of Object.entries(rec(d.items))) if (k in ITEMS) {
    const n = Math.floor(num(v, 0, itemDef(k as ItemId).stack, 0))
    if (n) s.items[k as ItemId] = n
  }
  s.chimes = []
  for (const c of Array.isArray(d.chimes) ? d.chimes : []) if (c?.id in CHIMES && !s.chimes.some((o) => o.id === c.id))
    s.chimes.push({ id: c.id, level: Math.floor(num(c.level, 1, 3, 1)), satiety: num(c.satiety, 0, 100, 50) })
  const worn = Array.isArray(d.worn) ? d.worn : []
  s.worn = [0, 1, 2, 3].map((i) => (s.chimes.some((c) => c.id === worn[i]) && worn.indexOf(worn[i]) === i ? (worn[i] as ChimeId) : null))
  s.quests = {}
  for (const [k, v] of Object.entries(rec(d.quests))) if (k in QUESTS) {
    const p = rec(v), steps = QUESTS[k as QuestId].steps.length
    s.quests[k as QuestId] = { step: Math.floor(num(p.step, 0, steps, 0)), count: Math.floor(num(p.count, 0, 99, 0)), done: p.done === true, times: Math.floor(num(p.times, 0, 9999, 0)) }
  }
  s.quests.m1 ??= { step: 0, count: 0, done: false, times: 0 }
  s.time = num(d.time, 0, 1e6, 15.5)
  for (const k of ['gathered', 'sold'] as const) { s[k] = {}; for (const [n, v] of Object.entries(rec(d[k]))) if (typeof v === 'number') s[k][n] = v }
  s.stockDay = num(d.stockDay, 0, 1e5, 0)
  s.found = Array.isArray(d.found) ? [...new Set(d.found.filter((f: unknown) => typeof f === 'string'))] as string[] : []
  s.trades = Array.isArray(d.trades) ? d.trades.filter((t: any) => t && typeof t.what === 'string' && (t.merchant === 'peng' || t.merchant === 'qiao') && [t.day, t.n, t.pearls].every(Number.isFinite)).slice(0, 24) : []
  const robe = d.robe as ItemId
  s.robe = robe in ITEMS && itemDef(robe).kind === 'robe' && s.items[robe] ? (robe as GameState['robe']) : 'plain'
  s.zone = d.zone === 'hollow' ? 'hollow' : 'mountain'
  if (Array.isArray(d.pos) && d.pos.length === 3 && d.pos.every((v: unknown) => typeof v === 'number' && Math.abs(v) < 400)) s.pos = [d.pos[0], d.pos[1], d.pos[2]]
  s.played = num(d.played, 0, 1e9, 0)
  for (const k of Object.keys(s.tally) as (keyof GameState['tally'])[]) s.tally[k] = Math.floor(num(rec(d.tally)[k], 0, 1e9, 0))
  s.hp = num(d.hp, 1, maxHp(s), maxHp(s))
  s.breath = num(d.breath, 0, maxBreath(s), 0)
  return s
}
export function decode(text: string): Result<{ state: GameState; savedAt: number }> {
  let f: SaveFile
  try { f = JSON.parse(text) } catch { return no('The save is not readable.') }
  if (f?.game !== 'unrung' || typeof f.version !== 'number' || !f.data) return no('This is not an UNRUNG save.')
  if (f.version > SAVE_VERSION) return no('This save was made by a newer version of the game.')
  if (f.sum !== checksum(JSON.stringify(f.data))) return no('The save is damaged.')
  let data: any = f.data
  for (let v = f.version; v < SAVE_VERSION; v++) {
    if (!MIGRATIONS[v]) return no('This save is too old to open.')
    data = MIGRATIONS[v](data)
  }
  return ok({ state: sanitise(data), savedAt: num(f.savedAt, 0, 1e15, 0) })
}
/** Minimal storage surface, so tests can supply their own. */
export interface Store { get(k: string): string | null; set(k: string, v: string): void; del(k: string): void }
const key = (slot: number, back = false) => `unrung.save.${slot}${back ? '.bak' : ''}`

/** Writes to a scratch key, reads it back, and only then replaces the slot. The old save becomes the backup. */
export function writeSlot(st: Store, slot: number, s: GameState, now: number): Result {
  const text = encode(s, now), tmp = key(slot) + '.tmp'
  try {
    if (!decode(text).ok) return no('The game state failed validation, so it was not saved.')
    st.set(tmp, text)
    if (st.get(tmp) !== text) return no('The browser did not keep the save.')
    const old = st.get(key(slot))
    if (old && decode(old).ok) st.set(key(slot, true), old)
    st.set(key(slot), text)
    st.del(tmp)
    return ok(undefined)
  } catch (e) { return no('This browser is not allowing saves: ' + (e as Error).message) }
}
export function readSlot(st: Store, slot: number): Result<{ state: GameState; savedAt: number; recovered: boolean }> | null {
  let main: string | null, back: string | null
  try { main = st.get(key(slot)); back = st.get(key(slot, true)) } catch { return null }
  if (!main && !back) return null
  const a = main ? decode(main) : no('Missing')
  if (a.ok) return ok({ ...a.value, recovered: false })
  const b = back ? decode(back) : no('Missing')
  return b.ok ? ok({ ...b.value, recovered: true }, a.why) : a
}
export function eraseSlot(st: Store, slot: number) { for (const k of [key(slot), key(slot, true)]) st.del(k) }
