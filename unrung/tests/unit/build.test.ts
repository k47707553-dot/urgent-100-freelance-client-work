import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bundle } from '../../scripts/build.ts'
test('the bundler refuses a name the other module does not export, and import cycles', () => {
  const d = mkdtempSync(join(tmpdir(), 'unrung-build-')), put = (n: string, s: string) => { writeFileSync(join(d, n), s); return join(d, n) }
  put('a.ts', 'export const ONE = 1, TWO = 2\n'); assert.throws(() => bundle(put('b.ts', "import { ONE, TWO } from './a.ts'\nconsole.log(ONE, TWO)\n")), /imports TWO/)
  assert.ok(bundle(put('c.ts', "import { ONE } from './a.ts'\nconsole.log(ONE)\n")).includes('const ONE = 1'))
  put('x.ts', "import { Y } from './y.ts'\nexport const X = Y\n"); assert.throws(() => bundle(put('y.ts', "import { X } from './x.ts'\nexport const Y = X\n")), /cycle/); rmSync(d, { recursive: true })
})
