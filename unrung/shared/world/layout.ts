import type { P2 } from '../math.ts'

/** Mount Hanlu, in metres. +X is east, +Z is south, the summit is to the north. */
export const WORLD = 480
export const HALF = WORLD / 2

export interface Flat { x: number; z: number; r: number; h: number; fall: number }
/** Levelled ground: radius held flat, then blended back into the hills over `fall`. */
export const FLATS: Flat[] = [
  { x: 0, z: 4, r: 46, h: 20, fall: 22 },        // village terrace
  { x: 0, z: -70, r: 21, h: 28, fall: 13 },      // academy
  { x: 52, z: -46, r: 17, h: 24, fall: 12 },     // drill ground
  { x: -52, z: -76, r: 9, h: 25.5, fall: 11 },   // spirit spring
  { x: 118, z: 6, r: 12, h: 17, fall: 16 },      // bamboo clearing
  { x: 150, z: -66, r: 9, h: 33, fall: 12 },     // brazier shrine
  { x: 58, z: -142, r: 9, h: 52, fall: 13 },     // overlook pagoda
  { x: -168, z: 16, r: 15, h: 26, fall: 16 },    // House Tan gate
  { x: 62, z: 138, r: 15, h: 7.2, fall: 14 },    // House Yun weir
  { x: 126, z: 92, r: 9, h: 15, fall: 14 },      // grotto
  { x: -52, z: 12.2, r: 3.5, h: 20.15, fall: 8 }, // bridge landings
  { x: -80.5, z: 13.9, r: 3.5, h: 20.15, fall: 9 },
  { x: -104, z: 92, r: 9, h: 13, fall: 14 },     // expedition stair
]

/** Stream centreline from the falls to the lake, with bed heights. */
export const STREAM: readonly P2[] = [
  [-104, -116], [-98, -100], [-84, -76], [-78, -50], [-70, -26], [-66, 0], [-66, 26], [-58, 52], [-40, 78], [-22, 104], [-6, 130], [6, 156], [14, 190],
]
export const STREAM_Y = [21.5, 21, 20, 18.6, 17.4, 16.2, 14.8, 12.6, 10, 7.6, 5.4, 4.2, 4]
export const POOL = { x: -106, z: -118, r: 15, y: 21.6 }
export const LAKE = { x: 24, z: 186, r: 60, y: 4.6 }
export const FALLS = { x: -113, z: -133, top: 50 }

export const PATHS: readonly (readonly P2[])[] = [
  [[0, 44], [4, 62], [18, 86], [40, 112], [58, 128]],                    // south to the weir
  [[0, -36], [0, -50], [0, -60]],                                        // academy steps
  [[30, -22], [42, -34], [50, -42]],                                     // drill ground
  [[44, 4], [66, 10], [90, 4], [112, 6]],                                // bamboo
  [[122, 0], [136, -24], [148, -46], [150, -58]],                        // shrine
  [[-42, 8], [-56, 12], [-78, 14], [-110, 22], [-140, 16], [-158, 16]],  // bridge and House Tan
  [[-34, -24], [-44, -44], [-50, -66], [-66, -88], [-84, -104], [-92, -112]], // spring and falls
  [[14, -82], [30, -104], [46, -124], [56, -134]],                       // overlook
  [[120, 16], [128, 40], [130, 66], [127, 84]],                          // grotto
  [[-78, 16], [-92, 40], [-102, 66], [-104, 84]],                        // expedition stair
]

export const BRIDGE = { x: -66, z: 13, len: 25, w: 4.2, y: 20.2, rot: 0.06 }

export interface Landmark { id: string; name: string; x: number; z: number; r: number }
export const LANDMARKS: Landmark[] = [
  { id: 'village', name: 'Hanlu Terrace', x: 0, z: 4, r: 44 },
  { id: 'academy', name: 'Listening Hall', x: 0, z: -70, r: 24 },
  { id: 'drill', name: 'Drill Ground', x: 52, z: -46, r: 20 },
  { id: 'spring', name: 'Breathing Spring', x: -52, z: -76, r: 13 },
  { id: 'falls', name: 'Veil Falls', x: -104, z: -116, r: 20 },
  { id: 'bamboo', name: 'Humming Bamboo', x: 104, z: 8, r: 32 },
  { id: 'shrine', name: 'Shrine of Cold Braziers', x: 150, z: -66, r: 14 },
  { id: 'overlook', name: 'Nine Mist Overlook', x: 58, z: -142, r: 14 },
  { id: 'mo', name: 'House Tan Gate', x: -168, z: 16, r: 20 },
  { id: 'weir', name: 'House Yun Weir', x: 62, z: 138, r: 20 },
  { id: 'grotto', name: 'Cracked Grotto', x: 126, z: 92, r: 13 },
  { id: 'stair', name: 'The Drowned Stair', x: -104, z: 92, r: 14 },
]

export type BuildingKind = 'house' | 'hall' | 'foundry' | 'stall' | 'pavilion' | 'gate' | 'pagoda' | 'shrine'
export interface Building { id: string; kind: BuildingKind; x: number; z: number; rot: number; w: number; d: number; h: number; tone?: number }
/** rot 0 faces south (+Z). */
export const BUILDINGS: Building[] = [
  { id: 'bell', kind: 'pavilion', x: 0, z: -6, rot: 0, w: 9, d: 9, h: 5.2 },
  { id: 'foundry', kind: 'foundry', x: -25, z: 20, rot: 1.2, w: 11, d: 8, h: 4 },
  { id: 'home', kind: 'house', x: -30, z: 4, rot: 1.45, w: 7, d: 5.6, h: 3.1, tone: 0.2 },
  { id: 'wen', kind: 'house', x: -23, z: -20, rot: 0.75, w: 7.6, d: 6, h: 3.1, tone: 0.8 },
  { id: 'h3', kind: 'house', x: 14, z: -30, rot: -0.35, w: 8, d: 6, h: 3.2, tone: 0.5 },
  { id: 'h4', kind: 'house', x: 29, z: -12, rot: -1.2, w: 8, d: 6, h: 3.2, tone: 0.1 },
  { id: 'h5', kind: 'house', x: -10, z: 37, rot: 2.9, w: 8, d: 6, h: 3.2, tone: 0.65 },
  { id: 'council', kind: 'hall', x: -16, z: -32, rot: 0.4, w: 9, d: 6.4, h: 3.8 },
  { id: 'h6', kind: 'house', x: 14, z: 37, rot: -2.9, w: 7.4, d: 5.8, h: 3, tone: 0.35 },
  { id: 's1', kind: 'stall', x: 24, z: 12, rot: -1.35, w: 4.6, d: 3, h: 2.7, tone: 0 },
  { id: 's2', kind: 'stall', x: 22, z: 20.5, rot: -1.75, w: 4.6, d: 3, h: 2.7, tone: 1 },
  { id: 's3', kind: 'stall', x: 16, z: 27, rot: -2.4, w: 4.2, d: 2.8, h: 2.6, tone: 2 },
  { id: 'academy', kind: 'hall', x: 0, z: -78, rot: 0, w: 16, d: 9, h: 4.8 },
  { id: 'gateS', kind: 'gate', x: 0.5, z: 47, rot: 0, w: 7, d: 1.2, h: 5 },
  { id: 'gateA', kind: 'gate', x: 0, z: -52, rot: 0, w: 6, d: 1.2, h: 4.6 },
  { id: 'gateMo', kind: 'gate', x: -160, z: 16, rot: 1.57, w: 8, d: 1.4, h: 5.6 },
  { id: 'mo1', kind: 'hall', x: -174, z: 8, rot: 1.2, w: 9, d: 6, h: 3.8 },
  { id: 'yun1', kind: 'house', x: 71, z: 134, rot: -1.0, w: 8, d: 6, h: 3.4, tone: 0.9 },
  { id: 'overlook', kind: 'pagoda', x: 58, z: -144, rot: 0.3, w: 7, d: 7, h: 3.2 },
  { id: 'shrine', kind: 'shrine', x: 150, z: -70, rot: 0, w: 5, d: 4, h: 3 },
  { id: 'springp', kind: 'shrine', x: -45, z: -81, rot: -0.9, w: 3.2, d: 2.6, h: 2.4 },
]

/** Points that world interactions, quests and NPC schedules refer to by name. */
export const SPOTS = {
  start: [-24.5, 5], riteBell: [0, -66], greatBell: [0, 1.2], anvil: [-21.4, 21.6], homeDoor: [-26.2, 4.4],
  drillA: [47, -50], drillB: [52, -53], drillC: [57, -50],
  spring: [-52, -74], mat: [6, -66], caveDoor: [-111.5, -127.5],
  brazier1: [146, -63], brazier2: [150, -61], brazier3: [154, -63], crackedRock: [126, 95.5],
  shrineChest: [150, -67], grottoChest: [127, 101], stairStone: [-104, 95], crate: [101, -14], overlookChest: [61, -139],
  notices: [9, 9],
} as const satisfies Record<string, P2>
