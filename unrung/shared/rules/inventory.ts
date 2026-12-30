import { ITEMS, itemDef } from '../data/items.ts'
import type { ItemId } from '../data/items.ts'
import { maxBreath, maxHp } from './cultivation.ts'
import { no, ok } from './state.ts'
import type { GameState, Result } from './state.ts'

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

export function useItem(s: GameState, id: ItemId): Result<string> {
  const d = itemDef(id)
  if (d.kind === 'robe') {
    if (!count(s, id)) return no('You do not have that robe.')
    s.robe = s.robe === id ? 'plain' : (id as GameState['robe'])
    return ok(s.robe === 'plain' ? 'You change back into your work clothes.' : `You put on the ${d.name}.`)
  }
  if (!d.use) return no(`${d.name} cannot be used directly.`)
  if (!count(s, id)) return no(`You have no ${d.name.toLowerCase()} left.`)
  const { hp = 0, breath = 0 } = d.use
  if (hp && s.hp >= maxHp(s)) return no('You are already in full health.')
  if (breath && s.breath >= maxBreath(s)) return no('Your hollow is already full.')
  take(s, id)
  s.hp = Math.min(maxHp(s), s.hp + hp)
  s.breath = Math.min(maxBreath(s), s.breath + breath)
  return ok(hp ? `Health restored: ${hp}.` : `Breath restored: ${breath}.`)
}
/** Pearls are pressed breath: crushing one gives it back. */
export const PEARL_BREATH = 12
export function crushPearl(s: GameState): Result<number> {
  if (!s.flags.awake) return no('You do not know how to draw breath from a pearl yet.')
  if (s.pearls < 1) return no('You have no pearls.')
  if (s.breath >= maxBreath(s) - 0.5) return no('Your hollow is already full.')
  s.pearls--
  s.breath = Math.min(maxBreath(s), s.breath + PEARL_BREATH)
  return ok(PEARL_BREATH)
}
export const itemsOf = (s: GameState, kind: string) => (Object.keys(ITEMS) as ItemId[]).filter((id) => itemDef(id).kind === kind && count(s, id) > 0)
