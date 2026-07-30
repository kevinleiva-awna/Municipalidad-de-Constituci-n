<script setup>
import { computed } from 'vue'

// Mapa de butacas del teatro, con el plano dibujado como el Excel de la Dirección de
// Cultura: fila del fondo arriba, escenario abajo, tres bloques separados por dos
// pasillos y la numeración decreciendo de izquierda a derecha.
//
// El componente no consulta la API ni guarda estado propio: recibe las filas y la
// selección, y emite los cambios. Así la vista que lo usa es la única dueña del
// flujo de reserva.
//
// Accesibilidad: el estado NUNCA se comunica solo por color. Cada butaca lleva
// `aria-label` con su etiqueta y su estado en palabras, las ocupadas van con
// `disabled` + `aria-disabled`, las seleccionadas con `aria-pressed`, y la zona de
// movilidad reducida se marca además con un borde distinto y aparece en la leyenda.
const props = defineProps({
  filas: { type: Array, required: true },
  // ids de butaca seleccionados, en el orden en que se eligieron
  seleccion: { type: Array, default: () => [] },
  maxButacas: { type: Number, default: 4 },
  deshabilitado: { type: Boolean, default: false },
})

const emit = defineEmits(['toggle'])

const seleccionSet = computed(() => new Set(props.seleccion))
const tope = computed(() => Math.max(1, props.maxButacas))
const alTope = computed(() => props.seleccion.length >= tope.value)

// Las butacas de una fila agrupadas por bloque, para poder dibujar los pasillos.
// Se respeta el orden que ya trae el backend (izquierda -> derecha).
const BLOQUES = ['IZQUIERDA', 'CENTRO', 'DERECHA']

function bloquesDeFila(fila) {
  return BLOQUES.map((bloque) => ({
    bloque,
    butacas: fila.butacas.filter((b) => b.bloque === bloque),
  }))
}

// El bloque central es el más ancho (15 butacas) y está en todas las filas, así que
// fija el ancho de la grilla. Los laterales se angostan en A, B y C, y hay que
// alinearlos a la derecha (izquierdo) y a la izquierda (derecho) para que la platea
// se vea en abanico como en el plano y no descuadrada.
const maxIzquierda = computed(() => Math.max(
  0,
  ...props.filas.map((f) => f.butacas.filter((b) => b.bloque === 'IZQUIERDA').length),
))
const maxDerecha = computed(() => Math.max(
  0,
  ...props.filas.map((f) => f.butacas.filter((b) => b.bloque === 'DERECHA').length),
))

function estadoDe(butaca) {
  if (seleccionSet.value.has(butaca.id)) return 'SELECCIONADA'
  return butaca.estado
}

function seleccionable(butaca) {
  if (props.deshabilitado) return false
  const estado = estadoDe(butaca)
  if (estado === 'OCUPADA' || estado === 'INACTIVA' || estado === 'MIA') return false
  // Al tope solo se permite deseleccionar.
  if (estado === 'LIBRE' && alTope.value) return false
  return true
}

const ETIQUETA_ESTADO = {
  LIBRE: 'disponible',
  SELECCIONADA: 'seleccionada por ti',
  OCUPADA: 'ocupada',
  MIA: 'ya reservada por ti',
  INACTIVA: 'no disponible',
}

function ariaLabel(butaca) {
  const partes = [`Butaca ${butaca.etiqueta}`, ETIQUETA_ESTADO[estadoDe(butaca)]]
  if (butaca.tipo === 'MOVILIDAD_REDUCIDA') partes.push('espacio para movilidad reducida')
  if (estadoDe(butaca) === 'LIBRE' && alTope.value) {
    partes.push(`ya elegiste el máximo de ${tope.value}`)
  }
  return partes.join(', ')
}

function clasesDe(butaca) {
  const base = 'relative flex items-center justify-center rounded-[4px] text-[9px] font-semibold '
    + 'transition-all select-none focus-visible:outline-none focus-visible:ring-2 '
    + 'focus-visible:ring-brand focus-visible:ring-offset-1 focus-visible:z-10'

  const porEstado = {
    LIBRE: seleccionable(butaca)
      ? 'bg-white border border-slate-300 text-slate-500 hover:border-brand hover:bg-brand-50 hover:text-brand cursor-pointer'
      : 'bg-white border border-slate-200 text-slate-300 cursor-not-allowed',
    SELECCIONADA: 'bg-brand border border-brand text-white shadow-brand cursor-pointer scale-105',
    MIA: 'bg-emerald-500 border border-emerald-600 text-white cursor-default',
    OCUPADA: 'bg-slate-300 border border-slate-400 text-slate-500 cursor-not-allowed',
    INACTIVA: 'bg-slate-100 border border-dashed border-slate-300 text-slate-300 cursor-not-allowed',
  }[estadoDe(butaca)]

  // Anillo extra en la zona de movilidad reducida: la distingue sin depender del
  // color de fondo, que ya está usado para el estado.
  const accesible = butaca.tipo === 'MOVILIDAD_REDUCIDA'
    ? ' ring-1 ring-amber-400 ring-offset-1'
    : ''

  return base + porEstado + accesible
}

function onClick(butaca) {
  if (!seleccionable(butaca)) return
  emit('toggle', butaca)
}
</script>

<template>
  <div class="space-y-4">
    <!-- Leyenda. Va ARRIBA del plano a propósito: hay que poder interpretar los
         colores antes de empezar a hacer clic. -->
    <ul class="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-600">
      <li class="flex items-center gap-1.5">
        <span class="w-4 h-4 rounded-[4px] bg-white border border-slate-300" aria-hidden="true"></span>
        Disponible
      </li>
      <li class="flex items-center gap-1.5">
        <span class="w-4 h-4 rounded-[4px] bg-brand border border-brand" aria-hidden="true"></span>
        Tu selección
      </li>
      <li class="flex items-center gap-1.5">
        <span class="w-4 h-4 rounded-[4px] bg-emerald-500 border border-emerald-600" aria-hidden="true"></span>
        Ya reservada por ti
      </li>
      <li class="flex items-center gap-1.5">
        <span class="w-4 h-4 rounded-[4px] bg-slate-300 border border-slate-400" aria-hidden="true"></span>
        Ocupada
      </li>
      <li class="flex items-center gap-1.5">
        <span class="w-4 h-4 rounded-[4px] bg-white border border-slate-300 ring-1 ring-amber-400" aria-hidden="true"></span>
        Movilidad reducida
      </li>
    </ul>

    <!-- El plano se desborda en pantallas angostas: scroll horizontal propio, nunca
         del body.

         `min-w-max` y no un ancho fijo: la fila más ancha son 27 butacas más dos
         pasillos y dos rótulos (~680px), y con un `min-w-[Npx]` menor que eso los
         hijos flex se comprimen en vez de desbordar, así que no aparece la barra de
         scroll y el plano se ve apretado y recortado. Con `min-w-max` el contenedor
         se dimensiona al contenido y el overflow sí tiene algo que desplazar. -->
    <div class="overflow-x-auto -mx-2 px-2 pb-2">
      <!-- `w-max` (width: max-content), NO `min-w-max`. Con min-width los hijos de
           bloque se siguen estirando al ancho de la tarjeta, y entonces la barra de
           accesos —que usa justify-between— separaba "Acceso 1" y "Acceso 2" mucho
           más allá de los extremos de la platea. Con `w-max` el contenedor mide
           exactamente lo que la fila más ancha (~706px) y todo queda alineado al
           plano.

           `lg:mx-auto` y no `mx-auto` a secas: centrar un hijo más ancho que el
           contenedor con scroll recorta el lado izquierdo. A partir de lg el plano
           entra completo, así que ahí centrar es seguro. -->
      <div class="w-max lg:mx-auto space-y-3">
        <!-- Accesos, como en el plano del teatro -->
        <div class="flex justify-between text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
          <span class="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200">Acceso 1</span>
          <span class="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200">Acceso 2</span>
        </div>

        <div class="space-y-1">
          <div
            v-for="fila in filas"
            :key="fila.fila"
            class="flex items-center gap-1.5"
          >
            <!-- Rótulo de fila a ambos lados, como en el plano impreso: en una
                 platea de 27 butacas, buscar la fila desde el extremo derecho sin
                 rótulo es incómodo. -->
            <span class="w-5 shrink-0 text-center text-[10px] font-bold text-slate-400" aria-hidden="true">
              {{ fila.fila }}
            </span>

            <div class="flex items-center gap-2 justify-center">
              <template v-for="(grupo, i) in bloquesDeFila(fila)" :key="grupo.bloque">
                <!-- Pasillos: los separadores van ENTRE los bloques -->
                <span v-if="i > 0" class="w-4 shrink-0" aria-hidden="true"></span>

                <div
                  class="flex gap-1 shrink-0"
                  :class="{
                    'justify-end': grupo.bloque === 'IZQUIERDA',
                    'justify-start': grupo.bloque === 'DERECHA',
                  }"
                  :style="grupo.bloque === 'IZQUIERDA' ? { minWidth: `${maxIzquierda * 22}px` }
                    : grupo.bloque === 'DERECHA' ? { minWidth: `${maxDerecha * 22}px` } : null"
                >
                  <button
                    v-for="butaca in grupo.butacas"
                    :key="butaca.id"
                    type="button"
                    class="w-[18px] h-[18px] shrink-0"
                    :class="clasesDe(butaca)"
                    :disabled="!seleccionable(butaca) && estadoDe(butaca) !== 'SELECCIONADA'"
                    :aria-disabled="!seleccionable(butaca)"
                    :aria-pressed="estadoDe(butaca) === 'SELECCIONADA'"
                    :aria-label="ariaLabel(butaca)"
                    :title="ariaLabel(butaca)"
                    @click="onClick(butaca)"
                  >
                    <span aria-hidden="true">{{ butaca.numero }}</span>
                  </button>
                </div>
              </template>
            </div>

            <span class="w-5 shrink-0 text-center text-[10px] font-bold text-slate-400" aria-hidden="true">
              {{ fila.fila }}
            </span>
          </div>
        </div>

        <!-- Escenario. Abajo, como en el plano: la fila A es la más cercana. -->
        <div class="pt-2">
          <div class="rounded-lg bg-slate-800 text-white text-center py-2 text-xs font-bold tracking-[0.3em]">
            ESCENARIO
          </div>
        </div>
      </div>
    </div>

    <p v-if="alTope" class="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
      Ya elegiste el máximo de {{ tope }} {{ tope === 1 ? 'butaca' : 'butacas' }} para este evento.
      Quita una si quieres cambiarla.
    </p>
  </div>
</template>
