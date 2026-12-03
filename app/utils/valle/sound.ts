// Sonido de Valle Bit: notas, efectos y música ambiental como datos.
// No hay archivos de audio: `useValleSound` los toca con osciladores de Web Audio.
// Funciones puras, probadas en `tests/utils/valleSound.test.ts`.

/** Apagado, solo efectos, o efectos con música. */
export type SoundMode = 'off' | 'sfx' | 'music'

export const SOUND_MODES: SoundMode[] = ['off', 'sfx', 'music']

export const SOUND_MODE_LABELS: Record<SoundMode, { icon: string; label: string; next: string }> = {
  off: { icon: '🔇', label: 'Sonido apagado', next: 'Activar efectos de sonido' },
  sfx: { icon: '🔈', label: 'Efectos de sonido activados', next: 'Activar también la música' },
  music: { icon: '🎵', label: 'Efectos y música activados', next: 'Apagar el sonido' }
}

export const isSoundMode = (value: unknown): value is SoundMode =>
  typeof value === 'string' && (SOUND_MODES as string[]).includes(value)

export const nextSoundMode = (mode: SoundMode): SoundMode =>
  SOUND_MODES[(SOUND_MODES.indexOf(mode) + 1) % SOUND_MODES.length] ?? 'off'

/** Frecuencia en Hz de una nota a `semitones` de distancia del la de 440 Hz. */
export const noteFrequency = (semitones: number): number => 440 * 2 ** (semitones / 12)

export type SfxName = 'enter' | 'success' | 'error' | 'levelup'

export interface SfxDefinition {
  /** Notas en semitonos respecto al la 440, en orden. */
  notes: number[]
  /** Segundos entre notas. */
  step: number
  /** Duración de cada nota, en segundos. */
  length: number
  wave: OscillatorType
  gain: number
}

export const SFX: Record<SfxName, SfxDefinition> = {
  enter: { notes: [3, 10], step: 0.07, length: 0.12, wave: 'triangle', gain: 0.12 },
  success: { notes: [3, 7, 10, 15], step: 0.08, length: 0.16, wave: 'triangle', gain: 0.14 },
  error: { notes: [-2, -7], step: 0.12, length: 0.2, wave: 'square', gain: 0.07 },
  levelup: { notes: [3, 7, 10, 15, 19, 22, 27], step: 0.09, length: 0.22, wave: 'triangle', gain: 0.15 }
}

/** Duración total de un efecto, en segundos. */
export const sfxDuration = (sfx: SfxDefinition): number => (sfx.notes.length - 1) * sfx.step + sfx.length

/** Pulsos por minuto de la música; cada paso es una corchea. */
export const MUSIC_BPM = 96
export const MUSIC_STEP_SECONDS = 60 / MUSIC_BPM / 2

/**
 * Melodía original en do mayor pentatónico, 32 pasos en bucle.
 * Semitonos respecto al la 440; `null` es silencio.
 */
export const MELODY: (number | null)[] = [
  3, null, 7, 10, null, 7, 5, null,
  3, null, 5, 7, null, null, 0, null,
  3, null, 7, 10, null, 12, 10, null,
  7, null, 5, 3, null, null, null, null
]

/** Bajo: una nota cada cuatro pasos (do, la, fa, sol). */
export const BASS: (number | null)[] = [
  -21, null, null, null, -21, null, null, null,
  -24, null, null, null, -24, null, null, null,
  -28, null, null, null, -28, null, null, null,
  -26, null, null, null, -26, null, null, null
]

export const MUSIC_STEPS = MELODY.length
