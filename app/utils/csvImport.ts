/**
 * Importación masiva CSV: parseo y validación puros (sin Supabase).
 * Documentado en docs/csv-import.md.
 */

import {
  addToMatchIndex,
  buildMatchIndex,
  describeMatchReasons,
  findSimilarPartners,
  type PartnerMatchSource
} from './partnerDuplicates'
import { isValidEmail } from './notifications'

export type ProductImportType = 'product' | 'service' | 'others'

export interface ProductImportRow {
  name: string
  sku: string | null
  product_type: ProductImportType
  sale_price: number
  cost_price: number
  currency: string
  stock_quantity: number
  description: string | null
}

export interface RowError {
  /** Número de fila tal como la ve el usuario en su hoja (la cabecera es la 1). */
  line: number
  message: string
}

export interface ImportValidation<T> {
  valid: { line: number; data: T }[]
  errors: RowError[]
}

/** Parsea CSV (RFC 4180): comillas, comillas escapadas, saltos de línea dentro de campos y BOM. */
export function parseCsv(text: string, delimiter?: string): string[][] {
  const src = text.replace(/^﻿/, '')
  const sep = delimiter ?? detectDelimiter(src)
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++ } else inQuotes = false
      } else field += ch
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === sep) {
      row.push(field); field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(field); field = ''
      rows.push(row); row = []
    } else field += ch
  }
  if (field !== '' || row.length > 0) { row.push(field); rows.push(row) }

  return rows.filter(r => r.some(c => c.trim() !== ''))
}

/** Excel en español exporta con `;`; se detecta por la primera línea. */
export function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/, 1)[0] ?? ''
  const counts = [',', ';', '\t'].map(d => ({ d, n: first.split(d).length - 1 }))
  counts.sort((a, b) => b.n - a.n)
  return counts[0]!.n > 0 ? counts[0]!.d : ','
}

function normalizeHeader(h: string): string {
  return h.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase().replace(/[\s-]+/g, '_')
}

const PRODUCT_HEADERS: Record<string, keyof ProductImportRow> = {
  name: 'name', nombre: 'name', producto: 'name',
  sku: 'sku', codigo: 'sku',
  product_type: 'product_type', tipo: 'product_type',
  sale_price: 'sale_price', precio: 'sale_price', precio_venta: 'sale_price',
  cost_price: 'cost_price', costo: 'cost_price',
  currency: 'currency', moneda: 'currency',
  stock_quantity: 'stock_quantity', stock: 'stock_quantity', existencia: 'stock_quantity',
  description: 'description', descripcion: 'description'
}

const TYPE_ALIASES: Record<string, ProductImportType> = {
  product: 'product', producto: 'product',
  service: 'service', servicio: 'service',
  others: 'others', other: 'others', otro: 'others', otros: 'others'
}

/** Acepta "1,234.50", "1234,5" y "$ 99". Devuelve null si no es un número. */
export function parseNumber(raw: string): number | null {
  const s = raw.replace(/[$\s]/g, '')
  if (s === '') return null
  const normalized = s.includes(',') && !s.includes('.')
    ? s.replace(',', '.')
    : s.replace(/,/g, '')
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null
  return Number(normalized)
}

export const PRODUCT_CSV_TEMPLATE
  = 'nombre,sku,tipo,precio,costo,moneda,stock,descripcion\nCamiseta azul,CAM-001,producto,199.90,90,MXN,25,Camiseta de algodón\n'

/** Valida filas de producto. `existingSkus` evita duplicar SKU ya registrados. */
export function validateProductRows(
  rows: string[][],
  existingSkus: Iterable<string> = []
): ImportValidation<ProductImportRow> & { missingColumns: string[] } {
  const result: ImportValidation<ProductImportRow> & { missingColumns: string[] } = {
    valid: [], errors: [], missingColumns: []
  }
  const [header, ...body] = rows
  if (!header) return { ...result, missingColumns: ['name'] }

  const index = new Map<keyof ProductImportRow, number>()
  header.forEach((h, i) => {
    const key = PRODUCT_HEADERS[normalizeHeader(h)]
    if (key && !index.has(key)) index.set(key, i)
  })
  if (!index.has('name')) return { ...result, missingColumns: ['nombre'] }

  const seen = new Set([...existingSkus].map(s => s.trim().toLowerCase()))
  const cell = (r: string[], k: keyof ProductImportRow) => (r[index.get(k) ?? -1] ?? '').trim()

  body.forEach((r, i) => {
    const line = i + 2
    const problems: string[] = []

    const name = cell(r, 'name')
    if (!name) problems.push('El nombre es obligatorio')

    const sku = cell(r, 'sku')
    if (sku) {
      if (seen.has(sku.toLowerCase())) problems.push(`El SKU «${sku}» está repetido o ya existe`)
    }

    const typeRaw = cell(r, 'product_type')
    const type = typeRaw ? TYPE_ALIASES[normalizeHeader(typeRaw)] : 'product'
    if (!type) problems.push(`Tipo «${typeRaw}» no válido (usa producto, servicio u otro)`)

    const num = (k: 'sale_price' | 'cost_price' | 'stock_quantity', label: string): number => {
      const raw = cell(r, k)
      if (raw === '') return 0
      const n = parseNumber(raw)
      if (n === null || n < 0) { problems.push(`${label} «${raw}» no es un número válido`); return 0 }
      return n
    }
    const sale_price = num('sale_price', 'Precio')
    const cost_price = num('cost_price', 'Costo')
    const stock_quantity = num('stock_quantity', 'Stock')

    const currency = (cell(r, 'currency') || 'MXN').toUpperCase()
    if (!/^[A-Z]{3}$/.test(currency)) problems.push(`Moneda «${currency}» no válida (3 letras, ej. MXN)`)

    if (problems.length) {
      result.errors.push({ line, message: problems.join('; ') })
      return
    }
    if (sku) seen.add(sku.toLowerCase())
    result.valid.push({
      line,
      data: {
        name, sku: sku || null, product_type: type!, sale_price, cost_price, currency,
        stock_quantity, description: cell(r, 'description') || null
      }
    })
  })

  return result
}

// ── Contactos (TRY-153) ──────────────────────────────────────────────────────

export type PartnerImportType = 'person' | 'company'

/** Mismos campos que acepta `create_partner_for_company`. */
export interface PartnerImportRow {
  name: string
  display_name: string | null
  company_type: PartnerImportType
  email: string | null
  phone: string | null
  mobile: string | null
  vat: string | null
  website: string | null
  street: string | null
  street2: string | null
  city: string | null
  state: string | null
  zip: string | null
  country_code: string | null
  credit_limit: number
  comment: string | null
}

export interface PartnerImportItem {
  line: number
  data: PartnerImportRow
  /** Por qué parece repetida, o `null`. Solo avisa: quien importa decide si la omite. */
  duplicate: string | null
}

export interface PartnerImportValidation {
  valid: PartnerImportItem[]
  errors: RowError[]
  missingColumns: string[]
}

const PARTNER_HEADERS: Record<string, keyof PartnerImportRow> = {
  name: 'name', nombre: 'name', cliente: 'name', contacto: 'name', razon_social: 'name',
  display_name: 'display_name', nombre_comercial: 'display_name', alias: 'display_name',
  company_type: 'company_type', tipo: 'company_type',
  email: 'email', correo: 'email', correo_electronico: 'email',
  phone: 'phone', telefono: 'phone',
  mobile: 'mobile', movil: 'mobile', celular: 'mobile',
  vat: 'vat', rfc: 'vat', nit: 'vat', rut: 'vat',
  website: 'website', sitio_web: 'website',
  street: 'street', calle: 'street', direccion: 'street',
  street2: 'street2', calle_2: 'street2', colonia: 'street2',
  city: 'city', ciudad: 'city',
  state: 'state', estado: 'state',
  zip: 'zip', cp: 'zip', codigo_postal: 'zip',
  country_code: 'country_code', pais: 'country_code',
  credit_limit: 'credit_limit', limite_credito: 'credit_limit', limite_de_credito: 'credit_limit',
  comment: 'comment', notas: 'comment', comentarios: 'comment'
}

const PARTNER_TYPE_ALIASES: Record<string, PartnerImportType> = {
  person: 'person', persona: 'person', persona_fisica: 'person',
  company: 'company', empresa: 'company', persona_moral: 'company'
}

/** Largo de las columnas de `partner`: sin esto la fila fallaría al guardar, sin explicar por qué. */
const PARTNER_MAX_LENGTHS: readonly [Exclude<keyof PartnerImportRow, 'credit_limit' | 'company_type'>, string, number][] = [
  ['name', 'Nombre', 255], ['display_name', 'Nombre comercial', 255],
  ['phone', 'Teléfono', 50], ['mobile', 'Móvil', 50], ['vat', 'RFC', 50], ['website', 'Sitio web', 255],
  ['street', 'Calle', 255], ['street2', 'Colonia', 255], ['city', 'Ciudad', 100], ['state', 'Estado', 100],
  ['zip', 'Código postal', 20]
]

export const PARTNER_CSV_TEMPLATE
  = 'nombre,nombre_comercial,tipo,correo,telefono,movil,rfc,calle,colonia,ciudad,estado,cp,pais,limite_credito,notas\n'
    + 'Café del Sol SA de CV,Café del Sol,empresa,compras@example.com,55 1234 5678,,CSO010101AB1,Av. Reforma 100,Juárez,Ciudad de México,CDMX,06600,MX,5000,Entregar por la mañana\n'

/**
 * Valida filas de contacto y marca las que se parecen a un contacto existente o
 * a una fila anterior del archivo, con el criterio de `partnerDuplicates.ts`.
 */
export function validatePartnerRows(
  rows: string[][],
  existing: readonly PartnerMatchSource[] = []
): PartnerImportValidation {
  const result: PartnerImportValidation = { valid: [], errors: [], missingColumns: [] }
  const [header, ...body] = rows
  const index = new Map<keyof PartnerImportRow, number>()
  header?.forEach((h, i) => {
    const key = PARTNER_HEADERS[normalizeHeader(h)]
    if (key && !index.has(key)) index.set(key, i)
  })
  if (!index.has('name')) return { ...result, missingColumns: ['nombre'] }

  const known = buildMatchIndex(existing)
  const previous = buildMatchIndex<PartnerImportRow & { line: number }>([])

  body.forEach((r, i) => {
    const line = i + 2
    const problems: string[] = []
    const cell = (k: keyof PartnerImportRow): string | null => (r[index.get(k) ?? -1] ?? '').trim() || null

    const name = cell('name')
    if (!name) problems.push('El nombre es obligatorio')

    const typeRaw = cell('company_type')
    const type = typeRaw ? PARTNER_TYPE_ALIASES[normalizeHeader(typeRaw)] : 'person'
    if (!type) problems.push(`Tipo «${typeRaw}» no válido (usa persona o empresa)`)

    const email = cell('email')
    if (email && !isValidEmail(email)) problems.push(`Correo «${email}» no válido`)

    const country = cell('country_code')?.toUpperCase() ?? null
    if (country && !/^[A-Z]{2}$/.test(country)) problems.push(`País «${country}» no válido (2 letras, ej. MX)`)

    for (const [key, label, max] of PARTNER_MAX_LENGTHS) {
      if ((cell(key)?.length ?? 0) > max) problems.push(`${label} admite hasta ${max} caracteres`)
    }

    const creditRaw = cell('credit_limit')
    const credit = creditRaw ? parseNumber(creditRaw) : 0
    if (credit === null || credit < 0) problems.push(`Límite de crédito «${creditRaw}» no es un número válido`)

    if (!name || !type || credit === null || problems.length) {
      result.errors.push({ line, message: problems.join('; ') })
      return
    }

    const data: PartnerImportRow = {
      name,
      display_name: cell('display_name'),
      company_type: type,
      email,
      phone: cell('phone'),
      mobile: cell('mobile'),
      vat: cell('vat')?.toUpperCase() ?? null,
      website: cell('website'),
      street: cell('street'),
      street2: cell('street2'),
      city: cell('city'),
      state: cell('state'),
      zip: cell('zip'),
      country_code: country,
      credit_limit: credit,
      comment: cell('comment')
    }

    // Sin columna «tipo» no se sabe si es persona o empresa: se compara contra ambas.
    const draft = typeRaw ? data : { ...data, company_type: undefined }
    const [match] = findSimilarPartners(known, draft, 1)
    const [repeated] = match ? [] : findSimilarPartners(previous, draft, 1)
    const duplicate = match
      ? `se parece a «${match.partner.name}» (${describeMatchReasons(match.reasons)})`
      : repeated
        ? `repite la fila ${repeated.partner.line} (${describeMatchReasons(repeated.reasons)})`
        : null

    addToMatchIndex(previous, { ...data, line })
    result.valid.push({ line, data, duplicate })
  })

  return result
}
