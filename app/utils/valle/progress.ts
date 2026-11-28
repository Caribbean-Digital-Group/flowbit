// Progresión y mundo vivo de Valle Bit: niveles, logros, ranking, alertas,
// aspecto de los edificios, hora del día y clima.
//
// El XP lo otorga la base (`valle_xp_event`); aquí solo se deriva lo que se
// muestra. Nada de esto se guarda. Funciones puras, probadas en
// `tests/utils/valleProgress.test.ts`.
import type { AvatarConfig } from './avatar'
import type { ValleWorldData } from './summary'
import { overdueReceivables, pendingCount, totalOutflow } from './summary'
import type { LocationId } from './types'

// ── Niveles ──────────────────────────────────────────────────────────────────

/** XP acumulado necesario para alcanzar un nivel: 0, 100, 300, 600, 1000… */
export const xpForLevel = (level: number): number => 50 * (Math.max(1, Math.floor(level)) - 1) * Math.max(1, Math.floor(level))

export interface LevelInfo {
  level: number
  title: string
  /** XP ganado dentro del nivel actual. */
  current: number
  /** XP que mide el nivel actual completo. */
  span: number
  /** XP que falta para el siguiente nivel. */
  remaining: number
  /** Avance del nivel, de 0 a 1. */
  ratio: number
}

const LEVEL_TITLES: [number, string][] = [
  [20, 'Leyenda del valle'],
  [14, 'Gran maestro'],
  [10, 'Maestro'],
  [7, 'Experto'],
  [5, 'Especialista'],
  [3, 'Oficial'],
  [1, 'Aprendiz']
]

export const levelTitle = (level: number): string =>
  LEVEL_TITLES.find(([from]) => level >= from)?.[1] ?? 'Aprendiz'

export const levelFor = (xp: number): LevelInfo => {
  const total = Math.max(0, Math.floor(Number(xp) || 0))
  let level = 1
  while (xpForLevel(level + 1) <= total) level += 1
  const floor = xpForLevel(level)
  const span = xpForLevel(level + 1) - floor
  const current = total - floor
  return { level, title: levelTitle(level), current, span, remaining: span - current, ratio: current / span }
}

// ── Progreso que devuelve `valle_get_progress` ───────────────────────────────

export type XpKind = 'task' | 'approval' | 'activity' | 'mission' | 'guide'

export interface XpEvent {
  kind: XpKind
  xp: number
  label: string | null
  on_time: boolean
  at: string
}

export interface ValleProgress {
  partner_id: string | null
  xp: number
  xp_today: number
  daily_cap: number
  events: number
  tasks: number
  tasks_on_time: number
  approvals: number
  activities: number
  missions: number
  hard_missions: number
  /** Lecciones del manual completadas en el valle. */
  guides: number
  guide_xp_today: number
  guide_daily_cap: number
  active_days: number
  ranking_enabled: boolean
  recent: XpEvent[]
}

export const emptyProgress = (): ValleProgress => ({
  partner_id: null,
  xp: 0,
  xp_today: 0,
  daily_cap: 400,
  events: 0,
  tasks: 0,
  tasks_on_time: 0,
  approvals: 0,
  activities: 0,
  missions: 0,
  hard_missions: 0,
  guides: 0,
  guide_xp_today: 0,
  guide_daily_cap: 100,
  active_days: 0,
  ranking_enabled: true,
  recent: []
})

const XP_KINDS: XpKind[] = ['task', 'approval', 'activity', 'mission', 'guide']

/** Convierte la respuesta del RPC en un progreso completo y con números válidos. */
export const normalizeProgress = (value: unknown): ValleProgress => {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const base = emptyProgress()
  const num = (key: keyof ValleProgress): number => {
    const n = Number(raw[key])
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : (base[key] as number)
  }
  const recent = Array.isArray(raw.recent) ? raw.recent : []
  return {
    partner_id: typeof raw.partner_id === 'string' ? raw.partner_id : null,
    xp: num('xp'),
    xp_today: num('xp_today'),
    daily_cap: num('daily_cap') || base.daily_cap,
    events: num('events'),
    tasks: num('tasks'),
    tasks_on_time: num('tasks_on_time'),
    approvals: num('approvals'),
    activities: num('activities'),
    missions: num('missions'),
    hard_missions: num('hard_missions'),
    guides: num('guides'),
    guide_xp_today: num('guide_xp_today'),
    guide_daily_cap: num('guide_daily_cap') || base.guide_daily_cap,
    active_days: num('active_days'),
    ranking_enabled: raw.ranking_enabled !== false,
    recent: recent
      .map(entry => (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>)
      .filter(entry => XP_KINDS.includes(entry.kind as XpKind))
      .map(entry => ({
        kind: entry.kind as XpKind,
        xp: Math.max(0, Math.floor(Number(entry.xp) || 0)),
        label: typeof entry.label === 'string' ? entry.label : null,
        on_time: entry.on_time === true,
        at: typeof entry.at === 'string' ? entry.at : ''
      }))
  }
}

export const XP_KIND_LABELS: Record<XpKind, { label: string; emoji: string }> = {
  task: { label: 'Tarea completada', emoji: '🛠️' },
  approval: { label: 'Aprobación decidida', emoji: '🏛️' },
  activity: { label: 'Seguimiento de CRM', emoji: '📈' },
  mission: { label: 'Misión cumplida', emoji: '📜' },
  guide: { label: 'Lección aprendida', emoji: '📘' }
}

/** Cómo se gana experiencia. Espejo de los triggers de la migración 20261130120000. */
export const XP_RULES: { emoji: string; text: string; xp: string }[] = [
  { emoji: '🛠️', text: 'Completar una tarea de proyecto, según su prioridad. A tiempo vale 50 % más.', xp: '20 a 75' },
  { emoji: '📜', text: 'Cumplir una misión, según su dificultad.', xp: '20, 40 u 80' },
  { emoji: '🏛️', text: 'Decidir una solicitud de aprobación.', xp: '15' },
  { emoji: '📈', text: 'Cerrar un seguimiento de CRM.', xp: '10' },
  { emoji: '📘', text: 'Aprender una lección del manual en cualquier lugar del valle (hasta 10 al día).', xp: '10' }
]

// ── Logros ───────────────────────────────────────────────────────────────────

export interface Achievement {
  key: string
  title: string
  description: string
  emoji: string
  /** `personal` depende de tu experiencia; `company`, del estado de la empresa hoy. */
  scope: 'personal' | 'company'
  unlocked: boolean
}

interface AchievementRule extends Omit<Achievement, 'unlocked'> {
  test: (progress: ValleProgress, data: ValleWorldData) => boolean
}

const monthProfit = (data: ValleWorldData): number | null => {
  const outflow = totalOutflow(data.kpis, data.expensesPaid)
  return data.kpis === null || outflow === null ? null : data.kpis.totals.net_collected - outflow
}

const ACHIEVEMENT_RULES: AchievementRule[] = [
  { key: 'first-step', scope: 'personal', emoji: '👣', title: 'Primer paso', description: 'Gana experiencia por primera vez.', test: p => p.events >= 1 },
  { key: 'tasks-10', scope: 'personal', emoji: '🔨', title: 'Manos a la obra', description: 'Completa 10 tareas de proyecto.', test: p => p.tasks >= 10 },
  { key: 'tasks-50', scope: 'personal', emoji: '🏗️', title: 'Constructor', description: 'Completa 50 tareas de proyecto.', test: p => p.tasks >= 50 },
  { key: 'on-time-5', scope: 'personal', emoji: '⏱️', title: 'Puntual', description: 'Completa 5 tareas en su fecha límite o antes.', test: p => p.tasks_on_time >= 5 },
  { key: 'on-time-25', scope: 'personal', emoji: '🕰️', title: 'Reloj suizo', description: 'Completa 25 tareas a tiempo.', test: p => p.tasks_on_time >= 25 },
  { key: 'approvals-10', scope: 'personal', emoji: '🖋️', title: 'Buen juicio', description: 'Decide 10 solicitudes de aprobación.', test: p => p.approvals >= 10 },
  { key: 'approvals-50', scope: 'personal', emoji: '⚖️', title: 'Juez del valle', description: 'Decide 50 solicitudes de aprobación.', test: p => p.approvals >= 50 },
  { key: 'activities-10', scope: 'personal', emoji: '📞', title: 'Siempre al pendiente', description: 'Cierra 10 seguimientos de CRM.', test: p => p.activities >= 10 },
  { key: 'activities-50', scope: 'personal', emoji: '🎯', title: 'Cazador de clientes', description: 'Cierra 50 seguimientos de CRM.', test: p => p.activities >= 50 },
  { key: 'missions-5', scope: 'personal', emoji: '📜', title: 'Misionero', description: 'Cumple 5 misiones.', test: p => p.missions >= 5 },
  { key: 'hard-3', scope: 'personal', emoji: '🦸', title: 'Sin miedo', description: 'Cumple 3 misiones difíciles.', test: p => p.hard_missions >= 3 },
  { key: 'days-7', scope: 'personal', emoji: '🔥', title: 'Constante', description: 'Gana experiencia en 7 días distintos.', test: p => p.active_days >= 7 },
  { key: 'days-30', scope: 'personal', emoji: '🌳', title: 'Veterano', description: 'Gana experiencia en 30 días distintos.', test: p => p.active_days >= 30 },
  { key: 'level-5', scope: 'personal', emoji: '⭐', title: 'Especialista', description: 'Alcanza el nivel 5.', test: p => levelFor(p.xp).level >= 5 },
  { key: 'level-10', scope: 'personal', emoji: '🌟', title: 'Maestro', description: 'Alcanza el nivel 10.', test: p => levelFor(p.xp).level >= 10 },
  { key: 'guides-1', scope: 'personal', emoji: '📘', title: 'Primera lección', description: 'Aprende tu primera lección del manual en el valle.', test: p => p.guides >= 1 },
  { key: 'guides-10', scope: 'personal', emoji: '📚', title: 'Buen estudiante', description: 'Aprende 10 lecciones.', test: p => p.guides >= 10 },
  { key: 'guides-40', scope: 'personal', emoji: '🎓', title: 'Erudito', description: 'Aprende 40 lecciones.', test: p => p.guides >= 40 },
  { key: 'company-profit', scope: 'company', emoji: '💰', title: 'Mes en positivo', description: 'La utilidad del mes en curso es positiva.', test: (_p, d) => (monthProfit(d) ?? 0) > 0 },
  { key: 'company-stock', scope: 'company', emoji: '📦', title: 'Almacén en orden', description: 'Ningún producto está por debajo de su mínimo.', test: (_p, d) => d.lowStock === 0 && (d.snapshot?.counts.active_products ?? 0) > 0 },
  { key: 'company-receivables', scope: 'company', emoji: '📬', title: 'Cartera sana', description: 'No hay cartera vencida y sí ventas por cobrar o cobradas.', test: (_p, d) => overdueReceivables(d.kpis) === 0 && (d.kpis?.totals.net_collected ?? 0) > 0 },
  { key: 'company-clear', scope: 'company', emoji: '🧹', title: 'Todo al día', description: 'No hay tareas vencidas, aprobaciones en revisión ni seguimientos vencidos.', test: (_p, d) => pendingCount(d.snapshot) === 0 }
]

export const evaluateAchievements = (progress: ValleProgress, data: ValleWorldData): Achievement[] =>
  ACHIEVEMENT_RULES.map(({ test, ...rule }) => ({ ...rule, unlocked: test(progress, data) }))

// ── Celebraciones ────────────────────────────────────────────────────────────

/** Lo último que la persona ya vio, para no felicitar dos veces por lo mismo. */
export interface SeenProgress {
  level: number
  achievements: string[]
}

/**
 * Mensajes de Bit por subir de nivel o por logros personales nuevos.
 * Los logros de empresa cambian con los datos del día y no se anuncian.
 * Sin registro previo no se felicita: sería ruido en la primera visita.
 */
export const detectCelebrations = (seen: SeenProgress | null, level: number, achievements: Achievement[]): string[] => {
  if (!seen) return []
  const messages: string[] = []
  if (level > seen.level) messages.push(`¡Subiste al nivel ${level}! Ahora eres ${levelTitle(level)}.`)
  for (const achievement of achievements) {
    if (achievement.scope === 'personal' && achievement.unlocked && !seen.achievements.includes(achievement.key)) {
      messages.push(`¡Logro desbloqueado! ${achievement.emoji} ${achievement.title}`)
    }
  }
  return messages
}

export const toSeenProgress = (level: number, achievements: Achievement[]): SeenProgress => ({
  level,
  achievements: achievements.filter(a => a.scope === 'personal' && a.unlocked).map(a => a.key)
})

// ── Ranking ──────────────────────────────────────────────────────────────────

export type RankingPeriod = 'week' | 'month' | 'all'

export const RANKING_PERIODS: { value: RankingPeriod; label: string }[] = [
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mes' },
  { value: 'all', label: 'Histórico' }
]

/** Inicio del periodo en hora local (la semana empieza en lunes). `null` = histórico. */
export const rankingSince = (period: RankingPeriod, now: Date = new Date()): string | null => {
  if (period === 'all') return null
  if (period === 'month') return new Date(now.getFullYear(), now.getMonth(), 1).toISOString()
  const sinceMonday = (now.getDay() + 6) % 7
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - sinceMonday).toISOString()
}

export interface RankingRow {
  partner_id: string
  xp: number
  events: number
  total_xp: number
}

export interface RankingMember {
  partner_id: string
  name: string
  user_id: string | null
}

export interface RankingEntry {
  partnerId: string
  position: number
  name: string
  xp: number
  level: number
  isMe: boolean
  avatar: AvatarConfig | null
}

/**
 * Tabla de posiciones. Quienes empatan en XP comparten posición.
 * Quien no ganó XP en el periodo no aparece, salvo la propia persona.
 */
export const buildRanking = (
  rows: RankingRow[],
  members: RankingMember[],
  avatars: Record<string, AvatarConfig>,
  myPartnerId: string | null
): RankingEntry[] => {
  const sorted = rows
    .filter(row => row.xp > 0 || row.partner_id === myPartnerId)
    .sort((a, b) => b.xp - a.xp || b.total_xp - a.total_xp || a.partner_id.localeCompare(b.partner_id))

  let position = 0
  let previousXp: number | null = null
  return sorted.map((row, index) => {
    if (row.xp !== previousXp) position = index + 1
    previousXp = row.xp
    const member = members.find(entry => entry.partner_id === row.partner_id)
    return {
      partnerId: row.partner_id,
      position,
      name: member?.name ?? 'Compañero',
      xp: row.xp,
      level: levelFor(row.total_xp).level,
      isMe: row.partner_id === myPartnerId,
      avatar: (member?.user_id && avatars[member.user_id]) || null
    }
  })
}

// ── Mundo vivo ───────────────────────────────────────────────────────────────

/** Número de pendientes, o `true` cuando hay un aviso sin conteo (se dibuja «!»). */
export type LocationAlert = number | true

/** Pendientes que se anuncian con un globo sobre cada lugar. Sin dato o en cero, no hay globo. */
export const buildLocationAlerts = (data: ValleWorldData): Partial<Record<LocationId, LocationAlert>> => {
  const attention = data.snapshot?.attention
  const counts: Partial<Record<LocationId, number>> = {
    almacen: data.lowStock ?? 0,
    ayuntamiento: attention?.pending_approvals ?? 0,
    taller: attention?.overdue_tasks ?? 0,
    oficina: attention?.crm_overdue_activities ?? 0,
    mercado: data.kpis?.pending_deliveries.orders ?? 0,
    tablon: data.agenda?.length ?? 0
  }
  const alerts: Partial<Record<LocationId, LocationAlert>> = {}
  for (const [id, value] of Object.entries(counts) as [LocationId, number][]) {
    if (value > 0) alerts[id] = value
  }
  // La cartera vencida se conoce por monto, no por número de documentos.
  if ((overdueReceivables(data.kpis) ?? 0) > 0) alerts.banco = true
  return alerts
}

export const alertLabel = (alert: LocationAlert): string => (alert === true ? '!' : alert > 99 ? '99+' : String(alert))

/** Aspecto de un edificio según sus datos. */
export type LocationState = 'low' | 'mid' | 'high'

/**
 * - Almacén: lleno si nada está bajo su mínimo, a medias con pocos faltantes, vacío con muchos.
 * - Banco: iluminado con utilidad positiva, apagado con pérdida.
 * - Mercado: más puestos si lo cobrado sube contra el mes anterior, menos si baja.
 */
export const buildLocationStates = (data: ValleWorldData): Partial<Record<LocationId, LocationState>> => {
  const states: Partial<Record<LocationId, LocationState>> = {}

  if (data.lowStock !== null) states.almacen = data.lowStock === 0 ? 'high' : data.lowStock <= 5 ? 'mid' : 'low'

  const profit = monthProfit(data)
  if (profit !== null) states.banco = profit > 0 ? 'high' : profit < 0 ? 'low' : 'mid'

  const collected = data.kpis?.totals.net_collected ?? null
  const previous = data.previousKpis?.totals.net_collected ?? null
  if (collected !== null && previous !== null) {
    states.mercado = collected > previous ? 'high' : collected < previous ? 'low' : 'mid'
  }
  return states
}

export type DayPhase = 'day' | 'dusk' | 'night' | 'dawn'

/** Fase del día por hora local (0–23). */
export const dayPhase = (hour: number): DayPhase => {
  if (hour >= 20 || hour < 5) return 'night'
  if (hour < 7) return 'dawn'
  if (hour >= 18) return 'dusk'
  return 'day'
}

/** Tinte que se pinta sobre el mapa en cada fase; `null` = sin tinte. */
export const DAY_TINTS: Record<DayPhase, string | null> = {
  day: null,
  dawn: 'rgba(251, 191, 114, 0.16)',
  dusk: 'rgba(234, 120, 60, 0.20)',
  night: 'rgba(15, 23, 60, 0.46)'
}

export type Weather = 'sunny' | 'cloudy'

/** Nublado cuando el mes va en pérdida; soleado en positivo o sin datos. */
export const weatherFor = (data: ValleWorldData): Weather => ((monthProfit(data) ?? 0) < 0 ? 'cloudy' : 'sunny')

// ── Lugares sin acceso ───────────────────────────────────────────────────────

export interface LockContext {
  /** Ya terminó la primera carga de datos de la empresa. */
  loaded: boolean
  /** Owner o admin de la empresa en uso. */
  isAdmin: boolean
}

const READ_FAILED = 'No se pudieron leer los datos de este lugar. Puede que tu rol no tenga acceso.'

/**
 * Lugares que se marcan con candado y por qué. No hace consultas: se deduce de
 * lo que el valle ya intentó leer. Un lugar con candado sigue abriéndose, porque
 * conserva accesos útiles (por ejemplo, «Mis recibos» en la Tesorería).
 */
export const buildLocationLocks = (data: ValleWorldData, context: LockContext): Partial<Record<LocationId, string>> => {
  const locks: Partial<Record<LocationId, string>> = {}
  if (!context.isAdmin) {
    locks.tesoreria = 'Los periodos de nómina solo los ven owner y admin. Tus recibos están en «Mis recibos».'
  }
  if (!context.loaded) return locks

  if (data.kpis === null) {
    locks.banco = READ_FAILED
    locks.mercado = READ_FAILED
    locks.tienda = READ_FAILED
  }
  if (data.snapshot === null) {
    locks.oficina = READ_FAILED
    locks.taller = READ_FAILED
    locks.ayuntamiento = READ_FAILED
    if (data.lowStock === null) locks.almacen = READ_FAILED
  }
  return locks
}
