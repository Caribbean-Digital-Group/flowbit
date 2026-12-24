import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DATA_EXPORT_ENTITIES, DATA_EXPORT_EXCLUDED } from '../../app/utils/dataExport'

/**
 * La exportación promete «todos los datos de la empresa». Esta prueba recorre las
 * migraciones y obliga a que cada tabla de `public` esté en `DATA_EXPORT_ENTITIES`
 * o en `DATA_EXPORT_EXCLUDED` con su motivo. Así un módulo nuevo no se queda fuera
 * del ZIP sin que nadie lo decida.
 */

const MIGRATIONS_DIR = join(__dirname, '../../supabase/migrations')

interface TableInfo {
  hasCompanyId: boolean
  migration: string
}

const IDENT = String.raw`(?:public\.)?"?(\w+)"?`

/** Avanza desde `start` (justo después de un `(`) hasta su `)` de cierre. */
const matchingParen = (sql: string, start: number): number => {
  let depth = 1
  let i = start
  while (depth > 0 && i < sql.length) {
    if (sql[i] === '(') depth++
    else if (sql[i] === ')') depth--
    i++
  }
  return i
}

/** Tablas de `public` que deja la cadena de migraciones, en orden cronológico. */
const collectTablesFromMigrations = (files: { name: string; sql: string }[]): Map<string, TableInfo> => {
  const tables = new Map<string, TableInfo>()
  for (const file of files) {
    const sql = file.sql.replace(/--[^\n]*/g, '')

    const createRe = new RegExp(String.raw`create\s+table\s+(?:if\s+not\s+exists\s+)?${IDENT}\s*\(`, 'gi')
    for (let m = createRe.exec(sql); m; m = createRe.exec(sql)) {
      const name = m[1]!
      const body = sql.slice(createRe.lastIndex, matchingParen(sql, createRe.lastIndex))
      const previous = tables.get(name)
      tables.set(name, {
        hasCompanyId: (previous?.hasCompanyId ?? false) || /\bcompany_id\b/i.test(body),
        migration: previous?.migration ?? file.name
      })
    }

    const addCompanyRe = new RegExp(
      String.raw`alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?${IDENT}[^;]*?add\s+column\s+(?:if\s+not\s+exists\s+)?company_id\b`,
      'gi'
    )
    for (const m of sql.matchAll(addCompanyRe)) {
      const table = tables.get(m[1]!)
      if (table) table.hasCompanyId = true
    }

    const renameRe = new RegExp(String.raw`alter\s+table\s+(?:if\s+exists\s+)?${IDENT}\s+rename\s+to\s+"?(\w+)"?`, 'gi')
    for (const m of sql.matchAll(renameRe)) {
      const table = tables.get(m[1]!)
      if (table) {
        tables.delete(m[1]!)
        tables.set(m[2]!, table)
      }
    }

    const dropRe = new RegExp(String.raw`drop\s+table\s+(?:if\s+exists\s+)?${IDENT}`, 'gi')
    for (const m of sql.matchAll(dropRe)) tables.delete(m[1]!)
  }
  return tables
}

const readMigrations = () =>
  readdirSync(MIGRATIONS_DIR)
    .filter(name => name.endsWith('.sql'))
    .sort()
    .map(name => ({ name, sql: readFileSync(join(MIGRATIONS_DIR, name), 'utf8') }))

describe('collectTablesFromMigrations', () => {
  it('sigue altas, columnas agregadas, renombres y bajas', () => {
    const tables = collectTablesFromMigrations([
      { name: '1.sql', sql: 'CREATE TABLE IF NOT EXISTS public.a (id uuid, company_id uuid REFERENCES public.company(id));\nCREATE TABLE public.b (id uuid); -- company_id en comentario no cuenta' },
      { name: '2.sql', sql: 'ALTER TABLE public.b ADD COLUMN IF NOT EXISTS company_id uuid;\nALTER TABLE public.a RENAME TO c;\nCREATE TABLE "d" (id uuid);\nDROP TABLE IF EXISTS public.d;' }
    ])
    expect([...tables.keys()].sort()).toEqual(['b', 'c'])
    expect(tables.get('b')?.hasCompanyId).toBe(true)
    expect(tables.get('c')?.hasCompanyId).toBe(true)
  })
})

describe('cobertura de la exportación de datos', () => {
  const tables = collectTablesFromMigrations(readMigrations())
  const exported = new Set(DATA_EXPORT_ENTITIES.map(entity => entity.source))
  const excluded = new Set(Object.keys(DATA_EXPORT_EXCLUDED))

  it('encuentra las tablas de las migraciones', () => {
    expect(tables.size).toBeGreaterThan(50)
    expect(tables.get('order')?.hasCompanyId).toBe(true)
  })

  it('cada tabla de public se exporta o tiene un motivo para no exportarse', () => {
    const unclassified = [...tables.entries()]
      .filter(([name]) => !exported.has(name) && !excluded.has(name))
      .map(([name, info]) => `${name} (${info.migration})`)
    expect(
      unclassified,
      'Tablas sin clasificar: agrégalas a DATA_EXPORT_ENTITIES o a DATA_EXPORT_EXCLUDED con su motivo (app/utils/dataExport.ts).'
    ).toEqual([])
  })

  it('las tablas que se exportan por company_id tienen esa columna', () => {
    const withoutCompany = DATA_EXPORT_ENTITIES
      .filter(entity => (entity.strategy ?? 'company') === 'company' && tables.has(entity.source))
      .filter(entity => !tables.get(entity.source)!.hasCompanyId)
      .map(entity => entity.source)
    expect(withoutCompany, 'Estas tablas no tienen company_id: usa otra estrategia o exclúyelas.').toEqual([])
  })

  it('ninguna tabla está exportada y excluida a la vez', () => {
    expect([...excluded].filter(name => exported.has(name))).toEqual([])
  })

  it('la lista de exclusiones no tiene tablas que ya no existen', () => {
    expect([...excluded].filter(name => !tables.has(name))).toEqual([])
  })

  it('cada exclusión explica su motivo', () => {
    const withoutReason = Object.entries(DATA_EXPORT_EXCLUDED)
      .filter(([, exclusion]) => exclusion.reason.trim().length < 15)
      .map(([name]) => name)
    expect(withoutReason).toEqual([])
  })

  it('los secretos nunca entran al ZIP', () => {
    const secrets = Object.entries(DATA_EXPORT_EXCLUDED)
      .filter(([, exclusion]) => exclusion.kind === 'secret')
      .map(([name]) => name)
    expect(secrets).toEqual(expect.arrayContaining(['hr_kiosk', 'hr_kiosk_pin', 'notification_smtp_secret']))
  })
})
