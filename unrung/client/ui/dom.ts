import { CHIMES, TONES } from '../../shared/data/chimes.ts'
import type { ChimeId, Tone } from '../../shared/data/chimes.ts'
import { itemDef } from '../../shared/data/items.ts'
import type { ItemId } from '../../shared/data/items.ts'

type Kid = Node | string | number | null | false | undefined | Kid[]
type Attrs = Record<string, unknown>
/** `h('button.btn.primary', { onclick }, 'Text')` */
export function h<K extends string>(sel: K, attrs?: Attrs | null, ...kids: Kid[]): HTMLElement {
  const [tag, ...cls] = sel.split('.'), el = document.createElement(tag || 'div'); if (cls.length) el.className = cls.join(' ')
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener)
    else if (k === 'class') el.className += ' ' + String(v)
    else if (k === 'value') (el as HTMLInputElement).value = String(v)
    else if (k === 'style' && typeof v === 'object') { for (const [p, q] of Object.entries(v as object)) if (q !== null) el.style.setProperty(p, String(q)) }
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  put(el, kids); return el
}
export function put(el: Node, kids: Kid[]) { for (const k of kids) if (Array.isArray(k)) put(el, k); else if (k !== null && k !== undefined && k !== false) el.appendChild(k instanceof Node ? k : document.createTextNode(String(k))) }
export function svg(body: string, box = 32, cls = ''): SVGElement { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 ${box} ${box}" class="ic ${cls}" aria-hidden="true">${body}</svg>`; return t.content.firstElementChild as SVGElement }

/** One mark per tone, the same shapes that are carved into the stones in the world. */
const MARK: Record<Tone, string> = {
  gong: '<path d="M7 7h18v18H7z"/>', shang: '<path d="M11 6v20M21 6v20"/>', jue: '<path d="M16 5v22M16 15 9 8M16 15l7-7"/>', zhi: '<path d="M16 6 7 25h18z"/>', yu: '<path d="M6 11q5-6 10 0t10 0M6 18q5-6 10 0t10 0M6 25q5-6 10 0t10 0"/>',
}
export const toneIcon = (t: Tone, cls = '') => { const e = svg(`<g fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${MARK[t]}</g>`, 32, 'tone ' + cls); e.style.color = TONES[t].color; return e }
const BELL = 'M24 6c-8.5 0-11.5 5.5-12.2 13L10 36.5c-.2 2.2-1.2 3.4-2.6 4.4h33.2c-1.4-1-2.4-2.2-2.6-4.4L36.2 19C35.500 11.500 32.500 6 24 6z'
export function chimeIcon(id: ChimeId | null, cls = ''): SVGElement {
  if (!id) return svg(`<path d="${BELL}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="3 4" opacity=".55"/>`, 48, 'chime ' + cls)
  const t = CHIMES[id].tone, c = TONES[t].color
  return svg(`<path d="M20 6.500a4 4 0 0 1 8 0" fill="none" stroke="#8a6b34" stroke-width="2.200"/><path d="${BELL}" fill="${c}"/><path d="${BELL}" fill="url(#bellshade)"/><path d="M12.500 17.500q11.500 3 23 0M11 32q13 3.500 26 0" fill="none" stroke="#0e1413" stroke-opacity=".5" stroke-width="1.300"/><circle cx="24" cy="42.500" r="2.300" fill="#8a6b34"/><g transform="translate(15.400 16.500) scale(.54)" fill="none" stroke="#10191a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${MARK[t]}</g>`, 48, 'chime ' + cls)
}
/** Shared gradients, placed once in the page. */
export const defs = () => svg('<defs><linearGradient id="bellshade" x1="0" x2="1"><stop offset="0" stop-color="#0b1110" stop-opacity=".55"/><stop offset=".33" stop-color="#fff" stop-opacity=".25"/><stop offset=".6" stop-color="#0b1110" stop-opacity=".05"/><stop offset="1" stop-color="#0b1110" stop-opacity=".6"/></linearGradient></defs>', 1, 'defs')

const ITEM: Record<string, string> = {
  leaf: '<path d="M5 27C6 12 14 5 27 5c0 14-7 21-20 20z"/><path d="M5 28 20 12" class="l"/>', ore: '<path d="m4 21 5-11 8-5 9 6 2 10-7 6H9z"/><path d="m9 10 7 6 10-5M16 16l-3 11M16 16l7 9" class="l"/>', reed: '<path d="M14 29C13 18 14 9 18 3c2 8 1 17-1 26zM9 29C6 21 6 15 7 10c4 6 5 12 5 19zM22 29c0-7 1-12 5-16 0 7-1 11-3 16z"/>',
  drop: '<path d="M16 3c6 8 9 12 9 17a9 9 0 0 1-18 0c0-5 3-9 9-17z"/><path d="M12 20a4 4 0 0 0 4 4" class="l"/>', thread: '<path d="M8 6h16v4H8zM8 22h16v4H8zM10 10h12v12H10z"/><path d="M10 13h12M10 16h12M10 19h12M22 20c5 0 5 6 1 9" class="l"/>', horn: '<path d="M5 26C16 26 25 18 27 4c-9 3-20 8-22 22z"/><path d="M10 18q4 2 6 6M15 12q4 2 6 5" class="l"/>',
  plume: '<path d="M6 28C6 15 13 5 27 4c0 12-6 20-18 21z"/><path d="M5 29 22 9M12 20h6M15 16h6" class="l"/>', lotus: '<path d="M16 5c4 5 5 10 0 18-5-8-4-13 0-18zM5 12c6 0 10 4 11 12C9 24 5 19 5 12zM27 12c-6 0-10 4-11 12 7 0 11-5 11-12z"/><path d="M8 27h16" class="l"/>', cake: '<path d="M16 5 29 26H3z"/><path d="M11 26v-8h10v8" class="l"/>',
  jar: '<path d="M10 5h12v4c4 2 5 5 5 9 0 6-4 10-11 10S5 24 5 18c0-4 1-7 5-9z"/><path d="M10 9h12M9 17h14" class="l"/>', cup: '<path d="M5 12h19c0 9-3 15-9.500 15S5 21 5 12z"/><path d="M24 14c5-1 5 6-1 6M11 8c-2-2 2-3 0-5M17 8c-2-2 2-3 0-5" class="l"/>', crate: '<path d="M4 9h24v18H4z"/><path d="M4 15h24M4 21h24M11 9v18M21 9v18" class="l"/>',
  bell: '<path d="M16 4c-6 0-8 4-8 9l-1 9c0 2-1 2-2 3h22c-1-1-2-1-2-3l-1-9c0-5-2-9-8-9z"/><path d="M8 13h16" class="l"/>', clapper: '<path d="M14 3h4v14c4 1 5 4 5 6 0 4-3 6-7 6s-7-2-7-6c0-2 1-5 5-6z"/><path d="M11 20h10" class="l"/>', robe: '<path d="M11 4h10l8 7-4 6-3-2v14H10V15l-3 2-4-6z"/><path d="m11 4 8 13M21 4l-8 13M10 20h12" class="l"/>',
}
export const itemIcon = (id: ItemId, cls = '') => { const d = itemDef(id), e = svg(ITEM[d.icon], 32, 'item ' + cls); e.style.color = d.tint; return e }
export const pearl = (n: number | string, cls = '') => h('span.pearl', { class: cls, 'aria-label': n + ' pearls' }, svg('<circle cx="8" cy="8" r="6.500" fill="#efe9da"/><circle cx="8" cy="8" r="6.500" fill="none" stroke="#7d9aa0" stroke-opacity=".6"/><circle cx="6" cy="5.800" r="1.900" fill="#fff"/>', 16), String(n))
export const bar = (k: number, cls: string, label = '') => h('div.bar', { class: cls, role: 'img', 'aria-label': label || null }, h('i', { style: { width: Math.round(Math.max(0, Math.min(1, k)) * 1000) / 10 + '%' } }))
export const clock = (t: number) => { const m = Math.floor((t % 24) * 60); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor((m % 60) / 10) * 10).padStart(2, '0')}` }
export const span = (s: number) => { const m = Math.floor(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min` }
