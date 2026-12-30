import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
const root = join(import.meta.dirname, '../..'), read = (p: string) => readFileSync(join(root, p), 'utf8')
const M = JSON.parse(read('asset-manifest.json')) as { assets: { id: string; kind: string; source: string; symbol: string }[] }
test('every asset in the manifest exists where it says', () => {
  assert.equal(new Set(M.assets.map((a) => a.id)).size, M.assets.length)
  for (const a of M.assets) { const src = read(a.source); assert.ok(a.kind === 'sound' ? src.includes(`case '${a.symbol}'`) : new RegExp(`export (const|function) ${a.symbol}\\b`).test(src), a.id) }
})
test('every sound the game asks for is one it can make', () => {
  const known = new Set(M.assets.filter((a) => a.kind === 'sound').map((a) => a.symbol)), files = ['game', 'ui', 'net', 'char'].flatMap((d) => readdirSync(join(root, 'client', d)).filter((f) => f.endsWith('.ts')).map((f) => `client/${d}/${f}`))
  for (const f of files) for (const m of read(f).matchAll(/snd\??\.play\('(\w+)'/g)) assert.ok(known.has(m[1]), `${f} plays ${m[1]}`)
})
