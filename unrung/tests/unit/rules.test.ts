import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newGame } from '../../shared/rules/state.ts'
import { count, give, take } from '../../shared/rules/inventory.ts'
import { crushPearl, useItem } from '../../shared/rules/use.ts'
import { breakThrough, canBreak, maxBreath, maxHp, nextBreak, rung, temper, wornSlots } from '../../shared/rules/cultivation.ts'
import { addChime, cast, castOdds, feed, hunger, levelUp, owned, wear } from '../../shared/rules/chimes.ts'
import { buy, priceOf, restock, sell, stockLeft } from '../../shared/rules/shop.ts'
import { atStep, available, isDone, report, settle, start, stepOf } from '../../shared/rules/quests.ts'
import { decode, encode, readSlot, sanitise, writeSlot } from '../../shared/rules/save.ts'
import type { Store } from '../../shared/rules/save.ts'
import { MERCHANTS } from '../../shared/data/merchants.ts'
import { CHIMES, CHIME_IDS } from '../../shared/data/chimes.ts'
import { ITEMS, ITEM_IDS, itemDef } from '../../shared/data/items.ts'
import type { ItemId } from '../../shared/data/items.ts'
import { NODES_D, TALK, talkNode } from '../../shared/data/dialogue.ts'
import { NPC_IDS } from '../../shared/data/npcs.ts'
import { QUESTS, QUEST_IDS, questDef } from '../../shared/data/quests.ts'
import { NODES } from '../../shared/data/world.ts'
import { FOES } from '../../shared/data/foes.ts'

const awake = () => { const s = newGame(); s.flags.awake = 1; s.breath = maxBreath(s); return s }

test('items respect stack limits and never go negative', () => {
  const s = newGame()
  assert.equal(give(s, 'salve', 99), 12)
  assert.equal(give(s, 'salve', 1), 0)
  assert.equal(take(s, 'salve', 13), false)
  assert.equal(count(s, 'salve'), 12)
  assert.ok(take(s, 'salve', 12)); assert.ok(!('salve' in s.items))
})
test('consumables refuse to be wasted', () => {
  const s = awake()
  assert.equal(useItem(s, 'riceCake').ok, false)
  s.hp = 50; assert.ok(useItem(s, 'riceCake').ok); assert.equal(s.hp, 85); assert.equal(count(s, 'riceCake'), 1)
  assert.equal(crushPearl(s).ok, false); s.breath = 0; assert.ok(crushPearl(s).ok); assert.equal(s.pearls, 5); assert.equal(s.breath, 12)
})
test('tempering turns breath into lining, and stops when either runs out', () => {
  const s = awake(), b0 = s.breath
  assert.ok(temper(s, 1, 1).ok)
  assert.ok(Math.abs(s.breath - (b0 - 3)) < 1e-9 && Math.abs(s.lining - 1.6) < 1e-9)
  s.breath = 0; assert.equal(temper(s, 1, 1).ok, false)
  s.breath = 30; s.lining = 60; assert.equal(temper(s, 1, 1).ok, false)
  assert.equal(temper(newGame(), 1, 1).ok, false)
})
test('the full ladder: every breakthrough, its costs and its gate', () => {
  const s = awake()
  for (let r = 0; r < 4; r++) {
    const b = nextBreak(s)!
    assert.equal(canBreak(s).ok, false)
    s.lining = b.lining; give(s, b.reagent, b.n); s.breath = maxBreath(s)
    if (b.quest) { assert.equal(canBreak(s).ok, false); s.quests.m9 = { step: 3, count: 0, done: true, times: 1 } }
    const hp = maxHp(s), cap = maxBreath(s)
    const bad = structuredClone(s), fail = breakThrough(bad, 1)
    assert.ok(fail.ok && !fail.value); assert.equal(rung(bad), r); assert.ok(bad.lining < b.lining && bad.lining > 0); assert.equal(count(bad, b.reagent), 0)
    const good = breakThrough(s, 2); assert.ok(good.ok && good.value)
    assert.equal(rung(s), r + 1); assert.ok(maxHp(s) > hp && maxBreath(s) > cap); assert.equal(s.lining, 0)
  }
  assert.equal(nextBreak(s), null); assert.equal(s.tone, 2); assert.equal(wornSlots(s), 4)
})
test('chimes: wearing, swapping, feeding, hunger', () => {
  const s = awake()
  addChime(s, 'firstlight'); addChime(s, 'reedstep'); addChime(s, 'twintongue')
  assert.equal(addChime(s, 'firstlight'), false)
  assert.ok(wear(s, 'firstlight', 0).ok && wear(s, 'reedstep', 1).ok)
  assert.equal(wear(s, 'firstlight', 2).ok, false); assert.equal(wear(s, 'bronzeskin', 0).ok, false); assert.equal(wear(s, 'twintongue', 0).ok, false)
  assert.ok(wear(s, 'firstlight', 1).ok); assert.deepEqual(s.worn, ['reedstep', 'firstlight', null, null])
  assert.equal(feed(s, 'firstlight').ok, false); give(s, 'dewgrass', 3); assert.ok(feed(s, 'firstlight').ok); assert.equal(owned(s, 'firstlight')!.satiety, 100)
  assert.equal(feed(s, 'firstlight').ok, false); assert.equal(count(s, 'dewgrass'), 2)
  hunger(s, 500); assert.equal(owned(s, 'firstlight')!.satiety, 0)
})
test('casting: odds, success and failure costs, learning from failure', () => {
  const s = awake(); s.pearls = 100; s.breath = 38; give(s, 'copperGrit', 10); give(s, 'resin', 10)
  assert.equal(castOdds(s, 'emberthroat', 1), 1)
  const f = cast(s, 'emberthroat', 0, 0.99); assert.ok(f.ok && !f.value)
  assert.equal(count(s, 'copperGrit'), 9); assert.equal(s.pearls, 97); assert.ok(castOdds(s, 'emberthroat', 0) > 0.75); assert.ok(!owned(s, 'emberthroat'))
  const g = cast(s, 'emberthroat', 1, 0.99); assert.ok(g.ok && g.value && owned(s, 'emberthroat'))
  assert.equal(count(s, 'copperGrit'), 7); assert.equal(s.pearls, 92); assert.equal(cast(s, 'emberthroat', 1, 0).ok, false)
})
test('tempering a chime needs stage, pearls and materials', () => {
  const s = awake(); addChime(s, 'firstlight'); assert.equal(levelUp(s, 'firstlight').ok, false)
  s.stage = 1; s.pearls = 10; assert.equal(levelUp(s, 'firstlight').ok, false); give(s, 'copperGrit', 4); give(s, 'horn', 1)
  assert.ok(levelUp(s, 'firstlight').ok); assert.equal(owned(s, 'firstlight')!.level, 2); assert.equal(s.pearls, 0); assert.equal(count(s, 'horn'), 0)
})
test('shop: money, stock, capacity, restock and history', () => {
  const s = awake(); s.pearls = 20
  assert.equal(buy(s, 'peng', 0, 6).ok, false); assert.ok(buy(s, 'peng', 0, 5).ok); assert.equal(s.pearls, 0); assert.equal(count(s, 'riceCake'), 7)
  s.pearls = 999; assert.equal(buy(s, 'peng', 0, 4).ok, false); assert.ok(buy(s, 'peng', 0, 3).ok); assert.equal(stockLeft(s, 'peng', MERCHANTS.peng.wares[0]), 0)
  for (const bad of [0, -1, 1.5, NaN]) { assert.equal(buy(s, 'peng', 1, bad).ok, false); assert.equal(sell(s, 'peng', 'riceCake', bad).ok, false) }
  s.time += 24; restock(s); assert.equal(stockLeft(s, 'peng', MERCHANTS.peng.wares[0]), 8)
  assert.ok(buy(s, 'qiao', 0, 1).ok && owned(s, 'reedstep')); assert.equal(buy(s, 'qiao', 0, 1).ok, false); assert.equal(buy(s, 'qiao', 1, 1).ok, false)
  assert.equal(sell(s, 'qiao', 'riceCake', 1).ok, false); assert.equal(sell(s, 'peng', 'clapper', 1).ok, false)
  const p = s.pearls; give(s, 'horn', 2); const r = sell(s, 'qiao', 'horn', 2); assert.ok(r.ok); assert.equal(s.pearls, p + 4); assert.equal(s.trades[0].n, 2)
})
test('nothing can be bought and resold at a profit, at any price in the game', () => {
  const s = awake(); s.quests.s1 = { step: 2, count: 0, done: true, times: 1 }; s.flags.toldMo = 1
  for (const m of ['peng', 'qiao'] as const) for (const w of MERCHANTS[m].wares) if (w.item) { const v = Math.max(1, Math.floor(itemDef(w.item).value * 0.4 + 0.5)); assert.ok(priceOf(s, m, w) > v, w.item) }
})
test('the whole story can be completed from a new game', () => {
  const s = newGame(); settle(s)
  const talk = (n: string) => report(s, 'talk', n)
  const have = (i: ItemId, n: number) => { give(s, i, n); settle(s) }
  talk('tuo'); report(s, 'use', 'riteBell'); s.flags.awake = 1; addChime(s, 'firstlight'); talk('sui'); assert.ok(isDone(s, 'm1'))
  talk('tuo'); have('dewgrass', 3); feed(s, 'firstlight'); report(s, 'feed', 'firstlight'); wear(s, 'firstlight', 0); settle(s); assert.ok(isDone(s, 'm2'))
  talk('hai'); report(s, 'hit', 'post', 6); report(s, 'sound', 'firstlight'); report(s, 'sound', 'firstlight'); talk('hai'); assert.ok(isDone(s, 'm3'))
  report(s, 'reach', 'bamboo'); for (let i = 0; i < 3; i++) report(s, 'kill', 'bristleback'); report(s, 'use', 'deadBell'); talk('wen'); assert.ok(isDone(s, 'm4'))
  talk('tuo'); have('copperGrit', 2); have('resin', 2); report(s, 'cast', 'emberthroat'); assert.ok(isDone(s, 'm5'))
  report(s, 'reach', 'spring'); s.stage = 1; settle(s); talk('zhi'); assert.ok(isDone(s, 'm6'))
  report(s, 'use', 'caveDoor'); report(s, 'use', 'caveSolved'); report(s, 'kill', 'hushwarden'); report(s, 'use', 'clapper'); assert.ok(isDone(s, 'm8'))
  talk('sui'); report(s, 'use', 'greatBell'); talk('tuo'); assert.ok(isDone(s, 'm9')); assert.equal(count(s, 'robeInk'), 1)
})
test('side quests hand over items, repeatables repeat, stones count from discoveries', () => {
  const s = newGame(); for (const q of ['m3', 'm4', 'm5'] as const) s.quests[q] = { step: 9, count: 0, done: true, times: 1 }
  start(s, 's1'); give(s, 'crate'); settle(s); assert.ok(atStep(s, 's1', 1)); report(s, 'talk', 'peng'); assert.ok(isDone(s, 's1')); assert.equal(count(s, 'crate'), 0)
  start(s, 's2'); give(s, 'moonmoss', 3); settle(s); take(s, 'moonmoss', 1); report(s, 'talk', 'wen'); assert.ok(atStep(s, 's2', 0), 'spent items send you back'); give(s, 'moonmoss', 1); settle(s); report(s, 'talk', 'wen'); assert.ok(isDone(s, 's2') && owned(s, 'dewmother'))
  start(s, 's3'); for (let i = 1; i <= 6; i++) s.found.push('stone:st' + i); settle(s); assert.ok(atStep(s, 's3', 1))
  assert.ok(available(s, 'r1')); start(s, 'r1'); report(s, 'kill', 'stalker', 5); report(s, 'use', 'board'); assert.ok(isDone(s, 'r1') && available(s, 'r1')); start(s, 'r1'); assert.equal(stepOf(s, 'r1')!.type, 'kill')
})
test('content is consistent: links, recipes, sources, rewards', () => {
  for (const [k, n] of Object.entries(NODES_D)) { assert.ok(n.lines.length, k); for (const a of n.ask ?? []) if (a.to) assert.ok(NODES_D[a.to], `${k} -> ${a.to}`) }
  for (const id of NPC_IDS) { assert.ok(!TALK[id].at(-1)!.if, id); assert.ok(NODES_D[talkNode(newGame(), id)]) ; for (const e of TALK[id]) assert.ok(NODES_D[e.node], e.node) }
  const got = new Set<string>([...NODES.map((n) => n.item), ...Object.values(FOES).flatMap((f) => f.drops.map((d) => d.id)), ...Object.values(MERCHANTS).flatMap((m) => m.wares.map((w) => w.item ?? ''))])
  for (const c of CHIME_IDS) { assert.ok(got.has(CHIMES[c].food), c); for (const i of Object.keys(CHIMES[c].recipe?.items ?? {})) assert.ok(got.has(i), i) }
  for (const q of QUEST_IDS) { const d = questDef(q); if (d.next) assert.ok(d.next in QUESTS); for (const st of d.steps) if (st.type === 'have') assert.ok(st.target in ITEMS) }
  for (const i of ITEM_IDS) assert.ok(itemDef(i).text && itemDef(i).source && itemDef(i).stack > 0)
})

const mem = (): Store & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), del: (k) => void m.delete(k) } }
test('saves round-trip exactly', () => {
  const s = awake(); addChime(s, 'firstlight'); wear(s, 'firstlight', 0); give(s, 'horn', 3); s.found.push('stone:st1'); s.pos = [1, 2, 3]
  const r = decode(encode(s, 5)); assert.ok(r.ok && r.value.savedAt === 5); if (r.ok) assert.deepEqual(r.value.state, s)
})
test('a damaged save falls back to its backup, and never replaces a good one', () => {
  const st = mem(), s = awake(); s.pearls = 11; assert.ok(writeSlot(st, 0, s, 1).ok); s.pearls = 22; assert.ok(writeSlot(st, 0, s, 2).ok)
  st.m.set('unrung.save.0', st.m.get('unrung.save.0')!.replace('"pearls":22', '"pearls":99999'))
  const r = readSlot(st, 0)!; assert.ok(r.ok && r.value.recovered && r.value.state.pearls === 11)
  s.pearls = 33; writeSlot(st, 0, s, 3); assert.ok(decode(st.m.get('unrung.save.0.bak')!).ok, 'the damaged file must not become the backup')
  st.m.set('unrung.save.0', '{'); st.m.set('unrung.save.0.bak', 'nope'); assert.equal(readSlot(st, 0)!.ok, false); assert.equal(readSlot(st, 1), null)
})
test('hostile or old save data is repaired field by field', () => {
  const s = sanitise({ tone: 9, stage: 99, pearls: -5, items: { horn: 1e9, bogus: 3 }, chimes: [{ id: 'firstlight', level: 50, satiety: NaN }, { id: 'nope' }, { id: 'firstlight' }], worn: ['firstlight', 'firstlight', 'x'], quests: { zz: {}, m1: { step: 77 } }, pos: [NaN, 0, 0], hp: 1e9, robe: 'robeInk', trades: [{ what: '<b>' }] })
  assert.equal(s.stage, 3); assert.equal(s.pearls, 0); assert.equal(s.items.horn, 40); assert.equal(s.chimes.length, 1); assert.equal(s.chimes[0].level, 3); assert.deepEqual(s.worn, ['firstlight', null, null, null]); assert.equal(s.robe, 'plain'); assert.ok(s.hp <= maxHp(s)); assert.equal(s.trades.length, 0)
  const v1 = JSON.parse(encode(awake(), 1)); delete v1.data.trades; delete v1.data.tally; v1.version = 1
  assert.equal(decode(JSON.stringify(v1)).ok, false, 'checksum still applies')
  assert.equal(decode(JSON.stringify({ ...v1, version: 99 })).ok, false)
})
test('storage that refuses writes is reported, not hidden', () => {
  const st = mem(); st.set = () => { throw new Error('quota') }
  const r = writeSlot(st, 0, awake(), 1); assert.ok(!r.ok && r.why.includes('quota'))
})
