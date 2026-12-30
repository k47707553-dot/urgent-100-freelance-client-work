// Minimal declarations for the Node built-ins this project uses, so type checking needs no installed packages.
declare module 'node:http' {
  export interface IncomingMessage { url?: string; method?: string; headers: Record<string, string | undefined>; socket: Socket }
  export interface ServerResponse { writeHead(s: number, h?: Record<string, string | number>): void; end(b?: string | Uint8Array): void }
  export interface Socket {
    write(b: Uint8Array | string): boolean; end(b?: Uint8Array | string): void; destroy(): void; setNoDelay(v: boolean): void; setTimeout(ms: number): void
    on(e: string, f: (...a: any[]) => void): void; remoteAddress?: string; destroyed: boolean; writableLength: number
  }
  export interface Server {
    listen(p: number, h: string, f: () => void): void; close(f?: () => void): void
    on(e: string, f: (...a: any[]) => void): void; address(): { port: number }
  }
  export function createServer(f: (q: IncomingMessage, r: ServerResponse) => void): Server
}
declare module 'node:crypto' {
  export function createHash(a: string): { update(d: string): { digest(e: string): string } }
  export function randomBytes(n: number): { toString(e: string): string }
  export function randomInt(a: number, b?: number): number
}
declare module 'node:fs' {
  export function readFileSync(p: string | URL, e: 'utf8'): string
  export function readFileSync(p: string | URL): Uint8Array
  export function writeFileSync(p: string, d: string | Uint8Array): void
  export function mkdirSync(p: string, o?: { recursive: boolean }): void
  export function existsSync(p: string): boolean
  export function mkdtempSync(p: string): string
  export function readdirSync(p: string): string[]
  export function rmSync(p: string, o?: { recursive?: boolean; force?: boolean }): void
}
declare module 'node:path' {
  export function resolve(...p: string[]): string
  export function dirname(p: string): string
  export function relative(a: string, b: string): string
  export function extname(p: string): string
  export function join(...p: string[]): string
}
declare module 'node:net' { export type { Socket } from 'node:http' }
declare module 'node:os' { export function tmpdir(): string }
declare module 'node:url' { export function fileURLToPath(u: string): string }
declare module 'node:module' { export function stripTypeScriptTypes(s: string, o?: { mode?: 'strip' }): string }
declare module 'node:sqlite' {
  export class DatabaseSync {
    constructor(p: string); exec(s: string): void; close(): void
    prepare(s: string): StatementSync
  }
  export interface StatementSync { run(...a: any[]): { changes: number }; get(...a: any[]): any; all(...a: any[]): any[] }
}
declare module 'node:test' {
  export function test(n: string, f: () => void | Promise<void>): void
  export function describe(n: string, f: () => void): void
  export function after(f: () => void | Promise<void>): void
}
declare module 'node:assert/strict' {
  const a: {
    (v: unknown, m?: string): void; ok(v: unknown, m?: string): void; equal(a: unknown, b: unknown, m?: string): void
    notEqual(a: unknown, b: unknown, m?: string): void; deepEqual(a: unknown, b: unknown, m?: string): void
    throws(f: () => void, m?: RegExp): void
  }
  export default a
}
declare const process: { argv: string[]; env: Record<string, string | undefined>; exit(c: number): void; on(e: string, f: (...a: any[]) => void): void }
declare class Buffer extends Uint8Array {
  static from(d: string | Uint8Array | number[], e?: string): Buffer; static alloc(n: number): Buffer; static concat(l: Uint8Array[]): Buffer
  static byteLength(s: string): number
  copy(t: Uint8Array, at?: number): number
  readUInt16BE(o: number): number; writeUInt16BE(v: number, o: number): void; readUInt32BE(o: number): number; writeUInt32BE(v: number, o: number): void
  toString(e?: string, a?: number, b?: number): string; subarray(a?: number, b?: number): Buffer
}

interface ImportMeta { dirname: string }
