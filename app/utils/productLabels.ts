/**
 * Hoja de etiquetas de productos (código de barras, nombre y precio) lista para imprimir.
 *
 * Funciones puras: reciben los productos y devuelven el documento HTML. Todo
 * texto capturado por usuarios pasa por `escapeHtml`, igual que el ticket del
 * POS, porque la hoja se abre en una ventana del mismo origen que el panel.
 * El código de barras sale de `app/utils/barcode.ts`; no hay servicios externos.
 */
import { barcodeSvg, buildBarcode } from './barcode'
import { escapeHtml } from './html'

export type LabelFormatId = 'letter-3x10' | 'a4-3x8' | 'thermal-50x25'

export interface LabelFormat {
  id: LabelFormatId
  label: string
  description: string
  /** Tamaño de página para `@page`. */
  pageSize: string
  /** Márgenes de la página (CSS `padding` del contenedor). */
  pageMargin: string
  columns: number
  /** Etiquetas por hoja (para hojas precortadas); 1 en rollo térmico. */
  perPage: number
  labelWidth: string
  labelHeight: string
  columnGap: string
  rowGap: string
}

/** Formatos comunes en México: hojas precortadas carta y A4, y rollo térmico. */
export const LABEL_FORMATS: readonly LabelFormat[] = [
  {
    id: 'letter-3x10',
    label: 'Carta 3 × 10 (30 por hoja)',
    description: '66.7 × 25.4 mm, compatible con hojas tipo 5160.',
    pageSize: 'letter',
    pageMargin: '12.7mm 4.8mm 0 4.8mm',
    columns: 3,
    perPage: 30,
    labelWidth: '66.7mm',
    labelHeight: '25.4mm',
    columnGap: '3.2mm',
    rowGap: '0mm'
  },
  {
    id: 'a4-3x8',
    label: 'A4 3 × 8 (24 por hoja)',
    description: '70 × 37 mm, hojas precortadas A4.',
    pageSize: 'A4',
    pageMargin: '0.5mm 0 0 0',
    columns: 3,
    perPage: 24,
    labelWidth: '70mm',
    labelHeight: '37mm',
    columnGap: '0mm',
    rowGap: '0mm'
  },
  {
    id: 'thermal-50x25',
    label: 'Térmica 50 × 25 mm (rollo)',
    description: 'Una etiqueta por página, para impresoras de etiquetas.',
    pageSize: '50mm 25mm',
    pageMargin: '0',
    columns: 1,
    perPage: 1,
    labelWidth: '50mm',
    labelHeight: '25mm',
    columnGap: '0mm',
    rowGap: '0mm'
  }
]

export const DEFAULT_LABEL_FORMAT: LabelFormatId = 'letter-3x10'

/** Tope de etiquetas por impresión: evita documentos que congelen el navegador. */
export const MAX_LABELS_PER_PRINT = 1000

export const getLabelFormat = (id: LabelFormatId | string | null | undefined): LabelFormat =>
  LABEL_FORMATS.find(f => f.id === id) ?? LABEL_FORMATS[0]!

/** Datos mínimos de un producto para su etiqueta. */
export interface LabelProduct {
  id: string
  name: string
  barcode?: string | null
  sku?: string | null
  sale_price?: number | null
  currency?: string | null
}

export interface LabelRequest {
  product: LabelProduct
  copies: number
}

export interface LabelItem {
  name: string
  code: string
  price: number | null
  currency: string
}

export interface LabelSkip {
  name: string
  reason: 'no_code' | 'invalid_code'
}

export interface LabelPlan {
  items: LabelItem[]
  skipped: LabelSkip[]
  /** `true` si se recortó al tope `MAX_LABELS_PER_PRINT`. */
  truncated: boolean
}

/** Código que se imprime: el código de barras y, si no hay, el SKU. */
export const resolveLabelCode = (product: Pick<LabelProduct, 'barcode' | 'sku'>): string | null => {
  const barcode = product.barcode?.trim()
  if (barcode) return barcode
  const sku = product.sku?.trim()
  return sku || null
}

/** Línea de una recepción confirmada (columnas de `picking_line`). */
export interface ReceivedLine {
  product_id: string
  quantity: number
  done_quantity: number | null
  scanned_at: string | null
}

/**
 * Copias por producto para etiquetar una recepción: una por pieza recibida.
 * Suma las líneas del mismo producto (varios lotes o series) y redondea hacia
 * arriba el total. La cantidad recibida sigue la regla de la base al confirmar el
 * picking: lo escaneado si la línea se escaneó y lo planeado si no. Los productos
 * de los que no llegó nada no aparecen.
 */
export const receivedLabelCopies = (lines: ReceivedLine[]): Record<string, number> => {
  const totals = new Map<string, number>()
  for (const line of lines) {
    const received = Number(line.scanned_at ? line.done_quantity ?? 0 : line.quantity)
    if (!line.product_id || !Number.isFinite(received) || received <= 0) continue
    totals.set(line.product_id, (totals.get(line.product_id) ?? 0) + received)
  }
  // El redondeo previo evita que 0.1 + 0.2 + 0.7 pida una etiqueta de más.
  return Object.fromEntries(
    [...totals].map(([id, total]) => [id, Math.ceil(Number(total.toFixed(6)))])
  )
}

const normalizeCopies = (copies: number): number =>
  Number.isFinite(copies) ? Math.max(0, Math.min(MAX_LABELS_PER_PRINT, Math.floor(copies))) : 0

/**
 * Expande la selección en etiquetas individuales y separa los productos que no
 * se pueden etiquetar (sin código o con un código que no admite Code 128).
 */
export const planLabels = (requests: LabelRequest[]): LabelPlan => {
  const items: LabelItem[] = []
  const skipped: LabelSkip[] = []
  let truncated = false

  for (const { product, copies } of requests) {
    const count = normalizeCopies(copies)
    if (count === 0) continue
    const name = product.name?.trim() || 'Producto'
    const code = resolveLabelCode(product)
    if (!code) { skipped.push({ name, reason: 'no_code' }); continue }
    if (!buildBarcode(code)) { skipped.push({ name, reason: 'invalid_code' }); continue }

    const room = MAX_LABELS_PER_PRINT - items.length
    if (room <= 0) { truncated = true; break }
    const take = Math.min(count, room)
    if (take < count) truncated = true
    const item: LabelItem = {
      name,
      code,
      price: typeof product.sale_price === 'number' && Number.isFinite(product.sale_price) ? product.sale_price : null,
      currency: (product.currency?.trim() || 'MXN').toUpperCase()
    }
    for (let i = 0; i < take; i++) items.push(item)
  }

  return { items, skipped, truncated }
}

const formatPrice = (value: number, currency: string): string => {
  try {
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency }).format(value)
  } catch {
    // Moneda con código inválido: se muestra el número con el código tal cual.
    return `${new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} ${currency}`
  }
}

export interface LabelSheetOptions {
  format: LabelFormatId
  showName?: boolean
  showPrice?: boolean
  /** Título de la ventana de impresión. */
  title?: string
}

const renderLabel = (item: LabelItem, options: LabelSheetOptions): string => {
  const barcode = buildBarcode(item.code)
  const svg = barcode ? barcodeSvg(barcode, { height: 40 }) : ''
  const name = options.showName !== false ? `<div class="name">${escapeHtml(item.name)}</div>` : ''
  const price = options.showPrice !== false && item.price !== null
    ? `<div class="price">${escapeHtml(formatPrice(item.price, item.currency))}</div>`
    : ''
  return `<div class="label">${name}${price}<div class="code">${svg}</div><div class="text">${escapeHtml(item.code)}</div></div>`
}

/** Documento HTML completo; se imprime solo al abrirse. */
export const buildLabelSheetHtml = (items: LabelItem[], options: LabelSheetOptions): string => {
  const format = getLabelFormat(options.format)
  const title = escapeHtml(options.title || 'Etiquetas de productos')

  const pages: string[] = []
  for (let i = 0; i < items.length; i += format.perPage) {
    const labels = items.slice(i, i + format.perPage).map(item => renderLabel(item, options)).join('')
    pages.push(`<section class="sheet">${labels}</section>`)
  }

  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${title}</title>
<style>
  @page { size: ${format.pageSize}; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; font-family: Arial, Helvetica, sans-serif; color: #000; background: #fff; }
  .sheet {
    display: grid;
    grid-template-columns: repeat(${format.columns}, ${format.labelWidth});
    grid-auto-rows: ${format.labelHeight};
    column-gap: ${format.columnGap};
    row-gap: ${format.rowGap};
    padding: ${format.pageMargin};
    page-break-after: always;
    break-after: page;
  }
  .sheet:last-child { page-break-after: auto; break-after: auto; }
  .label {
    width: ${format.labelWidth};
    height: ${format.labelHeight};
    padding: 1.5mm 2.5mm;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    text-align: center;
    gap: 0.6mm;
  }
  .name {
    font-size: 8pt; font-weight: 700; line-height: 1.1; width: 100%; flex: none;
    overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2;
  }
  .price { font-size: 10pt; font-weight: 800; line-height: 1; flex: none; }
  .code { width: 100%; flex: 1 1 0; min-height: 0; max-height: 14mm; }
  .code svg { display: block; width: 100%; height: 100%; }
  .text { font-family: 'Courier New', monospace; font-size: 7pt; letter-spacing: 0.5px; line-height: 1; flex: none; }
  @media screen {
    body { background: #f1f5f9; padding: 16px; }
    .sheet { background: #fff; margin: 0 auto 16px; width: fit-content; box-shadow: 0 1px 4px rgba(0,0,0,.15); }
    .label { outline: 1px dashed #cbd5e1; }
  }
</style></head><body>${pages.join('')}
<script>window.onload=function(){window.print()}<\/script>
</body></html>`
}
