<script setup lang="ts">
import type { DocArticle } from '~/utils/manual/types'
import type { Lesson } from '~/utils/valle/learning'
import { LESSON_XP, buildChallenge } from '~/utils/valle/learning'

/**
 * Una lección: primero se lee la guía y después se responde el reto de Bit.
 * Al acertar se emite `complete`; registrar la lección es cosa de la página.
 */
interface Props {
  lesson: Lesson
  /** Catálogo completo del manual, de donde salen los distractores del reto. */
  articles: DocArticle[]
  /** La lección ya estaba aprendida: se abre solo para repasar. */
  alreadyDone?: boolean
  busy?: boolean
  error?: string | null
}

const props = withDefaults(defineProps<Props>(), { alreadyDone: false, busy: false, error: null })

const emit = defineEmits<{
  complete: []
  close: []
}>()

type Step = 'read' | 'quiz' | 'wrong'

const step = ref<Step>('read')
const attempt = ref(0)
const selected = ref<number | null>(null)
const localError = ref<string | null>(null)

const article = computed(() => props.lesson.article)
const challenge = computed(() => buildChallenge(article.value, props.articles, attempt.value))

const confirmLabel = computed(() => {
  if (props.alreadyDone) return 'Cerrar'
  if (step.value === 'read') return challenge.value ? '¡Ponme a prueba!' : `Entendido (+${LESSON_XP} XP)`
  if (step.value === 'quiz') return 'Responder'
  return 'Otra pregunta'
})

const onConfirm = () => {
  localError.value = null
  if (props.alreadyDone) { emit('close'); return }

  if (step.value === 'read') {
    if (challenge.value) step.value = 'quiz'
    else emit('complete')
    return
  }
  if (step.value === 'wrong') {
    attempt.value += 1
    selected.value = null
    step.value = 'quiz'
    return
  }
  if (selected.value === null) {
    localError.value = 'Elige una respuesta.'
    return
  }
  if (challenge.value?.options[selected.value]?.correct) emit('complete')
  else step.value = 'wrong'
}

const backToReading = () => {
  attempt.value += 1
  selected.value = null
  localError.value = null
  step.value = 'read'
}
</script>

<template>
  <ValleDialog
    :title="lesson.title"
    :confirm-label="confirmLabel"
    :cancel-label="alreadyDone ? 'Volver' : 'Después'"
    :busy="busy"
    :error="error ?? localError"
    @confirm="onConfirm"
    @close="emit('close')"
  >
    <!-- 1. Leer la guía -->
    <div v-if="step === 'read'" class="space-y-4 text-sm text-slate-700">
      <p v-if="alreadyDone" class="rounded-xl bg-emerald-50 px-3 py-2 font-semibold text-emerald-700">
        ✓ Ya aprendiste esta lección. Puedes repasarla cuando quieras.
      </p>
      <p class="text-slate-800">{{ article.description }}</p>
      <div class="rounded-2xl bg-violet-50 px-4 py-3">
        <p class="text-xs font-semibold uppercase tracking-wide text-violet-700">Por qué importa</p>
        <p class="mt-1 text-violet-900">{{ article.importance }}</p>
      </div>
      <div v-if="article.process?.length">
        <h3 class="mb-1.5 font-semibold text-slate-800">Paso a paso</h3>
        <ol class="space-y-1.5">
          <li v-for="item in article.process" :key="item.step" class="flex gap-2">
            <span class="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-bold text-indigo-700">{{ item.step }}</span>
            <span><span class="font-medium text-slate-800">{{ item.title }}.</span> {{ item.description }}</span>
          </li>
        </ol>
      </div>
      <div v-if="article.tips.length">
        <h3 class="mb-1.5 font-semibold text-slate-800">Consejos</h3>
        <ul class="list-disc space-y-1 pl-5 text-slate-600">
          <li v-for="tip in article.tips" :key="tip">{{ tip }}</li>
        </ul>
      </div>
      <div v-if="article.faqs?.length">
        <h3 class="mb-1.5 font-semibold text-slate-800">Preguntas frecuentes</h3>
        <dl class="space-y-2">
          <div v-for="faq in article.faqs" :key="faq.question">
            <dt class="font-medium text-slate-800">{{ faq.question }}</dt>
            <dd class="text-slate-600">{{ faq.answer }}</dd>
          </div>
        </dl>
      </div>
      <NuxtLink
        :to="`/manual/${article.id}`"
        class="inline-block text-xs font-semibold text-indigo-700 hover:underline focus:outline-none focus-visible:underline"
      >
        Abrir la guía completa en el manual →
      </NuxtLink>
    </div>

    <!-- 2. El reto de Bit -->
    <fieldset v-else-if="step === 'quiz' && challenge" class="space-y-3">
      <legend class="flex items-start gap-2 text-sm font-semibold text-slate-800">
        <span class="text-xl leading-none" aria-hidden="true">🤖</span>
        <span>{{ challenge.question }}</span>
      </legend>
      <label
        v-for="(option, index) in challenge.options"
        :key="index"
        class="flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors"
        :class="selected === index ? 'border-indigo-600 bg-indigo-50 text-slate-900' : 'border-slate-200 text-slate-700 hover:bg-slate-50'"
      >
        <input v-model="selected" type="radio" name="valle-challenge" :value="index" class="mt-0.5 accent-indigo-600" :disabled="busy">
        <span>{{ option.text }}</span>
      </label>
    </fieldset>

    <!-- 3. Respuesta incorrecta: se puede reintentar -->
    <div v-else class="space-y-3 text-sm text-slate-700">
      <p class="flex items-start gap-2 font-semibold text-slate-800">
        <span class="text-xl leading-none" aria-hidden="true">🤖</span>
        <span>Casi. Esa no era, pero no pasa nada: inténtalo con otra pregunta.</span>
      </p>
      <div class="rounded-2xl bg-amber-50 px-4 py-3 text-amber-900">
        <p class="text-xs font-semibold uppercase tracking-wide text-amber-700">La respuesta era</p>
        <p class="mt-1">{{ challenge?.explanation }}</p>
      </div>
      <button
        type="button"
        class="text-xs font-semibold text-indigo-700 hover:underline focus:outline-none focus-visible:underline"
        @click="backToReading"
      >
        ← Volver a leer la guía
      </button>
    </div>
  </ValleDialog>
</template>
