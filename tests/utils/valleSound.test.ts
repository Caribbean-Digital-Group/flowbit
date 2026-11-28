import { describe, expect, it } from 'vitest'
import {
  BASS,
  MELODY,
  MUSIC_STEPS,
  MUSIC_STEP_SECONDS,
  SFX,
  SOUND_MODE_LABELS,
  isSoundMode,
  nextSoundMode,
  noteFrequency,
  sfxDuration
} from '../../app/utils/valle/sound'
import { buildLocationLocks } from '../../app/utils/valle/progress'
import { emptyWorldData } from '../../app/utils/valle/summary'
import { FEATURE_ICON_PATHS, FEATURE_MODULES } from '../../app/utils/features'
import { ARTICLES } from '../../app/utils/manual/articles'

describe('sonido', () => {
  it('el control recorre apagado, efectos y música', () => {
    expect(nextSoundMode('off')).toBe('sfx')
    expect(nextSoundMode('sfx')).toBe('music')
    expect(nextSoundMode('music')).toBe('off')
    expect(isSoundMode('music')).toBe(true)
    expect(isSoundMode('loud')).toBe(false)
    expect(isSoundMode(null)).toBe(false)
    expect(Object.keys(SOUND_MODE_LABELS)).toEqual(['off', 'sfx', 'music'])
  })

  it('calcula frecuencias por semitonos desde el la 440', () => {
    expect(noteFrequency(0)).toBe(440)
    expect(noteFrequency(12)).toBeCloseTo(880)
    expect(noteFrequency(-12)).toBeCloseTo(220)
    expect(noteFrequency(3)).toBeCloseTo(523.25, 1)
  })

  it('los efectos son breves y de volumen moderado', () => {
    for (const sfx of Object.values(SFX)) {
      expect(sfx.notes.length).toBeGreaterThan(0)
      expect(sfxDuration(sfx)).toBeLessThan(1)
      expect(sfx.gain).toBeLessThanOrEqual(0.2)
      for (const note of sfx.notes) expect(noteFrequency(note)).toBeGreaterThan(100)
    }
  })

  it('melodía y bajo miden lo mismo y se quedan en rangos audibles', () => {
    expect(MELODY).toHaveLength(MUSIC_STEPS)
    expect(BASS).toHaveLength(MUSIC_STEPS)
    expect(MUSIC_STEP_SECONDS).toBeGreaterThan(0.2)
    for (const note of [...MELODY, ...BASS]) {
      if (note === null) continue
      expect(noteFrequency(note)).toBeGreaterThan(80)
      expect(noteFrequency(note)).toBeLessThan(1200)
    }
  })
})

describe('lugares con candado', () => {
  const READY = { loaded: true, isAdmin: true }

  it('quien no es owner ni admin ve la Tesorería con candado, incluso antes de cargar', () => {
    expect(Object.keys(buildLocationLocks(emptyWorldData(), { loaded: false, isAdmin: false }))).toEqual(['tesoreria'])
    expect(buildLocationLocks(emptyWorldData(), { loaded: false, isAdmin: true })).toEqual({})
  })

  it('mientras carga, un dato vacío no es «sin acceso»', () => {
    expect(buildLocationLocks(emptyWorldData(), { loaded: false, isAdmin: true })).toEqual({})
  })

  it('una lectura fallida marca los lugares que dependen de ella', () => {
    const locks = buildLocationLocks(emptyWorldData(), READY)
    expect(Object.keys(locks).sort()).toEqual(['almacen', 'ayuntamiento', 'banco', 'mercado', 'oficina', 'taller', 'tienda'])
    // Plaza, Tablón, Gremio y la casa no dependen de esas lecturas.
    expect(locks.plaza ?? locks.tablon ?? locks.gremio ?? locks.casa).toBeUndefined()
  })

  it('el Almacén solo se marca si tampoco se pudo leer el stock bajo', () => {
    expect(buildLocationLocks({ ...emptyWorldData(), lowStock: 0 }, READY).almacen).toBeUndefined()
  })
})

describe('página de funcionalidad de Valle Bit', () => {
  const feature = FEATURE_MODULES.find(module => module.slug === 'valle-bit')

  it('existe, con icono y textos dentro de los límites de buscadores', () => {
    expect(feature).toBeDefined()
    expect(FEATURE_ICON_PATHS[feature!.icon]).toBeTruthy()
    expect(feature!.seoTitle.length).toBeLessThanOrEqual(60)
    expect(feature!.seoDescription.length).toBeLessThanOrEqual(160)
  })

  it('enlaza a guías y módulos que existen', () => {
    const articleIds = new Set(ARTICLES.map(article => article.id))
    const slugs = new Set(FEATURE_MODULES.map(module => module.slug))
    for (const id of feature!.manualArticles) expect(articleIds.has(id)).toBe(true)
    for (const slug of feature!.related) expect(slugs.has(slug)).toBe(true)
  })
})
