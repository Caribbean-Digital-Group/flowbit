<script setup lang="ts">
/**
 * Ajuste de ventas en Configuración: bloquear órdenes que excedan el límite de
 * crédito del cliente (TRY-45). Apagado por defecto. Solo owner/admin lo
 * cambian; la base lo valida con RLS en `sales_settings` y aplica el bloqueo
 * en `post_order`.
 */
interface Props {
  companyId: string
}

const props = defineProps<Props>()

const { getByCompany, setCreditLimitBlock } = useSalesSettings()

const enabled = ref(false)
const isLoading = ref(true)
const isSaving = ref(false)
const errorMessage = ref<string | null>(null)

const load = async () => {
  isLoading.value = true
  errorMessage.value = null
  enabled.value = Boolean((await getByCompany(props.companyId))?.block_over_credit_limit)
  isLoading.value = false
}

const toggle = async () => {
  if (isSaving.value) return
  const next = !enabled.value
  isSaving.value = true
  errorMessage.value = await setCreditLimitBlock(props.companyId, next)
  if (!errorMessage.value) enabled.value = next
  isSaving.value = false
}

watch(() => props.companyId, load, { immediate: true })
</script>

<template>
  <div
    v-if="!isLoading"
    class="bg-white rounded-2xl border border-slate-200 shadow-lg shadow-slate-200/50 p-6 sm:p-8"
  >
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="min-w-0 flex-1">
        <h2 class="text-base font-semibold text-slate-800">Ventas: bloquear órdenes que excedan el límite de crédito</h2>
        <p class="mt-1 text-sm text-slate-500">
          Al confirmar una venta se suma el saldo pendiente del cliente más el total de la orden. Si pasa de su límite de crédito
          (configurado en el contacto), la orden no se confirma. Un owner o admin puede autorizarla con «Confirmar de todos modos».
          No afecta compras, tickets del punto de venta ni contactos sin límite.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        :aria-checked="enabled"
        aria-label="Bloquear órdenes que excedan el límite de crédito"
        class="relative h-7 w-12 flex-shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:opacity-60"
        :class="enabled ? 'bg-indigo-600' : 'bg-slate-300'"
        :disabled="isSaving"
        @click="toggle"
      >
        <span
          class="absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform"
          :class="enabled ? 'translate-x-5' : ''"
        />
      </button>
    </div>
    <p class="mt-3 text-sm font-medium" :class="enabled ? 'text-emerald-600' : 'text-slate-500'">
      {{ enabled ? 'El bloqueo está activo.' : 'Desactivado: el límite de crédito solo se muestra como aviso.' }}
    </p>
    <p v-if="errorMessage" class="mt-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{{ errorMessage }}</p>
  </div>
</template>
