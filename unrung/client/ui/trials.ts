import { CHIMES, CHIME_IDS, TONES } from '../../shared/data/chimes.ts'
import type { ChimeId } from '../../shared/data/chimes.ts'
import { itemDef } from '../../shared/data/items.ts'
import type { ItemId } from '../../shared/data/items.ts'
import { canCast, cast, castOdds, owned } from '../../shared/rules/chimes.ts'
import { breakThrough, rankName, rung } from '../../shared/rules/cultivation.ts'
import { count } from '../../shared/rules/inventory.ts'
import type { Ctx } from './ctx.ts'
import { chimeIcon, h, itemIcon, pearl, put, toneIcon } from './dom.ts'
import { btn } from './panels.ts'

/** Runs `f` every frame while `el` is in the page. */
function loop(el: Node, f: (t: number, dt: number) => void) { let last = performance.now(); const t0 = last, go = () => { if (!el.isConnected) return; const n = performance.now(); f((n - t0) / 1000, Math.min(0.05, (n - last) / 1000)); last = n; requestAnimationFrame(go) }; requestAnimationFrame(go) }

export function castPanel(c: Ctx): Node[] {
  const s = c.game.solo, ids = CHIME_IDS.filter((i) => CHIMES[i].recipe); let id = c.sel.mould as ChimeId; if (!ids.includes(id)) id = ids.find((i) => !owned(s, i)) ?? ids[0]
  const d = CHIMES[id], r = d.recipe!, can = canCast(s, id), base = castOdds(s, id, 0), best = castOdds(s, id, 1), fails = Math.min(3, s.flags['fail_' + id] ?? 0)
  return [h('div.two', null, h('div.list', { role: 'listbox', 'aria-label': 'Moulds' }, ids.map((i) => h('button.li', { role: 'option', 'aria-selected': String(i === id), class: owned(s, i) ? 'off' : '', 'data-k': 'm' + i, onclick: () => { c.sel.mould = i; c.redraw() } }, chimeIcon(i), h('div.grow', null, h('h4', null, CHIMES[i].name), h('small', null, owned(s, i) ? 'Already yours' : canCast(s, i).ok ? 'Ready to pour' : (canCast(s, i) as { why: string }).why)), toneIcon(CHIMES[i].tone)))),
    h('div.side.card', null, chimeIcon(id, 'big'), h('h3', null, d.name), h('p', null, d.active), h('div.recipe', null, Object.entries(r.items).map(([k, n]) => h('span', { class: count(s, k as ItemId) < n! ? 'lack' : '', title: itemDef(k as ItemId).name }, itemIcon(k as ItemId), `${count(s, k as ItemId)}/${n} ${itemDef(k as ItemId).name.toLowerCase()}`)), pearl(r.pearls, s.pearls < r.pearls ? 'lack' : ''), h('span', { class: s.breath < r.breath ? 'lack' : '' }, `${r.breath} breath`)),
      h('p', null, `The pour takes ${Math.round(base * 100)} times in a hundred with a careless blow, ${Math.round(best * 100)} with a perfect one.`), fails > 0 && h('p.good', null, `You have learned from ${fails} cracked mould${fails > 1 ? 's' : ''}.`), h('p.dim', null, 'If it cracks you keep half of what went in.'),
      h('div.row.gap', null, btn('Pour the bronze', 'main', () => hammer(c, id), !can.ok, 'pour')), !can.ok && h('p.why', null, can.why)))]
}
function hammer(c: Ctx, id: ChimeId) {
  const s = c.game.solo, box = h('div.slip.trial', { role: 'dialog', 'aria-label': 'Strike the mould' }), mark = h('i'), g = h('div.gauge', { role: 'presentation' }, mark), note = h('p', null, 'Strike when the mark crosses the bright metal.')
  let x = 0, done = false
  const strike = () => {
    if (done) { if (box.dataset.end) c.pop(); return } done = true
    const q = Math.max(0, 1 - Math.abs(x - 0.5) * 2 / 0.7) ** 1.3, odds = castOdds(s, id, q), r = cast(s, id, q, Math.random()); c.snd.play('hammer')
    setTimeout(() => {
      const good = r.ok && r.value; box.replaceChildren(h('h2', null, !r.ok ? 'The pour stopped' : good ? `${CHIMES[id].name} rings` : 'The mould cracks'), good ? chimeIcon(id, 'big') : '', h('p', null, !r.ok ? r.why : good ? `${CHIMES[id].text} It chose the ${TONES[CHIMES[id].tone].name} tone, and you.` : 'You raked half the metal back out of the sand. Next time the bronze will be a little more patient with you.'), h('p.dim', null, `Your blow gave it ${Math.round(odds * 100)} chances in a hundred.`), h('div.row.end.gap', null, btn('Good', 'main', () => c.pop()))); box.dataset.end = '1'
      if (good) { c.snd.tone(CHIMES[id].tone, true); c.game.tell('cast', id); c.game.tell('cast', '*') } else c.snd.play('crack'); c.game.celebrate(!!good); c.redraw(); (box.querySelector('button') as HTMLElement)?.focus()
    }, 620)
  }
  g.onpointerdown = strike; put(box, [h('h2', null, 'Strike the mould'), note, g, h('div.row.end.gap', null, h('button.btn.main', { onclick: strike, type: 'button', 'data-auto': true }, 'Strike'))]); c.push(box, () => done)
  loop(box, (t) => { if (done) return; x = 0.5 + 0.5 * Math.sin(t * 2.7 - 1.571); mark.style.left = x * 100 + '%' })
}

/** Three rings close on a fixed one. Strike as they meet. */
export function breakPanel(c: Ctx) {
  const s = c.game.solo, NS = 'http://www.w3.org/2000/svg', el = (n: string, a: Record<string, string | number>) => { const e = document.createElementNS(NS, n); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); return e }
  const stage = el('svg', { viewBox: '0 0 240 240', class: 'stage' }), ring = el('circle', { cx: 120, cy: 120, r: 100, fill: 'none', stroke: '#276459', 'stroke-width': 4 }), goal = el('circle', { cx: 120, cy: 120, r: 44, fill: '#27645922', stroke: '#a93420', 'stroke-width': 7 }), core = el('circle', { cx: 120, cy: 120, r: 15, fill: '#d3a64b' }), dots = [0, 1, 2].map((i) => el('circle', { cx: 96 + i * 24, cy: 228, r: 6, fill: 'none', stroke: '#2b3735', 'stroke-width': 2 }))
  put(stage, [goal, ring, core, ...dots]); let at = 0, hits = 0, r = 110, wait = 1.1, live = false, over = false; const speed = [50, 63, 78]
  const box = h('div.slip.trial', { role: 'dialog', 'aria-label': 'Breakthrough' }), note = h('p', null, 'Breathe in. Strike as each ring meets the red one.')
  const strike = () => { if (over || !live) return; live = false; const off = Math.abs(r - 44), good = off < 9.5; if (good) { hits++; c.snd.tone((['gong', 'shang', 'yu'] as const)[at], at > 0, 0.8) } else c.snd.play('no'); dots[at].setAttribute('fill', good ? '#a93420' : '#8b917a'); core.setAttribute('fill', good ? '#f1c661' : '#6d7767'); note.textContent = good ? (off < 3.5 ? 'Clean.' : 'Held.') : r > 44 ? 'Too soon.' : 'Too late.'; next() }
  const next = () => { at++; wait = 0.75; if (at > 2) { over = true; setTimeout(finish, 900) } }
  const finish = () => { const q = breakThrough(s, hits), good = q.ok && q.value; box.replaceChildren(h('h2', null, good ? rankName(s) : 'It closes again'), h('p', null, good ? (rung(s) === 4 ? 'Clay, fired at last. The note under every other note is yours.' : 'The new lining holds. Every breath sits a little deeper.') : q.ok ? 'The ring slips and the lining tears where it was thinnest. A third of it is gone, and so is the lotus. It will be quicker next time.' : q.why), h('div.row.end.gap', null, btn('Stand up', 'main', () => { c.pop(); c.close(); c.game.rise() }))); c.game.celebrate(!!good); box.dataset.end = '1'; (box.querySelector('button') as HTMLElement)?.focus() }
  stage.addEventListener('pointerdown', strike); put(box, [h('h2', null, 'Break through'), note, stage, h('div.row.end.gap', null, h('button.btn.main', { onclick: strike, type: 'button', 'data-auto': true }, 'Strike'))]); c.push(box, () => true)
  loop(box, (_t, dt) => { if (over) return; if (!live) { if ((wait -= dt) <= 0) { live = true; r = 108; core.setAttribute('fill', '#d3a64b') } else ring.setAttribute('opacity', '0.15'); return } r -= speed[at] * dt; ring.setAttribute('r', String(Math.max(2, r))); ring.setAttribute('opacity', '1'); if (r < 26) strike() })
}
