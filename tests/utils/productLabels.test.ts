import { describe, expect, it } from 'vitest'
import {
  LABEL_FORMATS,
  MAX_LABELS_PER_PRINT,
  buildLabelSheetHtml,
  getLabelFormat,
  planLabels,
  receivedLabelCopies,
  resolveLabelCode,
  type LabelProduct
} from '../../app/utils/productLabels'

const XSS = '<img src=x onerror=alert(1)>'

const product = (overrides: Partial<LabelProduct> = {}): LabelProduct => ({
  id: 'p1',
  name: 'Café molido 500 g',
  barcode: '4006381333931',
  sku: 'CAF-500',
  sale_price: 129.5,
  currency: 'MXN',
  ...overrides
})

describe('resolveLabelCode', () => {
  it('prefiere el código de barras y usa el SKU como respaldo', () => {
    expect(resolveLabelCode({ barcode: ' 123 ', sku: 'X' })).toBe('123')
    expect(resolveLabelCode({ barcode: '', sku: ' SKU-1 ' })).toBe('SKU-1')
    expect(resolveLabelCode({ barcode: null, sku: null })).toBeNull()
  })
})

describe('receivedLabelCopies', () => {
  const line = (product_id: string, quantity: number, done_quantity: number | null = null, scanned = false) => ({
    product_id,
    quantity,
    done_quantity,
    scanned_at: scanned ? '2026-12-27T10:00:00Z' : null
  })

  it('usa lo escaneado si la línea se escaneó y lo planeado si no', () => {
    expect(receivedLabelCopies([line('a', 10, 8, true), line('b', 5)])).toEqual({ a: 8, b: 5 })
    // Sin escaneo la base recibe lo planeado, aunque haya una cantidad capturada.
    expect(receivedLabelCopies([line('a', 10, 0)])).toEqual({ a: 10 })
  })

  it('suma las líneas del mismo producto y redondea el total hacia arriba', () => {
    expect(receivedLabelCopies([line('a', 1.25), line('a', 1.25), line('b', 0.4)])).toEqual({ a: 3, b: 1 })
    expect(receivedLabelCopies([line('a', 0.1), line('a', 0.2), line('a', 0.7)])).toEqual({ a: 1 })
  })

  it('omite lo que no llegó', () => {
    expect(receivedLabelCopies([line('a', 10, 0, true), line('b', 3, null, true), line('', 2)])).toEqual({})
  })
})

describe('planLabels', () => {
  it('repite cada producto según sus copias', () => {
    const plan = planLabels([
      { product: product(), copies: 3 },
      { product: product({ id: 'p2', name: 'Té', barcode: null, sku: 'TE-1' }), copies: 2 }
    ])
    expect(plan.items).toHaveLength(5)
    expect(plan.items.filter(i => i.code === 'TE-1')).toHaveLength(2)
    expect(plan.skipped).toEqual([])
    expect(plan.truncated).toBe(false)
  })

  it('avisa los productos sin código o con código no imprimible', () => {
    const plan = planLabels([
      { product: product({ name: 'Sin código', barcode: null, sku: null }), copies: 1 },
      { product: product({ name: 'Con acento', barcode: 'CAFÉ', sku: null }), copies: 1 }
    ])
    expect(plan.items).toEqual([])
    expect(plan.skipped).toEqual([
      { name: 'Sin código', reason: 'no_code' },
      { name: 'Con acento', reason: 'invalid_code' }
    ])
  })

  it('ignora copias en cero, negativas o no numéricas', () => {
    const plan = planLabels([
      { product: product(), copies: 0 },
      { product: product(), copies: -4 },
      { product: product(), copies: Number.NaN },
      { product: product(), copies: 1.8 }
    ])
    expect(plan.items).toHaveLength(1)
  })

  it('recorta al tope por impresión', () => {
    const plan = planLabels([
      { product: product(), copies: MAX_LABELS_PER_PRINT - 1 },
      { product: product({ id: 'p2' }), copies: 5 }
    ])
    expect(plan.items).toHaveLength(MAX_LABELS_PER_PRINT)
    expect(plan.truncated).toBe(true)
  })

  it('sin precio no inventa uno y normaliza la moneda', () => {
    const [item] = planLabels([{ product: product({ sale_price: null, currency: 'usd' }), copies: 1 }]).items
    expect(item!.price).toBeNull()
    expect(item!.currency).toBe('USD')
  })
})

describe('buildLabelSheetHtml', () => {
  it('escapa nombre y código', () => {
    const { items } = planLabels([{ product: product({ name: XSS, barcode: null, sku: '"><b>x' }), copies: 1 }])
    const html = buildLabelSheetHtml(items, { format: 'letter-3x10' })
    expect(html).not.toContain(XSS)
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).toContain('&quot;&gt;&lt;b&gt;x')
  })

  it('reparte las etiquetas en hojas según el formato', () => {
    const { items } = planLabels([{ product: product(), copies: 31 }])
    const html = buildLabelSheetHtml(items, { format: 'letter-3x10' })
    expect(html.match(/<section class="sheet">/g)).toHaveLength(2)
    expect(html.match(/<div class="label">/g)).toHaveLength(31)
    expect(html).toContain('size: letter')
  })

  it('en rollo térmico imprime una etiqueta por página', () => {
    const { items } = planLabels([{ product: product(), copies: 3 }])
    const html = buildLabelSheetHtml(items, { format: 'thermal-50x25' })
    expect(html.match(/<section class="sheet">/g)).toHaveLength(3)
    expect(html).toContain('size: 50mm 25mm')
  })

  it('muestra u oculta nombre y precio', () => {
    const { items } = planLabels([{ product: product(), copies: 1 }])
    const full = buildLabelSheetHtml(items, { format: 'a4-3x8' })
    expect(full).toContain('class="name"')
    expect(full).toMatch(/class="price">\$129\.50/)
    const bare = buildLabelSheetHtml(items, { format: 'a4-3x8', showName: false, showPrice: false })
    expect(bare).not.toContain('class="name"')
    expect(bare).not.toContain('class="price"')
    expect(bare).toContain('<svg')
  })

  it('un formato desconocido usa el predeterminado', () => {
    expect(getLabelFormat('otro').id).toBe(LABEL_FORMATS[0]!.id)
  })
})
