// Sprites de 16×16 de los personajes de Valle Bit, generados por código.
// Los humanoides parten del mismo sprite que el avatar y le suman su atuendo.
// Funciones puras, probadas en `tests/utils/valleNpcs.test.ts`.
import type { AvatarConfig, SpritePixels } from './avatar'
import { SPRITE_SIZE, avatarPixels } from './avatar'
import type { NpcId } from './npcs'

/** Cuadros de la animación en reposo de cada personaje. */
export const NPC_FRAMES = 2

interface Painter {
  put: (x: number, y: number, color: string) => void
  rect: (x: number, y: number, w: number, h: number, color: string) => void
}

const painterFor = (grid: SpritePixels): Painter => {
  const put = (x: number, y: number, color: string) => {
    const row = grid[y]
    if (row && x >= 0 && x < SPRITE_SIZE) row[x] = color
  }
  return {
    put,
    rect: (x, y, w, h, color) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(i, j, color)
    }
  }
}

const human = (config: AvatarConfig): SpritePixels => avatarPixels(config, 'down', 0)

const blank = (): SpritePixels =>
  Array.from({ length: SPRITE_SIZE }, () => Array<string | null>(SPRITE_SIZE).fill(null))

const mago = (frame: number): SpritePixels => {
  const grid = human({ skin: '#f5c9a3', hairStyle: 'bald', hairColor: '#e5e7eb', outfit: '#6d28d9', accessory: 'none' })
  const { put, rect } = painterFor(grid)
  rect(4, 13, 8, 3, '#5b21b6') // túnica hasta el piso
  rect(5, 6, 6, 4, '#e5e7eb') // barba
  rect(6, 10, 4, 1, '#e5e7eb')
  rect(3, 3, 10, 1, '#4c1d95') // sombrero
  rect(5, 2, 6, 1, '#6d28d9')
  rect(6, 1, 4, 1, '#6d28d9')
  rect(7, 0, 2, 1, '#6d28d9')
  put(8, 2, '#fde047')
  rect(14, 4, 1, 11, '#92400e') // báculo
  put(14, 3, frame === 0 ? '#67e8f9' : '#f0abfc')
  return grid
}

const caballero = (frame: number): SpritePixels => {
  const grid = human({ skin: '#e0a878', hairStyle: 'bald', hairColor: '#1f2937', outfit: '#94a3b8', accessory: 'none' })
  const { put, rect } = painterFor(grid)
  rect(4, 1, 8, 7, '#64748b') // yelmo
  rect(5, 4, 6, 1, '#0f172a') // visor
  rect(7, 5, 2, 3, '#475569')
  rect(frame === 0 ? 7 : 8, 0, 2, 1, '#dc2626') // penacho, ondea entre cuadros
  rect(5, 9, 6, 1, '#cbd5e1') // peto
  rect(1, 8, 3, 5, '#1d4ed8') // escudo
  put(2, 10, '#facc15')
  rect(14, 4, 1, 8, '#e5e7eb') // espada
  rect(13, 11, 3, 1, '#92400e')
  return grid
}

const heroe = (frame: number): SpritePixels => {
  const grid = human({ skin: '#b97a4f', hairStyle: 'short', hairColor: '#1f2937', outfit: '#dc2626', accessory: 'none' })
  const { put, rect } = painterFor(grid)
  rect(5, 4, 6, 2, '#1e293b') // antifaz
  put(6, 5, '#ffffff'); put(9, 5, '#ffffff')
  rect(7, 9, 2, 2, '#facc15') // emblema
  // Capa: ondea entre cuadros.
  rect(2, 8, 2, frame === 0 ? 6 : 7, '#1d4ed8')
  rect(12, 8, 2, frame === 0 ? 7 : 6, '#1d4ed8')
  rect(5, 13, 2, 2, '#1d4ed8') // mallas
  rect(9, 13, 2, 2, '#1d4ed8')
  return grid
}

const hada = (frame: number): SpritePixels => {
  const grid = human({ skin: '#fde0c8', hairStyle: 'long', hairColor: '#eab308', outfit: '#f472b6', accessory: 'none' })
  const { put, rect } = painterFor(grid)
  const lift = frame === 0 ? 0 : 1
  rect(1, 7 - lift, 3, 4, '#bae6fd') // alas
  rect(12, 7 - lift, 3, 4, '#bae6fd')
  put(2, 8 - lift, '#ffffff'); put(13, 8 - lift, '#ffffff')
  rect(6, 1, 4, 1, '#facc15') // tiara
  put(8, 0, '#f0abfc')
  rect(4, 13, 8, 2, '#f9a8d4') // falda
  rect(14, 5, 1, 5, '#fde047') // varita
  put(14, 4, frame === 0 ? '#ffffff' : '#fde047')
  return grid
}

const comerciante = (frame: number): SpritePixels => {
  const grid = human({ skin: '#e0a878', hairStyle: 'short', hairColor: '#1f2937', outfit: '#b45309', accessory: 'none' })
  const { put, rect } = painterFor(grid)
  rect(4, 1, 8, 2, '#78350f') // sombrero
  rect(3, 3, 10, 1, '#78350f')
  rect(6, 6, 4, 1, '#1f2937') // bigote
  rect(5, 9, 6, 4, '#fef3c7') // delantal
  rect(12, 10, 3, 4, '#a16207') // costal
  put(13, 9, '#a16207')
  put(13, 11, frame === 0 ? '#facc15' : '#fde68a')
  return grid
}

const sabia = (frame: number): SpritePixels => {
  const grid = blank()
  const { put, rect } = painterFor(grid)
  rect(4, 4, 8, 10, '#92400e') // cuerpo
  rect(5, 3, 6, 1, '#92400e')
  put(4, 3, '#78350f'); put(11, 3, '#78350f') // orejas
  rect(6, 9, 4, 5, '#fde68a') // pecho
  rect(3, 8, 1, 4, '#78350f') // alas
  rect(12, 8, 1, 4, '#78350f')
  if (frame === 0) {
    rect(5, 5, 2, 2, '#ffffff'); rect(9, 5, 2, 2, '#ffffff')
    put(6, 6, '#111827'); put(9, 6, '#111827')
  } else {
    rect(5, 6, 2, 1, '#111827'); rect(9, 6, 2, 1, '#111827') // parpadea
  }
  rect(7, 7, 2, 1, '#f59e0b') // pico
  rect(5, 14, 2, 1, '#f59e0b'); rect(9, 14, 2, 1, '#f59e0b') // patas
  rect(5, 12, 6, 2, '#1d4ed8') // libro
  rect(7, 12, 2, 2, '#bfdbfe')
  return grid
}

const espiritu = (frame: number): SpritePixels => {
  const grid = blank()
  const { put, rect } = painterFor(grid)
  rect(5, 2, 6, 1, '#e0f2fe')
  rect(4, 3, 8, 10, '#e0f2fe')
  rect(4, 3, 1, 10, '#bae6fd')
  // Borde inferior ondulado, alterna entre cuadros.
  for (let x = 4; x < 12; x++) if ((x + frame) % 2 === 0) put(x, 13, '#e0f2fe')
  rect(6, 6, 1, 2, '#0f172a'); rect(9, 6, 1, 2, '#0f172a') // ojos
  rect(7, 9, 2, 1, '#0f172a') // boca
  put(3, 7, '#e0f2fe'); put(12, 7, '#e0f2fe') // bracitos
  return grid
}

const PAINTERS: Record<NpcId, (frame: number) => SpritePixels> = { mago, caballero, heroe, hada, comerciante, sabia, espiritu }

/** Sprite de un personaje para un cuadro de su animación en reposo. */
export const npcPixels = (id: NpcId, frame = 0): SpritePixels => PAINTERS[id](frame % NPC_FRAMES)
