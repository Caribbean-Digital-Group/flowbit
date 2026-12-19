import type { SupabaseClient } from '@supabase/supabase-js'
import type { SalesSettingsDatabase, SalesSettingsRow, SalesSettingsUpdate } from '~/types/salesSettings.types'
import { readDefaultTerms, validateDefaultTerms, type DefaultOrderTerms } from '~/utils/orderTerms'

/**
 * Ajustes de ventas por empresa (`sales_settings`): bloqueo opcional por
 * límite de crédito (TRY-45) y términos predeterminados de órdenes (TRY-129). Sin fila = valores por defecto
 * (bloqueo apagado). La lee todo el equipo; solo owner/admin la escriben (RLS).
 *
 * El cast del cliente es temporal hasta regenerar database.types.ts.
 */
export const useSalesSettings = () => {
  const supabase = useSupabase() as unknown as SupabaseClient<SalesSettingsDatabase>

  /** Ajustes de la empresa, o `null` si no hay fila o la consulta falla. */
  const getByCompany = async (companyId: string): Promise<SalesSettingsRow | null> => {
    if (!companyId) return null
    const { data, error } = await supabase
      .from('sales_settings')
      .select('*')
      .eq('company_id', companyId)
      .maybeSingle()
    if (error) {
      console.error('Error fetching sales settings:', error)
      return null
    }
    return data
  }

  /** ¿La empresa bloquea ventas que exceden el límite de crédito? Falso ante cualquier error. */
  const isCreditLimitBlockEnabled = async (companyId: string): Promise<boolean> =>
    Boolean((await getByCompany(companyId))?.block_over_credit_limit)

  /**
   * Guarda campos de `sales_settings` y crea la fila si no existe. Devuelve un
   * mensaje de error en español, o `null` si se guardó.
   */
  const saveSettings = async (companyId: string, patch: SalesSettingsUpdate): Promise<string | null> => {
    if (!companyId) return 'Selecciona una empresa.'
    const user = await useSupabaseUser()
    const existing = await getByCompany(companyId)
    const { error } = existing
      ? await supabase
          .from('sales_settings')
          .update({ ...patch, updated_by: user?.id ?? null })
          .eq('id', existing.id)
          .eq('company_id', companyId)
          .select('id')
          .single()
      : await supabase
          .from('sales_settings')
          .insert({
            ...patch,
            company_id: companyId,
            created_by: user?.id ?? null,
            updated_by: user?.id ?? null
          })
          .select('id')
          .single()
    if (error) {
      console.error('Error saving sales settings:', error)
      // 42501: RLS rechazó el INSERT; PGRST116: el UPDATE no tocó filas (RLS).
      if (error.code === '42501' || error.code === 'PGRST116') return 'Solo el owner o un admin pueden cambiar este ajuste.'
      // 42703 / PGRST204: falta una columna (migración de TRY-129 sin aplicar).
      if (error.code === '42P01' || error.code === 'PGRST205' || error.code === '42703' || error.code === 'PGRST204') {
        return 'La base de datos aún no tiene este ajuste. Aplica las migraciones pendientes con «npm run db:push».'
      }
      if (error.code === '23514') return 'El texto es demasiado largo.'
      return 'No se pudo guardar el ajuste. Intenta de nuevo.'
    }
    return null
  }

  /** Activa o apaga el bloqueo por límite de crédito. */
  const setCreditLimitBlock = (companyId: string, enabled: boolean): Promise<string | null> =>
    saveSettings(companyId, { block_over_credit_limit: enabled })

  /** Textos predeterminados de venta y compra (TRY-129). Ambos opcionales; vacío = sin texto. */
  const getDefaultTerms = async (companyId: string): Promise<DefaultOrderTerms> =>
    readDefaultTerms(await getByCompany(companyId))

  /** Guarda los textos predeterminados. Recorta espacios; un texto vacío se guarda como `null`. */
  const setDefaultTerms = (companyId: string, terms: DefaultOrderTerms): Promise<string | null> => {
    const invalid = validateDefaultTerms(terms.sale) ?? validateDefaultTerms(terms.purchase)
    if (invalid) return Promise.resolve(invalid)
    return saveSettings(companyId, {
      default_sale_terms: terms.sale.trim() || null,
      default_purchase_terms: terms.purchase.trim() || null
    })
  }

  return { getByCompany, isCreditLimitBlockEnabled, setCreditLimitBlock, getDefaultTerms, setDefaultTerms }
}
