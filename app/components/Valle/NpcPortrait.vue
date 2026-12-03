<script setup lang="ts">
import { SPRITE_SIZE } from '~/utils/valle/avatar'
import type { NpcId } from '~/utils/valle/npcs'
import { npcPixels } from '~/utils/valle/npcSprites'

/** Retrato pixel art de un personaje, con el mismo sprite del mapa. */
interface Props {
  npc: NpcId
  /** Lado del retrato en píxeles CSS. */
  size?: number
}

const props = withDefaults(defineProps<Props>(), { size: 64 })

const canvasRef = ref<HTMLCanvasElement | null>(null)

const paint = () => {
  const canvas = canvasRef.value
  const ctx = canvas?.getContext('2d')
  if (!canvas || !ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  npcPixels(props.npc).forEach((row, y) => row.forEach((color, x) => {
    if (!color) return
    ctx.fillStyle = color
    ctx.fillRect(x, y, 1, 1)
  }))
}

onMounted(paint)
watch(() => props.npc, paint)
</script>

<template>
  <canvas
    ref="canvasRef"
    :width="SPRITE_SIZE"
    :height="SPRITE_SIZE"
    class="[image-rendering:pixelated]"
    :style="{ width: `${size}px`, height: `${size}px` }"
    aria-hidden="true"
  />
</template>
