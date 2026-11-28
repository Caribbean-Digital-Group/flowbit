import { describe, expect, it } from 'vitest'
import type { DashboardSnapshot } from '../../app/utils/dashboardSnapshot'
import type { SalesKpis } from '../../types/sales.types'
import { ARTICLES } from '../../app/utils/manual/articles'
import { SPRITE_SIZE } from '../../app/utils/valle/avatar'
import { buildLearning, buildLessons, learningTotals } from '../../app/utils/valle/learning'
import { SPAWN_TILE, VALLE_LOCATIONS } from '../../app/utils/valle/locations'
import { approachTile, buildWorldMap, isWalkableTile, locationAtTile, nearbyLocation, nearbyNpc, npcAtTile, tileAt, tileCenter } from '../../app/utils/valle/map'
import type { NpcContext } from '../../app/utils/valle/npcs'
import {
  ACTIVATION_ROUTINES,
  VALLE_NPCS,
  buildNpcTalk,
  isUrgent,
  processSuggestions,
  routineSeconds,
  urgentCount
} from '../../app/utils/valle/npcs'
import { NPC_FRAMES, npcPixels } from '../../app/utils/valle/npcSprites'
import { AGENDA_ACTIONS, emptyWorldData } from '../../app/utils/valle/summary'
import type { ValleAgendaItem } from '../../app/utils/valle/summary'

const map = buildWorldMap()
const lessons = buildLessons(ARTICLES)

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

const snapshot = (attention: Partial<DashboardSnapshot['attention']> = {}, crm: Partial<DashboardSnapshot['crm']> = {}): DashboardSnapshot => ({
  company_currency: 'MXN', currencies: ['MXN'],
  counts: { active_partners: 1, active_products: 5, active_projects: 0, average_project_progress: 0 },
  drafts: [], posted_daily: [],
  attention: {
    overdue_tasks: 0, oldest_overdue_task: null, pending_approvals: 0, crm_overdue_activities: 0,
    crm_leads_with_overdue: 0, crm_rotting_leads: 0, open_pickings: 0, ...attention
  },
  crm: { created: 0, won: 0, lost: 0, open_count: 0, by_currency: [], ...crm },
  recent: { orders: [], pickings: [], approvals: [], projects: [], tasks: [], leads: [], partners: [] },
  public_projects: []
})

const item = (kind: ValleAgendaItem['kind'], title: string, extra: Partial<ValleAgendaItem> = {}): ValleAgendaItem => ({
  id: title, kind, title, subtitle: '', route: `/admin/${title}`, overdue: false, targetId: title, actions: AGENDA_ACTIONS[kind], ...extra
})

const context = (overrides: Partial<NpcContext> = {}): NpcContext => ({
  data: emptyWorldData(),
  learning: null,
  learningTotals: null,
  firstName: 'Ana',
  now: new Date(2026, 10, 28, 10, 0),
  ...overrides
})

describe('personajes en el mapa', () => {
  it('son siete, con id y casilla únicos', () => {
    expect(VALLE_NPCS).toHaveLength(7)
    expect(new Set(VALLE_NPCS.map(n => n.id)).size).toBe(7)
    expect(new Set(VALLE_NPCS.map(n => `${n.tile.x},${n.tile.y}`)).size).toBe(7)
  })

  it('ocupan su casilla sin tapar calles, edificios ni entradas', () => {
    const baseMap = buildWorldMap(VALLE_LOCATIONS, [])
    for (const npc of VALLE_NPCS) {
      expect(tileAt(map, npc.tile.x, npc.tile.y)).toBe('npc')
      expect(isWalkableTile(map, npc.tile.x, npc.tile.y)).toBe(false)
      // Antes de colocarlo, ahí había pasto, flores o un árbol: nunca calle, agua ni edificio.
      expect(['grass', 'flowers', 'tree']).toContain(tileAt(baseMap, npc.tile.x, npc.tile.y))
      expect(locationAtTile(npc.tile)).toBeNull()
      for (const location of VALLE_LOCATIONS) {
        const distance = Math.abs(location.entrance.x - npc.tile.x) + Math.abs(location.entrance.y - npc.tile.y)
        expect(distance, `${npc.id} vs ${location.id}`).toBeGreaterThanOrEqual(3)
      }
      expect(npcAtTile(npc.tile)?.id).toBe(npc.id)
    }
  })

  it('a todos se puede llegar caminando y hablarles desde ahí', () => {
    for (const npc of VALLE_NPCS) {
      const approach = approachTile(map, SPAWN_TILE, npc)
      expect(approach, npc.id).not.toBeNull()
      expect(nearbyNpc(tileCenter(approach!.tile))).toBe(npc.id)
      // Junto a un personaje no se está «en» ningún lugar: no hay duda entre hablar y entrar.
      expect(nearbyLocation(tileCenter(approach!.tile)), npc.id).toBeNull()
    }
    expect(nearbyNpc(tileCenter(SPAWN_TILE))).toBeNull()
  })

  it('las entradas de todos los lugares siguen siendo alcanzables', () => {
    for (const location of VALLE_LOCATIONS) expect(isWalkableTile(map, location.entrance.x, location.entrance.y)).toBe(true)
  })

  it('cada personaje tiene sprite de 16×16 con animación', () => {
    for (const npc of VALLE_NPCS) {
      const frames = Array.from({ length: NPC_FRAMES }, (_, frame) => npcPixels(npc.id, frame))
      for (const sprite of frames) {
        expect(sprite).toHaveLength(SPRITE_SIZE)
        expect(sprite.every(row => row.length === SPRITE_SIZE)).toBe(true)
        expect(sprite.flat().filter(Boolean).length).toBeGreaterThan(50)
      }
      expect(frames[0], npc.id).not.toEqual(frames[1])
    }
  })
})

describe('Hada madrina', () => {
  it('define urgente: aprobación por decidir, atraso o prioridad alta', () => {
    expect(isUrgent(item('approval', 'a'))).toBe(true)
    expect(isUrgent(item('approval', 'aviso', { actions: [] }))).toBe(false)
    expect(isUrgent(item('task', 't'))).toBe(false)
    expect(isUrgent(item('task', 't', { overdue: true }))).toBe(true)
    expect(isUrgent(item('task', 't', { highPriority: true }))).toBe(true)
    expect(isUrgent(item('mission', 'm', { overdue: true }))).toBe(true)
  })

  it('lista solo lo urgente y menciona el resto', () => {
    const data = {
      ...emptyWorldData(),
      agenda: [item('approval', 'Viáticos'), item('task', 'Cotizar', { overdue: true }), item('task', 'Urgente', { highPriority: true }), item('task', 'Tranquila'), item('activity', 'Llamar')]
    }
    const talk = buildNpcTalk('hada', context({ data }))
    expect(talk.lines[0]).toBe('Buenos días, Ana. Hoy hay 3 cosas que no pueden esperar:')
    expect(talk.items.map(i => [i.title, i.subtitle])).toEqual([['Viáticos', 'Aprobación por decidir'], ['Cotizar', 'Atrasado'], ['Urgente', 'Prioridad alta']])
    expect(talk.lines.join(' ')).toContain('2 pendientes sin prisa')
    expect(talk.links[0]).toMatchObject({ location: 'tablon' })
    expect(urgentCount(data)).toBe(3)
  })

  it('sin urgencias lo dice, y sin agenda cargada no inventa', () => {
    const calm = buildNpcTalk('hada', context({ data: { ...emptyWorldData(), agenda: [item('task', 'Tranquila')] }, now: new Date(2026, 10, 28, 20) }))
    expect(calm.lines[0]).toContain('Buenas noches, Ana. No tienes nada urgente')
    expect(calm.items).toEqual([])
    const loading = buildNpcTalk('hada', context())
    expect(loading.lines[0]).toContain('Todavía estoy leyendo tu agenda')
    expect(urgentCount(emptyWorldData())).toBe(0)
  })

  it('suma avisos de la empresa', () => {
    const talk = buildNpcTalk('hada', context({ data: { ...emptyWorldData(), agenda: [], lowStock: 4, snapshot: snapshot({ pending_approvals: 2 }) } }))
    expect(talk.lines.join(' ')).toContain('En toda la empresa hay 2 solicitudes en revisión y 4 productos bajo su mínimo.')
  })
})

describe('Mago', () => {
  it('sugiere según lo que ve en los datos', () => {
    const data = {
      ...emptyWorldData(),
      lowStock: 6,
      expensesPaid: 0,
      kpis: kpis({ net_collected: 1000 }, { d1_30: 5000 }, 2),
      snapshot: snapshot({ pending_approvals: 4, crm_rotting_leads: 1 })
    }
    const suggestions = processSuggestions(data)
    expect(suggestions.map(s => s.link.route ?? s.link.location)).toEqual([
      '/admin/inventory/restock', '/admin/reports/receivables', '/admin/approval-flows', 'oficina', '/admin/orders?delivery=pending', '/admin/expenses'
    ])
    const first = buildNpcTalk('mago', context({ data }), 0)
    expect(first.lines[0]).toContain('6 procesos que puedes mejorar')
    expect(first.lines[1]).toContain('6 productos bajo su mínimo')
    expect(buildNpcTalk('mago', context({ data }), 1).lines[1]).toContain('cartera vencida')
    // Al dar la vuelta regresa a la primera.
    expect(buildNpcTalk('mago', context({ data }), 6).lines[1]).toBe(first.lines[1])
  })

  it('con todo en orden da consejos generales, y sin datos lo admite', () => {
    const healthy = { ...emptyWorldData(), lowStock: 0, expensesPaid: 100, kpis: kpis({ net_collected: 1000 }), snapshot: snapshot() }
    expect(processSuggestions(healthy)).toEqual([])
    expect(buildNpcTalk('mago', context({ data: healthy })).lines[0]).toContain('marcha en orden')
    const blind = buildNpcTalk('mago', context())
    expect(blind.lines[0]).toContain('no pude leer los datos')
    expect(blind.lines[1]).not.toMatch(/\$\d/)
  })
})

describe('Caballero, Comerciante, Sabia y Espíritu', () => {
  it('el Caballero empieza por lo atrasado y rota sus consejos', () => {
    const data = { ...emptyWorldData(), agenda: [item('task', 'Tranquila'), item('task', 'Cotizar', { overdue: true })] }
    const talk = buildNpcTalk('caballero', context({ data }), 0)
    expect(talk.lines[0]).toContain('1 pendiente atrasado')
    expect(talk.lines[0]).toContain('«Cotizar»')
    expect(buildNpcTalk('caballero', context({ data }), 1).lines[1]).not.toBe(talk.lines[1])
    expect(buildNpcTalk('caballero', context({ data: { ...emptyWorldData(), agenda: [] } })).lines[0]).toContain('lista está vacía')
  })

  it('el Comerciante informa de los leads sin inventar cifras', () => {
    const data = { ...emptyWorldData(), snapshot: snapshot({ crm_overdue_activities: 2, crm_rotting_leads: 1 }, { open_count: 7, won: 3, lost: 1, by_currency: [{ currency: 'MXN', won_amount: 0, open_amount: 0, weighted_amount: 45000 }] }) }
    const talk = buildNpcTalk('comerciante', context({ data }))
    expect(talk.lines[0]).toContain('7 leads abiertos')
    expect(talk.lines[0]).toContain('45,000')
    expect(talk.lines[0]).toContain('3 ganados y 1 perdido')
    expect(talk.lines[1]).toContain('2 seguimientos vencidos y 1 lead estancado')
    expect(talk.lines[2]).toContain('Mi consejo de hoy')
    const blind = buildNpcTalk('comerciante', context())
    expect(blind.lines[0]).toContain('no pude asomarme')
    expect(blind.lines.join(' ')).not.toMatch(/\d+ leads/)
    expect(buildNpcTalk('comerciante', context({ data: { ...emptyWorldData(), snapshot: snapshot() } })).lines[0]).toContain('No tienes leads abiertos')
  })

  it('la Sabia manda al lugar donde falta menos para una insignia', () => {
    const learning = buildLearning(lessons, new Set())
    const talk = buildNpcTalk('sabia', context({ learning, learningTotals: learningTotals(learning) }))
    expect(talk.lines[1]).toMatch(/te falta 1 lección para la insignia de bronce/)
    expect(talk.links[0]?.location).toBeDefined()
    const done = buildLearning(lessons, new Set(ARTICLES.map(a => a.id)))
    expect(buildNpcTalk('sabia', context({ learning: done, learningTotals: learningTotals(done) })).lines[0]).toContain('Ya aprendiste todas')
    expect(buildNpcTalk('sabia', context()).lines[0]).toContain('aún no llegan')
  })

  it('el Espíritu no se repite hasta agotar sus frases', () => {
    const said = new Set(Array.from({ length: 18 }, (_, turn) => buildNpcTalk('espiritu', context(), turn, 5).lines[0]))
    expect(said.size).toBe(18)
    expect(buildNpcTalk('espiritu', context(), 0, 1).lines[0]).not.toBe(buildNpcTalk('espiritu', context(), 0, 2).lines[0])
  })
})

describe('Héroe', () => {
  it('cada rutina dura cinco minutos en cinco pasos', () => {
    expect(ACTIVATION_ROUTINES.length).toBeGreaterThanOrEqual(3)
    for (const routine of ACTIVATION_ROUTINES) {
      expect(routine.steps).toHaveLength(5)
      expect(routineSeconds(routine)).toBe(300)
      for (const step of routine.steps) expect(step.how.length).toBeGreaterThan(20)
    }
  })

  it('ofrece la rutina del día y otra al pedirla', () => {
    const today = buildNpcTalk('heroe', context(), 0)
    expect(today.routine).toBeDefined()
    expect(today.lines.join(' ')).toContain('indicación médica')
    expect(buildNpcTalk('heroe', context(), 0).routine?.name).toBe(today.routine?.name)
    expect(buildNpcTalk('heroe', context(), 1).routine?.name).not.toBe(today.routine?.name)
    const tomorrow = buildNpcTalk('heroe', context({ now: new Date(2026, 10, 29, 10) }), 0)
    expect(tomorrow.routine?.name).not.toBe(today.routine?.name)
  })
})
