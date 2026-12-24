/**
 * Documentos imprimibles del conteo físico (TRY-117).
 *
 * - Hoja de conteo: lista para anotar a mano. Por defecto es «a ciegas»: no
 *   muestra la existencia esperada, para no sesgar a quien cuenta.
 * - Reporte de diferencias: solo sobrantes y faltantes, con su valor al costo
 *   congelado y espacio para firmas.
 * - CSV de diferencias, con el serializador seguro de `csv.ts`.
 *
 * Funciones puras. Todo texto capturado por usuarios pasa por `escapeHtml`
 * porque el documento se abre en una URL `blob:` del mismo origen que el panel
 * (ver `app/utils/html.ts`). Documentado en `docs/inventory.md`.
 */
import { escapeHtml } from './html'
import { evaluateCountLine, summarizeCount, STOCK_COUNT_STATUS_LABELS, type StockCountStatus } from './stockCount'
import type { CsvCell } from './csv'

export interface CountSheetLine {
  name: string
  sku: string | null
  barcode: string | null
  expectedQuantity: number
  countedQuantity: number | null
  unitCost: number
  /** Ajuste registrado al aplicar; null mientras el conteo esté abierto. */
  adjustedQuantity: number | null
}

export interface CountSheetHeader {
  reference: string
  status: StockCountStatus
  warehouseName: string
  categoryName: string | null
  companyName: string | null | undefined
  startedAt: string | null
  appliedAt: string | null
  notes: string | null
}

export interface CountSheetOptions {
  /** Muestra la existencia esperada en la hoja de conteo. Por defecto, no. */
  showExpected?: boolean
  /** Fecha impresa en el pie; por defecto, ahora. */
  printedAt?: Date
}

export interface DifferenceRow {
  name: string
  sku: string | null
  expected: number
  counted: number
  difference: number
  differenceValue: number
  adjusted: number | null
}

const units = (value: number): string =>
  new Intl.NumberFormat('es-MX', { maximumFractionDigits: 3 }).format(value)

const signedUnits = (value: number): string => `${value > 0 ? '+' : ''}${units(value)}`

const money = (value: number): string =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value || 0)

const dateTime = (value: string | Date | null): string => {
  if (!value) return '—'
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

/** Ordena por nombre en español (sin distinguir acentos ni mayúsculas). */
const byName = <T extends { name: string }>(a: T, b: T): number =>
  a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })

/**
 * Productos con diferencia (sobrante o faltante), ordenados por el valor
 * absoluto de la diferencia, de mayor a menor: lo que más pesa va primero.
 */
export const buildDifferenceRows = (lines: CountSheetLine[]): DifferenceRow[] => lines
  .map((line) => {
    const result = evaluateCountLine(line)
    if (result.state !== 'surplus' && result.state !== 'shortage') return null
    return {
      name: line.name,
      sku: line.sku,
      expected: line.expectedQuantity,
      counted: line.countedQuantity ?? 0,
      difference: result.difference ?? 0,
      differenceValue: result.differenceValue ?? 0,
      adjusted: line.adjustedQuantity
    }
  })
  .filter((row): row is DifferenceRow => row !== null)
  .sort((a, b) => Math.abs(b.differenceValue) - Math.abs(a.differenceValue) || byName(a, b))

const STYLES = `
  *{box-sizing:border-box}
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1e293b;margin:24px;font-size:12px}
  h1{font-size:20px;margin:0}
  .sub{color:#64748b;margin:4px 0 0}
  .meta{display:flex;flex-wrap:wrap;gap:6px 24px;margin:14px 0;padding:10px 12px;background:#f8fafc;border-radius:8px}
  .meta b{color:#475569;font-weight:600}
  table{width:100%;border-collapse:collapse;margin-top:8px}
  th{text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:#64748b;border-bottom:2px solid #cbd5e1;padding:6px 8px}
  td{border-bottom:1px solid #e2e8f0;padding:8px;vertical-align:top}
  tr{page-break-inside:avoid}
  .right{text-align:right}
  .num{text-align:right;white-space:nowrap}
  .blank{width:110px;border-bottom:1px solid #94a3b8}
  .muted{color:#94a3b8}
  .pos{color:#0369a1}
  .neg{color:#be123c}
  tfoot td{font-weight:700;border-top:2px solid #cbd5e1;border-bottom:none}
  .summary{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:14px 0}
  .card{border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px}
  .card .l{font-size:10px;color:#64748b;text-transform:uppercase}
  .card .v{font-size:15px;font-weight:700;margin-top:2px}
  .signs{display:flex;gap:40px;margin-top:48px}
  .sign{flex:1;border-top:1px solid #475569;padding-top:6px;text-align:center;color:#475569}
  .ft{margin-top:24px;color:#94a3b8;font-size:10px;text-align:center}
  @media print{body{margin:12mm}}
`

const metaBlock = (header: CountSheetHeader): string => {
  const items: [string, string][] = [
    ['Almacén', escapeHtml(header.warehouseName)],
    ['Categoría', escapeHtml(header.categoryName ?? 'Todo el almacén')],
    ['Estado', escapeHtml(STOCK_COUNT_STATUS_LABELS[header.status])],
    ['Iniciado', escapeHtml(dateTime(header.startedAt))]
  ]
  if (header.appliedAt) items.push(['Aplicado', escapeHtml(dateTime(header.appliedAt))])
  const notes = header.notes ? `<div><b>Notas:</b> ${escapeHtml(header.notes)}</div>` : ''
  return `<div class="meta">${items.map(([k, v]) => `<div><b>${k}:</b> ${v}</div>`).join('')}${notes}</div>`
}

const wrap = (title: string, body: string, printedAt: Date): string => `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>${STYLES}</style>
</head>
<body>
${body}
<div class="ft">Flowbit ERP · Impreso ${escapeHtml(dateTime(printedAt))}</div>
<script>window.onload=function(){window.print()}<\/script>
</body>
</html>`

/** Hoja para contar a mano. A ciegas salvo `showExpected`. */
export const buildCountSheetHtml = (
  header: CountSheetHeader,
  lines: CountSheetLine[],
  options: CountSheetOptions = {}
): string => {
  const showExpected = options.showExpected === true
  const sorted = [...lines].sort(byName)
  const company = escapeHtml(header.companyName || 'Flowbit')

  const rows = sorted.map((line, index) => {
    const codes = [line.sku, line.barcode].filter(Boolean).map((v) => escapeHtml(v)).join(' · ')
    const expected = showExpected ? `<td class="num">${escapeHtml(units(line.expectedQuantity))}</td>` : ''
    return `<tr><td class="muted">${index + 1}</td><td>${escapeHtml(line.name)}</td><td>${codes || '<span class="muted">—</span>'}</td>${expected}<td class="blank"></td><td class="blank"></td></tr>`
  }).join('')

  const body = `
<h1>Hoja de conteo ${escapeHtml(header.reference)}</h1>
<p class="sub">${company} · ${sorted.length} ${sorted.length === 1 ? 'producto' : 'productos'}${showExpected ? '' : ' · conteo a ciegas'}</p>
${metaBlock(header)}
<table>
  <thead><tr><th>#</th><th>Producto</th><th>SKU / código</th>${showExpected ? '<th class="right">Esperado</th>' : ''}<th>Contado</th><th>Observaciones</th></tr></thead>
  <tbody>${rows || `<tr><td colspan="${showExpected ? 6 : 5}" class="muted">El conteo no tiene productos.</td></tr>`}</tbody>
</table>
<div class="signs"><div class="sign">Contó (nombre y firma)</div><div class="sign">Revisó (nombre y firma)</div></div>`

  return wrap(`Hoja de conteo ${escapeHtml(header.reference)}`, body, options.printedAt ?? new Date())
}

/** Reporte de sobrantes y faltantes con su valor y espacio para firmas. */
export const buildDifferenceReportHtml = (
  header: CountSheetHeader,
  lines: CountSheetLine[],
  options: CountSheetOptions = {}
): string => {
  const rows = buildDifferenceRows(lines)
  const summary = summarizeCount(lines)
  const company = escapeHtml(header.companyName || 'Flowbit')
  const applied = header.status === 'applied'

  const body = rows.map((row) => {
    const cls = row.difference > 0 ? 'pos' : 'neg'
    const adjusted = applied
      ? `<td class="num">${row.adjusted === null ? '—' : escapeHtml(signedUnits(row.adjusted))}</td>`
      : ''
    return `<tr><td>${escapeHtml(row.name)}${row.sku ? `<div class="muted">${escapeHtml(row.sku)}</div>` : ''}</td><td class="num">${escapeHtml(units(row.expected))}</td><td class="num">${escapeHtml(units(row.counted))}</td><td class="num ${cls}">${escapeHtml(signedUnits(row.difference))}</td><td class="num ${cls}">${escapeHtml(money(row.differenceValue))}</td>${adjusted}</tr>`
  }).join('')

  const cols = applied ? 6 : 5
  const html = `
<h1>Reporte de diferencias ${escapeHtml(header.reference)}</h1>
<p class="sub">${company} · valores al costo congelado al iniciar el conteo</p>
${metaBlock(header)}
<div class="summary">
  <div class="card"><div class="l">Contados</div><div class="v">${summary.countedLines} de ${summary.totalLines}</div></div>
  <div class="card"><div class="l">Sobrantes</div><div class="v pos">${escapeHtml(money(summary.surplusValue))}</div></div>
  <div class="card"><div class="l">Faltantes</div><div class="v neg">${escapeHtml(money(summary.shortageValue))}</div></div>
  <div class="card"><div class="l">Efecto neto</div><div class="v">${escapeHtml(money(summary.netValue))}</div></div>
</div>
<table>
  <thead><tr><th>Producto</th><th class="right">Esperado</th><th class="right">Contado</th><th class="right">Diferencia</th><th class="right">Valor</th>${applied ? '<th class="right">Ajuste aplicado</th>' : ''}</tr></thead>
  <tbody>${body || `<tr><td colspan="${cols}" class="muted">Sin diferencias: todo lo contado cuadra con lo esperado.</td></tr>`}</tbody>
  ${rows.length ? `<tfoot><tr><td colspan="4">${rows.length} ${rows.length === 1 ? 'producto' : 'productos'} con diferencia</td><td class="num">${escapeHtml(money(summary.netValue))}</td>${applied ? '<td></td>' : ''}</tr></tfoot>` : ''}
</table>
${summary.pendingLines ? `<p class="sub">${summary.pendingLines} ${summary.pendingLines === 1 ? 'producto quedó' : 'productos quedaron'} sin contar y no aparecen en este reporte.</p>` : ''}
<div class="signs"><div class="sign">Responsable del almacén</div><div class="sign">Autorizó</div></div>`

  return wrap(`Diferencias ${escapeHtml(header.reference)}`, html, options.printedAt ?? new Date())
}

export const DIFFERENCE_CSV_HEADERS = ['Producto', 'SKU', 'Esperado', 'Contado', 'Diferencia', 'Valor', 'Ajuste aplicado']

/** Filas para `downloadCsv` con las diferencias del conteo. */
export const buildDifferenceCsvRows = (lines: CountSheetLine[]): CsvCell[][] =>
  buildDifferenceRows(lines).map((row) => [
    row.name,
    row.sku ?? '',
    row.expected,
    row.counted,
    row.difference,
    row.differenceValue,
    row.adjusted
  ])

/** Abre un documento HTML en una pestaña nueva (se imprime al cargar). Solo cliente. */
export const openPrintableHtml = (html: string): void => {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.target = '_blank'
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
