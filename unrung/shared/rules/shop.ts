import { MERCHANTS, SELL_RATE } from '../data/merchants.ts'
import type { MerchantId, Ware } from '../data/merchants.ts'
import { CHIMES } from '../data/chimes.ts'
import { itemDef } from '../data/items.ts'
import type { ItemId } from '../data/items.ts'
import { addChime, owned } from './chimes.ts'
import { rung, rungName } from './cultivation.ts'
import { count, give, room, take } from './inventory.ts'
import { dayOf, no, ok } from './state.ts'
import type { GameState, Result } from './state.ts'

export const wareName = (w: Ware) => (w.chime ? CHIMES[w.chime].name : itemDef(w.item!).name)
const key = (m: MerchantId, w: Ware) => `${m}:${w.item ?? w.chime}`
export function restock(s: GameState) {
  if (dayOf(s) > s.stockDay) { s.stockDay = dayOf(s); s.sold = {} }
}
export function stockLeft(s: GameState, m: MerchantId, w: Ware): number {
  if (w.chime) return owned(s, w.chime) ? 0 : 1
  if (itemDef(w.item!).kind === 'robe') return count(s, w.item!) ? 0 : 1
  return w.stock - (s.sold[key(m, w)] ?? 0)
}
/** Choices in the story move prices a little. */
export function priceOf(s: GameState, m: MerchantId, w: Ware): number {
  const k = m === 'peng' && s.quests.s1?.done ? 0.85 : m === 'qiao' && s.flags.toldMo ? 0.9 : 1
  return Math.max(1, Math.round(w.price * k))
}
const log = (s: GameState, merchant: MerchantId, what: string, n: number, pearls: number) => {
  s.trades.unshift({ day: Math.max(0, dayOf(s)) + 1, merchant, what, n, pearls })
  s.trades.length = Math.min(s.trades.length, 24)
}
export function buy(s: GameState, m: MerchantId, index: number, n: number): Result<number> {
  restock(s)
  const w = MERCHANTS[m]?.wares[index]
  if (!w || !Number.isInteger(n) || n < 1) return no('That is not for sale.')
  if (w.stage && rung(s) < w.stage) return no(`Not sold below ${rungName(w.stage)}.`)
  if (stockLeft(s, m, w) < n) return no('Not enough in stock today.')
  const cost = priceOf(s, m, w) * n
  if (s.pearls < cost) return no(`You need ${cost - s.pearls} more pearls.`)
  if (w.item && room(s, w.item) < n) return no('You cannot carry that many.')
  s.pearls -= cost
  if (w.chime) addChime(s, w.chime)
  else { give(s, w.item!, n); s.sold[key(m, w)] = (s.sold[key(m, w)] ?? 0) + n }
  log(s, m, wareName(w), n, -cost)
  return ok(cost)
}
export const sellPrice = (id: ItemId) => Math.max(1, Math.floor(itemDef(id).value * SELL_RATE + 0.5))
export const willBuy = (m: MerchantId, id: ItemId) => {
  const k = itemDef(id).kind
  return k === 'material' || (k === 'consumable' && MERCHANTS[m].buys === 'all')
}
export function sell(s: GameState, m: MerchantId, id: ItemId, n: number): Result<number> {
  if (!Number.isInteger(n) || n < 1) return no('Choose how many to sell.')
  if (!willBuy(m, id)) return no('This merchant does not want that.')
  if (!take(s, id, n)) return no('You do not have that many.')
  const got = sellPrice(id) * n
  s.pearls += got
  s.tally.earned += got
  log(s, m, itemDef(id).name, n, got)
  return ok(got)
}
