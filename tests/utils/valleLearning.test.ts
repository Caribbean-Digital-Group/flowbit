import { describe, expect, it } from 'vitest'
import { ARTICLES } from '../../app/utils/manual/articles'
import type { DocArticle } from '../../app/utils/manual/types'
import { DEFAULT_AVATAR } from '../../app/utils/valle/avatar'
import {
  badgeName,
  badgeThresholds,
  buildChallenge,
  buildLearning,
  buildLearningRanking,
  buildLessons,
  earnedTier,
  learningTotals,
  locationForArticle,
  locationLearning,
  normalizeGuideCompletion,
  tierFor
} from '../../app/utils/valle/learning'
import { VALLE_LOCATIONS } from '../../app/utils/valle/locations'
import { emptyProgress, evaluateAchievements, normalizeProgress } from '../../app/utils/valle/progress'
import { emptyWorldData } from '../../app/utils/valle/summary'

const lessons = buildLessons(ARTICLES)

describe('lecciones por lugar', () => {
  it('toda guía del manual pertenece a exactamente un lugar', () => {
    const ids = Object.values(lessons).flat().map(lesson => lesson.id)
    expect(ids).toHaveLength(ARTICLES.length)
    expect(new Set(ids).size).toBe(ARTICLES.length)
    expect(new Set(ARTICLES.map(a => a.id)).size).toBe(ARTICLES.length)
  })

  it('todos los lugares del mapa tienen al menos una lección', () => {
    for (const location of VALLE_LOCATIONS) expect(lessons[location.id].length).toBeGreaterThan(0)
  })

  it('reparte por módulo, con las finanzas en el Banco', () => {
    const where = (id: string) => locationForArticle(ARTICLES.find(a => a.id === id) as DocArticle)
    expect(where('orders-create')).toBe('mercado')
    expect(where('expenses-create')).toBe('banco')
    expect(where('profit-loss-report')).toBe('banco')
    expect(where('crm-kanban')).toBe('oficina')
    expect(where('agenda')).toBe('tablon')
    expect(where('profile')).toBe('casa')
    expect(where('valle-bit')).toBe('plaza')
    // Un módulo que aún no tiene lugar no se pierde: va a la Plaza.
    expect(locationForArticle({ id: 'nuevo', module: 'modulo-futuro' })).toBe('plaza')
  })

  it('ordena de lo básico a lo avanzado', () => {
    const rank = { basico: 0, intermedio: 1, avanzado: 2 } as Record<string, number>
    for (const list of Object.values(lessons)) {
      const levels = list.map(lesson => rank[lesson.article.level ?? 'basico'] ?? 0)
      expect(levels).toEqual([...levels].sort((a, b) => a - b))
    }
  })
})

describe('insignias', () => {
  it('pide la cuarta parte para bronce, 60 % para plata y todo para oro', () => {
    expect(badgeThresholds(8)).toEqual({ bronze: 2, silver: 5, gold: 8 })
    expect(badgeThresholds(26)).toEqual({ bronze: 7, silver: 16, gold: 26 })
    expect(badgeThresholds(3)).toEqual({ bronze: 1, silver: 2, gold: 3 })
    expect(badgeThresholds(1)).toEqual({ bronze: 1, silver: 1, gold: 1 })
  })

  it('asigna el nivel según lo aprendido', () => {
    expect([0, 1, 2, 4, 5, 7, 8].map(done => tierFor(done, 8))).toEqual(['none', 'none', 'bronze', 'bronze', 'silver', 'silver', 'gold'])
    expect(tierFor(1, 1)).toBe('gold')
    expect(tierFor(3, 0)).toBe('none')
  })

  it('dice cuánto falta y cuál es la siguiente lección', () => {
    const list = lessons.mercado
    const first = list.slice(0, 2).map(lesson => lesson.id)
    const state = locationLearning('mercado', list, new Set(first))
    const thresholds = badgeThresholds(list.length)
    expect(state.done).toBe(2)
    expect(state.total).toBe(list.length)
    expect(state.next?.id).toBe(list[2]?.id)
    expect(state.toNext).toBe(thresholds[state.nextTier as 'silver'] - 2)
    const all = locationLearning('mercado', list, new Set(list.map(l => l.id)))
    expect(all).toMatchObject({ tier: 'gold', nextTier: null, toNext: 0, next: null, ratio: 1 })
  })

  it('una guía que ya no está en el manual no cuenta', () => {
    expect(locationLearning('mercado', lessons.mercado, new Set(['guia-borrada'])).done).toBe(0)
  })

  it('reconoce la insignia recién ganada', () => {
    expect(earnedTier('none', 'bronze')).toBe('bronze')
    expect(earnedTier('bronze', 'gold')).toBe('gold')
    expect(earnedTier('silver', 'silver')).toBeNull()
    expect(earnedTier('gold', 'silver')).toBeNull()
    expect(badgeName('gold', 'Mercado')).toBe('Maestro · Mercado')
  })

  it('totaliza y nombra «Sabio del valle» solo con oro en todo', () => {
    expect(learningTotals(buildLearning(lessons, new Set()))).toMatchObject({ done: 0, badges: 0, isMaster: false, lessons: ARTICLES.length })
    const everything = learningTotals(buildLearning(lessons, new Set(ARTICLES.map(a => a.id))))
    expect(everything).toMatchObject({ done: ARTICLES.length, gold: 12, badges: 12, isMaster: true })
    const almost = learningTotals(buildLearning(lessons, new Set(ARTICLES.slice(1).map(a => a.id))))
    expect(almost.isMaster).toBe(false)
    expect(almost.gold).toBe(11)
  })
})

describe('reto de Bit', () => {
  it('toda guía del manual tiene reto, con una sola respuesta correcta', () => {
    for (const article of ARTICLES) {
      for (const attempt of [0, 1, 2]) {
        const challenge = buildChallenge(article, ARTICLES, attempt)
        expect(challenge, `${article.id} intento ${attempt}`).not.toBeNull()
        expect(challenge!.options).toHaveLength(3)
        expect(challenge!.options.filter(option => option.correct)).toHaveLength(1)
        expect(new Set(challenge!.options.map(option => option.text)).size).toBe(3)
      }
    }
  })

  it('la respuesta correcta es de la guía y los distractores de otros lugares', () => {
    const article = ARTICLES.find(a => a.id === 'orders-create') as DocArticle
    const challenge = buildChallenge(article, ARTICLES, 0)!
    const own = new Set([...article.tips, ...(article.faqs ?? []).map(f => f.answer)])
    const sameLocation = new Set(ARTICLES.filter(a => locationForArticle(a) === 'mercado').flatMap(a => [...a.tips, ...(a.faqs ?? []).map(f => f.answer)]))
    for (const option of challenge.options) {
      if (option.correct) expect(own.has(option.text)).toBe(true)
      else expect(sameLocation.has(option.text)).toBe(false)
    }
  })

  it('es determinista por intento y cambia al reintentar', () => {
    const article = ARTICLES.find(a => (a.faqs?.length ?? 0) > 0 && a.tips.length > 0) as DocArticle
    expect(buildChallenge(article, ARTICLES, 0)).toEqual(buildChallenge(article, ARTICLES, 0))
    // Los intentos pares preguntan por un consejo; los impares, una pregunta frecuente.
    expect(buildChallenge(article, ARTICLES, 0)!.question).toContain('consejos')
    expect(article.faqs!.map(f => f.question)).toContain(buildChallenge(article, ARTICLES, 1)!.question)
  })

  it('sin material suficiente no hay reto', () => {
    const lonely = { ...(ARTICLES[0] as DocArticle), id: 'solo', tips: ['Único'], faqs: [] }
    expect(buildChallenge(lonely, [lonely], 0)).toBeNull()
    expect(buildChallenge({ ...lonely, tips: [] }, ARTICLES, 0)).toBeNull()
  })
})

describe('ranking de aprendizaje', () => {
  const members = [
    { partner_id: 'a', name: 'Ana', user_id: 'ua' },
    { partner_id: 'b', name: 'Luis', user_id: null }
  ]
  const tablon = lessons.tablon.map(l => l.id)
  const casa = lessons.casa.map(l => l.id)

  it('ordena por lecciones y desempata por insignias de oro', () => {
    const entries = buildLearningRanking([
      { partner_id: 'b', guides: 3, article_ids: lessons.mercado.slice(0, 3).map(l => l.id) },
      { partner_id: 'a', guides: 3, article_ids: [...tablon, ...casa.slice(0, 3 - tablon.length)] },
      { partner_id: 'c', guides: 1, article_ids: ['guia-borrada'] }
    ], members, { ua: DEFAULT_AVATAR }, 'b', lessons)
    expect(entries.map(e => [e.name, e.position, e.lessons])).toEqual([['Ana', 1, 3], ['Luis', 2, 3]])
    expect(entries[0]).toMatchObject({ avatar: DEFAULT_AVATAR, isMe: false })
    expect(entries[0]!.gold).toBeGreaterThan(entries[1]!.gold)
    expect(entries[1]).toMatchObject({ isMe: true, avatar: null })
  })

  it('quien no ha aprendido nada no aparece, salvo yo', () => {
    const entries = buildLearningRanking([{ partner_id: 'b', guides: 0, article_ids: [] }], members, {}, 'b', lessons)
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ name: 'Luis', lessons: 0, badges: 0 })
  })
})

describe('progreso con lecciones', () => {
  it('lee el conteo de guías y sus topes', () => {
    const progress = normalizeProgress({ guides: 12, guide_xp_today: 40, guide_daily_cap: 100, recent: [{ kind: 'guide', xp: 10, label: 'orders-list', at: 'x' }] })
    expect(progress).toMatchObject({ guides: 12, guide_xp_today: 40, guide_daily_cap: 100 })
    expect(progress.recent[0]?.kind).toBe('guide')
    expect(emptyProgress().guide_daily_cap).toBe(100)
  })

  it('desbloquea los logros de estudio', () => {
    const keys = (guides: number) => evaluateAchievements({ ...emptyProgress(), guides }, emptyWorldData()).filter(a => a.unlocked).map(a => a.key)
    expect(keys(0)).toEqual([])
    expect(keys(1)).toEqual(['guides-1'])
    expect(keys(40)).toEqual(['guides-1', 'guides-10', 'guides-40'])
  })
})

describe('normalizeGuideCompletion', () => {
  it('lee la respuesta del RPC', () => {
    expect(normalizeGuideCompletion({ completed: true, already: false, xp: 10 }))
      .toEqual({ completed: true, already: false, xp: 10 })
    expect(normalizeGuideCompletion({ completed: true, already: true, xp: 0 }))
      .toEqual({ completed: true, already: true, xp: 0 })
  })

  it('acepta el XP como texto y descarta valores inválidos', () => {
    expect(normalizeGuideCompletion({ completed: true, xp: '10' }).xp).toBe(10)
    expect(normalizeGuideCompletion({ completed: true, xp: -5 }).xp).toBe(0)
    expect(normalizeGuideCompletion({ completed: true, xp: 'mucho' }).xp).toBe(0)
  })

  it('trata cualquier forma inesperada como no registrada', () => {
    for (const value of [null, undefined, 'ok', 3, [], [{ completed: true }]]) {
      expect(normalizeGuideCompletion(value)).toEqual({ completed: false, already: false, xp: 0 })
    }
  })
})
