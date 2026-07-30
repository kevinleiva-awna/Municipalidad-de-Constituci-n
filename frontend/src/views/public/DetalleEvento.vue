<script setup>
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useToast } from 'vue-toastification'
import { useEventos } from '../../composables/useEventos'
import { useInscripciones } from '../../composables/useInscripciones'
import { useAuthStore } from '../../stores/auth.store'
import { useConfirm } from '../../composables/useConfirm'
import CtaRegistro from '../../components/CtaRegistro.vue'
import BadgeCupos from '../../components/BadgeCupos.vue'
import EstadoVacio from '../../components/EstadoVacio.vue'
import MapaButacas from '../../components/MapaButacas.vue'
import { descargarICS } from '../../utils/ics'

const props = defineProps({ id: { type: String, required: true } })
const route = useRoute()
const toast = useToast()
const auth = useAuthStore()
const { confirm } = useConfirm()
const { obtener, butacas: obtenerButacas } = useEventos()
const { estado: estadoInscripcion, inscribirse, anular } = useInscripciones()

const evento = ref(null)
const miInscripcion = ref(null)
const cargando = ref(true)
const enviando = ref(false)
// Estados de salida distintos: el evento fuera de la ventana anónima no es un 404.
const requiereCuenta = ref(false)
const noEncontrado = ref(false)
const error = ref(false)
// `exclusivo` distingue las dos razones del 403: la cartelera recortada por fecha se
// desbloquea sola el mes que viene, la exclusiva del pase cultural nunca sin cuenta.
const esExclusivo = ref(false)

// --- Butacas numeradas (teatro) ---
const mapa = ref(null)
const cargandoMapa = ref(false)
const errorMapa = ref(false)
// Butacas elegidas, en el orden en que se hizo clic. La primera es la del titular.
const seleccion = ref([])
// { [butacaId]: 'Nombre Apellido' } — quién ocupa cada butaca.
const nombres = ref({})

function fmt(iso) {
  if (!iso) return null
  return new Date(iso).toLocaleString('es-CL', { dateStyle: 'long', timeStyle: 'short' })
}

function fmtDia(iso) {
  return new Date(iso).toLocaleDateString('es-CL', { weekday: 'long', day: '2-digit', month: 'long' })
}

function fmtHora(iso) {
  return new Date(iso).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })
}

const esGratuito = computed(() =>
  !evento.value?.valor || evento.value?.valor === 0
)

async function compartir() {
  if (!evento.value) return
  const url = window.location.href
  const texto = `${evento.value.titulo} — ${evento.value.lugar}`
  if (navigator.share) {
    try {
      await navigator.share({
        title: evento.value.titulo,
        text: texto,
        url,
      })
    } catch (err) {
      if (err.name !== 'AbortError') {
        toast.error('No se pudo compartir')
      }
    }
    return
  }
  try {
    await navigator.clipboard.writeText(url)
    toast.success('Enlace copiado al portapapeles')
  } catch {
    toast.info('Copia manual: ' + url)
  }
}

function agregarACalendario() {
  descargarICS(evento.value)
  toast.success('Evento descargado a tu calendario')
}

// Carga el mapa de butacas. Solo tiene sentido con sesión: el endpoint responde 401
// al anónimo a propósito, porque la platea es parte del pase cultural.
async function cargarMapa() {
  if (!evento.value?.requiereButaca || !auth.isAuthenticated) return
  cargandoMapa.value = true
  errorMapa.value = false
  try {
    mapa.value = await obtenerButacas(props.id)
    // Al recargar el mapa se descarta la selección en curso: los ids podrían haber
    // quedado ocupados por otro vecino y confirmar mandaría butacas ya tomadas.
    seleccion.value = []
    nombres.value = {}
  } catch {
    errorMapa.value = true
  } finally {
    cargandoMapa.value = false
  }
}

async function cargar() {
  cargando.value = true
  requiereCuenta.value = false
  noEncontrado.value = false
  error.value = false
  try {
    const data = await obtener(props.id)
    evento.value = data.evento
    miInscripcion.value = data.miInscripcion || null
    await cargarMapa()
  } catch (err) {
    const res = err.response
    // 403 REQUIERE_CUENTA: el evento existe pero está fuera de la cartelera pública.
    // Se renderiza una pantalla de registro en vez de redirigir — quien llega desde
    // un enlace compartido por WhatsApp necesita entender qué pasó.
    if (res?.status === 403 && res.data?.codigo === 'REQUIERE_CUENTA') {
      requiereCuenta.value = true
      esExclusivo.value = Boolean(res.data?.exclusivo)
      return
    }
    if (res?.status === 404) {
      noEncontrado.value = true
      return
    }
    error.value = true
    toast.error('No se pudo cargar el evento')
  } finally {
    cargando.value = false
  }
}

// Refresca cupos e inscripción propia sin recargar la página. Se usa cuando alguien
// pierde el último cupo (o la última butaca) mientras completaba la acción.
async function refrescarCupos() {
  if (!auth.isAuthenticated || !evento.value) return
  try {
    const data = await estadoInscripcion(props.id)
    evento.value = { ...evento.value, cupos: data.cupos }
    miInscripcion.value = data.miInscripcion || null
  } catch {
    // Silencioso: es un refresco secundario, el estado visible sigue siendo válido.
  }
}

const yaFinalizo = computed(() => {
  const ev = evento.value
  if (!ev) return false
  return new Date(ev.fechaFin || ev.fecha) < new Date()
})

const requiereButaca = computed(() => Boolean(evento.value?.requiereButaca))

// Máquina de estados del botón de inscripción, en un solo lugar para no ensuciar el
// template con seis condiciones anidadas.
const estadoBoton = computed(() => {
  if (!evento.value) return 'cargando'
  if (yaFinalizo.value) return 'finalizado'
  if (!auth.isAuthenticated) return 'anonimo'
  // Los usuarios anteriores a la migración no tienen apellido ni RUT, y el listado de
  // asistentes se arma con esos datos.
  if (!auth.perfilCompleto) return 'perfilIncompleto'
  if (miInscripcion.value) return 'inscrito'
  if (evento.value.cupos?.completo) return 'agotado'
  // En el teatro no hay un botón "Inscribirme" suelto: primero se eligen butacas.
  if (requiereButaca.value) return 'eligiendoButacas'
  return 'disponible'
})

// --- Selección de butacas ---

function toggleButaca(butaca) {
  const i = seleccion.value.findIndex((b) => b.id === butaca.id)
  if (i >= 0) {
    seleccion.value.splice(i, 1)
    delete nombres.value[butaca.id]
    return
  }

  // El tope se valida ACÁ y no solo en el mapa. MapaButacas deshabilita las butacas
  // libres al llegar al máximo, pero eso depende de `props.seleccion`, que Vue
  // propaga en el siguiente tick: una ráfaga de clics (doble clic, tapping rápido en
  // móvil) entra varias veces antes de que el botón quede deshabilitado y se pasaba
  // del límite. Acá `seleccion.value` ya está actualizado de forma sincrónica.
  if (seleccion.value.length >= maxButacas.value) {
    toast.info(`Puedes elegir hasta ${maxButacas.value} `
      + `${maxButacas.value === 1 ? 'butaca' : 'butacas'} en este evento.`)
    return
  }

  seleccion.value.push({ id: butaca.id, etiqueta: butaca.etiqueta, tipo: butaca.tipo })
  // La primera butaca se prellena con el nombre del titular: en la práctica siempre
  // va él, y así el caso de una sola persona no obliga a escribir nada.
  nombres.value[butaca.id] = seleccion.value.length === 1 ? (auth.nombreCompleto || '') : ''
}

function quitarButaca(id) {
  const i = seleccion.value.findIndex((b) => b.id === id)
  if (i >= 0) seleccion.value.splice(i, 1)
  delete nombres.value[id]
}

// Ordenadas por fila y número para mostrarlas, aunque se hayan elegido salteadas.
const seleccionOrdenada = computed(() => [...seleccion.value].sort(
  (a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es', { numeric: true }),
))

const maxButacas = computed(() => mapa.value?.evento?.maxButacas || evento.value?.maxButacas || 4)

// Todas las butacas elegidas necesitan un nombre. Se valida acá y en el backend: el
// listado para llamar a confirmar no sirve con casillas vacías.
const faltanNombres = computed(() => seleccion.value.some(
  (b) => (nombres.value[b.id] || '').trim().length < 3,
))

const puedeConfirmar = computed(() => seleccion.value.length > 0
  && !faltanNombres.value
  && !enviando.value)

async function onReservarButacas() {
  if (!puedeConfirmar.value) return
  enviando.value = true
  try {
    const payload = seleccion.value.map((b) => ({
      butacaId: b.id,
      nombre: (nombres.value[b.id] || '').trim(),
    }))
    const data = await inscribirse(props.id, payload)
    // La respuesta viene en orden de selección (el orden en que se hizo clic); el
    // backend las devuelve ordenadas por butaca en las siguientes cargas. Se ordena
    // acá para que la lista no cambie de orden al recargar la página.
    miInscripcion.value = {
      ...data.inscripcion,
      butacas: [...(data.butacas || [])].sort(
        (a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es', { numeric: true }),
      ),
    }
    evento.value = { ...evento.value, cupos: data.cupos }
    seleccion.value = []
    nombres.value = {}
    await cargarMapa()
    const n = data.butacas?.length || 0
    toast.success(`¡Listo! Reservaste ${n} ${n === 1 ? 'butaca' : 'butacas'}.`)
  } catch (err) {
    const codigo = err.response?.data?.codigo
    // Si alguien tomó una butaca mientras elegía, el mapa se recarga: seguir
    // mostrándola libre invita a reintentar y volver a fallar.
    if (codigo === 'BUTACA_OCUPADA' || codigo === 'BUTACA_INVALIDA') {
      toast.error(err.response.data.error)
      await cargarMapa()
    } else if (codigo === 'ya_inscrito') {
      await refrescarCupos()
      await cargarMapa()
    } else if (err.response?.status !== 401) {
      toast.error(err.response?.data?.error || 'No se pudo completar la reserva')
    }
  } finally {
    enviando.value = false
  }
}

async function onInscribirse() {
  if (enviando.value) return
  enviando.value = true
  try {
    const data = await inscribirse(props.id)
    miInscripcion.value = data.inscripcion
    evento.value = { ...evento.value, cupos: data.cupos }
    toast.success('¡Listo! Tu cupo quedó reservado.')
  } catch (err) {
    const codigo = err.response?.data?.codigo
    if (codigo === 'CUPOS_AGOTADOS') {
      toast.error('Los cupos se agotaron mientras completabas la inscripción')
      await refrescarCupos()
    } else if (codigo === 'ya_inscrito') {
      await refrescarCupos()
    } else if (err.response?.status !== 401) {
      toast.error(err.response?.data?.error || 'No se pudo completar la inscripción')
    }
  } finally {
    enviando.value = false
  }
}

async function onAnular() {
  if (enviando.value) return
  const misButacas = miInscripcion.value?.butacas || []
  const ok = await confirm({
    title: 'Anular tu inscripción',
    message: misButacas.length
      ? `Se liberarán tus ${misButacas.length === 1 ? 'butaca' : 'butacas'} `
        + `${misButacas.map((b) => b.etiqueta).join(', ')} en "${evento.value.titulo}". `
        + 'Podrás volver a reservar, pero no se te guardan las mismas butacas.'
      : `Se liberará tu cupo en "${evento.value.titulo}". Podrás volver a inscribirte si quedan cupos.`,
    confirmText: 'Anular inscripción',
    cancelText: 'Mantener',
    variant: 'warning',
  })
  if (!ok) return

  enviando.value = true
  try {
    const data = await anular(props.id)
    miInscripcion.value = null
    evento.value = { ...evento.value, cupos: data.cupos }
    // Las butacas quedan libres para el resto de los vecinos: hay que redibujarlas.
    await cargarMapa()
    toast.success(data.butacasLiberadas
      ? `Inscripción anulada. Liberaste ${data.butacasLiberadas} `
        + `${data.butacasLiberadas === 1 ? 'butaca' : 'butacas'}.`
      : 'Inscripción anulada')
  } catch (err) {
    if (err.response?.status !== 401) {
      toast.error(err.response?.data?.error || 'No se pudo anular la inscripción')
    }
    await refrescarCupos()
  } finally {
    enviando.value = false
  }
}

function fmtFechaInscripcion(iso) {
  return new Date(iso).toLocaleDateString('es-CL', { day: '2-digit', month: 'long', year: 'numeric' })
}

const esGestor = computed(() => ['ADMIN', 'FUNCIONARIO'].includes(auth.rol))

onMounted(cargar)
</script>

<template>
  <div class="bg-slate-50 min-h-screen">
    <!-- Loading state -->
    <div v-if="cargando" class="max-w-4xl mx-auto px-6 py-10">
      <div class="aspect-[21/9] bg-slate-200 rounded-3xl animate-pulse mb-6"></div>
      <div class="space-y-3">
        <div class="h-4 w-32 bg-slate-200 rounded animate-pulse"></div>
        <div class="h-10 w-3/4 bg-slate-200 rounded animate-pulse"></div>
        <div class="h-4 w-1/2 bg-slate-200 rounded animate-pulse"></div>
      </div>
    </div>

    <!-- Cartelera bloqueada (403 REQUIERE_CUENTA).
         No se redirige al calendario: el visitante llegó por un enlace compartido y
         necesita saber qué pasó y cómo acceder. -->
    <div v-else-if="requiereCuenta" class="max-w-3xl mx-auto px-6 py-10 space-y-6">
      <div class="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-400 via-brand to-brand-800 aspect-[21/9] flex items-center justify-center">
        <div class="absolute inset-0 opacity-25" aria-hidden="true"
          style="background-image: radial-gradient(circle at 30% 30%, white 0, transparent 40%), radial-gradient(circle at 70% 70%, white 0, transparent 50%);">
        </div>
        <span class="relative w-16 h-16 rounded-2xl bg-white/90 shadow-soft-md flex items-center justify-center text-brand">
          <svg class="w-8 h-8" fill="none" stroke="currentColor" stroke-width="1.6" viewBox="0 0 24 24" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round"
              d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
          </svg>
        </span>
      </div>

      <CtaRegistro
        variant="brand"
        icono="candado"
        :redirect="route.fullPath"
        :titulo="esExclusivo
          ? 'Este evento es exclusivo del pase cultural'
          : 'Este evento es parte de la cartelera completa'"
        :descripcion="esExclusivo
          ? 'Las funciones del Teatro Municipal son solo para vecinos inscritos en el pase cultural. Crea tu cuenta gratis para verlas, elegir tus butacas y acceder a los beneficios en el comercio local.'
          : 'Sin cuenta se muestra solo la cartelera del mes en curso. Crea tu cuenta gratis para ver todos los eventos que vienen, inscribirte y acceder a los beneficios para vecinos.'"
      />

      <div class="text-center">
        <RouterLink to="/calendario" class="text-sm font-semibold text-brand hover:underline">
          ← Volver al calendario
        </RouterLink>
      </div>
    </div>

    <!-- No encontrado -->
    <div v-else-if="noEncontrado" class="max-w-2xl mx-auto px-6 py-10">
      <div class="bg-white rounded-2xl shadow-soft border border-slate-100">
        <EstadoVacio
          titulo="Este evento no existe"
          mensaje="Puede haber sido eliminado o el enlace está incompleto."
        >
          <RouterLink
            to="/calendario"
            class="inline-flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-xl hover:bg-brand-600 transition shadow-brand font-semibold"
          >Ver la cartelera</RouterLink>
        </EstadoVacio>
      </div>
    </div>

    <!-- Error de carga -->
    <div v-else-if="error" class="max-w-2xl mx-auto px-6 py-10">
      <div class="bg-white rounded-2xl shadow-soft border border-slate-100">
        <EstadoVacio
          variant="error"
          titulo="No se pudo cargar el evento"
          mensaje="Revisa tu conexión e inténtalo de nuevo."
        >
          <button
            class="inline-flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-xl hover:bg-brand-600 transition shadow-brand font-semibold"
            @click="cargar"
          >Reintentar</button>
        </EstadoVacio>
      </div>
    </div>

    <article v-else-if="evento">
      <!-- Hero -->
      <header class="relative">
        <div class="relative aspect-[21/9] md:aspect-[21/7] w-full overflow-hidden">
          <img
            v-if="evento.imagenUrl"
            :src="evento.imagenUrl"
            :alt="evento.titulo"
            class="w-full h-full object-cover"
          />
          <div v-else class="absolute inset-0 bg-gradient-to-br from-brand-400 via-brand to-brand-800">
            <div class="absolute inset-0 opacity-25"
              style="background-image: radial-gradient(circle at 30% 30%, white 0, transparent 40%), radial-gradient(circle at 70% 70%, white 0, transparent 50%);">
            </div>
          </div>
          <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent"></div>
        </div>

        <div class="absolute inset-x-0 bottom-0 p-6 md:p-10 text-white">
          <div class="max-w-4xl mx-auto">
            <RouterLink to="/calendario" class="inline-flex items-center gap-2 text-sm text-white/80 hover:text-white transition mb-4">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
              </svg>
              Volver al calendario
            </RouterLink>

            <div class="flex flex-wrap gap-2 mb-3">
              <span class="inline-flex items-center text-xs font-semibold px-3 py-1 rounded-full bg-white/15 backdrop-blur-sm border border-white/25 text-white">
                {{ evento.tipo }}
              </span>
              <span class="inline-flex items-center text-xs font-semibold px-3 py-1 rounded-full bg-white/15 backdrop-blur-sm border border-white/25 text-white">
                {{ evento.categoria }}
              </span>
              <span
                :class="esGratuito
                  ? 'bg-emerald-500/90'
                  : 'bg-amber-500/90'"
                class="inline-flex items-center text-xs font-bold px-3 py-1 rounded-full text-white"
              >
                {{ esGratuito ? 'Entrada gratuita' : `$${evento.valor.toLocaleString('es-CL')}` }}
              </span>
              <!-- Solo se ve estando dentro, así que no revela nada: refuerza que el
                   pase cultural sirve para algo concreto. -->
              <span
                v-if="evento.soloInscritos"
                class="inline-flex items-center gap-1 text-xs font-bold px-3 py-1 rounded-full bg-white text-brand"
              >
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M11.48 3.5a.56.56 0 0 1 1.04 0l2.12 4.3 4.75.69c.46.07.64.63.31.96l-3.44 3.35.81 4.73c.08.46-.4.81-.81.6L12 15.9l-4.26 2.23c-.41.21-.89-.14-.81-.6l.81-4.73-3.44-3.35a.56.56 0 0 1 .31-.96l4.75-.69 2.12-4.3Z" />
                </svg>
                Exclusivo pase cultural
              </span>
            </div>

            <h1 class="text-3xl md:text-5xl font-bold leading-tight mb-3">{{ evento.titulo }}</h1>
            <p class="text-white/80 text-lg flex flex-wrap items-center gap-4">
              <span class="capitalize">{{ fmtDia(evento.fecha) }}</span>
              <span>·</span>
              <span>{{ fmtHora(evento.fecha) }} h</span>
            </p>
          </div>
        </div>
      </header>

      <!-- Contenido -->
      <div class="max-w-4xl mx-auto px-6 py-10">
        <div class="grid lg:grid-cols-3 gap-8">
          <!-- Principal -->
          <div class="lg:col-span-2 space-y-6">
            <div v-if="evento.descripcion" class="bg-white rounded-2xl p-6 md:p-8 shadow-soft border border-slate-100">
              <h2 class="font-bold text-slate-900 mb-3">Descripción</h2>
              <p class="text-slate-700 whitespace-pre-line leading-relaxed">{{ evento.descripcion }}</p>
            </div>

            <div class="bg-white rounded-2xl p-6 md:p-8 shadow-soft border border-slate-100">
              <h2 class="font-bold text-slate-900 mb-5">Detalles</h2>
              <dl class="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div class="flex items-start gap-3">
                  <div class="w-10 h-10 rounded-xl bg-brand-50 text-brand flex items-center justify-center flex-shrink-0">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                      <path stroke-linecap="round" stroke-linejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </div>
                  <div>
                    <dt class="text-xs text-slate-500 uppercase tracking-wide font-semibold">Lugar</dt>
                    <dd class="text-slate-900 font-medium mt-0.5">{{ evento.lugar }}</dd>
                  </div>
                </div>

                <div v-if="evento.artista" class="flex items-start gap-3">
                  <div class="w-10 h-10 rounded-xl bg-brand-50 text-brand flex items-center justify-center flex-shrink-0">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M9 19V6l12-3v13M9 19c0 1.657-1.343 3-3 3s-3-1.343-3-3 1.343-3 3-3 3 1.343 3 3zm12-3c0 1.657-1.343 3-3 3s-3-1.343-3-3 1.343-3 3-3 3 1.343 3 3zM9 10l12-3" />
                    </svg>
                  </div>
                  <div>
                    <dt class="text-xs text-slate-500 uppercase tracking-wide font-semibold">Artista</dt>
                    <dd class="text-slate-900 font-medium mt-0.5">{{ evento.artista }}</dd>
                  </div>
                </div>

                <div v-if="evento.organizador" class="flex items-start gap-3">
                  <div class="w-10 h-10 rounded-xl bg-brand-50 text-brand flex items-center justify-center flex-shrink-0">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div>
                    <dt class="text-xs text-slate-500 uppercase tracking-wide font-semibold">Organizador</dt>
                    <dd class="text-slate-900 font-medium mt-0.5">{{ evento.organizador }}</dd>
                  </div>
                </div>

                <div v-if="evento.cupos && evento.cupos.aforo !== null" class="flex items-start gap-3">
                  <div class="w-10 h-10 rounded-xl bg-brand-50 text-brand flex items-center justify-center flex-shrink-0">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                    </svg>
                  </div>
                  <div>
                    <dt class="text-xs text-slate-500 uppercase tracking-wide font-semibold">
                      {{ evento.cupos.unidad === 'butacas' ? 'Butacas' : 'Aforo' }}
                    </dt>
                    <dd class="text-slate-900 font-medium mt-0.5">
                      {{ evento.cupos.inscritos }} de {{ evento.cupos.aforo }}
                      {{ evento.cupos.unidad === 'butacas' ? 'ocupadas' : 'inscritos' }}
                    </dd>
                  </div>
                </div>

                <div v-if="evento.creadoPor" class="flex items-start gap-3">
                  <div class="w-10 h-10 rounded-xl bg-brand-50 text-brand flex items-center justify-center flex-shrink-0">
                    <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                    </svg>
                  </div>
                  <div>
                    <dt class="text-xs text-slate-500 uppercase tracking-wide font-semibold">Publicado por</dt>
                    <dd class="text-slate-900 font-medium mt-0.5">
                      {{ [evento.creadoPor.nombre, evento.creadoPor.apellido].filter(Boolean).join(' ') }}
                    </dd>
                  </div>
                </div>
              </dl>
            </div>
          </div>

          <!-- Sidebar -->
          <aside class="space-y-4">
            <div class="bg-white rounded-2xl p-6 shadow-soft border border-slate-100 sticky top-24">
              <div class="flex items-center justify-between mb-2">
                <span class="text-sm text-slate-500">Entrada</span>
                <span :class="esGratuito ? 'text-emerald-600' : 'text-slate-900'" class="text-xl font-bold">
                  {{ esGratuito ? 'Gratis' : `$${evento.valor.toLocaleString('es-CL')}` }}
                </span>
              </div>

              <div class="border-t border-slate-100 pt-4 space-y-3 text-sm">
                <p class="flex items-center gap-2 text-slate-700">
                  <svg class="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                  <span class="capitalize">{{ fmtDia(evento.fecha) }}</span>
                </p>
                <p class="flex items-center gap-2 text-slate-700">
                  <svg class="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  {{ fmtHora(evento.fecha) }}<span v-if="evento.fechaFin"> — {{ fmtHora(evento.fechaFin) }}</span>
                </p>
              </div>

              <!-- Cupos -->
              <div v-if="evento.cupos" class="border-t border-slate-100 pt-4 mt-4">
                <BadgeCupos :cupos="evento.cupos" mostrar-barra />
              </div>

              <!-- Inscripción. El estado se resuelve en `estadoBoton` para no anidar
                   seis condiciones acá. -->
              <div class="mt-5 space-y-2">
                <p
                  v-if="estadoBoton === 'finalizado'"
                  class="w-full text-center text-sm font-semibold text-slate-500 bg-slate-100 px-5 py-3 rounded-xl"
                >Este evento ya finalizó</p>

                <template v-else-if="estadoBoton === 'anonimo'">
                  <RouterLink
                    :to="{ path: '/register', query: { redirect: route.fullPath } }"
                    class="w-full inline-flex items-center justify-center gap-2 bg-brand text-white font-semibold px-5 py-3 rounded-xl hover:bg-brand-600 hover:-translate-y-0.5 active:translate-y-0 transition shadow-brand focus-visible:ring-4 focus-visible:ring-brand/20 focus-visible:outline-none"
                  >
                    Regístrate para inscribirte
                  </RouterLink>
                  <RouterLink
                    :to="{ path: '/login', query: { redirect: route.fullPath } }"
                    class="w-full inline-flex items-center justify-center text-sm font-semibold text-brand px-5 py-2 rounded-xl hover:bg-brand-50 transition"
                  >¿Ya tienes cuenta? Inicia sesión</RouterLink>
                </template>

                <template v-else-if="estadoBoton === 'perfilIncompleto'">
                  <RouterLink
                    :to="{ path: '/perfil', query: { motivo: 'inscripcion' } }"
                    class="w-full inline-flex items-center justify-center gap-2 bg-brand text-white font-semibold px-5 py-3 rounded-xl hover:bg-brand-600 transition shadow-brand"
                  >Completa tu perfil para inscribirte</RouterLink>
                  <p class="text-xs text-slate-500 text-center">
                    Necesitamos tu apellido y RUT para el registro de asistentes.
                  </p>
                </template>

                <template v-else-if="estadoBoton === 'inscrito'">
                  <div class="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 flex items-start gap-3">
                    <svg class="w-5 h-5 text-emerald-600 flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                    </svg>
                    <div>
                      <p class="text-sm font-bold text-emerald-900">
                        {{ (miInscripcion?.butacas || []).length ? 'Tienes butacas reservadas' : 'Estás inscrito' }}
                      </p>
                      <p v-if="(miInscripcion?.butacas || []).length" class="text-xs text-emerald-800 mt-0.5 font-semibold">
                        {{ miInscripcion.butacas.map((b) => b.etiqueta).join(' · ') }}
                      </p>
                      <p v-if="miInscripcion?.createdAt" class="text-xs text-emerald-800 mt-0.5">
                        {{ (miInscripcion?.butacas || []).length ? 'Reservadas' : 'Reservaste tu cupo' }}
                        el {{ fmtFechaInscripcion(miInscripcion.createdAt) }}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    :disabled="enviando"
                    class="w-full inline-flex items-center justify-center gap-2 border border-slate-200 text-slate-700 font-semibold px-5 py-3 rounded-xl hover:bg-slate-50 disabled:opacity-60 transition"
                    @click="onAnular"
                  >{{ enviando ? 'Anulando…' : 'Anular inscripción' }}</button>
                </template>

                <!-- Teatro: el primario lleva al plano, que vive en la columna
                     principal porque necesita el ancho completo. -->
                <template v-else-if="estadoBoton === 'eligiendoButacas'">
                  <a
                    href="#butacas"
                    class="w-full inline-flex items-center justify-center gap-2 bg-brand text-white font-semibold px-5 py-3 rounded-xl hover:bg-brand-600 hover:-translate-y-0.5 active:translate-y-0 transition shadow-brand"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6A2.25 2.25 0 0 1 6 3.75h2.25A2.25 2.25 0 0 1 10.5 6v2.25a2.25 2.25 0 0 1-2.25 2.25H6a2.25 2.25 0 0 1-2.25-2.25V6ZM3.75 15.75A2.25 2.25 0 0 1 6 13.5h2.25a2.25 2.25 0 0 1 2.25 2.25V18a2.25 2.25 0 0 1-2.25 2.25H6A2.25 2.25 0 0 1 3.75 18v-2.25ZM13.5 6a2.25 2.25 0 0 1 2.25-2.25H18A2.25 2.25 0 0 1 20.25 6v2.25A2.25 2.25 0 0 1 18 10.5h-2.25a2.25 2.25 0 0 1-2.25-2.25V6Z" />
                    </svg>
                    {{ seleccion.length
                      ? `Ver mi selección (${seleccion.length})`
                      : 'Elegir mis butacas' }}
                  </a>
                  <p class="text-xs text-slate-500 text-center">
                    Hasta {{ maxButacas }} butacas por vecino. Una butaca por persona.
                  </p>
                </template>

                <template v-else-if="estadoBoton === 'agotado'">
                  <button
                    type="button"
                    disabled
                    class="w-full inline-flex items-center justify-center gap-2 bg-slate-200 text-slate-500 font-semibold px-5 py-3 rounded-xl cursor-not-allowed"
                  >Cupos agotados</button>
                  <p class="text-xs text-slate-500 text-center">
                    Se liberan cupos si alguien anula su inscripción. Vuelve a intentar más tarde.
                  </p>
                </template>

                <button
                  v-else-if="estadoBoton === 'disponible'"
                  type="button"
                  :disabled="enviando"
                  class="w-full inline-flex items-center justify-center gap-2 bg-brand text-white font-semibold px-5 py-3 rounded-xl hover:bg-brand-600 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 transition shadow-brand"
                  @click="onInscribirse"
                >
                  <svg v-if="enviando" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                  </svg>
                  {{ enviando ? 'Inscribiendo…' : 'Inscribirme' }}
                </button>

                <RouterLink
                  v-if="esGestor"
                  :to="`/admin/eventos/${evento.id}/asistentes`"
                  class="w-full inline-flex items-center justify-center gap-2 text-sm font-semibold text-slate-600 px-5 py-2 rounded-xl hover:bg-slate-50 transition"
                >Ver asistentes ({{ evento.cupos?.inscritos ?? 0 }})</RouterLink>
              </div>

              <!-- Acciones secundarias: el primario ahora es inscribirse, así que
                   estas bajan un nivel jerárquico. -->
              <div class="border-t border-slate-100 mt-5 pt-4 space-y-2">
                <button
                  class="w-full inline-flex items-center justify-center gap-2 border border-slate-200 text-slate-700 font-medium px-5 py-2.5 rounded-xl hover:bg-slate-50 transition"
                  @click="agregarACalendario"
                >
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 10v6m0 0l-3-3m3 3l3-3M3 17V7a2 2 0 012-2h6l2 2h6a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
                  </svg>
                  Agregar a mi calendario
                </button>
                <button
                  class="w-full inline-flex items-center justify-center gap-2 text-sm text-slate-600 font-medium px-5 py-2 rounded-xl hover:bg-slate-50 transition"
                  @click="compartir"
                >
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
                  </svg>
                  Compartir evento
                </button>
              </div>
            </div>
          </aside>
        </div>
        <!-- ============ BUTACAS NUMERADAS (teatro) ============ ===
             Va FUERA del grid, a ancho completo. Dentro de la columna de 2/3 el plano
             de 27 butacas por fila no cabe y quedaba comprimido y sin scroll. -->
        <section
          v-if="requiereButaca"
          id="butacas"
          class="mt-8 bg-white rounded-2xl p-6 md:p-8 shadow-soft border border-slate-100 scroll-mt-24"
        >
          <header class="mb-5">
            <h2 class="font-bold text-slate-900">
              {{ miInscripcion ? 'Tus butacas' : 'Elige tus butacas' }}
            </h2>
            <p v-if="!miInscripcion" class="text-sm text-slate-500 mt-1">
              Una butaca por persona. Indica el nombre y apellido de cada asistente:
              la Municipalidad los llama antes de la función para confirmar.
            </p>
          </header>

          <!-- Ya reservó: resumen, sin mapa editable -->
          <div v-if="miInscripcion" class="space-y-4">
            <div class="rounded-xl bg-emerald-50 border border-emerald-200 p-4">
              <p class="text-sm font-bold text-emerald-900 mb-3">
                {{ (miInscripcion.butacas || []).length }}
                {{ (miInscripcion.butacas || []).length === 1 ? 'butaca reservada' : 'butacas reservadas' }}
              </p>
              <ul class="space-y-2">
                <li
                  v-for="b in (miInscripcion.butacas || [])"
                  :key="b.id"
                  class="flex items-center gap-3 text-sm"
                >
                  <span class="inline-flex items-center justify-center min-w-[3rem] px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold text-xs">
                    {{ b.etiqueta }}
                  </span>
                  <span class="text-emerald-900 font-medium">{{ b.nombre }}</span>
                  <span
                    v-if="b.tipo === 'MOVILIDAD_REDUCIDA'"
                    class="text-[10px] font-semibold uppercase tracking-wide text-amber-700 bg-amber-100 px-2 py-0.5 rounded"
                  >Movilidad reducida</span>
                </li>
              </ul>
            </div>
            <MapaButacas
              v-if="mapa"
              :filas="mapa.filas"
              :max-butacas="maxButacas"
              deshabilitado
            />
          </div>

          <!-- Aún no reservó: mapa interactivo -->
          <template v-else>
            <div v-if="cargandoMapa" class="py-10 text-center text-slate-500 text-sm">
              Cargando el plano de la sala…
            </div>

            <div v-else-if="errorMapa" class="py-8 text-center">
              <p class="text-sm text-slate-600 mb-3">No se pudo cargar el plano de butacas.</p>
              <button
                type="button"
                class="inline-flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-xl hover:bg-brand-600 transition font-semibold text-sm"
                @click="cargarMapa"
              >Reintentar</button>
            </div>

            <template v-else-if="mapa">
              <p class="text-xs text-slate-500 mb-4">
                {{ mapa.recinto.nombre }} · {{ mapa.resumen.disponibles }} de
                {{ mapa.resumen.activas }} butacas disponibles ·
                puedes elegir hasta {{ maxButacas }}
              </p>

              <MapaButacas
                :filas="mapa.filas"
                :seleccion="seleccion.map((b) => b.id)"
                :max-butacas="maxButacas"
                :deshabilitado="yaFinalizo || enviando"
                @toggle="toggleButaca"
              />

              <!-- Nombres por butaca -->
              <div v-if="seleccion.length" class="mt-6 pt-6 border-t border-slate-100">
                <h3 class="font-bold text-slate-900 text-sm mb-1">
                  ¿Quién ocupa cada butaca?
                </h3>
                <p class="text-xs text-slate-500 mb-4">
                  {{ seleccion.length }}
                  {{ seleccion.length === 1 ? 'butaca elegida' : 'butacas elegidas' }},
                  o sea {{ seleccion.length }}
                  {{ seleccion.length === 1 ? 'persona' : 'personas' }}.
                </p>

                <ul class="space-y-3">
                  <li
                    v-for="b in seleccionOrdenada"
                    :key="b.id"
                    class="flex items-center gap-3"
                  >
                    <span class="inline-flex items-center justify-center min-w-[3rem] px-2 py-1.5 rounded-lg bg-brand text-white font-bold text-xs shrink-0">
                      {{ b.etiqueta }}
                    </span>
                    <label class="flex-1">
                      <span class="sr-only">Nombre de quien ocupa la butaca {{ b.etiqueta }}</span>
                      <input
                        v-model="nombres[b.id]"
                        type="text"
                        maxlength="120"
                        placeholder="Nombre y apellido"
                        class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition"
                      />
                    </label>
                    <button
                      type="button"
                      class="text-slate-400 hover:text-red-600 transition p-1.5 rounded-lg hover:bg-red-50 shrink-0"
                      :aria-label="`Quitar la butaca ${b.etiqueta}`"
                      @click="quitarButaca(b.id)"
                    >
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </li>
                </ul>

                <p v-if="faltanNombres" class="mt-3 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Falta el nombre de al menos una butaca.
                </p>

                <button
                  type="button"
                  :disabled="!puedeConfirmar"
                  class="mt-5 w-full inline-flex items-center justify-center gap-2 bg-brand text-white font-semibold px-5 py-3 rounded-xl hover:bg-brand-600 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 disabled:hover:translate-y-0 transition shadow-brand"
                  @click="onReservarButacas"
                >
                  <svg v-if="enviando" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
                  </svg>
                  {{ enviando
                    ? 'Reservando…'
                    : `Reservar ${seleccion.length} ${seleccion.length === 1 ? 'butaca' : 'butacas'}` }}
                </button>
              </div>

              <p v-else class="mt-5 text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
                Toca las butacas del plano para elegirlas.
              </p>
            </template>
          </template>
        </section>
      </div>
    </article>
  </div>
</template>
