<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useToast } from 'vue-toastification'
import { useInscripciones } from '../../composables/useInscripciones'
import { useConfirm } from '../../composables/useConfirm'
import EstadoVacio from '../../components/EstadoVacio.vue'
import BadgeCupos from '../../components/BadgeCupos.vue'
import { formatearRut } from '../../utils/rut'
import { formatearTelefono } from '../../utils/telefono'

const props = defineProps({ id: { type: String, required: true } })

const { asistentes, descargarAsistentesCSV } = useInscripciones()
const toast = useToast()
const { confirm } = useConfirm()

const evento = ref(null)
const cupos = ref(null)
const items = ref([])
const total = ref(0)
const page = ref(1)
const limit = ref(50)
const busqueda = ref('')
const cargando = ref(false)
const exportando = ref(false)
const error = ref('')

const totalPaginas = computed(() => Math.max(1, Math.ceil(total.value / limit.value)))

const conButacas = computed(() => Boolean(evento.value?.requiereButaca))

// Personas ≠ inscripciones en el teatro: un grupo familiar es UNA inscripción y
// varias butacas. Es la cifra que la Muni necesita para saber cuánta gente llega.
const totalPersonas = computed(() => items.value.reduce((acc, i) => acc + (i.personas || 1), 0))

let timer
watch(busqueda, () => {
  clearTimeout(timer)
  timer = setTimeout(() => {
    page.value = 1
    cargar()
  }, 300)
})

async function cargar() {
  cargando.value = true
  error.value = ''
  try {
    const params = { page: page.value, limit: limit.value }
    if (busqueda.value) params.q = busqueda.value
    const data = await asistentes(props.id, params)
    evento.value = data.evento
    cupos.value = data.cupos
    items.value = data.items
    total.value = data.total
  } catch (err) {
    const status = err.response?.status
    // Un FUNCIONARIO que no creó el evento recibe 403; conviene decírselo, no dejarlo
    // frente a una tabla vacía.
    if (status === 403) error.value = 'No tienes acceso a los asistentes de este evento. Solo puedes ver los de tus propios eventos.'
    else if (status === 404) error.value = 'El evento no existe.'
    else if (status !== 401) error.value = 'No se pudieron cargar los asistentes.'
  } finally {
    cargando.value = false
  }
}

async function exportar() {
  if (exportando.value) return

  // El archivo lleva RUT y contacto de los vecinos: es dato personal (Ley 19.628).
  // Vale la fricción de una confirmación explícita antes de que salga del sistema.
  const n = conButacas.value ? total.value : (cupos.value?.inscritos ?? total.value)
  const ok = await confirm({
    title: 'Exportar datos personales',
    message: `El archivo incluye nombre, apellido, RUT y contacto de ${n} `
      + `${n === 1 ? 'inscripción' : 'inscripciones'}`
      // En el teatro el CSV lleva además el nombre de cada acompañante, que son
      // personas que nunca crearon una cuenta: conviene decirlo antes de exportar.
      + (conButacas.value
        ? `, más el nombre de cada acompañante y su butaca (${totalPersonas.value} personas en total)`
        : '')
      + '. Úsalo solo para la gestión de este evento.',
    confirmText: 'Descargar CSV',
    cancelText: 'Cancelar',
    variant: 'warning',
  })
  if (!ok) return

  exportando.value = true
  try {
    await descargarAsistentesCSV(props.id)
    toast.success('CSV descargado')
  } catch (err) {
    toast.error('No se pudo generar el CSV')
  } finally {
    exportando.value = false
  }
}

function irAPagina(n) {
  if (n < 1 || n > totalPaginas.value) return
  page.value = n
  cargar()
}

function inicialesDe(nombre, apellido) {
  const n = (nombre || '').trim()
  const a = (apellido || '').trim()
  if (n && a) return (n[0] + a[0]).toUpperCase()
  return (n || '?').slice(0, 2).toUpperCase()
}

function fmtFechaHora(iso) {
  return new Date(iso).toLocaleString('es-CL', { dateStyle: 'short', timeStyle: 'short' })
}

function fmtFechaEvento(iso) {
  return new Date(iso).toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' })
}

onMounted(cargar)
</script>

<template>
  <section class="max-w-7xl mx-auto p-6 md:p-8 space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div class="min-w-0">
        <p class="text-brand font-semibold uppercase tracking-[0.12em] text-xs mb-1">Administración</p>
        <h1 class="text-3xl md:text-4xl font-bold text-slate-900">Asistentes</h1>
        <p v-if="evento" class="text-slate-500 mt-1">
          <RouterLink :to="`/eventos/${evento.id}`" class="font-semibold text-slate-700 hover:text-brand transition">
            {{ evento.titulo }}
          </RouterLink>
          <span class="text-slate-400"> · {{ fmtFechaEvento(evento.fecha) }}</span>
        </p>
      </div>
      <div class="flex items-center gap-2">
        <RouterLink
          to="/admin/eventos"
          class="inline-flex items-center gap-2 border border-slate-200 bg-white text-slate-700 px-4 py-2.5 rounded-xl hover:bg-slate-50 transition font-medium"
        >← Volver a eventos</RouterLink>
        <button
          :disabled="exportando || !items.length"
          class="inline-flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-xl hover:bg-brand-600 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 transition shadow-brand font-semibold"
          @click="exportar"
        >
          <svg v-if="exportando" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
          </svg>
          <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          {{ exportando ? 'Exportando…' : 'Exportar CSV' }}
        </button>
      </div>
    </header>

    <!-- Error de acceso o de carga -->
    <div v-if="error" class="bg-white rounded-2xl shadow-soft border border-slate-100">
      <EstadoVacio variant="error" titulo="No se pudo mostrar el listado" :mensaje="error">
        <RouterLink
          to="/admin/eventos"
          class="inline-flex items-center gap-2 border border-slate-200 text-slate-700 px-5 py-2.5 rounded-xl hover:bg-slate-50 transition font-semibold"
        >Volver a eventos</RouterLink>
      </EstadoVacio>
    </div>

    <template v-else>
      <!-- Resumen -->
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div class="rounded-2xl p-4 border bg-slate-50 text-slate-700 border-slate-200">
          <p class="text-[11px] font-semibold uppercase tracking-wide opacity-80">
            {{ conButacas ? 'Butacas ocupadas' : 'Inscritos' }}
          </p>
          <p class="text-3xl font-bold mt-1">{{ cupos?.inscritos ?? '—' }}</p>
        </div>
        <!-- En el teatro las dos cifras se separan: la Muni llama por inscripción
             (un teléfono por grupo) pero prepara la sala por personas. -->
        <div v-if="conButacas" class="rounded-2xl p-4 border bg-white text-slate-700 border-slate-200">
          <p class="text-[11px] font-semibold uppercase tracking-wide opacity-80">Personas / grupos</p>
          <p class="text-3xl font-bold mt-1">
            {{ totalPersonas }}
            <span class="text-base font-semibold text-slate-400">/ {{ total }}</span>
          </p>
        </div>
        <div class="rounded-2xl p-4 border bg-brand-50 text-brand-700 border-brand-100">
          <p class="text-[11px] font-semibold uppercase tracking-wide opacity-80">
            {{ conButacas ? 'Butacas de la sala' : 'Aforo' }}
          </p>
          <p class="text-3xl font-bold mt-1">{{ cupos?.aforo ?? 'Sin límite' }}</p>
        </div>
        <div class="rounded-2xl p-4 border bg-emerald-50 text-emerald-700 border-emerald-100">
          <p class="text-[11px] font-semibold uppercase tracking-wide opacity-80">
            {{ conButacas ? 'Butacas libres' : 'Cupos disponibles' }}
          </p>
          <p class="text-3xl font-bold mt-1">
            {{ cupos?.disponibles === null ? '∞' : (cupos?.disponibles ?? '—') }}
          </p>
        </div>
      </div>

      <div v-if="cupos" class="max-w-md">
        <BadgeCupos :cupos="cupos" mostrar-barra />
      </div>

      <!-- Buscador -->
      <div class="bg-white rounded-2xl shadow-soft p-4 border border-slate-100">
        <div class="relative">
          <span class="absolute inset-y-0 left-3 flex items-center text-slate-400 pointer-events-none">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </span>
          <input
            v-model="busqueda"
            type="search"
            placeholder="Buscar por nombre, apellido, email o RUT…"
            class="w-full rounded-xl border border-slate-200 pl-10 pr-4 py-2.5 text-sm focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition"
          />
        </div>
      </div>

      <!-- Cargando -->
      <div v-if="cargando && !items.length" class="bg-white rounded-2xl shadow-soft p-5 space-y-3 border border-slate-100">
        <div v-for="n in 5" :key="n" class="h-14 bg-slate-100 rounded-xl animate-pulse"></div>
      </div>

      <!-- Vacío -->
      <div v-else-if="!items.length" class="bg-white rounded-2xl shadow-soft border border-slate-100">
        <EstadoVacio
          icono="usuarios"
          :titulo="busqueda ? 'Sin resultados' : 'Todavía no hay inscritos'"
          :mensaje="busqueda
            ? 'Prueba con otro término de búsqueda.'
            : 'Cuando los vecinos reserven su cupo aparecerán en este listado.'"
        />
      </div>

      <!-- Tabla -->
      <div v-else class="bg-white rounded-2xl shadow-soft overflow-hidden border border-slate-100">
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead>
              <tr class="bg-slate-50 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500 text-left">
                <th class="px-5 py-3">Asistente</th>
                <th v-if="conButacas" class="px-5 py-3">Butacas y acompañantes</th>
                <th class="px-5 py-3">Email</th>
                <th class="px-5 py-3">RUT</th>
                <th class="px-5 py-3">Teléfono</th>
                <th class="px-5 py-3">Sector</th>
                <th class="px-5 py-3">Inscrito</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="i in items" :key="i.id" class="hover:bg-slate-50/70 transition">
                <td class="px-5 py-4">
                  <div class="flex items-center gap-3">
                    <div class="w-9 h-9 rounded-xl bg-gradient-to-br from-brand to-brand-700 text-white font-bold flex items-center justify-center text-xs flex-shrink-0">
                      {{ inicialesDe(i.usuario.nombre, i.usuario.apellido) }}
                    </div>
                    <div>
                      <p class="font-semibold text-slate-900">
                        {{ i.usuario.nombre }} {{ i.usuario.apellido || '' }}
                      </p>
                      <p v-if="conButacas" class="text-xs text-slate-500">
                        {{ i.personas }} {{ i.personas === 1 ? 'persona' : 'personas' }}
                      </p>
                    </div>
                  </div>
                </td>

                <td v-if="conButacas" class="px-5 py-4">
                  <ul v-if="i.butacas?.length" class="space-y-1">
                    <li v-for="b in i.butacas" :key="b.id" class="flex items-center gap-2 whitespace-nowrap">
                      <span
                        class="inline-flex items-center justify-center min-w-[2.5rem] px-1.5 py-0.5 rounded text-[11px] font-bold"
                        :class="b.tipo === 'MOVILIDAD_REDUCIDA'
                          ? 'bg-amber-100 text-amber-800 ring-1 ring-amber-300'
                          : 'bg-slate-100 text-slate-700'"
                        :title="b.tipo === 'MOVILIDAD_REDUCIDA' ? 'Movilidad reducida' : null"
                      >{{ b.etiqueta }}</span>
                      <span class="text-slate-700 text-xs">{{ b.nombre }}</span>
                    </li>
                  </ul>
                  <span v-else class="text-slate-400">—</span>
                </td>

                <td class="px-5 py-4 text-slate-700 truncate max-w-[240px]">{{ i.usuario.email }}</td>
                <td class="px-5 py-4 text-slate-700 whitespace-nowrap">
                  {{ i.usuario.rut ? formatearRut(i.usuario.rut) : '—' }}
                </td>
                <td class="px-5 py-4 text-slate-700 whitespace-nowrap">
                  {{ i.usuario.telefono ? formatearTelefono(i.usuario.telefono) : '—' }}
                </td>
                <td class="px-5 py-4 text-slate-600">{{ i.usuario.sector || '—' }}</td>
                <td class="px-5 py-4 text-xs text-slate-500 whitespace-nowrap">{{ fmtFechaHora(i.createdAt) }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Paginación -->
        <div v-if="totalPaginas > 1" class="flex items-center justify-between px-5 py-4 border-t border-slate-100 text-sm">
          <p class="text-slate-500">Página {{ page }} de {{ totalPaginas }} · {{ total }} asistentes</p>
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
    </template>
  </section>
</template>
