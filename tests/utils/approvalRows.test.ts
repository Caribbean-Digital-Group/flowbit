import { describe, expect, it } from 'vitest'
import type { Tables } from '../../types/database.types'
import {
  parseApprovalCondition,
  parseApprovalFieldSchema,
  parseApprovalFieldValues,
  parseApprovalTemplatePayload,
  toApprovalFlowStepApproverRow,
  toApprovalFlowStepRow,
  toApprovalRequestApproverRow,
  toApprovalRequestRow,
  toApprovalRequestStepRow,
  toApprovalRequestTemplateRow,
  toApprovalSettingsRow
} from '../../app/utils/approvalRows'

type ApprovalTable =
  | 'approval_settings' | 'approval_flow_step' | 'approval_flow_step_approver' | 'approval_request'
  | 'approval_request_step' | 'approval_request_approver' | 'approval_request_template'

/** Las pruebas solo llenan las columnas que se normalizan; el resto se copia tal cual. */
const row = <T extends ApprovalTable>(_table: T, values: Partial<Tables<T>>): Tables<T> =>
  ({ id: 'r1', company_id: 'co1', ...values }) as Tables<T>

describe('parseApprovalFieldSchema', () => {
  it('conserva los campos válidos y descarta los incompletos', () => {
    expect(parseApprovalFieldSchema([
      { key: 'monto', label: 'Monto', type: 'money', required: true },
      { key: 'area', label: 'Área', type: 'select', options: ['A', 2, 'B'], help: 'Elige una' },
      { key: 'raro', label: 'Raro', type: 'firma' },
      { label: 'Sin clave' },
      'texto'
    ])).toEqual([
      { key: 'monto', label: 'Monto', type: 'money', required: true },
      { key: 'area', label: 'Área', type: 'select', options: ['A', 'B'], help: 'Elige una' },
      { key: 'raro', label: 'Raro', type: 'text' }
    ])
  })

  it('devuelve una lista vacía si no es un arreglo', () => {
    expect(parseApprovalFieldSchema({})).toEqual([])
    expect(parseApprovalFieldSchema(null)).toEqual([])
  })
})

describe('parseApprovalCondition', () => {
  it('lee match y reglas, y descarta operadores desconocidos', () => {
    expect(parseApprovalCondition({
      match: 'any',
      rules: [
        { field: 'amount', op: 'gt', value: 1000 },
        { field: 'area', op: 'in', value: ['A', 'B', true] },
        { field: 'nota', op: 'empty' },
        { field: 'x', op: 'regex', value: '.*' }
      ]
    })).toEqual({
      match: 'any',
      rules: [
        { field: 'amount', op: 'gt', value: 1000 },
        { field: 'area', op: 'in', value: ['A', 'B'] },
        { field: 'nota', op: 'empty' }
      ]
    })
  })

  it('usa match "all" por defecto y null si no hay reglas', () => {
    expect(parseApprovalCondition({ rules: [] })).toEqual({ match: 'all', rules: [] })
    expect(parseApprovalCondition(null)).toBeNull()
    expect(parseApprovalCondition({ match: 'any' })).toBeNull()
  })
})

describe('parseApprovalFieldValues', () => {
  it('conserva escalares y rangos de fecha', () => {
    expect(parseApprovalFieldValues({
      monto: 1200,
      nota: 'ok',
      urgente: true,
      vacio: null,
      periodo: { from: '2026-12-01', to: 2 },
      lista: ['a']
    })).toEqual({
      monto: 1200,
      nota: 'ok',
      urgente: true,
      vacio: null,
      periodo: { from: '2026-12-01' }
    })
    expect(parseApprovalFieldValues([1])).toEqual({})
  })
})

describe('parseApprovalTemplatePayload', () => {
  it('conserva solo las claves conocidas con su tipo', () => {
    expect(parseApprovalTemplatePayload({
      title: 'Compra mensual',
      amount: '50',
      priority: 'altísima',
      lines: [{ concept: 'Papel', quantity: 2, unit_price: 10 }, 'x'],
      field_values: { area: 'A' },
      otro: 1
    })).toEqual({
      title: 'Compra mensual',
      amount: null,
      priority: 'normal',
      lines: [{ concept: 'Papel', quantity: 2, unit_price: 10 }],
      field_values: { area: 'A' }
    })
  })
})

describe('normalizadores de filas', () => {
  it('conservan los valores conocidos', () => {
    expect(toApprovalSettingsRow(row('approval_settings', { self_approval_fallback: 'owners', escalation_action: 'auto_reject' })))
      .toMatchObject({ self_approval_fallback: 'owners', escalation_action: 'auto_reject' })
    expect(toApprovalFlowStepRow(row('approval_flow_step', { mode: 'quorum', condition: null })))
      .toMatchObject({ mode: 'quorum', condition: null })
    expect(toApprovalFlowStepApproverRow(row('approval_flow_step_approver', { kind: 'manager_chain' })).kind).toBe('manager_chain')
    expect(toApprovalRequestRow(row('approval_request', { priority: 'urgent', field_values: { a: 1 }, status: 'published' })))
      .toMatchObject({ priority: 'urgent', field_values: { a: 1 }, status: 'published' })
    expect(toApprovalRequestStepRow(row('approval_request_step', { mode: 'any', status: 'active' })))
      .toMatchObject({ mode: 'any', status: 'active' })
    expect(toApprovalRequestApproverRow(row('approval_request_approver', { status: 'approved' })).status).toBe('approved')
    expect(toApprovalRequestTemplateRow(row('approval_request_template', { recurrence: 'monthly', payload: {} })))
      .toMatchObject({ recurrence: 'monthly', payload: {} })
  })

  it('usan el valor conservador ante un valor desconocido', () => {
    expect(toApprovalSettingsRow(row('approval_settings', { self_approval_fallback: 'x', escalation_action: 'x' })))
      .toMatchObject({ self_approval_fallback: 'next_level', escalation_action: 'remind' })
    expect(toApprovalFlowStepRow(row('approval_flow_step', { mode: 'x', condition: 'x' })))
      .toMatchObject({ mode: 'all', condition: null })
    expect(toApprovalFlowStepApproverRow(row('approval_flow_step_approver', { kind: 'x' })).kind).toBe('owners')
    expect(toApprovalRequestRow(row('approval_request', { priority: 'x', field_values: 'x' })))
      .toMatchObject({ priority: 'normal', field_values: {} })
    expect(toApprovalRequestStepRow(row('approval_request_step', { mode: 'x', status: 'x' })))
      .toMatchObject({ mode: 'all', status: 'waiting' })
    expect(toApprovalRequestApproverRow(row('approval_request_approver', { status: 'x' })).status).toBe('cancelled')
    expect(toApprovalRequestTemplateRow(row('approval_request_template', { recurrence: 'daily', payload: [] })))
      .toMatchObject({ recurrence: null, payload: {} })
  })
})
