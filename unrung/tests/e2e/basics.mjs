import { join } from 'node:path'
import { suite, out } from './lib.mjs'
const fresh = async (open, o) => { const p = await open(o); await p.getByText('New game').click(); await p.keyboard.press('Escape'); await p.waitForFunction(() => unrung.game.mode === 'play'); await p.evaluate(() => unrung.ui.closeAll()); return p }
const pos = (p) => p.evaluate(() => { const m = unrung.game.m; return [m.x, m.y, m.z] }), far = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])
/** A mid-game kit, so menus have something real to show. */
const rich = (p) => p.evaluate(() => { const { game: G } = unrung, s = G.solo; Object.assign(s.items, { dewgrass: 11, copperGrit: 9, resin: 6, horn: 3, salve: 3, riceCake: 2, lotus: 2, reedPith: 4, plume: 2 }); s.pearls = 143; s.flags.awake = 1; s.stage = 2; s.chimes = [{ id: 'firstlight', level: 1, satiety: 40 }, { id: 'bronzeskin', level: 1, satiety: 80 }]; s.worn = ['firstlight', null, null]; s.breath = 30; G.sync(); G.dirty++; run(0.5) })
const all = {
  menus: [
    ['title, credits, settings and controls all open and close', async ({ open, ok }) => {
      const p = await open()
      for (const n of ['Settings', 'Credits', 'Play together']) { const b = p.getByRole('button', { name: n }); ok(await b.count(), `title has no ${n}`); await b.first().click(); ok(await p.locator('[role=dialog], .slip, .scroll').first().isVisible(), n + ' opened'); await p.keyboard.press('Escape'); await p.waitForTimeout(250); ok(!(await p.evaluate(() => unrung.ui.busy)), n + ' closed') }
await p.getByRole('button', { name: 'New game' }).waitFor()
    }],
    ['satchel, chimes, journal, map and self from the keyboard, one use, one feed, one wear', async ({ open, ok, eq }) => {
      const p = await fresh(open); await rich(p)
      for (const [k, t] of [['KeyG', 'Ren Qiu'], ['KeyI', 'Satchel'], ['KeyK', 'Chimes'], ['KeyJ', 'Journal'], ['KeyM', 'Mount Hanlu'], ['KeyP', 'Company']]) { await p.keyboard.press(k); await p.getByRole('heading', { name: t, exact: true }).waitFor({ timeout: 5000 }); await p.keyboard.press('Escape'); await p.waitForFunction(() => !unrung.ui.busy) }
      await p.keyboard.press('KeyI'); await p.evaluate(() => { unrung.game.solo.hp = unrung.game.me.hp = 30 }); await p.locator('.cell[aria-label*="salve" i]').click(); await p.getByRole('button', { name: 'Use', exact: false }).last().click(); eq(await p.evaluate(() => unrung.game.solo.items.salve), 2, 'one salve used'); ok(await p.evaluate(() => unrung.game.me.hp > 30), 'healed'); await p.keyboard.press('Escape')
      await p.keyboard.press('KeyK'); await p.locator('[data-k=Feed]').click(); eq(await p.evaluate(() => unrung.game.solo.items.dewgrass), 10, 'one dewgrass eaten'); ok(await p.evaluate(() => unrung.game.solo.chimes[0].satiety > 40), 'fuller')
      await p.locator('.li', { hasText: 'Bronzeskin' }).click(); await p.locator('[data-k=Wear]').click(); ok(await p.evaluate(() => unrung.game.solo.worn.includes('bronzeskin')), 'worn')
    }],
    ['buy, sell and the trade record', async ({ open, eq, ok }) => {
      const p = await fresh(open); await rich(p); await p.evaluate(() => { const v = unrung.game.people.get('peng'); put(v.x + Math.sin(v.yaw) * 1.6, v.z + Math.cos(v.yaw) * 1.6); unrung.game.startTalk('peng'); run(4) }); await p.getByText('Show me your goods').click(); await p.getByRole('heading', { name: 'Old Peng' }).waitFor()
      const before = await p.evaluate(() => ({ p: unrung.game.solo.pearls, r: unrung.game.solo.items.riceCake })); await p.locator('.li', { hasText: 'rice cake' }).or(p.locator('.li', { hasText: 'Rice cake' })).first().click(); await p.locator('.side .btn.main, .btn.main').last().click(); const yes = p.getByRole('button', { name: /^(Buy|Yes)/ }).last(); if (await p.evaluate(() => !!document.querySelector('.slip'))) await yes.click()
      const after = await p.evaluate(() => ({ p: unrung.game.solo.pearls, r: unrung.game.solo.items.riceCake, t: unrung.game.solo.trades[0] })); eq(after.r, before.r + 1, 'one more rice cake'); ok(after.p < before.p, 'paid'); eq(after.p - before.p, after.t.pearls, 'the record matches the money')
      await p.getByRole('button', { name: 'Sell', exact: true }).click(); await p.locator('.li', { hasText: 'Copper grit' }).click(); await p.locator('.btn.main').last().click(); if (await p.evaluate(() => !!document.querySelector('.slip'))) await p.locator('.slip .btn.main').click(); ok(await p.evaluate((x) => unrung.game.solo.pearls > x, after.p), 'was paid'); await p.getByRole('button', { name: 'Past trades' }).click(); ok(await p.getByText('Copper grit').count(), 'the sale is listed')
    }],
    ['save, reload the page, continue; and a damaged save falls back to the last good one', async ({ open, eq, ok }) => {
      const p = await fresh(open); await rich(p); await p.evaluate(() => { put(12, 24); const r = unrung.game.save(); if (!r.ok) throw new Error(r.why); unrung.game.solo.pearls = 150; const q = unrung.game.save(); if (!q.ok) throw new Error(q.why) })
      const again = async () => { await p.reload(); await p.waitForFunction(() => window.unrung?.game.mode === 'title' && !document.querySelector('.boot'), null, { timeout: 60000 }); await p.getByRole('button', { name: /^Continue/ }).click(); await p.waitForFunction(() => unrung.game.mode === 'play', null, { timeout: 15000 }); return p.evaluate(() => ({ p: unrung.game.solo.pearls, x: Math.round(unrung.game.m.x), n: unrung.game.solo.items.dewgrass })) }
      eq(await again(), { p: 150, x: 12, n: 11 }, 'came back as it was'); // Leave play first: closing the page during play saves again, which would mend the damage.
      await p.evaluate(() => { unrung.ui.toTitle(); const k = Object.keys(localStorage).find((k) => /save|slot/.test(k) && !/bak|prev/.test(k) && localStorage[k].includes('150')); if (!k) throw new Error('no save key among ' + Object.keys(localStorage)); localStorage[k] = localStorage[k].slice(0, 300) })
      const r = await again(); ok(r.p === 143 || r.p === 150, 'recovered: ' + JSON.stringify(r)); ok(await p.getByText(/damaged/).count(), 'and it says so')
    }],
  ],
  moving: [
    ['walk, run, sprint, jump, land, collide, turn and zoom the camera', async ({ open, ok }) => {
      const p = await fresh(open); await p.evaluate(() => { put(0, 24); unrung.game.cam.yaw = 0 }); const hold = async (keys, sec) => { const a = await pos(p); for (const k of keys) await p.keyboard.down(k); await p.evaluate((s) => run(s), sec); const b = await pos(p); for (const k of keys) await p.keyboard.up(k); await p.evaluate(() => run(1)); return far(a, b) / sec }
      const jog = await hold(['KeyW'], 2); await p.evaluate(() => put(0, 24)); const run = await hold(['KeyW', 'ShiftLeft'], 2); await p.evaluate(() => put(0, 24)); const back = await hold(['KeyS'], 1); ok(jog > 1 && run > jog * 1.2 && back > 0.5, `speeds ${jog.toFixed(1)}, ${run.toFixed(1)}, ${back.toFixed(1)}`)
      const y0 = (await pos(p))[1]; await p.keyboard.press('Space'); const top = await p.evaluate(() => { let t = -1e9; for (let i = 0; i < 40; i++) { run(1 / 30); t = Math.max(t, unrung.game.m.y) } return t }); ok(top > y0 + 0.7, `jumped ${(top - y0).toFixed(2)} m`); ok(await p.evaluate(() => unrung.game.m.grounded), 'landed')
      await p.evaluate(() => { put(-13, 0) }); const w = await p.evaluate(() => { const G = unrung.game; let deep = 0; for (const [x, z] of [[-24, 18], [24, 14], [-20, -18], [0, -80]]) { put(x + 12, z); G.cam.yaw = -Math.PI / 2; unrung.input.live = true; unrung.input.stick.y = -1; for (let i = 0; i < 90; i++) { run(1 / 30); if (!isFinite(G.m.x + G.m.y)) deep++; if (G.m.y < G.zone.height(G.m.x, G.m.z) - 0.3) deep++ } unrung.input.stick.y = 0 } return deep }); ok(!w, 'never sinks into the ground')
      const cam = await p.evaluate(() => { const G = unrung.game, I = unrung.input; put(0, 24); run(0.5); const a = G.cam.yaw; I.lookX = 200; run(0.3); const b = G.cam.yaw; const d = () => Math.hypot(G.cam.eye?.[0] - G.m.x, G.cam.eye?.[2] - G.m.z); const e = d(); I.zoom = 3; run(1); return { turn: Math.abs(b - a), e, f: d() } }); ok(cam.turn > 0.1, 'camera turns'); if (Number.isFinite(cam.e)) ok(Math.abs(cam.e - cam.f) > 0.2, 'camera zooms')
    }],
    ['the mouse is captured in play and handed back the moment a menu opens', async ({ open, ok }) => {
      const p = await fresh(open), held = () => p.evaluate(() => !!document.pointerLockElement); for (let i = 0; i < 4; i++) { await p.evaluate(() => { unrung.input.grab(); unrung.ui.open('satchel') }); await p.waitForTimeout(250); ok(!(await held()), 'still captured under a menu'); await p.keyboard.press('Escape'); await p.waitForTimeout(100) }
      ok(await p.evaluate(() => !unrung.input.noLock), 'gave up on capture')
    }],
    ['falling to a beast costs a tenth and sends you home', async ({ open, eq }) => {
      const p = await fresh(open); await rich(p); await p.evaluate(() => { const G = unrung.game; put(96, -2); G.solo.pearls = 100; for (let i = 0; i < 90 && G.mode === 'play'; i++) { G.me.hp = Math.min(G.me.hp, 5); const f = [...G.sim.foes.values()].find((f) => f.state !== 'dead' && f.kind === 'bristleback'); if (f && Math.hypot(f.x - G.m.x, f.z - G.m.z) > 9) put(f.x + 3, f.z); run(1) } })
      eq(await p.evaluate(() => unrung.game.mode), 'fallen', 'fell'); await p.locator('.slip .btn, .fallen button, [role=dialog] button').first().click(); await p.waitForFunction(() => unrung.game.mode === 'play', null, { timeout: 20000 }); eq(await p.evaluate(() => unrung.game.solo.pearls), 90, 'a tenth of the pearls')
    }],
    ['nothing spills over at phone, tablet and desktop sizes', async ({ open, ok }) => {
      const p = await fresh(open, { device: { hasTouch: true } }); await rich(p); const bad = []
      for (const [w, h] of [[390, 844], [844, 390], [1024, 768], [1440, 900]]) { await p.setViewportSize({ width: w, height: h }); for (const n of ['self', 'satchel', 'chimes', 'journal', 'map', 'settings', 'company', 'shop']) { await p.evaluate((n) => { unrung.ui.closeAll(); n === 'shop' ? unrung.ui.open('shop', 'qiao') : unrung.ui.open(n) }, n); bad.push(...await p.evaluate(({ n, w }) => { const out = [], W = innerWidth; if (document.documentElement.scrollWidth > W) out.push(`${n}@${w} page is ${document.documentElement.scrollWidth} wide`); for (const e of document.querySelectorAll('.scroll .body *')) { const r = e.getBoundingClientRect(); if (r.width && (r.right > W + 1 || r.left < -1) && !e.closest('svg,canvas,.map,.chart')) { out.push(`${n}@${w} ${e.tagName}.${e.className} ${r.left | 0}..${r.right | 0}`); break } } return out }, { n, w })) } }
      ok(!bad.length, bad.join('\n     '))
    }],
    ['every picture quality draws, in daylight, at night and underground', async ({ open, ok }) => {
      const p = await fresh(open, { vp: { width: 320, height: 200 } }); for (const [q, zone, t] of [['low', 'mountain', 30], ['medium', 'mountain', 47], ['high', 'hollow', 30], ['ultra', 'mountain', 41]]) ok(await p.evaluate(([q, zone, t]) => { const { game: G, ui, R } = unrung; ui.set.quality = q; ui.applySettings(); if (G.zone.id !== zone) G.enter(zone, [0, 0], 3); G.solo.time = t; window.sharp = true; const n = drawn; G.update(1 / 30); window.sharp = false; const e = R.gl.getError(); if (e) throw new Error(q + ' GL error ' + e); return drawn > n || (() => { throw new Error('no frame at ' + q) })() }, [q, zone, t]), q)
    }],
    ['touch: the stick walks and the buttons strike', async ({ open, ok }) => {
      const p = await fresh(open, { vp: { width: 844, height: 390 }, device: { hasTouch: true, isMobile: true } }); await p.touchscreen.tap(420, 60); await p.evaluate(() => run(0.3)); ok(await p.locator('.touch').isVisible(), 'pads are shown'); const a = await pos(p), s = await p.locator('.stick').boundingBox(), c = await p.context().newCDPSession(p), x = s.x + s.width / 2, y = s.y + s.height / 2
      await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - 50 }] }); await p.evaluate(() => run(1.5)); await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); ok(far(a, await pos(p)) > 1.5, 'walked'); await p.getByRole('button', { name: 'Strike', includeHidden: true }).tap(); await p.evaluate(() => run(0.12)); ok(await p.evaluate(() => unrung.game.me.act !== null || unrung.game.armedT > 0), 'struck'); await p.screenshot({ path: join(out, 'touch.png') })
    }],
  ],
}
const which = process.env.PART
await suite(which ?? 'basics', which ? all[which] : [...all.menus, ...all.moving])
