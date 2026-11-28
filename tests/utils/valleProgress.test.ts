import { describe, expect, it } from 'vitest'
import type { SalesKpis } from '../../types/sales.types'
import type { DashboardSnapshot } from '../../app/utils/dashboardSnapshot'
import { DEFAULT_AVATAR } from '../../app/utils/valle/avatar'
import {
  alertLabel,
  buildLocationAlerts,
  buildLocationStates,
  buildRanking,
  dayPhase,
  detectCelebrations,
  emptyProgress,
  evaluateAchievements,
  levelFor,
  levelTitle,
  normalizeProgress,
  rankingSince,
  toSeenProgress,
  weatherFor,
  xpForLevel
} from '../../app/utils/valle/progress'
import { emptyWorldData } from '../../app/utils/valle/summary'
import type { ValleAgendaItem } from '../../app/utils/valle/summary'

const kpis = (totals: Partial<SalesKpis['totals']> = {}, receivables: Partial<SalesKpis['receivables']> = {}, pendingOrders = 0): SalesKpis => ({
  from: '', to: '',
  totals: {
    collected: 0, reimbursed: 0, net_collected: 0, net_revenue: 0, tax_collected: 0, cogs: 0, purchases_paid: 0,
    paying_orders: 0, units_sold: 0, gross_margin: 0, margin_percent: 0, net_cash_flow: 0, average_ticket: 0, currency: 'MXN', ...totals
  },
  by_channel: [], monthly: [], by_payment_method: [], top_products: [], by_campaign: [],
  receivables: { total: 0, count: 0, current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0, ...receivables },
  payables: { total: 0, count: 0 },
  pending_deliveries: { orders: pendingOrders, units: 0, value: 0 },
  refunds: { count: 0, total: 0, reimbursed: 0 },
  orders_confirmed: { count: 0, total: 0, untaxed: 0 }
})

const snapshot = (attention: Partial<DashboardSnapshot['attention']> = {}, products = 10): DashboardSnapshot => ({
  company_currency: 'MXN', currencies: ['MXN'],
  counts: { active_partners: 1, active_products: products, active_projects: 0, average_project_progress: 0 },
  drafts: [], posted_daily: [],
  attention: {
    overdue_tasks: 0, oldest_overdue_task: null, pending_approvals: 0, crm_overdue_activities: 0,
    crm_leads_with_overdue: 0, crm_rotting_leads: 0, open_pickings: 0, ...attention
  },
  crm: { created: 0, won: 0, lost: 0, open_count: 0, by_currency: [] },
  recent: { orders: [], pickings: [], approvals: [], projects: [], tasks: [], leads: [], partners: [] },
  public_projects: []
})

describe('niveles', () => {
  it('la curva pide 100, 300, 600 y 1000 XP acumulados', () => {
    expect([1, 2, 3, 4, 5].map(xpForLevel)).toEqual([0, 100, 300, 600, 1000])
  })

  it('deriva nivel, avance y lo que falta', () => {
    expect(levelFor(0)).toMatchObject({ level: 1, current: 0, span: 100, remaining: 100, ratio: 0 })
    expect(levelFor(99).level).toBe(1)
    expect(levelFor(100)).toMatchObject({ level: 2, current: 0, span: 200 })
    expect(levelFor(450)).toMatchObject({ level: 3, current: 150, span: 300, remaining: 150, ratio: 0.5 })
    expect(levelFor(1000).level).toBe(5)
  })

  it('tolera valores inválidos', () => {
    expect(levelFor(-50).level).toBe(1)
    expect(levelFor(Number.NaN).level).toBe(1)
  })

  it('da un título por tramo', () => {
    expect(levelTitle(1)).toBe('Aprendiz')
    expect(levelTitle(4)).toBe('Oficial')
    expect(levelTitle(5)).toBe('Especialista')
    expect(levelTitle(25)).toBe('Leyenda del valle')
  })
})

describe('progreso del RPC', () => {
  it('normaliza una respuesta vacía o dañada', () => {
    expect(normalizeProgress(null)).toEqual(emptyProgress())
    const progress = normalizeProgress({ xp: '125', tasks: -3, ranking_enabled: false, recent: [{ kind: 'task', xp: 30, label: 'A', on_time: true, at: 'x' }, { kind: 'hack', xp: 9 }, null] })
    expect(progress.xp).toBe(125)
    expect(progress.tasks).toBe(0)
    expect(progress.ranking_enabled).toBe(false)
    expect(progress.recent).toEqual([{ kind: 'task', xp: 30, label: 'A', on_time: true, at: 'x' }])
  })
})

describe('logros', () => {
  it('sin experiencia ni datos no hay ninguno', () => {
    expect(evaluateAchievements(emptyProgress(), emptyWorldData()).some(a => a.unlocked)).toBe(false)
  })

  it('los personales salen de los conteos del servidor', () => {
    const progress = { ...emptyProgress(), xp: 1000, events: 20, tasks: 12, tasks_on_time: 5, approvals: 3, missions: 5, hard_missions: 3, active_days: 7 }
    const unlocked = evaluateAchievements(progress, emptyWorldData()).filter(a => a.unlocked).map(a => a.key)
    expect(unlocked).toEqual(['first-step', 'tasks-10', 'on-time-5', 'missions-5', 'hard-3', 'days-7', 'level-5'])
  })

  it('los de empresa dependen del estado de hoy', () => {
    const data = {
      ...emptyWorldData(),
      kpis: kpis({ net_collected: 5000, purchases_paid: 1000 }),
      expensesPaid: 500,
      lowStock: 0,
      snapshot: snapshot()
    }
    const keys = (d: typeof data) => evaluateAchievements(emptyProgress(), d).filter(a => a.unlocked).map(a => a.key)
    expect(keys(data)).toEqual(['company-profit', 'company-stock', 'company-receivables', 'company-clear'])
    expect(keys({ ...data, expensesPaid: 9000, lowStock: 2, kpis: kpis({ net_collected: 5000 }, { d1_30: 10 }), snapshot: snapshot({ overdue_tasks: 1 }) })).toEqual([])
    // Una empresa sin productos no «tiene el almacén en orden».
    expect(keys({ ...data, snapshot: snapshot({}, 0) })).not.toContain('company-stock')
  })
})

describe('celebraciones', () => {
  const achievements = evaluateAchievements({ ...emptyProgress(), events: 1, tasks: 10 }, emptyWorldData())

  it('no felicita en la primera visita', () => {
    expect(detectCelebrations(null, 3, achievements)).toEqual([])
  })

  it('felicita por nivel y por logros personales nuevos, una sola vez', () => {
    const messages = detectCelebrations({ level: 2, achievements: ['first-step'] }, 3, achievements)
    expect(messages).toHaveLength(2)
    expect(messages[0]).toContain('nivel 3')
    expect(messages[1]).toContain('Manos a la obra')
    const seen = toSeenProgress(3, achievements)
    expect(seen).toEqual({ level: 3, achievements: ['first-step', 'tasks-10'] })
    expect(detectCelebrations(seen, 3, achievements)).toEqual([])
  })

  it('no anuncia logros de empresa ni bajadas de nivel', () => {
    const company = evaluateAchievements(emptyProgress(), { ...emptyWorldData(), lowStock: 0, snapshot: snapshot() })
    expect(detectCelebrations({ level: 5, achievements: [] }, 4, company)).toEqual([])
  })
})

describe('ranking', () => {
  const members = [
    { partner_id: 'a', name: 'Ana', user_id: 'ua' },
    { partner_id: 'b', name: 'Luis', user_id: 'ub' },
    { partner_id: 'c', name: 'Eva', user_id: null }
  ]

  it('ordena por XP del periodo y comparte posición en empates', () => {
    const entries = buildRanking([
      { partner_id: 'b', xp: 50, events: 2, total_xp: 400 },
      { partner_id: 'a', xp: 120, events: 4, total_xp: 120 },
      { partner_id: 'c', xp: 50, events: 1, total_xp: 50 },
      { partner_id: 'zz', xp: 10, events: 1, total_xp: 10 }
    ], members, { ua: DEFAULT_AVATAR }, 'b')
    expect(entries.map(e => [e.name, e.position, e.xp])).toEqual([['Ana', 1, 120], ['Luis', 2, 50], ['Eva', 2, 50], ['Compañero', 4, 10]])
    expect(entries[0]).toMatchObject({ level: 2, avatar: DEFAULT_AVATAR, isMe: false })
    expect(entries[1]).toMatchObject({ level: 3, avatar: null, isMe: true })
  })

  it('quien no sumó en el periodo no aparece, salvo yo', () => {
    const entries = buildRanking([
      { partner_id: 'a', xp: 0, events: 0, total_xp: 300 },
      { partner_id: 'b', xp: 0, events: 0, total_xp: 100 }
    ], members, {}, 'b')
    expect(entries.map(e => e.name)).toEqual(['Luis'])
  })

  it('la semana empieza en lunes y el mes en el día 1, en hora local', () => {
    const saturday = new Date(2026, 10, 28, 15, 30)
    expect(rankingSince('all', saturday)).toBeNull()
    expect(new Date(rankingSince('week', saturday) as string)).toEqual(new Date(2026, 10, 23))
    expect(new Date(rankingSince('month', saturday) as string)).toEqual(new Date(2026, 10, 1))
    // En domingo la semana sigue siendo la que empezó el lunes anterior.
    expect(new Date(rankingSince('week', new Date(2026, 10, 29, 9)) as string)).toEqual(new Date(2026, 10, 23))
    expect(new Date(rankingSince('week', new Date(2026, 10, 30, 0, 5)) as string)).toEqual(new Date(2026, 10, 30))
  })
})

describe('mundo vivo', () => {
  const agenda = (n: number): ValleAgendaItem[] => Array.from({ length: n }, (_, i) => ({
    id: String(i), kind: 'task', title: 't', subtitle: '', route: '/admin', overdue: false, targetId: String(i), actions: []
  }))

  it('sin datos no hay globos', () => {
    expect(buildLocationAlerts(emptyWorldData())).toEqual({})
  })

  it('cada globo usa la misma cifra que el panel de su lugar', () => {
    const alerts = buildLocationAlerts({
      ...emptyWorldData(),
      lowStock: 5,
      kpis: kpis({}, { d31_60: 900, count: 7 }, 4),
      snapshot: snapshot({ pending_approvals: 3, overdue_tasks: 2, crm_overdue_activities: 0 }),
      agenda: agenda(6)
    })
    expect(alerts).toEqual({ almacen: 5, ayuntamiento: 3, taller: 2, mercado: 4, tablon: 6, banco: true })
    expect(alertLabel(true)).toBe('!')
    expect(alertLabel(7)).toBe('7')
    expect(alertLabel(150)).toBe('99+')
  })

  it('el aspecto de Almacén, Banco y Mercado sigue a sus datos', () => {
    expect(buildLocationStates(emptyWorldData())).toEqual({})
    const base = { ...emptyWorldData(), expensesPaid: 0 }
    expect(buildLocationStates({ ...base, lowStock: 0, kpis: kpis({ net_collected: 900 }), previousKpis: kpis({ net_collected: 500 }) }))
      .toEqual({ almacen: 'high', banco: 'high', mercado: 'high' })
    expect(buildLocationStates({ ...base, lowStock: 3, kpis: kpis({ net_collected: 0 }), previousKpis: kpis({ net_collected: 0 }) }))
      .toEqual({ almacen: 'mid', banco: 'mid', mercado: 'mid' })
    expect(buildLocationStates({ ...base, lowStock: 12, kpis: kpis({ net_collected: 100, purchases_paid: 400 }), previousKpis: kpis({ net_collected: 500 }) }))
      .toEqual({ almacen: 'low', banco: 'low', mercado: 'low' })
  })

  it('la fase del día sigue la hora local', () => {
    expect([0, 4, 5, 6, 7, 12, 17, 18, 19, 20, 23].map(dayPhase))
      .toEqual(['night', 'night', 'dawn', 'dawn', 'day', 'day', 'day', 'dusk', 'dusk', 'night', 'night'])
  })

  it('se nubla solo cuando el mes va en pérdida', () => {
    expect(weatherFor(emptyWorldData())).toBe('sunny')
    expect(weatherFor({ ...emptyWorldData(), kpis: kpis({ net_collected: 100 }), expensesPaid: 50 })).toBe('sunny')
    expect(weatherFor({ ...emptyWorldData(), kpis: kpis({ net_collected: 100 }), expensesPaid: 500 })).toBe('cloudy')
  })
})
