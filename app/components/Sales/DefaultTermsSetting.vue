<script setup lang="ts">
/**
 * Términos y condiciones predeterminados de órdenes (TRY-129). Un texto para
 * ventas y otro para compras; el formulario «Nueva orden» los precarga según
 * el tipo de orden. Solo owner/admin los cambian (RLS en `sales_settings`).
 */
import { MAX_DEFAULT_TERMS_LENGTH, type DefaultOrderTerms } from '~/utils/orderTerms'

interface Props {
  companyId: string
}

const props = defineProps<Props>()

const { getDefaultTerms, setDefaultTerms } = useSalesSettings()

const saved = ref<DefaultOrderTerms>({ sale: '', purchase: '' })
const draft = ref<DefaultOrderTerms>({ sale: '', purchase: '' })
const isLoading = ref(true)
const isSaving = ref(false)
const errorMessage = ref<string | null>(null)
const savedMessage = ref<string | null>(null)

const isDirty = computed(
  () => draft.value.sale !== saved.value.sale || draft.value.purchase !== saved.value.purchase
)

const load = async () => {
  isLoading.value = true
  errorMessage.value = null
  savedMessage.value = null
  saved.value = await getDefaultTerms(props.companyId)
  draft.value = { ...saved.value }
  isLoading.value = false
}

const save = async () => {
  if (isSaving.value || !isDirty.value) return
  isSaving.value = true
  savedMessage.value = null
  errorMessage.value = await setDefaultTerms(props.companyId, draft.value)
  if (!errorMessage.value) {
    saved.value = { sale: draft.value.sale.trim(), purchase: draft.value.purchase.trim() }
    draft.value = { ...saved.value }
    savedMessage.value = 'Guardado. Se usará en las próximas órdenes.'
  }
  isSaving.value = false
}

const discard = () => {
  draft.value = { ...saved.value }
  errorMessage.value = null
}

watch(() => props.companyId, load, { immediate: true })
</script>

<template>
  <div
    v-if="!isLoading"
    class="bg-white rounded-2xl border border-slate-200 shadow-lg shadow-slate-200/50 p-6 sm:p-8"
  >
    <h2 class="text-base font-semibold text-slate-800">Órdenes: términos y condiciones predeterminados</h2>
    <p class="mt-1 text-sm text-slate-500">
      Se precargan al crear una orden en el panel, según sea venta o compra, y se pueden editar en cada orden.
      Aparecen en la orden impresa y en la cotización en línea. No cambian las órdenes que ya existen ni los tickets
      del punto de venta o de la tienda.
    </p>

    <div class="mt-5 grid gap-5 lg:grid-cols-2">
      <FormTextArea
        id="default-sale-terms"
        v-model="draft.sale"
        label="Ventas y cotizaciones"
        placeholder="Ej.: Cotización válida por 15 días. Anticipo del 50 % para iniciar. Garantía de 30 días."
        :rows="6"
        :maxlength="MAX_DEFAULT_TERMS_LENGTH"
        :disabled="isSaving"
      />
      <FormTextArea
        id="default-purchase-terms"
        v-model="draft.purchase"
        label="Compras a proveedores"
        placeholder="Ej.: Entregar en almacén de lunes a viernes de 9 a 17 h. Incluir factura con la mercancía."
        :rows="6"
        :maxlength="MAX_DEFAULT_TERMS_LENGTH"
        :disabled="isSaving"
      />
    </div>

    <div class="mt-4 flex flex-wrap items-center gap-3">
      <BtnApp
        label="Guardar términos"
        loading-text="Guardando…"
        :loading="isSaving"
        :disabled="!isDirty"
        @click="save"
      />
      <BtnApp v-if="isDirty" variant="ghost" label="Descartar cambios" :disabled="isSaving" @click="discard" />
      <p v-if="savedMessage && !isDirty" class="text-sm font-medium text-emerald-600" role="status">{{ savedMessage }}</p>
    </div>
    <p v-if="errorMessage" class="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{{ errorMessage }}</p>
  </div>
</template>
