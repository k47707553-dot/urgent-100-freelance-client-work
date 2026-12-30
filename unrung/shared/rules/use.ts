import { itemDef } from '../data/items.ts'
import type { ItemId } from '../data/items.ts'
import { maxBreath, maxHp } from './cultivation.ts'
import { count, take } from './inventory.ts'
import { no, ok } from './state.ts'
import type { GameState, Result } from './state.ts'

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
