import type { Store } from '../../shared/rules/save.ts'
import type { Volumes } from '../audio/audio.ts'

/** localStorage when the browser allows it, otherwise memory for this visit. `kept` says which. */
const mem = new Map<string, string>()
const probe = () => { try { localStorage.setItem('unrung.probe', '1'); localStorage.removeItem('unrung.probe'); return true } catch { return false } }
export const kept = probe()
export const store: Store = {
  get: (k) => (kept ? localStorage.getItem(k) : mem.get(k) ?? null),
  set: (k, v) => { if (kept) localStorage.setItem(k, v); else mem.set(k, v) },
  del: (k) => { if (kept) localStorage.removeItem(k); else mem.delete(k) },
}
export interface Settings extends Volumes {
  quality: 'auto' | 'low' | 'medium' | 'high' | 'ultra'; sens: number; invert: boolean; dist: number; fov: number; shake: number; text: number; captions: boolean; dynamic: boolean
}
export const DEFAULTS: Settings = { quality: 'auto', sens: 1, invert: false, dist: 5, fov: 58, shake: 0.6, text: 1, captions: false, dynamic: true, master: 0.8, music: 0.6, ambience: 0.7, effects: 0.85, ui: 0.6, mute: false }
export function loadSettings(): Settings {
  const s = { ...DEFAULTS }
  try {
    const raw = JSON.parse(store.get('unrung.settings') ?? '{}') as Record<string, unknown>
    for (const k of Object.keys(s) as (keyof Settings)[]) if (typeof raw[k] === typeof s[k]) (s as unknown as Record<string, unknown>)[k] = raw[k]
    if (!['auto', 'low', 'medium', 'high', 'ultra'].includes(s.quality)) s.quality = 'auto'
  } catch (e) { console.warn('Settings were unreadable, so defaults are used.', e) }
  return s
}
export const saveSettings = (s: Settings) => store.set('unrung.settings', JSON.stringify(s))
