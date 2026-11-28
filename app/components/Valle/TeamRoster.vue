<script setup lang="ts">
import type { AvatarConfig } from '~/utils/valle/avatar'
import { DEFAULT_AVATAR } from '~/utils/valle/avatar'

/** El equipo de la empresa con sus avatares de Valle Bit. */
interface Person {
  id: string
  name: string
  /** `null` si aún no ha personalizado su avatar. */
  avatar: AvatarConfig | null
  isMe: boolean
}

interface Props {
  people: Person[]
}

defineProps<Props>()
</script>

<template>
  <div v-if="people.length">
    <h3 class="mb-2 text-sm font-semibold text-slate-800">Tu equipo en el valle</h3>
    <ul class="grid grid-cols-4 gap-2 sm:grid-cols-5">
      <li v-for="person in people" :key="person.id" class="flex flex-col items-center gap-1 text-center">
        <span
          class="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-b from-sky-100 to-emerald-100"
          :class="person.isMe ? 'ring-2 ring-indigo-500' : ''"
        >
          <ValleAvatarPreview :config="person.avatar ?? DEFAULT_AVATAR" :size="40" />
        </span>
        <span class="w-full truncate text-[11px] text-slate-600" :title="person.name">{{ person.isMe ? 'Tú' : person.name }}</span>
      </li>
    </ul>
  </div>
</template>
