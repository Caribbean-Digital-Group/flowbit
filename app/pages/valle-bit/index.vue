<script setup lang="ts">
import type { AvatarConfig } from '~/utils/valle/avatar'
import type { LocationSummary } from '~/utils/valle/summary'
import { buildLocationSummary, buildScoreboard } from '~/utils/valle/summary'
import type { LocationId } from '~/utils/valle/types'
import { VALLE_LOCATIONS, getValleLocation } from '~/utils/valle/locations'
import type { RankingPeriod, RankingRow, SeenProgress } from '~/utils/valle/progress'
import { SOUND_MODE_LABELS } from '~/utils/valle/sound'
import { ARTICLES } from '~/utils/manual/articles'
import type { NpcId } from '~/utils/valle/npcs'
import { VALLE_NPCS, buildNpcTalk, getValleNpc, urgentCount } from '~/utils/valle/npcs'
import type { LearningRankingRow, Lesson } from '~/utils/valle/learning'
import {
  BADGE_TIERS,
  MASTER_BADGE,
  badgeName,
  buildLearning,
  buildLearningRanking,
  buildLessons,
  earnedTier,
  learningTotals
} from '~/utils/valle/learning'
import {
  buildLocationAlerts,
  buildLocationLocks,
  buildLocationStates,
  buildRanking,
  detectCelebrations,
  emptyProgress,
  evaluateAchievements,
  levelFor,
  rankingSince,
  toSeenProgress,
  weatherFor
} from '~/utils/valle/progress'

definePageMeta({ layout: 'valle' })

useHead({ title: 'Valle Bit · Flowbit' })

type ViewMode = 'map' | 'list'
const VIEW_MODE_KEY = 'flowbit:valle-view'

interface GameCanvasApi {
  walkTo: (id: LocationId) => void
  walkToNpc: (id: NpcId) => void
  interact: () => void
  setJoystick: (x: number, y: number) => void
}

const authStore = useAuthStore()
const { selectedCompanyId, selectedCompany } = storeToRefs(authStore)
const route = useRoute()
const { data, isLoading, members, openMissions, load, loadLocation, refreshAfterAction, ensureMembers } = useValleWorld()
const { getProjectsByCompany } = useProject()
const { getProgress, getRanking, getTeamAvatars, isUnavailable: progressUnavailable } = useValleProgress()
const {
  dialog, dialogBusy, dialogError, busyItemId, toast, notify,
  run: runAction, openMissionForm, openTaskForm, confirmDialog, closeDialog
} = useValleActions({
  companyId: selectedCompanyId,
  openMissions,
  refresh: async () => {
    await refreshAfterAction(selectedCompanyId.value)
    await loadProgress(true)
    if (rankingLoaded.value) void loadRanking()
  }
})

// ── Progresión: experiencia, nivel, logros y ranking ─────────────────────────
const progress = ref(emptyProgress())
const isProgressReady = ref(false)
const rankingRows = ref<RankingRow[]>([])
const rankingPeriod = ref<RankingPeriod>('week')
const rankingLoaded = ref(false)
const isRankingLoading = ref(false)
const teamAvatars = ref<Record<string, AvatarConfig>>({})
let celebrationTimer: ReturnType<typeof setTimeout> | null = null

const level = computed(() => levelFor(progress.value.xp))
const achievements = computed(() => evaluateAchievements(progress.value, data.value))
const showProgress = computed(() => isProgressReady.value && !progressUnavailable.value)

// ── Mundo vivo: lo que el mapa refleja de los datos ──────────────────────────
const alerts = computed(() => buildLocationAlerts(data.value))
const locationStates = computed(() => buildLocationStates(data.value))
const weather = computed(() => weatherFor(data.value))
/** `true` cuando ya terminó la primera carga: antes de eso un dato vacío no significa «sin acceso». */
const hasLoadedWorld = ref(false)
const locks = computed(() => buildLocationLocks(data.value, {
  loaded: hasLoadedWorld.value && !isLoading.value && !!selectedCompanyId.value,
  isAdmin: authStore.isSelectedCompanyAdmin
}))

/** Avatares del equipo; el propio sale de lo que se está usando, aunque aún no se haya sincronizado. */
const avatarsByUser = computed(() => {
  const userId = authStore.user?.id
  return userId ? { ...teamAvatars.value, [userId]: avatar.value } : teamAvatars.value
})

const activeMembers = computed(() =>
  members.value.filter(member => member.invitation_status === 'accepted' && member.is_active))

const rankingEntries = computed(() => buildRanking(
  rankingRows.value,
  activeMembers.value.map(member => ({
    partner_id: member.partner_id,
    name: member.partner_display_name || member.partner_name,
    user_id: member.partner_user_id
  })),
  avatarsByUser.value,
  authStore.partner?.id ?? null
))

const teamPeople = computed(() =>
  activeMembers.value
    .map(member => ({
      id: member.partner_id,
      name: member.partner_display_name || member.partner_name,
      avatar: (member.partner_user_id && avatarsByUser.value[member.partner_user_id]) || null,
      isMe: member.partner_id === authStore.partner?.id
    }))
    .sort((a, b) => Number(b.isMe) - Number(a.isMe) || a.name.localeCompare(b.name, 'es')))

const seenKey = (companyId: string) => `flowbit:valle-seen:${companyId}`

const readSeen = (companyId: string): SeenProgress | null => {
  try {
    const raw = window.localStorage.getItem(seenKey(companyId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SeenProgress>
    return { level: Number(parsed.level) || 1, achievements: Array.isArray(parsed.achievements) ? parsed.achievements.map(String) : [] }
  } catch {
    return null
  }
}

const writeSeen = (companyId: string, seen: SeenProgress) => {
  try {
    window.localStorage.setItem(seenKey(companyId), JSON.stringify(seen))
  } catch {
    // modo privado: se volverá a felicitar en la próxima visita
  }
}

/**
 * Lee la experiencia propia. Si subió el nivel o hay logros nuevos desde la
 * última vez, Bit felicita. Tras una acción espera a que se lea su aviso.
 */
const loadProgress = async (afterAction = false, announceXp = afterAction) => {
  const companyId = selectedCompanyId.value
  if (!companyId) return
  const previousXp = progress.value.xp
  const next = await getProgress(companyId)
  if (companyId !== selectedCompanyId.value) return
  const wasReady = isProgressReady.value
  progress.value = next
  isProgressReady.value = true
  if (progressUnavailable.value) return

  const nextLevel = levelFor(next.xp).level
  const nextAchievements = evaluateAchievements(next, data.value)
  const messages = detectCelebrations(readSeen(companyId), nextLevel, nextAchievements)
  writeSeen(companyId, toSeenProgress(nextLevel, nextAchievements))

  const gained = wasReady && announceXp ? next.xp - previousXp : 0
  if (gained > 0) messages.unshift(`+${gained} XP.`)
  if (!messages.length) return
  if (celebrationTimer) clearTimeout(celebrationTimer)
  // Subir de nivel o ganar un logro suena distinto que solo sumar experiencia.
  const isMilestone = messages.some(message => message.startsWith('¡'))
  celebrationTimer = setTimeout(() => {
    notify(messages.join(' '), 'success', isMilestone ? 'levelup' : null)
  }, afterAction ? 1800 : 600)
}

const loadTeamAvatars = async () => {
  await ensureMembers(selectedCompanyId.value)
  const userIds = activeMembers.value.map(member => member.partner_user_id).filter((id): id is string => !!id)
  if (userIds.length) teamAvatars.value = await getTeamAvatars(userIds)
}

const loadRanking = async () => {
  const companyId = selectedCompanyId.value
  if (!companyId || progressUnavailable.value) return
  isRankingLoading.value = true
  const period = rankingPeriod.value
  const [rows] = await Promise.all([
    getRanking(companyId, rankingSince(period)),
    rankingLoaded.value ? Promise.resolve() : loadTeamAvatars()
  ])
  if (companyId === selectedCompanyId.value && period === rankingPeriod.value) {
    rankingRows.value = rows
    rankingLoaded.value = true
  }
  isRankingLoading.value = false
}

watch(rankingPeriod, () => { void loadRanking() })

// ── Aprendizaje: lecciones del manual, insignias por lugar y su ranking ──────
const { getCompleted, complete: completeGuide, getRanking: getLearningRanking, isUnavailable: learningUnavailable } = useValleLearning()
const { hydrate: hydrateManual, isRead: isManualRead, toggleRead: toggleManualRead } = useManualProgress()

/** El catálogo del manual no cambia durante la visita: se agrupa una sola vez. */
const lessonsByLocation = buildLessons(ARTICLES)
const completedGuides = ref<string[]>([])
const isLearningReady = ref(false)
const learningRows = ref<LearningRankingRow[]>([])
const activeLesson = ref<Lesson | null>(null)
const isLessonBusy = ref(false)
const lessonError = ref<string | null>(null)

const showLearning = computed(() => isLearningReady.value && !learningUnavailable.value)
const learning = computed(() => buildLearning(lessonsByLocation, new Set(completedGuides.value)))
const learningSummary = computed(() => learningTotals(learning.value))

/** Medalla ganada en cada lugar, para su letrero en el mapa. */
const medals = computed(() => {
  const result: Partial<Record<LocationId, string>> = {}
  if (!showLearning.value) return result
  for (const place of Object.values(learning.value)) {
    if (place.tier !== 'none') result[place.location] = BADGE_TIERS[place.tier].emoji
  }
  return result
})

const learningLabels = computed(() => {
  const result: Partial<Record<LocationId, string>> = {}
  if (!showLearning.value) return result
  for (const place of Object.values(learning.value)) {
    if (!place.total) continue
    const medal = place.tier === 'none' ? '📘' : BADGE_TIERS[place.tier].emoji
    result[place.location] = `${medal} ${place.done} de ${place.total} lecciones`
  }
  return result
})

/** Lo que Bit propone aprender en el lugar donde está el avatar. */
const bitLearningLine = computed(() => {
  const id = bitLocation.value?.id
  if (!id || !showLearning.value) return null
  const place = learning.value[id]
  if (!place.next) return null
  const pending = place.total - place.done
  return `${pending === 1 ? 'Queda 1 lección' : `Quedan ${pending} lecciones`} por aprender aquí. La siguiente: «${place.next.title}».`
})

const learningRankingEntries = computed(() => buildLearningRanking(
  learningRows.value,
  activeMembers.value.map(member => ({
    partner_id: member.partner_id,
    name: member.partner_display_name || member.partner_name,
    user_id: member.partner_user_id
  })),
  avatarsByUser.value,
  authStore.partner?.id ?? null,
  lessonsByLocation
))

const loadLearning = async () => {
  const companyId = selectedCompanyId.value
  const partnerId = authStore.partner?.id
  if (!companyId || !partnerId) return
  const ids = await getCompleted(companyId, partnerId)
  if (companyId !== selectedCompanyId.value) return
  completedGuides.value = ids
  isLearningReady.value = true
}

const loadLearningRanking = async () => {
  const companyId = selectedCompanyId.value
  if (!companyId || learningUnavailable.value) return
  const rows = await getLearningRanking(companyId)
  if (companyId === selectedCompanyId.value) learningRows.value = rows
}

const openLesson = (lesson: Lesson) => {
  lessonError.value = null
  activeLesson.value = lesson
}

/** Abre la siguiente lección pendiente del lugar donde está el avatar. */
const openNextLesson = () => {
  const id = bitLocation.value?.id
  const next = id ? learning.value[id].next : null
  if (!id || !next) return
  if (openId.value !== id) enterLocation(id)
  openLesson(next)
}

/** El reto se superó: se registra la lección y se celebra lo ganado. */
const completeLesson = async () => {
  const lesson = activeLesson.value
  const companyId = selectedCompanyId.value
  if (!lesson || !companyId || isLessonBusy.value) return
  const place = Object.values(learning.value).find(entry => lessonsByLocation[entry.location].some(item => item.id === lesson.id))
  const tierBefore = place?.tier ?? 'none'
  const wasMaster = learningSummary.value.isMaster

  isLessonBusy.value = true
  const result = await completeGuide(companyId, lesson.id)
  isLessonBusy.value = false
  if (!result.ok) {
    lessonError.value = result.errorMessage ?? 'No se pudo registrar la lección.'
    return
  }

  if (!completedGuides.value.includes(lesson.id)) completedGuides.value = [...completedGuides.value, lesson.id]
  // La misma guía queda como leída en /manual, que lleva su progreso en el navegador.
  hydrateManual()
  if (!isManualRead(lesson.id)) toggleManualRead(lesson.id)
  activeLesson.value = null

  const messages = [result.xp > 0 ? `¡Lección aprendida! +${result.xp} XP.` : '¡Lección aprendida! Ya llegaste al tope de experiencia de hoy, pero cuenta para tu insignia.']
  const tier = place ? earnedTier(tierBefore, learning.value[place.location].tier) : null
  const locationName = place ? getValleLocation(place.location)?.name ?? '' : ''
  if (tier) messages.push(`${BADGE_TIERS[tier].emoji} Ganaste la insignia ${badgeName(tier, locationName)}.`)
  if (!wasMaster && learningSummary.value.isMaster) messages.push(`${MASTER_BADGE.emoji} ¡Eres ${MASTER_BADGE.title}!`)
  notify(messages.join(' '), 'success', tier ? 'levelup' : 'success')

  // El XP ya se anunció aquí: se refresca el progreso sin repetir el «+XP».
  await loadProgress(true, false)
  if (learningRows.value.length || openId.value === 'plaza') void loadLearningRanking()
}

// Cada aviso suena según su tono, salvo que quien lo emite elija otro sonido.
watch(toast, value => {
  if (!value) return
  if (value.sound !== null) playSound(value.sound ?? (value.tone === 'error' ? 'error' : 'success'))
})
const { avatar, isSynced, load: loadAvatar, save: saveAvatar } = useValleAvatar()
const { mode: soundMode, cycle: cycleSound, play: playSound } = useValleSound()

const gameRef = ref<GameCanvasApi | null>(null)
const viewMode = ref<ViewMode>('map')
const nearId = ref<LocationId | null>(null)
const openId = ref<LocationId | null>(null)
const isBitOpen = ref(false)
const isBitBusy = ref(false)
const draftAvatar = ref<AvatarConfig>({ ...avatar.value })
const isSavingAvatar = ref(false)
const isAvatarSaved = ref(false)

const markers = computed(() => buildScoreboard(data.value))

const summaries = computed(() =>
  Object.fromEntries(VALLE_LOCATIONS.map(location => [location.id, buildLocationSummary(location.id, data.value)])) as Record<LocationId, LocationSummary>)

const openLocation = computed(() => (openId.value ? getValleLocation(openId.value) ?? null : null))
const nearLocation = computed(() => (nearId.value ? getValleLocation(nearId.value) ?? null : null))
/** Lugar del que habla Bit: el que está abierto o, si no, el más cercano. */
const bitLocation = computed(() => openLocation.value ?? nearLocation.value)
const bitLiveLine = computed(() => {
  const id = bitLocation.value?.id
  return id ? locks.value[id] ?? summaries.value[id].liveLine : null
})

// ── Personajes del mapa ──────────────────────────────────────────────────────
const nearNpcId = ref<NpcId | null>(null)
const talkingTo = ref<NpcId | null>(null)
/** Avanza cada vez que se pide «otra» respuesta. */
const talkTurn = ref(0)
/** Cambia en cada conversación: solo lo usa el Espíritu para no empezar siempre igual. */
const talkSeed = ref(0)

const nearNpc = computed(() => (nearNpcId.value ? getValleNpc(nearNpcId.value) ?? null : null))
const activeNpc = computed(() => (talkingTo.value ? getValleNpc(talkingTo.value) ?? null : null))

const npcTalk = computed(() => {
  if (!talkingTo.value) return null
  return buildNpcTalk(talkingTo.value, {
    data: data.value,
    learning: showLearning.value ? learning.value : null,
    learningTotals: showLearning.value ? learningSummary.value : null,
    firstName: authStore.partnerDisplayName.split(/[\s@]/)[0] ?? '',
    now: new Date()
  }, talkTurn.value, talkSeed.value)
})

/** El Hada lleva sobre la cabeza cuántas cosas urgentes hay. */
const npcBadges = computed(() => {
  const urgent = urgentCount(data.value)
  const badges: Partial<Record<NpcId, string>> = {}
  if (urgent > 0) badges.hada = urgent > 9 ? '9+' : String(urgent)
  return badges
})

const talkTo = (id: NpcId) => {
  talkTurn.value = 0
  talkSeed.value = Math.floor(Math.random() * 1000)
  talkingTo.value = id
  playSound('enter')
  // El Hada, el Caballero y la Sabia hablan de los pendientes propios.
  void loadLocation('tablon', selectedCompanyId.value)
}

const goFromNpc = (id: LocationId) => {
  talkingTo.value = null
  goToLocation(id)
}

const isPaused = computed(() => openId.value !== null || isBitBusy.value || talkingTo.value !== null)

/** Lo que dice Bit en el camino: lo urgente del día y, si las hay, las misiones propias. */
const urgentLine = computed(() => {
  const missions = data.value.agenda?.filter(item => item.kind === 'mission') ?? []
  const late = missions.filter(item => item.overdue).length
  const note = !missions.length
    ? ''
    : late
      ? ` Tienes ${missions.length === 1 ? '1 misión' : `${missions.length} misiones`} en el Tablón; ${late === 1 ? '1 está atrasada' : `${late} están atrasadas`}.`
      : ` Tienes ${missions.length === 1 ? '1 misión' : `${missions.length} misiones`} en el Tablón.`
  return `${summaries.value.plaza.liveLine}${note}`
})

/** Personas del equipo a las que se puede asignar una misión o una tarea. */
const assigneeOptions = computed(() =>
  members.value
    .filter(member => member.invitation_status === 'accepted' && member.is_active)
    .map(member => ({ value: member.partner_id, label: member.partner_display_name || member.partner_name }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es')))

const projectOptions = ref<{ value: string; label: string }[]>([])

const dialogTitle = computed(() => {
  const state = dialog.value
  if (!state) return ''
  if (state.type === 'mission') return state.missionId ? 'Editar misión' : 'Nueva misión'
  if (state.type === 'task') return 'Nueva tarea de proyecto'
  if (state.key === 'approve') return 'Aprobar solicitud'
  if (state.key === 'reject') return 'Rechazar solicitud'
  return 'Cancelar misión'
})

const dialogConfirmLabel = computed(() => {
  const state = dialog.value
  if (!state) return ''
  if (state.type === 'mission') return state.missionId ? 'Guardar cambios' : 'Crear misión'
  if (state.type === 'task') return 'Crear tarea'
  if (state.key === 'approve') return 'Aprobar'
  if (state.key === 'reject') return 'Rechazar'
  return 'Cancelar misión'
})

const handleNewMission = async () => {
  await ensureMembers(selectedCompanyId.value)
  openMissionForm()
}

const handleNewTask = async () => {
  const companyId = selectedCompanyId.value
  if (!companyId) return
  const [projects] = await Promise.all([getProjectsByCompany(companyId), ensureMembers(companyId)])
  projectOptions.value = projects
    .filter(project => project.id && project.status !== 'completed' && project.status !== 'cancelled')
    .map(project => ({ value: project.id as string, label: `${project.code ? `${project.code} · ` : ''}${project.name ?? 'Proyecto'}` }))
  openTaskForm()
}

const isLocationId = (value: unknown): value is LocationId =>
  typeof value === 'string' && VALLE_LOCATIONS.some(location => location.id === value)

const enterLocation = (id: LocationId) => {
  openId.value = id
  playSound('enter')
  nearId.value = id
  if (id === 'casa') {
    draftAvatar.value = { ...avatar.value }
    isAvatarSaved.value = false
  }
  void loadLocation(id, selectedCompanyId.value)
  if (id === 'plaza') {
    void loadRanking()
    void loadLearningRanking()
  }
  if (id === 'gremio' && !Object.keys(teamAvatars.value).length) void loadTeamAvatars()
}

/** Desde un marcador o desde Bit: en el mapa el avatar camina hasta allá; en lista se abre directo. */
const goToLocation = (id: LocationId) => {
  openId.value = null
  if (viewMode.value === 'map' && gameRef.value) gameRef.value.walkTo(id)
  else enterLocation(id)
}

const onNear = (id: LocationId | null) => {
  nearId.value = id
  // Bit necesita el dato vivo del lugar aunque aún no se haya entrado.
  if (id) void loadLocation(id, selectedCompanyId.value)
}

const setViewMode = (mode: ViewMode) => {
  viewMode.value = mode
  if (mode === 'list') {
    nearId.value = null
    nearNpcId.value = null
  }
  try {
    window.localStorage.setItem(VIEW_MODE_KEY, mode)
  } catch {
    // modo privado: la preferencia dura lo que dure la visita
  }
}

const handleSaveAvatar = async () => {
  isSavingAvatar.value = true
  // Aunque la base no responda, el avatar queda guardado en este navegador.
  await saveAvatar(draftAvatar.value)
  isSavingAvatar.value = false
  isAvatarSaved.value = true
}

const onKeyDown = (event: KeyboardEvent) => {
  const target = event.target as HTMLElement | null
  if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
  if (event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key.toLowerCase() === 'b' && !openId.value && !dialog.value && !activeLesson.value && !talkingTo.value) isBitOpen.value = !isBitOpen.value
}

watch(selectedCompanyId, async companyId => {
  openId.value = null
  closeDialog()
  progress.value = emptyProgress()
  isProgressReady.value = false
  rankingRows.value = []
  rankingLoaded.value = false
  teamAvatars.value = {}
  completedGuides.value = []
  isLearningReady.value = false
  learningRows.value = []
  activeLesson.value = null
  hasLoadedWorld.value = false
  await load(companyId)
  hasLoadedWorld.value = true
  void loadLearning()
  void loadProgress()
  // Los pendientes propios se piden de una vez: Bit avisa de las misiones desde el camino.
  void loadLocation('tablon', companyId)
}, { immediate: true })

onMounted(() => {
  let saved: string | null = null
  try {
    saved = window.localStorage.getItem(VIEW_MODE_KEY)
  } catch {
    saved = null
  }
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  viewMode.value = saved === 'map' || saved === 'list' ? saved : prefersReducedMotion ? 'list' : 'map'
  window.addEventListener('keydown', onKeyDown)
  void loadAvatar()
  // Enlace directo desde la agenda o la campana: /valle-bit?lugar=tablon
  if (isLocationId(route.query.lugar)) enterLocation(route.query.lugar)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  if (celebrationTimer) clearTimeout(celebrationTimer)
})
</script>

<template>
  <main class="relative h-full w-full select-none">
    <h1 class="sr-only">Valle Bit</h1>

    <ValleGameCanvas
      v-if="viewMode === 'map'"
      ref="gameRef"
      :avatar="avatar"
      :paused="isPaused"
      :alerts="alerts"
      :states="locationStates"
      :weather="weather"
      :locks="locks"
      :medals="medals"
      :npc-badges="npcBadges"
      @near-npc="id => (nearNpcId = id)"
      @talk="talkTo"
      @near="onNear"
      @enter="enterLocation"
    />
    <ValleListMode
      v-else
      :locations="VALLE_LOCATIONS"
      :summaries="summaries"
      :alerts="alerts"
      :locks="locks"
      :learning="learningLabels"
      :npcs="VALLE_NPCS"
      :npc-badges="npcBadges"
      @open="enterLocation"
      @talk="talkTo"
    />

    <!-- Barra superior: salida, empresa, modo de vista y marcadores -->
    <div class="pointer-events-none absolute inset-x-0 top-0 z-10 space-y-2 bg-gradient-to-b from-slate-900/60 to-transparent pb-4 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <div class="pointer-events-auto flex items-center gap-2 px-3">
        <NuxtLink
          to="/admin"
          aria-label="Volver al panel"
          class="flex items-center gap-1.5 rounded-xl bg-slate-900/85 px-3 py-2 text-sm font-semibold text-white shadow-lg backdrop-blur transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          <span class="sm:hidden">Panel</span>
          <span class="hidden sm:inline">Volver al panel</span>
        </NuxtLink>

        <div class="min-w-0 flex-1 text-white drop-shadow">
          <p class="truncate text-sm font-bold">Valle Bit</p>
          <p class="truncate text-xs text-white/80">{{ selectedCompany?.name ?? 'Sin empresa seleccionada' }}</p>
        </div>

        <button
          type="button"
          class="rounded-xl bg-slate-900/85 px-3 py-2 text-sm font-semibold text-white shadow-lg backdrop-blur transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          :aria-pressed="viewMode === 'list'"
          @click="setViewMode(viewMode === 'map' ? 'list' : 'map')"
        >
          {{ viewMode === 'map' ? '☰ Lista' : '🗺️ Mapa' }}
        </button>

        <button
          type="button"
          class="rounded-xl bg-slate-900/85 px-3 py-2 text-sm font-semibold text-white shadow-lg backdrop-blur transition-colors hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          :aria-label="`${SOUND_MODE_LABELS[soundMode].label}. ${SOUND_MODE_LABELS[soundMode].next}`"
          :title="SOUND_MODE_LABELS[soundMode].next"
          @click="cycleSound"
        >
          <span aria-hidden="true">{{ SOUND_MODE_LABELS[soundMode].icon }}</span>
        </button>
      </div>

      <div class="pointer-events-auto">
        <ValleHud
          :markers="markers"
          :currency="data.currency"
          :loading="isLoading"
          :level="showProgress ? level : null"
          :avatar="avatar"
          @select="goToLocation"
          @profile="goToLocation('casa')"
        />
      </div>
    </div>

    <p
      v-if="!selectedCompanyId"
      class="absolute inset-x-3 top-32 z-10 mx-auto max-w-md rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-lg"
    >
      No tienes una empresa seleccionada. Elige una en el panel para ver sus datos en el valle.
    </p>

    <!-- Controles del mapa -->
    <template v-if="viewMode === 'map' && !isPaused">
      <div class="absolute bottom-6 left-4 z-20 hidden pb-[env(safe-area-inset-bottom)] pointer-coarse:block">
        <ValleJoystick @move="(x, y) => gameRef?.setJoystick(x, y)" />
      </div>

      <button
        v-if="nearNpc"
        type="button"
        class="absolute bottom-6 right-3 z-20 flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm font-bold text-slate-800 shadow-xl transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:left-1/2 sm:right-auto sm:-translate-x-1/2"
        @click="talkTo(nearNpc.id)"
      >
        <span aria-hidden="true">💬</span>
        Hablar con {{ nearNpc.name }}
        <kbd class="hidden rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-500 sm:inline">E</kbd>
      </button>
      <button
        v-else-if="nearLocation"
        type="button"
        class="absolute bottom-6 right-3 z-20 flex items-center gap-2 rounded-2xl bg-white px-4 py-3 text-sm font-bold text-slate-800 shadow-xl transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:left-1/2 sm:right-auto sm:-translate-x-1/2"
        @click="enterLocation(nearLocation.id)"
      >
        <span aria-hidden="true">{{ nearLocation.emoji }}</span>
        Entrar a {{ nearLocation.name }}
        <kbd class="hidden rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-500 sm:inline">E</kbd>
      </button>
    </template>

    <ValleBitCompanion
      v-model:open="isBitOpen"
      :location="bitLocation"
      :live-line="bitLiveLine"
      :urgent-line="urgentLine"
      :alerts="alerts"
      :learning-line="bitLearningLine"
      @learn="openNextLesson"
      @go="goToLocation"
      @open-location="enterLocation"
      @busy-change="busy => (isBitBusy = busy)"
    />

    <ValleLocationPanel
      v-if="openLocation && !isBitOpen"
      :location="openLocation"
      :summary="summaries[openLocation.id]"
      :busy-item-id="busyItemId"
      :lock-reason="locks[openLocation.id] ?? null"
      @close="openId = null"
      @help="isBitOpen = true"
      @action="runAction"
    >
      <button
        v-if="openLocation.id === 'tablon' && authStore.isSelectedCompanyAdmin && data.teamMissions !== null"
        type="button"
        class="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-indigo-300 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        @click="handleNewMission"
      >
        <span aria-hidden="true">＋</span> Nueva misión
      </button>
      <p
        v-if="openLocation.id === 'tablon' && data.agenda !== null && data.teamMissions === null"
        class="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800"
      >
        Las misiones propias aún no están disponibles en esta empresa. Tus tareas, aprobaciones y seguimientos sí aparecen.
      </p>
      <button
        v-if="openLocation.id === 'taller'"
        type="button"
        class="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-indigo-300 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        @click="handleNewTask"
      >
        <span aria-hidden="true">＋</span> Nueva tarea
      </button>
      <ValleRanking
        v-if="openLocation.id === 'plaza' && showProgress"
        v-model:period="rankingPeriod"
        :entries="rankingEntries"
        :loading="isRankingLoading"
        :enabled="progress.ranking_enabled"
        :can-configure="authStore.isSelectedCompanyOwner"
      />
      <ValleLearningRanking
        v-if="openLocation.id === 'plaza' && showLearning && showProgress"
        :entries="learningRankingEntries"
        :enabled="progress.ranking_enabled"
      />
      <ValleTeamRoster v-if="openLocation.id === 'gremio'" :people="teamPeople" />
      <template v-if="openLocation.id === 'casa'">
        <ValleProgressCard
          v-if="isProgressReady"
          :progress="progress"
          :level="level"
          :achievements="achievements"
          :unavailable="progressUnavailable"
        />
        <ValleLearningBadges
          v-if="showLearning"
          :locations="VALLE_LOCATIONS"
          :learning="learning"
          :totals="learningSummary"
          @go="goToLocation"
        />
        <h3 class="text-sm font-semibold text-slate-800">Tu avatar</h3>
      </template>
      <ValleAvatarEditor
        v-if="openLocation.id === 'casa'"
        v-model="draftAvatar"
        :synced="isSynced"
        :saving="isSavingAvatar"
        :saved="isAvatarSaved"
        @update:model-value="isAvatarSaved = false"
        @save="handleSaveAvatar"
      />
      <template #after>
        <ValleLearningSection
          v-if="showLearning"
          :location-name="openLocation.name"
          :learning="learning[openLocation.id]"
          :lessons="lessonsByLocation[openLocation.id]"
          :completed="completedGuides"
          @open="openLesson"
        />
        <p v-else-if="isLearningReady && learningUnavailable" class="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Las lecciones e insignias de aprendizaje aún no están disponibles en esta empresa.
        </p>
      </template>
    </ValleLocationPanel>

    <ValleNpcDialog
      v-if="activeNpc && npcTalk"
      :npc="activeNpc"
      :talk="npcTalk"
      @close="talkingTo = null"
      @more="talkTurn += 1"
      @go="goFromNpc"
      @routine-step="playSound('enter')"
      @routine-done="playSound('levelup')"
    />

    <ValleLessonDialog
      v-if="activeLesson"
      :key="activeLesson.id"
      :lesson="activeLesson"
      :articles="ARTICLES"
      :already-done="completedGuides.includes(activeLesson.id)"
      :busy="isLessonBusy"
      :error="lessonError"
      @complete="completeLesson"
      @close="activeLesson = null"
    />

    <ValleDialog
      v-if="dialog"
      :title="dialogTitle"
      :confirm-label="dialogConfirmLabel"
      :cancel-label="dialog.type === 'decision' ? 'Volver' : 'Cancelar'"
      :tone="dialog.type === 'decision' && dialog.key !== 'approve' ? 'danger' : 'primary'"
      :busy="dialogBusy"
      :error="dialogError"
      @confirm="confirmDialog"
      @close="closeDialog"
    >
      <ValleMissionForm v-if="dialog.type === 'mission'" v-model="dialog.form" :assignees="assigneeOptions" :readonly="dialogBusy" />
      <ValleTaskForm
        v-else-if="dialog.type === 'task'"
        v-model="dialog.form"
        :projects="projectOptions"
        :assignees="assigneeOptions"
        :readonly="dialogBusy"
      />
      <div v-else class="space-y-3 text-sm text-slate-700">
        <p class="font-semibold text-slate-900">{{ dialog.item.title }}</p>
        <p class="text-slate-500">{{ dialog.item.subtitle }}</p>
        <p v-if="dialog.key === 'cancel-mission'">
          La misión dejará de aparecer en el Tablón y en la agenda de su responsable.
        </p>
        <template v-else>
          <p v-if="dialog.key === 'approve'">
            Tu aprobación queda registrada en la bitácora de la solicitud, igual que si la dieras desde el panel.
            <NuxtLink :to="dialog.item.route" class="font-semibold text-indigo-700 hover:underline">Ver el detalle antes de decidir</NuxtLink>.
          </p>
          <label class="block">
            <span class="mb-1 block font-semibold text-slate-800">
              {{ dialog.key === 'reject' ? 'Motivo del rechazo' : 'Comentario' }}
              <span v-if="dialog.key === 'approve'" class="font-normal text-slate-400">(opcional)</span>
            </span>
            <textarea
              v-model="dialog.reason"
              rows="3"
              maxlength="1000"
              class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              :required="dialog.key === 'reject'"
              :disabled="dialogBusy"
            />
          </label>
        </template>
      </div>
    </ValleDialog>

    <Transition
      enter-active-class="transition duration-200"
      enter-from-class="-translate-y-2 opacity-0"
      leave-active-class="transition duration-150"
      leave-to-class="opacity-0"
    >
      <p
        v-if="toast"
        class="absolute inset-x-3 top-28 z-[60] mx-auto flex max-w-sm items-start gap-2 rounded-2xl px-4 py-3 text-sm font-semibold shadow-xl"
        :class="toast.tone === 'success' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'"
        :role="toast.tone === 'error' ? 'alert' : 'status'"
      >
        <span aria-hidden="true">🤖</span>
        <span>{{ toast.text }}</span>
      </p>
    </Transition>
  </main>
</template>
