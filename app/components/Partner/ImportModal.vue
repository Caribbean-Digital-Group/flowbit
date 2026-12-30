<script setup lang="ts">
import { PARTNER_CSV_TEMPLATE, parseCsv, validatePartnerRows } from '~/utils/csvImport'
import type { PartnerImportValidation, RowError } from '~/utils/csvImport'

/** Importación de contactos por CSV con aviso de repetidos (TRY-153). Ver docs/csv-import.md. */
interface Props {
  modelValue: boolean
  companyId: string | null
}

const props = defineProps<Props>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  imported: [count: number]
}>()

const { createPartner, getPartnersByCompany } = usePartner()

const fileName = ref('')
const validation = ref<PartnerImportValidation | null>(null)
const skipDuplicates = ref(true)
const isReading = ref(false)
const isImporting = ref(false)
const processed = ref(0)
const importedCount = ref(0)
const failed = ref<RowError[]>([])

const duplicates = computed(() => validation.value?.valid.filter(item => item.duplicate) ?? [])
const toImport = computed(() =>
  validation.value?.valid.filter(item => !skipDuplicates.value || !item.duplicate) ?? [])

const reset = () => {
  fileName.value = ''
  validation.value = null
  skipDuplicates.value = true
  processed.value = 0
  importedCount.value = 0
  failed.value = []
}

const close = () => {
  if (isImporting.value) return
  emit('update:modelValue', false)
  reset()
}

const onFile = async (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file || !props.companyId) return
  reset()
  fileName.value = file.name
  isReading.value = true
  try {
    // Se consulta en cada archivo: así, repetir la importación ya ve los contactos recién creados.
    const [text, existing] = await Promise.all([file.text(), getPartnersByCompany(props.companyId)])
    validation.value = validatePartnerRows(parseCsv(text), existing)
  } finally {
    isReading.value = false
  }
}

const downloadTemplate = () => {
  const blob = new Blob([`\uFEFF${PARTNER_CSV_TEMPLATE}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'plantilla-contactos.csv'
  a.click()
  URL.revokeObjectURL(url)
}

const runImport = async () => {
  if (!props.companyId || !validation.value) return
  const rows = toImport.value
  isImporting.value = true
  processed.value = 0
  failed.value = []
  let ok = 0
  try {
    for (const { line, data } of rows) {
      const created = await createPartner(props.companyId, data)
      if (created) ok++
      else failed.value.push({ line, message: 'No se pudo guardar. Solo un owner o admin puede crear contactos.' })
      processed.value++
    }
  } finally {
    isImporting.value = false
  }
  importedCount.value = ok
  if (ok > 0) emit('imported', ok)
  if (failed.value.length === 0) close()
  else validation.value = { ...validation.value, valid: [] }
}
</script>

<template>
  <div
    v-if="modelValue"
    class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
    @click.self="close"
  >
    <div
      class="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-lg shadow-slate-200/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="partner-import-title"
    >
      <h2 id="partner-import-title" class="text-xl font-bold text-slate-800">
        Importar contactos desde CSV
      </h2>
      <p class="mt-1 text-sm text-slate-500">
        Solo la columna nombre es obligatoria. Se revisa todo antes de guardar y se marcan los contactos que ya tienes.
      </p>

      <div class="mt-4 flex flex-wrap items-center gap-3">
        <input
          type="file"
          accept=".csv,text/csv"
          class="text-sm text-slate-600"
          aria-label="Archivo CSV de contactos"
          :disabled="isImporting || isReading"
          @change="onFile"
        >
        <button type="button" class="text-sm font-medium text-indigo-600 hover:underline" @click="downloadTemplate">
          Descargar plantilla
        </button>
      </div>

      <p v-if="isReading" class="mt-5 text-sm text-slate-500">
        Revisando el archivo…
      </p>

      <div v-if="validation" class="mt-5 space-y-3">
        <p v-if="validation.missingColumns.length" class="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          Falta la columna obligatoria: {{ validation.missingColumns.join(', ') }}.
        </p>
        <template v-else>
          <p class="text-sm text-slate-700">
            <span class="font-semibold text-emerald-600">{{ toImport.length }} por importar</span>
            ·
            <span class="font-semibold text-amber-600">{{ duplicates.length }} parecidos</span>
            ·
            <span class="font-semibold text-red-600">{{ validation.errors.length }} con errores</span>
            <span v-if="fileName" class="text-slate-400"> ({{ fileName }})</span>
          </p>

          <div v-if="duplicates.length" class="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
            <label class="flex items-center gap-2 font-semibold">
              <input v-model="skipDuplicates" type="checkbox" class="rounded border-amber-300" :disabled="isImporting">
              Omitir los que se parecen a otro contacto
            </label>
            <ul class="mt-2 max-h-40 space-y-1 overflow-y-auto">
              <li v-for="item in duplicates" :key="item.line">
                Fila {{ item.line }}: «{{ item.data.name }}» {{ item.duplicate }}
              </li>
            </ul>
          </div>

          <p v-if="failed.length" class="text-sm text-slate-700">
            Se importaron {{ importedCount }}; {{ failed.length }} no se guardaron.
          </p>
          <ul v-if="validation.errors.length || failed.length" class="max-h-48 space-y-1 overflow-y-auto rounded-xl bg-red-50 p-3 text-sm text-red-700">
            <li v-for="e in [...validation.errors, ...failed]" :key="`${e.line}-${e.message}`">
              Fila {{ e.line }}: {{ e.message }}
            </li>
          </ul>
          <p v-if="validation.errors.length" class="text-xs text-slate-500">
            Las filas con errores se omiten; corrígelas en tu archivo y vuelve a importarlas.
          </p>
        </template>
      </div>

      <div class="mt-6 flex justify-end gap-3">
        <BtnApp variant="ghost" :disabled="isImporting" @click="close">
          Cerrar
        </BtnApp>
        <BtnApp variant="primary" :disabled="isImporting || isReading || toImport.length === 0" @click="runImport">
          {{ isImporting ? `Importando ${processed} de ${toImport.length}…` : `Importar ${toImport.length} contactos` }}
        </BtnApp>
      </div>
    </div>
  </div>
</template>
