<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

// Bloque de llamada al registro. Se usa en Home (cartelera y beneficios),
// Calendario y DetalleEvento, así que el copy va por props.
//
// variant 'brand' reutiliza el gradiente del CTA que ya existía en Home;
// variant 'soft' es la tarjeta clara con borde discontinuo, para sidebars y
// bloques intercalados donde el gradiente sería demasiado.
const props = defineProps({
  titulo: { type: String, required: true },
  descripcion: { type: String, default: '' },
  icono: { type: String, default: 'candado' }, // candado | regalo | calendario
  variant: { type: String, default: 'brand' }, // brand | soft
  redirect: { type: String, default: '' },
  textoPrimario: { type: String, default: 'Crear cuenta gratis' },
})

// El redirect viaja en los dos botones: es lo que hace que el vecino vuelva al
// evento que estaba mirando después de registrarse.
const query = computed(() => (props.redirect ? { redirect: props.redirect } : {}))
const esBrand = computed(() => props.variant === 'brand')
</script>

<template>
  <section
    :class="esBrand
      ? 'relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-700 via-brand-600 to-brand-500 text-white shadow-brand'
      : 'relative overflow-hidden rounded-2xl border border-dashed border-brand-200 bg-brand-50/40'"
  >
    <!-- Blobs decorativos, solo en la variante brand -->
    <div v-if="esBrand" class="absolute inset-0 opacity-20" aria-hidden="true"
      style="background-image: radial-gradient(circle at 15% 20%, white 0, transparent 35%), radial-gradient(circle at 85% 80%, white 0, transparent 40%);">
    </div>

    <div class="relative p-6 md:p-8">
      <div class="flex items-start gap-4">
        <span
          class="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0"
          :class="esBrand ? 'bg-white/15 border border-white/25' : 'bg-white text-brand shadow-soft'"
        >
          <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">
            <path v-if="icono === 'regalo'" stroke-linecap="round" stroke-linejoin="round"
              d="M21 11.25v8.25a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 1 0 9.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1 1 14.625 7.5H12m0 0V21m-8.625-9.75h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z" />
            <path v-else-if="icono === 'calendario'" stroke-linecap="round" stroke-linejoin="round"
              d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
            <path v-else stroke-linecap="round" stroke-linejoin="round"
              d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
          </svg>
        </span>

        <div class="min-w-0">
          <h2 class="text-lg md:text-xl font-bold leading-snug" :class="esBrand ? 'text-white' : 'text-slate-900'">
            {{ titulo }}
          </h2>
          <p v-if="descripcion" class="mt-1.5 text-sm leading-relaxed" :class="esBrand ? 'text-white/80' : 'text-slate-600'">
            {{ descripcion }}
          </p>
        </div>
      </div>

      <!-- Contenido extra: la fila de tarjetas bloqueadas, por ejemplo -->
      <div v-if="$slots.default" class="mt-6">
        <slot />
      </div>

      <div class="mt-6 flex flex-wrap items-center gap-3">
        <RouterLink
          :to="{ path: '/register', query }"
          class="inline-flex items-center justify-center gap-2 font-semibold px-5 py-3 rounded-xl transition focus-visible:ring-4 focus-visible:outline-none"
          :class="esBrand
            ? 'bg-white text-brand-700 hover:bg-white/90 focus-visible:ring-white/40'
            : 'bg-brand text-white hover:bg-brand-600 shadow-brand focus-visible:ring-brand/20'"
        >
          {{ textoPrimario }}
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
          </svg>
        </RouterLink>

        <RouterLink
          :to="{ path: '/login', query }"
          class="inline-flex items-center text-sm font-semibold px-3 py-2 rounded-lg transition focus-visible:ring-4 focus-visible:outline-none"
          :class="esBrand
            ? 'text-white/90 hover:text-white hover:bg-white/10 focus-visible:ring-white/30'
            : 'text-brand hover:bg-brand-50 focus-visible:ring-brand/20'"
        >
          ¿Ya tienes cuenta? Inicia sesión
        </RouterLink>
      </div>

      <p v-if="$slots.pie" class="mt-4 text-xs" :class="esBrand ? 'text-white/60' : 'text-slate-500'">
        <slot name="pie" />
      </p>
    </div>
  </section>
</template>
