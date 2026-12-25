import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/**
 * Nuxt importa solo lo que exportan `app/utils`, `app/composables` y `app/stores`.
 * Si dos archivos exportan el mismo nombre, usa uno y descarta el otro con un aviso
 * en el build que es fácil no ver. Una página que use ese nombre sin importarlo puede
 * terminar ejecutando otra función (pasó con `addDays` de nómina en TRY-135).
 * Esta prueba falla y dice qué archivos chocan (TRY-144).
 */

const ROOT = join(__dirname, '../..')
const AUTO_IMPORT_DIRS = ['app/utils', 'app/composables', 'app/stores']

/** Archivos que Nuxt escanea: el primer nivel de cada carpeta y el `index.ts` de sus subcarpetas. */
const listAutoImportedFiles = (): string[] =>
  AUTO_IMPORT_DIRS.flatMap((dir) => {
    const base = join(ROOT, dir)
    return readdirSync(base, { withFileTypes: true }).flatMap((entry) => {
      if (entry.isFile()) return /(?<!\.d)\.ts$/.test(entry.name) ? [join(base, entry.name)] : []
      return readdirSync(join(base, entry.name)).filter(name => name === 'index.ts').map(name => join(base, entry.name, name))
    })
  })

const bindingNames = (name: ts.BindingName): string[] =>
  ts.isIdentifier(name)
    ? [name.text]
    : name.elements.flatMap(element => ts.isOmittedExpression(element) ? [] : bindingNames(element.name))

/** Nombres que exporta un archivo, sean valores o tipos (Nuxt importa ambos). Sin repetir sobrecargas. */
const collectExportedNames = (fileName: string, code: string): string[] => {
  const source = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true)
  const names = new Set<string>()
  for (const statement of source.statements) {
    if (ts.isExportDeclaration(statement)) {
      if (!statement.exportClause) {
        throw new Error(`${fileName}: usa exports con nombre en lugar de «export *», para poder revisar los nombres repetidos.`)
      }
      if (ts.isNamespaceExport(statement.exportClause)) names.add(statement.exportClause.name.text)
      else statement.exportClause.elements.forEach(element => names.add(element.name.text))
      continue
    }
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) ?? [] : []
    if (!modifiers.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) continue
    if (modifiers.some(m => m.kind === ts.SyntaxKind.DefaultKeyword)) continue
    if (ts.isVariableStatement(statement)) {
      statement.declarationList.declarations.flatMap(d => bindingNames(d.name)).forEach(name => names.add(name))
    } else if (
      ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isInterfaceDeclaration(statement)
      || ts.isTypeAliasDeclaration(statement) || ts.isEnumDeclaration(statement)
    ) {
      if (statement.name) names.add(statement.name.text)
    }
  }
  names.delete('default')
  return [...names]
}

/** «nombre: archivo A, archivo B» por cada nombre exportado en más de un archivo. */
const findDuplicateExports = (files: { name: string; code: string }[]): string[] => {
  const owners = new Map<string, string[]>()
  for (const file of files) {
    for (const name of collectExportedNames(file.name, file.code)) {
      owners.set(name, [...(owners.get(name) ?? []), file.name])
    }
  }
  return [...owners].filter(([, names]) => names.length > 1).map(([name, names]) => `${name}: ${names.join(', ')}`).sort()
}

describe('auto-imports de Nuxt', () => {
  it('ningún nombre se exporta en dos archivos con auto-import', () => {
    const files = listAutoImportedFiles().map(path => ({
      name: relative(ROOT, path).replaceAll('\\', '/'),
      code: readFileSync(path, 'utf8')
    }))
    expect(files.length).toBeGreaterThan(100)
    expect(
      findDuplicateExports(files),
      'Dos archivos exportan el mismo nombre y Nuxt solo usa uno. Renombra uno de los dos, o quita el «export» si solo se usa en su archivo.'
    ).toEqual([])
  })

  it('detecta duplicados entre funciones, constantes, tipos y re-exports', () => {
    expect(findDuplicateExports([
      { name: 'a.ts', code: 'export const addDays = () => 1; export interface Row { id: string }; const local = 1' },
      { name: 'b.ts', code: 'export function addDays() {}; const local = 2; export type Other = string' },
      { name: 'c.ts', code: 'type R = number; export type { R as Row }; export const { x, y: z } = { x: 1, y: 2 }' },
      { name: 'd.ts', code: 'export class z {}' }
    ])).toEqual(['Row: a.ts, c.ts', 'addDays: a.ts, b.ts', 'z: c.ts, d.ts'])
  })

  it('no confunde sobrecargas, exports por defecto ni nombres internos', () => {
    expect(findDuplicateExports([
      { name: 'a.ts', code: 'export function f(a: string): void; export function f(a: number): void; export function f() {}; export default 1' },
      { name: 'b.ts', code: 'const f = 1; export default f; export const text = "export const f"' }
    ])).toEqual([])
  })
})
