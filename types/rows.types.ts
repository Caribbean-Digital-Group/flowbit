import type { Database, Tables } from './database.types'

type PublicTables = Database['public']['Tables']

type ComputedFieldsOf<T extends keyof PublicTables> =
  PublicTables[T] extends { ComputedFields: infer Fields extends string } ? Fields : never

/**
 * Fila de una tabla tal como la devuelve una consulta (`select('*')`, o el
 * `.select()` de un insert o update).
 *
 * `Tables<'tabla'>` incluye además los «campos calculados»: PostgREST trata como
 * columna virtual a toda función cuyo único argumento es la fila de la tabla
 * (por ejemplo `_notification_order_customer(order)`), y los tipos generados la
 * agregan a `Row`. Esas columnas solo llegan si se piden por nombre, así que una
 * fila leída con `*` no las trae. Desde supabase-js 2.121 el cliente ya las
 * excluye del resultado, y `Tables<'tabla'>` deja de coincidir (TRY-161).
 *
 * Usa `TableRow` para tipar filas leídas de tablas con campos calculados; en las
 * demás es equivalente a `Tables`.
 */
export type TableRow<T extends keyof PublicTables> = Omit<Tables<T>, ComputedFieldsOf<T>>
