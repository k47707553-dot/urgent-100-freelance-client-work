import { CHIMES, CHIME_IDS, MAX_LEVEL, NEXT_TONE, TONES, levelCost } from '../../shared/data/chimes.ts'
import type { ChimeId, Tone } from '../../shared/data/chimes.ts'
import { DEEDS } from '../../shared/data/deeds.ts'
import { FOES } from '../../shared/data/foes.ts'
import { ITEM_IDS, itemDef } from '../../shared/data/items.ts'
import type { ItemId, ItemKind } from '../../shared/data/items.ts'
import { MERCHANTS } from '../../shared/data/merchants.ts'
import type { MerchantId } from '../../shared/data/merchants.ts'
import { NPCS } from '../../shared/data/npcs.ts'
import type { NpcId } from '../../shared/data/npcs.ts'
import { QUEST_IDS, questDef } from '../../shared/data/quests.ts'
import type { QuestId } from '../../shared/data/quests.ts'
import { STONES } from '../../shared/data/world.ts'
import { mood, owned } from '../../shared/rules/chimes.ts'
import { HOLLOW, canBreak, chimePower, maxBreath, maxHp, nextBreak, rankName, rung, rungName, strikePower, wornSlots } from '../../shared/rules/cultivation.ts'
import { count } from '../../shared/rules/inventory.ts'
import { available, isDone, isOpen, progress, stepOf } from '../../shared/rules/quests.ts'
import { priceOf, sellPrice, stockLeft, wareName, willBuy } from '../../shared/rules/shop.ts'
import { DEFAULTS } from '../game/store.ts'
import type { Settings } from '../game/store.ts'
import type { Ctx } from './ctx.ts'
import { chimeIcon, clock, h, itemIcon, pearl, span, toneIcon } from './dom.ts'

const btn = (text: string | Node, cls: string, f: () => void, off = false, k = '') => h('button.btn', { class: cls, onclick: f, disabled: off, 'data-k': k || (typeof text === 'string' ? text : ''), type: 'button' }, text)
const meter = (k: number, c = '') => h('div.meter', null, h('i', { style: { width: Math.max(0, Math.min(1, k)) * 100 + '%', ...(c ? { '--c': c } : {}) } }))
const KINDS: [ItemKind | 'all', string][] = [['all', 'Everything'], ['consumable', 'Food and medicine'], ['material', 'Materials'], ['robe', 'Robes'], ['quest', 'Keepsakes']]

export function satchel(c: Ctx): Node[] {
  const s = c.s(), f = (c.sel.kind ?? 'all') as ItemKind | 'all', ids = ITEM_IDS.filter((i) => count(s, i) && (f === 'all' || itemDef(i).kind === f)); let id = c.sel.item as ItemId; if (!ids.includes(id)) id = ids[0]
  const d = id && itemDef(id), need = id ? CHIME_IDS.filter((q) => owned(s, q) && CHIMES[q].food === id).map((q) => CHIMES[q].name) : []
  return [h('div.filters', { role: 'group', 'aria-label': 'Show' }, KINDS.map(([k, n]) => h('button', { 'aria-pressed': String(k === f), 'data-k': 'f' + k, onclick: () => { c.sel.kind = k; c.redraw() } }, n))),
    !ids.length ? h('p.empty', null, f === 'all' ? 'Your satchel is empty. Dewgrass grows along the paths, and Old Peng sells rice cakes in the market.' : 'Nothing of that kind yet.') :
    h('div.two', null, h('div.grid', { role: 'listbox', 'aria-label': 'Items' }, ids.map((i) => h('button.cell', { role: 'option', 'aria-selected': String(i === id), 'aria-label': `${itemDef(i).name}, ${count(s, i)}`, title: itemDef(i).name, 'data-k': 'i' + i, onclick: () => { c.sel.item = i; c.snd.play('hover'); c.redraw() } }, itemIcon(i), itemDef(i).stack > 1 && h('b', null, count(s, i))))),
      h('div.side.card', null, itemIcon(id, 'big'), h('h3', null, d.name), h('p.meta', null, `${count(s, id)} of ${d.stack} carried`), h('p', null, d.text), d.source && h('p.meta', null, 'Found: ' + d.source), need.length > 0 && h('p.good', null, 'Eaten by ' + need.join(', ') + '.'),
        (d.use || d.kind === 'robe') && h('div.row.gap', null, btn(d.kind === 'robe' ? (s.robe === id ? 'Take off' : 'Put on') : 'Use', 'main', () => c.op({ op: 'use', item: id }), false, 'use')))),
    h('h3.sub', null, 'Pearls', pearl(s.pearls)), h('div.row', null, h('p.grow', null, 'A pearl is money, and it is also breath somebody saved. Crush one to put 12 breath back in your hollow.'), btn('Crush a pearl', '', () => c.op({ op: 'crush' }), s.pearls < 1 || !s.flags.awake || s.breath >= maxBreath(s) - 0.5))]
}

function wheel(c: Ctx): Node {
  const order: Tone[] = ['gong', 'shang', 'yu', 'jue', 'zhi'], P = order.map((_, i) => { const a = (i / 5) * 6.283 - 1.571; return [50 + Math.cos(a) * 34, 50 + Math.sin(a) * 34] }), t = document.createElement('template')
  t.innerHTML = `<svg class="cycle" viewBox="0 0 100 100" role="img" aria-label="Order of the five tones: Gong, Shang, Yu, Jue, Zhi, then Gong again">${order.map((o, i) => { const [x, y] = P[i], [u, v] = P[(i + 1) % 5], dx = u - x, dy = v - y, l = Math.hypot(dx, dy), ax = x + (dx / l) * 11, ay = y + (dy / l) * 11, bx = u - (dx / l) * 12.5, by = v - (dy / l) * 12.5; return `<path d="M${ax} ${ay}L${bx} ${by}" stroke="#53605b" stroke-width="1.100"/><path d="M${bx + (dx / l) * 2.5} ${by + (dy / l) * 2.5}l${(-dx / l) * 4 - (dy / l) * 2} ${(-dy / l) * 4 + (dx / l) * 2}l${(dy / l) * 4} ${(-dx / l) * 4}z" fill="#53605b"/><circle cx="${x}" cy="${y}" r="9" fill="#202a28"/><text x="${x}" y="${y + 3.4}" text-anchor="middle" font-family="var(--seal)" font-size="10" fill="${TONES[o].color}">${TONES[o].glyph}</text><text x="${x}" y="${y + 14.2}" text-anchor="middle" font-family="var(--sans)" font-weight="700" font-size="5.200" fill="#2b3735">${TONES[o].name}</text>` }).join('')}</svg>`
  void c; return t.content.firstElementChild!
}
export function chimes(c: Ctx): Node[] {
  const s = c.s(), mine = s.chimes.map((q) => q.id), all = CHIME_IDS; let id = c.sel.chime as ChimeId; if (!all.includes(id)) id = mine[0] ?? 'firstlight'
  const o = owned(s, id), d = CHIMES[id], slots = wornSlots(s), cost = o && o.level < MAX_LEVEL ? levelCost(o.level) : null, away = d.recipe ? 'Cast at the foundry anvil.' : id === 'firstlight' ? 'Elder Sui keeps one for whoever the bell rings for.' : 'Given, never sold.'
  if (!s.flags.awake) return [h('p.empty', null, 'Chimes answer breath, and your hollow is still shut. Complete the Listening Rite first.')]
  const pick = c.sel.slot === undefined ? -1 : +c.sel.slot
  return [h('div.wear', { role: 'group', 'aria-label': 'Worn chimes' }, [0, 1, 2, 3].map((i) => { const w = s.worn[i], shut = i >= slots; return h('button', { disabled: shut, 'aria-pressed': String(pick === i), 'data-k': 's' + i, onclick: () => { if (w && pick === i) { c.sel.slot = '-1'; c.op({ op: 'wear', chime: null, slot: i }) } else { c.sel.slot = String(i); if (w) c.sel.chime = w; c.redraw() } } }, chimeIcon(w), h('span', null, shut ? `Opens at ${i === 2 ? 'Murmuring' : 'Ringing'}` : w ? CHIMES[w].name : 'Empty'), w && pick === i ? h('small.dim', null, 'Press again to clear') : h('small.dim', null, 'Slot ' + (i + 1))) })),
    h('div.two', null, h('div.list', { role: 'listbox', 'aria-label': 'Chimes' }, all.map((i) => { const q = owned(s, i); return h('button.li', { class: q ? '' : 'off', role: 'option', 'aria-selected': String(i === id), 'data-k': 'c' + i, onclick: () => { c.sel.chime = i; if (q) c.snd.tone(CHIMES[i].tone, false, 0.3); c.redraw() } }, q ? chimeIcon(i) : chimeIcon(null), h('div.grow', null, h('h4', null, CHIMES[i].name), h('small', null, q ? `${TONES[CHIMES[i].tone].name}, ${CHIMES[i].role.toLowerCase()}, tempered ${q.level} of ${MAX_LEVEL}` : 'Not yet yours')), q && h('div', { style: { width: '84px' } }, h('small', null, mood(q.satiety)), meter(q.satiety / 100, q.satiety < 25 ? '#a93420' : ''))) })),
      h('div.side.card', null, h('div.row', null, chimeIcon(o ? id : null, 'big'), h('div', null, toneIcon(d.tone, ''), ' ', h('b', null, TONES[d.tone].name), h('p.meta', null, 'then ' + TONES[NEXT_TONE[d.tone]].name))), h('h3', null, d.name), h('p', null, d.text), h('p', null, h('b', null, d.active)), d.passive && h('p', null, d.passive), d.world && h('p.good', null, d.world),
        h('dl.facts', null, h('dt', null, 'Costs'), h('dd', null, `${d.cost} breath, ${d.cd} s`), h('dt', null, 'Eats'), h('dd', null, `${itemDef(d.food).name} (${count(s, d.food)} carried)`)),
        o ? h('div', null, h('div.row.gap', null, btn('Feed', 'main', () => c.op({ op: 'feed', chime: id }), !count(s, d.food) || o.satiety >= 99), btn('Wear', '', () => { const free = s.worn.findIndex((w, i) => !w && i < slots), slot = pick >= 0 ? pick : free >= 0 ? free : 0; c.sel.slot = '-1'; c.op({ op: 'wear', chime: id, slot }) }, s.worn.includes(id) && pick < 0)),
          cost ? h('div', null, h('p.meta', null, `Temper to ${o.level + 1}: a fifth stronger. Needs ${rungName(o.level)}.`), h('div.recipe', null, pearl(cost.pearls, s.pearls < cost.pearls ? 'lack' : ''), (['copperGrit', 'horn'] as const).map((k) => h('span', { class: count(s, k) < cost[k] ? 'lack' : '' }, itemIcon(k), `${count(s, k)}/${cost[k]}`))), h('div.row.gap', null, btn('Temper chime', '', () => c.op({ op: 'level', chime: id }), o.level > rung(s) || s.pearls < cost.pearls || count(s, 'copperGrit') < cost.copperGrit || count(s, 'horn') < cost.horn))) : h('p.meta', null, 'Fully tempered.')) : h('p.meta', null, away),
        h('p.sub', null, 'Harmony'), h('p', null, 'Sound a tone, then the one it feeds, within four seconds. The second lands a third harder.'), wheel(c)))]
}

export function self(c: Ctx): Node[] {
  const s = c.s(), b = nextBreak(s), r = rung(s), can = canBreak(s), co = !!c.game.remote, t = s.tally
  return [h('div.two', null, h('div', null, h('h3.sub', null, rankName(s)),
    !s.flags.awake ? h('p.empty', null, 'Your hollow has never been opened. Tonight the hall listens.') : [
      h('p', null, b ? `The lining of your hollow is ${Math.floor(s.lining)} of ${b.lining}. Each breath you spend sitting still thickens it.` : 'The Second Tone. As far as this chapter of the mountain goes.'), b && h('div', { style: { margin: '10px 0 4px' } }, meter(s.lining / b.lining)),
      co ? h('p.dim', null, 'On the Stair your stage rises with each descent your company survives.') : [h('div.row.gap', null, btn(c.game.mode === 'sit' ? 'Stand up' : 'Sit and temper', '', () => { c.close(); c.game.sit() }, !b), b && btn('Break through', 'main', () => c.breakthrough(), !can.ok)), b && !can.ok && h('p.why', null, can.why), b && h('p.dim', null, `Breaking through uses ${b.n} ${itemDef(b.reagent).name.toLowerCase()} and asks you to strike three rings in time. Miss two and a third of the lining is lost.`)]],
    h('h3.sub', null, 'Your hollow', h('small', null, 'Fixed at birth')), h('p', null, `${HOLLOW.grade}, ${HOLLOW.capacity} parts in a hundred. Master Tuo says clay holds heat better than jade. Lining it makes each breath denser, not the hollow larger.`),
    h('h3.sub', null, 'Measure'), h('dl.facts', null, [['Health', `${Math.ceil(s.hp)} of ${maxHp(s)}`], ['Breath', s.flags.awake ? `${Math.floor(s.breath)} of ${maxBreath(s)}` : 'Not yet'], ['Staff', `${strikePower(s).toFixed(1)} a blow`], ['Chimes', `${Math.round(chimePower(s) * 100)}% strength`], ['Worn at once', String(wornSlots(s))]].map(([a, q]) => [h('dt', null, a), h('dd', null, q)])),
    !co && [h('h3.sub', null, 'So far'), h('dl.facts', null, [['Time on the mountain', span(s.played)], ['Beasts driven back', t.foes], ['Harmonies', t.harmonies], ['Blows turned', t.parries], ['Chimes cast', t.casts], ['Pearls earned', Math.round(t.earned)]].map(([a, q]) => [h('dt', null, a), h('dd', null, q)]))]),
    h('div.side', null, h('h3.sub', null, 'The ladder'), h('ul.rungs', { style: { padding: 0 } }, [0, 1, 2, 3, 4].map((i) => h('li', { class: i < r ? 'past' : i === r ? 'on' : '' }, h('div', null, i < 4 ? 'First Tone, ' + rungName(i) : 'Second Tone', h('small', null, ['Two chimes', 'Three chimes, +20 health', '+20 health', 'Four chimes, +20 health', 'Twintongue answers'][i])))))))]
}

const seen = (s: ReturnType<Ctx['s']>, id: QuestId) => !!s.quests[id]
export function journal(c: Ctx): Node[] {
  const s = c.game.solo, view = c.sel.journal ?? 'open', open = QUEST_IDS.filter((q) => isOpen(s, q)), done = QUEST_IDS.filter((q) => isDone(s, q) && questDef(q).kind !== 'repeat'), now = c.game.track ?? open.find((q) => questDef(q).kind === 'main')
  const giver = (g: string) => (g === 'board' ? 'Notice board' : NPCS[g as NpcId]?.name ?? '')
  const reward = (q: QuestId) => { const r = questDef(q).reward; return h('div.recipe', null, r.pearls && pearl(r.pearls), Object.entries(r.items ?? {}).map(([k, n]) => h('span', null, itemIcon(k as ItemId), `${itemDef(k as ItemId).name}${n! > 1 ? ' ×' + n : ''}`)), r.chime && h('span', null, chimeIcon(r.chime), CHIMES[r.chime].name)) }
  const tabs: [string, string][] = [['open', `Under way (${open.length})`], ['done', `Finished (${done.length})`], ['deeds', 'Deeds'], ['stones', 'Listening stones'], ['beasts', 'Beasts']]
  return [h('div.filters', null, tabs.map(([k, n]) => h('button', { 'aria-pressed': String(k === view), 'data-k': 'j' + k, onclick: () => { c.sel.journal = k; c.redraw() } }, n))),
    h('div', null, view === 'open' ? (open.length ? open.map((q) => { const d = questDef(q), p = s.quests[q]!, [a, b] = progress(s, q); return h('article.quest', null, h('div.row', null, h('h3.grow', null, d.title), h('span.dim', null, `${{ main: 'Main', side: 'Side', repeat: 'Repeats' }[d.kind]}, ${giver(d.giver)}`), btn(q === now ? 'Following' : 'Follow', 'small', () => c.track(q), q === now, 'follow' + q)), h('p', null, d.text), h('ol', null, d.steps.slice(0, p.step + 1).map((st, i) => h('li', { class: i < p.step ? 'did' : '' }, st.text, i === p.step && b > 1 ? ` (${a} of ${b})` : ''))), reward(q)) }) : h('p.empty', null, 'Nothing is asked of you right now. People in the village may have something; so may the notice board.'))
    : view === 'done' ? (done.length ? done.map((q) => h('article.quest', null, h('h3', null, questDef(q).title), h('p.dim', null, questDef(q).text))) : h('p.empty', null, 'Nothing finished yet.'))
    : view === 'deeds' ? h('div.deeds', null, DEEDS.map((d) => { const [a, b] = d.of(s); return h('div.deed', { class: a >= b ? 'got' : '' }, h('h4', null, d.name), h('p', null, d.text), a < b && b > 1 && h('p', null, `${a} of ${b}`), meter(a / b, a >= b ? '#a93420' : '#53605b')) }))
    : view === 'stones' ? STONES.map((q, i) => { const got = s.found.includes('stone:' + q.id); return h('article.quest', null, h('h3', { class: got ? '' : 'dim' }, `Stone ${['one', 'two', 'three', 'four', 'five', 'six'][i]}`), h('p', { class: got ? '' : 'dim', style: got ? { font: '500 19px/1.45 var(--serif)' } : null }, got ? q.text : 'Not found yet.')) })
    : h('div.deeds', null, (Object.keys(FOES) as (keyof typeof FOES)[]).map((k) => { const met = s.tally.foes > 0 || k === 'hushwarden' && s.flags.wardenDead; return h('div.deed', { class: met ? 'got' : '' }, h('h4', null, met && (k !== 'hushwarden' || s.flags.wardenDead) ? FOES[k].name : 'Something out there'), h('p', null, met && (k !== 'hushwarden' || s.flags.wardenDead) ? TELL[k] : 'You have not fought one.')) })))]
}
const TELL: Record<keyof typeof FOES, string> = { bristleback: 'It paws the ground, then comes in a straight line. Step aside and let it find a tree, then hit it while it is dizzy.', stalker: 'Keeps its distance and throws reeds. Close in from the side, or turn the dart with a late guard.', veilcat: 'You will not see it until it leaps. Nightglass shows it. It runs when hurt.', hushwarden: 'Shen of Hanlu, sixty years on watch. Jump the ring, leave the grey circle, and answer the third swing.' }

export function shop(c: Ctx, m: MerchantId, tab: 'buy' | 'sell' | 'past'): Node[] {
  const s = c.s(), M = MERCHANTS[m], n = Math.max(1, +(c.sel.qty ?? 1)), go = (t: string) => () => { c.sel.shopTab = t; c.sel.qty = '1'; c.redraw() }, q = (max: number) => h('div.qty', null, btn('−', 'small', () => { c.sel.qty = String(Math.max(1, n - 1)); c.redraw() }, n <= 1, 'less'), h('output', { 'aria-label': 'Quantity' }, Math.min(n, Math.max(1, max))), btn('+', 'small', () => { c.sel.qty = String(Math.min(max, n + 1)); c.redraw() }, n >= max, 'more'), btn('Most', 'small', () => { c.sel.qty = String(Math.max(1, max)); c.redraw() }, n >= max, 'most'))
  const top = h('div.filters', null, ([['buy', 'Buy'], ['sell', 'Sell'], ['past', 'Past trades']] as const).map(([k, t]) => h('button', { 'aria-pressed': String(tab === k), 'data-k': 't' + k, onclick: go(k) }, t)))
  if (tab === 'past') return [top, s.trades.some((t) => t.merchant === m) ? h('div.list', null, s.trades.filter((t) => t.merchant === m).map((t) => h('div.li', null, h('div.grow', null, h('h4', null, `${t.pearls > 0 ? 'Sold' : 'Bought'} ${t.what}${t.n > 1 ? ' ×' + t.n : ''}`), h('small', null, 'Day ' + t.day)), pearl((t.pearls > 0 ? '+' : '−') + Math.abs(t.pearls))))) : h('p.empty', null, 'Nothing has changed hands here yet.')]
  if (tab === 'buy') {
    let i = +(c.sel.ware ?? 0); if (!M.wares[i]) i = 0
    const w = M.wares[i], left = stockLeft(s, m, w), p = priceOf(s, m, w), have = w.item ? count(s, w.item) : 0, max = w.chime ? Math.min(1, left) : Math.min(left, itemDef(w.item!).stack - have, Math.floor(s.pearls / p) || 1), k = Math.min(n, Math.max(1, max)), low = rung(s) < (w.stage ?? 0), why = left < 1 ? (w.chime && owned(s, w.chime) ? 'You carry this already.' : 'Sold out until dawn.') : low ? `Needs ${rungName(w.stage!)}.` : s.pearls < p * k ? `You are ${p * k - s.pearls} pearls short.` : w.item && have >= itemDef(w.item).stack ? 'You cannot carry more.' : ''
    return [top, h('div.two', null, h('div.list', { role: 'listbox', 'aria-label': 'Wares' }, M.wares.map((x, j) => { const l = stockLeft(s, m, x); return h('button.li', { class: l < 1 ? 'off' : '', role: 'option', 'aria-selected': String(i === j), 'data-k': 'w' + j, onclick: () => { c.sel.ware = String(j); c.sel.qty = '1'; c.redraw() } }, x.chime ? chimeIcon(x.chime) : itemIcon(x.item!), h('div.grow', null, h('h4', null, wareName(x)), h('small', null, l < 1 ? 'Sold out' : x.chime ? 'One only' : `${l} left`)), pearl(priceOf(s, m, x), s.pearls < priceOf(s, m, x) ? 'lack' : '')) })),
      h('div.side.card', null, w.chime ? chimeIcon(w.chime, 'big') : itemIcon(w.item!, 'big'), h('h3', null, wareName(w)), h('p', null, w.chime ? CHIMES[w.chime].text : itemDef(w.item!).text), w.chime ? h('p', null, h('b', null, CHIMES[w.chime].active)) : h('p.meta', null, `You carry ${have}.`), !w.chime && itemDef(w.item!).stack > 1 && h('div.gap.row', null, q(Math.max(1, max))),
        h('div.row.gap', null, btn(h('span', null, 'Buy for ', pearl(p * k)), 'main', () => { const buy = () => { c.sel.qty = '1'; c.op({ op: 'buy', shop: m, index: i, n: k }) }; if (p * k >= 30) c.confirm(`Buy ${wareName(w)}?`, `It costs ${p * k} of your ${s.pearls} pearls.`, 'Buy', buy); else buy() }, !!why, 'buy')), why && h('p.why', null, why)))]
  }
  const ids = ITEM_IDS.filter((x) => count(s, x) && willBuy(m, x)); let id = c.sel.sell as ItemId; if (!ids.includes(id)) id = ids[0]
  if (!id) return [top, h('p.empty', null, m === 'qiao' ? 'Madam Qiao only buys materials, and you have none.' : 'You have nothing he wants.')]
  const max = count(s, id), k = Math.min(n, max), eats = s.chimes.find((x) => CHIMES[x.id].food === id)
  return [top, h('div.two', null, h('div.list', { role: 'listbox', 'aria-label': 'Your goods' }, ids.map((x) => h('button.li', { role: 'option', 'aria-selected': String(x === id), 'data-k': 'x' + x, onclick: () => { c.sel.sell = x; c.sel.qty = '1'; c.redraw() } }, itemIcon(x), h('div.grow', null, h('h4', null, itemDef(x).name), h('small', null, `${count(s, x)} carried`)), pearl(sellPrice(x))))),
    h('div.side.card', null, itemIcon(id, 'big'), h('h3', null, itemDef(id).name), h('p', null, itemDef(id).text), eats && h('p.why', null, `${CHIMES[eats.id].name} eats this.`), h('div.row.gap', null, q(max)), h('div.row.gap', null, btn(h('span', null, 'Sell for ', pearl(sellPrice(id) * k)), 'main', () => { c.sel.qty = '1'; c.op({ op: 'sell', shop: m, item: id, n: k }) }, false, 'sell'))))]
}

export function board(c: Ctx): Node[] {
  const s = c.game.solo, ids = QUEST_IDS.filter((q) => questDef(q).giver === 'board' && (seen(s, q) || available(s, q)))
  return ids.length ? ids.map((q) => { const d = questDef(q), st = stepOf(s, q), [a, b] = st ? progress(s, q) : [0, 0], times = s.quests[q]?.times ?? 0; return h('article.quest', null, h('h3', null, d.title), h('p', null, d.text), h('div.row.gap', null, h('div.grow', null, st ? `${st.text}${b > 1 ? ` (${a} of ${b})` : ''}` : times ? `Done ${times} time${times > 1 ? 's' : ''}.` : ''), pearl(d.reward.pearls ?? 0), btn(st ? 'Taken' : 'Take it', 'main', () => { c.game.news(c.game.take(q)); c.redraw() }, !!st || !available(s, q), 'take' + q))) }) : [h('p.empty', null, 'Lost: one grey cat, answers to nothing. Found: one grey cat, answers to nothing. No paid work yet; come back when the mountain knows your name.')]
}

type Num = 'master' | 'music' | 'ambience' | 'effects' | 'ui' | 'sens' | 'dist' | 'fov' | 'shake' | 'text'
export function settings(c: Ctx): Node[] {
  const S = c.set, save = () => c.applySettings()
  const slide = (k: Num, name: string, a: number, b: number, step: number, show: (v: number) => string) => { const out = h('output', { style: { 'min-width': '3.6em', 'text-align': 'right', 'font-weight': 700 } }, show(S[k])), i = h('input', { type: 'range', min: a, max: b, step, value: S[k], 'aria-label': name, 'data-k': k, style: { '--k': ((S[k] - a) / (b - a)) * 100 + '%' } }) as HTMLInputElement; i.oninput = () => { S[k] = +i.value; i.style.setProperty('--k', ((S[k] - a) / (b - a)) * 100 + '%'); out.textContent = show(S[k]); save() }; return h('label.set', null, h('span', null, name), h('div.row', null, h('div.grow', null, i), out)) }
  const flip = (k: 'mute' | 'invert' | 'captions' | 'dynamic', name: string, note = '') => h('div.set', null, h('span', null, name, note && h('small', null, note)), h('div.seg', null, [true, false].map((v) => h('button.btn.small', { 'aria-pressed': String(S[k] === v), 'data-k': k + v, onclick: () => { S[k] = v; save(); c.redraw() } }, v ? 'On' : 'Off'))))
  const pct = (v: number) => Math.round(v * 100) + '%'
  return [h('h3.sub', null, 'Sound'), slide('master', 'Everything', 0, 1, 0.05, pct), slide('music', 'Music', 0, 1, 0.05, pct), slide('ambience', 'Wind, water and birds', 0, 1, 0.05, pct), slide('effects', 'Steps and combat', 0, 1, 0.05, pct), slide('ui', 'Menus', 0, 1, 0.05, pct), flip('mute', 'Mute all'),
    h('h3.sub', null, 'Picture'), h('div.set', null, h('span', null, 'Quality', h('small', null, 'Automatic lowers detail when frames run late')), h('div.seg', null, (['auto', 'low', 'medium', 'high', 'ultra'] as Settings['quality'][]).map((v) => h('button.btn.small', { 'aria-pressed': String(S.quality === v), 'data-k': 'q' + v, onclick: () => { S.quality = v; save(); c.redraw() } }, { auto: 'Automatic', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' }[v])))), flip('dynamic', 'Adaptive resolution', 'Softens the picture slightly to keep movement smooth'), slide('text', 'Text size', 0.9, 1.25, 0.05, pct), flip('captions', 'Captions for sounds', 'Names nearby beasts, bells and weather'),
    h('h3.sub', null, 'Camera'), slide('sens', 'Look speed', 0.2, 2.5, 0.1, (v) => v.toFixed(1)), flip('invert', 'Invert up and down'), slide('dist', 'Distance', 2.5, 8, 0.5, (v) => v.toFixed(1) + ' m'), slide('fov', 'Field of view', 45, 80, 1, (v) => v + '°'), slide('shake', 'Shake', 0, 1, 0.1, pct),
    h('h3.sub', null, 'Controls'), controls(), h('div.row.gap', null, btn('Restore defaults', '', () => c.confirm('Restore every setting?', 'Sound, picture and camera go back to how they started. Your saves are not touched.', 'Restore', () => { Object.assign(S, DEFAULTS); save(); c.redraw() })))]
}
export function controls(): Node {
  const rows: [string[], string][] = [[['W', 'A', 'S', 'D'], 'Walk; hold X to go softly'], [['Shift'], 'Sprint'], [['Space'], 'Jump'], [['Left click', 'F'], 'Strike'], [['Right click', 'R'], 'Guard; raise it late to turn a blow'], [['C'], 'Dodge'], [['1', '2', '3', '4'], 'Sound a chime'], [['Tab'], 'Lock on, or face forward'], [['E'], 'Speak, gather, use'], [['Q'], 'Eat or drink what helps most'], [['Wheel'], 'Camera distance'], [['I', 'K', 'J', 'G', 'M', 'P'], 'Satchel, chimes, journal, self, map, company'], [['Esc'], 'Pause']]
  return h('div', null, rows.map(([k, t]) => h('div.set', null, h('span', null, k.map((q) => [h('kbd', { style: { background: '#2b3735', color: '#eef1e6' } }, q), ' '])), h('span', null, t))), h('p.dim', { style: { 'margin-top': '10px' } }, 'A gamepad works too: left stick to move, A jump, X strike, B dodge, Y use, left trigger guard, D-pad for chimes, Start to pause.'))
}
export { btn, meter, clock }
