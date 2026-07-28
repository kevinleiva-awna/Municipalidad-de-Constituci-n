import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import axios from 'axios'

// El objeto `user` en localStorage cambia de forma entre despliegues (ahora trae
// apellido, rut, sector...). Un JSON corrupto o de una versión vieja no debe impedir
// que la app monte, que es lo que pasaría con un JSON.parse suelto.
function leerUsuarioGuardado() {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null')
  } catch {
    localStorage.removeItem('user')
    return null
  }
}

export const useAuthStore = defineStore('auth', () => {
  const token = ref(localStorage.getItem('token') || null)
  const user  = ref(leerUsuarioGuardado())

  const isAuthenticated = computed(() => !!token.value)
  const rol = computed(() => user.value?.rol || null)

  const nombreCompleto = computed(() => {
    if (!user.value) return ''
    return user.value.nombreCompleto
      || [user.value.nombre, user.value.apellido].filter(Boolean).join(' ')
  })

  // Iniciales para el avatar. La lógica estaba duplicada en Navbar, AdminLayout y
  // Perfil; ahora sale de un solo lugar y usa nombre + apellido.
  const iniciales = computed(() => {
    if (!user.value) return '?'
    const n = (user.value.nombre || '').trim()
    const a = (user.value.apellido || '').trim()
    if (n && a) return (n[0] + a[0]).toUpperCase()
    return (n || user.value.email || '?').slice(0, 2).toUpperCase()
  })

  // Los usuarios creados antes de la migración no tienen apellido ni RUT. Sin ellos
  // no se puede armar el listado de asistentes que pidió la Municipalidad, así que
  // la inscripción a eventos queda bloqueada hasta que completen el perfil.
  const perfilCompleto = computed(() => {
    if (!user.value) return false
    if (typeof user.value.perfilCompleto === 'boolean') return user.value.perfilCompleto
    return Boolean(user.value.apellido && user.value.rut)
  })

  function guardarUsuario(nuevoUser) {
    user.value = nuevoUser
    localStorage.setItem('user', JSON.stringify(nuevoUser))
  }

  function setAuth(newToken, newUser) {
    token.value = newToken
    localStorage.setItem('token', newToken)
    axios.defaults.headers.common['Authorization'] = `Bearer ${newToken}`
    guardarUsuario(newUser)
  }

  async function login(email, password) {
    const { data } = await axios.post('/auth/login', { email, password })
    setAuth(data.token, data.user)
    return data.user
  }

  // Recibe un objeto: el formulario de registro pasó de 3 campos a 8 y una lista de
  // parámetros posicionales se volvía imposible de leer.
  async function register(payload) {
    const { data } = await axios.post('/auth/register', payload)
    setAuth(data.token, data.user)
    return data.user
  }

  async function actualizarPerfil(payload) {
    const { data } = await axios.put('/auth/me', payload)
    guardarUsuario(data.user)
    return data.user
  }

  // Re-hidrata el usuario desde el servidor. Necesario al arrancar: una sesión
  // abierta desde antes de la migración tiene en localStorage un `user` sin
  // apellido/rut, así que `perfilCompleto` daría false y el vecino no entendería por
  // qué no puede inscribirse.
  async function refrescarUsuario() {
    const { data } = await axios.get('/auth/me')
    guardarUsuario(data.user)
    return data.user
  }

  function logout() {
    token.value = null
    user.value  = null
    localStorage.removeItem('token')
    localStorage.removeItem('user')
    delete axios.defaults.headers.common['Authorization']
  }

  if (token.value) {
    axios.defaults.headers.common['Authorization'] = `Bearer ${token.value}`
  }

  return {
    token,
    user,
    isAuthenticated,
    rol,
    nombreCompleto,
    iniciales,
    perfilCompleto,
    setAuth,
    login,
    register,
    actualizarPerfil,
    refrescarUsuario,
    logout,
  }
})
