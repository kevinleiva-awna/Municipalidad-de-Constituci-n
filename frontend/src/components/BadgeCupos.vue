<script setup>
import { computed } from 'vue'

// Estado de cupos de un evento.
//
// Nunca comunica por color solamente: cada estado lleva texto explícito, y la barra
// expone role="progressbar" con aria-valuetext.
const props = defineProps({
  cupos: { type: Object, default: null }, // { aforo, inscritos, disponibles, completo }
  mostrarBarra: { type: Boolean, default: false },
})

// aforo null = sin límite. Ojo con aforo 0: es válido y significa cero cupos, así que
// no se puede usar un chequeo de falsy.
const sinLimite = computed(() => props.cupos && props.cupos.aforo === null)

const estado = computed(() => {
  const c = props.cupos
  if (!c) return null
  if (c.aforo === null) return 'sinLimite'
  if (c.disponibles <= 0) return 'agotado'
  const proporcion = c.aforo > 0 ? c.disponibles / c.aforo : 0
  return proporcion <= 0.2 ? 'ultimos' : 'disponible'
})

const texto = computed(() => {
  const c = props.cupos
  if (!c) return ''
  switch (estado.value) {
    case 'sinLimite': return 'Sin límite de cupos'
    case 'agotado':   return 'Cupos agotados'
    case 'ultimos':   return `¡Últimos ${c.disponibles} ${c.disponibles === 1 ? 'cupo' : 'cupos'}!`
    default:          return `${c.disponibles} ${c.disponibles === 1 ? 'cupo disponible' : 'cupos disponibles'}`
  }
})

const clases = computed(() => ({
  sinLimite:  'bg-slate-100 text-slate-600',
  agotado:    'bg-red-50 text-red-700',
  ultimos:    'bg-amber-50 text-amber-700',
  disponible: 'bg-emerald-50 text-emerald-700',
}[estado.value] || 'bg-slate-100 text-slate-600'))

const porcentajeOcupado = computed(() => {
  const c = props.cupos
  if (!c || c.aforo === null || c.aforo === 0) return 0
  return Math.min(100, Math.round((c.inscritos / c.aforo) * 100))
})
</script>

<template>
  <div v-if="cupos">
    <span
      class="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
      :class="clases"
    >
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round"
          d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
      </svg>
      {{ texto }}
    </span>

    <div v-if="mostrarBarra && !sinLimite" class="mt-2">
      <div
        class="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden"
        role="progressbar"
        :aria-valuenow="cupos.inscritos"
        :aria-valuemin="0"
        :aria-valuemax="cupos.aforo"
        :aria-valuetext="`${cupos.inscritos} de ${cupos.aforo} cupos ocupados`"
      >
        <div
          class="h-full rounded-full transition-all duration-500"
          :class="{
            'bg-red-500': estado === 'agotado',
            'bg-amber-500': estado === 'ultimos',
            'bg-emerald-500': estado === 'disponible',
          }"
          :style="{ width: `${porcentajeOcupado}%` }"
        ></div>
      </div>
      <p class="text-xs text-slate-500 mt-1.5">
        {{ cupos.inscritos }} de {{ cupos.aforo }} inscritos
      </p>
    </div>
  </div>
</template>
