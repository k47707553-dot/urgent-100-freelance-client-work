// Builds the game, then runs every browser suite at once, each with its own server and browser.
import { execFileSync, spawn } from 'node:child_process'
import { join } from 'node:path'
const here = import.meta.dirname, t0 = Date.now()
execFileSync(process.execPath, ['--no-warnings', join(here, '../../scripts/build.ts')], { stdio: 'inherit' })
const run = (file, env = {}) => new Promise((done) => { const p = spawn(process.execPath, ['--no-warnings', join(here, file)], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'inherit'] }); let s = ''; p.stdout.on('data', (d) => { s += d }); p.on('close', (c) => { process.stdout.write(s); done(c ?? 1) }) })
const codes = await Promise.all([run('basics.mjs', { PART: 'menus' }), run('basics.mjs', { PART: 'moving' }), run('coop.mjs'), run('story.mjs')])
console.log(`${codes.some(Boolean) ? 'FAILED' : 'All browser suites passed'} in ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(codes.some(Boolean) ? 1 : 0)
