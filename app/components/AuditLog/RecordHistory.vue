<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { AuditEntry } from '~/utils/auditLog'

/**
 * Sección «Historial de cambios» para la vista de detalle de un registro
 * (TRY-24). Se usa dentro del slot `sections` de `CardSheet`.
 *
 * Solo la ven owner/admin (la base aplica la misma regla con RLS). Carga los
 * cambios al abrirla, para no consultar la bitácora en cada visita.
 */
interface Props {
  /** Tabla auditada (ver AUDITED_TABLES en app/utils/auditLog.ts). */
  tableName: string
  recordId: string
}

const props = defineProps<Props>()

const authStore = useAuthStore()
const { selectedCompanyId, isSelectedCompanyAdmin } = storeToRefs(authStore)
const { lastError, getRecordHistory } = useAuditLog()

const isOpen = ref(false)
const isLoading = ref(false)
const loaded = ref(false)
const entries = ref<AuditEntry[]>([])

const load = async () => {
  if (!selectedCompanyId.value || !props.recordId) return
  isLoading.value = true
  try {
    entries.value = await getRecordHistory(selectedCompanyId.value, props.tableName, props.recordId)
    loaded.value = true
  } finally {
    isLoading.value = false
  }
}

const toggle = async () => {
  isOpen.value = !isOpen.value
  if (isOpen.value && !loaded.value) await load()
}

// Después de guardar, el registro cambió: se vuelve a leer al reabrir.
watch(() => props.recordId, () => {
  loaded.value = false
  entries.value = []
  if (isOpen.value) load()
})

defineExpose({ reload: load })
</script>

<template>
  <section
    v-if="isSelectedCompanyAdmin"
    class="rounded-2xl border border-slate-200 bg-white shadow-lg shadow-slate-200/50"
  >
    <button
      type="button"
      class="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
      :aria-expanded="isOpen"
      @click="toggle"
    >
      <span class="flex items-center gap-3">
        <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
          <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </span>
        <span>
          <span class="block font-semibold text-slate-800">Historial de cambios</span>
          <span class="block text-sm text-slate-500">Quién cambió qué y cuándo. Solo lo ven el propietario y los administradores.</span>
        </span>
      </span>
      <svg
        class="h-5 w-5 text-slate-400 transition-transform"
        :class="{ 'rotate-180': isOpen }"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
      </svg>
    </button>

    <div v-if="isOpen" class="border-t border-slate-100 px-5 py-4">
      <p v-if="isLoading" class="py-6 text-center text-sm text-slate-500">Cargando historial…</p>
      <p v-else-if="lastError" class="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{{ lastError }}</p>
      <AuditLogTimeline
        v-else
        :entries="entries"
        empty-text="Sin cambios registrados todavía. La bitácora empieza a contar desde que se activó."
      />
    </div>
  </section>
</template>
