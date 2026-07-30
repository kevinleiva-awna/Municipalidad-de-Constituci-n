<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import { useInscripciones } from '../../composables/useInscripciones'
import { useConfirm } from '../../composables/useConfirm'
import EstadoVacio from '../../components/EstadoVacio.vue'
import MiCuentaTabs from '../../components/MiCuentaTabs.vue'
import { descargarICS } from '../../utils/ics'

const { mias, anular } = useInscripciones()
const toast = useToast()
const { confirm } = useConfirm()
const route = useRoute()
const router = useRouter()

const items = ref([])
const total = ref(0)
const page = ref(1)
const limit = ref(20)
const cargando = ref(false)
const error = ref(false)
const anulando = ref(null)

// 'proximas' | 'pasadas', sincronizado con la query string igual que el toggle de
// Calendario, para que el enlace se pueda compartir y el botón atrás funcione.
const estado = ref(route.query.estado === 'pasadas' ? 'pasadas' : 'proximas')

const totalPaginas = computed(() => Math.max(1, Math.ceil(total.value / limit.value)))

watch(estado, (nuevo) => {
  page.value = 1
  router.replace({ query: { ...route.query, estado: nuevo === 'pasadas' ? 'pasadas' : undefined } })
  cargar()
})

async function cargar() {
  cargando.value = true
  error.value = false
  try {
    const data = await mias({ estado: estado.value, page: page.value, limit: limit.value })
    items.value = data.items
    total.value = data.total
  } catch (err) {
    if (err.response?.status !== 401) {
      error.value = true
      toast.error('No se pudieron cargar tus inscripciones')
    }
  } finally {
    cargando.value = false
  }
}

async function anularInscripcion(inscripcion) {
  const ev = inscripcion.evento
  const ok = await confirm({
    title: 'Anular tu inscripción',
    message: `Se liberará tu cupo en "${ev.titulo}". Puedes volver a inscribirte si quedan cupos disponibles.`,
    confirmText: 'Anular inscripción',
    cancelText: 'Mantener',
    variant: 'warning',
  })
  if (!ok) return

  anulando.value = inscripcion.id
  // Se quita optimistamente y se recarga si falla: el listado es corto y la operación
  // casi nunca falla, así la respuesta se siente inmediata.
  const respaldo = items.value
  items.value = items.value.filter((i) => i.id !== inscripcion.id)
  total.value = Math.max(0, total.value - 1)
  try {
    await anular(ev.id)
    toast.success('Inscripción anulada')
  } catch (err) {
    items.value = respaldo
    total.value = respaldo.length
    toast.error(err.response?.data?.error || 'No se pudo anular la inscripción')
    cargar()
  } finally {
    anulando.value = null
  }
}

function irAPagina(n) {
  if (n < 1 || n > totalPaginas.value) return
  page.value = n
  cargar()
}

function fechaDia(iso) {
  return new Date(iso).toLocaleDateString('es-CL', { day: '2-digit' })
}
function fechaMes(iso) {
  return new Date(iso).toLocaleDateString('es-CL', { month: 'short' }).replace('.', '')
}
function fechaHora(iso) {
  return new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })
}
function fechaCompleta(iso) {
  return new Date(iso).toLocaleDateString('es-CL', { weekday: 'long', day: '2-digit', month: 'long' })
}

onMounted(cargar)
</script>

<template>
  <section class="max-w-5xl mx-auto p-6 md:p-8 space-y-6">
    <header>
      <p class="text-brand font-semibold uppercase tracking-[0.12em] text-xs mb-1">Cuenta</p>
      <h1 class="text-3xl md:text-4xl font-bold text-slate-900">Mis inscripciones</h1>
      <p class="text-slate-500 mt-1">Los eventos en los que reservaste tu cupo.</p>
      <div class="mt-4">
        <MiCuentaTabs />
      </div>
    </header>

    <!-- Toggle próximas / pasadas -->
    <div class="inline-flex rounded-xl border border-slate-200 bg-white p-1" role="group" aria-label="Filtrar inscripciones">
      <button
        v-for="op in [{ v: 'proximas', l: 'Próximas' }, { v: 'pasadas', l: 'Pasadas' }]"
        :key="op.v"
        type="button"
        class="px-4 py-2 rounded-lg text-sm font-semibold transition"
        :class="estado === op.v ? 'bg-brand text-white shadow-brand' : 'text-slate-600 hover:bg-slate-50'"
        :aria-pressed="estado === op.v"
        @click="estado = op.v"
      >{{ op.l }}</button>
    </div>

    <!-- Cargando -->
    <div v-if="cargando && !items.length" class="space-y-3">
      <div v-for="n in 4" :key="n" class="h-24 bg-slate-100 rounded-2xl animate-pulse"></div>
    </div>

    <!-- Error -->
    <div v-else-if="error" class="bg-white rounded-2xl shadow-soft border border-slate-100">
      <EstadoVacio
        variant="error"
        titulo="No se pudieron cargar tus inscripciones"
        mensaje="Revisa tu conexión e inténtalo de nuevo."
      >
        <button
          class="inline-flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-xl hover:bg-brand-600 transition shadow-brand font-semibold"
          @click="cargar"
        >Reintentar</button>
      </EstadoVacio>
    </div>

    <!-- Vacío -->
    <div v-else-if="!items.length" class="bg-white rounded-2xl shadow-soft border border-slate-100">
      <EstadoVacio
        :titulo="estado === 'pasadas' ? 'No tienes eventos pasados' : 'Aún no te has inscrito a ningún evento'"
        :mensaje="estado === 'pasadas'
          ? 'Acá aparecerán los eventos a los que asististe.'
          : 'Explora la cartelera y reserva tu cupo en los eventos con capacidad limitada.'"
      >
        <RouterLink
          v-if="estado !== 'pasadas'"
          to="/calendario"
          class="inline-flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-xl hover:bg-brand-600 transition shadow-brand font-semibold"
        >Ver la cartelera</RouterLink>
      </EstadoVacio>
    </div>

    <!-- Listado -->
    <div v-else class="space-y-3">
      <article
        v-for="i in items"
        :key="i.id"
        class="bg-white rounded-2xl shadow-soft border border-slate-100 p-4 flex flex-wrap md:flex-nowrap items-center gap-4"
      >
        <!-- Bloque de fecha, mismo lenguaje visual que GestionEventos -->
        <div class="w-14 h-14 rounded-xl bg-brand-50 text-brand flex flex-col items-center justify-center flex-shrink-0">
          <span class="text-[10px] font-bold uppercase leading-none">{{ fechaMes(i.evento.fecha) }}</span>
          <span class="text-xl font-bold leading-none mt-0.5">{{ fechaDia(i.evento.fecha) }}</span>
        </div>

        <div class="flex-1 min-w-0">
          <h2 class="font-bold text-slate-900 truncate">{{ i.evento.titulo }}</h2>
          <p class="text-sm text-slate-600 mt-0.5 capitalize">
            {{ fechaCompleta(i.evento.fecha) }} · {{ fechaHora(i.evento.fecha) }} h
          </p>
          <p class="text-sm text-slate-500 truncate">{{ i.evento.lugar }}</p>

          <!-- Butacas del teatro. El vecino tiene que poder ver dónde le toca sentarse
               sin abrir el evento, que es lo primero que se pregunta al llegar. -->
          <div v-if="i.butacas?.length" class="mt-2 flex flex-wrap items-center gap-1.5">
            <span class="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              {{ i.butacas.length === 1 ? 'Butaca' : 'Butacas' }}
            </span>
            <span
              v-for="b in i.butacas"
              :key="b.id"
              class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold"
              :class="b.tipo === 'MOVILIDAD_REDUCIDA'
                ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300'
                : 'bg-brand-50 text-brand-700'"
              :title="`${b.nombre}${b.tipo === 'MOVILIDAD_REDUCIDA' ? ' · movilidad reducida' : ''}`"
            >{{ b.etiqueta }}</span>
            <span class="text-[11px] text-slate-400">
              · {{ i.butacas.length }} {{ i.butacas.length === 1 ? 'persona' : 'personas' }}
            </span>
          </div>
        </div>

        <div class="flex items-center gap-2 flex-wrap">
          <RouterLink
            :to="`/eventos/${i.evento.id}`"
            class="px-3.5 py-2 rounded-lg text-sm font-semibold text-brand hover:bg-brand-50 transition"
          >Ver evento</RouterLink>

          <button
            type="button"
            class="px-3.5 py-2 rounded-lg text-sm font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 transition"
            @click="descargarICS(i.evento)"
          >Agregar al calendario</button>

          <!-- Solo en próximas: anular una asistencia ya ocurrida borraría el registro
               histórico que la Municipalidad necesita conservar. -->
          <button
            v-if="estado !== 'pasadas'"
            type="button"
            :disabled="anulando === i.id"
            class="px-3.5 py-2 rounded-lg text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50 transition"
            @click="anularInscripcion(i)"
          >{{ anulando === i.id ? 'Anulando…' : 'Anular' }}</button>
        </div>
      </article>

      <!-- Paginación -->
      <div v-if="totalPaginas > 1" class="flex items-center justify-between pt-2 text-sm">
        <p class="text-slate-500">Página {{ page }} de {{ totalPaginas }} · {{ total }} inscripciones</p>
        <div class="flex items-center gap-1">
          <button
            :disabled="page === 1"
            class="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition"
            @click="irAPagina(page - 1)"
          >← Anterior</button>
          <button
            :disabled="page === totalPaginas"
            class="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition"
            @click="irAPagina(page + 1)"
          >Siguiente →</button>
        </div>
      </div>
    </div>
  </section>
</template>
