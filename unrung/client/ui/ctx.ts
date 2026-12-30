import type { QuestId } from '../../shared/data/quests.ts'
import type { Op } from '../../shared/rules/ops.ts'
import type { GameState } from '../../shared/rules/state.ts'
import type { Sound } from '../audio/audio.ts'
import type { Game } from '../game/game.ts'
import type { Settings } from '../game/store.ts'
import type { Net } from '../net/net.ts'

export type Tab = 'self' | 'satchel' | 'chimes' | 'journal' | 'map' | 'company' | 'settings'
/** What every panel may use. */
export interface Ctx {
  game: Game; net: Net; snd: Sound; set: Settings
  /** The satchel a panel should show: the company's in Company and on the Stair, yours elsewhere. */
  s(): GameState
  op(o: Op): void
  redraw(): void
  close(): void
  open(t: Tab): void
  confirm(title: string, text: string, yes: string, f: () => void, bad?: boolean): void
  toast(text: string, kind?: 'item' | 'warn' | 'good' | 'info'): void
  applySettings(): void
  breakthrough(): void
  /** A dialog above everything else. `held` true means it cannot be dismissed yet. */
  push(el: HTMLElement, held?: () => boolean): void
  pop(): void
  track(id: QuestId): void
  shop(m: 'peng' | 'qiao'): void
  sel: Record<string, string>
}
