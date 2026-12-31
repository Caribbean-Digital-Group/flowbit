/** Lo que se necesita de una persona del equipo para ofrecerla como vendedor. */
export interface SalespersonCandidate {
  partner_id: string
  partner_name: string | null
  partner_display_name: string | null
  is_active: boolean | null
  invitation_status: string | null
}

/** Equipo que puede ser vendedor (TRY-158): la misma regla que valida la base, activos y con invitación aceptada. */
export const toSalespersonOptions = (members: readonly SalespersonCandidate[]): { value: string; label: string }[] =>
  members
    .filter(m => m.is_active && m.invitation_status === 'accepted')
    .map(m => ({
      value: m.partner_id,
      label: m.partner_display_name?.trim() || m.partner_name?.trim() || 'Sin nombre'
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es-MX'))
