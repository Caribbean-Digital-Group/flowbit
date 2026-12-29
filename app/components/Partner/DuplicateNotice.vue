<script setup lang="ts">
import { describeMatchReasons, type PartnerMatch } from '~/utils/partnerDuplicates'
import type { Tables } from '~/types/database.types'

/**
 * «Ya existe un contacto parecido» (TRY-153). Solo avisa: nunca impide guardar.
 * Con `selectable` ofrece usar el contacto existente; sin él, enlaza a su ficha.
 */
interface Props {
  matches: PartnerMatch<Tables<'partner'>>[]
  selectable?: boolean
}

withDefaults(defineProps<Props>(), {
  selectable: false
})

const emit = defineEmits<{
  select: [partner: Tables<'partner'>]
}>()
</script>

<template>
  <div
    v-if="matches.length"
    class="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    role="status"
  >
    <p class="font-semibold">
      {{ matches.length === 1 ? 'Ya existe un contacto parecido' : 'Ya existen contactos parecidos' }}
    </p>
    <ul class="mt-2 space-y-2">
      <li
        v-for="{ partner, reasons } in matches"
        :key="partner.id"
        class="flex items-center justify-between gap-3"
      >
        <span class="min-w-0">
          <span class="block truncate font-medium">
            {{ partner.display_name?.trim() || partner.name }}
            <span v-if="partner.active === false" class="font-normal text-amber-700">(archivado)</span>
          </span>
          <span class="block truncate text-xs text-amber-800">
            Tiene el {{ describeMatchReasons(reasons) }}
          </span>
        </span>
        <button
          v-if="selectable"
          type="button"
          class="flex-shrink-0 font-semibold text-indigo-600 hover:text-indigo-700"
          :aria-label="`Usar a ${partner.display_name?.trim() || partner.name}`"
          @click="emit('select', partner)"
        >
          Usar este
        </button>
        <NuxtLink
          v-else
          :to="`/admin/partners/${partner.id}`"
          target="_blank"
          class="flex-shrink-0 font-semibold text-indigo-600 hover:text-indigo-700"
          :aria-label="`Ver la ficha de ${partner.display_name?.trim() || partner.name} en otra pestaña`"
        >
          Ver ficha
        </NuxtLink>
      </li>
    </ul>
    <p class="mt-2 text-xs text-amber-800">
      Si es otra persona o empresa, continúa sin problema.
    </p>
  </div>
</template>
