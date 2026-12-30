import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, Server, Socket } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MAX_MESSAGE } from '../shared/net/protocol.ts'
import { Hub } from './hub.ts'
import { Store } from './store.ts'
import { upgrade } from './ws.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export interface Running { port: number; hub: Hub; stop(): Promise<void> }

/** Serves the game and the co-op socket from one port. `db` may be ':memory:'. */
export function serve(o: { port: number; host?: string; db: string; html: () => string; trustProxy?: boolean; origins?: string[] }): Promise<Running> {
  const store = new Store(o.db), hub = new Hub(store)
  let cached: { html: string | null; headers: Record<string, string> } = { html: null, headers: {} }
  const page = () => {
    const html = o.html()
    if (html !== cached.html) {
      const script = /<script>([\s\S]*)<\/script>/.exec(html)?.[1] ?? ''
      cached = { html, headers: {
        'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'SAMEORIGIN',
        'content-security-policy': `default-src 'none'; script-src 'sha256-${createHash('sha256').update(script).digest('base64')}'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data: blob:; connect-src 'self' ws: wss:; base-uri 'none'; form-action 'none'`,
      } }
    }
    return cached
  }
  const http: Server = createServer((q, r) => {
    const path = (q.url ?? '/').split('?')[0]
    if (q.method !== 'GET' && q.method !== 'HEAD') { r.writeHead(405); return r.end() }
    if (path === '/health') { r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify({ ok: true, ...hub.stats })) }
    if (path === '/favicon.ico') { r.writeHead(204); return r.end() }
    if (path !== '/' && path !== '/index.html') { r.writeHead(404, { 'content-type': 'text/plain' }); return r.end('Not found') }
    try { const p = page(); r.writeHead(200, p.headers); r.end(q.method === 'HEAD' ? '' : p.html ?? '') } catch (e) { console.error('page failed:', e); r.writeHead(500, { 'content-type': 'text/plain' }); r.end('The game could not be built. See the server log.') }
  })
  http.on('upgrade', (q: IncomingMessage, sock: Socket, head: Buffer) => {
    const origin = q.headers.origin
    // Browsers always send Origin. A page from another site may not use a visitor's connection.
    let same = !origin; if (origin) { try { same = new URL(origin).host === q.headers.host || !!o.origins?.includes(origin) } catch { same = false } }
    if ((q.url ?? '').split('?')[0] !== '/ws' || !same) { sock.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return }
    const w = upgrade(q, sock, head, MAX_MESSAGE); if (!w) return
    const ip = (o.trustProxy && q.headers['x-forwarded-for']?.split(',')[0].trim()) || sock.remoteAddress || '?', c = hub.open(w, ip)
    if (c) { w.onText = c.text; w.onClose = c.close }
  })
  let last = performance.now()
  const timer = setInterval(() => { const n = performance.now(); try { hub.tick((n - last) / 1000) } catch (e) { console.error('tick failed:', e) } last = n }, 15)
  return new Promise((done, fail) => {
    http.on('error', fail)
    http.listen(o.port, o.host ?? '0.0.0.0', () => done({ port: http.address().port, hub, stop: () => new Promise((end) => { clearInterval(timer); hub.shutdown(); setTimeout(() => { store.close(); http.close(() => end()) }, 60) }) }))
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dev = process.argv.includes('--dev'), file = join(root, 'dist/index.html'), db = process.env.UNRUNG_DB ?? join(root, 'data/unrung.db')
  mkdirSync(dirname(db), { recursive: true })
  const build = dev ? await import('../scripts/build.ts') : null
  if (!dev && !existsSync(file)) { console.error('dist/index.html is missing. Run: npm run build'); process.exit(1) }
  const run = await serve({ port: Number(process.env.PORT ?? 8787), host: process.env.HOST, db, trustProxy: process.env.TRUST_PROXY === '1', origins: process.env.ORIGINS?.split(','), html: () => (build ? build.page(build.bundle('client/main.ts')) : readFileSync(file, 'utf8')) })
  console.log(`UNRUNG is listening on http://localhost:${run.port}${dev ? '  (dev: rebuilt on every page load)' : ''}`)
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => void run.stop().then(() => process.exit(0)))
}
