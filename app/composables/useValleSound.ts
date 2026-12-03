import type { SfxName, SoundMode } from '~/utils/valle/sound'
import {
  BASS,
  MELODY,
  MUSIC_STEPS,
  MUSIC_STEP_SECONDS,
  SFX,
  isSoundMode,
  nextSoundMode,
  noteFrequency
} from '~/utils/valle/sound'

const STORAGE_KEY = 'flowbit:valle-sound'
/** Cada cuánto se programan notas y con cuánta anticipación, en segundos. */
const SCHEDULER_INTERVAL_MS = 100
const SCHEDULE_AHEAD = 0.3

/**
 * Sonido de Valle Bit con Web Audio: efectos cortos y música ambiental en bucle.
 * Empieza apagado. El contexto de audio se crea en el primer clic del control,
 * que es el gesto que los navegadores exigen para permitir sonido.
 */
export const useValleSound = () => {
  const mode = ref<SoundMode>('off')

  let context: AudioContext | null = null
  let master: GainNode | null = null
  let scheduler: ReturnType<typeof setInterval> | null = null
  let step = 0
  let nextStepTime = 0

  const ensureContext = (): AudioContext | null => {
    if (context) return context
    const AudioContextClass = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioContextClass) return null
    context = new AudioContextClass()
    master = context.createGain()
    master.gain.value = 0.8
    master.connect(context.destination)
    return context
  }

  /** Una nota con ataque y caída cortos, para que no haga «clic». */
  const tone = (frequency: number, start: number, length: number, wave: OscillatorType, gain: number) => {
    if (!context || !master) return
    const oscillator = context.createOscillator()
    const envelope = context.createGain()
    oscillator.type = wave
    oscillator.frequency.value = frequency
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(gain, start + 0.012)
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length)
    oscillator.connect(envelope)
    envelope.connect(master)
    oscillator.start(start)
    oscillator.stop(start + length + 0.02)
  }

  const play = (name: SfxName) => {
    if (mode.value === 'off' || !context || context.state !== 'running') return
    const sfx = SFX[name]
    const start = context.currentTime + 0.01
    sfx.notes.forEach((note, index) => tone(noteFrequency(note), start + index * sfx.step, sfx.length, sfx.wave, sfx.gain))
  }

  const scheduleMusic = () => {
    if (!context) return
    while (nextStepTime < context.currentTime + SCHEDULE_AHEAD) {
      const melody = MELODY[step]
      const bass = BASS[step]
      if (melody !== null && melody !== undefined) tone(noteFrequency(melody), nextStepTime, MUSIC_STEP_SECONDS * 1.8, 'triangle', 0.045)
      if (bass !== null && bass !== undefined) tone(noteFrequency(bass), nextStepTime, MUSIC_STEP_SECONDS * 3.5, 'sine', 0.07)
      step = (step + 1) % MUSIC_STEPS
      nextStepTime += MUSIC_STEP_SECONDS
    }
  }

  const stopMusic = () => {
    if (scheduler) clearInterval(scheduler)
    scheduler = null
  }

  const startMusic = () => {
    if (scheduler || !context || document.hidden) return
    nextStepTime = context.currentTime + 0.1
    scheduler = setInterval(scheduleMusic, SCHEDULER_INTERVAL_MS)
    scheduleMusic()
  }

  const apply = async () => {
    if (mode.value === 'off') {
      stopMusic()
      if (context?.state === 'running') await context.suspend()
      return
    }
    const audio = ensureContext()
    if (!audio) return
    try {
      if (audio.state !== 'running') await audio.resume()
    } catch {
      // El navegador aún no permite audio: sonará tras el siguiente gesto.
      return
    }
    if (mode.value === 'music') startMusic()
    else stopMusic()
  }

  /** Pasa al siguiente modo. Debe llamarse desde un clic o toque. */
  const cycle = async () => {
    mode.value = nextSoundMode(mode.value)
    try {
      window.localStorage.setItem(STORAGE_KEY, mode.value)
    } catch {
      // modo privado: la elección dura lo que dure la visita
    }
    await apply()
    if (mode.value !== 'off') play('enter')
  }

  const onVisibility = () => {
    if (document.hidden) {
      stopMusic()
      if (context?.state === 'running') void context.suspend()
    } else {
      void apply()
    }
  }

  /**
   * La elección guardada no puede sonar al cargar: el navegador exige un gesto.
   * Se retoma con el primer clic o tecla dentro del valle.
   */
  const resumeOnGesture = () => {
    window.removeEventListener('pointerdown', resumeOnGesture)
    window.removeEventListener('keydown', resumeOnGesture)
    void apply()
  }

  onMounted(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY)
      if (isSoundMode(saved)) mode.value = saved
    } catch {
      mode.value = 'off'
    }
    document.addEventListener('visibilitychange', onVisibility)
    if (mode.value !== 'off') {
      window.addEventListener('pointerdown', resumeOnGesture)
      window.addEventListener('keydown', resumeOnGesture)
    }
  })

  onBeforeUnmount(() => {
    stopMusic()
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pointerdown', resumeOnGesture)
    window.removeEventListener('keydown', resumeOnGesture)
    void context?.close()
    context = null
    master = null
  })

  return { mode, cycle, play }
}
