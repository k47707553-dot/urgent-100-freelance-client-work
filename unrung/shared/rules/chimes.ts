import { CHIMES, MAX_LEVEL, levelCost } from '../data/chimes.ts'
import type { ChimeId } from '../data/chimes.ts'
import type { ItemId } from '../data/items.ts'
import { ITEMS } from '../data/items.ts'
import { count, hasAll, take } from './inventory.ts'
import { rung, wornSlots, rungName } from './cultivation.ts'
import { no, ok } from './state.ts'
import type { GameState, OwnedChime, Result } from './state.ts'

export const FEED = 40
/** Satiety lost per in-game hour, and per sounding. */
export const HUNGER_HOUR = 1.1
export const HUNGER_USE = 1.2
export const owned = (s: GameState, id: ChimeId): OwnedChime | undefined => s.chimes.find((c) => c.id === id)
export const levelPower = (level: number) => 1 + (level - 1) * 0.2
export const hungerPower = (satiety: number) => (satiety <= 0 ? 0 : satiety < 25 ? 0.6 : 1)
export const mood = (satiety: number) => (satiety <= 0 ? 'Silent' : satiety < 25 ? 'Hungry' : satiety < 70 ? 'Settled' : 'Content')

export function addChime(s: GameState, id: ChimeId): boolean {
  if (owned(s, id)) return false
  s.chimes.push({ id, level: 1, satiety: 60 })
  return true
}
export function feed(s: GameState, id: ChimeId): Result<number> {
  const c = owned(s, id)
  if (!c) return no('You do not carry that chime.')
  if (c.satiety >= 99) return no(`${CHIMES[id].name} is full.`)
  const food = CHIMES[id].food
  if (!take(s, food)) return no(`${CHIMES[id].name} eats ${ITEMS[food].name.toLowerCase()}. You have none.`)
  c.satiety = Math.min(100, c.satiety + FEED)
  return ok(c.satiety)
}
export function hunger(s: GameState, hours: number) { for (const c of s.chimes) c.satiety = Math.max(0, c.satiety - HUNGER_HOUR * hours) }

export function wear(s: GameState, id: ChimeId | null, slot: number): Result {
  if (slot < 0 || slot >= wornSlots(s)) return no('That slot opens at a later stage.')
  if (id) {
    if (!owned(s, id)) return no('You do not carry that chime.')
    if (CHIMES[id].rank > s.tone) return no(`${CHIMES[id].name} needs the Second Tone.`)
    const at = s.worn.indexOf(id)
    if (at >= 0) s.worn[at] = s.worn[slot]
  }
  s.worn[slot] = id
  return ok(undefined)
}
export function levelUp(s: GameState, id: ChimeId): Result<number> {
  const c = owned(s, id)
  if (!c) return no('You do not carry that chime.')
  if (c.level >= MAX_LEVEL) return no('This chime is fully tempered.')
  if (c.level > rung(s)) return no(`Reach ${rungName(c.level)} before tempering it further.`)
  const { pearls, ...mats } = levelCost(c.level)
  if (s.pearls < pearls) return no(`Needs ${pearls} pearls.`)
  if (!hasAll(s, mats)) return no('You are missing materials.')
  s.pearls -= pearls
  for (const [k, n] of Object.entries(mats)) take(s, k as ItemId, n)
  return ok(++c.level)
}

export function canCast(s: GameState, id: ChimeId): Result {
  const r = CHIMES[id].recipe
  if (!r) return no('No mould exists for this chime.')
  if (owned(s, id)) return no('You already carry this chime.')
  if (rung(s) < r.stage) return no(`Needs ${rungName(r.stage)}.`)
  for (const [k, n] of Object.entries(r.items)) if (count(s, k as ItemId) < n!) return no(`Needs ${n} ${ITEMS[k as ItemId].name.toLowerCase()}.`)
  if (s.pearls < r.pearls) return no(`Needs ${r.pearls} pearls.`)
  if (s.breath < r.breath) return no(`Needs ${r.breath} breath.`)
  return ok(undefined)
}
/** `strike` 0..1 is how well the hammer blow was timed; a perfect blow adds 30 points. Each failure teaches: +8, up to three. */
export const castOdds = (s: GameState, id: ChimeId, strike: number) => Math.min(1, (CHIMES[id].recipe?.odds ?? 0) + strike * 0.3 + Math.min(3, s.flags['fail_' + id] ?? 0) * 0.08)
export function cast(s: GameState, id: ChimeId, strike: number, roll: number): Result<boolean> {
  const can = canCast(s, id)
  if (!can.ok) return can
  const r = CHIMES[id].recipe!
  const good = roll < castOdds(s, id, strike)
  s.breath -= r.breath
  s.pearls -= good ? r.pearls : Math.ceil(r.pearls / 2)
  for (const [k, n] of Object.entries(r.items)) take(s, k as ItemId, good ? n! : Math.ceil(n! / 2))
  if (good) { addChime(s, id); s.tally.casts++ } else s.flags['fail_' + id] = (s.flags['fail_' + id] ?? 0) + 1
  return ok(good)
}
