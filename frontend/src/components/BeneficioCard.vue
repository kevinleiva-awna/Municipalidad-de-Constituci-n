<script setup>
import { computed } from 'vue'

// Aquí la prop `bloqueado` SÍ tiene sentido (a diferencia de EventoCard): el gancho
// del Home renderiza cascarones decorativos sin datos reales, para insinuar el
// catálogo sin filtrarlo.
const props = defineProps({
  beneficio: { type: Object, default: null },
  bloqueado: { type: Boolean, default: false },
})

const descuentoTexto = computed(() => {
  const b = props.beneficio
  if (!b) return ''
  switch (b.tipoDescuento) {
    case 'PORCENTAJE': return `${b.valorDescuento}% dcto.`
    case 'MONTO':      return `-$${Number(b.valorDescuento || 0).toLocaleString('es-CL')}`
    case 'DOSXUNO':    return '2x1'
    default:           return 'Beneficio'
  }
})

const DIA_MS = 24 * 60 * 60 * 1000

const vigencia = computed(() => {
  const b = props.beneficio
  if (!b || !b.vigenteHasta) return { texto: 'Sin fecha de término', tono: 'neutro' }

  const hasta = new Date(b.vigenteHasta)
  const hoy = new Date()
  const dias = Math.ceil((hasta - hoy) / DIA_MS)

  if (dias < 0) return { texto: 'Vencido', tono: 'vencido' }
  if (dias <= 7) {
    return {
      texto: dias <= 1 ? 'Vence hoy' : `Últimos ${dias} días`,
      tono: 'urgente',
    }
  }
  return {
    texto: `Vigente hasta ${hasta.toLocaleDateString('es-CL', { day: '2-digit', month: 'short' })}`,
    tono: 'neutro',
  }
})
</script>

<template>
  <!-- Cascarón decorativo: nada de su interior debe leerse ni tabularse -->
  <div v-if="bloqueado" class="card-evento" aria-hidden="true">
    <div class="card-media bg-slate-100">
      <div class="absolute inset-0 velo-bloqueado p-5 flex flex-col justify-end gap-2">
        <div class="h-3 w-1/3 bg-slate-300 rounded"></div>
        <div class="h-4 w-3/4 bg-slate-300 rounded"></div>
      </div>
      <div class="absolute inset-0 flex items-center justify-center">
        <span class="w-11 h-11 rounded-2xl bg-white/90 shadow-soft-md flex items-center justify-center text-brand">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round"
              d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
          </svg>
        </span>
      </div>
    </div>
    <div class="p-5 space-y-2">
      <div class="h-3 w-1/2 bg-slate-200 rounded velo-bloqueado"></div>
      <div class="h-4 w-4/5 bg-slate-200 rounded velo-bloqueado"></div>
    </div>
  </div>

  <article
    v-else-if="beneficio"
    class="card-evento card-evento-hover"
    :class="{ 'opacity-60': vigencia.tono === 'vencido' }"
  >
    <div class="card-media">
      <img
        v-if="beneficio.imagenUrl"
        :src="beneficio.imagenUrl"
        :alt="`${beneficio.titulo} en ${beneficio.comercio}`"
        class="w-full h-full object-cover"
      />
      <div v-else class="card-media-fallback">
        <div class="absolute inset-0 opacity-20"
          style="background-image: radial-gradient(circle at 30% 30%, white 0, transparent 40%), radial-gradient(circle at 70% 70%, white 0, transparent 50%);">
        </div>
        <span class="text-5xl font-bold text-white/80 relative">
          {{ beneficio.comercio?.[0]?.toUpperCase() || '·' }}
        </span>
      </div>

      <span class="absolute top-3 right-3 bg-amber-500 text-white text-xs font-bold px-3 py-1.5 rounded-full shadow-soft-md">
        {{ descuentoTexto }}
      </span>
    </div>

    <div class="p-5 flex-1 flex flex-col">
      <p class="text-[11px] font-semibold text-brand uppercase tracking-[0.1em] mb-1 line-clamp-1">
        {{ beneficio.comercio }}
      </p>
      <h3 class="text-lg font-bold text-slate-900 leading-snug line-clamp-2">{{ beneficio.titulo }}</h3>

      <p v-if="beneficio.descripcion" class="mt-2 text-sm text-slate-600 line-clamp-2 leading-relaxed">
        {{ beneficio.descripcion }}
      </p>

      <p v-if="beneficio.direccionComercio" class="mt-3 text-sm text-slate-600 flex items-center gap-2">
        <svg class="w-4 h-4 text-slate-400 flex-shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
          <path stroke-linecap="round" stroke-linejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
        <span class="line-clamp-1">{{ beneficio.direccionComercio }}</span>
      </p>

      <p v-if="beneficio.condiciones" class="mt-3 text-xs text-slate-500 leading-relaxed line-clamp-2">
        {{ beneficio.condiciones }}
      </p>

      <div class="mt-auto pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
        <span
          class="text-xs font-semibold px-2.5 py-1 rounded-full"
          :class="{
            'bg-amber-50 text-amber-700': vigencia.tono === 'urgente',
            'bg-slate-100 text-slate-500': vigencia.tono === 'vencido',
            'bg-slate-50 text-slate-600': vigencia.tono === 'neutro',
          }"
        >{{ vigencia.texto }}</span>
        <span v-if="!beneficio.publicado" class="text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
          Borrador
        </span>
      </div>
    </div>
  </article>
</template>
