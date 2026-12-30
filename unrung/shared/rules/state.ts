import type { ItemId } from '../data/items.ts'
import type { ChimeId } from '../data/chimes.ts'
import type { QuestId } from '../data/quests.ts'
import type { MerchantId } from '../data/merchants.ts'

export interface OwnedChime { id: ChimeId; level: number; satiety: number }
export interface QuestProgress { step: number; count: number; done: boolean; times: number }
export interface TradeRecord { day: number; merchant: MerchantId; what: string; n: number; pearls: number }
export interface GameState {
  tone: 1 | 2; stage: number; lining: number; breath: number; hp: number
  pearls: number
  items: Partial<Record<ItemId, number>>
  chimes: OwnedChime[]
  worn: (ChimeId | null)[]
  quests: Partial<Record<QuestId, QuestProgress>>
  flags: Record<string, number>
  /** Hours since the story began. 24 to a day. */
  time: number
  gathered: Record<string, number>
  sold: Record<string, number>
  stockDay: number
  found: string[]
  trades: TradeRecord[]
  robe: 'plain' | 'robeRust' | 'robeCeladon' | 'robeInk'
  zone: 'mountain' | 'hollow'
  pos: [number, number, number]
  played: number
  tally: { foes: number; harmonies: number; parries: number; casts: number; gathered: number; earned: number }
}
export type Result<T = void> = { ok: true; value: T; note?: string } | { ok: false; why: string }
export const ok = <T>(value: T, note?: string): Result<T> => ({ ok: true, value, note })
export const no = (why: string): { ok: false; why: string } => ({ ok: false, why })

export function newGame(): GameState {
  return {
    tone: 1, stage: 0, lining: 0, breath: 0, hp: 100, pearls: 6, items: { riceCake: 2 }, chimes: [], worn: [null, null, null, null],
    quests: { m1: { step: 0, count: 0, done: false, times: 0 } }, flags: {}, time: 15.5, gathered: {}, sold: {}, stockDay: 0, found: [], trades: [],
    robe: 'plain', zone: 'mountain', pos: [-24.5, 20, 5], played: 0,
    tally: { foes: 0, harmonies: 0, parries: 0, casts: 0, gathered: 0, earned: 0 },
  }
}
export const dayOf = (s: GameState) => Math.floor((s.time - 5) / 24)
export const hourOf = (s: GameState) => s.time % 24
