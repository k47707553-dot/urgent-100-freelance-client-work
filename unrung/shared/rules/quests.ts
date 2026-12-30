import { QUESTS, QUEST_IDS, questDef } from '../data/quests.ts'
import type { GoalType, QuestId, Step } from '../data/quests.ts'
import type { ItemId } from '../data/items.ts'
import { addChime, owned } from './chimes.ts'
import { rung } from './cultivation.ts'
import { count, give, take } from './inventory.ts'
import type { GameState } from './state.ts'

export interface QuestNews { kind: 'start' | 'step' | 'done'; id: QuestId }
export const stepOf = (s: GameState, id: QuestId): Step | null => {
  const p = s.quests[id]
  return p && !p.done ? questDef(id).steps[p.step] ?? null : null
}
export const isOpen = (s: GameState, id: QuestId) => !!s.quests[id] && !s.quests[id]!.done
export const isDone = (s: GameState, id: QuestId) => !!s.quests[id]?.done
export const atStep = (s: GameState, id: QuestId, step: number) => isOpen(s, id) && s.quests[id]!.step === step
export function available(s: GameState, id: QuestId): boolean {
  const d = questDef(id), p = s.quests[id]
  if (p && (!p.done || d.kind !== 'repeat')) return false
  return (!d.needs?.quest || isDone(s, d.needs.quest as QuestId)) && rung(s) >= (d.needs?.stage ?? 0)
}
export function start(s: GameState, id: QuestId): QuestNews[] {
  const p = s.quests[id]
  if (p && !p.done) return []
  s.quests[id] = { step: 0, count: 0, done: false, times: p?.times ?? 0 }
  return [{ kind: 'start', id }, ...settle(s)]
}
/** Progress shown to the player. Goals about possessions read the world directly, so they never drift. */
export function progress(s: GameState, id: QuestId): [number, number] {
  const st = stepOf(s, id)
  if (!st) return [0, 0]
  const n = st.n ?? 1
  if (st.type === 'have') return [Math.min(n, count(s, st.target as ItemId)), n]
  if (st.type === 'stage') return [rung(s) >= +st.target ? 1 : 0, 1]
  if (st.type === 'wear') return [s.worn.includes(st.target as never) ? 1 : 0, 1]
  if (st.type === 'find') return [Math.min(n, s.found.filter((f) => f.startsWith(st.target + ':')).length), n]
  return [s.quests[id]!.count, n]
}
function finish(s: GameState, id: QuestId): QuestNews[] {
  const d = questDef(id), p = s.quests[id]!
  p.done = true
  p.times++
  s.pearls += d.reward.pearls ?? 0
  s.tally.earned += d.reward.pearls ?? 0
  for (const [k, n] of Object.entries(d.reward.items ?? {})) give(s, k as ItemId, n)
  if (d.reward.chime && !owned(s, d.reward.chime)) addChime(s, d.reward.chime)
  return [{ kind: 'done', id }, ...(d.next ? start(s, d.next as QuestId) : [])]
}
/** Advances every step that is already satisfied. Safe to call at any time. */
export function settle(s: GameState): QuestNews[] {
  const news: QuestNews[] = []
  for (const id of QUEST_IDS) {
    for (let guard = 0; guard < 12 && isOpen(s, id); guard++) {
      const [have, need] = progress(s, id)
      if (have < need) break
      const p = s.quests[id]!
      p.step++
      p.count = 0
      if (p.step >= QUESTS[id].steps.length) news.push(...finish(s, id))
      else news.push({ kind: 'step', id })
    }
  }
  return news
}
/** Reports something that happened. Only the current step of each open quest listens. */
export function report(s: GameState, type: GoalType, target: string, n = 1): QuestNews[] {
  for (const id of QUEST_IDS) {
    const st = stepOf(s, id)
    if (!st || st.type !== type || (st.target !== target && st.target !== '*')) continue
    if (st.take) {
      const prev = questDef(id).steps[s.quests[id]!.step - 1]
      if (!take(s, prev.target as ItemId, prev.n ?? 1)) { s.quests[id]!.step--; continue }
    }
    s.quests[id]!.count = Math.min(st.n ?? 1, s.quests[id]!.count + n)
  }
  return settle(s)
}
