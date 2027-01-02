<script setup lang="ts">
import { hasAuthLinkError, sanitizeRedirect } from '~/utils/authRedirect'

/** Llegada desde el correo de confirmación de cuenta (TRY-155): abre el destino que se pidió al registrarse. */
definePageMeta({ layout: false })
useSeoMeta({ title: 'Confirmar correo', robots: 'noindex, nofollow' })

const route = useRoute()
// Antes de crear el cliente de Supabase, que consume el hash y lo borra de la dirección.
const linkFailed = import.meta.client && hasAuthLinkError(window.location.hash, window.location.search)
const authStore = useAuthStore()

const destination = computed(() => sanitizeRedirect(route.query.redirect))
const needsSignIn = ref(false)

onMounted(async () => {
  if (!linkFailed) {
    await authStore.loadSession()
    if (authStore.isAuthenticated) {
      await navigateTo(destination.value, { replace: true })
      return
    }
  }
  needsSignIn.value = true
})
</script>

<template>
  <main class="flex min-h-screen items-center justify-center bg-slate-50 px-4">
    <div class="w-full max-w-md rounded-2xl bg-white p-10 text-center shadow-lg shadow-slate-200/50">
      <p v-if="!needsSignIn" class="text-slate-500" role="status">Confirmando tu correo…</p>
      <template v-else>
        <h1 class="text-2xl font-bold text-slate-800">Inicia sesión para continuar</h1>
        <p class="mt-3 text-slate-500">
          El enlace del correo venció o ya se usó. Si ya confirmaste tu cuenta, entra con tu correo y tu
          contraseña: te llevamos a donde ibas.
        </p>
        <NuxtLink
          :to="{ path: '/', query: { redirect: destination } }"
          class="mt-8 inline-flex items-center justify-center rounded-xl bg-indigo-600 px-6 py-3 font-semibold text-white transition-colors hover:bg-indigo-700"
        >
          Iniciar sesión
        </NuxtLink>
        <div class="mt-8 border-t border-slate-100 pt-6">
          <p class="mb-4 text-sm text-slate-500">¿Aún no confirmas tu cuenta? Te enviamos un enlace nuevo.</p>
          <FormResendConfirmation :redirect="destination" />
        </div>
      </template>
    </div>
  </main>
</template>
