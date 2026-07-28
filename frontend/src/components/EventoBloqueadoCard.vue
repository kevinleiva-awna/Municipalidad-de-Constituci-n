<script setup>
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

// Una tarjeta por MES bloqueado, no por evento.
//
// Deliberadamente no es una prop `bloqueado` de EventoCard: el backend no envía los
// datos de los eventos fuera de la ventana anónima, así que una prop obligaría a
// fabricar un objeto `evento` falso — justo lo que hay que evitar. Lo único real que
// tenemos es el mes y el conteo, y eso es lo que se muestra.
//
// Comparte el cascarón (.card-evento, .card-media) con EventoCard para que en una
// grilla mixta las alturas coincidan.
const props = defineProps({
  // { clave, etiqueta, cantidad } tal como lo devuelve `bloqueados.meses`
  mes: { type: Object, required: true },
  redirect: { type: String, default: '' },
})

const query = computed(() => (props.redirect ? { redirect: props.redirect } : {}))

const textoCantidad = computed(() => {
  const n = props.mes.cantidad
  if (!n) return ''
  return n === 1 ? '1 evento programado' : `${n} eventos programados`
})

// El mensaje real sí tiene que ser accesible: el esqueleto difuminado va oculto para
// lectores de pantalla, pero esto no.
const etiquetaAccesible = computed(() => {
  const base = `Cartelera de ${props.mes.etiqueta} disponible al registrarse`
  return props.mes.cantidad ? `${base}: ${props.mes.cantidad} eventos` : base
})
</script>

<template>
  <RouterLink
    :to="{ path: '/register', query }"
    class="card-evento card-evento-hover group focus-visible:ring-4 focus-visible:ring-brand/20 focus-visible:outline-none"
    :aria-label="etiquetaAccesible"
  >
    <div class="card-media bg-slate-100">
      <!-- Esqueleto puramente decorativo. aria-hidden + pointer-events-none +
           select-none (via .velo-bloqueado): no debe leerse, tabularse ni copiarse,
           para no sugerir que hay datos reales debajo. No los hay: el backend nunca
           los envió. -->
      <div class="absolute inset-0 velo-bloqueado p-5 flex flex-col justify-end gap-2" aria-hidden="true">
        <div class="h-3 w-1/3 bg-slate-300 rounded"></div>
        <div class="h-4 w-4/5 bg-slate-300 rounded"></div>
        <div class="h-3 w-2/3 bg-slate-200 rounded"></div>
      </div>

      <div class="absolute inset-0 flex items-center justify-center">
        <span class="w-12 h-12 rounded-2xl bg-white/90 shadow-soft-md flex items-center justify-center text-brand">
          <svg class="w-6 h-6" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round"
              d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
          </svg>
        </span>
      </div>
    </div>

    <div class="p-5 flex-1 flex flex-col">
      <p class="text-[11px] font-semibold text-brand uppercase tracking-[0.1em]">Cartelera bloqueada</p>
      <h3 class="text-lg font-bold text-slate-900 capitalize mt-1">{{ mes.etiqueta }}</h3>
      <p v-if="textoCantidad" class="text-sm text-slate-600 mt-1">{{ textoCantidad }}</p>

      <p class="mt-auto pt-4 border-t border-slate-100 text-sm font-semibold text-brand inline-flex items-center gap-1">
        Regístrate para verla
        <svg class="w-4 h-4 group-hover:translate-x-0.5 transition-transform" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
        </svg>
      </p>
    </div>
  </RouterLink>
</template>
