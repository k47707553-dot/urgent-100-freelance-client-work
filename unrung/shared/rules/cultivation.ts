import { count, take } from './inventory.ts'
import { no, ok } from './state.ts'
import type { GameState, Result } from './state.ts'
import type { ItemId } from '../data/items.ts'

export const STAGES = ['Hushed', 'Murmuring', 'Clear', 'Ringing'] as const
/** Ren's aptitude is fixed: a clay hollow, 38 parts in 100. */
export const HOLLOW = { grade: 'Clay', capacity: 38, scale: [['Jade', 88], ['Bronze', 65], ['Clay', 35], ['Reed', 15]] as [string, number][] }

/** Position on a single ladder: 0..3 First Tone, 4 Second Tone. */
export const rung = (s: GameState) => (s.tone === 2 ? 4 : s.stage)
export const rankName = (s: GameState) => (s.tone === 2 ? 'Second Tone, Hushed' : `First Tone, ${STAGES[s.stage]}`)
export const rungName = (r: number) => (r >= 4 ? 'Second Tone' : STAGES[r])
export const maxHp = (s: GameState) => 100 + rung(s) * 20
/** The hollow keeps its share; lining it makes each breath denser. */
export const maxBreath = (s: GameState) => (s.flags.awake ? HOLLOW.capacity + rung(s) * 7 : 0)
export const breathRegen = (s: GameState) => 0.35 + rung(s) * 0.12
export const strikePower = (s: GameState) => 9 + rung(s) * 2.5
export const wornSlots = (s: GameState) => [2, 3, 3, 4, 4][rung(s)]
export const chimePower = (s: GameState) => 1 + rung(s) * 0.12

export interface Breakthrough { lining: number; reagent: ItemId; n: number; quest?: 'm9' }
export const BREAKTHROUGHS: Breakthrough[] = [
  { lining: 60, reagent: 'lotus', n: 1 },
  { lining: 110, reagent: 'lotus', n: 1 },
  { lining: 170, reagent: 'lotus', n: 2 },
  { lining: 240, reagent: 'marrow', n: 1, quest: 'm9' },
]
export const nextBreak = (s: GameState): Breakthrough | null => BREAKTHROUGHS[rung(s)] ?? null

export const TEMPER_COST = 3
/** One second of tempering. Breath goes in, lining comes out. */
export function temper(s: GameState, dt: number, place: number): Result<number> {
  const b = nextBreak(s)
  if (!s.flags.awake) return no('Your hollow has not been opened yet.')
  if (!b) return no('The Second Tone is as far as this chapter goes.')
  if (s.lining >= b.lining) return no('The lining is complete. It is time to break through.')
  const spend = Math.min(s.breath, TEMPER_COST * dt)
  if (spend <= 0.001) return no('Your hollow is empty. Rest, drink tea, or crush a pearl.')
  s.breath -= spend
  const gain = Math.min(b.lining - s.lining, (spend / TEMPER_COST) * 1.6 * place)
  s.lining += gain
  return ok(gain)
}
export function canBreak(s: GameState): Result {
  const b = nextBreak(s)
  if (!b) return no('The Second Tone is as far as this chapter goes.')
  if (b.quest && !s.quests[b.quest]?.done) return no('You are not ready. Something on the mountain is unfinished.')
  if (s.lining < b.lining) return no('The lining is not complete.')
  if (count(s, b.reagent) < b.n) return no(b.reagent === 'lotus' ? `Needs ${b.n} clearwater lotus.` : 'Needs bell marrow.')
  if (s.breath < maxBreath(s) * 0.8) return no('Needs at least 80% breath.')
  return ok(undefined)
}
/** `hits` is how many of the three rings were struck in time. */
export function breakThrough(s: GameState, hits: number): Result<boolean> {
  const can = canBreak(s)
  if (!can.ok) return can
  const b = nextBreak(s)!
  take(s, b.reagent, b.n)
  if (hits < 2) {
    s.lining = b.lining * 0.7
    s.breath *= 0.4
    return ok(false)
  }
  s.lining = 0
  if (s.tone === 1 && s.stage < 3) s.stage++
  else { s.tone = 2; s.stage = 0 }
  s.hp = maxHp(s)
  s.breath = maxBreath(s)
  return ok(true)
}
