import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { suite, out } from './lib.mjs'
// Plays the whole story through the real game loop, interface and combat. Only long walks are skipped.
const mid = join(out, 'mid.json'), last = join(out, 'last.json')
const step = async (p) => p.evaluate(() => { const s = unrung.game.solo, id = Object.keys(s.quests).find((q) => /^m\d$/.test(q) && !s.quests[q].done); return id ? id + ':' + s.quests[id].step : 'none' })
const equip = (p) => p.evaluate(() => {
    const { game: G, ui } = unrung, s = () => G.solo
    window.trail = []
    const talk = (id) => { const v = G.people.get(id); put(v.x + Math.sin(v.yaw) * 1.4, v.z + Math.cos(v.yaw) * 1.4); if (!G.people.get(id)) throw new Error('no ' + id); if (G.prompt?.id !== id) G.startTalk(id); else G.prompt.run(); for (let i = 0; i < 60 && G.talk; i++) { run(3); if (G.talk.choices.length) G.choose(G.talk.choices[0].i); else G.nextLine() } if (G.talk) throw new Error('talk with ' + id + ' never ended'); ui.closeAll(); run(1) }
    const until = (f, sec, why) => { for (let t = 0; t < sec; t += 0.5) { if (f()) return; run(0.5) } throw new Error('timed out: ' + why + ' ' + JSON.stringify({ mode: G.mode, m: [G.m.x | 0, G.m.z | 0], hp: G.me.hp, foes: [...G.sim.foes.values()].map((f) => [f.kind, f.hp | 0, f.x | 0, f.z | 0]) })) }
    /** A careful, unremarkable player: closes in, dodges what is coming, strikes openings, eats when hurt. */
    const fight = (kind, sec) => {
      const I = unrung.input; let t = 0
      for (; t < sec; t += 1 / 30) {
        if (G.mode === 'fallen') throw new Error('fell to ' + kind)
        const list = [...G.sim.foes.values()].filter((f) => f.state !== 'dead' && (kind === '*' || f.kind === kind)).sort((a, b) => Math.hypot(a.x - G.m.x, a.z - G.m.z) - Math.hypot(b.x - G.m.x, b.z - G.m.z)), f = list[0]; if (!f) return t
        const d = Math.hypot(f.x - G.m.x, f.z - G.m.z); G.cam.yaw = Math.atan2(f.x - G.m.x, f.z - G.m.z); I.live = true
        I.stick.y = d > 2.2 ? -0.9 : 0; I.stick.x = 0
        const danger = f.state === 'act' && f.t < 0.25 && f.t > 0.1 && d < 6 || f.move === 'ring' && f.state === 'act'
        if (f.move === 'ring' && f.state === 'act' && G.m.grounded && d < 9) I.press('jump'); else if (danger && G.me.stamina > 40) I.press('dodge'); else if (d < 2.8) I.press('strike')
        if (d < 5) { I.press('c1'); if (s().worn[1]) I.press('c2'); if (s().worn[2] && G.me.hp < G.me.maxHp * 0.6) I.press('c3') } if (G.me.hp < G.me.maxHp * 0.45) I.press('eat')
        run(1 / 30); I.held.clear()
      }
      throw new Error('could not beat ' + kind + ' in ' + sec + ' s')
    }
    const gather = (item, n) => { const N = { dewgrass: 0 }; void N; for (let day = 0; day < 6 && (s().items[item] ?? 0) < n; day++) { for (const it of Object.keys(G.scenes.mountain.live).filter((k) => k.startsWith('n_'))) { if ((s().items[item] ?? 0) >= n) break; const o = G.scenes.mountain.live[it]; if (G.hidden.has(o)) continue; put(o.x, o.z + 1.2); for (let q = 0; q < 6 && G.inCombat; q++) fight('*', 60); G.me.hp = G.me.maxHp; if (Math.hypot(G.m.x - o.x, G.m.z - o.z) > 2) put(o.x, o.z + 1.2); if (G.prompt?.id === it && G.prompt.label.toLowerCase().includes(window.names[item])) use(it) } if ((s().items[item] ?? 0) < n) { s().time += 24; G.refresh() } } if ((s().items[item] ?? 0) < n) throw new Error('could not gather ' + item) }
    window.names = { dewgrass: 'dewgrass', copperGrit: 'copper grit', resin: 'amber resin', moonmoss: 'moonmoss' }
    window.story = { talk, until, fight, gather }
  })
const player = (p, eq) => async (want, f, arg) => { eq(await step(p), want, 'story order'); await p.evaluate(f, arg) }

await suite('story', [['chapters one to six: the rite, the drills, the bamboo, the anvil, the breakthrough', async ({ open, eq }) => {
  const p = await open(); await p.getByText('New game').click(); await p.keyboard.press('Escape'); await equip(p); const go = player(p, eq)
  await go('m1:0', () => story.talk('tuo')); await go('m1:1', () => { put(0, -64); use('riteBell'); story.until(() => unrung.game.solo.flags.awake, 30, 'the rite') })
  await go('m1:2', () => story.talk('sui')); eq(await p.evaluate(() => unrung.game.solo.chimes.map((c) => c.id)), ['firstlight'], 'first chime')
  await go('m2:0', () => story.talk('tuo')); await go('m2:1', () => story.gather('dewgrass', 3)); await go('m2:2', () => { unrung.ui.open('chimes') }); await p.locator('[data-k=Feed]').click(); await p.locator('[data-k=Wear]').click(); await p.keyboard.press('Escape')
  await go('m3:0', () => story.talk('hai')); await go('m3:1', () => { put(47, -48); for (let i = 0; i < 6; i++) { unrung.input.live = true; unrung.game.m.yaw = Math.PI; unrung.input.press('strike'); run(0.7) } }); await go('m3:2', () => { for (let i = 0; i < 2; i++) { unrung.game.cam.yaw = unrung.game.m.yaw = Math.PI; unrung.input.live = true; unrung.input.press('c1'); run(2.5) } }); await go('m3:3', () => story.talk('hai'))
  await go('m4:0', () => { put(100, 6); run(2) }); await p.evaluate(() => { unrung.game.gain({ salve: 3, riceCake: 6 }) })
  await go('m4:1', () => { const G = unrung.game; for (const [x, z] of [[112, 20], [88, 30], [118, -24], [70, 40], [120, 40], [86, -20]]) { if (G.solo.quests.m4.step > 1) break; put(x, z); run(1); const B = [...G.sim.foes.values()].filter((f) => f.kind === 'bristleback'); for (const b of B) { if (G.solo.quests.m4.step > 1) break; put(b.x + 6, b.z); story.fight('bristleback', 60); run(1); G.solo.hp = G.me.hp = G.me.maxHp; G.solo.breath = G.me.breath = G.me.maxBreath } } })
  await go('m4:2', () => { put(121, 10.4); for (let i = 0; i < 20 && unrung.game.inCombat; i++) run(1); use('deadBell'); unrung.ui.closeAll() }); await go('m4:3', () => story.talk('wen'))
  await go('m5:0', () => story.talk('tuo')); // Ore picked up on the way may already have finished this step, as it should.
  if (await step(p) === 'm5:1') await p.evaluate(() => story.gather('copperGrit', 2)); if (await step(p) === 'm5:2') await p.evaluate(() => story.gather('resin', 2))
  // Cast at the anvil through the real minigame.
  await go('m5:3', () => { const G = unrung.game; G.gain({ copperGrit: 6, horn: 3, resin: 4 }, 30); G.solo.breath = G.me.breath = G.me.maxBreath })
  for (let i = 0; i < 5 && await step(p) === 'm5:3'; i++) {
    await p.evaluate(() => { const G = unrung.game; put(-21.2, 23); for (let q = 0; q < 40 && G.inCombat; q++) run(1); const A = [...G.around()].find((i) => i.id === 'anvil'); if (A) G.m.yaw = Math.atan2(A.x - G.m.x, A.z - G.m.z); run(0.1); if (G.prompt?.id !== 'anvil') throw new Error('no anvil prompt: ' + G.prompt?.id); G.prompt.run(); unrung.ui.sel.mould = 'bronzeskin'; unrung.ui.redraw() })
    await p.locator('[data-k=pour]').click(); await p.evaluate(() => new Promise((done) => { const go = () => { const m = document.querySelector('.gauge i'); if (Math.abs(parseFloat(m.style.left) - 50) < 14) { document.querySelector('.trial .btn.main').click(); done() } else requestAnimationFrame(go) }; go() }))
    await p.getByRole('button', { name: 'Good' }).click(); await p.evaluate(() => { unrung.ui.closeAll(); const G = unrung.game; G.gain({ copperGrit: 6, horn: 3, resin: 4 }, 30); G.solo.breath = G.me.breath = G.me.maxBreath })
  }
  await go('m6:0', () => { put(-52, -72); run(2) })
  await p.evaluate(() => { const G = unrung.game; put(-52, -72.5); for (let q = 0; q < 40 && G.inCombat; q++) run(1); use('quiet'); for (let i = 0; i < 80 && G.solo.lining < 60; i++) { run(5); if (G.solo.breath < 1) { G.solo.pearls++; G.op({ op: 'crush' }); G.op({ op: 'crush' }); G.gain({}, 6) } } if (G.solo.lining < 60) throw new Error('lining ' + G.solo.lining); G.rise(); G.gain({ lotus: 1 }); G.solo.breath = G.me.breath = G.me.maxBreath; unrung.ui.open('self') })
  await p.getByRole('button', { name: 'Break through' }).click(); await p.evaluate(() => new Promise((done) => { let hits = 0, armed = true; const go = () => { const b = document.querySelector('.trial'), r = +(b?.querySelectorAll('circle')[1]?.getAttribute('r') ?? 0); if (!b || b.dataset.end) return done(); if (armed && Math.abs(r - 44) < 5) { b.querySelector('.btn.main').click(); hits++; armed = false } if (r > 90) armed = true; requestAnimationFrame(go) }; go() })); await p.getByRole('button', { name: 'Stand up' }).click()
  eq(await p.evaluate(() => unrung.game.solo.stage), 1, 'stage after breakthrough')
  await go('m6:2', () => story.talk('zhi'))
  writeFileSync(mid, JSON.stringify(await p.evaluate(() => unrung.game.solo)))
}], ['chapters seven to nine: the cave, the Hushwarden and an ending', async ({ open, eq, ok }) => {
  ok(existsSync(mid), 'run the first half once before this one')
  const p = await open(); await p.evaluate((s) => { unrung.game.begin(s, 1, false); unrung.ui.closeAll() }, JSON.parse(readFileSync(mid, 'utf8'))); await p.waitForFunction(() => unrung.game.mode === 'play'); await equip(p); const go = player(p, eq)
  await go('m7:0', () => { put(-110.5, -125.5); use('caveDoor'); story.until(() => unrung.game.zone.id === 'hollow', 6, 'the cave') })
  await p.screenshot({ path: new URL('./shots/hollow.png', import.meta.url).pathname })
  await go('m7:1', () => { const G = unrung.game, L = G.scene.live; for (const i of [1, 3, 2, 0]) { put(L['cs' + i].x, L['cs' + i].z + 1.2); use('cs' + i) } story.until(() => G.solo.flags.caveOpen, 5, 'the bronze door') })
  // An under-levelled hero would lose to the Hushwarden, as intended. Give the kit a player has by then.
  await go('m8:0', () => { const G = unrung.game, s = G.solo; s.stage = 3; for (const id of ['dewmother', 'emberthroat']) if (!s.chimes.some((c) => c.id === id)) s.chimes.push({ id, level: 2, satiety: 100 }); for (const c of s.chimes) { c.level = 2; c.satiety = 100 } s.worn = ['firstlight', 'bronzeskin', 'dewmother', 'emberthroat']; s.items.salve = 8; s.hp = 1e3; s.breath = 1e3; G.sync(); G.me.hp = G.me.maxHp; put(2, -52); run(1); if (!G.boss) throw new Error('no boss'); window.bossTime = story.fight('hushwarden', 400); run(5) })
  console.log('     boss fell after', await p.evaluate(() => Math.round(window.bossTime)), 's of simulated play, with', await p.evaluate(() => `${unrung.game.me.hp | 0} health and ${unrung.game.solo.items.salve ?? 0} salves left`))
  await go('m8:1', () => { put(2, -75.2); use('clapper'); unrung.ui.closeAll(); run(1) })
  await go('m9:0', () => { put(0, 6); use('caveExit'); story.until(() => unrung.game.zone.id === 'mountain', 5, 'leaving'); story.talk('sui') })
  writeFileSync(last, JSON.stringify(await p.evaluate(() => unrung.game.solo)))
  await go('m9:1', () => { put(0, 3.4); use('greatBell') }); await p.getByText('No more names').click(); await p.getByRole('button', { name: 'Leave it', exact: true }).click(); await p.evaluate(() => { story.until(() => unrung.game.mode === 'play', 60, 'the ending') })
  if (await step(p) === 'm9:2') await p.evaluate(() => story.talk('tuo'))
  eq(await step(p), 'none', 'story finished'); ok(await p.evaluate(() => unrung.game.solo.flags.unrung === 1), 'the choice is remembered')
}], ['the other ending', async ({ open, eq, ok }) => {
  const p = await open(); await p.evaluate((s) => { unrung.game.begin(s, 1, false); unrung.ui.closeAll() }, JSON.parse(readFileSync(last, 'utf8'))); await p.waitForFunction(() => unrung.game.mode === 'play'); await equip(p); const go = player(p, eq)
  await go('m9:1', () => { put(0, 3.4); use('greatBell') }); await p.getByText('Let Elder Sui').click(); await p.getByRole('button', { name: 'Ring it', exact: true }).click(); await p.evaluate(() => { story.until(() => unrung.game.mode === 'play', 60, 'the ending') }); if (await step(p) === 'm9:2') await p.evaluate(() => story.talk('tuo'))
  eq(await step(p), 'none', 'story finished'); ok(await p.evaluate(() => unrung.game.solo.flags.rung === 1 && !unrung.game.solo.flags.unrung), 'the choice is remembered')
}]])
