// Dibujo de Valle Bit sobre Canvas 2D. Solo corre en el navegador.
// Todo el arte se genera aquí con rectángulos: no hay imágenes externas.
import type { AvatarConfig, SpritePixels } from './avatar'
import { WALK_FRAMES, avatarPixels, bitPixels } from './avatar'
import type { Direction, ValleLocation, WorldMap } from './types'
import { TILE } from './types'
import { tileNoise } from './map'
import type { LocationState } from './progress'
import type { NpcId } from './npcs'
import { VALLE_NPCS } from './npcs'
import { NPC_FRAMES, npcPixels } from './npcSprites'

type Ctx = CanvasRenderingContext2D

const createCanvas = (width: number, height: number): HTMLCanvasElement => {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/** Convierte una matriz de píxeles en un canvas reutilizable. */
export const spriteToCanvas = (pixels: SpritePixels): HTMLCanvasElement => {
  const height = pixels.length
  const width = pixels[0]?.length ?? 0
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  pixels.forEach((row, y) => row.forEach((color, x) => {
    if (!color) return
    ctx.fillStyle = color
    ctx.fillRect(x, y, 1, 1)
  }))
  return canvas
}

export type AvatarSprites = Record<Direction, HTMLCanvasElement[]>

const DIRECTIONS: Direction[] = ['down', 'up', 'left', 'right']

/** Todos los cuadros del avatar, listos para `drawImage`. Se regenera al cambiar el avatar. */
export const buildAvatarSprites = (config: AvatarConfig): AvatarSprites => {
  const sprites = {} as AvatarSprites
  for (const direction of DIRECTIONS) {
    sprites[direction] = Array.from({ length: WALK_FRAMES }, (_, frame) =>
      spriteToCanvas(avatarPixels(config, direction, frame)))
  }
  return sprites
}

export type NpcSprites = Record<NpcId, HTMLCanvasElement[]>

/** Cuadros de cada personaje, listos para `drawImage`. */
export const buildNpcSprites = (): NpcSprites => {
  const sprites = {} as NpcSprites
  for (const npc of VALLE_NPCS) {
    sprites[npc.id] = Array.from({ length: NPC_FRAMES }, (_, frame) => spriteToCanvas(npcPixels(npc.id, frame)))
  }
  return sprites
}

export const buildBitSprites = (): HTMLCanvasElement[] => [spriteToCanvas(bitPixels(0)), spriteToCanvas(bitPixels(1))]

const drawGrass = (ctx: Ctx, px: number, py: number, x: number, y: number) => {
  ctx.fillStyle = (x + y) % 2 === 0 ? '#86c96a' : '#80c264'
  ctx.fillRect(px, py, TILE, TILE)
  ctx.fillStyle = '#6fb155'
  const n = tileNoise(x + 50, y + 50)
  ctx.fillRect(px + Math.floor(n * 12) + 1, py + Math.floor(tileNoise(y, x) * 12) + 1, 2, 1)
  ctx.fillRect(px + Math.floor(tileNoise(x, y + 9) * 12) + 1, py + Math.floor(n * 11) + 2, 1, 2)
}

const drawTile = (ctx: Ctx, map: WorldMap, x: number, y: number) => {
  const kind = map.tiles[y]?.[x]
  const px = x * TILE
  const py = y * TILE

  if (kind === 'path') {
    ctx.fillStyle = '#e7d3a1'
    ctx.fillRect(px, py, TILE, TILE)
    ctx.fillStyle = '#d6bf87'
    ctx.fillRect(px + Math.floor(tileNoise(x, y) * 13), py + Math.floor(tileNoise(y, x) * 13), 2, 2)
    return
  }
  if (kind === 'water') {
    ctx.fillStyle = '#4aa8e0'
    ctx.fillRect(px, py, TILE, TILE)
    ctx.fillStyle = '#8fd0f5'
    ctx.fillRect(px + 2, py + 4 + Math.floor(tileNoise(x, y) * 6), 5, 1)
    ctx.fillRect(px + 9, py + 2 + Math.floor(tileNoise(y, x) * 9), 4, 1)
    return
  }

  drawGrass(ctx, px, py, x, y)

  if (kind === 'flowers') {
    const colors = ['#f472b6', '#facc15', '#ffffff', '#c084fc']
    for (let i = 0; i < 3; i++) {
      const fx = px + 2 + Math.floor(tileNoise(x + i * 7, y) * 11)
      const fy = py + 2 + Math.floor(tileNoise(x, y + i * 5) * 11)
      ctx.fillStyle = colors[(x + y + i) % colors.length] as string
      ctx.fillRect(fx, fy, 2, 2)
    }
  }
  if (kind === 'tree') {
    ctx.fillStyle = '#7c4a1e'
    ctx.fillRect(px + 6, py + 10, 4, 6)
    ctx.fillStyle = '#2f7d3a'
    ctx.fillRect(px + 2, py + 2, 12, 9)
    ctx.fillRect(px + 4, py, 8, 13)
    ctx.fillStyle = '#3f9b4b'
    ctx.fillRect(px + 4, py + 2, 5, 4)
  }
}

const shade = (hex: string, amount: number): string => {
  const value = parseInt(hex.slice(1), 16)
  const channel = (shift: number) => Math.min(255, Math.max(0, ((value >> shift) & 255) + amount))
  return `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`
}

const drawBuilding = (ctx: Ctx, location: ValleLocation) => {
  const x = location.rect.x * TILE
  const y = location.rect.y * TILE
  const w = location.rect.w * TILE
  const h = location.rect.h * TILE
  const roofH = Math.floor(h * 0.45)

  // Muros.
  ctx.fillStyle = location.wallColor
  ctx.fillRect(x + 2, y + roofH, w - 4, h - roofH)
  ctx.fillStyle = shade(location.wallColor, -28)
  ctx.fillRect(x + 2, y + h - 3, w - 4, 3)

  // Techo con tejas.
  ctx.fillStyle = location.roofColor
  ctx.fillRect(x, y + 4, w, roofH)
  ctx.fillRect(x + 4, y, w - 8, 4)
  ctx.fillStyle = shade(location.roofColor, -30)
  for (let ty = y + 8; ty < y + roofH + 2; ty += 6) ctx.fillRect(x, ty, w, 1)
  ctx.fillRect(x, y + roofH + 3, w, 2)
  ctx.fillStyle = shade(location.roofColor, 40)
  ctx.fillRect(x + 4, y, w - 8, 1)

  // Puerta (dos tiles de ancho, centrada).
  const doorW = 14
  const doorX = x + w / 2 - doorW / 2
  ctx.fillStyle = '#7c4a1e'
  ctx.fillRect(doorX, y + h - 18, doorW, 18)
  ctx.fillStyle = '#5b3413'
  ctx.fillRect(doorX + doorW / 2 - 0.5, y + h - 18, 1, 18)
  ctx.fillStyle = '#facc15'
  ctx.fillRect(doorX + doorW - 4, y + h - 9, 2, 2)

  // Ventanas.
  for (const wx of [x + 10, x + w - 22]) {
    ctx.fillStyle = '#475569'
    ctx.fillRect(wx - 1, y + roofH + 8, 14, 12)
    ctx.fillStyle = '#bae6fd'
    ctx.fillRect(wx, y + roofH + 9, 12, 10)
    ctx.fillStyle = '#475569'
    ctx.fillRect(wx + 5.5, y + roofH + 9, 1, 10)
  }
}

const drawFountain = (ctx: Ctx, location: ValleLocation) => {
  const x = location.rect.x * TILE
  const y = location.rect.y * TILE
  const w = location.rect.w * TILE
  const h = location.rect.h * TILE
  ctx.fillStyle = '#94a3b8'
  ctx.fillRect(x + 2, y + 6, w - 4, h - 8)
  ctx.fillRect(x + 6, y + 2, w - 12, h)
  ctx.fillStyle = '#4aa8e0'
  ctx.fillRect(x + 6, y + 9, w - 12, h - 15)
  ctx.fillStyle = '#cbd5e1'
  ctx.fillRect(x + w / 2 - 3, y + 6, 6, h - 16)
  ctx.fillStyle = '#8fd0f5'
  ctx.fillRect(x + w / 2 - 6, y + 4, 12, 3)
  ctx.fillRect(x + 10, y + 14, 6, 1)
  ctx.fillRect(x + w - 18, y + h - 14, 6, 1)
}

const drawBoard = (ctx: Ctx, location: ValleLocation) => {
  const x = location.rect.x * TILE
  const y = location.rect.y * TILE
  const w = location.rect.w * TILE
  const h = location.rect.h * TILE
  ctx.fillStyle = '#7c4a1e'
  ctx.fillRect(x + 6, y + 6, 4, h - 6)
  ctx.fillRect(x + w - 10, y + 6, 4, h - 6)
  ctx.fillStyle = '#92400e'
  ctx.fillRect(x + 2, y, w - 4, h - 10)
  ctx.fillStyle = '#b45309'
  ctx.fillRect(x + 4, y + 2, w - 8, h - 14)
  const notes = ['#fef9c3', '#ffffff', '#fbcfe8', '#bae6fd']
  notes.forEach((color, i) => {
    ctx.fillStyle = color
    ctx.fillRect(x + 8 + i * 13, y + 4 + (i % 2) * 3, 9, 9)
    ctx.fillStyle = '#dc2626'
    ctx.fillRect(x + 12 + i * 13, y + 4 + (i % 2) * 3, 1, 1)
  })
}

/** Dibuja el mapa completo una sola vez; cada cuadro solo copia la parte visible. */
export const renderMapLayer = (map: WorldMap, locations: ValleLocation[]): HTMLCanvasElement => {
  const canvas = createCanvas(map.width * TILE, map.height * TILE)
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) drawTile(ctx, map, x, y)
  }
  for (const location of locations) {
    // La huella es sólida; debajo va pasto para que las esquinas no queden vacías.
    for (let y = location.rect.y; y < location.rect.y + location.rect.h; y++) {
      for (let x = location.rect.x; x < location.rect.x + location.rect.w; x++) {
        drawGrass(ctx, x * TILE, y * TILE, x, y)
      }
    }
    if (location.shape === 'fountain') drawFountain(ctx, location)
    else if (location.shape === 'board') drawBoard(ctx, location)
    else drawBuilding(ctx, location)
  }
  return canvas
}

// ── Mundo vivo: se dibuja en cada cuadro, en coordenadas del mundo ───────────

/** Ventanas de un edificio, en píxeles del mundo (las mismas que pinta `drawBuilding`). */
const windowRects = (location: ValleLocation): { x: number; y: number; w: number; h: number }[] => {
  if (location.shape !== 'building') return []
  const x = location.rect.x * TILE
  const y = location.rect.y * TILE
  const w = location.rect.w * TILE
  const roofH = Math.floor(location.rect.h * TILE * 0.45)
  return [x + 10, x + w - 22].map(wx => ({ x: wx, y: y + roofH + 9, w: 12, h: 10 }))
}

const drawCrate = (ctx: Ctx, x: number, y: number) => {
  ctx.fillStyle = '#b45309'
  ctx.fillRect(x, y, 8, 8)
  ctx.fillStyle = '#92400e'
  ctx.fillRect(x, y, 8, 1)
  ctx.fillRect(x, y + 7, 8, 1)
  ctx.fillRect(x + 3, y, 2, 8)
}

/**
 * Aspecto de un edificio según sus datos:
 * Almacén con más o menos cajas, Banco iluminado o apagado, Mercado con más o menos toldos.
 */
export const drawLocationState = (ctx: Ctx, location: ValleLocation, state: LocationState) => {
  const x = location.rect.x * TILE
  const y = location.rect.y * TILE
  const w = location.rect.w * TILE
  const h = location.rect.h * TILE
  const windows = windowRects(location)

  if (location.id === 'almacen') {
    const floor = y + h - 11
    if (state === 'low') {
      // Tarimas vacías.
      ctx.fillStyle = '#92400e'
      ctx.fillRect(x + 6, floor + 6, 20, 2)
      ctx.fillRect(x + w - 26, floor + 6, 20, 2)
      return
    }
    drawCrate(ctx, x + 6, floor)
    drawCrate(ctx, x + w - 14, floor)
    if (state === 'high') {
      drawCrate(ctx, x + 16, floor)
      drawCrate(ctx, x + w - 24, floor)
      drawCrate(ctx, x + 11, floor - 8)
      drawCrate(ctx, x + w - 19, floor - 8)
    }
    return
  }

  if (location.id === 'banco') {
    if (state === 'low') {
      for (const win of windows) {
        ctx.fillStyle = '#64748b'
        ctx.fillRect(win.x, win.y, win.w, win.h)
      }
      return
    }
    if (state === 'high') {
      for (const win of windows) {
        ctx.fillStyle = '#fde68a'
        ctx.fillRect(win.x, win.y, win.w, win.h)
        ctx.fillStyle = '#475569'
        ctx.fillRect(win.x + 5.5, win.y, 1, win.h)
      }
      // Moneda dorada sobre el techo.
      const cx = x + w / 2
      ctx.fillStyle = '#b45309'
      ctx.fillRect(cx - 6, y - 3, 12, 12)
      ctx.fillStyle = '#facc15'
      ctx.fillRect(cx - 5, y - 2, 10, 10)
      ctx.fillStyle = '#b45309'
      ctx.fillRect(cx - 1, y, 2, 6)
      ctx.fillRect(cx - 2, y + 1, 4, 1)
      ctx.fillRect(cx - 2, y + 4, 4, 1)
    }
    return
  }

  if (location.id === 'mercado') {
    if (state === 'low') {
      const closed = windows[1]
      if (closed) {
        ctx.fillStyle = '#94a3b8'
        ctx.fillRect(closed.x, closed.y, closed.w, closed.h)
      }
      return
    }
    const awnings = state === 'high' ? windows : windows.slice(0, 1)
    for (const win of awnings) {
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#ffffff'
        ctx.fillRect(win.x - 2 + i * 4, win.y - 5, 4, 5)
      }
    }
    if (state === 'high') {
      // Puesto con mercancía junto a la puerta.
      ctx.fillStyle = '#92400e'
      ctx.fillRect(x + 6, y + h - 9, 14, 6)
      const goods = ['#f97316', '#22c55e', '#facc15', '#ef4444']
      goods.forEach((color, i) => {
        ctx.fillStyle = color
        ctx.fillRect(x + 7 + i * 3, y + h - 11, 2, 2)
      })
    }
  }
}

/** Ventanas encendidas de noche; se pintan encima del tinte nocturno. */
export const drawLitWindows = (ctx: Ctx, location: ValleLocation) => {
  for (const win of windowRects(location)) {
    ctx.fillStyle = '#fde047'
    ctx.fillRect(win.x, win.y, win.w, win.h)
    ctx.fillStyle = 'rgba(253, 224, 71, 0.25)'
    ctx.fillRect(win.x - 2, win.y - 2, win.w + 4, win.h + 4)
  }
}

/** Sombras de nubes que cruzan el mapa cuando el mes va en pérdida. */
export const drawCloudShadows = (ctx: Ctx, clock: number, worldW: number, worldH: number) => {
  ctx.fillStyle = 'rgba(30, 41, 59, 0.13)'
  for (let i = 0; i < 6; i++) {
    const span = worldW + 240
    const cx = ((clock * (7 + i * 1.5) + i * 190) % span) - 120
    const cy = (worldH / 6) * i + 40 + Math.sin(clock * 0.15 + i) * 12
    ctx.beginPath()
    ctx.ellipse(cx, cy, 70 + i * 6, 26 + (i % 3) * 5, 0, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** Candado sobre la puerta de un lugar cuyos datos la persona no puede leer. */
export const drawLock = (ctx: Ctx, location: ValleLocation) => {
  const cx = (location.rect.x + location.rect.w / 2) * TILE
  const bottom = (location.rect.y + location.rect.h) * TILE
  // Arco
  ctx.fillStyle = '#475569'
  ctx.fillRect(cx - 4, bottom - 19, 8, 2)
  ctx.fillRect(cx - 5, bottom - 18, 2, 6)
  ctx.fillRect(cx + 3, bottom - 18, 2, 6)
  // Cuerpo
  ctx.fillStyle = '#92400e'
  ctx.fillRect(cx - 7, bottom - 13, 14, 11)
  ctx.fillStyle = '#facc15'
  ctx.fillRect(cx - 6, bottom - 12, 12, 9)
  ctx.fillStyle = '#92400e'
  ctx.fillRect(cx - 1, bottom - 10, 2, 3)
  ctx.fillRect(cx - 0.5, bottom - 8, 1, 3)
}
