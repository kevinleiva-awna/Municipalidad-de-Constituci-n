<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import FullCalendar from '@fullcalendar/vue3'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import listPlugin from '@fullcalendar/list'
import interactionPlugin from '@fullcalendar/interaction'
import esLocale from '@fullcalendar/core/locales/es'
import { useEventos } from '../../composables/useEventos'
import { useAuthStore } from '../../stores/auth.store'
import EventoCard from '../../components/EventoCard.vue'
import EventoBloqueadoCard from '../../components/EventoBloqueadoCard.vue'
import CtaRegistro from '../../components/CtaRegistro.vue'
import EstadoVacio from '../../components/EstadoVacio.vue'

const router = useRouter()
const route = useRoute()
const toast = useToast()
const auth = useAuthStore()
const { listar } = useEventos()

const calendarRef = ref(null)
const teaserRef = ref(null)
const eventos = ref([])
const opcionesBase = ref([])
const cargando = ref(false)
const cargaInicial = ref(true)
const error = ref(false)
const bloqueados = ref(null)
const modo = ref('calendario') // 'calendario' | 'tarjetas'
const avisoTeaser = ref('')
const teaserDestacado = ref(false)

const anonimo = computed(() => !auth.isAuthenticated)

const filtros = reactive({
  categoria: '',
  lugar: '',
  tipo: '',
})

const categoriasDisponibles = computed(() => uniques(opcionesBase.value.map((e) => e.categoria)))
const lugaresDisponibles    = computed(() => uniques(opcionesBase.value.map((e) => e.lugar)))
const tiposDisponibles      = computed(() => uniques(opcionesBase.value.map((e) => e.tipo)))

function uniques(arr) {
  return [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))
}

const sinFiltros = computed(() => !filtros.categoria && !filtros.lugar && !filtros.tipo)

// Una sola request. Antes el mount hacía dos llamadas idénticas (cargar +
// cargarOpcionesBase) y los selects se poblaban con el mismo conjunto.
async function cargar() {
  cargando.value = true
  error.value = false
  try {
    // El backend topa el limit en 100; pedir 200 no sirve de nada.
    const params = { limit: 100 }
    if (filtros.categoria) params.categoria = filtros.categoria
    if (filtros.lugar)     params.lugar     = filtros.lugar
    if (filtros.tipo)      params.tipo      = filtros.tipo

    const data = await listar(params)
    eventos.value = data.items
    bloqueados.value = data.bloqueados

    // Los selects se pueblan con el conjunto SIN filtrar, para no ir quedándose sin
    // opciones a medida que se filtra.
    if (cargaInicial.value || sinFiltros.value) opcionesBase.value = data.items

    // Si el primer evento cae fuera del mes visible, salta a él. Para el anónimo se
    // omite: validRange impediría el gotoDate y confundiría más que ayudar.
    if (!cargaInicial.value && !anonimo.value && data.items.length > 0 && calendarRef.value) {
      const api = calendarRef.value.getApi()
      const view = api.view
      const first = new Date(data.items[0].fecha)
      if (first < view.activeStart || first >= view.activeEnd) {
        api.gotoDate(first)
      }
    }
    cargaInicial.value = false
  } catch (err) {
    error.value = true
    toast.error('No se pudieron cargar los eventos')
  } finally {
    cargando.value = false
  }
}

function limpiar() {
  filtros.categoria = ''
  filtros.lugar = ''
  filtros.tipo = ''
}

// Rango navegable para el visitante sin cuenta: solo el mes en curso.
//
// Se acota la navegación en vez de permitir meses futuros vacíos. Un mes en blanco es
// la peor lectura posible ("no hay nada en agosto"), y un overlay sobre la grilla ya
// navegada es frágil: hay que sincronizar datesSet, se recalcula en cada vista y el DOM
// de abajo sigue siendo alcanzable por teclado.
//
// Con validRange, FullCalendar deshabilita prev/next con el atributo `disabled` real
// —los lectores de pantalla lo anuncian solos— y pinta los días de relleno en gris.
const rangoMesActual = computed(() => {
  const hoy = new Date()
  return {
    start: new Date(hoy.getFullYear(), hoy.getMonth(), 1),
    end: new Date(hoy.getFullYear(), hoy.getMonth() + 1, 1), // `end` es exclusivo
  }
})

const mesesBloqueadosTexto = computed(() => {
  const nombres = (bloqueados.value?.meses || []).map((m) => m.etiqueta)
  if (!nombres.length) return ''
  if (nombres.length === 1) return nombres[0]
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
})

// El botón "Meses siguientes 🔒" evita la sensación de calendario roto: en vez de
// dejar los controles muertos, lleva al teaser y lo anuncia por aria-live.
function mostrarTeaser() {
  teaserRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  teaserDestacado.value = true
  avisoTeaser.value = mesesBloqueadosTexto.value
    ? `La cartelera de ${mesesBloqueadosTexto.value} requiere una cuenta gratuita.`
    : 'La cartelera de los meses siguientes requiere una cuenta gratuita.'
  setTimeout(() => { teaserDestacado.value = false }, 2000)
}

const eventosCalendario = computed(() =>
  eventos.value.map((e) => ({
    id: String(e.id),
    title: e.titulo,
    start: e.fecha,
    end: e.fechaFin || undefined,
    extendedProps: { lugar: e.lugar, tipo: e.tipo, categoria: e.categoria },
  }))
)

const eventosOrdenados = computed(() =>
  [...eventos.value].sort((a, b) => new Date(a.fecha) - new Date(b.fecha))
)

const calendarOptions = computed(() => ({
  plugins: [dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin],
  initialView: 'dayGridMonth',
  locale: esLocale,
  // Como esto es un computed sobre auth.isAuthenticated, al iniciar sesión el
  // calendario se libera solo, sin recargar la página.
  validRange: anonimo.value ? rangoMesActual.value : undefined,
  customButtons: anonimo.value
    ? { bloqueado: { text: 'Meses siguientes 🔒', click: mostrarTeaser } }
    : {},
  headerToolbar: {
    left: 'prev,next today',
    center: 'title',
    // Al anónimo se le ofrecen menos vistas: semana y día dentro de un solo mes no
    // aportan y multiplican los estados vacíos.
    right: anonimo.value
      ? 'bloqueado dayGridMonth,listMonth'
      : 'dayGridMonth,timeGridWeek,timeGridDay,listMonth',
  },
  buttonText: {
    today: 'Hoy',
    month: 'Mes',
    week: 'Semana',
    day: 'Día',
    list: 'Lista',
  },
  views: {
    listMonth: {
      listDayFormat: { weekday: 'long', day: 'numeric', month: 'long' },
      listDaySideFormat: false,
      noEventsText: 'No hay eventos en este mes',
    },
  },
  events: eventosCalendario.value,
  eventClick: (info) => {
    router.push(`/eventos/${info.event.id}`)
  },
  height: 'auto',
  eventDisplay: 'block',
  eventBackgroundColor: '#185FA5',
  eventBorderColor: '#134C84',
  dayMaxEventRows: 3,
  moreLinkText: (n) => `+${n} más`,
}))

watch(filtros, cargar, { deep: true })

// Sync filtros y modo a la URL
watch([filtros, modo], () => {
  const query = { ...route.query }
  const setOrDelete = (key, val) => {
    if (val) query[key] = val
    else delete query[key]
  }
  setOrDelete('categoria', filtros.categoria)
  setOrDelete('lugar',     filtros.lugar)
  setOrDelete('tipo',      filtros.tipo)
  setOrDelete('modo',      modo.value === 'tarjetas' ? 'tarjetas' : '')
  router.replace({ query }).catch(() => {})
}, { deep: true })

onMounted(() => {
  // Hidratar filtros y modo desde la URL
  if (route.query.categoria) filtros.categoria = String(route.query.categoria)
  if (route.query.lugar)     filtros.lugar     = String(route.query.lugar)
  if (route.query.tipo)      filtros.tipo      = String(route.query.tipo)
  if (route.query.modo === 'tarjetas') modo.value = 'tarjetas'

  cargar()
})
</script>

<template>
  <section class="max-w-6xl mx-auto p-4 md:p-8 space-y-6">
    <header>
      <p class="text-brand font-semibold uppercase tracking-[0.12em] text-xs mb-1">Agenda pública</p>
      <h1 class="text-3xl md:text-4xl font-bold text-slate-900">Calendario cultural</h1>
      <p class="text-slate-500 mt-1">Explora los próximos eventos de Constitución.</p>
      <!-- Explicación permanente del recorte: el visitante debe entender por qué los
           controles del calendario están limitados, sin tener que pulsar nada. -->
      <p v-if="anonimo && bloqueados" class="text-sm text-slate-500 mt-2">
        Sin cuenta se muestra solo la cartelera del mes en curso.
        <button type="button" class="font-semibold text-brand hover:underline" @click="mostrarTeaser">
          Ver qué hay más adelante
        </button>
      </p>
      <p class="sr-only" role="status" aria-live="polite">{{ avisoTeaser }}</p>
    </header>

    <!-- Toggle de vista -->
    <div class="flex flex-wrap items-center gap-3">
      <div class="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-soft">
        <button
          @click="modo = 'calendario'"
          :class="modo === 'calendario' ? 'bg-brand text-white shadow-brand' : 'text-slate-500 hover:text-slate-900'"
          class="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          Calendario
        </button>
        <button
          @click="modo = 'tarjetas'"
          :class="modo === 'tarjetas' ? 'bg-brand text-white shadow-brand' : 'text-slate-500 hover:text-slate-900'"
          class="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
          </svg>
          Tarjetas
        </button>
      </div>
    </div>

    <div class="bg-white rounded-2xl shadow-soft p-5 flex flex-wrap items-end gap-3 border border-slate-100">
      <!-- Para el anónimo los selects solo contienen valores del mes en curso: es la
           consecuencia correcta de no enviar los datos bloqueados. Se etiqueta en vez
           de simularlo. -->
      <label class="block min-w-[150px] flex-1">
        <span class="text-[11px] text-slate-500 uppercase tracking-[0.08em] font-semibold">
          Categoría<span v-if="anonimo && bloqueados" class="normal-case tracking-normal font-normal"> · del mes en curso</span>
        </span>
        <select v-model="filtros.categoria" class="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition">
          <option value="">Todas</option>
          <option v-for="c in categoriasDisponibles" :key="c" :value="c">{{ c }}</option>
        </select>
      </label>
      <label class="block min-w-[180px] flex-1">
        <span class="text-[11px] text-slate-500 uppercase tracking-[0.08em] font-semibold">Lugar</span>
        <select v-model="filtros.lugar" class="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition">
          <option value="">Todos</option>
          <option v-for="l in lugaresDisponibles" :key="l" :value="l">{{ l }}</option>
        </select>
      </label>
      <label class="block min-w-[150px] flex-1">
        <span class="text-[11px] text-slate-500 uppercase tracking-[0.08em] font-semibold">Tipo</span>
        <select v-model="filtros.tipo" class="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition">
          <option value="">Todos</option>
          <option v-for="t in tiposDisponibles" :key="t" :value="t">{{ t }}</option>
        </select>
      </label>
      <button
        type="button"
        @click="limpiar"
        class="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium hover:bg-slate-50 transition"
      >Limpiar</button>

      <div class="ml-auto flex items-center gap-2">
        <span v-if="cargando" class="inline-flex items-center gap-1.5 text-sm text-slate-500">
          <svg class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
          </svg>
          Cargando…
        </span>
        <span v-else class="inline-flex items-center gap-1.5 text-sm text-brand font-semibold">
          <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
          <template v-if="bloqueados">
            {{ eventos.length }} este mes · {{ bloqueados.total }} bloqueados 🔒
          </template>
          <template v-else>{{ eventos.length }} eventos</template>
        </span>
      </div>
    </div>

    <!-- Vista calendario -->
    <div v-if="modo === 'calendario'" class="bg-white rounded-2xl shadow-soft p-4 md:p-6 border border-slate-100">
      <FullCalendar ref="calendarRef" :options="calendarOptions" />
    </div>

    <!-- Vista tarjetas -->
    <div v-else>
      <div v-if="cargando && !eventos.length" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <div v-for="n in 6" :key="n" class="bg-white rounded-2xl overflow-hidden shadow-soft animate-pulse">
          <div class="aspect-[16/10] bg-slate-200"></div>
          <div class="p-5 space-y-3">
            <div class="h-3 bg-slate-200 rounded w-1/3"></div>
            <div class="h-5 bg-slate-200 rounded w-4/5"></div>
            <div class="h-3 bg-slate-200 rounded w-2/3"></div>
          </div>
        </div>
      </div>

      <div v-else-if="!eventosOrdenados.length" class="bg-white rounded-2xl p-12 text-center shadow-soft border border-slate-100">
        <div class="w-16 h-16 mx-auto rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
          <svg class="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </div>
        <p class="font-semibold text-slate-900">Sin eventos con estos filtros</p>
        <p class="text-sm text-slate-500 mt-1">Prueba limpiando o cambiando los filtros.</p>
      </div>

      <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <EventoCard v-for="ev in eventosOrdenados" :key="ev.id" :evento="ev" />
        <EventoBloqueadoCard
          v-for="mes in (bloqueados?.meses || [])"
          :key="mes.clave"
          :mes="mes"
          :redirect="route.fullPath"
        />
      </div>
    </div>

    <!-- Teaser: visible en ambos modos, solo para el anónimo con meses bloqueados -->
    <div
      v-if="anonimo && bloqueados && !error"
      ref="teaserRef"
      class="rounded-2xl transition-shadow"
      :class="teaserDestacado ? 'ring-2 ring-brand ring-offset-4' : ''"
    >
      <CtaRegistro
        variant="soft"
        icono="candado"
        :redirect="route.fullPath"
        titulo="La cartelera completa es para vecinos registrados"
        :descripcion="`Hay ${bloqueados.total} ${bloqueados.total === 1 ? 'evento' : 'eventos'} más${mesesBloqueadosTexto ? ` en ${mesesBloqueadosTexto}` : ''}${bloqueados.hayMasMeses ? ' y en los meses siguientes' : ''}. Crea tu cuenta gratis para verlos, inscribirte y acceder a los beneficios.`"
      >
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <EventoBloqueadoCard
            v-for="mes in bloqueados.meses.slice(0, 3)"
            :key="mes.clave"
            :mes="mes"
            :redirect="route.fullPath"
          />
        </div>
      </CtaRegistro>
    </div>

    <!-- Error de carga -->
    <div v-if="error" class="bg-white rounded-2xl shadow-soft border border-slate-100">
      <EstadoVacio
        variant="error"
        titulo="No se pudo cargar el calendario"
        mensaje="Revisa tu conexión e inténtalo de nuevo."
      >
        <button
          class="inline-flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-xl hover:bg-brand-600 transition shadow-brand font-semibold"
          @click="cargar"
        >Reintentar</button>
      </EstadoVacio>
    </div>
  </section>
</template>

<style>
.fc .fc-button-primary {
  background-color: #185FA5;
  border-color: #134C84;
}
.fc .fc-button-primary:hover {
  background-color: #134C84;
  border-color: #0E3963;
}
.fc .fc-button-primary:not(:disabled).fc-button-active,
.fc .fc-button-primary:not(:disabled):active {
  background-color: #0E3963;
  border-color: #0A2642;
}
.fc-event {
  cursor: pointer;
}
/* Vista lista más legible */
.fc .fc-list-event:hover td {
  background-color: #EAF2FA;
}
.fc .fc-list-event-dot {
  border-color: #185FA5;
}
.fc .fc-list-day-cushion {
  background-color: #F8FAFC;
}
</style>
