/**
 * Build: strips types with Node, orders modules by import and writes one self-contained dist/index.html.
 * Convention that keeps this small: named imports/exports only, no cycles, no re-assigned exports.
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { dirname, relative, resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripTypeScriptTypes } from 'node:module'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const IMPORT = /^import\s+(?:\{([^}]*)\}|\*\s+as\s+(\w+))\s+from\s+'(\.[^']+)';?[ \t]*$/gm
interface Mod { id: string; code: string; deps: string[]; names: string[] }

export function bundle(entry: string): string {
  const mods = new Map<string, Mod>(), order: Mod[] = [], open = new Set<string>()
  const name = (p: string) => '$' + relative(root, p).replace(/\W+/g, '_')
  const visit = (path: string) => {
    if (mods.has(path)) return
    if (open.has(path)) throw new Error('Import cycle through ' + relative(root, path))
    open.add(path)
    let code = stripTypeScriptTypes(readFileSync(path, 'utf8'), { mode: 'strip' })
    const deps: string[] = [], names: string[] = [], wants: [string, string][] = []
    code = code.replace(IMPORT, (_m: string, list: string | undefined, star: string | undefined, from: string) => {
      const dep = resolve(dirname(path), from); deps.push(dep)
      for (const n of (list ?? '').split(',')) { const w = n.trim().split(/\s+as\s+/)[0]; if (w) wants.push([dep, w]) }
      return star ? `const ${star} = ${name(dep)};` : `const { ${(list ?? '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.replace(/\s+as\s+/, ': ')).join(', ')} } = ${name(dep)};`
    })
    if (/^\s*import\s/m.test(code)) throw new Error('Unsupported import form in ' + relative(root, path) + ': ' + /^\s*import\s.*/m.exec(code)![0])
    code = code.replace(/^export\s+(async\s+function|function|class|const|let)\s+([\w$]+)/gm, (_m: string, k: string, n: string) => { names.push(n); return `${k} ${n}` })
    code = code.replace(/^export\s+\{([^}]*)\};?/gm, (_m: string, l: string) => { names.push(...l.split(',').map((s) => s.trim()).filter(Boolean)); return '' })
    if (/^export\s/m.test(code)) throw new Error('Unsupported export form in ' + relative(root, path))
    deps.forEach(visit)
    // A name the other module does not export would otherwise arrive as undefined and fail quietly.
    for (const [dep, w] of wants) if (!mods.get(dep)!.names.includes(w)) throw new Error(`${relative(root, path)} imports ${w}, which ${relative(root, dep)} does not export on a line of its own`)
    open.delete(path)
    const m = { id: name(path), deps, names, code: `const ${name(path)} = (() => {\n${code}\nreturn { ${[...new Set(names)].join(', ')} };\n})();` }
    mods.set(path, m); order.push(m)
  }
  visit(resolve(root, entry))
  // Blank lines left by type stripping are squeezed; the code is otherwise readable.
  return `'use strict';\n` + order.map((m) => m.code).join('\n').replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n')
}
export function page(js: string): string {
  const html = readFileSync(join(root, 'index.html'), 'utf8'), css = readFileSync(join(root, 'client/ui/style.css'), 'utf8')
  return html.replace('/*STYLE*/', () => css).replace('/*SCRIPT*/', () => js.replace(/<\/script/g, '<\\/script'))
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const js = bundle('client/main.ts')
  mkdirSync(join(root, 'dist/js'), { recursive: true })
  writeFileSync(join(root, 'dist/js/game.js'), js)
  if (!process.argv.includes('--js-only')) {
    rmSync(join(root, 'dist/index.html'), { force: true })
    const out = page(js); writeFileSync(join(root, 'dist/index.html'), out)
    console.log(`dist/index.html  ${(out.length / 1024).toFixed(0)} KB`)
  }
}
