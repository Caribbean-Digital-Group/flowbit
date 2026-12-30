// Aprendizaje en Valle Bit: lecciones por lugar, insignias y el reto de Bit.
//
// Las lecciones no se escriben aquí: se derivan del manual
// (`app/utils/manual/articles.ts`). Cada guía pertenece a un lugar del mapa
// según su módulo, así que una guía nueva aparece sola como lección.
// Funciones puras, probadas en `tests/utils/valleLearning.test.ts`.
import type { DocArticle } from '../manual/types'
import type { AvatarConfig } from './avatar'
import { VALLE_LOCATIONS } from './locations'
import type { LocationId } from './types'

// ── Qué guía va en qué lugar ─────────────────────────────────────────────────

/** Lugar de cada módulo del manual. */
const MODULE_LOCATIONS: Record<string, LocationId> = {
  core: 'plaza',
  partners: 'mercado',
  orders: 'mercado',
  crm: 'oficina',
  products: 'almacen',
  warehouses: 'almacen',
  pickings: 'almacen',
  projects: 'taller',
  tasks: 'taller',
  approvals: 'ayuntamiento',
  employees: 'gremio',
  hr: 'gremio',
  team: 'gremio',
  payroll: 'tesoreria',
  storefront: 'tienda',
  pos: 'tienda',
  website: 'tienda'
}

/** Guías que van a un lugar distinto al de su módulo. */
const ARTICLE_LOCATIONS: Record<string, LocationId> = {
  // Finanzas vive en el Banco, aunque en el manual esté junto a las ventas.
  'payment-methods-list': 'banco',
  'payment-methods-detail': 'banco',
  'sales-report': 'banco',
  'sales-targets': 'banco',
  'expenses-list': 'banco',
  'expenses-create': 'banco',
  'expense-categories-list': 'banco',
  'profit-loss-report': 'banco',
  'receivables-aging': 'banco',
  'cash-flow-forecast': 'banco',
  agenda: 'tablon',
  profile: 'casa',
  settings: 'casa',
  companies: 'casa'
}

/** Lugar del mapa donde se aprende una guía. Un módulo desconocido va a la Plaza. */
export const locationForArticle = (article: Pick<DocArticle, 'id' | 'module'>): LocationId =>
  ARTICLE_LOCATIONS[article.id] ?? MODULE_LOCATIONS[article.module] ?? 'plaza'

export interface Lesson {
  id: string
  title: string
  /** Frase corta para la lista. */
  blurb: string
  article: DocArticle
}

const LEVEL_ORDER: Record<string, number> = { basico: 0, intermedio: 1, avanzado: 2 }

/** Lecciones de cada lugar, de la más básica a la más avanzada y en el orden del manual. */
export const buildLessons = (articles: DocArticle[]): Record<LocationId, Lesson[]> => {
  const byLocation = Object.fromEntries(VALLE_LOCATIONS.map(location => [location.id, [] as Lesson[]])) as Record<LocationId, Lesson[]>
  articles.forEach(article => {
    byLocation[locationForArticle(article)].push({
      id: article.id,
      title: article.title,
      blurb: article.summary ?? article.description,
      article
    })
  })
  for (const lessons of Object.values(byLocation)) {
    // `sort` es estable: dentro del mismo nivel se conserva el orden del manual.
    lessons.sort((a, b) => (LEVEL_ORDER[a.article.level ?? 'basico'] ?? 0) - (LEVEL_ORDER[b.article.level ?? 'basico'] ?? 0))
  }
  return byLocation
}

// ── Insignias ────────────────────────────────────────────────────────────────

export type BadgeTier = 'none' | 'bronze' | 'silver' | 'gold'

export const BADGE_TIERS: Record<Exclude<BadgeTier, 'none'>, { emoji: string; label: string; title: string }> = {
  bronze: { emoji: '🥉', label: 'Bronce', title: 'Visitante' },
  silver: { emoji: '🥈', label: 'Plata', title: 'Conocedor' },
  gold: { emoji: '🥇', label: 'Oro', title: 'Maestro' }
}

/**
 * Lecciones necesarias para cada insignia de un lugar: bronce con la primera
 * cuarta parte, plata con el 60 % y oro con todas. Con pocas lecciones los
 * niveles pueden coincidir (una sola lección da oro de inmediato).
 */
export const badgeThresholds = (total: number): { bronze: number; silver: number; gold: number } => {
  const gold = Math.max(1, total)
  const silver = Math.min(gold, Math.max(1, Math.ceil(gold * 0.6)))
  const bronze = Math.min(silver, Math.max(1, Math.ceil(gold * 0.25)))
  return { bronze, silver, gold }
}

export const tierFor = (done: number, total: number): BadgeTier => {
  if (total <= 0 || done <= 0) return 'none'
  const thresholds = badgeThresholds(total)
  if (done >= thresholds.gold) return 'gold'
  if (done >= thresholds.silver) return 'silver'
  if (done >= thresholds.bronze) return 'bronze'
  return 'none'
}

export interface LocationLearning {
  location: LocationId
  total: number
  done: number
  /** Avance de 0 a 1. */
  ratio: number
  tier: BadgeTier
  /** Siguiente insignia y cuántas lecciones faltan; `null` si ya tiene oro o no hay lecciones. */
  nextTier: Exclude<BadgeTier, 'none'> | null
  toNext: number
  /** Primera lección pendiente. */
  next: Lesson | null
}

export const locationLearning = (location: LocationId, lessons: Lesson[], completed: ReadonlySet<string>): LocationLearning => {
  const total = lessons.length
  const done = lessons.filter(lesson => completed.has(lesson.id)).length
  const tier = tierFor(done, total)
  const thresholds = badgeThresholds(total)
  const nextTier = total === 0 || tier === 'gold'
    ? null
    : done < thresholds.bronze ? 'bronze' : done < thresholds.silver ? 'silver' : 'gold'
  return {
    location,
    total,
    done,
    ratio: total ? done / total : 0,
    tier,
    nextTier,
    toNext: nextTier ? thresholds[nextTier] - done : 0,
    next: lessons.find(lesson => !completed.has(lesson.id)) ?? null
  }
}

export const buildLearning = (
  lessonsByLocation: Record<LocationId, Lesson[]>,
  completed: ReadonlySet<string>
): Record<LocationId, LocationLearning> =>
  Object.fromEntries(VALLE_LOCATIONS.map(({ id }) => [id, locationLearning(id, lessonsByLocation[id], completed)])) as Record<LocationId, LocationLearning>

export interface LearningTotals {
  lessons: number
  done: number
  bronze: number
  silver: number
  gold: number
  /** Insignias ganadas (cada lugar aporta la más alta que tenga). */
  badges: number
  /** Oro en todos los lugares con lecciones: «Sabio del valle». */
  isMaster: boolean
}

export const learningTotals = (learning: Record<LocationId, LocationLearning>): LearningTotals => {
  const places = Object.values(learning).filter(place => place.total > 0)
  const count = (tier: BadgeTier) => places.filter(place => place.tier === tier).length
  const gold = count('gold')
  return {
    lessons: places.reduce((sum, place) => sum + place.total, 0),
    done: places.reduce((sum, place) => sum + place.done, 0),
    bronze: count('bronze'),
    silver: count('silver'),
    gold,
    badges: places.filter(place => place.tier !== 'none').length,
    isMaster: places.length > 0 && gold === places.length
  }
}

export const MASTER_BADGE = { emoji: '🦉', title: 'Sabio del valle', description: 'Consigue la insignia de oro en todos los lugares.' }

/** «Maestro · Mercado» para avisos y listas. */
export const badgeName = (tier: Exclude<BadgeTier, 'none'>, locationName: string): string =>
  `${BADGE_TIERS[tier].title} · ${locationName}`

/** Insignia que se acaba de ganar al pasar de un nivel a otro, si la hay. */
export const earnedTier = (before: BadgeTier, after: BadgeTier): Exclude<BadgeTier, 'none'> | null => {
  const order: BadgeTier[] = ['none', 'bronze', 'silver', 'gold']
  return after !== 'none' && order.indexOf(after) > order.indexOf(before) ? after : null
}

// ── El reto de Bit ───────────────────────────────────────────────────────────

export interface ChallengeOption {
  text: string
  correct: boolean
}

export interface Challenge {
  question: string
  options: ChallengeOption[]
  /** Lo que Bit explica al acertar o fallar. */
  explanation: string
}

const hashSeed = (text: string): number => {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** Generador determinista: la misma lección y el mismo intento dan la misma pregunta. */
const seededRandom = (seed: number): (() => number) => {
  let state = seed || 1
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const shuffled = <T>(items: T[], random: () => number): T[] => {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j] as T, copy[i] as T]
  }
  return copy
}

const DISTRACTORS = 2

/**
 * Pregunta sobre una guía, armada con su propio contenido: se muestra un consejo
 * o una respuesta real de la guía entre otros tomados de guías de otros lugares.
 * Cada intento cambia la pregunta. Devuelve `null` si no hay material suficiente.
 */
export const buildChallenge = (article: DocArticle, articles: DocArticle[], attempt = 0): Challenge | null => {
  const random = seededRandom(hashSeed(`${article.id}#${attempt}`))
  const home = locationForArticle(article)
  // Los distractores salen de otros lugares para que no puedan ser también ciertos aquí.
  const others = articles.filter(other => other.id !== article.id && locationForArticle(other) !== home)

  const faqs = article.faqs ?? []
  const useFaq = faqs.length > 0 && (article.tips.length === 0 || attempt % 2 === 1)

  if (useFaq) {
    const faq = faqs[Math.floor(random() * faqs.length)]
    const wrong = shuffled(others.flatMap(other => (other.faqs ?? []).map(entry => entry.answer)), random)
      .filter(answer => answer !== faq?.answer)
      .slice(0, DISTRACTORS)
    if (!faq || wrong.length < DISTRACTORS) return null
    return {
      question: faq.question,
      options: shuffled([{ text: faq.answer, correct: true }, ...wrong.map(text => ({ text, correct: false }))], random),
      explanation: faq.answer
    }
  }

  if (!article.tips.length) return null
  const tip = article.tips[Math.floor(random() * article.tips.length)] as string
  const wrong = shuffled(others.flatMap(other => other.tips), random)
    .filter(text => !article.tips.includes(text))
    .slice(0, DISTRACTORS)
  if (wrong.length < DISTRACTORS) return null
  return {
    question: `¿Cuál de estos consejos es de la guía «${article.title}»?`,
    options: shuffled([{ text: tip, correct: true }, ...wrong.map(text => ({ text, correct: false }))], random),
    explanation: tip
  }
}

// ── Ranking de aprendizaje ───────────────────────────────────────────────────

export interface GuideCompletionResult {
  /** `true` si la lección quedó registrada (o ya lo estaba). */
  completed: boolean
  already: boolean
  /** XP realmente otorgado: 0 si ya se alcanzó el tope del día. */
  xp: number
}

/** Respuesta `jsonb` de `valle_complete_guide`. Cualquier forma inesperada cuenta como no registrada. */
export const normalizeGuideCompletion = (value: unknown): GuideCompletionResult => {
  const record = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
  const xp = Number(record.xp)
  return {
    completed: record.completed === true,
    already: record.already === true,
    xp: Number.isFinite(xp) && xp > 0 ? Math.floor(xp) : 0
  }
}

export interface LearningRankingRow {
  partner_id: string
  guides: number
  article_ids: string[]
}

export interface LearningRankingEntry {
  partnerId: string
  position: number
  name: string
  lessons: number
  gold: number
  badges: number
  isMaster: boolean
  isMe: boolean
  avatar: AvatarConfig | null
}

/**
 * Posiciones por lecciones completadas; en empate, por insignias de oro.
 * Solo cuentan las guías que siguen en el manual. Quienes empatan comparten posición.
 */
export const buildLearningRanking = (
  rows: LearningRankingRow[],
  members: { partner_id: string; name: string; user_id: string | null }[],
  avatars: Record<string, AvatarConfig>,
  myPartnerId: string | null,
  lessonsByLocation: Record<LocationId, Lesson[]>
): LearningRankingEntry[] => {
  const scored = rows.map(row => {
    const totals = learningTotals(buildLearning(lessonsByLocation, new Set(row.article_ids)))
    return { row, totals }
  })
    .filter(({ totals, row }) => totals.done > 0 || row.partner_id === myPartnerId)
    .sort((a, b) => b.totals.done - a.totals.done || b.totals.gold - a.totals.gold || a.row.partner_id.localeCompare(b.row.partner_id))

  let position = 0
  let previous = ''
  return scored.map(({ row, totals }, index) => {
    const key = `${totals.done}/${totals.gold}`
    if (key !== previous) position = index + 1
    previous = key
    const member = members.find(entry => entry.partner_id === row.partner_id)
    return {
      partnerId: row.partner_id,
      position,
      name: member?.name ?? 'Compañero',
      lessons: totals.done,
      gold: totals.gold,
      badges: totals.badges,
      isMaster: totals.isMaster,
      isMe: row.partner_id === myPartnerId,
      avatar: (member?.user_id && avatars[member.user_id]) || null
    }
  })
}

/** XP que da cada lección. Espejo de `valle_learning_xp_per_guide()`. */
export const LESSON_XP = 10
