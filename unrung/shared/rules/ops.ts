import { CHIMES } from '../data/chimes.ts'
import type { ChimeId } from '../data/chimes.ts'
import { ITEMS, itemDef } from '../data/items.ts'
import type { ItemId } from '../data/items.ts'
import { MERCHANTS } from '../data/merchants.ts'
import type { MerchantId } from '../data/merchants.ts'
import { feed, levelUp, wear } from './chimes.ts'
import { buy, sell, wareName } from './shop.ts'
import { ok } from './state.ts'
import type { GameState, Result } from './state.ts'
import { crushPearl, useItem } from './use.ts'

/** Everything a player may ask of their own satchel. Solo applies these in the page; co-op applies them on the server. */
export type Op =
  | { op: 'use'; item: ItemId } | { op: 'crush' } | { op: 'feed'; chime: ChimeId } | { op: 'wear'; chime: ChimeId | null; slot: number } | { op: 'level'; chime: ChimeId }
  | { op: 'buy'; shop: MerchantId; index: number; n: number } | { op: 'sell'; shop: MerchantId; item: ItemId; n: number }

export function applyOp(s: GameState, o: Op): Result<string> {
  const say = <T>(r: Result<T>, f: (v: T) => string): Result<string> => (r.ok ? ok(f(r.value)) : r)
  switch (o.op) {
    case 'use': return useItem(s, o.item)
    case 'crush': return say(crushPearl(s), (v) => `The pearl gives back ${v} breath.`)
    case 'feed': return say(feed(s, o.chime), () => `${CHIMES[o.chime].name} eats.`)
    case 'wear': return say(wear(s, o.chime, o.slot), () => (o.chime ? `You wear ${CHIMES[o.chime].name}.` : 'Slot cleared.'))
    case 'level': return say(levelUp(s, o.chime), (v) => `${CHIMES[o.chime].name} is tempered to ${v}.`)
    case 'buy': return say(buy(s, o.shop, o.index, o.n), (v) => `Bought ${wareName(MERCHANTS[o.shop].wares[o.index])}${o.n > 1 ? ' ×' + o.n : ''} for ${v}.`)
    case 'sell': return say(sell(s, o.shop, o.item, o.n), (v) => `Sold ${itemDef(o.item).name}${o.n > 1 ? ' ×' + o.n : ''} for ${v}.`)
  }
}
/** Checks the shape of an operation that arrived from outside. */
export function readOp(v: unknown): Op | null {
  const o = v as Record<string, unknown>
  if (!o || typeof o !== 'object') return null
  const item = typeof o.item === 'string' && Object.hasOwn(ITEMS, o.item) ? (o.item as ItemId) : null, chime = typeof o.chime === 'string' && Object.hasOwn(CHIMES, o.chime) ? (o.chime as ChimeId) : null
  const shop = typeof o.shop === 'string' && Object.hasOwn(MERCHANTS, o.shop) ? (o.shop as MerchantId) : null, int = (x: unknown, a: number, b: number) => typeof x === 'number' && Number.isInteger(x) && x >= a && x <= b
  switch (o.op) {
    case 'use': return item ? { op: 'use', item } : null
    case 'crush': return { op: 'crush' }
    case 'feed': case 'level': return chime ? { op: o.op, chime } : null
    case 'wear': return (chime || o.chime === null) && int(o.slot, 0, 3) ? { op: 'wear', chime, slot: o.slot as number } : null
    case 'buy': return shop && int(o.index, 0, 63) && int(o.n, 1, 40) ? { op: 'buy', shop, index: o.index as number, n: o.n as number } : null
    case 'sell': return shop && item && int(o.n, 1, 40) ? { op: 'sell', shop, item, n: o.n as number } : null
  }
  return null
}
