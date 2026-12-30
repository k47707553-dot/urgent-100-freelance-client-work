import type { ChimeId } from '../data/chimes.ts'
import type { FoeKind } from '../data/foes.ts'
import { ITEMS } from '../data/items.ts'
import type { ItemId } from '../data/items.ts'
import type { Op } from '../rules/ops.ts'
import { readOp } from '../rules/ops.ts'
import type { GameState } from '../rules/state.ts'
import type { FoeState, SimEvent } from '../sim/combat.ts'

export const PROTOCOL = 1
export const MAX_PARTY = 4
export const MAX_MESSAGE = 4096
export const ROBES = ['plain', 'robeRust', 'robeCeladon', 'robeInk'] as const
export type Robe = (typeof ROBES)[number]

// ---- Client to server: requests only. Nothing here states a result. ---------------------------------
export type ClientMsg =
  | { t: 'hello'; v: number; token: string | null; name: string } | { t: 'name'; name: string }
  | { t: 'friend'; code: string } | { t: 'befriend'; id: number; ok: boolean } | { t: 'unfriend'; id: number }
  | { t: 'create' } | { t: 'join'; code: string } | { t: 'leave' } | { t: 'invite'; id: number } | { t: 'kick'; id: number } | { t: 'ready'; on: boolean } | { t: 'start' }
  | { t: 'chat'; to: 'hall' | 'party'; text: string }
  | { t: 'op'; n: number; o: Op }
  | { t: 'offer'; id: number } | { t: 'accept'; ok: boolean } | { t: 'put'; pearls: number; items: Partial<Record<ItemId, number>> } | { t: 'seal'; on: boolean } | { t: 'untrade' }
  | { t: 'move'; p: [number, number, number, number]; s: number; b: number }
  | { t: 'act'; k: 'strike'; yaw: number } | { t: 'act'; k: 'guard'; on: boolean } | { t: 'act'; k: 'dodge'; dx: number; dz: number } | { t: 'act'; k: 'chime'; slot: number; dir: number; pitch: number } | { t: 'act'; k: 'revive'; on: boolean }
  | { t: 'quit' } | { t: 'ping'; at: number }

export interface Person { id: number; name: string; robe: Robe; online: boolean; where: 'hall' | 'party' | 'stair' | 'away' }
export interface PartyView { code: string; lead: number; members: (Person & { ready: boolean; rung: number })[]; state: 'waiting' | 'running' }
export interface TradeView { id: number; with: Person; open: boolean; mine: Offer; theirs: Offer; asked: boolean }
export interface Offer { pearls: number; items: Partial<Record<ItemId, number>>; sealed: boolean }
/** Compact rows: see `Snap` readers in the client. */
export type FighterRow = [id: number, x: number, y: number, z: number, yaw: number, speed: number, bits: number, hp: number, maxHp: number, breath: number, maxBreath: number, stamina: number, shell: number, revive: number]
export type FoeRow = [id: number, kind: FoeKind, x: number, y: number, z: number, yaw: number, vx: number, vz: number, state: FoeState, t: number, move: string, hp: number, maxHp: number, veil: number, seen: number, target: number, burnT: number, slowT: number]
export type ShotRow = [id: number, look: 'ember' | 'dart', x: number, y: number, z: number, vx: number, vy: number, vz: number, from: 0 | 1]
export type FieldRow = [id: number, kind: 'heal' | 'hush' | 'ring', x: number, y: number, z: number, r: number, t: number, max: number]
export interface Snap { t: 'snap'; at: number; f: FighterRow[]; e: FoeRow[]; s: ShotRow[]; d: FieldRow[]; ev: SimEvent[]; stage: number; left: number; cds?: Partial<Record<ChimeId, number>>; mine?: { muted: boolean; iframe: number } }

export type ServerMsg =
  | { t: 'welcome'; me: Person; code: string; token: string; back: boolean } | { t: 'satchel'; s: GameState }
  | { t: 'social'; friends: Person[]; asks: Person[]; invites: { code: string; from: Person }[]; online: number }
  | { t: 'party'; p: PartyView | null } | { t: 'chat'; to: 'hall' | 'party'; from: string; id: number; text: string; at: number }
  | { t: 'did'; n: number; ok: boolean; text: string } | { t: 'note'; text: string; bad?: boolean }
  | { t: 'trade'; v: TradeView | null }
  | { t: 'run'; members: { id: number; name: string; robe: Robe }[]; you: [number, number, number] } | Snap | { t: 'pull'; p: [number, number, number] }
  | { t: 'over'; won: boolean; lines: string[] } | { t: 'pong'; at: number } | { t: 'bye'; why: string }

// ---- Reading what arrives --------------------------------------------------------------------------
const num = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b
const int = (v: unknown, a: number, b: number): v is number => num(v, a, b) && Number.isInteger(v)
const bool = (v: unknown): v is boolean => typeof v === 'boolean'
/** Removes control and bidirectional characters, folds spaces, trims to length. */
export const clean = (v: unknown, max: number): string => (typeof v === 'string' ? [...v.normalize('NFKC').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, max).join('') : '')
const code = (v: unknown) => (typeof v === 'string' && /^[A-Z0-9]{4,10}$/.test(v.trim().toUpperCase()) ? v.trim().toUpperCase() : null)

/** Rebuilds a message field by field. Anything unexpected returns null and is counted against the sender. */
export function readClient(text: string): ClientMsg | null {
  if (text.length > MAX_MESSAGE) return null
  let m: Record<string, unknown>
  try { m = JSON.parse(text) as Record<string, unknown> } catch { return null }
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null
  switch (m.t) {
    case 'hello': return int(m.v, 0, 999) && (m.token === null || (typeof m.token === 'string' && /^[a-f0-9]{48}$/.test(m.token))) ? { t: 'hello', v: m.v, token: m.token as string | null, name: clean(m.name, 18) } : null
    case 'name': { const name = clean(m.name, 18); return name ? { t: 'name', name } : null }
    case 'friend': case 'join': { const c = code(m.code); return c ? { t: m.t, code: c } : null }
    case 'befriend': return int(m.id, 1, 1e9) && bool(m.ok) ? { t: 'befriend', id: m.id, ok: m.ok } : null
    case 'unfriend': case 'invite': case 'kick': case 'offer': return int(m.id, 1, 1e9) ? { t: m.t, id: m.id } : null
    case 'create': case 'leave': case 'start': case 'untrade': case 'quit': return { t: m.t }
    case 'ready': case 'seal': return bool(m.on) ? { t: m.t, on: m.on } : null
    case 'accept': return bool(m.ok) ? { t: 'accept', ok: m.ok } : null
    case 'chat': { const s = clean(m.text, 200); return s && (m.to === 'hall' || m.to === 'party') ? { t: 'chat', to: m.to, text: s } : null }
    case 'op': { const o = readOp(m.o); return o && int(m.n, 0, 1e9) ? { t: 'op', n: m.n, o } : null }
    case 'put': {
      if (!int(m.pearls, 0, 99999) || !m.items || typeof m.items !== 'object' || Array.isArray(m.items)) return null
      const items: Partial<Record<ItemId, number>> = {}, rows = Object.entries(m.items as object)
      if (rows.length > 8) return null
      for (const [k, n] of rows) { if (!Object.hasOwn(ITEMS, k) || !int(n, 0, 99)) return null; if (n) items[k as ItemId] = n }
      return { t: 'put', pearls: m.pearls, items }
    }
    case 'move': { const p = m.p; return Array.isArray(p) && p.length === 4 && p.every((v) => num(v, -500, 500)) && num(m.s, 0, 40) && int(m.b, 0, 255) ? { t: 'move', p: [p[0], p[1], p[2], p[3]], s: m.s, b: m.b } : null }
    case 'act':
      switch (m.k) {
        case 'strike': return num(m.yaw, -7, 7) ? { t: 'act', k: 'strike', yaw: m.yaw } : null
        case 'guard': case 'revive': return bool(m.on) ? { t: 'act', k: m.k, on: m.on } : null
        case 'dodge': return num(m.dx, -1.01, 1.01) && num(m.dz, -1.01, 1.01) ? { t: 'act', k: 'dodge', dx: m.dx, dz: m.dz } : null
        case 'chime': return int(m.slot, 0, 3) && num(m.dir, -7, 7) && num(m.pitch, -1.6, 1.6) ? { t: 'act', k: 'chime', slot: m.slot, dir: m.dir, pitch: m.pitch } : null
      }
      return null
    case 'ping': return num(m.at, 0, 1e15) ? { t: 'ping', at: m.at } : null
  }
  return null
}
