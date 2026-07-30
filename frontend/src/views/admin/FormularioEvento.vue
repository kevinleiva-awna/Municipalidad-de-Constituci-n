<script setup>
import { ref, onMounted, computed, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useToast } from 'vue-toastification'
import { useEventos } from '../../composables/useEventos'

const props = defineProps({ id: { type: String, default: null } })
const router = useRouter()
const route = useRoute()
const toast = useToast()
const { obtener, crear, actualizar, recintos: obtenerRecintos } = useEventos()

const esEdicion = computed(() => !!props.id)
const esDuplicado = computed(() => !props.id && !!route.query.from)
const loading = ref(false)
const cargando = ref(false)
const imagen = ref(null)
const imagenPreview = ref(null)
const duplicadoDe = ref(null)
const recintos = ref([])

const form = ref({
  titulo: '',
  descripcion: '',
  fecha: '',
  fechaFin: '',
  lugar: '',
  artista: '',
  aforo: '',
  categoria: '',
  tipo: '',
  organizador: '',
  valor: '',
  publicado: true,
  // '' = sin recinto (eventos al aire libre: Costanera, Plaza de Armas).
  recintoId: '',
  soloInscritos: false,
  requiereButaca: false,
  maxButacas: 4,
})

const recintoElegido = computed(() => recintos.value.find(
  (r) => String(r.id) === String(form.value.recintoId),
) || null)

// Solo se puede pedir selección de butacas en un recinto que las tenga. El backend
// lo valida igual; acá se esconde la casilla para no ofrecer algo que va a fallar.
const puedeExigirButacas = computed(() => Boolean(recintoElegido.value?.tieneButacas))

// `lugar` sigue siendo la columna que muestran las tarjetas y el filtro público, así
// que al elegir recinto se sincroniza y el campo se bloquea. Si quedaran editables por
// separado, el evento aparecería en el filtro de una sala con las butacas de otra.
watch(recintoElegido, (recinto) => {
  if (recinto) {
    form.value.lugar = recinto.nombre
    if (!recinto.tieneButacas) form.value.requiereButaca = false
  }
})

function toDatetimeLocal(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

async function cargar() {
  const idCarga = props.id || route.query.from
  if (!idCarga) return
  cargando.value = true
  try {
    // obtener() devuelve el payload completo ({ evento, miInscripcion }); acá solo
    // interesa el evento.
    const { evento: ev } = await obtener(idCarga)
    if (esDuplicado.value) {
      duplicadoDe.value = ev.titulo
    }
    form.value = {
      titulo: esDuplicado.value ? `${ev.titulo} (copia)` : ev.titulo,
      descripcion: ev.descripcion || '',
      // En duplicado, limpio fechas para forzar elegir nuevas
      fecha: esDuplicado.value ? '' : toDatetimeLocal(ev.fecha),
      fechaFin: esDuplicado.value ? '' : toDatetimeLocal(ev.fechaFin),
      lugar: ev.lugar,
      artista: ev.artista || '',
      aforo: ev.aforo ?? '',
      categoria: ev.categoria,
      tipo: ev.tipo,
      organizador: ev.organizador || '',
      valor: ev.valor ?? '',
      publicado: esDuplicado.value ? false : ev.publicado,
      recintoId: ev.recintoId ?? '',
      soloInscritos: Boolean(ev.soloInscritos),
      requiereButaca: Boolean(ev.requiereButaca),
      maxButacas: ev.maxButacas ?? 4,
    }
    // En edición mostramos la imagen actual; en duplicado dejamos vacío para que re-suban
    if (ev.imagenUrl && esEdicion.value) imagenPreview.value = ev.imagenUrl
  } catch (err) {
    toast.error('No se pudo cargar el evento')
    router.push('/admin/eventos')
  } finally {
    cargando.value = false
  }
}

function onImagen(e) {
  const file = e.target.files?.[0]
  if (!file) return
  imagen.value = file
  imagenPreview.value = URL.createObjectURL(file)
}

function quitarImagen() {
  imagen.value = null
  imagenPreview.value = null
}

async function submit() {
  if (loading.value) return
  loading.value = true
  try {
    const payload = { ...form.value }
    if (payload.fecha)    payload.fecha    = new Date(payload.fecha).toISOString()
    if (payload.fechaFin) payload.fechaFin = new Date(payload.fechaFin).toISOString()

    // Sin recinto con butacas no se puede exigir selección, y dejar `requiereButaca`
    // en true tras cambiar de sala haría fallar el guardado con un 400 que el
    // funcionario no sabría interpretar.
    if (!puedeExigirButacas.value) payload.requiereButaca = false

    // `toFormData` descarta los strings vacíos, así que un recinto vacío no viaja y
    // el backend lo interpreta como "no tocar". Para poder DESLIGAR un evento de su
    // recinto hay que mandar explícitamente 0, que parseIntOrNull convierte a null.
    if (payload.recintoId === '' || payload.recintoId === null) {
      payload.recintoId = esEdicion.value ? 0 : ''
    }

    if (esEdicion.value) {
      await actualizar(props.id, payload, imagen.value)
      toast.success('Evento actualizado')
    } else {
      await crear(payload, imagen.value)
      toast.success('Evento creado')
    }
    router.push('/admin/eventos')
  } catch (err) {
    toast.error(err.response?.data?.error || 'No se pudo guardar el evento')
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  // Los recintos primero: `cargar()` setea `form.recintoId` y el watch que sincroniza
  // `lugar` necesita poder resolver el recinto en la lista.
  try {
    recintos.value = await obtenerRecintos()
  } catch {
    // No es fatal: sin la lista, el formulario sigue funcionando con lugar de texto
    // libre, que es como funcionaba antes de que existieran los recintos.
    recintos.value = []
  }
  await cargar()
})
</script>

<template>
  <section class="max-w-4xl mx-auto p-6 md:p-8 space-y-6">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p class="text-brand font-semibold uppercase tracking-[0.12em] text-xs mb-1">Administración</p>
        <h1 class="text-3xl md:text-4xl font-bold text-slate-900">
          {{ esEdicion ? 'Editar evento' : 'Nuevo evento' }}
        </h1>
        <p v-if="esDuplicado && duplicadoDe" class="text-slate-500 mt-1">
          Duplicando desde <span class="font-semibold text-slate-900">{{ duplicadoDe }}</span> · elige una nueva fecha y ajusta los datos.
        </p>
        <p v-else class="text-slate-500 mt-1">
          {{ esEdicion ? 'Actualiza los datos del evento.' : 'Completa los datos para publicar un nuevo evento.' }}
        </p>
      </div>
      <button
        type="button"
        @click="router.push('/admin/eventos')"
        class="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900 transition"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
        </svg>
        Volver
      </button>
    </header>

    <div v-if="cargando" class="bg-white rounded-2xl p-10 text-slate-500 shadow-soft border border-slate-100 text-center">
      Cargando…
    </div>

    <form
      v-else
      @submit.prevent="submit"
      class="bg-white rounded-2xl shadow-soft p-6 md:p-8 space-y-6 border border-slate-100"
    >
      <!-- Información básica -->
      <div class="space-y-4">
        <h2 class="font-bold text-slate-900">Información básica</h2>

        <label class="block">
          <span class="text-sm font-medium text-slate-700 mb-1.5 block">Título <span class="text-red-500">*</span></span>
          <input v-model="form.titulo" required placeholder="Nombre del evento" class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition" />
        </label>

        <label class="block">
          <span class="text-sm font-medium text-slate-700 mb-1.5 block">Descripción</span>
          <textarea v-model="form.descripcion" rows="3" placeholder="Breve descripción del evento" class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition resize-none"></textarea>
        </label>
      </div>

      <!-- Fecha y lugar -->
      <div class="pt-6 border-t border-slate-100 space-y-4">
        <h2 class="font-bold text-slate-900">Cuándo y dónde</h2>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label class="block">
            <span class="text-sm font-medium text-slate-700 mb-1.5 block">Fecha y hora de inicio <span class="text-red-500">*</span></span>
            <input v-model="form.fecha" type="datetime-local" required class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition" />
          </label>

          <label class="block">
            <span class="text-sm font-medium text-slate-700 mb-1.5 block">Fecha y hora de fin</span>
            <input v-model="form.fechaFin" type="datetime-local" class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition" />
          </label>
        </div>

        <label class="block">
          <span class="text-sm font-medium text-slate-700 mb-1.5 block">Recinto cultural</span>
          <select v-model="form.recintoId" class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition">
            <option value="">Otro lugar (al aire libre, texto libre)</option>
            <option v-for="r in recintos" :key="r.id" :value="r.id">
              {{ r.nombre }}{{ r.tieneButacas ? ' — con butacas numeradas' : '' }}
            </option>
          </select>
          <span class="text-xs text-slate-400 mt-1.5 block">
            Elige un recinto para poder pedir selección de butacas. Para la Costanera o
            la Plaza de Armas, deja "Otro lugar".
          </span>
        </label>

        <label class="block">
          <span class="text-sm font-medium text-slate-700 mb-1.5 block">Lugar <span class="text-red-500">*</span></span>
          <input
            v-model="form.lugar"
            required
            :disabled="!!recintoElegido"
            placeholder="Costanera, Plaza de Armas…"
            class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition disabled:bg-slate-50 disabled:text-slate-500"
          />
          <span v-if="recintoElegido" class="text-xs text-slate-400 mt-1.5 block">
            Lo define el recinto elegido.
          </span>
        </label>
      </div>

      <!-- Pase cultural -->
      <div class="pt-6 border-t border-slate-100 space-y-4">
        <div>
          <h2 class="font-bold text-slate-900">Pase cultural</h2>
          <p class="text-sm text-slate-500 mt-0.5">
            Controla quién ve el evento y si hay que elegir butaca para inscribirse.
          </p>
        </div>

        <label class="flex items-start gap-3 cursor-pointer">
          <input v-model="form.soloInscritos" type="checkbox" class="w-5 h-5 mt-0.5 rounded accent-brand cursor-pointer" />
          <div>
            <p class="text-sm font-medium text-slate-900">Exclusivo para vecinos inscritos</p>
            <p class="text-xs text-slate-500">
              No aparece en la cartelera pública ni con un enlace directo: solo lo ven
              los vecinos con cuenta, sin importar la fecha.
            </p>
          </div>
        </label>

        <label
          class="flex items-start gap-3"
          :class="puedeExigirButacas ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'"
        >
          <input
            v-model="form.requiereButaca"
            type="checkbox"
            :disabled="!puedeExigirButacas"
            class="w-5 h-5 mt-0.5 rounded accent-brand cursor-pointer disabled:cursor-not-allowed"
          />
          <div>
            <p class="text-sm font-medium text-slate-900">Con selección de butacas</p>
            <p class="text-xs text-slate-500">
              <template v-if="puedeExigirButacas">
                El vecino elige butaca en el plano de {{ recintoElegido.nombre }} e indica
                quién ocupa cada una. El aforo pasa a ser el de la sala.
              </template>
              <template v-else>
                Requiere un recinto con butacas numeradas. Hoy solo el Teatro Municipal
                tiene plano cargado.
              </template>
            </p>
          </div>
        </label>

        <label v-if="form.requiereButaca && puedeExigirButacas" class="block">
          <span class="text-sm font-medium text-slate-700 mb-1.5 block">Máximo de butacas por vecino</span>
          <input v-model="form.maxButacas" type="number" min="1" max="20" class="w-full md:w-40 rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition" />
          <span class="text-xs text-slate-400 mt-1.5 block">
            Una butaca por persona, así que esto es el tamaño máximo del grupo familiar.
          </span>
        </label>
      </div>

      <!-- Clasificación -->
      <div class="pt-6 border-t border-slate-100 space-y-4">
        <h2 class="font-bold text-slate-900">Clasificación</h2>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label class="block">
            <span class="text-sm font-medium text-slate-700 mb-1.5 block">Categoría <span class="text-red-500">*</span></span>
            <input v-model="form.categoria" required placeholder="Música, Teatro, Arte…" class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition" />
          </label>
          <label class="block">
            <span class="text-sm font-medium text-slate-700 mb-1.5 block">Tipo <span class="text-red-500">*</span></span>
            <input v-model="form.tipo" required placeholder="Concierto, Taller, Feria…" class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition" />
          </label>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label class="block">
            <span class="text-sm font-medium text-slate-700 mb-1.5 block">Artista</span>
            <input v-model="form.artista" placeholder="Intérprete o grupo" class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition" />
          </label>
          <label class="block">
            <span class="text-sm font-medium text-slate-700 mb-1.5 block">Organizador</span>
            <input v-model="form.organizador" placeholder="Quién lo organiza" class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition" />
          </label>
          <label class="block">
            <span class="text-sm font-medium text-slate-700 mb-1.5 block">Aforo</span>
            <input v-model="form.aforo" type="number" min="0" :disabled="form.requiereButaca" placeholder="N° personas" class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition disabled:bg-slate-50 disabled:text-slate-500" />
            <span v-if="form.requiereButaca" class="text-xs text-slate-400 mt-1.5 block">
              Lo define la sala: son las butacas activas del recinto.
            </span>
          </label>
        </div>

        <label class="block">
          <span class="text-sm font-medium text-slate-700 mb-1.5 block">Valor (CLP)</span>
          <div class="relative">
            <span class="absolute inset-y-0 left-3.5 flex items-center text-slate-400 pointer-events-none text-sm">$</span>
            <input v-model="form.valor" type="number" min="0" placeholder="0 (gratuito)" class="w-full rounded-xl border border-slate-200 pl-8 pr-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition" />
          </div>
          <span class="text-xs text-slate-400 mt-1.5 block">Dejar en 0 o vacío si es gratuito.</span>
        </label>
      </div>

      <!-- Imagen -->
      <div class="pt-6 border-t border-slate-100 space-y-4">
        <h2 class="font-bold text-slate-900">Imagen</h2>

        <div v-if="imagenPreview" class="relative">
          <img :src="imagenPreview" class="w-full max-h-64 object-cover rounded-xl border border-slate-200" />
          <button type="button" @click="quitarImagen" class="absolute top-3 right-3 bg-white/90 backdrop-blur-sm rounded-lg px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-white transition shadow-soft">
            Cambiar
          </button>
        </div>

        <label v-else class="flex flex-col items-center justify-center gap-2 p-10 border-2 border-dashed border-slate-200 rounded-xl text-center cursor-pointer hover:border-brand hover:bg-brand-50/30 transition">
          <div class="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center">
            <svg class="w-6 h-6 text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <p class="text-sm text-slate-700 font-medium">Click para subir una imagen</p>
          <p class="text-xs text-slate-400">JPG, PNG o WebP · Max 5 MB</p>
          <input type="file" accept="image/*" @change="onImagen" class="hidden" />
        </label>
      </div>

      <!-- Publicación -->
      <div class="pt-6 border-t border-slate-100">
        <label class="flex items-center gap-3 cursor-pointer">
          <input v-model="form.publicado" type="checkbox" class="w-5 h-5 rounded accent-brand cursor-pointer" />
          <div>
            <p class="text-sm font-medium text-slate-900">Publicado</p>
            <p class="text-xs text-slate-500">Visible en el calendario y sitio público</p>
          </div>
        </label>
      </div>

      <!-- Acciones -->
      <div class="pt-6 border-t border-slate-100 flex flex-wrap justify-end gap-3">
        <button
          type="button"
          @click="router.push('/admin/eventos')"
          class="px-5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 transition font-medium"
        >Cancelar</button>
        <button
          type="submit"
          :disabled="loading"
          class="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-brand text-white font-semibold hover:bg-brand-600 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 transition shadow-brand"
        >
          <svg v-if="loading" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
          </svg>
          {{ loading ? 'Guardando…' : (esEdicion ? 'Guardar cambios' : 'Crear evento') }}
        </button>
      </div>
    </form>
  </section>
</template>
