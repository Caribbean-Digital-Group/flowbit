import type { Tables } from './database.types'

/**
 * Alias de dominio de Valle Bit sobre los tipos generados
 * (`types/database.types.ts`).
 *
 * Las columnas salen siempre de los tipos generados: aquí no se copian. Si una
 * migración cambia una tabla `valle_*`, corre `npm run db:types` y TypeScript
 * marcará los usos que haya que ajustar.
 *
 * Solo se estrechan las dos columnas de `valle_mission` que la base guarda como
 * `text` con un CHECK. Las filas se normalizan al leerlas con `toValleMission()`
 * (`app/utils/valle/missions.ts`).
 */

export type ValleMissionDifficulty = 'easy' | 'normal' | 'hard'
export type ValleMissionStatus = 'open' | 'done' | 'cancelled'

/** Misión de Valle Bit (TRY-81). Solo lectura: se escribe con los RPC `valle_*_mission`. */
export type ValleMissionRow = Omit<Tables<'valle_mission'>, 'difficulty' | 'status'> & {
  difficulty: ValleMissionDifficulty
  status: ValleMissionStatus
}
