<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import { useBeneficios } from '../../composables/useBeneficios'

const props = defineProps({ id: { type: String, default: null } })
const router = useRouter()
const route = useRoute()
const toast = useToast()
const { obtener, crear, actualizar } = useBeneficios()

const esEdicion = computed(() => !!props.id)
const esDuplicado = computed(() => !props.id && !!route.query.from)
const loading = ref(false)
const cargando = ref(false)
const imagen = ref(null)
const imagenPreview = ref(null)
const duplicadoDe = ref(null)
const errores = ref({})

const TIPOS = [
  { v: 'PORCENTAJE', l: 'Porcentaje de descuento', hint: 'Ej: 20 para "20% de descuento"' },
  { v: 'MONTO', l: 'Monto fijo en pesos', hint: 'Ej: 3000 para "$3.000 de descuento"' },
  { v: 'DOSXUNO', l: '2x1', hint: 'No requiere valor numérico' },
  { v: 'OTRO', l: 'Otro beneficio', hint: 'No requiere valor numérico' },
]

const form = ref({
  titulo: '',
  descripcion: '',
  comercio: '',
  direccionComercio: '',
  tipoDescuento: 'PORCENTAJE',
  valorDescuento: '',
  condiciones: '',
  vigenteDesde: '',
  vigenteHasta: '',
  publicado: true,
})

// DOSXUNO y OTRO no llevan valor numérico; el backend lo fuerza a null de todas
// formas, pero conviene no mostrar un campo que no aplica.
const requiereValor = computed(() => ['PORCENTAJE', 'MONTO'].includes(form.value.tipoDescuento))
const hintTipo = computed(() => TIPOS.find((t) => t.v === form.value.tipoDescuento)?.hint || '')

function toDateInput(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

async function cargar() {
  const idCarga = props.id || route.query.from
  if (!idCarga) return
  cargando.value = true
  try {
    const b = await obtener(idCarga)
    if (esDuplicado.value) duplicadoDe.value = b.titulo
    form.value = {
      titulo: esDuplicado.value ? `${b.titulo} (copia)` : b.titulo,
      descripcion: b.descripcion || '',
      comercio: b.comercio,
      direccionComercio: b.direccionComercio || '',
      tipoDescuento: b.tipoDescuento,
      valorDescuento: b.valorDescuento ?? '',
      condiciones: b.condiciones || '',
      // En duplicado se limpian las vigencias para forzar decidir nuevas.
      vigenteDesde: esDuplicado.value ? '' : toDateInput(b.vigenteDesde),
      vigenteHasta: esDuplicado.value ? '' : toDateInput(b.vigenteHasta),
      publicado: esDuplicado.value ? false : b.publicado,
    }
    if (b.imagenUrl && esEdicion.value) imagenPreview.value = b.imagenUrl
  } catch (err) {
    toast.error('No se pudo cargar el beneficio')
    router.push('/admin/beneficios')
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

function validar() {
  const e = {}
  if (!form.value.titulo.trim()) e.titulo = 'El título es obligatorio'
  if (!form.value.comercio.trim()) e.comercio = 'El comercio es obligatorio'

  if (requiereValor.value) {
    const n = Number(form.value.valorDescuento)
    if (!form.value.valorDescuento || !Number.isFinite(n)) {
      e.valorDescuento = 'Indica el valor del descuento'
    } else if (form.value.tipoDescuento === 'PORCENTAJE' && (n < 1 || n > 100)) {
      e.valorDescuento = 'El porcentaje debe estar entre 1 y 100'
    } else if (form.value.tipoDescuento === 'MONTO' && n <= 0) {
      e.valorDescuento = 'El monto debe ser mayor que cero'
    }
  }

  if (form.value.vigenteDesde && form.value.vigenteHasta
      && new Date(form.value.vigenteHasta) < new Date(form.value.vigenteDesde)) {
    e.vigenteHasta = 'La fecha de término no puede ser anterior a la de inicio'
  }

  errores.value = e
  return Object.keys(e).length === 0
}

async function submit() {
  if (loading.value) return
  if (!validar()) {
    toast.error('Revisa los campos marcados')
    return
  }

  loading.value = true
  try {
    const payload = { ...form.value }
    if (!requiereValor.value) payload.valorDescuento = ''
    if (payload.vigenteDesde) payload.vigenteDesde = new Date(`${payload.vigenteDesde}T00:00:00`).toISOString()
    // La vigencia "hasta" se cierra al final del día, no al inicio.
    if (payload.vigenteHasta) payload.vigenteHasta = new Date(`${payload.vigenteHasta}T23:59:59`).toISOString()

    if (esEdicion.value) {
      await actualizar(props.id, payload, imagen.value)
      toast.success('Beneficio actualizado')
    } else {
      await crear(payload, imagen.value)
      toast.success('Beneficio creado')
    }
    router.push('/admin/beneficios')
  } catch (err) {
    const data = err.response?.data
    if (data?.campo) errores.value = { ...errores.value, [data.campo]: data.error }
    toast.error(data?.error || 'No se pudo guardar el beneficio')
  } finally {
    loading.value = false
  }
}

onMounted(cargar)
</script>

<template>
  <section class="max-w-4xl mx-auto p-6 md:p-8 space-y-6">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p class="text-brand font-semibold uppercase tracking-[0.12em] text-xs mb-1">Administración</p>
        <h1 class="text-3xl md:text-4xl font-bold text-slate-900">
          {{ esEdicion ? 'Editar beneficio' : 'Nuevo beneficio' }}
        </h1>
        <p v-if="esDuplicado && duplicadoDe" class="text-slate-500 mt-1">
          Duplicando desde <span class="font-semibold text-slate-900">{{ duplicadoDe }}</span> · define la nueva vigencia.
        </p>
        <p v-else class="text-slate-500 mt-1">
          Solo los vecinos registrados verán este beneficio.
        </p>
      </div>
      <button
        type="button"
        class="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900 transition"
        @click="router.push('/admin/beneficios')"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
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
      class="bg-white rounded-2xl shadow-soft p-6 md:p-8 space-y-6 border border-slate-100"
      novalidate
      @submit.prevent="submit"
    >
      <!-- Comercio -->
      <div class="space-y-4">
        <h2 class="font-bold text-slate-900">Comercio</h2>

        <label class="block">
          <span class="text-sm font-medium text-slate-700 mb-1.5 block">
            Nombre del comercio <span class="text-red-500" aria-hidden="true">*</span>
          </span>
          <input
            v-model="form.comercio"
            placeholder="Café Mutrún, Librería El Maule…"
            class="input-base"
            :class="{ 'input-error': errores.comercio }"
            :aria-invalid="errores.comercio ? 'true' : undefined"
          />
          <span v-if="errores.comercio" role="alert" class="mt-1.5 text-sm text-red-600 block">{{ errores.comercio }}</span>
        </label>

        <label class="block">
          <span class="text-sm font-medium text-slate-700 mb-1.5 block">Dirección del comercio</span>
          <input v-model="form.direccionComercio" placeholder="Freire 210, Constitución" class="input-base" />
        </label>
      </div>

      <!-- Beneficio -->
      <div class="pt-6 border-t border-slate-100 space-y-4">
        <h2 class="font-bold text-slate-900">Beneficio</h2>

        <label class="block">
          <span class="text-sm font-medium text-slate-700 mb-1.5 block">
            Título <span class="text-red-500" aria-hidden="true">*</span>
          </span>
          <input
            v-model="form.titulo"
            placeholder="20% de descuento en cafetería"
            class="input-base"
            :class="{ 'input-error': errores.titulo }"
            :aria-invalid="errores.titulo ? 'true' : undefined"
          />
          <span v-if="errores.titulo" role="alert" class="mt-1.5 text-sm text-red-600 block">{{ errores.titulo }}</span>
        </label>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label class="block">
            <span class="text-sm font-medium text-slate-700 mb-1.5 block">Tipo de descuento</span>
            <select v-model="form.tipoDescuento" class="input-base">
              <option v-for="t in TIPOS" :key="t.v" :value="t.v">{{ t.l }}</option>
            </select>
            <span class="text-xs text-slate-500 mt-1.5 block">{{ hintTipo }}</span>
          </label>

          <label v-if="requiereValor" class="block">
            <span class="text-sm font-medium text-slate-700 mb-1.5 block">
              {{ form.tipoDescuento === 'PORCENTAJE' ? 'Porcentaje' : 'Monto en pesos' }}
              <span class="text-red-500" aria-hidden="true">*</span>
            </span>
            <input
              v-model="form.valorDescuento"
              type="number"
              :min="1"
              :max="form.tipoDescuento === 'PORCENTAJE' ? 100 : undefined"
              class="input-base"
              :class="{ 'input-error': errores.valorDescuento }"
              :aria-invalid="errores.valorDescuento ? 'true' : undefined"
            />
            <span v-if="errores.valorDescuento" role="alert" class="mt-1.5 text-sm text-red-600 block">
              {{ errores.valorDescuento }}
            </span>
          </label>
        </div>

        <label class="block">
          <span class="text-sm font-medium text-slate-700 mb-1.5 block">Descripción</span>
          <textarea
            v-model="form.descripcion"
            rows="3"
            placeholder="En qué consiste el beneficio y cómo se aplica."
            class="input-base resize-none"
          ></textarea>
        </label>

        <label class="block">
          <span class="text-sm font-medium text-slate-700 mb-1.5 block">Condiciones</span>
          <textarea
            v-model="form.condiciones"
            rows="2"
            placeholder="No acumulable con otras promociones, excluye fines de semana…"
            class="input-base resize-none"
          ></textarea>
        </label>
      </div>

      <!-- Vigencia -->
      <div class="pt-6 border-t border-slate-100 space-y-4">
        <h2 class="font-bold text-slate-900">Vigencia</h2>
        <p class="text-sm text-slate-500">
          Si se dejan vacías, el beneficio se muestra como vigente sin fecha de término.
        </p>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label class="block">
            <span class="text-sm font-medium text-slate-700 mb-1.5 block">Desde</span>
            <input v-model="form.vigenteDesde" type="date" class="input-base" />
          </label>
          <label class="block">
            <span class="text-sm font-medium text-slate-700 mb-1.5 block">Hasta</span>
            <input
              v-model="form.vigenteHasta"
              type="date"
              class="input-base"
              :class="{ 'input-error': errores.vigenteHasta }"
              :aria-invalid="errores.vigenteHasta ? 'true' : undefined"
            />
            <span v-if="errores.vigenteHasta" role="alert" class="mt-1.5 text-sm text-red-600 block">
              {{ errores.vigenteHasta }}
            </span>
          </label>
        </div>
      </div>

      <!-- Imagen -->
      <div class="pt-6 border-t border-slate-100 space-y-4">
        <h2 class="font-bold text-slate-900">Imagen</h2>

        <div v-if="imagenPreview" class="relative">
          <img :src="imagenPreview" alt="Vista previa" class="w-full max-h-64 object-cover rounded-xl border border-slate-200" />
          <button
            type="button"
            class="absolute top-3 right-3 bg-white/90 backdrop-blur-sm rounded-lg px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-white transition shadow-soft"
            @click="quitarImagen"
          >Cambiar</button>
        </div>

        <label v-else class="flex flex-col items-center justify-center gap-2 p-10 border-2 border-dashed border-slate-200 rounded-xl text-center cursor-pointer hover:border-brand hover:bg-brand-50/30 transition">
          <div class="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center">
            <svg class="w-6 h-6 text-slate-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </div>
          <p class="text-sm text-slate-700 font-medium">Click para subir una imagen</p>
          <p class="text-xs text-slate-400">JPG, PNG o WebP · Max 5 MB</p>
          <input type="file" accept="image/*" class="hidden" @change="onImagen" />
        </label>
      </div>

      <!-- Publicación -->
      <div class="pt-6 border-t border-slate-100">
        <label class="flex items-center gap-3 cursor-pointer">
          <input v-model="form.publicado" type="checkbox" class="w-5 h-5 rounded accent-brand cursor-pointer" />
          <div>
            <p class="text-sm font-medium text-slate-900">Publicado</p>
            <p class="text-xs text-slate-500">Visible en la página de beneficios para vecinos registrados</p>
          </div>
        </label>
      </div>

      <!-- Acciones -->
      <div class="pt-6 border-t border-slate-100 flex flex-wrap justify-end gap-3">
        <button
          type="button"
          class="px-5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 transition font-medium"
          @click="router.push('/admin/beneficios')"
        >Cancelar</button>
        <button
          type="submit"
          :disabled="loading"
          class="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-brand text-white font-semibold hover:bg-brand-600 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 transition shadow-brand"
        >
          <svg v-if="loading" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
            <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
            <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
          </svg>
          {{ loading ? 'Guardando…' : (esEdicion ? 'Guardar cambios' : 'Crear beneficio') }}
        </button>
      </div>
    </form>
  </section>
</template>
