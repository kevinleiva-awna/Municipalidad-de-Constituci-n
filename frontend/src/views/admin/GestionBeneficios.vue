<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import { useBeneficios } from '../../composables/useBeneficios'
import { useAuthStore } from '../../stores/auth.store'
import { useConfirm } from '../../composables/useConfirm'
import EstadoVacio from '../../components/EstadoVacio.vue'

const { listar, eliminar } = useBeneficios()
const auth = useAuthStore()
const router = useRouter()
const toast = useToast()
const { confirm } = useConfirm()

const items = ref([])
const loading = ref(false)
const error = ref(false)

const filtros = reactive({
  q: '',
  tipoDescuento: '',
  // 'all' por defecto en el panel: el admin necesita ver también los vencidos y los
  // borradores, a diferencia del vecino que solo ve lo vigente.
  vigentes: 'all',
})

const TIPOS = [
  { v: 'PORCENTAJE', l: 'Porcentaje' },
  { v: 'MONTO', l: 'Monto fijo' },
  { v: 'DOSXUNO', l: '2x1' },
  { v: 'OTRO', l: 'Otro' },
]

const DIA_MS = 24 * 60 * 60 * 1000

async function cargar() {
  loading.value = true
  error.value = false
  try {
    const params = { limit: 100, publicado: 'all', vigentes: filtros.vigentes }
    if (filtros.q) params.q = filtros.q
    if (filtros.tipoDescuento) params.tipoDescuento = filtros.tipoDescuento
    const data = await listar(params)
    items.value = data.items
  } catch (err) {
    if (err.response?.status !== 401) {
      error.value = true
      toast.error('No se pudieron cargar los beneficios')
    }
  } finally {
    loading.value = false
  }
}

function limpiar() {
  filtros.q = ''
  filtros.tipoDescuento = ''
  filtros.vigentes = 'all'
  cargar()
}

function puedeEditar(b) {
  if (auth.rol === 'ADMIN') return true
  return auth.rol === 'FUNCIONARIO' && b.creadoPor?.id === auth.user?.id
}

function descuentoTexto(b) {
  switch (b.tipoDescuento) {
    case 'PORCENTAJE': return `${b.valorDescuento}%`
    case 'MONTO':      return `-$${Number(b.valorDescuento || 0).toLocaleString('es-CL')}`
    case 'DOSXUNO':    return '2x1'
    default:           return 'Otro'
  }
}

function vigenciaEstado(b) {
  if (!b.vigenteHasta) return { texto: 'Sin término', clases: 'bg-slate-100 text-slate-600 border-slate-200' }
  const dias = Math.ceil((new Date(b.vigenteHasta) - new Date()) / DIA_MS)
  if (dias < 0) return { texto: 'Vencido', clases: 'bg-slate-100 text-slate-500 border-slate-200' }
  if (dias <= 7) return { texto: `${dias} ${dias === 1 ? 'día' : 'días'}`, clases: 'bg-amber-50 text-amber-700 border-amber-200' }
  return { texto: 'Vigente', clases: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
}

function fmtFecha(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: '2-digit' })
}

async function confirmarEliminar(b) {
  const ok = await confirm({
    title: `Eliminar "${b.titulo}"`,
    message: `Se eliminará el convenio con ${b.comercio}. Esta acción no se puede deshacer.`,
    confirmText: 'Eliminar',
    cancelText: 'Cancelar',
    variant: 'danger',
  })
  if (!ok) return
  try {
    await eliminar(b.id)
    toast.success('Beneficio eliminado')
    await cargar()
  } catch (err) {
    toast.error(err.response?.data?.error || 'No se pudo eliminar')
  }
}

const conteo = computed(() => items.value.length)

onMounted(cargar)
</script>

<template>
  <section class="max-w-7xl mx-auto p-6 md:p-8 space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="text-brand font-semibold uppercase tracking-[0.12em] text-xs mb-1">Administración</p>
        <h1 class="text-3xl md:text-4xl font-bold text-slate-900">Beneficios</h1>
        <p class="text-slate-500 mt-1">
          {{ conteo }} {{ conteo === 1 ? 'convenio' : 'convenios' }} · visibles solo para vecinos registrados
        </p>
      </div>
      <RouterLink
        to="/admin/beneficios/nuevo"
        class="inline-flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-xl hover:bg-brand-600 hover:-translate-y-0.5 active:translate-y-0 transition shadow-brand font-semibold"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
        </svg>
        Nuevo beneficio
      </RouterLink>
    </header>

    <!-- Filtros -->
    <form
      class="bg-white rounded-2xl shadow-soft p-5 grid grid-cols-2 md:grid-cols-4 gap-3 border border-slate-100"
      @submit.prevent="cargar"
    >
      <input
        v-model="filtros.q"
        placeholder="Buscar beneficio o comercio"
        class="rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition col-span-2"
      />
      <select
        v-model="filtros.tipoDescuento"
        aria-label="Tipo de descuento"
        class="rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition"
      >
        <option value="">Todos los tipos</option>
        <option v-for="t in TIPOS" :key="t.v" :value="t.v">{{ t.l }}</option>
      </select>
      <select
        v-model="filtros.vigentes"
        aria-label="Vigencia"
        class="rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition"
      >
        <option value="all">Todos</option>
        <option value="true">Solo vigentes</option>
        <option value="false">Solo vencidos</option>
      </select>
      <div class="flex gap-2 col-span-2 md:col-span-4">
        <button type="submit" class="bg-slate-900 text-white rounded-xl px-4 py-2.5 text-sm font-semibold hover:bg-slate-800 transition">Aplicar</button>
        <button type="button" class="border border-slate-200 rounded-xl px-4 py-2.5 text-sm hover:bg-slate-50 transition" @click="limpiar">Limpiar</button>
      </div>
    </form>

    <!-- Cargando -->
    <div v-if="loading" class="bg-white rounded-2xl shadow-soft p-5 space-y-3 border border-slate-100">
      <div v-for="n in 5" :key="n" class="h-16 bg-slate-100 rounded-xl animate-pulse"></div>
    </div>

    <!-- Error -->
    <div v-else-if="error" class="bg-white rounded-2xl shadow-soft border border-slate-100">
      <EstadoVacio variant="error" titulo="No se pudieron cargar los beneficios" mensaje="Revisa tu conexión e inténtalo de nuevo.">
        <button class="inline-flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-xl hover:bg-brand-600 transition shadow-brand font-semibold" @click="cargar">
          Reintentar
        </button>
      </EstadoVacio>
    </div>

    <!-- Vacío -->
    <div v-else-if="!items.length" class="bg-white rounded-2xl shadow-soft border border-slate-100">
      <EstadoVacio
        icono="regalo"
        titulo="No hay beneficios registrados"
        mensaje="Crea el primer convenio con un comercio de la comuna. Solo los vecinos registrados podrán verlos."
      >
        <RouterLink
          to="/admin/beneficios/nuevo"
          class="inline-flex items-center gap-2 bg-brand text-white px-5 py-2.5 rounded-xl hover:bg-brand-600 transition shadow-brand font-semibold"
        >Nuevo beneficio</RouterLink>
      </EstadoVacio>
    </div>

    <!-- Tabla -->
    <div v-else class="bg-white rounded-2xl shadow-soft overflow-hidden border border-slate-100">
      <div class="overflow-x-auto">
        <table class="w-full text-sm">
          <thead>
            <tr class="bg-slate-50 border-b border-slate-100 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500 text-left">
              <th class="px-5 py-3">Beneficio</th>
              <th class="px-5 py-3">Descuento</th>
              <th class="px-5 py-3">Vigencia</th>
              <th class="px-5 py-3">Estado</th>
              <th class="px-5 py-3">Creador</th>
              <th class="px-5 py-3 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="b in items" :key="b.id" class="hover:bg-slate-50/70 transition">
              <td class="px-5 py-4">
                <div class="flex items-center gap-3">
                  <img v-if="b.imagenUrl" :src="b.imagenUrl" :alt="b.titulo" class="w-10 h-10 rounded-xl object-cover border border-slate-100" />
                  <div v-else class="w-10 h-10 rounded-xl bg-gradient-to-br from-brand to-brand-700 text-white font-bold flex items-center justify-center text-sm flex-shrink-0">
                    {{ b.comercio?.[0]?.toUpperCase() || '·' }}
                  </div>
                  <div class="min-w-0">
                    <p class="font-semibold text-slate-900 line-clamp-1">{{ b.titulo }}</p>
                    <p class="text-xs text-slate-500 mt-0.5 line-clamp-1">{{ b.comercio }}</p>
                  </div>
                </div>
              </td>
              <td class="px-5 py-4">
                <span class="inline-flex text-xs font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                  {{ descuentoTexto(b) }}
                </span>
              </td>
              <td class="px-5 py-4">
                <div class="flex items-center gap-2">
                  <span
                    class="inline-flex text-xs font-semibold px-2.5 py-1 rounded-full border"
                    :class="vigenciaEstado(b).clases"
                  >{{ vigenciaEstado(b).texto }}</span>
                  <span class="text-xs text-slate-500 whitespace-nowrap">{{ fmtFecha(b.vigenteHasta) }}</span>
                </div>
              </td>
              <td class="px-5 py-4">
                <span
                  :class="b.publicado ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200'"
                  class="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border"
                >
                  <span :class="b.publicado ? 'bg-emerald-500' : 'bg-amber-500'" class="w-1.5 h-1.5 rounded-full"></span>
                  {{ b.publicado ? 'Publicado' : 'Borrador' }}
                </span>
              </td>
              <td class="px-5 py-4 text-slate-600">
                {{ [b.creadoPor?.nombre, b.creadoPor?.apellido].filter(Boolean).join(' ') || '—' }}
              </td>
              <td class="px-5 py-4">
                <div class="flex items-center justify-end gap-1">
                  <button
                    v-if="puedeEditar(b)"
                    title="Editar"
                    class="p-2 rounded-lg hover:bg-brand-50 text-brand hover:text-brand-700 transition"
                    @click="router.push(`/admin/beneficios/${b.id}/editar`)"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                  </button>
                  <button
                    v-if="puedeEditar(b)"
                    title="Duplicar"
                    class="p-2 rounded-lg hover:bg-violet-50 text-violet-600 hover:text-violet-700 transition"
                    @click="router.push({ path: '/admin/beneficios/nuevo', query: { from: b.id } })"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                  </button>
                  <button
                    v-if="auth.rol === 'ADMIN'"
                    title="Eliminar"
                    class="p-2 rounded-lg hover:bg-red-50 text-red-500 hover:text-red-700 transition"
                    @click="confirmarEliminar(b)"
                  >
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>
