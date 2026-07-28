<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useToast } from 'vue-toastification'
import { useEventos } from '../../composables/useEventos'
import { useNewsletter } from '../../composables/useNewsletter'
import { useBeneficios } from '../../composables/useBeneficios'
import { useAuthStore } from '../../stores/auth.store'
import EventoCard from '../../components/EventoCard.vue'
import EventoBloqueadoCard from '../../components/EventoBloqueadoCard.vue'
import BeneficioCard from '../../components/BeneficioCard.vue'
import CtaRegistro from '../../components/CtaRegistro.vue'
import EstadoVacio from '../../components/EstadoVacio.vue'

const auth = useAuthStore()
const toast = useToast()
const { listar } = useEventos()
const { suscribir } = useNewsletter()
const { listar: listarBeneficios, resumenPublico } = useBeneficios()

const eventos = ref([])
const totalEventos = ref(0)
const cargando = ref(true)
const error = ref(false)
// Metadatos de la cartelera bloqueada para anónimos: { total, meses[] }. El backend no
// envía los datos de esos eventos, solo estos conteos.
const bloqueados = ref(null)
const beneficios = ref([])
const resumenBeneficios = ref(null)

// Máximo de tarjetas con candado en la grilla. Con más, el Home se llena de candados;
// el resto se resume en el texto del CTA.
const MAX_TARJETAS_BLOQUEADAS = 3

const newsletterForm = reactive({ nombre: '', email: '' })
const newsletterOk = ref(false)
const enviandoNewsletter = ref(false)

async function enviarSuscripcion() {
  if (enviandoNewsletter.value) return
  enviandoNewsletter.value = true
  try {
    await suscribir(newsletterForm.nombre, newsletterForm.email)
    newsletterOk.value = true
    newsletterForm.nombre = ''
    newsletterForm.email = ''
    toast.success('¡Listo! Ya estás suscrito')
  } catch (err) {
    toast.error(err.response?.data?.error || 'No se pudo completar la suscripción')
  } finally {
    enviandoNewsletter.value = false
  }
}

const proximos = computed(() =>
  eventos.value.filter((e) => new Date(e.fecha) >= new Date()).slice(0, 6)
)

// Mes en curso en texto, para el copy del CTA. Es la fecha de hoy en el cliente, no un
// dato del backend, así que calcularlo acá es correcto.
const mesActual = computed(() => new Date().toLocaleDateString('es-CL', { month: 'long' }))

const tarjetasBloqueadas = computed(() => (bloqueados.value?.meses || []).slice(0, MAX_TARJETAS_BLOQUEADAS))

// "agosto y septiembre" / "agosto, septiembre y octubre"
const mesesBloqueadosTexto = computed(() => {
  const nombres = (bloqueados.value?.meses || []).map((m) => m.etiqueta)
  if (!nombres.length) return ''
  if (nombres.length === 1) return nombres[0]
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
})

const descripcionBloqueados = computed(() => {
  const b = bloqueados.value
  if (!b) return ''
  const plural = b.total === 1 ? 'evento más' : 'eventos más'
  const meses = mesesBloqueadosTexto.value
  return `Hay ${b.total} ${plural}${meses ? ` en ${meses}` : ''}${b.hayMasMeses ? ' y en los meses siguientes' : ''}. `
    + 'Crea tu cuenta gratis para verlos completos, inscribirte y acceder a los beneficios para vecinos.'
})

const categoriasAgrupadas = computed(() => {
  const map = new Map()
  for (const ev of eventos.value) {
    if (!ev.categoria) continue
    map.set(ev.categoria, (map.get(ev.categoria) || 0) + 1)
  }
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([nombre, total]) => ({ nombre, total }))
})

const lugaresUnicos = computed(() => {
  const set = new Set(eventos.value.map((e) => e.lugar).filter(Boolean))
  return set.size
})

function iconoCategoria(categoria) {
  const iconos = {
    'Música': '🎵',
    'Teatro': '🎭',
    'Arte': '🎨',
    'Cine': '🎬',
    'Literatura': '📚',
    'Danza': '💃',
    'Festival': '🎪',
    'Patrimonio': '🏛',
    'Fotografía': '📷',
    'Comercio local': '🛍',
  }
  return iconos[categoria] || '✨'
}

async function cargar() {
  cargando.value = true
  error.value = false
  try {
    // `ahora` se calcula acá y no en el scope del módulo: antes se evaluaba una sola
    // vez al importar, y con la PWA instalada la pestaña queda abierta días, así que el
    // filtro quedaba obsoleto.
    const ahora = new Date().toISOString()
    const data = await listar({ limit: 100, desde: ahora })
    eventos.value = data.items
    totalEventos.value = data.total
    bloqueados.value = data.bloqueados
  } catch (err) {
    error.value = true
    toast.error('No se pudieron cargar los eventos')
  } finally {
    cargando.value = false
  }
}

// Gancho de beneficios. Al vecino se le muestran 3 reales; al anónimo, solo el conteo
// agregado (el endpoint /resumen no expone títulos ni nombres de comercio).
async function cargarBeneficios() {
  if (auth.isAuthenticated) {
    try {
      const data = await listarBeneficios({ limit: 3 })
      beneficios.value = data.items
      resumenBeneficios.value = { total: data.total }
    } catch {
      beneficios.value = []
    }
    return
  }
  try {
    resumenBeneficios.value = await resumenPublico()
  } catch {
    resumenBeneficios.value = null
  }
}

const textoResumenBeneficios = computed(() => {
  const r = resumenBeneficios.value
  if (!r?.total) return 'Convenios con comercios de la comuna, solo para vecinos registrados.'
  const b = `${r.total} ${r.total === 1 ? 'beneficio activo' : 'beneficios activos'}`
  if (!r.comercios) return `${b} para vecinos registrados.`
  return `${b} en ${r.comercios} ${r.comercios === 1 ? 'comercio local' : 'comercios locales'}.`
})

onMounted(() => {
  cargar()
  cargarBeneficios()
})
</script>

<template>
  <div class="bg-slate-50">
    <!-- Hero -->
    <section class="relative overflow-hidden text-white">
      <!-- Background -->
      <div class="absolute inset-0"
        style="background: radial-gradient(120% 110% at 10% 0%, #3F85C7 0%, #185FA5 40%, #134C84 70%, #0A2642 100%);">
      </div>
      <!-- Decorative blobs -->
      <div class="absolute -top-20 -left-16 w-[460px] h-[460px] rounded-full opacity-40 blur-3xl animate-float"
        style="background: radial-gradient(circle, rgba(255,255,255,0.4) 0%, transparent 70%);"></div>
      <div class="absolute top-40 right-0 w-[340px] h-[340px] rounded-full opacity-30 blur-3xl animate-float" style="animation-delay: 2s; background: radial-gradient(circle, #6FA3D5 0%, transparent 70%);"></div>
      <!-- Dotted grid -->
      <div class="absolute inset-0 opacity-[0.08] pointer-events-none"
        style="background-image: radial-gradient(white 1px, transparent 1px); background-size: 28px 28px;">
      </div>

      <div class="relative max-w-6xl mx-auto px-6 pt-20 pb-32 md:pt-28 md:pb-40">
        <div class="max-w-3xl">
          <span class="inline-flex items-center gap-2 bg-white/10 backdrop-blur-sm border border-white/15 text-white text-sm font-medium px-4 py-1.5 rounded-full mb-6 animate-slide-up">
            <span class="w-2 h-2 bg-green-400 rounded-full animate-pulse"></span>
            Dirección de Cultura y Turismo · Municipalidad de Constitución
          </span>

          <h1 class="text-4xl md:text-6xl lg:text-7xl font-bold leading-[1.05] mb-6 animate-slide-up" style="animation-delay: 60ms">
            Vive la cultura<br />
            <span class="bg-gradient-to-r from-white via-white/90 to-white/60 bg-clip-text text-transparent">
              de Constitución.
            </span>
          </h1>

          <p class="text-lg md:text-xl text-white/80 max-w-2xl mb-10 animate-slide-up leading-relaxed" style="animation-delay: 120ms">
            Conciertos, talleres, exposiciones y actividades culturales de la comuna, en un solo lugar. Encuentra tu próximo panorama.
          </p>

          <div class="flex flex-wrap items-center gap-3 animate-slide-up" style="animation-delay: 180ms">
            <RouterLink
              to="/calendario"
              class="inline-flex items-center gap-2 bg-white text-brand font-semibold px-6 py-3.5 rounded-2xl hover:bg-slate-100 hover:-translate-y-0.5 active:translate-y-0 transition shadow-xl shadow-black/10"
            >
              Ver calendario
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
              </svg>
            </RouterLink>
            <RouterLink
              v-if="!auth.isAuthenticated"
              to="/register"
              class="inline-flex items-center gap-2 bg-white/10 backdrop-blur-sm text-white border border-white/25 font-semibold px-6 py-3.5 rounded-2xl hover:bg-white/20 transition"
            >Crear cuenta</RouterLink>
            <RouterLink
              v-else-if="auth.rol === 'ADMIN'"
              to="/dashboard"
              class="inline-flex items-center gap-2 bg-white/10 backdrop-blur-sm text-white border border-white/25 font-semibold px-6 py-3.5 rounded-2xl hover:bg-white/20 transition"
            >Ir al panel</RouterLink>
          </div>
        </div>
      </div>
    </section>

    <!-- Stats flotantes sobre el hero -->
    <section class="max-w-6xl mx-auto px-6 -mt-16 relative z-10">
      <div class="bg-white rounded-3xl shadow-soft-lg p-2 md:p-3 grid grid-cols-3">
        <!-- La cifra suma los bloqueados: si no, al visitante sin cuenta el número cae
             de 20 a 3 y parece que la Municipalidad no programa nada. -->
        <div class="px-4 py-5 md:px-6 md:py-6 text-center md:text-left">
          <p class="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Eventos próximos</p>
          <p class="text-3xl md:text-4xl font-bold text-slate-900 mt-1">
            {{ totalEventos + (bloqueados?.total || 0) }}
          </p>
          <p v-if="bloqueados" class="text-[11px] text-slate-500 mt-1">
            {{ totalEventos }} visibles · {{ bloqueados.total }} con cuenta 🔒
          </p>
        </div>
        <div class="px-4 py-5 md:px-6 md:py-6 text-center md:text-left border-x border-slate-100">
          <p class="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Categorías</p>
          <p class="text-3xl md:text-4xl font-bold text-slate-900 mt-1">{{ categoriasAgrupadas.length }}</p>
        </div>
        <div class="px-4 py-5 md:px-6 md:py-6 text-center md:text-left">
          <p class="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-400">Lugares</p>
          <p class="text-3xl md:text-4xl font-bold text-slate-900 mt-1">{{ lugaresUnicos }}</p>
        </div>
      </div>
    </section>

    <!-- Categorías -->
    <section v-if="categoriasAgrupadas.length" class="max-w-6xl mx-auto px-6 py-20">
      <header class="text-center mb-12">
        <p class="text-brand font-semibold uppercase tracking-[0.12em] text-sm mb-2">Explora por interés</p>
        <h2 class="text-3xl md:text-4xl font-bold text-slate-900">Categorías culturales</h2>
      </header>

      <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
        <RouterLink
          v-for="(cat, i) in categoriasAgrupadas"
          :key="cat.nombre"
          :to="`/calendario`"
          class="group bg-white rounded-2xl p-5 shadow-soft hover:shadow-soft-lg hover:-translate-y-1 transition-all border border-slate-100"
          :style="`animation: slide-up 400ms ease ${i * 50}ms both`"
        >
          <div class="w-12 h-12 rounded-xl bg-brand-50 group-hover:bg-brand-100 text-2xl flex items-center justify-center mb-3 transition">
            {{ iconoCategoria(cat.nombre) }}
          </div>
          <p class="font-semibold text-slate-900 group-hover:text-brand transition">{{ cat.nombre }}</p>
          <p class="text-sm text-slate-500 mt-0.5">{{ cat.total }} {{ cat.total === 1 ? 'evento' : 'eventos' }}</p>
        </RouterLink>
      </div>
    </section>

    <!-- Próximos eventos -->
    <section class="max-w-6xl mx-auto px-6 pb-20">
      <header class="flex flex-wrap items-end justify-between gap-3 mb-10">
        <div>
          <p class="text-brand font-semibold uppercase tracking-[0.12em] text-sm mb-2">Agenda cultural</p>
          <h2 class="text-3xl md:text-4xl font-bold text-slate-900">Próximos eventos</h2>
          <p class="text-slate-600 mt-2">No te quedes fuera — agenda tu próxima experiencia cultural.</p>
        </div>
        <RouterLink
          to="/calendario"
          class="group inline-flex items-center gap-2 text-brand font-semibold hover:gap-3 transition-all"
        >
          Ver todos
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
          </svg>
        </RouterLink>
      </header>

      <div v-if="cargando" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <div v-for="n in 3" :key="n" class="bg-white rounded-2xl overflow-hidden shadow-soft animate-pulse">
          <div class="aspect-[16/10] bg-slate-200"></div>
          <div class="p-5 space-y-3">
            <div class="h-3 bg-slate-200 rounded w-1/3"></div>
            <div class="h-5 bg-slate-200 rounded w-4/5"></div>
            <div class="h-3 bg-slate-200 rounded w-2/3"></div>
          </div>
        </div>
      </div>

      <!-- Error de carga: antes solo salía un toast y quedaba el estado vacío, así que
           el visitante creía que no había eventos. -->
      <div v-else-if="error" class="bg-white rounded-2xl shadow-soft border border-slate-100">
        <EstadoVacio
          variant="error"
          titulo="No se pudo cargar la cartelera"
          mensaje="Revisa tu conexión e inténtalo de nuevo."
        >
          <button
            class="inline-flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-xl hover:bg-brand-600 transition shadow-brand font-semibold"
            @click="cargar"
          >Reintentar</button>
        </EstadoVacio>
      </div>

      <!-- Fin de mes: quedan 0 eventos visibles pero sí hay bloqueados. Es el caso que
           más se malinterpreta: el sitio parece vacío justo cuando hay más programado. -->
      <div v-else-if="!proximos.length && bloqueados" class="bg-white rounded-2xl shadow-soft border border-slate-100">
        <EstadoVacio
          titulo="No quedan eventos este mes"
          :mensaje="`La cartelera de ${mesesBloqueadosTexto} ya está publicada: ${bloqueados.total} ${bloqueados.total === 1 ? 'evento' : 'eventos'} esperando. Regístrate para verla.`"
        >
          <RouterLink
            to="/register"
            class="inline-flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-xl hover:bg-brand-600 transition shadow-brand font-semibold"
          >Crear cuenta gratis</RouterLink>
        </EstadoVacio>
      </div>

      <div v-else-if="!proximos.length" class="bg-white rounded-2xl p-12 text-center text-slate-500 shadow-soft">
        Aún no hay eventos programados. Vuelve pronto.
      </div>

      <!-- Las tarjetas bloqueadas van en la MISMA grilla que los eventos reales, para
           que el corte se lea como continuación natural de la cartelera y no como una
           sección aparte. -->
      <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <EventoCard v-for="ev in proximos" :key="ev.id" :evento="ev" />
        <EventoBloqueadoCard
          v-for="mes in tarjetasBloqueadas"
          :key="mes.clave"
          :mes="mes"
          redirect="/calendario"
        />
      </div>

      <div v-if="bloqueados && !error" class="mt-10">
        <CtaRegistro
          variant="brand"
          icono="candado"
          :titulo="`Esta es solo la cartelera de ${mesActual}`"
          :descripcion="descripcionBloqueados"
        />
      </div>
    </section>

    <!-- Beneficios: gancho para el anónimo, vitrina real para el vecino registrado -->
    <section class="max-w-6xl mx-auto px-6 pb-20">
      <template v-if="auth.isAuthenticated">
        <header class="flex flex-wrap items-end justify-between gap-3 mb-8">
          <div>
            <p class="text-brand font-semibold uppercase tracking-[0.12em] text-sm mb-2">Solo para vecinos inscritos</p>
            <h2 class="text-3xl md:text-4xl font-bold text-slate-900">Beneficios</h2>
            <p class="text-slate-600 mt-2">{{ textoResumenBeneficios }}</p>
          </div>
          <RouterLink to="/beneficios" class="group inline-flex items-center gap-2 text-brand font-semibold hover:gap-3 transition-all">
            Ver todos
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
            </svg>
          </RouterLink>
        </header>

        <div v-if="beneficios.length" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <BeneficioCard v-for="b in beneficios" :key="b.id" :beneficio="b" />
        </div>
      </template>

      <CtaRegistro
        v-else
        variant="soft"
        icono="regalo"
        redirect="/beneficios"
        titulo="Beneficios exclusivos para vecinos inscritos"
        :descripcion="textoResumenBeneficios"
        texto-primario="Registrarme para ver los beneficios"
      >
        <!-- Cascarones decorativos: aria-hidden, sin datos reales. El catálogo no viaja
             al cliente sin sesión. -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <BeneficioCard v-for="n in 3" :key="n" bloqueado />
        </div>
        <template #pie>
          Presentas tu RUT en el comercio y listo. Sin trámites ni carnés físicos.
        </template>
      </CtaRegistro>
    </section>

    <!-- Cómo funciona -->
    <section class="bg-white py-20">
      <div class="max-w-6xl mx-auto px-6">
        <header class="text-center mb-14">
          <p class="text-brand font-semibold uppercase tracking-[0.12em] text-sm mb-2">Cómo funciona</p>
          <h2 class="text-3xl md:text-4xl font-bold text-slate-900">Tres pasos para vivir la cultura</h2>
        </header>

        <div class="grid md:grid-cols-3 gap-8 relative">
          <!-- Línea decorativa -->
          <div class="hidden md:block absolute top-8 left-[16.6%] right-[16.6%] h-px bg-gradient-to-r from-transparent via-brand/30 to-transparent"></div>

          <div v-for="(paso, i) in [
            { n: '01', titulo: 'Crea tu cuenta', desc: 'Regístrate gratis y accede a la cartelera completa, no solo al mes en curso.' },
            { n: '02', titulo: 'Inscríbete en los eventos', desc: 'Reserva tu cupo en las actividades con capacidad limitada.' },
            { n: '03', titulo: 'Usa tus beneficios', desc: 'Presenta tu RUT en los comercios con convenio y accede a los descuentos.' },
          ]" :key="paso.n" class="relative text-center" :style="`animation: slide-up 400ms ease ${i * 100}ms both`">
            <div class="relative inline-flex w-16 h-16 rounded-2xl bg-gradient-to-br from-brand to-brand-700 text-white items-center justify-center font-bold text-lg mb-5 shadow-brand">
              {{ paso.n }}
            </div>
            <h3 class="text-xl font-bold text-slate-900 mb-2">{{ paso.titulo }}</h3>
            <p class="text-slate-600">{{ paso.desc }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- Newsletter -->
    <section class="py-16 bg-slate-50">
      <div class="max-w-4xl mx-auto px-6">
        <div class="bg-white rounded-3xl shadow-soft-lg border border-slate-100 overflow-hidden grid md:grid-cols-2">
          <div class="p-8 md:p-10 bg-gradient-to-br from-brand-50 via-white to-brand-50 flex flex-col justify-center">
            <span class="inline-flex items-center gap-2 bg-brand/10 text-brand text-xs font-semibold px-3 py-1 rounded-full mb-4 w-fit">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              Newsletter
            </span>
            <h2 class="text-2xl md:text-3xl font-bold text-slate-900 leading-tight mb-2">
              No te pierdas nada
            </h2>
            <p class="text-slate-600">
              Recibe los próximos eventos culturales de Constitución directamente en tu correo. Sin spam, solo lo esencial.
            </p>
          </div>

          <div class="p-8 md:p-10">
            <div v-if="newsletterOk" class="h-full flex flex-col items-center justify-center text-center space-y-3">
              <div class="w-14 h-14 rounded-2xl bg-emerald-100 flex items-center justify-center">
                <svg class="w-7 h-7 text-emerald-600" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <div>
                <p class="font-bold text-slate-900">¡Gracias por suscribirte!</p>
                <p class="text-sm text-slate-500 mt-1">Te llegará el primer newsletter pronto.</p>
              </div>
              <button
                @click="newsletterOk = false"
                class="text-sm text-brand hover:underline"
              >Suscribir otro correo</button>
            </div>
            <form v-else @submit.prevent="enviarSuscripcion" class="space-y-3">
              <input
                v-model="newsletterForm.nombre"
                required
                placeholder="Tu nombre"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition"
              />
              <input
                v-model="newsletterForm.email"
                type="email"
                required
                placeholder="tu@correo.cl"
                class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition"
              />
              <button
                type="submit"
                :disabled="enviandoNewsletter"
                class="w-full inline-flex items-center justify-center gap-2 bg-brand text-white font-semibold px-5 py-3 rounded-xl hover:bg-brand-600 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 transition shadow-brand"
              >
                <svg v-if="enviandoNewsletter" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                </svg>
                {{ enviandoNewsletter ? 'Enviando…' : 'Suscribirme al newsletter' }}
              </button>
              <p class="text-[11px] text-slate-400 text-center">
                Al suscribirte aceptas recibir correos. Puedes darte de baja cuando quieras.
              </p>
            </form>
          </div>
        </div>
      </div>
    </section>

    <!-- CTA -->
    <section v-if="!auth.isAuthenticated" class="py-20">
      <div class="max-w-5xl mx-auto px-6">
        <div class="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-700 via-brand-600 to-brand-500 text-white p-10 md:p-14 shadow-brand">
          <div class="absolute -top-16 -right-16 w-64 h-64 rounded-full bg-white/10 blur-2xl"></div>
          <div class="absolute -bottom-20 -left-20 w-80 h-80 rounded-full bg-white/5 blur-3xl"></div>

          <div class="relative flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
              <h2 class="text-3xl md:text-4xl font-bold leading-tight mb-3">
                Únete a la comunidad cultural.
              </h2>
              <p class="text-white/85 text-lg max-w-lg">
                Cuenta gratuita, sin spam. Te avisamos solo de lo que realmente importa.
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-3">
              <RouterLink
                to="/register"
                class="inline-flex items-center gap-2 bg-white text-brand font-semibold px-6 py-3.5 rounded-2xl hover:bg-slate-100 hover:-translate-y-0.5 transition shadow-xl"
              >
                Crear cuenta gratis
                <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                </svg>
              </RouterLink>
              <RouterLink
                to="/login"
                class="inline-flex items-center gap-2 border border-white/30 text-white font-semibold px-6 py-3.5 rounded-2xl hover:bg-white/10 transition"
              >Ya tengo cuenta</RouterLink>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Footer -->
    <footer class="bg-slate-900 text-slate-400 py-12">
      <div class="max-w-6xl mx-auto px-6">
        <div class="flex flex-col md:flex-row items-center justify-between gap-6">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center">
              <svg class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
            </div>
            <div>
              <p class="text-white font-semibold">Cultura Constitución</p>
              <p class="text-sm text-slate-500">Dirección de Cultura y Turismo</p>
            </div>
          </div>
          <p class="text-sm text-slate-500 text-center md:text-right">
            © {{ new Date().getFullYear() }} Municipalidad de Constitución<br class="md:hidden" />
            <span class="hidden md:inline"> · </span>
            Desarrollado por <a href="https://awna.cl" target="_blank" rel="noopener" class="text-white hover:underline">AWNA Digital</a>
          </p>
        </div>
      </div>
    </footer>
  </div>
</template>
