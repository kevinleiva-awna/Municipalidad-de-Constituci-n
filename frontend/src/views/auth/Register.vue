<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import axios from 'axios'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import { useAuthStore } from '../../stores/auth.store'
import { destinoSeguro } from '../../router'
import CampoTexto from '../../components/CampoTexto.vue'
import { canonicoRut, formatearRut, limpiarRut, validarRut } from '../../utils/rut'
import { canonicoTelefono, formatearTelefono, telefonoValido } from '../../utils/telefono'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const toast = useToast()

const form = reactive({
  nombre: '',
  apellido: '',
  rut: '',
  email: '',
  telefono: '',
  direccion: '',
  sector: '',
  password: '',
  confirmacion: '',
})

const errores = reactive({})
const mostrarPassword = ref(false)
const loading = ref(false)
const sectores = ref([])

// Los sectores vienen del backend (GET /api/opciones/sectores) para no mantener una
// copia de la lista en el cliente que se desincronice. Es público, no necesita sesión.
onMounted(async () => {
  try {
    const { data } = await axios.get('/opciones/sectores')
    sectores.value = data.sectores || []
  } catch {
    // Si falla, el campo queda como texto libre; el backend valida de todas formas.
    sectores.value = []
  }
})

// Formateo del RUT mientras se escribe, sin romper el cursor: solo se reformatea si el
// caret está al final. Si el vecino edita al medio, se sanea nada más.
function onRutInput(e) {
  const el = e.target
  const alFinal = el.selectionStart === el.value.length
  form.rut = alFinal ? formatearRut(el.value) : limpiarRut(el.value)
  if (alFinal) {
    nextTick(() => el.setSelectionRange(form.rut.length, form.rut.length))
  }
}

function onTelefonoInput(e) {
  form.telefono = formatearTelefono(e.target.value)
}

// Se valida en blur y en submit, no en cada tecla: validar mientras se escribe es
// puro ruido ("RUT inválido" apenas teclea el primer dígito).
function validarCampo(campo) {
  if (campo === 'rut') {
    errores.rut = form.rut && !validarRut(form.rut) ? 'El RUT no es válido. Revisa el dígito verificador.' : ''
  }
  if (campo === 'telefono') {
    errores.telefono = form.telefono && !telefonoValido(form.telefono) ? 'El teléfono está incompleto' : ''
  }
  if (campo === 'confirmacion') {
    errores.confirmacion = form.confirmacion && form.password !== form.confirmacion ? 'Las contraseñas no coinciden' : ''
  }
}

const ORDEN_CAMPOS = ['nombre', 'apellido', 'rut', 'email', 'telefono', 'direccion', 'sector', 'password', 'confirmacion']

function validarTodo() {
  errores.nombre = form.nombre.trim() ? '' : 'Ingresa tu nombre'
  errores.apellido = form.apellido.trim() ? '' : 'Ingresa tu apellido'
  errores.rut = validarRut(form.rut) ? '' : 'El RUT no es válido. Revisa el dígito verificador.'
  errores.email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) ? '' : 'Ingresa un correo válido'
  errores.telefono = telefonoValido(form.telefono) ? '' : 'El teléfono está incompleto'
  errores.password = form.password.length >= 6 ? '' : 'Mínimo 6 caracteres'
  errores.confirmacion = form.password === form.confirmacion ? '' : 'Las contraseñas no coinciden'
  return !ORDEN_CAMPOS.some((c) => errores[c])
}

function enfocarPrimerError() {
  const primero = ORDEN_CAMPOS.find((c) => errores[c])
  if (!primero) return
  // El formulario tiene 8 campos: sin esto el vecino hace submit en móvil y el error
  // queda 400px más arriba, fuera de la pantalla.
  const el = document.querySelector(`[aria-invalid="true"]`)
  if (el) {
    el.focus()
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
}

async function submit() {
  if (loading.value) return

  if (!validarTodo()) {
    toast.error('Revisa los campos marcados')
    await nextTick()
    enfocarPrimerError()
    return
  }

  loading.value = true
  try {
    await auth.register({
      nombre: form.nombre.trim(),
      apellido: form.apellido.trim(),
      email: form.email.trim(),
      password: form.password,
      rut: canonicoRut(form.rut),
      telefono: canonicoTelefono(form.telefono),
      direccion: form.direccion.trim(),
      sector: form.sector,
    })
    toast.success('¡Cuenta creada! Ya tienes acceso a la cartelera completa.')
    // Vuelve a donde estaba: es lo que cierra el flujo
    // "evento bloqueado -> registro -> vuelve al evento".
    router.push(destinoSeguro(route.query.redirect) || '/')
  } catch (err) {
    const data = err.response?.data
    // El backend indica qué campo falló. Con 8 campos, un toast genérico obliga al
    // vecino a adivinar cuál corregir.
    if (data?.campo) {
      errores[data.campo] = data.error
      await nextTick()
      enfocarPrimerError()
    }
    toast.error(data?.error || 'No se pudo crear la cuenta')
  } finally {
    loading.value = false
  }
}

const motivoRedirect = computed(() => {
  const r = destinoSeguro(route.query.redirect)
  if (!r) return ''
  if (r.startsWith('/eventos/')) return 'Crea tu cuenta para ver este evento e inscribirte.'
  if (r.startsWith('/beneficios')) return 'Crea tu cuenta para ver los beneficios con comercios locales.'
  return 'Crea tu cuenta para continuar.'
})
</script>

<template>
  <div class="min-h-screen grid lg:grid-cols-2">
    <!-- Lado izquierdo: formulario -->
    <div class="flex items-center justify-center px-6 py-10">
      <div class="w-full max-w-xl animate-fade-in">
        <RouterLink to="/" class="inline-flex items-center gap-3 mb-8 group">
          <div class="w-11 h-11 rounded-xl bg-brand/10 group-hover:bg-brand/15 transition flex items-center justify-center">
            <svg class="w-6 h-6 text-brand" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
          </div>
          <div>
            <p class="text-[11px] uppercase tracking-wider text-slate-500">Municipalidad de Constitución</p>
            <p class="font-bold text-slate-900">Cultura Constitución</p>
          </div>
        </RouterLink>

        <h1 class="text-3xl md:text-4xl font-bold text-slate-900 mb-1">Crea tu cuenta</h1>
        <p class="text-slate-500 mb-6">
          {{ motivoRedirect || 'Regístrate para acceder a la cartelera completa, inscribirte en eventos y usar los beneficios para vecinos.' }}
        </p>

        <form @submit.prevent="submit" novalidate>
          <!-- Datos personales -->
          <section class="space-y-4">
            <h2 class="text-xs font-semibold text-brand uppercase tracking-[0.12em]">Datos personales</h2>
            <div class="grid md:grid-cols-2 gap-4">
              <CampoTexto
                v-model="form.nombre" label="Nombre" required autocomplete="given-name"
                placeholder="Juan" :error="errores.nombre"
              />
              <CampoTexto
                v-model="form.apellido" label="Apellido" required autocomplete="family-name"
                placeholder="Pérez Soto" :error="errores.apellido"
              />
            </div>

            <div>
              <label for="rut" class="block text-sm font-medium text-slate-700 mb-1.5">
                RUT <span class="text-red-500" aria-hidden="true">*</span>
              </label>
              <input
                id="rut"
                :value="form.rut"
                type="text"
                inputmode="numeric"
                autocomplete="off"
                placeholder="12.345.678-9"
                maxlength="12"
                class="input-base"
                :class="{ 'input-error': errores.rut }"
                :aria-invalid="errores.rut ? 'true' : undefined"
                :aria-describedby="errores.rut ? 'rut-error' : 'rut-hint'"
                @input="onRutInput"
                @blur="validarCampo('rut')"
              />
              <p v-if="errores.rut" id="rut-error" role="alert" class="mt-1.5 text-sm text-red-600">{{ errores.rut }}</p>
              <p v-else id="rut-hint" class="mt-1.5 text-xs text-slate-500">
                Lo necesitamos para el registro de asistentes y para que puedas usar los beneficios en el comercio.
              </p>
            </div>
          </section>

          <!-- Contacto -->
          <section class="space-y-4 mt-6 pt-6 border-t border-slate-100">
            <h2 class="text-xs font-semibold text-brand uppercase tracking-[0.12em]">Contacto</h2>
            <div class="grid md:grid-cols-2 gap-4">
              <CampoTexto
                v-model="form.email" label="Correo electrónico" type="email" required
                autocomplete="email" placeholder="tu@email.com" :error="errores.email"
              />
              <div>
                <label for="telefono" class="block text-sm font-medium text-slate-700 mb-1.5">
                  Teléfono <span class="text-slate-400 font-normal">(opcional)</span>
                </label>
                <input
                  id="telefono"
                  :value="form.telefono"
                  type="tel"
                  inputmode="numeric"
                  autocomplete="tel"
                  placeholder="+56 9 1234 5678"
                  class="input-base"
                  :class="{ 'input-error': errores.telefono }"
                  :aria-invalid="errores.telefono ? 'true' : undefined"
                  :aria-describedby="errores.telefono ? 'telefono-error' : undefined"
                  @input="onTelefonoInput"
                  @blur="validarCampo('telefono')"
                />
                <p v-if="errores.telefono" id="telefono-error" role="alert" class="mt-1.5 text-sm text-red-600">
                  {{ errores.telefono }}
                </p>
              </div>
            </div>

            <div class="grid md:grid-cols-2 gap-4">
              <CampoTexto
                v-model="form.direccion" label="Dirección" autocomplete="street-address"
                placeholder="Calle y número" :error="errores.direccion"
              />
              <CampoTexto
                v-model="form.sector" label="Sector o localidad"
                :opciones="sectores.length ? sectores : null"
                texto-vacio="Selecciona tu sector"
                placeholder="Población, villa o localidad"
                :error="errores.sector"
                hint="Nos ayuda a llevar actividades a todos los sectores de la comuna."
              />
            </div>
          </section>

          <!-- Seguridad -->
          <section class="space-y-4 mt-6 pt-6 border-t border-slate-100">
            <h2 class="text-xs font-semibold text-brand uppercase tracking-[0.12em]">Seguridad</h2>
            <div class="grid md:grid-cols-2 gap-4">
              <CampoTexto
                v-model="form.password"
                :type="mostrarPassword ? 'text' : 'password'"
                label="Contraseña" required autocomplete="new-password"
                placeholder="Mínimo 6 caracteres" :error="errores.password"
              >
                <template #sufijo>
                  <button
                    type="button"
                    class="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
                    :aria-label="mostrarPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'"
                    @click="mostrarPassword = !mostrarPassword"
                  >
                    <svg v-if="!mostrarPassword" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                    <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" />
                    </svg>
                  </button>
                </template>
              </CampoTexto>

              <CampoTexto
                v-model="form.confirmacion"
                :type="mostrarPassword ? 'text' : 'password'"
                label="Repite la contraseña" required autocomplete="new-password"
                placeholder="Repite la contraseña" :error="errores.confirmacion"
                @blur="validarCampo('confirmacion')"
              />
            </div>
          </section>

          <!-- En móvil el botón queda fijo: con 8 campos, un submit al fondo de un
               formulario largo se pierde de vista. -->
          <div class="sticky bottom-0 -mx-6 px-6 py-4 mt-6 bg-white/95 backdrop-blur-sm border-t border-slate-100 md:static md:mx-0 md:px-0 md:bg-transparent md:border-0 md:backdrop-blur-none">
            <button
              type="submit"
              :disabled="loading"
              class="w-full rounded-xl bg-brand text-white py-3 font-semibold hover:bg-brand-600 active:scale-[0.99] disabled:opacity-60 transition shadow-lg shadow-brand/20 focus-visible:ring-4 focus-visible:ring-brand/20 focus-visible:outline-none"
            >
              <span v-if="loading" class="inline-flex items-center gap-2">
                <svg class="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
                  <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                  <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                Creando cuenta…
              </span>
              <span v-else>Crear cuenta</span>
            </button>

            <p class="text-sm text-center text-slate-500 mt-3">
              ¿Ya tienes cuenta?
              <RouterLink
                :to="{ path: '/login', query: route.query.redirect ? { redirect: route.query.redirect } : {} }"
                class="font-semibold text-brand hover:underline"
              >Inicia sesión</RouterLink>
            </p>
          </div>
        </form>
      </div>
    </div>

    <!-- Lado derecho: hero decorativo -->
    <div class="hidden lg:block relative overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-brand-500">
      <div class="absolute inset-0 opacity-20 pointer-events-none"
        style="background-image: radial-gradient(circle at 20% 80%, white 0, transparent 35%), radial-gradient(circle at 80% 20%, white 0, transparent 40%);">
      </div>
      <div class="absolute inset-0 opacity-10 pointer-events-none"
        style="background-image: linear-gradient(45deg, white 12%, transparent 12.5%, transparent 87%, white 87.5%, white), linear-gradient(135deg, white 12%, transparent 12.5%, transparent 87%, white 87.5%, white); background-size: 60px 60px;">
      </div>

      <div class="relative h-full flex flex-col justify-center px-14 py-16 text-white">
        <span class="inline-flex items-center gap-2 bg-white/15 backdrop-blur-sm text-white text-sm font-medium px-4 py-1.5 rounded-full mb-8 self-start">
          <span class="w-2 h-2 bg-green-400 rounded-full animate-pulse"></span>
          Registro gratuito
        </span>

        <h2 class="text-4xl xl:text-5xl font-bold leading-tight mb-4">
          Ser vecino inscrito<br />
          tiene sus ventajas.
        </h2>

        <p class="text-white/85 text-lg max-w-md mb-10">
          Sin cuenta solo se ve la cartelera del mes en curso. Al registrarte accedes a todo lo que viene.
        </p>

        <ul class="space-y-3 text-white/90">
          <li class="flex items-center gap-3">
            <span class="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center flex-shrink-0">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
              </svg>
            </span>
            <span>Cartelera completa de todos los meses</span>
          </li>
          <li class="flex items-center gap-3">
            <span class="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center flex-shrink-0">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
              </svg>
            </span>
            <span>Inscripción a eventos con cupo limitado</span>
          </li>
          <li class="flex items-center gap-3">
            <span class="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center flex-shrink-0">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
              </svg>
            </span>
            <span>Beneficios y descuentos con comercios locales</span>
          </li>
        </ul>
      </div>
    </div>
  </div>
</template>

<style scoped>
.animate-fade-in {
  animation: fadeIn 400ms ease both;
}
@keyframes fadeIn {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}
</style>
