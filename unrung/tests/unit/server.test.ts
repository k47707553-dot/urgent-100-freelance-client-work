import assert from 'node:assert/strict'
import { mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { serve } from '../../server/main.ts'
import type { Running } from '../../server/main.ts'
import { Run } from '../../server/run.ts'
import { companyState } from '../../server/store.ts'
import { rng } from '../../shared/math.ts'
import { PROTOCOL, clean, readClient } from '../../shared/net/protocol.ts'
import type { ClientMsg, ServerMsg } from '../../shared/net/protocol.ts'

const dir = join(tmpdir(), 'unrung-test-' + Date.now()); mkdirSync(dir, { recursive: true })
let S: Running = await serve({ port: 0, host: '127.0.0.1', db: join(dir, 'a.db'), html: () => '<script>1</script>' })
after(async () => { await S.stop(); rmSync(dir, { recursive: true, force: true }) })
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

class Bot {
  ws: WebSocket; got: ServerMsg[] = []; token = ''; code = ''; id = 0; closed = false
  constructor() { this.ws = new WebSocket(`ws://127.0.0.1:${S.port}/ws`); this.ws.onmessage = (e) => { const m = JSON.parse(e.data as string) as ServerMsg; this.got.push(m); if (m.t === 'welcome') { this.token = m.token; this.code = m.code; this.id = m.me.id } }; this.ws.onclose = () => { this.closed = true } }
  say(m: ClientMsg) { this.ws.send(JSON.stringify(m)) }
  last<T extends ServerMsg['t']>(t: T) { return this.got.filter((m) => m.t === t).at(-1) as Extract<ServerMsg, { t: T }> | undefined }
  async until<T extends ServerMsg['t']>(t: T, ok: (m: Extract<ServerMsg, { t: T }>) => boolean = () => true, ms = 4000) { for (let i = 0; i < ms / 10; i++) { const m = this.got.filter((q) => q.t === t).findLast((q) => ok(q as Extract<ServerMsg, { t: T }>)); if (m) return m as Extract<ServerMsg, { t: T }>; await wait(10) } throw new Error(`never received ${t}; notes: ${JSON.stringify(this.got.filter((q) => q.t === 'note'))}`) }
  static async enter(name: string, token: string | null = null) { const b = new Bot(); await new Promise<void>((r, f) => { b.ws.onopen = () => r(); b.ws.onerror = () => f(new Error('no connection')) }); b.say({ t: 'hello', v: PROTOCOL, token, name }); await b.until('satchel'); return b }
}

test('messages: malformed, oversized and forged input is refused', () => {
  for (const s of ['', 'x', '[]', '{}', '{"t":"nope"}', '{"t":"move","p":[1,2,null,0],"s":1,"b":0}', '{"t":"op","n":1,"o":{"op":"buy","shop":"peng","index":0,"n":-5}}', '{"t":"op","n":1,"o":{"op":"use","item":"__proto__"}}', '{"t":"put","pearls":1.5,"items":{}}', '{"t":"put","pearls":1,"items":{"horn":-3}}', '{"t":"hello","v":1,"token":"short","name":"a"}', JSON.stringify({ t: 'chat', to: 'hall', text: 'a'.repeat(5000) })]) assert.equal(readClient(s), null, s.slice(0, 60))
  assert.equal(clean('  a\u202e\u0007 b\n\n c ', 10), 'a b c')
})
test('guests: a token brings back the same account, a made-up one does not', async () => {
  const a = await Bot.enter('Ash'), t = a.token, id = a.id; a.ws.close(); await wait(50)
  const b = await Bot.enter('Other', t); assert.equal(b.id, id); assert.equal(b.last('welcome')!.me.name, 'Ash')
  const c = await Bot.enter('Forger', 'f'.repeat(48)); assert.notEqual(c.id, id); b.ws.close(); c.ws.close()
})
test('satchel: only the server changes it, and it survives a restart', async () => {
  const a = await Bot.enter('Buyer'), before = a.last('satchel')!.s
  a.say({ t: 'op', n: 1, o: { op: 'buy', shop: 'peng', index: 0, n: 2 } }); assert.equal((await a.until('did', (m) => m.n === 1)).ok, true)
  const s = a.last('satchel')!.s; assert.equal(s.items.riceCake, before.items.riceCake! + 2); assert.equal(s.pearls, before.pearls - 8)
  a.say({ t: 'op', n: 2, o: { op: 'buy', shop: 'qiao', index: 2, n: 1 } }); assert.equal((await a.until('did', (m) => m.n === 2)).ok, false); assert.equal(a.last('satchel')!.s.pearls, s.pearls)
  const token = a.token; await S.stop(); S = await serve({ port: 0, host: '127.0.0.1', db: join(dir, 'a.db'), html: () => '' })
  const b = await Bot.enter('', token); assert.equal(b.last('satchel')!.s.pearls, s.pearls); b.ws.close()
})
test('friends, invitation, party, chat and leaving', async () => {
  const a = await Bot.enter('Ann'), b = await Bot.enter('Ben')
  a.say({ t: 'friend', code: b.code }); await b.until('social', (m) => m.asks.some((p) => p.id === a.id)); b.say({ t: 'befriend', id: a.id, ok: true }); await a.until('social', (m) => m.friends.some((f) => f.id === b.id && f.online))
  a.say({ t: 'create' }); const p = await a.until('party', (m) => !!m.p); a.say({ t: 'invite', id: b.id }); const i = await b.until('social', (m) => m.invites.length > 0); assert.equal(i.invites[0].code, p.p!.code)
  b.say({ t: 'join', code: p.p!.code }); await a.until('party', (m) => m.p?.members.length === 2)
  b.say({ t: 'chat', to: 'party', text: 'hello' }); assert.equal((await a.until('chat')).text, 'hello')
  a.say({ t: 'start' }); await a.until('note', (m) => m.text === 'Not everyone is ready.')
  a.say({ t: 'leave' }); await b.until('party', (m) => m.p?.lead === b.id && m.p.members.length === 1); a.ws.close(); b.ws.close()
  await b.until('social', () => true); const c = await Bot.enter('Cy'); c.say({ t: 'join', code: 'ZZZZZ' }); await c.until('note', (m) => /No company/.test(m.text)); c.ws.close()
})
test('trade: sealed by both, atomic, and changing an offer breaks the seals', async () => {
  const a = await Bot.enter('T1'), b = await Bot.enter('T2'); a.say({ t: 'create' }); const p = await a.until('party', (m) => !!m.p); b.say({ t: 'join', code: p.p!.code }); await b.until('party', (m) => !!m.p)
  a.say({ t: 'offer', id: b.id }); await b.until('trade', (m) => !!m.v?.asked); b.say({ t: 'accept', ok: true }); await a.until('trade', (m) => !!m.v?.open)
  a.say({ t: 'put', pearls: 9999, items: {} }); await a.until('note', (m) => /cannot offer/.test(m.text))
  a.say({ t: 'put', pearls: 10, items: {} }); b.say({ t: 'put', pearls: 0, items: { horn: 1 } }); await a.until('trade', (m) => m.v?.theirs.items.horn === 1 && m.v.mine.pearls === 10)
  a.say({ t: 'seal', on: true }); await b.until('trade', (m) => !!m.v?.theirs.sealed); b.say({ t: 'put', pearls: 0, items: {} }); await a.until('trade', (m) => !!m.v && !m.v.mine.sealed && !m.v.theirs.items.horn)
  b.say({ t: 'put', pearls: 0, items: { horn: 1 } }); await wait(60); a.say({ t: 'seal', on: true }); b.say({ t: 'seal', on: true }); await a.until('note', (m) => m.text === 'The trade is done.'); await wait(40)
  assert.equal(a.last('satchel')!.s.pearls, 14); assert.equal(b.last('satchel')!.s.pearls, 34); assert.equal(a.last('satchel')!.s.items.horn, 2); assert.equal(b.last('satchel')!.s.items.horn, undefined); a.ws.close(); b.ws.close()
})
test('expedition: shared snapshots, teleports refused, dropped players return to their place', async () => {
  const a = await Bot.enter('E1'), b = await Bot.enter('E2'); a.say({ t: 'create' }); const p = await a.until('party', (m) => !!m.p); b.say({ t: 'join', code: p.p!.code }); await b.until('party', (m) => !!m.p); b.say({ t: 'ready', on: true }); await a.until('party', (m) => !!m.p?.members.find((x) => x.id === b.id)?.ready)
  a.say({ t: 'start' }); const r = await b.until('run'); assert.equal(r.members.length, 2); const s0 = await a.until('snap', (m) => m.f.length === 2), y = s0.f[0][2]
  a.say({ t: 'move', p: [0, y, -90, 0], s: 5, b: 0 }); await a.until('pull'); const row = () => a.last('snap')!.f.find((f) => f[0] === a.id)!; assert.ok(row()[3] > 5)
  let z = row()[3]; const x = row()[1]; for (let i = 0; i < 10; i++) { z -= 0.3; a.say({ t: 'move', p: [x, y, z, 3.1], s: 4.9, b: 0 }); await wait(66) } await wait(150)
  const seen = b.last('snap')!.f.find((f) => f[0] === a.id)!; assert.ok(Math.abs(seen[3] - z) < 0.5, `B sees A at ${seen[3]}, A is at ${z}`)
  a.say({ t: 'op', n: 9, o: { op: 'buy', shop: 'peng', index: 0, n: 1 } }); assert.equal((await a.until('did', (m) => m.n === 9)).ok, false)
  const token = b.token; b.ws.close(); await a.until('snap', (m) => m.f.length === 1); await a.until('party', (m) => m.p?.members.find((q) => q.id === b.id)?.online === false)
  const b2 = await Bot.enter('', token); await b2.until('run'); await a.until('snap', (m) => m.at > 0 && m.f.length === 2 && a.last('snap') === m)
  a.say({ t: 'quit' }); await a.until('over'); a.ws.close(); b2.ws.close()
})
test('abuse: floods are dropped and garbage closes the connection', async () => {
  const a = await Bot.enter('Loud'); for (let i = 0; i < 12; i++) a.say({ t: 'chat', to: 'hall', text: 'x' + i }); await a.until('note', (m) => /echo/.test(m.text)); await wait(50); assert.ok(a.got.filter((m) => m.t === 'chat').length <= 6)
  for (let i = 0; i < 20; i++) a.ws.send('garbage'); await wait(150); assert.equal(a.closed, true)
})
test('http: only the page and health are served, with a strict policy', async () => {
  const u = `http://127.0.0.1:${S.port}`, h = await (await fetch(u + '/health')).json() as { ok: boolean }; assert.equal(h.ok, true)
  assert.equal((await fetch(u + '/../package.json')).status, 404); assert.equal((await fetch(u + '/data/unrung.db')).status, 404); assert.ok((await fetch(u)).headers.get('content-security-policy')?.includes("default-src 'none'"))
})
test('expedition rules: three terraces, then rewards granted by the server', () => {
  const st = companyState(), run = new Run([{ id: 1, state: st, send: () => {} }], rng(5)), pearls = st.pearls, m = run.members.get(1)!
  for (let i = 0; i < 30 * 200 && !run.over; i++) { m.f.hp = m.f.maxHp; const room = [[0, 0], [0, -42], [0, -92]][Math.min(2, run.stage)]; m.f.x = room[0]; m.f.z = room[1]; m.f.y = run.sim.zone.height(room[0], room[1]); for (const e of run.sim.foes.values()) if (i % 20 === 0) run.sim.damage(e, 60, m.f, 0, false); run.tick(1 / 30); run.snap() }
  assert.deepEqual(run.over, { won: true }); const lines = run.settle().get(1)!; assert.ok(lines.includes('18 pearls')); assert.ok(st.pearls >= pearls + 18); assert.equal(st.flags.clears, 1)
  const lost = new Run([{ id: 1, state: companyState(), send: () => {} }], rng(6)); lost.members.get(1)!.f.down = true; for (let i = 0; i < 120; i++) lost.tick(1 / 30); assert.deepEqual(lost.over, { won: false }); assert.deepEqual(lost.settle().get(1), [])
})
