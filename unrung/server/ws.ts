import { createHash } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { Socket } from 'node:net'

/** The part of RFC 6455 a game needs: text frames, fragments, ping, pong, close. */
export class Wire {
  onText: (s: string) => void = () => {}
  onClose: () => void = () => {}
  alive = true
  private sock: Socket
  private buf: Buffer = Buffer.alloc(0)
  private parts: Buffer[] = []
  private partLen = 0
  private open = true
  private max: number

  constructor(sock: Socket, head: Buffer, max: number) {
    this.sock = sock; this.max = max
    sock.setNoDelay(true); sock.setTimeout(0)
    sock.on('data', (d: Buffer) => { this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d; this.read() })
    sock.on('close', () => this.gone()); sock.on('error', () => this.gone())
    if (head.length) { this.buf = head; this.read() }
  }
  private gone() { if (this.open) { this.open = false; this.onClose() } }
  private read() {
    while (this.open && this.buf.length >= 2) {
      const b = this.buf, fin = b[0] & 128, op = b[0] & 15, masked = b[1] & 128
      let len = b[1] & 127, at = 2
      if (b[0] & 112 || !masked) return this.close(1002, 'Bad frame')
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); at = 4 } else if (len === 127) return this.close(1009, 'Too large')
      if (len + this.partLen > this.max) return this.close(1009, 'Too large')
      if (op > 7 && (len > 125 || !fin)) return this.close(1002, 'Bad control frame')
      if (b.length < at + 4 + len) return
      const mask = b.subarray(at, at + 4), body = Buffer.from(b.subarray(at + 4, at + 4 + len)); for (let i = 0; i < len; i++) body[i] ^= mask[i & 3]
      this.buf = b.subarray(at + 4 + len)
      if (op === 8) return this.close(1000, '')
      if (op === 9) { this.frame(10, body); continue }
      if (op === 10) { this.alive = true; continue }
      if (op === 2) return this.close(1003, 'Text only')
      if (op === 1 ? this.parts.length : op === 0 ? !this.parts.length : true) return this.close(1002, 'Bad sequence')
      this.parts.push(body); this.partLen += len
      if (fin) { const whole = Buffer.concat(this.parts); this.parts = []; this.partLen = 0; this.alive = true; this.onText(whole.toString('utf8')) }
    }
  }
  private frame(op: number, body: Buffer) {
    if (!this.open) return
    const n = body.length, head = n < 126 ? Buffer.from([128 | op, n]) : n < 65536 ? Buffer.from([128 | op, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([128 | op, 127, 0, 0, 0, 0]), Buffer.from([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255])])
    this.sock.write(Buffer.concat([head, body]))
  }
  /** Bytes waiting on a slow connection. */
  get backlog() { return this.sock.writableLength }
  send(s: string) { this.frame(1, Buffer.from(s, 'utf8')) }
  ping() { this.frame(9, Buffer.alloc(0)) }
  close(code: number, why: string) {
    if (!this.open) return
    const w = Buffer.from(why, 'utf8').subarray(0, 100), b = Buffer.alloc(2 + w.length); b.writeUInt16BE(code, 0); w.copy(b, 2); this.frame(8, b)
    this.sock.end(); this.gone()
    // A peer that never finishes the handshake does not get to keep the socket.
    setTimeout(() => this.sock.destroy(), 2000)
  }
}
export function upgrade(req: IncomingMessage, sock: Socket, head: Buffer, max: number): Wire | null {
  const key = req.headers['sec-websocket-key']
  if (req.method !== 'GET' || String(req.headers.upgrade).toLowerCase() !== 'websocket' || typeof key !== 'string' || req.headers['sec-websocket-version'] !== '13') { sock.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); return null }
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n')
  return new Wire(sock, head, max)
}
