<script setup>
import { RouterLink, useRoute } from 'vue-router'
import { useAuthStore } from '../stores/auth.store'

// Navegación entre las vistas del vecino. En el AdminLayout es redundante (ya hay
// sidebar), así que solo se muestra al ciudadano.
const route = useRoute()
const auth = useAuthStore()

const TABS = [
  { to: '/perfil', label: 'Mi perfil' },
  { to: '/mi/inscripciones', label: 'Mis inscripciones' },
  { to: '/beneficios', label: 'Beneficios' },
]
</script>

<template>
  <nav
    v-if="!['ADMIN', 'FUNCIONARIO'].includes(auth.rol)"
    class="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1"
    aria-label="Secciones de mi cuenta"
  >
    <RouterLink
      v-for="tab in TABS"
      :key="tab.to"
      :to="tab.to"
      class="px-3.5 py-2 rounded-lg text-sm font-semibold transition focus-visible:ring-4 focus-visible:ring-brand/20 focus-visible:outline-none"
      :class="route.path === tab.to
        ? 'bg-brand text-white shadow-brand'
        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'"
      :aria-current="route.path === tab.to ? 'page' : undefined"
    >{{ tab.label }}</RouterLink>
  </nav>
</template>
