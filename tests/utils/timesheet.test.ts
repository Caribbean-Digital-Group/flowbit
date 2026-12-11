import { describe, expect, it } from 'vitest'
import {
  addDaysToKey,
  buildWeekGrid,
  formatLoggedHours,
  formatHoursClock,
  groupEntriesByDay,
  groupEntriesByTask,
  hoursProgress,
  parseHoursInput,
  shiftWeek,
  sumBillableHours,
  sumHours,
  weekRange,
  type TimesheetEntryLike
} from '../../app/utils/timesheet'

const entry = (overrides: Partial<TimesheetEntryLike>): TimesheetEntryLike => ({
  task_id: 't1',
  work_date: '2026-12-07',
  hours: 1,
  billable: true,
  active: true,
  ...overrides
})

describe('weekRange', () => {
  it('empieza en lunes y termina en domingo', () => {
    // 2026-12-10 es jueves
    const range = weekRange('2026-12-10')
    expect(range.start).toBe('2026-12-07')
    expect(range.end).toBe('2026-12-13')
    expect(range.days).toEqual([
      '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'
    ])
  })

  it('un domingo pertenece a la semana que empezó el lunes anterior', () => {
    expect(weekRange('2026-12-13').start).toBe('2026-12-07')
  })

  it('un lunes es el inicio de su propia semana', () => {
    expect(weekRange('2026-12-07').start).toBe('2026-12-07')
  })

  it('cruza meses y años', () => {
    const range = weekRange('2027-01-01') // viernes
    expect(range.start).toBe('2026-12-28')
    expect(range.end).toBe('2027-01-03')
  })

  it('acepta un Date en hora local', () => {
    expect(weekRange(new Date(2026, 11, 11, 23, 30)).start).toBe('2026-12-07')
  })
})

describe('addDaysToKey / shiftWeek', () => {
  it('suma días cruzando el fin de mes', () => {
    expect(addDaysToKey('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDaysToKey('2026-12-01', -1)).toBe('2026-11-30')
  })

  it('mueve semanas completas y regresa el lunes', () => {
    expect(shiftWeek('2026-12-10', 1)).toBe('2026-12-14')
    expect(shiftWeek('2026-12-10', -1)).toBe('2026-11-30')
    expect(shiftWeek('2026-12-07', 0)).toBe('2026-12-07')
  })
})

describe('sumHours / sumBillableHours', () => {
  it('ignora registros archivados y redondea a centésimos', () => {
    const entries = [
      entry({ hours: 0.1 }),
      entry({ hours: '0.2' }),
      entry({ hours: 5, active: false })
    ]
    expect(sumHours(entries)).toBe(0.3)
  })

  it('separa las horas facturables', () => {
    const entries = [entry({ hours: 2 }), entry({ hours: 1.5, billable: false }), entry({ hours: 1, billable: null })]
    expect(sumHours(entries)).toBe(4.5)
    expect(sumBillableHours(entries)).toBe(3)
  })
})

describe('groupEntriesByDay / groupEntriesByTask', () => {
  it('agrupa solo los registros activos', () => {
    const entries = [
      entry({ task_id: 'a', work_date: '2026-12-07' }),
      entry({ task_id: 'b', work_date: '2026-12-07' }),
      entry({ task_id: 'a', work_date: '2026-12-08' }),
      entry({ task_id: 'c', work_date: '2026-12-09', active: false })
    ]
    const byDay = groupEntriesByDay(entries)
    expect(Object.keys(byDay).sort()).toEqual(['2026-12-07', '2026-12-08'])
    expect(byDay['2026-12-07']).toHaveLength(2)

    const byTask = groupEntriesByTask(entries)
    expect(Object.keys(byTask).sort()).toEqual(['a', 'b'])
    expect(byTask.a).toHaveLength(2)
  })
})

describe('buildWeekGrid', () => {
  const { days } = weekRange('2026-12-07')

  it('arma la cuadrícula tarea × día con totales', () => {
    const grid = buildWeekGrid([
      entry({ task_id: 'a', work_date: '2026-12-07', hours: 2 }),
      entry({ task_id: 'a', work_date: '2026-12-07', hours: 1.5 }),
      entry({ task_id: 'b', work_date: '2026-12-08', hours: 3, billable: false }),
      entry({ task_id: 'a', work_date: '2026-12-13', hours: 1 })
    ], days)

    expect(grid.rows.map(r => r.taskId)).toEqual(['a', 'b'])
    expect(grid.rows[0]?.hoursByDay['2026-12-07']).toBe(3.5)
    expect(grid.rows[0]?.hoursByDay['2026-12-09']).toBe(0)
    expect(grid.rows[0]?.total).toBe(4.5)
    expect(grid.dayTotals['2026-12-08']).toBe(3)
    expect(Object.keys(grid.dayTotals)).toHaveLength(7)
    expect(grid.total).toBe(7.5)
    expect(grid.billable).toBe(4.5)
  })

  it('descarta registros fuera de la semana y archivados', () => {
    const grid = buildWeekGrid([
      entry({ work_date: '2026-12-06', hours: 8 }),
      entry({ work_date: '2026-12-14', hours: 8 }),
      entry({ work_date: '2026-12-10', hours: 8, active: false })
    ], days)
    expect(grid.rows).toHaveLength(0)
    expect(grid.total).toBe(0)
  })

  it('respeta el orden de tareas indicado', () => {
    const grid = buildWeekGrid([
      entry({ task_id: 'a' }),
      entry({ task_id: 'z' }),
      entry({ task_id: 'm' })
    ], days, ['z', 'm'])
    expect(grid.rows.map(r => r.taskId)).toEqual(['z', 'm', 'a'])
  })
})

describe('hoursProgress', () => {
  it('sin estimación no calcula porcentaje', () => {
    expect(hoursProgress(3, 0)).toMatchObject({ status: 'no_estimate', percent: null, barPercent: 100 })
    expect(hoursProgress(0, null)).toMatchObject({ status: 'no_estimate', barPercent: 0 })
  })

  it('verde por debajo del 80 %', () => {
    expect(hoursProgress(4, 10)).toEqual({
      logged: 4, estimated: 10, remaining: 6, overrun: 0, percent: 40, barPercent: 40, status: 'ok'
    })
  })

  it('ámbar desde el 80 % y hasta lo estimado', () => {
    expect(hoursProgress(8, 10).status).toBe('warning')
    expect(hoursProgress(10, 10).status).toBe('warning')
  })

  it('rojo al pasarse, con la barra topada en 100', () => {
    expect(hoursProgress('12.5', '10')).toMatchObject({ status: 'over', percent: 125, barPercent: 100, overrun: 2.5, remaining: 0 })
  })
})

describe('formatLoggedHours / formatHoursClock', () => {
  it('formatea horas con hasta dos decimales', () => {
    expect(formatLoggedHours(1.5)).toBe('1.5 h')
    expect(formatLoggedHours(0)).toBe('0 h')
    expect(formatLoggedHours('2.333')).toBe('2.33 h')
    expect(formatLoggedHours(null)).toBe('0 h')
  })

  it('muestra horas como reloj', () => {
    expect(formatHoursClock(1.5)).toBe('1:30')
    expect(formatHoursClock(0.25)).toBe('0:15')
    expect(formatHoursClock(8)).toBe('8:00')
  })
})

describe('parseHoursInput', () => {
  it('acepta punto, coma y formato reloj', () => {
    expect(parseHoursInput('1.5')).toBe(1.5)
    expect(parseHoursInput('1,5')).toBe(1.5)
    expect(parseHoursInput('1:30')).toBe(1.5)
    expect(parseHoursInput('0:20')).toBe(0.33)
    expect(parseHoursInput(2)).toBe(2)
  })

  it('rechaza vacíos, ceros, negativos, texto y más de 24 horas', () => {
    expect(parseHoursInput('')).toBeNull()
    expect(parseHoursInput(null)).toBeNull()
    expect(parseHoursInput('0')).toBeNull()
    expect(parseHoursInput('-1')).toBeNull()
    expect(parseHoursInput('abc')).toBeNull()
    expect(parseHoursInput('24.5')).toBeNull()
    expect(parseHoursInput('24')).toBe(24)
    expect(parseHoursInput('1:75')).toBeNull()
  })
})
