import { ITEMS, itemDef } from '../data/items.ts'
import type { ItemId } from '../data/items.ts'
import type { GameState } from './state.ts'

export const count = (s: GameState, id: ItemId) => s.items[id] ?? 0
export const room = (s: GameState, id: ItemId) => itemDef(id).stack - count(s, id)

/** Adds up to the stack limit and returns how many fitted. */
export function give(s: GameState, id: ItemId, n = 1): number {
  const fit = Math.max(0, Math.min(n, room(s, id)))
  if (fit) s.items[id] = count(s, id) + fit
  return fit
}
export function take(s: GameState, id: ItemId, n = 1): boolean {
  const have = count(s, id)
  if (have < n) return false
  if (have === n) delete s.items[id]; else s.items[id] = have - n
  return true
}
export const hasAll = (s: GameState, need: Partial<Record<ItemId, number>>) => Object.entries(need).every(([k, n]) => count(s, k as ItemId) >= n!)

export const itemsOf = (s: GameState, kind: string) => (Object.keys(ITEMS) as ItemId[]).filter((id) => itemDef(id).kind === kind && count(s, id) > 0)
