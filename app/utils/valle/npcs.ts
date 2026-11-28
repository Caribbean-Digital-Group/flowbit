// Personajes de Valle Bit: quiénes son, dónde están y qué dicen.
//
// No hay IA generativa: cada personaje habla con reglas sobre los datos que el
// valle ya cargó (`ValleWorldData`) y con listas curadas de consejos. Si un dato
// no se pudo leer, el personaje lo dice en lugar de inventar una cifra.
// Funciones puras, probadas en `tests/utils/valleNpcs.test.ts`.
import type { LearningTotals, LocationLearning } from './learning'
import { BADGE_TIERS } from './learning'
import { getValleLocation } from './locations'
import type { ValleAgendaItem, ValleWorldData } from './summary'
import { formatValleMoney, overdueReceivables, totalOutflow, weightedPipeline } from './summary'
import type { LocationId, Point } from './types'

export type NpcId = 'hada' | 'mago' | 'caballero' | 'heroe' | 'comerciante' | 'sabia' | 'espiritu'

export interface ValleNpc {
  id: NpcId
  name: string
  /** Qué hace por ti, en pocas palabras. */
  role: string
  emoji: string
  /** Casilla que ocupa en el mapa (no se puede atravesar). */
  tile: Point
  /** Color de acento para su diálogo. */
  color: string
}

/**
 * Van sobre pasto, pegados a una calle y a tres casillas o más de cualquier
 * entrada, para no estorbar el paso ni confundirse con «Entrar».
 */
export const VALLE_NPCS: ValleNpc[] = [
  { id: 'hada', name: 'Hada madrina', role: 'Te recuerda lo urgente de hoy', emoji: '🧚', tile: { x: 20, y: 17 }, color: '#db2777' },
  { id: 'mago', name: 'Mago Merlón', role: 'Sugiere cómo optimizar tus procesos', emoji: '🧙', tile: { x: 13, y: 12 }, color: '#6d28d9' },
  { id: 'caballero', name: 'Sir Foco', role: 'Consejos de productividad', emoji: '🛡️', tile: { x: 23, y: 20 }, color: '#475569' },
  { id: 'heroe', name: 'Capitán Pausa', role: 'Rutina de activación de 5 minutos', emoji: '🦸', tile: { x: 33, y: 12 }, color: '#dc2626' },
  { id: 'comerciante', name: 'Don Trueque', role: 'Tips de ventas y cómo van tus leads', emoji: '🧑‍💼', tile: { x: 10, y: 15 }, color: '#b45309' },
  { id: 'sabia', name: 'Sofía la Sabia', role: 'Te recomienda qué aprender', emoji: '🦉', tile: { x: 30, y: 17 }, color: '#0369a1' },
  { id: 'espiritu', name: 'Espíritu del valle', role: 'Platica de lo que sea', emoji: '👻', tile: { x: 9, y: 30 }, color: '#0d9488' }
]

export const getValleNpc = (id: NpcId): ValleNpc | undefined => VALLE_NPCS.find(npc => npc.id === id)

/** Distancia (en casillas) a la que se puede hablar con un personaje. */
export const NPC_TALK_RADIUS = 1.7

// ── Qué dicen ────────────────────────────────────────────────────────────────

export interface NpcLink {
  label: string
  /** Lugar del mapa al que lleva… */
  location?: LocationId
  /** …o ruta del panel. */
  route?: string
}

export interface NpcTalk {
  /** Párrafos que dice el personaje. */
  lines: string[]
  /** Lista opcional (pendientes, pasos). */
  items: { title: string; subtitle: string; route?: string }[]
  links: NpcLink[]
  /** Etiqueta del botón para pedir otra respuesta; `null` si no hay más que decir. */
  moreLabel: string | null
  /** El Héroe ofrece una rutina guiada en lugar de solo texto. */
  routine?: ActivationRoutine
}

export interface NpcContext {
  data: ValleWorldData
  learning: Record<LocationId, LocationLearning> | null
  learningTotals: LearningTotals | null
  /** Nombre de pila para saludar; puede venir vacío. */
  firstName: string
  now: Date
}

const count = (n: number): string => new Intl.NumberFormat('es-MX').format(n)
const plural = (n: number, one: string, many: string): string => `${count(n)} ${n === 1 ? one : many}`
/** Elige de una lista por turno: cada visita avanza al siguiente, sin repetirse hasta dar la vuelta. */
const pick = <T>(items: T[], turn: number): T => items[((turn % items.length) + items.length) % items.length] as T

const greeting = (now: Date): string => {
  const hour = now.getHours()
  return hour < 12 ? 'Buenos días' : hour < 19 ? 'Buenas tardes' : 'Buenas noches'
}

// ── Hada madrina: lo urgente de hoy ──────────────────────────────────────────

/** Urgente: aprobación por decidir, cualquier pendiente atrasado o tarea de prioridad alta. */
export const isUrgent = (item: ValleAgendaItem): boolean =>
  item.overdue || item.highPriority === true || (item.kind === 'approval' && item.actions.length > 0)

const URGENT_REASON = (item: ValleAgendaItem): string =>
  item.kind === 'approval' && item.actions.length > 0
    ? (item.overdue ? 'Aprobación por decidir, atrasada' : 'Aprobación por decidir')
    : item.overdue
      ? 'Atrasado'
      : 'Prioridad alta'

const talkHada = ({ data, firstName, now }: NpcContext): NpcTalk => {
  const hello = `${greeting(now)}${firstName ? `, ${firstName}` : ''}.`
  if (data.agenda === null) {
    return { lines: [`${hello} Todavía estoy leyendo tu agenda; vuelve en un momento.`], items: [], links: [], moreLabel: null }
  }
  const urgent = data.agenda.filter(isUrgent)
  const rest = data.agenda.length - urgent.length
  const company: string[] = []
  const attention = data.snapshot?.attention
  if (attention?.pending_approvals) company.push(plural(attention.pending_approvals, 'solicitud en revisión', 'solicitudes en revisión'))
  if (data.lowStock) company.push(plural(data.lowStock, 'producto bajo su mínimo', 'productos bajo su mínimo'))

  if (!urgent.length) {
    return {
      lines: [
        `${hello} No tienes nada urgente: ni atrasos, ni aprobaciones por decidir, ni tareas de prioridad alta.`,
        rest > 0 ? `Te ${rest === 1 ? 'queda 1 pendiente' : `quedan ${count(rest)} pendientes`} sin prisa en el Tablón.` : 'Tu agenda está limpia. ¡Disfruta el día!',
        ...(company.length ? [`En toda la empresa hay ${company.join(' y ')}.`] : [])
      ],
      items: [],
      links: rest > 0 ? [{ label: 'Ir al Tablón', location: 'tablon' }] : [],
      moreLabel: null
    }
  }
  return {
    lines: [
      `${hello} Hoy ${urgent.length === 1 ? 'hay 1 cosa que no puede esperar' : `hay ${count(urgent.length)} cosas que no pueden esperar`}:`,
      ...(rest > 0 ? [`Además tienes ${plural(rest, 'pendiente', 'pendientes')} sin prisa.`] : []),
      ...(company.length ? [`En toda la empresa hay ${company.join(' y ')}.`] : [])
    ],
    items: urgent.slice(0, 6).map(item => ({ title: item.title, subtitle: URGENT_REASON(item), route: item.route })),
    links: [{ label: 'Resolver en el Tablón', location: 'tablon' }],
    moreLabel: null
  }
}

// ── Mago: optimizar procesos según los datos ─────────────────────────────────

interface Suggestion {
  text: string
  link: NpcLink
}

/** Sugerencias que aplican hoy a la empresa, de la más útil a la menos. */
export const processSuggestions = (data: ValleWorldData): Suggestion[] => {
  const list: Suggestion[] = []
  const { kpis, snapshot } = data
  const money = (amount: number) => formatValleMoney(amount, data.currency)

  if (data.lowStock && data.lowStock > 0) {
    list.push({
      text: `Tienes ${plural(data.lowStock, 'producto bajo su mínimo', 'productos bajo su mínimo')}. En «Por reabastecer» puedes generar las órdenes de compra sugeridas en un clic, en lugar de capturarlas una por una.`,
      link: { label: 'Ver por reabastecer', route: '/admin/inventory/restock' }
    })
  }
  const overdue = overdueReceivables(kpis) ?? 0
  if (overdue > 0) {
    list.push({
      text: `Hay ${money(overdue)} de cartera vencida. Revisa la antigüedad de saldos cada semana y define un límite de crédito por cliente: Flowbit te avisa al vender a quien ya lo rebasó.`,
      link: { label: 'Ver cuentas por cobrar', route: '/admin/reports/receivables' }
    })
  }
  if (snapshot && snapshot.attention.pending_approvals >= 3) {
    list.push({
      text: `Hay ${count(snapshot.attention.pending_approvals)} solicitudes esperando decisión. Si siempre pasan por las mismas personas, configura un flujo con plazos y delegaciones para que no se atoren cuando alguien falta.`,
      link: { label: 'Ver flujos de aprobación', route: '/admin/approval-flows' }
    })
  }
  if (snapshot && snapshot.attention.crm_rotting_leads > 0) {
    list.push({
      text: `${plural(snapshot.attention.crm_rotting_leads, 'lead lleva', 'leads llevan')} demasiado tiempo en la misma etapa. Programa siempre la siguiente actividad al mover un lead: los que no tienen próxima acción son los que se enfrían.`,
      link: { label: 'Ir a la Oficina comercial', location: 'oficina' }
    })
  }
  const drafts = snapshot?.drafts.reduce((sum, draft) => sum + draft.sale_count, 0) ?? 0
  if (drafts >= 3) {
    list.push({
      text: `Tienes ${count(drafts)} cotizaciones en borrador. Compártelas con su enlace público: el cliente la acepta en línea y la orden se confirma sola, sin recapturar.`,
      link: { label: 'Ver órdenes', route: '/admin/orders' }
    })
  }
  if (kpis && kpis.pending_deliveries.orders > 0) {
    list.push({
      text: `Hay ${plural(kpis.pending_deliveries.orders, 'orden por surtir', 'órdenes por surtir')}. Trabaja desde la vista «Por surtir» y confirma cada movimiento al entregar: el estado de la orden se actualiza solo.`,
      link: { label: 'Ver por surtir', route: '/admin/orders?delivery=pending' }
    })
  }
  if (snapshot && snapshot.attention.open_pickings >= 5) {
    list.push({
      text: `Hay ${count(snapshot.attention.open_pickings)} movimientos de almacén abiertos. Ciérralos el mismo día: mientras siguen abiertos, las existencias que ves no son las reales.`,
      link: { label: 'Ver movimientos', route: '/admin/pickings' }
    })
  }
  if (kpis && data.expensesPaid === 0 && kpis.totals.net_collected > 0) {
    list.push({
      text: 'Este mes no hay gastos de operación registrados. Si los capturas (renta, luz, nómina externa), el estado de resultados te dirá la utilidad real y no solo lo cobrado.',
      link: { label: 'Registrar gastos', route: '/admin/expenses' }
    })
  }
  const outflow = totalOutflow(kpis, data.expensesPaid)
  if (kpis && outflow !== null && kpis.totals.net_collected - outflow < 0) {
    list.push({
      text: 'Este mes ha salido más dinero del que entró. Abre el estado de resultados y revisa qué categoría de gasto creció: suele ser una sola.',
      link: { label: 'Ver estado de resultados', route: '/admin/reports/profit-loss' }
    })
  }
  if (snapshot && snapshot.attention.overdue_tasks >= 3) {
    list.push({
      text: `Hay ${count(snapshot.attention.overdue_tasks)} tareas vencidas en los proyectos. Reparte la carga: una tarea sin responsable o con fecha irreal se vence sola.`,
      link: { label: 'Ir al Taller', location: 'taller' }
    })
  }
  return list
}

const GENERAL_PROCESS_TIPS: Suggestion[] = [
  { text: 'Usa la búsqueda global (Ctrl+K o ⌘K) para saltar a cualquier pantalla o abrir un contacto sin pasar por los menús. Ahorra más de lo que parece.', link: { label: 'Cómo funciona', route: '/manual/command-palette' } },
  { text: 'Define los mínimos de tus productos más vendidos. Con eso, «Por reabastecer» te arma las compras y dejas de revisar existencias a ojo.', link: { label: 'Ir al Almacén', location: 'almacen' } },
  { text: 'Si una decisión se repite cada semana, conviértela en una categoría de aprobación con su flujo. Deja de depender de mensajes sueltos.', link: { label: 'Ir al Ayuntamiento', location: 'ayuntamiento' } },
  { text: 'Registra cada cobro en la orden el día que ocurre. El reporte de ventas reconoce el ingreso al cobrar, así tus números reflejan la caja real.', link: { label: 'Ir al Banco', location: 'banco' } },
  { text: 'Captura a cada cliente una sola vez en Contactos. El mismo registro sirve para el CRM, las ventas y, si aplica, Recursos Humanos.', link: { label: 'Ver contactos', route: '/admin/partners' } }
]

const talkMago = ({ data }: NpcContext, turn: number): NpcTalk => {
  const specific = processSuggestions(data)
  const noData = data.kpis === null && data.snapshot === null
  const pool = specific.length ? specific : GENERAL_PROCESS_TIPS
  const suggestion = pick(pool, turn)
  const intro = noData
    ? 'Mi bola de cristal está nublada: no pude leer los datos de tu empresa. Te dejo un consejo que siempre sirve.'
    : specific.length
      ? `Consulté mi bola de cristal y veo ${plural(specific.length, 'proceso que puedes mejorar', 'procesos que puedes mejorar')} hoy.`
      : 'Tu empresa marcha en orden: no veo nada urgente que corregir. Aun así, un mago siempre tiene un truco.'
  return {
    lines: [intro, suggestion.text],
    items: [],
    links: [suggestion.link],
    moreLabel: pool.length > 1 ? 'Otra sugerencia' : null
  }
}

// ── Caballero: productividad ─────────────────────────────────────────────────

const PRODUCTIVITY_TIPS: string[] = [
  'Empieza el día por la tarea más difícil. Lo que dejas para la tarde suele quedarse para mañana.',
  'Trabaja en bloques de 25 minutos sin interrupciones y descansa 5. Cuatro bloques seguidos merecen una pausa larga.',
  'Si algo te toma menos de dos minutos, hazlo ahora. Anotarlo y retomarlo cuesta más.',
  'Revisa tu agenda dos veces al día, no veinte. Entre revisión y revisión, cierra el correo y los avisos.',
  'Una tarea sin fecha no es una tarea, es un deseo. Ponle fecha límite aunque sea aproximada.',
  'Termina antes de empezar otra cosa. Tres tareas a medias valen menos que una terminada.',
  'Antes de cerrar la jornada, deja escritas las tres cosas con las que arrancarás mañana.',
  'Di que no, o «después», a lo que no ayuda a tus pendientes de hoy. Proteger tu tiempo también es trabajo.',
  'Agrupa lo parecido: todas las llamadas juntas, todas las aprobaciones juntas. Cambiar de tipo de tarea cansa.',
  'Si una tarea se atora, pártela en pasos de menos de una hora. Lo pequeño sí se empieza.'
]

const talkCaballero = ({ data, firstName }: NpcContext, turn: number): NpcTalk => {
  const lines: string[] = []
  const agenda = data.agenda
  if (agenda && agenda.length) {
    const overdue = agenda.filter(item => item.overdue)
    const first = overdue[0] ?? agenda.find(isUrgent) ?? agenda[0]
    lines.push(overdue.length
      ? `${firstName ? `${firstName}, t` : 'T'}ienes ${plural(overdue.length, 'pendiente atrasado', 'pendientes atrasados')}. Un caballero no carga deudas viejas: empieza por «${first?.title}».`
      : `Llevas ${plural(agenda.length, 'pendiente', 'pendientes')} y ninguno atrasado. Bien hecho. Yo empezaría por «${first?.title}».`)
  } else if (agenda) {
    lines.push('Tu lista está vacía. Aprovecha para adelantar algo importante que nadie te ha pedido todavía.')
  }
  lines.push(pick(PRODUCTIVITY_TIPS, turn))
  return {
    lines,
    items: [],
    links: agenda?.length ? [{ label: 'Ir al Tablón', location: 'tablon' }] : [],
    moreLabel: 'Otro consejo'
  }
}

// ── Héroe: activación física de 5 minutos ────────────────────────────────────

export interface RoutineStep {
  title: string
  /** Cómo hacerlo, en una o dos frases. */
  how: string
  emoji: string
  seconds: number
}

export interface ActivationRoutine {
  name: string
  steps: RoutineStep[]
}

const STEP_SECONDS = 60

/** Rutinas de cinco pasos de un minuto: se hacen junto al escritorio y sin equipo. */
export const ACTIVATION_ROUTINES: ActivationRoutine[] = [
  {
    name: 'Despertar el cuerpo',
    steps: [
      { emoji: '🙆', title: 'Cuello y hombros', how: 'De pie, inclina la cabeza despacio hacia cada hombro. Luego sube los hombros hacia las orejas y suéltalos.', seconds: STEP_SECONDS },
      { emoji: '🤸', title: 'Círculos de brazos', how: 'Brazos extendidos a los lados. Haz círculos amplios hacia adelante y, a la mitad, hacia atrás.', seconds: STEP_SECONDS },
      { emoji: '🚶', title: 'Marcha en tu lugar', how: 'Camina sin avanzar levantando bien las rodillas y moviendo los brazos.', seconds: STEP_SECONDS },
      { emoji: '🏋️', title: 'Sentadillas con silla', how: 'Baja como si fueras a sentarte hasta rozar la silla y vuelve a subir. A tu ritmo.', seconds: STEP_SECONDS },
      { emoji: '🧘', title: 'Estirar y respirar', how: 'Estira los brazos hacia el techo, entrelaza las manos e inhala profundo. Suelta el aire despacio al bajar.', seconds: STEP_SECONDS }
    ]
  },
  {
    name: 'Espalda sin tensión',
    steps: [
      { emoji: '🧍', title: 'Postura alta', how: 'De pie, pies al ancho de la cadera. Crece hacia arriba y lleva los hombros atrás y abajo.', seconds: STEP_SECONDS },
      { emoji: '↔️', title: 'Giros de torso', how: 'Manos en la cintura. Gira el torso suavemente a un lado y al otro, sin mover la cadera.', seconds: STEP_SECONDS },
      { emoji: '🙇', title: 'Flexión al frente', how: 'Dobla un poco las rodillas y deja caer el torso hacia adelante. Sube vértebra por vértebra.', seconds: STEP_SECONDS },
      { emoji: '🦵', title: 'Elevación de talones', how: 'Apóyate en la silla si lo necesitas. Sube a las puntas de los pies y baja despacio.', seconds: STEP_SECONDS },
      { emoji: '👐', title: 'Abrir el pecho', how: 'Entrelaza las manos detrás de la espalda, estira los brazos y abre el pecho mientras respiras.', seconds: STEP_SECONDS }
    ]
  },
  {
    name: 'Manos, ojos y piernas',
    steps: [
      { emoji: '👀', title: 'Descanso de la vista', how: 'Mira un punto lejano por la ventana. Parpadea despacio varias veces y mueve los ojos en círculos.', seconds: STEP_SECONDS },
      { emoji: '🖐️', title: 'Muñecas y dedos', how: 'Gira las muñecas hacia ambos lados. Abre y cierra las manos y estira cada dedo.', seconds: STEP_SECONDS },
      { emoji: '🦶', title: 'Tobillos y pantorrillas', how: 'Sentado o de pie, gira cada tobillo. Luego estira la pantorrilla apoyando el talón al frente.', seconds: STEP_SECONDS },
      { emoji: '🚶', title: 'Camina un poco', how: 'Da una vuelta por la oficina o sube y baja unos escalones. Aprovecha para rellenar tu agua.', seconds: STEP_SECONDS },
      { emoji: '🌬️', title: 'Respiración 4-4', how: 'Inhala contando hasta cuatro y exhala contando hasta cuatro. Hombros relajados.', seconds: STEP_SECONDS }
    ]
  }
]

/** Duración total de una rutina, en segundos. */
export const routineSeconds = (routine: ActivationRoutine): number =>
  routine.steps.reduce((sum, step) => sum + step.seconds, 0)

const talkHeroe = ({ now }: NpcContext, turn: number): NpcTalk => {
  // Cada día toca una rutina distinta; «otra rutina» avanza a la siguiente.
  const dayIndex = Math.floor(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 86_400_000)
  const routine = pick(ACTIVATION_ROUTINES, dayIndex + turn)
  return {
    lines: [
      '¡Alto ahí! Llevas mucho rato sentado y eso no lo arregla ningún superpoder. Dame cinco minutos.',
      `Hoy toca «${routine.name}»: cinco movimientos de un minuto, junto a tu escritorio y sin equipo.`,
      'Hazlo a tu ritmo. Si algo duele o tienes una indicación médica, sáltate ese paso.'
    ],
    items: [],
    links: [],
    moreLabel: 'Otra rutina',
    routine
  }
}

// ── Comerciante: ventas y leads ──────────────────────────────────────────────

const SALES_TIPS: string[] = [
  'Responde a un prospecto nuevo el mismo día. Quien contesta primero suele quedarse con la venta.',
  'Al terminar cada llamada, agenda la siguiente acción con fecha. Un lead sin próxima actividad es un lead olvidado.',
  'Pregunta más de lo que explicas. El cliente compra cuando siente que entendiste su problema.',
  'Manda la cotización con su enlace: sabrás cuándo la abrió y puede aceptarla en línea sin llamarte.',
  'Cuando pierdas una venta, registra el motivo. Con diez motivos anotados verás el patrón que hoy no ves.',
  'Tus mejores prospectos son tus clientes actuales. Revisa quién no compra desde hace tres meses y llámale.',
  'No des descuento a la primera objeción. Antes ofrece algo que valga más para el cliente de lo que te cuesta a ti.',
  'Da seguimiento hasta recibir un sí o un no. La mayoría de las ventas se cierran después del quinto contacto.',
  'Califica antes de cotizar: presupuesto, quién decide y para cuándo lo necesita. Te ahorra cotizaciones que nadie va a firmar.'
]

const talkComerciante = ({ data }: NpcContext, turn: number): NpcTalk => {
  const { snapshot } = data
  const lines: string[] = []
  if (!snapshot) {
    lines.push('Hoy no pude asomarme a tu embudo de ventas, así que no te diré cifras que no vi. Pero un consejo sí traigo:')
  } else {
    const { crm, attention } = snapshot
    const weighted = weightedPipeline(snapshot, data.currency) ?? 0
    lines.push(crm.open_count === 0
      ? 'No tienes leads abiertos. ¡Un puesto sin clientes no vende! Registra a tus prospectos para darles seguimiento.'
      : `Tienes ${plural(crm.open_count, 'lead abierto', 'leads abiertos')}${weighted > 0 ? `, que ponderados por probabilidad suman ${formatValleMoney(weighted, data.currency)}` : ''}. Este mes van ${plural(crm.won, 'ganado', 'ganados')} y ${plural(crm.lost, 'perdido', 'perdidos')}.`)
    const warnings: string[] = []
    if (attention.crm_overdue_activities > 0) warnings.push(plural(attention.crm_overdue_activities, 'seguimiento vencido', 'seguimientos vencidos'))
    if (attention.crm_rotting_leads > 0) warnings.push(plural(attention.crm_rotting_leads, 'lead estancado', 'leads estancados'))
    if (warnings.length) lines.push(`Ojo: hay ${warnings.join(' y ')}. La mercancía que no se mueve se echa a perder.`)
    else if (crm.open_count > 0) lines.push('Tus seguimientos van al día. Así se cuida a la clientela.')
  }
  lines.push(`Mi consejo de hoy: ${pick(SALES_TIPS, turn)}`)
  return {
    lines,
    items: [],
    links: [{ label: 'Ir a la Oficina comercial', location: 'oficina' }, { label: 'Abrir el tablero de CRM', route: '/admin/crm/kanban' }],
    moreLabel: 'Otro tip de ventas'
  }
}

// ── Sabia: qué aprender ──────────────────────────────────────────────────────

const talkSabia = ({ learning, learningTotals }: NpcContext, turn: number): NpcTalk => {
  if (!learning || !learningTotals) {
    return { lines: ['Uh, uh… mis libros aún no llegan a este valle. Vuelve cuando las lecciones estén disponibles.'], items: [], links: [], moreLabel: null }
  }
  if (learningTotals.isMaster) {
    return {
      lines: ['Uh, uh. Ya aprendiste todas las lecciones del valle. No me queda nada que enseñarte… por ahora.', 'Cuando el manual tenga guías nuevas, aquí estaré para avisarte.'],
      items: [],
      links: [],
      moreLabel: null
    }
  }
  // Primero los lugares donde falta menos para la siguiente insignia.
  const candidates = Object.values(learning)
    .filter(place => place.next && place.nextTier)
    .sort((a, b) => a.toNext - b.toNext || b.ratio - a.ratio)
  const place = pick(candidates, turn)
  const location = getValleLocation(place.location)
  const tier = BADGE_TIERS[place.nextTier as 'bronze']
  return {
    lines: [
      `Uh, uh. Llevas ${plural(learningTotals.done, 'lección', 'lecciones')} de ${count(learningTotals.lessons)} y ${plural(learningTotals.badges, 'insignia', 'insignias')}.`,
      `Te recomiendo ir a ${location?.name ?? 'ese lugar'}: te ${place.toNext === 1 ? 'falta 1 lección' : `faltan ${count(place.toNext)} lecciones`} para la insignia de ${tier.label.toLowerCase()} ${tier.emoji}.`,
      `La siguiente es «${place.next?.title}».`
    ],
    items: [],
    links: [{ label: `Ir a ${location?.name ?? 'aprender'}`, location: place.location }],
    moreLabel: candidates.length > 1 ? 'Otra recomendación' : null
  }
}

// ── Espíritu: charla al azar ─────────────────────────────────────────────────

const SPIRIT_LINES: string[] = [
  'Buuu… ¿te asusté? No. Nunca asusto a nadie. Es muy frustrante.',
  'Dicen que en este valle los árboles crecen cuando alguien cierra una tarea a tiempo. Yo no lo he comprobado, pero suena bonito.',
  'Llevo trescientos años flotando junto a este estanque y nadie me ha preguntado mi nombre. Tú tampoco. No pasa nada.',
  '¿Sabías que Bit parpadea? Yo no puedo. Las desventajas de no tener párpados.',
  'Anoche conté los peces del estanque. Son cero. Los conté dos veces para estar seguro.',
  'Si alguna vez te sientes invisible en una junta, recuerda que yo lo soy todo el tiempo y aquí sigo.',
  'Me gusta cuando el valle se nubla: nadie nota que soy transparente.',
  'Un consejo de fantasma: guarda tu trabajo seguido. Yo no guardé el mío y mírame.',
  'A veces atravieso el Banco solo para sentirme rico. No funciona.',
  'El Mago dice que sabe el futuro. Le pregunté por el mío y se puso muy serio.',
  'Qué bueno que viniste. El Caballero solo habla de productividad y el Héroe quiere que haga sentadillas. No tengo piernas.',
  'Hoy es un gran día para tomar agua. Lo sé porque vivo junto a un estanque.',
  'He visto pasar muchos avatares por aquí. El tuyo es de los que mejor camina.',
  'Te cuento un secreto: las medallas del mapa brillan más de noche. O eso quiero creer.',
  'Si el día se pone pesado, respira. Si se pone muy pesado, ve con el Capitán Pausa. Si sigue pesado, ven a platicar.',
  'Intenté abrir una tienda de sábanas blancas. Me dijeron que era conflicto de intereses.',
  'No tengo pendientes. No tengo agenda. No tengo manos. En el fondo, soy libre.',
  'Dicen que la Sabia lo sabe todo. Le pregunté por qué floto y me mandó a leer el manual.'
]

const talkEspiritu = (turn: number, seed: number): NpcTalk => ({
  // El orden cambia en cada visita, pero dentro de ella no se repite hasta agotar las frases.
  lines: [pick(SPIRIT_LINES, seed + turn * 7)],
  items: [],
  links: [],
  moreLabel: 'Dime otra cosa'
})

/**
 * Lo que dice un personaje. `turn` avanza cada vez que se le pide otra respuesta;
 * `seed` solo lo usa el Espíritu para variar entre visitas.
 */
export const buildNpcTalk = (id: NpcId, context: NpcContext, turn = 0, seed = 0): NpcTalk => {
  switch (id) {
    case 'hada': return talkHada(context)
    case 'mago': return talkMago(context, turn)
    case 'caballero': return talkCaballero(context, turn)
    case 'heroe': return talkHeroe(context, turn)
    case 'comerciante': return talkComerciante(context, turn)
    case 'sabia': return talkSabia(context, turn)
    case 'espiritu': return talkEspiritu(turn, seed)
  }
}

/** Cuántas cosas urgentes anuncia el Hada sobre su cabeza en el mapa. */
export const urgentCount = (data: ValleWorldData): number => data.agenda?.filter(isUrgent).length ?? 0
