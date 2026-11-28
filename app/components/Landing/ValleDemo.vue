<script setup lang="ts">
import type { AvatarConfig } from '~/utils/valle/avatar'
import { DEFAULT_AVATAR, randomAvatar } from '~/utils/valle/avatar'
import type { AvatarSprites, NpcSprites } from '~/utils/valle/render'
import {
  buildAvatarSprites,
  buildBitSprites,
  buildNpcSprites,
  drawLocationState,
  renderMapLayer
} from '~/utils/valle/render'
import { VALLE_LOCATIONS, SPAWN_TILE, getValleLocation } from '~/utils/valle/locations'
import type { NpcId } from '~/utils/valle/npcs'
import { VALLE_NPCS, getValleNpc } from '~/utils/valle/npcs'
import {
  approachTile,
  buildWorldMap,
  cameraFor,
  findPath,
  isWalkableTile,
  locationAtTile,
  moveWithCollision,
  npcAtTile,
  tileCenter,
  tileOfPixel
} from '~/utils/valle/map'
import type { Direction, LocationId, Point } from '~/utils/valle/types'
import { TILE } from '~/utils/valle/types'

/**
 * Demo de Valle Bit para la landing: el mapa real con un avatar que camina.
 *
 * Es un componente aparte del juego (`Valle/GameCanvas.vue`) a propósito:
 * - solo toma las teclas mientras tiene el foco, para no robarle el scroll a la página;
 * - deja pasar el desplazamiento vertical con el dedo (`touch-action: pan-y`);
 * - no hay sesión ni consultas: las cifras son de ejemplo y así se indica.
 */
const SPEED = 64
const TOUR: LocationId[] = ['plaza', 'mercado', 'banco', 'ayuntamiento', 'tablon', 'oficina', 'taller', 'almacen']
const TOUR_PAUSE = 2.8

/** Marcadores de ejemplo: ilustran el HUD, no son datos de ninguna empresa. */
const SAMPLE_MARKERS = [
  { emoji: '💰', label: 'Cobrado', value: '$182 k' },
  { emoji: '📊', label: 'Utilidad', value: '$111 k' },
  { emoji: '📦', label: 'Stock bajo', value: '5' },
  { emoji: '❗', label: 'Pendientes', value: '6' }
]
const SAMPLE_ALERTS: Partial<Record<LocationId, string>> = { almacen: '5', ayuntamiento: '3', tablon: '4' }
const QUICK_PLACES: LocationId[] = ['mercado', 'banco', 'almacen', 'tablon']

interface Caption {
  emoji: string
  title: string
  subtitle: string
  text: string
}

const containerRef = ref<HTMLDivElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const avatar = ref<AvatarConfig>({ ...DEFAULT_AVATAR })
const isTouring = ref(false)
const hasFocus = ref(false)
const caption = ref<Caption>({
  emoji: '🤖',
  title: 'Bienvenido a Valle Bit',
  subtitle: 'Demostración',
  text: 'Este pueblo es una empresa. Toca un edificio o a un personaje, o deja que el avatar te dé el recorrido.'
})

const map = buildWorldMap()
const spawn = tileCenter(SPAWN_TILE)
const player = { x: spawn.x, y: spawn.y, direction: 'down' as Direction, moving: false, walkTime: 0 }
const bit = { x: spawn.x - 14, y: spawn.y - 4 }
const keys = new Set<string>()

let mapLayer: HTMLCanvasElement | null = null
let avatarSprites: AvatarSprites | null = null
let bitSprites: HTMLCanvasElement[] = []
let npcSprites: NpcSprites | null = null
let path: Point[] = []
let arrival: (() => void) | null = null
let tourIndex = 0
let tourWait = 0
let frameId = 0
let lastTime = 0
let clock = 0
let viewW = 0
let viewH = 0
let dpr = 1
let scale = 2
let isVisible = false
let reducedMotion = false
let resizeObserver: ResizeObserver | null = null
let intersectionObserver: IntersectionObserver | null = null

const KEY_VECTORS: Record<string, Point> = {
  arrowup: { x: 0, y: -1 }, w: { x: 0, y: -1 },
  arrowdown: { x: 0, y: 1 }, s: { x: 0, y: 1 },
  arrowleft: { x: -1, y: 0 }, a: { x: -1, y: 0 },
  arrowright: { x: 1, y: 0 }, d: { x: 1, y: 0 }
}

const describeLocation = (id: LocationId) => {
  const location = getValleLocation(id)
  if (!location) return
  caption.value = { emoji: location.emoji, title: location.name, subtitle: location.moduleLabel, text: location.welcome }
}

const describeNpc = (id: NpcId) => {
  const npc = getValleNpc(id)
  if (!npc) return
  caption.value = {
    emoji: npc.emoji,
    title: npc.name,
    subtitle: 'Habitante del valle',
    text: `${npc.role}. En tu valle te hablará con los datos de tu empresa.`
  }
}

const walkToLocation = (id: LocationId) => {
  const location = getValleLocation(id)
  if (!location) return
  const route = findPath(map, tileOfPixel(player.x, player.y), location.entrance)
  path = route
  arrival = () => describeLocation(id)
  if (!route.length) arrival()
}

const walkToNpc = (id: NpcId) => {
  const npc = getValleNpc(id)
  if (!npc) return
  const approach = approachTile(map, tileOfPixel(player.x, player.y), npc)
  path = approach?.path ?? []
  arrival = () => describeNpc(id)
  if (!path.length) arrival()
}

const stopTour = () => {
  isTouring.value = false
}

const startTour = () => {
  isTouring.value = true
  tourWait = 0
  path = []
  arrival = null
  ensureRunning()
}

const resize = () => {
  const container = containerRef.value
  const canvas = canvasRef.value
  if (!container || !canvas) return
  const rect = container.getBoundingClientRect()
  viewW = Math.max(1, rect.width)
  viewH = Math.max(1, rect.height)
  dpr = Math.min(window.devicePixelRatio || 1, 2)
  // Unas 13 casillas a lo ancho como mínimo, para que se vean dos o tres lugares.
  scale = Math.min(3, Math.max(2, Math.floor(viewW / (TILE * 15))))
  canvas.width = Math.round(viewW * dpr)
  canvas.height = Math.round(viewH * dpr)
  draw()
}

const update = (dt: number) => {
  clock += dt
  let vx = 0
  let vy = 0
  for (const key of keys) {
    const vector = KEY_VECTORS[key]
    if (vector) { vx += vector.x; vy += vector.y }
  }
  const manual = vx !== 0 || vy !== 0
  let following = false

  if (manual) {
    path = []
    arrival = null
    const length = Math.hypot(vx, vy)
    vx /= length
    vy /= length
  } else if (path.length) {
    const target = tileCenter(path[0] as Point)
    const dx = target.x - player.x
    const dy = target.y - player.y
    const distance = Math.hypot(dx, dy)
    if (distance <= SPEED * dt) {
      player.x = target.x
      player.y = target.y
      path.shift()
      following = path.length > 0
      if (!path.length && arrival) {
        const done = arrival
        arrival = null
        done()
      }
    } else {
      vx = dx / distance
      vy = dy / distance
    }
  } else if (isTouring.value) {
    // Recorrido automático: va de lugar en lugar y se detiene un momento en cada uno.
    tourWait -= dt
    if (tourWait <= 0) {
      walkToLocation(TOUR[tourIndex % TOUR.length] as LocationId)
      tourIndex += 1
      tourWait = TOUR_PAUSE
    }
  }

  if (vx !== 0 || vy !== 0) {
    const next = manual
      ? moveWithCollision(map, player, vx * SPEED * dt, vy * SPEED * dt)
      : { x: player.x + vx * SPEED * dt, y: player.y + vy * SPEED * dt }
    player.moving = next.x !== player.x || next.y !== player.y
    player.x = next.x
    player.y = next.y
    player.direction = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 'right' : 'left') : (vy > 0 ? 'down' : 'up')
    if (player.moving) player.walkTime += dt
  } else if (following) {
    player.walkTime += dt
  } else {
    player.moving = false
    player.walkTime = 0
  }

  const behind: Record<Direction, Point> = {
    down: { x: -13, y: -6 }, up: { x: 13, y: 6 }, left: { x: 13, y: -4 }, right: { x: -13, y: -4 }
  }
  const offset = behind[player.direction]
  const ease = Math.min(1, dt * 5)
  bit.x += (player.x + offset.x - bit.x) * ease
  bit.y += (player.y + offset.y - bit.y) * ease
}

function draw() {
  const canvas = canvasRef.value
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx || !mapLayer || !avatarSprites) return

  const unit = scale * dpr
  const camera = cameraFor(player, viewW / scale, viewH / scale, map)
  const camX = Math.round(camera.x * unit)
  const camY = Math.round(camera.y * unit)
  const sx = (worldX: number) => Math.round(worldX * unit) - camX
  const sy = (worldY: number) => Math.round(worldY * unit) - camY

  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.fillStyle = '#2f7d3a'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(mapLayer, -camX, -camY, mapLayer.width * unit, mapLayer.height * unit)

  // Un valle próspero: almacén lleno, banco iluminado y mercado con todos sus toldos.
  ctx.setTransform(unit, 0, 0, unit, -camX, -camY)
  for (const id of ['almacen', 'banco', 'mercado'] as LocationId[]) {
    const location = getValleLocation(id)
    if (location) drawLocationState(ctx, location, 'high')
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)

  const shadow = (x: number, y: number, width: number) => {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)'
    ctx.beginPath()
    ctx.ellipse(sx(x), sy(y), width * unit, 2 * unit, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  const actors: { y: number; draw: () => void }[] = VALLE_NPCS.map(npc => {
    const center = tileCenter(npc.tile)
    return {
      y: center.y,
      draw: () => {
        const frames = npcSprites?.[npc.id] ?? []
        const sprite = frames[Math.floor(clock * 1.6 + npc.tile.x) % Math.max(1, frames.length)]
        if (!sprite) return
        const floats = npc.id === 'espiritu' || npc.id === 'hada'
        const bob = floats ? Math.sin(clock * 2.2 + npc.tile.x) * 1.6 - 2 : 0
        shadow(center.x, center.y + 3, floats ? 4 : 5)
        if (npc.id === 'espiritu') ctx.globalAlpha = 0.78
        ctx.drawImage(sprite, sx(center.x - 8), sy(center.y - 13 + bob), 16 * unit, 16 * unit)
        ctx.globalAlpha = 1
      }
    }
  })
  actors.push({
    y: bit.y,
    draw: () => {
      const sprite = bitSprites[Math.floor(clock * 2) % 2]
      if (!sprite) return
      shadow(bit.x, bit.y + 3, 4)
      ctx.drawImage(sprite, sx(bit.x - 6), sy(bit.y - 12 + Math.sin(clock * 4) * 1.5), 12 * unit, 12 * unit)
    }
  })
  actors.push({
    y: player.y,
    draw: () => {
      const frames = avatarSprites?.[player.direction] ?? []
      const sprite = frames[player.moving ? 1 + (Math.floor(player.walkTime * 8) % 2) : 0] ?? frames[0]
      if (!sprite) return
      shadow(player.x, player.y + 3, 5)
      ctx.drawImage(sprite, sx(player.x - 8), sy(player.y - 13), 16 * unit, 16 * unit)
    }
  })
  actors.sort((a, b) => a.y - b.y).forEach(actor => actor.draw())

  // Letreros de los lugares, con globos de pendientes de ejemplo.
  const fontSize = Math.round(Math.max(10, 4 * scale) * dpr)
  ctx.font = `600 ${fontSize}px ui-sans-serif, system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const location of VALLE_LOCATIONS) {
    const label = `${location.emoji} ${location.name}`
    const centerX = sx((location.rect.x + location.rect.w / 2) * TILE)
    const centerY = sy(location.rect.y * TILE) - fontSize * 0.9
    const width = ctx.measureText(label).width + fontSize * 1.2
    const height = fontSize * 1.7
    if (centerX + width < 0 || centerX - width > canvas.width || centerY + height < 0 || centerY - height > canvas.height) continue
    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)'
    ctx.beginPath()
    ctx.roundRect(centerX - width / 2, centerY - height / 2, width, height, height / 2)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.fillText(label, centerX, centerY + dpr)

    const alert = SAMPLE_ALERTS[location.id]
    if (alert) {
      const radius = height * 0.5
      const bubbleX = centerX + width / 2 + radius * 0.4
      const bubbleY = centerY - height * 0.35 + Math.sin(clock * 3) * dpr * 1.5
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(bubbleX, bubbleY, radius + dpr * 1.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#e11d48'
      ctx.beginPath()
      ctx.arc(bubbleX, bubbleY, radius, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.fillText(alert, bubbleX, bubbleY + dpr)
    }
  }
}

const loop = (time: number) => {
  const dt = Math.min(0.05, (time - lastTime) / 1000 || 0)
  lastTime = time
  update(dt)
  draw()
  frameId = shouldRun() ? requestAnimationFrame(loop) : 0
}

/** Con movimiento reducido solo se anima mientras el visitante mueve al avatar o pide el recorrido. */
const shouldRun = (): boolean =>
  isVisible && !document.hidden && (!reducedMotion || keys.size > 0 || path.length > 0 || isTouring.value)

function ensureRunning() {
  if (frameId || !shouldRun()) return
  lastTime = performance.now()
  frameId = requestAnimationFrame(loop)
}

const stopLoop = () => {
  if (frameId) cancelAnimationFrame(frameId)
  frameId = 0
}

const onCanvasClick = (event: MouseEvent) => {
  const canvas = canvasRef.value
  if (!canvas) return
  stopTour()
  const rect = canvas.getBoundingClientRect()
  const camera = cameraFor(player, viewW / scale, viewH / scale, map)
  const tile = tileOfPixel(
    camera.x + (event.clientX - rect.left) / scale,
    camera.y + (event.clientY - rect.top) / scale
  )
  const npc = npcAtTile(tile) ?? npcAtTile({ x: tile.x, y: tile.y + 1 })
  const location = locationAtTile(tile)
  if (npc) walkToNpc(npc.id)
  else if (location) walkToLocation(location.id)
  else if (isWalkableTile(map, tile.x, tile.y)) {
    path = findPath(map, tileOfPixel(player.x, player.y), tile)
    arrival = null
  }
  ensureRunning()
}

const onKeyDown = (event: KeyboardEvent) => {
  const key = event.key.toLowerCase()
  if (!KEY_VECTORS[key] || event.metaKey || event.ctrlKey || event.altKey) return
  // Solo llega aquí con el foco en el mapa: fuera de él, las flechas siguen moviendo la página.
  event.preventDefault()
  stopTour()
  keys.add(key)
  ensureRunning()
}

const onKeyUp = (event: KeyboardEvent) => {
  keys.delete(event.key.toLowerCase())
}

const onBlur = () => {
  hasFocus.value = false
  keys.clear()
}

const goTo = (id: LocationId) => {
  stopTour()
  walkToLocation(id)
  ensureRunning()
}

const changeAvatar = () => {
  avatar.value = randomAvatar()
  avatarSprites = buildAvatarSprites(avatar.value)
  draw()
}

const onVisibility = () => {
  if (document.hidden) stopLoop()
  else ensureRunning()
}

onMounted(() => {
  reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  mapLayer = renderMapLayer(map, VALLE_LOCATIONS)
  avatarSprites = buildAvatarSprites(avatar.value)
  bitSprites = buildBitSprites()
  npcSprites = buildNpcSprites()
  isTouring.value = !reducedMotion
  resize()

  const container = containerRef.value
  if (container) {
    resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(container)
    // La animación solo corre mientras la demo está en pantalla.
    intersectionObserver = new IntersectionObserver(entries => {
      isVisible = entries.some(entry => entry.isIntersecting)
      if (isVisible) ensureRunning()
      else stopLoop()
    }, { threshold: 0.15 })
    intersectionObserver.observe(container)
  }
  document.addEventListener('visibilitychange', onVisibility)
})

onBeforeUnmount(() => {
  stopLoop()
  resizeObserver?.disconnect()
  intersectionObserver?.disconnect()
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
  <div>
    <div
      ref="containerRef"
      class="relative aspect-[4/3.6] w-full overflow-hidden rounded-3xl border border-emerald-300/20 bg-emerald-900 shadow-2xl shadow-emerald-950/60 sm:aspect-[16/11]"
      :class="hasFocus ? 'ring-2 ring-emerald-300' : ''"
    >
      <canvas
        ref="canvasRef"
        tabindex="0"
        class="block h-full w-full cursor-pointer select-none outline-none [touch-action:pan-y]"
        role="application"
        aria-label="Demostración interactiva de Valle Bit. Con el foco aquí, usa las flechas o WASD para mover al avatar. También puedes usar los botones de abajo."
        @click="onCanvasClick"
        @keydown="onKeyDown"
        @keyup="onKeyUp"
        @focus="hasFocus = true"
        @blur="onBlur"
      />

      <!-- Marcadores de ejemplo, como los del juego -->
      <div class="pointer-events-none absolute inset-x-0 top-0 flex items-start gap-1.5 overflow-hidden bg-gradient-to-b from-slate-950/70 to-transparent p-2 pb-6 sm:gap-2 sm:p-3 sm:pb-8">
        <div
          v-for="marker in SAMPLE_MARKERS"
          :key="marker.label"
          class="flex flex-shrink-0 items-center gap-1.5 rounded-lg bg-slate-900/85 px-2 py-1 shadow-lg sm:rounded-xl sm:px-2.5 sm:py-1.5"
        >
          <span class="text-xs leading-none sm:text-sm" aria-hidden="true">{{ marker.emoji }}</span>
          <span class="flex flex-col leading-tight">
            <span class="text-[8px] font-semibold uppercase tracking-wide text-slate-400 sm:text-[9px]">{{ marker.label }}</span>
            <span class="text-[11px] font-bold tabular-nums text-white sm:text-xs">{{ marker.value }}</span>
          </span>
        </div>
        <span class="ml-auto flex-shrink-0 rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-950 sm:text-[10px]">
          Datos de ejemplo
        </span>
      </div>

      <!-- Lo que Bit cuenta del lugar o personaje -->
      <div
        class="pointer-events-none absolute inset-x-2 bottom-2 rounded-2xl bg-white/95 px-3 py-2.5 shadow-xl backdrop-blur sm:inset-x-auto sm:bottom-3 sm:left-3 sm:max-w-sm sm:px-4 sm:py-3"
        aria-live="polite"
      >
        <div class="flex items-start gap-2.5">
          <span class="text-xl leading-none sm:text-2xl" aria-hidden="true">{{ caption.emoji }}</span>
          <div class="min-w-0">
            <p class="text-sm font-bold text-slate-900">
              {{ caption.title }}
              <span class="ml-1 text-xs font-medium text-emerald-700">{{ caption.subtitle }}</span>
            </p>
            <p class="mt-0.5 text-xs leading-snug text-slate-600 sm:text-[13px]">{{ caption.text }}</p>
          </div>
        </div>
      </div>
    </div>

    <!-- Controles: todo lo que hace el mapa se puede hacer también desde aquí -->
    <div class="mt-4 flex flex-wrap items-center gap-2">
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-3 py-2 text-sm font-semibold text-emerald-950 transition-colors hover:bg-emerald-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        :aria-pressed="isTouring"
        @click="isTouring ? stopTour() : startTour()"
      >
        <span aria-hidden="true">{{ isTouring ? '⏸' : '▶' }}</span>
        {{ isTouring ? 'Pausar recorrido' : 'Recorrido automático' }}
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
        @click="changeAvatar"
      >
        <span aria-hidden="true">🎲</span> Cambiar avatar
      </button>
      <span class="hidden text-xs text-emerald-100/60 lg:inline">Ir a:</span>
      <button
        v-for="id in QUICK_PLACES"
        :key="id"
        type="button"
        class="rounded-xl border border-white/15 bg-white/5 px-2.5 py-2 text-sm font-medium text-emerald-50 transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
        @click="goTo(id)"
      >
        <span aria-hidden="true">{{ getValleLocation(id)?.emoji }}</span> {{ getValleLocation(id)?.name }}
      </button>
    </div>
    <p class="mt-2 text-xs text-emerald-100/60">
      Toca el mapa para caminar. Con teclado: haz clic en el mapa y usa las flechas o WASD.
    </p>
  </div>
</template>
