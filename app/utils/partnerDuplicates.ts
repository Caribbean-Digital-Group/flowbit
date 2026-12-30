/**
 * Contactos duplicados (TRY-123): detección pura sobre el listado de la empresa
 * y lectura de la vista previa del RPC `preview_partner_merge`.
 *
 * La detección solo propone: quién se fusiona con quién lo decide una persona.
 * La fusión la hace la base (`merge_partner`). Ver docs/partner-merge.md.
 */
import type { Json, Tables } from '../../types/database.types'

export type DuplicateCandidate = Pick<
  Tables<'partner'>,
  'id' | 'name' | 'display_name' | 'email' | 'phone' | 'mobile' | 'vat' | 'company_type' | 'user_id' | 'active' | 'created_at'
>

export type DuplicateReason = 'email' | 'vat' | 'phone' | 'name'

export const DUPLICATE_REASON_LABELS: Record<DuplicateReason, string> = {
  email: 'Mismo correo',
  vat: 'Mismo RFC',
  phone: 'Mismo teléfono',
  name: 'Mismo nombre'
}

const REASON_ORDER: readonly DuplicateReason[] = ['email', 'vat', 'phone', 'name']

export interface DuplicateGroup<T extends DuplicateCandidate = DuplicateCandidate> {
  /** Estable entre recargas: los ids del grupo en orden. */
  key: string
  reasons: DuplicateReason[]
  /** El primero es el sugerido para conservar. */
  partners: T[]
}

/** RFC genéricos del SAT (público en general y extranjeros): los comparten muchos clientes. */
const GENERIC_VATS = new Set(['XAXX010101000', 'XEXX010101000'])

/** Formas legales al final del nombre: «Café Sol SA de CV» y «Café Sol» son el mismo negocio. */
const LEGAL_SUFFIX = / (s ?a ?p ?i ?de ?c ?v|s ?a ?b ?de ?c ?v|s ?a ?de ?c ?v|s ?de ?r ?l ?de ?c ?v|s ?de ?r ?l|s ?a ?s|s ?a|s ?c|a ?c)$/

export const normalizeName = (value: string | null | undefined): string => {
  const base = (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return base.replace(LEGAL_SUFFIX, '').trim()
}

export const normalizeEmail = (value: string | null | undefined): string => (value ?? '').trim().toLowerCase()

export const normalizeVat = (value: string | null | undefined): string => {
  const vat = (value ?? '').toUpperCase().replace(/[^A-Z0-9Ñ&]/g, '')
  return vat.length < 8 || GENERIC_VATS.has(vat) ? '' : vat
}

/** Últimos 10 dígitos: «+52 55 1234 5678» y «5512345678» son el mismo número. */
export const normalizePhone = (value: string | null | undefined): string => {
  const digits = (value ?? '').replace(/\D/g, '')
  return digits.length < 10 ? '' : digits.slice(-10)
}

type MatchFields = Partial<Pick<DuplicateCandidate, 'name' | 'email' | 'phone' | 'mobile' | 'vat' | 'company_type'>>

/** Llaves con las que un contacto puede coincidir con otro. */
const matchKeys = (partner: MatchFields, kind: string = partner.company_type ?? 'person'): [DuplicateReason, string][] => {
  const keys: [DuplicateReason, string][] = []
  const email = normalizeEmail(partner.email)
  if (email) keys.push(['email', email])
  // Una persona suele llevar el RFC y el teléfono de la empresa donde trabaja:
  // esas coincidencias solo cuentan entre contactos del mismo tipo.
  const vat = normalizeVat(partner.vat)
  if (vat) keys.push(['vat', `${kind}:${vat}`])
  for (const phone of new Set([normalizePhone(partner.phone), normalizePhone(partner.mobile)])) {
    if (phone) keys.push(['phone', `${kind}:${phone}`])
  }
  const name = normalizeName(partner.name)
  if (name) keys.push(['name', name])
  return keys
}

/** Cuántos datos trae la ficha: sirve para sugerir cuál conservar. */
const completeness = (p: DuplicateCandidate): number =>
  [p.email, p.vat, p.phone, p.mobile].filter(value => value?.trim()).length

/** Primero con cuenta (no se puede retirar), luego el más completo y el más antiguo. */
const compareKeeper = (a: DuplicateCandidate, b: DuplicateCandidate): number =>
  Number(!!b.user_id) - Number(!!a.user_id)
  || completeness(b) - completeness(a)
  || (a.created_at ?? '').localeCompare(b.created_at ?? '')
  || a.id.localeCompare(b.id)

/**
 * Agrupa los contactos activos que comparten correo, RFC, teléfono o nombre.
 * Las coincidencias se encadenan: si A coincide con B y B con C, van juntos.
 */
export const findDuplicateGroups = <T extends DuplicateCandidate>(partners: T[]): DuplicateGroup<T>[] => {
  const active = partners.filter(p => p.active !== false)
  const parent = active.map((_, index) => index)
  const find = (index: number): number => {
    let root = index
    while (parent[root] !== root) root = parent[root]!
    parent[index] = root
    return root
  }

  const byKey = new Map<string, number[]>()
  active.forEach((partner, index) => {
    for (const [reason, value] of matchKeys(partner)) {
      const key = `${reason}|${value}`
      const members = byKey.get(key)
      if (members) members.push(index)
      else byKey.set(key, [index])
    }
  })

  for (const members of byKey.values()) {
    for (const index of members.slice(1)) parent[find(index)] = find(members[0]!)
  }

  const reasons = new Map<number, Set<DuplicateReason>>()
  for (const [key, members] of byKey) {
    if (members.length < 2) continue
    const root = find(members[0]!)
    const set = reasons.get(root) ?? new Set<DuplicateReason>()
    set.add(key.slice(0, key.indexOf('|')) as DuplicateReason)
    reasons.set(root, set)
  }

  const groups = new Map<number, T[]>()
  active.forEach((partner, index) => {
    const root = find(index)
    if (!reasons.has(root)) return
    const list = groups.get(root)
    if (list) list.push(partner)
    else groups.set(root, [partner])
  })

  return [...groups.entries()]
    .map(([root, list]) => ({
      key: list.map(p => p.id).sort().join('|'),
      reasons: REASON_ORDER.filter(reason => reasons.get(root)!.has(reason)),
      partners: [...list].sort(compareKeeper)
    }))
    // Primero las coincidencias más seguras (correo, RFC), luego por nombre.
    .sort((a, b) =>
      REASON_ORDER.indexOf(a.reasons[0]!) - REASON_ORDER.indexOf(b.reasons[0]!)
      || a.partners[0]!.name.localeCompare(b.partners[0]!.name, 'es-MX'))
}

// ── Aviso al capturar (TRY-153) ──────────────────────────────────────────────

/** Lo que se está capturando. Sin `company_type` se compara contra personas y empresas. */
export type PartnerDraft = MatchFields

/** Lo mínimo para comparar y nombrar un contacto en el aviso. */
export type PartnerMatchSource = MatchFields & Pick<DuplicateCandidate, 'name'>

export interface PartnerMatch<T extends PartnerMatchSource> {
  partner: T
  reasons: DuplicateReason[]
}

export type PartnerMatchIndex<T extends PartnerMatchSource> = Map<string, T[]>

const indexKey = (reason: DuplicateReason, value: string): string => `${reason}|${value}`

/** Suma un contacto al índice (la importación compara también contra las filas anteriores del archivo). */
export const addToMatchIndex = <T extends PartnerMatchSource>(index: PartnerMatchIndex<T>, partner: T): void => {
  for (const [reason, value] of matchKeys(partner)) {
    const key = indexKey(reason, value)
    const members = index.get(key)
    if (members) members.push(partner)
    else index.set(key, [partner])
  }
}

/** Se arma una vez por listado: después cada búsqueda es inmediata aunque haya miles de contactos. */
export const buildMatchIndex = <T extends PartnerMatchSource>(partners: readonly T[]): PartnerMatchIndex<T> => {
  const index: PartnerMatchIndex<T> = new Map()
  for (const partner of partners) addToMatchIndex(index, partner)
  return index
}

/**
 * Contactos que se parecen al que se está capturando, primero los que coinciden
 * en el dato más seguro. Usa el mismo criterio que «Buscar duplicados».
 */
export const findSimilarPartners = <T extends PartnerMatchSource>(
  index: PartnerMatchIndex<T>,
  draft: PartnerDraft,
  limit = 3
): PartnerMatch<T>[] => {
  const kinds = draft.company_type ? [draft.company_type] : ['person', 'company']
  const found = new Map<T, Set<DuplicateReason>>()
  for (const kind of kinds) {
    for (const [reason, value] of matchKeys(draft, kind)) {
      for (const partner of index.get(indexKey(reason, value)) ?? []) {
        const reasons = found.get(partner) ?? new Set<DuplicateReason>()
        reasons.add(reason)
        found.set(partner, reasons)
      }
    }
  }
  return [...found.entries()]
    .map(([partner, reasons]) => ({ partner, reasons: REASON_ORDER.filter(reason => reasons.has(reason)) }))
    .sort((a, b) =>
      REASON_ORDER.indexOf(a.reasons[0]!) - REASON_ORDER.indexOf(b.reasons[0]!)
      || b.reasons.length - a.reasons.length)
    .slice(0, limit)
}

/** Para ir dentro de una frase: «mismo correo y mismo RFC». */
export const describeMatchReasons = (reasons: readonly DuplicateReason[]): string => {
  const labels = reasons.map((reason) => {
    const label = DUPLICATE_REASON_LABELS[reason]
    return label.charAt(0).toLowerCase() + label.slice(1)
  })
  return labels.length < 2 ? labels.join('') : `${labels.slice(0, -1).join(', ')} y ${labels.at(-1)}`
}

// ── Vista previa de la fusión ────────────────────────────────────────────────

const MOVED_LABELS: readonly [string, string, string][] = [
  ['sales', 'orden de venta', 'órdenes de venta'],
  ['purchases', 'orden de compra', 'órdenes de compra'],
  ['expenses', 'gasto', 'gastos'],
  ['leads', 'lead', 'leads'],
  ['assignments', 'lead, actividad, proyecto o tarea a su cargo', 'leads, actividades, proyectos o tareas a su cargo'],
  ['supplied_products', 'producto que surte', 'productos que surte'],
  ['child_contacts', 'contacto que depende de él', 'contactos que dependen de él']
]

const BLOCKER_MESSAGES: Record<string, string> = {
  same_partner: 'Elige dos contactos distintos.',
  not_a_contact: 'Los dos deben ser contactos activos de esta empresa. Las personas del equipo se administran en «Equipo».',
  source_has_account: 'Este contacto tiene cuenta en Flowbit y no se puede retirar. Hazlo al revés: consérvalo y fusiona el otro en él.',
  source_in_team: 'Este contacto es o fue parte del equipo y no se puede retirar. Hazlo al revés: consérvalo y fusiona el otro en él.',
  source_is_employee: 'Este contacto es un empleado, con asistencias y nómina ligadas. Hazlo al revés: consérvalo y fusiona el otro en él.'
}

/** Mensaje para un motivo del RPC (`blocker` o el `details` del error). */
export const mergeBlockerMessage = (code: string | null | undefined): string | null =>
  code ? BLOCKER_MESSAGES[code] ?? 'Estos contactos no se pueden fusionar.' : null

export interface MergePreview {
  blocker: string | null
  /** Renglones listos para la UI: «3 órdenes de venta». Solo lo que no es cero. */
  moved: string[]
}

const isJsonObject = (value: Json | undefined): value is { [key: string]: Json | undefined } =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Estrecha el JSON de `preview_partner_merge`. `null` si no tiene la forma esperada. */
export const toMergePreview = (raw: Json | null | undefined): MergePreview | null => {
  if (!isJsonObject(raw ?? undefined)) return null
  const { blocker, moved } = raw as { [key: string]: Json | undefined }
  if (!isJsonObject(moved)) return null
  return {
    blocker: mergeBlockerMessage(typeof blocker === 'string' ? blocker : null),
    moved: MOVED_LABELS.flatMap(([key, one, many]) => {
      const count = Number(moved[key] ?? 0)
      return count > 0 ? [`${count} ${count === 1 ? one : many}`] : []
    })
  }
}
