import { describe, expect, it } from 'vitest'
import { toSalespersonOptions } from '../../app/utils/salesperson'

const member = (id: string, name: string, extra: object = {}) => ({
  partner_id: id, partner_name: name, partner_display_name: null, is_active: true, invitation_status: 'accepted', ...extra
})

describe('toSalespersonOptions', () => {
  it('ofrece solo al equipo activo con la invitación aceptada, en orden alfabético', () => {
    expect(toSalespersonOptions([
      member('1', 'Zoe'),
      member('2', 'Álvaro'),
      member('3', 'Pendiente', { invitation_status: 'pending' }),
      member('4', 'Baja', { is_active: false })
    ])).toEqual([{ value: '2', label: 'Álvaro' }, { value: '1', label: 'Zoe' }])
  })

  it('prefiere el nombre para mostrar y no deja la opción vacía', () => {
    expect(toSalespersonOptions([
      member('1', 'Ana López', { partner_display_name: ' Ana ' }),
      member('2', ' ')
    ])).toEqual([{ value: '1', label: 'Ana' }, { value: '2', label: 'Sin nombre' }])
  })
})
