<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useToast } from 'vue-toastification'
import { useBeneficios } from '../../composables/useBeneficios'
import { useAuthStore } from '../../stores/auth.store'
import BeneficioCard from '../../components/BeneficioCard.vue'
import EstadoVacio from '../../components/EstadoVacio.vue'
import MiCuentaTabs from '../../components/MiCuentaTabs.vue'
import { formatearRut } from '../../utils/rut'

const { listar } = useBeneficios()
const toast = useToast()
const auth = useAuthStore()

const items = ref([])
const total = ref(0)
const cargando = ref(false)
const error = ref(false)
const busqueda = ref('')
const comercioFiltro = ref('')

// Los comercios del filtro salen de lo ya cargado, mismo criterio que usa Calendario
// para las categorías: no hay endpoint de catálogo y no vale la pena inventarlo.
const comercios = computed(() => {
  const set = new Set(items.value.map((b) => b.comercio).filter(Boolean))
  return [...set].sort((a, b) => a.localeCompare(b, 'es'))
})

const visibles = computed(() => (
  comercioFiltro.value
    ? items.value.filter((b) => b.comercio === comercioFiltro.value)
    : items.value
))

let timer
watch(busqueda, () => {
  clearTimeout(timer)
  timer = setTimeout(cargar, 300)
})

async function cargar() {
  cargando.value = true
  error.value = false
  try {
    const params = { limit: 100 }
    if (busqueda.value) params.q = busqueda.value
    const data = await listar(params)
    items.value = data.items
    total.value = data.total
  } catch (err) {
    // Un 401 lo maneja el interceptor global (logout + redirect con ?redirect).
    if (err.response?.status !== 401) {
      error.value = true
      toast.error('No se pudieron cargar los beneficios')
    }
  } finally {
    cargando.value = false
  }
}

onMounted(cargar)
</script>

<template>
  <section class="max-w-7xl mx-auto p-6 md:p-8 space-y-6">
    <header>
      <p class="text-brand font-semibold uppercase tracking-[0.12em] text-xs mb-1">Vecinos inscritos</p>
      <h1 class="text-3xl md:text-4xl font-bold text-slate-900">Beneficios</h1>
      <p class="text-slate-500 mt-1 max-w-2xl">
        Convenios vigentes con comercios de la comuna, exclusivos para vecinos registrados.
      </p>
      <div class="mt-4">
        <MiCuentaTabs />
      </div>
    </header>

    <!-- Cómo usarlos. Es la razón por la que el registro pide el RUT. -->
    <div class="rounded-2xl border border-brand-100 bg-brand-50/50 p-5 flex items-start gap-4">
      <span class="w-10 h-10 rounded-xl bg-white text-brand shadow-soft flex items-center justify-center flex-shrink-0">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round"
            d="M10 10.5h4m-7 8.25h10.5a2.25 2.25 0 0 0 2.25-2.25V7.5a2.25 2.25 0 0 0-2.25-2.25H6.75A2.25 2.25 0 0 0 4.5 7.5v9a2.25 2.25 0 0 0 2.25 2.25Z" />
        </svg>
      </span>
      <div>
        <h2 class="font-bold text-slate-900">Cómo usar tu beneficio</h2>
        <p class="text-sm text-slate-600 mt-1">
          Presenta tu RUT en el comercio<template v-if="auth.user?.rut"> ({{ formatearRut(auth.user.rut) }})</template>
          y menciona que eres vecino inscrito en Cultura Constitución.
        </p>
      </div>
    </div>

    <!-- Filtros -->
    <div class="bg-white rounded-2xl shadow-soft p-4 border border-slate-100 grid md:grid-cols-[1fr_auto] gap-3">
      <div class="relative">
        <span class="absolute inset-y-0 left-3 flex items-center text-slate-400 pointer-events-none">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </span>
        <input
          v-model="busqueda"
          type="search"
          placeholder="Buscar por beneficio o comercio…"
          class="w-full rounded-xl border border-slate-200 pl-10 pr-4 py-2.5 text-sm focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition"
        />
      </div>
      <select
        v-model="comercioFiltro"
        aria-label="Filtrar por comercio"
        class="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition"
      >
        <option value="">Todos los comercios</option>
        <option v-for="c in comercios" :key="c" :value="c">{{ c }}</option>
      </select>
    </div>

    <!-- Cargando -->
    <div v-if="cargando && !items.length" class="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
      <div v-for="n in 6" :key="n" class="card-evento">
        <div class="card-media bg-slate-100 animate-pulse"></div>
        <div class="p-5 space-y-2">
          <div class="h-3 w-1/3 bg-slate-100 rounded animate-pulse"></div>
          <div class="h-4 w-4/5 bg-slate-100 rounded animate-pulse"></div>
          <div class="h-3 w-2/3 bg-slate-100 rounded animate-pulse"></div>
        </div>
      </div>
    </div>

    <!-- Error -->
    <div v-else-if="error" class="bg-white rounded-2xl shadow-soft border border-slate-100">
      <EstadoVacio
        variant="error"
        titulo="No se pudieron cargar los beneficios"
        mensaje="Revisa tu conexión e inténtalo de nuevo."
      >
        <button
          class="inline-flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-xl hover:bg-brand-600 transition shadow-brand font-semibold"
          @click="cargar"
        >Reintentar</button>
      </EstadoVacio>
    </div>

    <!-- Vacío -->
    <div v-else-if="!visibles.length" class="bg-white rounded-2xl shadow-soft border border-slate-100">
      <EstadoVacio
        icono="regalo"
        :titulo="busqueda || comercioFiltro ? 'Sin resultados' : 'Pronto habrá beneficios disponibles'"
        :mensaje="busqueda || comercioFiltro
          ? 'Prueba con otro término o quita los filtros.'
          : 'La Municipalidad está cerrando convenios con comercios de la comuna. Te avisaremos cuando estén listos.'"
      >
        <button
          v-if="busqueda || comercioFiltro"
          class="inline-flex items-center gap-2 border border-slate-200 text-slate-700 px-5 py-2.5 rounded-xl hover:bg-slate-50 transition font-semibold"
          @click="busqueda = ''; comercioFiltro = ''; cargar()"
        >Quitar filtros</button>
      </EstadoVacio>
    </div>

    <!-- Listado -->
    <div v-else>
      <p class="text-sm text-slate-500 mb-4">
        {{ visibles.length }} {{ visibles.length === 1 ? 'beneficio' : 'beneficios' }} vigentes
      </p>
      <div class="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
        <BeneficioCard v-for="b in visibles" :key="b.id" :beneficio="b" />
      </div>
    </div>
  </section>
</template>
