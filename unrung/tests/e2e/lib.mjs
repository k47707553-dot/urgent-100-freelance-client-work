// Shared by the browser suites. Uses a globally installed Playwright; the game itself has no dependencies.
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execSync } from 'node:child_process'
import { serve } from '../../server/main.ts'

const need = createRequire(import.meta.url)
let pw; try { pw = need('playwright') } catch { pw = need(join(execSync('npm root -g').toString().trim(), 'playwright')) }
export const root = resolve(import.meta.dirname, '../..')
export const out = join(root, 'tests/e2e/shots'); mkdirSync(out, { recursive: true })

/** Runs `[name, fn]` cases against a real server and a real Chromium. */
export async function suite(name, cases) {
  const dir = join(tmpdir(), `unrung-e2e-${name}-${process.pid}`); mkdirSync(dir, { recursive: true })
  const server = await serve({ port: 0, host: '127.0.0.1', db: join(dir, 'e2e.db'), html: () => readFileSync(join(root, 'dist/index.html'), 'utf8') })
  const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
  let failed = 0
  const T = {
    server, browser, url: `http://127.0.0.1:${server.port}/`,
    /** Opens the game to its title. Every console error fails the case. */
    async open(o = {}) {
      const ctx = o.ctx ?? await browser.newContext({ viewport: o.vp ?? { width: 800, height: 500 }, ...(o.device ?? {}) }), page = await ctx.newPage()
      page.errors = []
      page.on('pageerror', (e) => page.errors.push('page: ' + e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|fonts\./.test(m.text() + m.location().url)) page.errors.push('console: ' + m.text()) })
      await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort())
      if (!o.ctx) await page.addInitScript(() => { if (!localStorage.getItem('unrung.settings')) localStorage.setItem('unrung.settings', JSON.stringify({ quality: 'low', dynamic: false })) })
      await page.goto(T.url + '?debug'); await page.waitForFunction(() => window.unrung?.game.mode === 'title' && !document.querySelector('.boot'), null, { timeout: 90000 })
      page.setDefaultTimeout(+(process.env.WAIT ?? 12000))
      await page.evaluate(() => {
        // There is no GPU here, so a frame takes most of a second. Draw one now and then and let the game run at full pace between.
        { const { R } = unrung, draw = R.frame; let last = 0; window.drawn = 0; R.frame = function (...a) { if (performance.now() - last < 2500 && !window.sharp) return; draw.apply(R, a); window.drawn++; last = performance.now() } }
        /** Advances the real game loop quickly by leaving out the drawing. */
        window.run = (sec) => { const { R, game, ui } = unrung, f = R.frame; R.frame = () => {}; try { for (let i = 0; i < sec * 30; i++) { game.update(1 / 30); if (i % 5 === 4) ui.frame(1 / 6, null) } } finally { R.frame = f } }
        window.put = (x, z) => { const { game: G } = unrung; G.m.x = G.me.x = x; G.m.z = G.me.z = z; G.m.y = G.me.y = G.zone.height(x, z) + 0.1; G.m.vx = G.m.vz = G.m.vy = 0; run(0.4) }
        window.use = (id) => { const { game: G } = unrung; if (!G.prompt?.id.startsWith(id)) throw new Error(`wanted prompt ${id}, found ${G.prompt?.id} at ${G.m.x.toFixed(1)},${G.m.z.toFixed(1)}`); G.prompt.run(); run(1.4) }
      })
      return page
    },
    eq(a, b, why) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${why}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`) },
    ok(a, why) { if (!a) throw new Error(why) },
  }
  const only = process.argv[2] || undefined
  for (const [n, f] of cases) {
    if (only && !n.includes(only)) continue
    const t0 = Date.now(), before = browser.contexts().length
    try { const pages = []; const open = T.open; await f({ ...T, open: async (o) => { const p = await open(o); pages.push(p); return p } }); for (const p of pages) T.ok(await p.evaluate(() => window.drawn !== 0), 'nothing was drawn'); for (const p of pages) if (p.errors.length) throw new Error('Errors in the page:\n' + p.errors.join('\n')); console.log(`ok   ${name}: ${n} (${((Date.now() - t0) / 1000).toFixed(1)} s)`) } catch (e) { failed++; console.log(`FAIL ${name}: ${n}\n     ${String(e.stack ?? e).split('\n').slice(0, 60).join('\n     ')}`); const p = browser.contexts().at(-1)?.pages().at(-1); if (p) await p.screenshot({ path: join(out, `fail-${name}-${n.slice(0, 8).trim()}.png`) }).catch(() => {}) }
    for (const c of browser.contexts().slice(before)) await c.close().catch(() => {})
  }
  await browser.close(); await server.stop(); rmSync(dir, { recursive: true, force: true })
  process.exitCode = failed ? 1 : 0
}
