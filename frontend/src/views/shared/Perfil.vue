<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import axios from 'axios'
import { useRoute } from 'vue-router'
import { useToast } from 'vue-toastification'
import { useAuthStore } from '../../stores/auth.store'
import MiCuentaTabs from '../../components/MiCuentaTabs.vue'
import CampoTexto from '../../components/CampoTexto.vue'
import { canonicoRut, formatearRut, limpiarRut, validarRut } from '../../utils/rut'
import { canonicoTelefono, formatearTelefono, telefonoValido } from '../../utils/telefono'

const auth = useAuthStore()
const toast = useToast()
const route = useRoute()

const guardandoDatos = ref(false)
const guardandoPassword = ref(false)
const mostrarPasswordActual = ref(false)
const mostrarPasswordNueva = ref(false)
const sectores = ref([])
const errores = reactive({})

const formDatos = reactive({
  nombre: '',
  apellido: '',
  rut: '',
  telefono: '',
  direccion: '',
  sector: '',
})

const formPassword = reactive({
  passwordActual: '',
  passwordNueva: '',
  passwordConfirmacion: '',
})

// El RUT se puede escribir una sola vez. Es lo que permite a los usuarios anteriores
// a la migración poder inscribirse; cambiar uno ya guardado pasa por la Municipalidad,
// para que nadie mute su identidad después de haber usado beneficios.
const rutBloqueado = computed(() => Boolean(auth.user?.rut))

function hidratarForm() {
  const u = auth.user
  if (!u) return
  formDatos.nombre = u.nombre || ''
  formDatos.apellido = u.apellido || ''
  formDatos.rut = u.rut ? formatearRut(u.rut) : ''
  formDatos.telefono = u.telefono ? formatearTelefono(u.telefono) : ''
  formDatos.direccion = u.direccion || ''
  formDatos.sector = u.sector || ''
}

onMounted(async () => {
  hidratarForm()
  // Una sesión abierta desde antes de la migración tiene en localStorage un `user`
  // sin apellido ni RUT. Sin este refresco el vecino vería el banner de perfil
  // incompleto aunque ya los tenga guardados en el servidor.
  auth.refrescarUsuario().catch(() => {})

  try {
    const { data } = await axios.get('/opciones/sectores')
    sectores.value = data.sectores || []
  } catch {
    sectores.value = []
  }
})

watch(() => auth.user, hidratarForm)

// Quien llega desde el botón de inscripción viene por un campo que le falta: se lleva
// el foco ahí en vez de dejarlo buscando en un formulario de seis campos.
const vieneDeInscripcion = computed(() => route.query.motivo === 'inscripcion')

watch(
  () => [vieneDeInscripcion.value, auth.perfilCompleto],
  async ([viene, completo]) => {
    if (!viene || completo) return
    await nextTick()
    const id = !auth.user?.apellido ? 'apellido-perfil' : 'rut-perfil'
    const el = document.getElementById(id)
    if (el) {
      el.focus()
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  },
  { immediate: true },
)

const fechaUnion = computed(() => {
  if (!auth.user?.createdAt) return '—'
  return new Date(auth.user.createdAt).toLocaleDateString('es-CL', {
    day: '2-digit', month: 'long', year: 'numeric',
  })
})

function onRutInput(e) {
  const el = e.target
  const alFinal = el.selectionStart === el.value.length
  formDatos.rut = alFinal ? formatearRut(el.value) : limpiarRut(el.value)
  if (alFinal) nextTick(() => el.setSelectionRange(formDatos.rut.length, formDatos.rut.length))
}

function onTelefonoInput(e) {
  formDatos.telefono = formatearTelefono(e.target.value)
}

// Solo se envían los campos que cambiaron: el backend rechaza un PUT sin cambios y
// también rechaza reescribir un RUT ya fijado.
function cambiosPendientes() {
  const u = auth.user || {}
  const cambios = {}
  if (formDatos.nombre.trim() !== (u.nombre || '')) cambios.nombre = formDatos.nombre.trim()
  if (formDatos.apellido.trim() !== (u.apellido || '')) cambios.apellido = formDatos.apellido.trim()
  if (formDatos.direccion.trim() !== (u.direccion || '')) cambios.direccion = formDatos.direccion.trim()
  if (formDatos.sector !== (u.sector || '')) cambios.sector = formDatos.sector

  const telNuevo = canonicoTelefono(formDatos.telefono)
  if (telNuevo !== (u.telefono || '')) cambios.telefono = telNuevo

  if (!u.rut && formDatos.rut.trim()) cambios.rut = canonicoRut(formDatos.rut)
  return cambios
}

async function guardarDatos() {
  if (guardandoDatos.value) return

  errores.nombre = formDatos.nombre.trim() ? '' : 'El nombre no puede estar vacío'
  errores.apellido = formDatos.apellido.trim() ? '' : 'El apellido no puede estar vacío'
  errores.telefono = telefonoValido(formDatos.telefono) ? '' : 'El teléfono está incompleto'
  errores.rut = (!rutBloqueado.value && formDatos.rut.trim() && !validarRut(formDatos.rut))
    ? 'El RUT no es válido. Revisa el dígito verificador.'
    : ''
  if (Object.values(errores).some(Boolean)) {
    toast.error('Revisa los campos marcados')
    return
  }

  const cambios = cambiosPendientes()
  if (Object.keys(cambios).length === 0) {
    toast.info('No hay cambios para guardar')
    return
  }

  guardandoDatos.value = true
  try {
    await auth.actualizarPerfil(cambios)
    toast.success('Datos actualizados')
  } catch (err) {
    const data = err.response?.data
    if (data?.campo) errores[data.campo] = data.error
    toast.error(data?.error || 'No se pudo actualizar')
  } finally {
    guardandoDatos.value = false
  }
}

async function cambiarPassword() {
  if (guardandoPassword.value) return
  if (formPassword.passwordNueva !== formPassword.passwordConfirmacion) {
    toast.error('Las contraseñas nuevas no coinciden')
    return
  }
  if (formPassword.passwordNueva.length < 6) {
    toast.error('La nueva contraseña debe tener al menos 6 caracteres')
    return
  }
  guardandoPassword.value = true
  try {
    await auth.actualizarPerfil({
      passwordActual: formPassword.passwordActual,
      password: formPassword.passwordNueva,
    })
    toast.success('Contraseña actualizada')
    formPassword.passwordActual = ''
    formPassword.passwordNueva = ''
    formPassword.passwordConfirmacion = ''
  } catch (err) {
    toast.error(err.response?.data?.error || 'No se pudo cambiar la contraseña')
  } finally {
    guardandoPassword.value = false
  }
}

function colorRol(rol) {
  if (rol === 'ADMIN') return 'bg-brand-50 text-brand-700 border-brand-200'
  if (rol === 'FUNCIONARIO') return 'bg-emerald-50 text-emerald-700 border-emerald-200'
  return 'bg-slate-100 text-slate-700 border-slate-200'
}
</script>

<template>
  <section class="max-w-4xl mx-auto p-6 md:p-8 space-y-6">
    <header>
      <p class="text-brand font-semibold uppercase tracking-[0.12em] text-xs mb-1">Cuenta</p>
      <h1 class="text-3xl md:text-4xl font-bold text-slate-900">Mi perfil</h1>
      <p class="text-slate-500 mt-1">Actualiza tu información personal y contraseña.</p>
      <div class="mt-4">
        <MiCuentaTabs />
      </div>
    </header>

    <!-- Perfil incompleto: los usuarios creados antes de la migración no tienen
         apellido ni RUT, y sin ellos no se puede armar el listado de asistentes. -->
    <div
      v-if="!auth.perfilCompleto"
      class="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex items-start gap-4"
      role="status"
    >
      <span class="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center flex-shrink-0">
        <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">
          <path stroke-linecap="round" stroke-linejoin="round"
            d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
        </svg>
      </span>
      <div>
        <h2 class="font-bold text-amber-900">Completa tus datos para inscribirte en eventos</h2>
        <p class="text-sm text-amber-800 mt-1">
          <template v-if="vieneDeInscripcion">
            Para inscribirte necesitamos tu nombre, apellido y RUT: el listado de asistentes que
            usa la Municipalidad en la puerta del evento se arma con esos datos.
          </template>
          <template v-else>
            Te faltan
            <template v-if="!auth.user?.apellido">el apellido</template>
            <template v-if="!auth.user?.apellido && !auth.user?.rut"> y </template>
            <template v-if="!auth.user?.rut">el RUT</template>.
            Son necesarios para el registro de asistentes a los eventos.
          </template>
        </p>
      </div>
    </div>

    <!-- Card con avatar + info -->
    <div class="bg-white rounded-2xl shadow-soft p-6 border border-slate-100">
      <div class="flex flex-col md:flex-row md:items-center gap-5">
        <div class="w-20 h-20 md:w-24 md:h-24 rounded-2xl bg-gradient-to-br from-brand to-brand-700 text-white font-bold text-2xl md:text-3xl flex items-center justify-center shadow-brand flex-shrink-0">
          {{ auth.iniciales }}
        </div>
        <div class="flex-1 min-w-0">
          <h2 class="text-xl font-bold text-slate-900">{{ auth.nombreCompleto || auth.user?.nombre }}</h2>
          <p class="text-slate-500 truncate">{{ auth.user?.email }}</p>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <span :class="colorRol(auth.rol)" class="inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-full border">
              {{ auth.rol }}
            </span>
            <span v-if="auth.user?.sector" class="inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
              {{ auth.user.sector }}
            </span>
            <span class="text-xs text-slate-500">Miembro desde {{ fechaUnion }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Información personal -->
    <div class="bg-white rounded-2xl shadow-soft border border-slate-100">
      <header class="p-6 border-b border-slate-100">
        <h2 class="font-bold text-slate-900">Información personal</h2>
        <p class="text-sm text-slate-500">El correo no se puede modificar — contáctanos si necesitas cambiarlo.</p>
      </header>

      <form @submit.prevent="guardarDatos" class="p-6 space-y-4" novalidate>
        <div class="grid md:grid-cols-2 gap-4">
          <div>
            <label for="nombre-perfil" class="block text-sm font-medium text-slate-700 mb-1.5">
              Nombre <span class="text-red-500" aria-hidden="true">*</span>
            </label>
            <input
              id="nombre-perfil"
              v-model="formDatos.nombre"
              class="input-base"
              :class="{ 'input-error': errores.nombre }"
              :aria-invalid="errores.nombre ? 'true' : undefined"
            />
            <p v-if="errores.nombre" role="alert" class="mt-1.5 text-sm text-red-600">{{ errores.nombre }}</p>
          </div>

          <div>
            <label for="apellido-perfil" class="block text-sm font-medium text-slate-700 mb-1.5">
              Apellido <span class="text-red-500" aria-hidden="true">*</span>
            </label>
            <input
              id="apellido-perfil"
              v-model="formDatos.apellido"
              class="input-base"
              :class="{ 'input-error': errores.apellido }"
              :aria-invalid="errores.apellido ? 'true' : undefined"
            />
            <p v-if="errores.apellido" role="alert" class="mt-1.5 text-sm text-red-600">{{ errores.apellido }}</p>
          </div>
        </div>

        <div class="grid md:grid-cols-2 gap-4">
          <div>
            <label for="rut-perfil" class="block text-sm font-medium text-slate-700 mb-1.5">RUT</label>
            <input
              id="rut-perfil"
              :value="formDatos.rut"
              :disabled="rutBloqueado"
              type="text"
              inputmode="numeric"
              placeholder="12.345.678-9"
              maxlength="12"
              class="input-base"
              :class="{ 'input-error': errores.rut, 'bg-slate-50 text-slate-500 cursor-not-allowed': rutBloqueado }"
              :aria-invalid="errores.rut ? 'true' : undefined"
              @input="onRutInput"
            />
            <p v-if="errores.rut" role="alert" class="mt-1.5 text-sm text-red-600">{{ errores.rut }}</p>
            <p v-else-if="rutBloqueado" class="mt-1.5 text-xs text-slate-500">
              El RUT no se puede modificar una vez guardado. Contáctanos si hay un error.
            </p>
            <p v-else class="mt-1.5 text-xs text-slate-500">
              Necesario para inscribirte en eventos y usar los beneficios.
            </p>
          </div>

          <div>
            <label for="telefono-perfil" class="block text-sm font-medium text-slate-700 mb-1.5">
              Teléfono <span class="text-slate-400 font-normal">(opcional)</span>
            </label>
            <input
              id="telefono-perfil"
              :value="formDatos.telefono"
              type="tel"
              inputmode="numeric"
              placeholder="+56 9 1234 5678"
              class="input-base"
              :class="{ 'input-error': errores.telefono }"
              :aria-invalid="errores.telefono ? 'true' : undefined"
              @input="onTelefonoInput"
            />
            <p v-if="errores.telefono" role="alert" class="mt-1.5 text-sm text-red-600">{{ errores.telefono }}</p>
          </div>
        </div>

        <div class="grid md:grid-cols-2 gap-4">
          <CampoTexto
            v-model="formDatos.direccion" label="Dirección"
            autocomplete="street-address" placeholder="Calle y número"
            :error="errores.direccion"
          />
          <CampoTexto
            v-model="formDatos.sector" label="Sector o localidad"
            :opciones="sectores.length ? sectores : null"
            texto-vacio="Selecciona tu sector"
            placeholder="Población, villa o localidad"
            :error="errores.sector"
          />
        </div>

        <label class="block">
          <span class="text-sm font-medium text-slate-700 mb-1.5 block">Correo electrónico</span>
          <input
            :value="auth.user?.email"
            disabled
            class="input-base bg-slate-50 text-slate-500 cursor-not-allowed"
          />
        </label>

        <div class="flex justify-end pt-2">
          <button
            type="submit"
            :disabled="guardandoDatos"
            class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand text-white font-semibold hover:bg-brand-600 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 transition shadow-brand"
          >
            <svg v-if="guardandoDatos" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
            </svg>
            {{ guardandoDatos ? 'Guardando…' : 'Guardar cambios' }}
          </button>
        </div>
      </form>
    </div>

    <!-- Cambiar contraseña -->
    <div class="bg-white rounded-2xl shadow-soft border border-slate-100">
      <header class="p-6 border-b border-slate-100">
        <h2 class="font-bold text-slate-900">Cambiar contraseña</h2>
        <p class="text-sm text-slate-500">Por seguridad, ingresa tu contraseña actual antes de cambiarla.</p>
      </header>

      <form @submit.prevent="cambiarPassword" class="p-6 space-y-4">
        <label class="block">
          <span class="text-sm font-medium text-slate-700 mb-1.5 block">Contraseña actual</span>
          <div class="relative">
            <input
              v-model="formPassword.passwordActual"
              :type="mostrarPasswordActual ? 'text' : 'password'"
              required
              autocomplete="current-password"
              class="w-full rounded-xl border border-slate-200 px-3.5 pr-11 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition"
            />
            <button
              type="button"
              @click="mostrarPasswordActual = !mostrarPasswordActual"
              class="absolute inset-y-0 right-3 flex items-center text-slate-400 hover:text-slate-700 transition"
              tabindex="-1"
            >
              <svg v-if="!mostrarPasswordActual" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
              </svg>
              <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" />
              </svg>
            </button>
          </div>
        </label>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label class="block">
            <span class="text-sm font-medium text-slate-700 mb-1.5 block">Nueva contraseña</span>
            <div class="relative">
              <input
                v-model="formPassword.passwordNueva"
                :type="mostrarPasswordNueva ? 'text' : 'password'"
                required
                minlength="6"
                autocomplete="new-password"
                class="w-full rounded-xl border border-slate-200 px-3.5 pr-11 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition"
              />
              <button
                type="button"
                @click="mostrarPasswordNueva = !mostrarPasswordNueva"
                class="absolute inset-y-0 right-3 flex items-center text-slate-400 hover:text-slate-700 transition"
                tabindex="-1"
              >
                <svg v-if="!mostrarPasswordNueva" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
                <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" />
                </svg>
              </button>
            </div>
            <span class="text-xs text-slate-400 mt-1.5 block">Mínimo 6 caracteres</span>
          </label>

          <label class="block">
            <span class="text-sm font-medium text-slate-700 mb-1.5 block">Confirmar nueva contraseña</span>
            <input
              v-model="formPassword.passwordConfirmacion"
              :type="mostrarPasswordNueva ? 'text' : 'password'"
              required
              minlength="6"
              autocomplete="new-password"
              class="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none transition"
            />
          </label>
        </div>

        <div class="flex justify-end pt-2">
          <button
            type="submit"
            :disabled="guardandoPassword"
            class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white font-semibold hover:bg-slate-800 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-60 transition"
          >
            <svg v-if="guardandoPassword" class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
            </svg>
            {{ guardandoPassword ? 'Actualizando…' : 'Cambiar contraseña' }}
          </button>
        </div>
      </form>
    </div>
  </section>
</template>
