<script setup lang="ts">
import { storeToRefs } from 'pinia'
import type { ExpenseCategoryRow } from '~/types/expense.types'
import type { ExpenseBudgetLevel } from '~/utils/expenses'

definePageMeta({ layout: 'admin' })

/**
 * Presupuestos mensuales por categoría de gasto (TRY-92).
 * Cuadrícula categorías × meses del año. Ejercido = gastos pagados del mes con
 * IVA, la misma cifra del estado de resultados. Solo owner/admin edita (RLS).
 */
const authStore = useAuthStore()
const { selectedCompanyId, selectedCompany, isSelectedCompanyAdmin } = storeToRefs(authStore)
const { getByCompany: getCategories } = useExpenseCategory()
const { getPaidInRange } = useExpense()
const { getByYears, saveMany, isUnavailable, lastError } = useExpenseBudget()

const today = new Date()
const year = ref(today.getFullYear())
const months = Array.from({ length: 12 }, (_, i) => i + 1)

const categories = ref<ExpenseCategoryRow[]>([])
/** Monto guardado por celda (`categoryId|mes`). */
const saved = ref<Record<string, number>>({})
/** Valor capturado por celda (texto del input). */
const draft = ref<Record<string, string>>({})
/** Ejercido por celda. */
const spent = ref<Record<string, number>>({})
/** Presupuestos de diciembre del año anterior, para copiar a enero. */
const previousDecember = ref<Record<string, number>>({})

const isLoading = ref(false)
const isSaving = ref(false)
const message = ref<{ tone: 'success' | 'error'; text: string } | null>(null)
const copyTarget = ref<number>(today.getMonth() + 1)

const cellKey = (categoryId: string, month: number): string => `${categoryId}|${month}`

const monthLabel = (month: number): string =>
  new Date(2000, month - 1, 1).toLocaleDateString('es-MX', { month: 'short' }).replace(/\./g, '')

const monthOptions = months.map(m => ({
  value: m,
  label: new Date(2000, m - 1, 1).toLocaleDateString('es-MX', { month: 'long' })
}))

const currency = computed(() => selectedCompany.value?.currency || 'MXN')

const money = (value: number): string => {
  try {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: currency.value, maximumFractionDigits: 0 }).format(value)
  } catch {
    return value.toFixed(0)
  }
}

const parseAmount = (value: string | undefined): number => {
  const n = Number(String(value ?? '').replace(/[^0-9.]/g, ''))
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0
}

let requestId = 0

const load = async () => {
  const companyId = selectedCompanyId.value
  if (!companyId) return
  const current = ++requestId
  isLoading.value = true
  message.value = null
  try {
    const y = year.value
    const [cats, budgets, expenses] = await Promise.all([
      getCategories(companyId),
      getByYears(companyId, [y - 1, y]),
      getPaidInRange(companyId, `${y}-01-01`, `${y}-12-31`)
    ])
    if (current !== requestId) return

    categories.value = cats
    const nextSaved: Record<string, number> = {}
    const nextPrevDec: Record<string, number> = {}
    for (const b of budgets) {
      if (b.year === y) nextSaved[cellKey(b.category_id, b.month)] = Number(b.amount) || 0
      else if (b.month === 12) nextPrevDec[b.category_id] = Number(b.amount) || 0
    }
    saved.value = nextSaved
    previousDecember.value = nextPrevDec
    draft.value = Object.fromEntries(
      Object.entries(nextSaved).filter(([, v]) => v > 0).map(([k, v]) => [k, String(v)])
    )

    const nextSpent: Record<string, number> = {}
    for (const e of expenses) {
      if (!e.category_id) continue
      const day = e.paid_at || e.expense_date
      const month = Number(day.slice(5, 7))
      const key = cellKey(e.category_id, month)
      nextSpent[key] = Math.round(((nextSpent[key] ?? 0) + expenseTotal(e.amount, e.tax_amount)) * 100) / 100
    }
    spent.value = nextSpent
  } finally {
    if (current === requestId) isLoading.value = false
  }
}

watch([selectedCompanyId, year], () => { void load() }, { immediate: true })

const dirtyKeys = computed(() =>
  Object.keys({ ...saved.value, ...draft.value }).filter(
    key => parseAmount(draft.value[key]) !== (saved.value[key] ?? 0)
  )
)

const budgetOf = (categoryId: string, month: number): number => parseAmount(draft.value[cellKey(categoryId, month)])
const spentOf = (categoryId: string, month: number): number => spent.value[cellKey(categoryId, month)] ?? 0

const rowBudget = (categoryId: string): number =>
  months.reduce((sum, m) => sum + budgetOf(categoryId, m), 0)
const rowSpent = (categoryId: string): number =>
  months.reduce((sum, m) => sum + spentOf(categoryId, m), 0)
const monthBudget = (month: number): number =>
  categories.value.reduce((sum, c) => sum + budgetOf(c.id, month), 0)
const monthSpent = (month: number): number =>
  categories.value.reduce((sum, c) => sum + spentOf(c.id, month), 0)

const level = (categoryId: string, month: number): ExpenseBudgetLevel =>
  budgetLevel(spentOf(categoryId, month), budgetOf(categoryId, month))

const usageLabel = (spentValue: number, budgetValue: number): string => {
  const usage = budgetUsage(spentValue, budgetValue)
  return usage === null ? '' : `${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 }).format(usage)} %`
}

const setCell = (categoryId: string, month: number, value: string) => {
  draft.value = { ...draft.value, [cellKey(categoryId, month)]: value }
}

/** Copia a `copyTarget` los montos del mes anterior (en pantalla; se guarda con «Guardar»). */
const copyPreviousMonth = () => {
  const target = copyTarget.value
  const from = previousBudgetMonth(year.value, target)
  const source = categories.value.map(c => ({
    categoryId: c.id,
    year: from.year,
    month: from.month,
    amount: from.year === year.value ? budgetOf(c.id, from.month) : (previousDecember.value[c.id] ?? 0)
  }))
  const copied = copyBudgetMonth(source, from, { year: year.value, month: target })
  if (copied.length === 0) {
    message.value = { tone: 'error', text: 'El mes anterior no tiene presupuesto que copiar.' }
    return
  }
  const next = { ...draft.value }
  for (const c of copied) next[cellKey(c.categoryId, target)] = String(c.amount)
  draft.value = next
  message.value = { tone: 'success', text: `Se copiaron ${copied.length} categorías. Revisa y guarda los cambios.` }
}

const save = async () => {
  const companyId = selectedCompanyId.value
  if (!companyId || dirtyKeys.value.length === 0) return
  isSaving.value = true
  message.value = null
  try {
    const entries = dirtyKeys.value.map((key) => {
      const [categoryId = '', month = '0'] = key.split('|')
      return { categoryId, year: year.value, month: Number(month), amount: parseAmount(draft.value[key]) }
    })
    const ok = await saveMany(companyId, entries)
    if (!ok) {
      message.value = { tone: 'error', text: `No se pudo guardar: ${lastError.value ?? 'error desconocido'}` }
      return
    }
    const next = { ...saved.value }
    for (const e of entries) next[cellKey(e.categoryId, e.month)] = e.amount
    saved.value = next
    message.value = { tone: 'success', text: 'Presupuesto guardado.' }
  } finally {
    isSaving.value = false
  }
}

const discard = () => {
  draft.value = Object.fromEntries(
    Object.entries(saved.value).filter(([, v]) => v > 0).map(([k, v]) => [k, String(v)])
  )
  message.value = null
}

const canEdit = computed(() => isSelectedCompanyAdmin.value && !isUnavailable.value)
const currentMonth = today.getMonth() + 1
const isCurrentYear = computed(() => year.value === today.getFullYear())
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-slate-800">Presupuestos de gasto</h1>
        <p class="mt-1 text-sm text-slate-500">
          Cuánto planeas gastar por categoría cada mes. El ejercido son los gastos pagados del mes, con IVA.
        </p>
      </div>
      <div class="flex gap-3">
        <BtnApp variant="ghost" size="sm" label="Estado de resultados" @click="navigateTo('/admin/reports/profit-loss')" />
        <BtnApp variant="ghost" size="sm" label="Categorías" @click="navigateTo('/admin/expense-categories')" />
      </div>
    </div>

    <div v-if="isUnavailable" class="rounded-2xl border border-amber-100 bg-amber-50 px-6 py-4 text-sm text-amber-800">
      Los presupuestos aún no están disponibles en esta instalación: falta aplicar la migración
      <code>20261205120000_create_expense_budget.sql</code>.
    </div>

    <!-- Controles -->
    <div class="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-slate-100 bg-white p-4 shadow-lg shadow-slate-200/50">
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
          aria-label="Año anterior"
          @click="year -= 1"
        >
          <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" /></svg>
        </button>
        <span class="min-w-16 text-center text-lg font-bold tabular-nums text-slate-800">{{ year }}</span>
        <button
          type="button"
          class="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
          aria-label="Año siguiente"
          @click="year += 1"
        >
          <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>

      <div v-if="canEdit" class="flex flex-wrap items-end gap-3">
        <div class="w-44">
          <FormSelect v-model="copyTarget" :options="monthOptions" label="Copiar al mes" />
        </div>
        <BtnApp variant="secondary" size="sm" label="Copiar del mes anterior" @click="copyPreviousMonth" />
        <BtnApp
          v-if="dirtyKeys.length > 0"
          variant="ghost"
          size="sm"
          label="Descartar"
          @click="discard"
        />
        <BtnApp
          size="sm"
          :disabled="dirtyKeys.length === 0"
          :loading="isSaving"
          loading-text="Guardando…"
          :label="dirtyKeys.length > 0 ? `Guardar cambios (${dirtyKeys.length})` : 'Guardar cambios'"
          @click="save"
        />
      </div>
      <p v-else-if="!isUnavailable" class="text-xs text-slate-500">
        Solo el owner o un administrador puede editar el presupuesto.
      </p>
    </div>

    <div
      v-if="message"
      class="rounded-2xl border px-6 py-3 text-sm"
      :class="message.tone === 'success' ? 'border-emerald-100 bg-emerald-50 text-emerald-800' : 'border-red-100 bg-red-50 text-red-700'"
    >
      {{ message.text }}
    </div>

    <div v-if="isLoading && categories.length === 0" class="py-20 text-center">
      <div class="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-indigo-500" />
      <p class="mt-3 text-sm text-slate-400">Cargando…</p>
    </div>

    <div
      v-else-if="categories.length === 0"
      class="rounded-2xl border border-slate-100 bg-white px-6 py-12 text-center shadow-lg shadow-slate-200/50"
    >
      <p class="text-sm text-slate-500">Primero crea tus categorías de gasto (renta, publicidad, servicios…).</p>
      <div class="mt-4 flex justify-center">
        <BtnApp size="sm" label="Crear categoría" @click="navigateTo('/admin/expense-categories/create')" />
      </div>
    </div>

    <section
      v-else
      class="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-lg shadow-slate-200/50"
      :class="isLoading ? 'opacity-60' : ''"
    >
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th class="sticky left-0 z-10 bg-slate-50 px-4 py-2 text-left">Categoría</th>
              <th
                v-for="m in months"
                :key="m"
                class="whitespace-nowrap px-2 py-2 text-right"
                :class="isCurrentYear && m === currentMonth ? 'text-indigo-600' : ''"
              >
                {{ monthLabel(m) }}
              </th>
              <th class="px-4 py-2 text-right">Año</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="category in categories" :key="category.id" class="border-t border-slate-100 align-top">
              <td class="sticky left-0 z-10 bg-white px-4 py-2 font-medium text-slate-700">
                <span class="inline-flex items-center gap-2">
                  <span
                    class="h-2.5 w-2.5 rounded-full"
                    :class="isExpenseCategoryColor(category.color) ? EXPENSE_CATEGORY_DOT_CLASSES[category.color] : EXPENSE_CATEGORY_DOT_CLASSES.slate"
                  />
                  {{ category.name }}
                </span>
              </td>
              <td v-for="m in months" :key="m" class="px-1.5 py-1.5">
                <input
                  v-if="canEdit"
                  :value="draft[cellKey(category.id, m)] ?? ''"
                  type="text"
                  inputmode="decimal"
                  placeholder="—"
                  :aria-label="`Presupuesto de ${category.name} en ${monthLabel(m)}`"
                  class="w-24 rounded-lg border px-2 py-1 text-right tabular-nums text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  :class="dirtyKeys.includes(cellKey(category.id, m)) ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200'"
                  @input="setCell(category.id, m, ($event.target as HTMLInputElement).value)"
                >
                <p v-else class="w-24 px-2 py-1 text-right tabular-nums text-slate-700">
                  {{ budgetOf(category.id, m) > 0 ? money(budgetOf(category.id, m)) : '—' }}
                </p>
                <p
                  v-if="spentOf(category.id, m) > 0 || budgetOf(category.id, m) > 0"
                  class="mt-0.5 px-2 text-right text-[11px] tabular-nums"
                  :class="EXPENSE_BUDGET_TEXT_CLASSES[level(category.id, m)]"
                  :title="`Ejercido: ${money(spentOf(category.id, m))}`"
                >
                  {{ money(spentOf(category.id, m)) }}
                  <span v-if="budgetOf(category.id, m) > 0">· {{ usageLabel(spentOf(category.id, m), budgetOf(category.id, m)) }}</span>
                </p>
              </td>
              <td class="px-4 py-2 text-right">
                <p class="font-semibold tabular-nums text-slate-800">{{ money(rowBudget(category.id)) }}</p>
                <p class="text-[11px] tabular-nums text-slate-500">{{ money(rowSpent(category.id)) }} ejercido</p>
              </td>
            </tr>
            <tr class="border-t border-slate-200 bg-slate-50 font-semibold">
              <td class="sticky left-0 z-10 bg-slate-50 px-4 py-2 text-slate-800">Total</td>
              <td v-for="m in months" :key="m" class="px-2 py-2 text-right">
                <p class="tabular-nums text-slate-800">{{ money(monthBudget(m)) }}</p>
                <p class="text-[11px] font-normal tabular-nums" :class="EXPENSE_BUDGET_TEXT_CLASSES[budgetLevel(monthSpent(m), monthBudget(m))]">
                  {{ money(monthSpent(m)) }}
                </p>
              </td>
              <td class="px-4 py-2 text-right tabular-nums text-slate-800">
                {{ money(categories.reduce((s, c) => s + rowBudget(c.id), 0)) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <p class="text-xs text-slate-400">
      Debajo de cada monto ves lo ejercido y el porcentaje usado: verde menos del 80 %, ámbar desde el 80 % y rojo al llegar al 100 %.
      La campana avisa cuando una categoría llega al 80 % y al 100 % del mes en curso.
      Para quitar un presupuesto, deja la celda vacía y guarda.
    </p>
  </div>
</template>
