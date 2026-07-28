import { createApp } from 'vue'
import { createPinia } from 'pinia'
import Toast from 'vue-toastification'
import 'vue-toastification/dist/index.css'
import axios from 'axios'

import App from './App.vue'
import router from './router'
import './style.css'
import { useAuthStore } from './stores/auth.store'

axios.defaults.baseURL = import.meta.env.VITE_API_URL

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)
app.use(Toast, { position: 'top-right', timeout: 3000 })

axios.interceptors.response.use(
  (res) => res,
  (err) => {
    const auth = useAuthStore()
    // Solo se cierra sesión si de verdad había una. Antes esto se disparaba en
    // cualquier 401, incluido el del propio login con credenciales malas, y también
    // expulsaría al visitante anónimo desde endpoints privados.
    if (err.response?.status === 401 && auth.isAuthenticated) {
      const actual = router.currentRoute.value
      auth.logout()
      if (actual.path !== '/login') {
        // Se preserva el destino para poder volver después de reingresar.
        router.push({ path: '/login', query: { redirect: actual.fullPath } })
      }
    }
    return Promise.reject(err)
  }
)

app.mount('#app')

// Re-hidrata el usuario tras montar. Las sesiones abiertas desde antes de la
// migración tienen un `user` en localStorage sin apellido ni RUT; sin esto quedarían
// marcadas como perfil incompleto y sin poder inscribirse a eventos.
// Fire-and-forget: si falla, el interceptor de arriba ya maneja el 401.
const auth = useAuthStore()
if (auth.isAuthenticated) {
  auth.refrescarUsuario().catch(() => {})
}
