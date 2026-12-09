import { describe, expect, it } from 'vitest'
import { CRM_STAGE_COLORS, CRM_STAGE_PALETTE, getStagePalette, toCrmStageColor } from '../../app/utils/crm'

describe('toCrmStageColor', () => {
  it('conserva los colores del pipeline', () => {
    for (const color of CRM_STAGE_COLORS) expect(toCrmStageColor(color)).toBe(color)
  })

  it('cae a indigo con valores vacíos o desconocidos', () => {
    expect(toCrmStageColor(null)).toBe('indigo')
    expect(toCrmStageColor(undefined)).toBe('indigo')
    expect(toCrmStageColor('')).toBe('indigo')
    expect(toCrmStageColor('purple')).toBe('indigo')
    expect(toCrmStageColor('toString')).toBe('indigo')
  })
})

describe('getStagePalette', () => {
  it('devuelve la paleta del color o la de indigo', () => {
    expect(getStagePalette('teal')).toBe(CRM_STAGE_PALETTE.teal)
    expect(getStagePalette('desconocido')).toBe(CRM_STAGE_PALETTE.indigo)
  })
})
