import { describe, expect, it } from 'vitest'
import { formatCalendarDate, parseCalendarDate } from '../../app/utils/dates'

// Las aserciones usan los componentes locales del Date, así que valen en cualquier zona.
// Para reproducir el caso de México: `TZ=America/Mexico_City npm test`.

describe('parseCalendarDate', () => {
  it('lee una columna DATE como medianoche local, sin correr el día', () => {
    const date = parseCalendarDate('2026-12-16')
    expect(date).not.toBeNull()
    expect(date?.getFullYear()).toBe(2026)
    expect(date?.getMonth()).toBe(11)
    expect(date?.getDate()).toBe(16)
    expect(date?.getHours()).toBe(0)
  })

  it('respeta el primer día del año y los bisiestos', () => {
    expect(parseCalendarDate('2027-01-01')?.getDate()).toBe(1)
    expect(parseCalendarDate('2028-02-29')?.getMonth()).toBe(1)
    expect(parseCalendarDate('2028-02-29')?.getDate()).toBe(29)
  })

  it('lee un timestamp completo tal cual', () => {
    const iso = '2026-12-16T03:30:00Z'
    expect(parseCalendarDate(iso)?.getTime()).toBe(new Date(iso).getTime())
  })

  it('acepta un Date y lo devuelve sin cambios', () => {
    const date = new Date(2026, 5, 1, 10)
    expect(parseCalendarDate(date)).toBe(date)
  })

  it('devuelve null con valores vacíos o inválidos', () => {
    expect(parseCalendarDate(null)).toBeNull()
    expect(parseCalendarDate(undefined)).toBeNull()
    expect(parseCalendarDate('')).toBeNull()
    expect(parseCalendarDate('no es fecha')).toBeNull()
    expect(parseCalendarDate(new Date('x'))).toBeNull()
  })
})

describe('formatCalendarDate', () => {
  it('muestra el mismo día guardado en la base', () => {
    const expected = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium' }).format(new Date(2026, 11, 16))
    expect(formatCalendarDate('2026-12-16')).toBe(expected)
    expect(formatCalendarDate('2026-12-16')).toContain('16')
  })

  it('acepta opciones de formato', () => {
    expect(formatCalendarDate('2026-03-05', { year: 'numeric', month: '2-digit', day: '2-digit' })).toBe('05/03/2026')
  })

  it('usa el texto de respaldo cuando no hay fecha', () => {
    expect(formatCalendarDate(null)).toBe('—')
    expect(formatCalendarDate('', { dateStyle: 'medium' }, '')).toBe('')
    expect(formatCalendarDate('basura')).toBe('—')
  })
})
