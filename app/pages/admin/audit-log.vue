<script setup lang="ts">
import { storeToRefs } from 'pinia'
import {
  AUDIT_ACTIONS,
  AUDITED_TABLES,
  isAuditAction,
  type AuditAction,
  type AuditEntry
} from '~/utils/auditLog'
import { localDateKey } from '~/utils/dates'

definePageMeta({ layout: 'admin' })

/**
 * Bitácora de auditoría de la empresa (TRY-24): los cambios más recientes en
 * órdenes, pagos, productos, gastos, salarios, nómina y datos privados de
 * empleados. Solo owner/admin. La escribe la base (trigger audit_row_change).
 */
const authStore = useAuthStore()
const { selectedCompanyId, isSelectedCompanyAdmin } = storeToRefs(authStore)
const { lastError, getRecentChanges } = useAuditLog()

const ACTION_FILTER_LABELS: Record<AuditAction, string> = {
  insert: 'Altas',
  update: 'Cambios',
  delete: 'Borrados'
}

const tableOptions = [
  { value: '', label: 'Todos los registros' },
  ...Object.entries(AUDITED_TABLES)
    .map(([value, table]) => ({ value, label: table.label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es-MX'))
]

const actionOptions = [
  { value: '', label: 'Todas las acciones' },
  ...AUDIT_ACTIONS.map(action => ({ value: action, label: ACTION_FILTER_LABELS[action] }))
]

const LIMIT = 200
const today = localDateKey()
const monthAgo = (() => {
  const date = new Date()
  date.setDate(date.getDate() - 30)
  return localDateKey(date)
})()

const tableFilter = ref<string | number | boolean | null>('')
const actionFilter = ref<string | number | boolean | null>('')
const fromDate = ref<string | number>(monthAgo)
const toDate = ref<string | number>(today)

const entries = ref<AuditEntry[]>([])
const isLoading = ref(false)

const load = async () => {
  if (!selectedCompanyId.value || !isSelectedCompanyAdmin.value) {
    entries.value = []
    return
  }
  isLoading.value = true
  try {
    entries.value = await getRecentChanges(selectedCompanyId.value, {
      tableName: typeof tableFilter.value === 'string' && tableFilter.value ? tableFilter.value : null,
      action: isAuditAction(actionFilter.value) ? actionFilter.value : null,
      from: fromDate.value ? String(fromDate.value) : null,
      to: toDate.value ? String(toDate.value) : null,
      limit: LIMIT
    })
  } finally {
    isLoading.value = false
  }
}

const reachedLimit = computed(() => entries.value.length >= LIMIT)

watch([selectedCompanyId, isSelectedCompanyAdmin, tableFilter, actionFilter, fromDate, toDate], load, { immediate: true })
</script>

<template>
  <div class="max-w-5xl mx-auto space-y-6">
    <div>
      <NuxtLink to="/admin/settings" class="text-sm text-slate-500 hover:text-indigo-600">
        ← Configuración de empresa
      </NuxtLink>
      <h1 class="mt-1 text-2xl font-bold text-slate-900">Bitácora de auditoría</h1>
      <p class="mt-1 text-sm text-slate-500">
        Quién cambió qué y cuándo en órdenes, pagos, productos, gastos, salarios, nómina y datos privados de empleados.
        Los datos personales sensibles (CURP, NSS, cuentas bancarias) se registran como «cambió», nunca con su valor.
      </p>
    </div>

    <div
      v-if="!isSelectedCompanyAdmin"
      class="flex items-start gap-3 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm"
    >
      <svg class="w-5 h-5 text-amber-500 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 15v2m0-8v2m-7 8h14a2 2 0 001.73-3L13.73 4a2 2 0 00-3.46 0L3.27 16a2 2 0 001.73 3z" />
      </svg>
      Solo el propietario o un administrador de la empresa puede consultar la bitácora.
    </div>

    <template v-else>
      <div class="bg-white rounded-2xl border border-slate-200 shadow-lg shadow-slate-200/50 p-4 sm:p-6">
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormSelect v-model="tableFilter" label="Registro" :options="tableOptions" />
          <FormSelect v-model="actionFilter" label="Acción" :options="actionOptions" />
          <FormInput v-model="fromDate" type="date" label="Desde" :max="String(toDate)" />
          <FormInput v-model="toDate" type="date" label="Hasta" :min="String(fromDate)" :max="today" />
        </div>
      </div>

      <div class="bg-white rounded-2xl border border-slate-200 shadow-lg shadow-slate-200/50 p-4 sm:p-6">
        <p v-if="isLoading" class="py-10 text-center text-sm text-slate-500">Cargando bitácora…</p>
        <p v-else-if="lastError" class="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{{ lastError }}</p>
        <template v-else>
          <AuditLogTimeline
            :entries="entries"
            show-record
            empty-text="No hay cambios con estos filtros. La bitácora empieza a contar desde que se activó."
          />
          <p v-if="reachedLimit" class="mt-6 text-center text-xs text-slate-500">
            Se muestran los {{ LIMIT }} cambios más recientes. Acorta el rango de fechas o filtra por registro para ver los anteriores.
          </p>
        </template>
      </div>
    </template>
  </div>
</template>
