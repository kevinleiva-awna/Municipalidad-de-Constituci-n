import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '../stores/auth.store'

const ADMIN = { auth: true, roles: ['ADMIN'],                layout: 'admin' }
const STAFF = { auth: true, roles: ['ADMIN', 'FUNCIONARIO'], layout: 'admin' }
// 'auto' resuelve a AdminLayout para gestores y al layout público para el vecino:
// un ciudadano no debe ver el sidebar oscuro del panel administrativo.
const CUENTA = { auth: true, layout: 'auto' }
// Contenido de vecino que exige sesión pero se ve con el navbar público, incluso
// para un admin (los beneficios son contenido ciudadano).
const PRIVADO = { auth: true }

const routes = [
  { path: '/', component: () => import('../views/public/Home.vue') },

  { path: '/login',    component: () => import('../views/auth/Login.vue'),    meta: { guest: true, bare: true } },
  { path: '/register', component: () => import('../views/auth/Register.vue'), meta: { guest: true, bare: true } },

  { path: '/calendario', component: () => import('../views/public/Calendario.vue') },
  { path: '/eventos/:id', component: () => import('../views/public/DetalleEvento.vue'), props: true },

  { path: '/beneficios',       component: () => import('../views/user/Beneficios.vue'),       meta: PRIVADO },
  { path: '/mi/inscripciones', component: () => import('../views/user/MisInscripciones.vue'), meta: CUENTA },

  { path: '/dashboard',                component: () => import('../views/admin/Dashboard.vue'),         meta: ADMIN },
  { path: '/admin/eventos',            component: () => import('../views/admin/GestionEventos.vue'),    meta: STAFF },
  { path: '/admin/eventos/nuevo',      component: () => import('../views/admin/FormularioEvento.vue'),  meta: STAFF },
  { path: '/admin/eventos/:id/editar', component: () => import('../views/admin/FormularioEvento.vue'),  props: true, meta: STAFF },
  { path: '/admin/eventos/:id/asistentes', component: () => import('../views/admin/AsistentesEvento.vue'), props: true, meta: STAFF },
  { path: '/admin/beneficios',              component: () => import('../views/admin/GestionBeneficios.vue'),   meta: STAFF },
  { path: '/admin/beneficios/nuevo',        component: () => import('../views/admin/FormularioBeneficio.vue'), meta: STAFF },
  { path: '/admin/beneficios/:id/editar',   component: () => import('../views/admin/FormularioBeneficio.vue'), props: true, meta: STAFF },
  { path: '/admin/usuarios',           component: () => import('../views/admin/GestionUsuarios.vue'),   meta: ADMIN },
  { path: '/admin/suscriptores',       component: () => import('../views/admin/Suscriptores.vue'),      meta: ADMIN },

  { path: '/perfil', component: () => import('../views/shared/Perfil.vue'), meta: CUENTA },

  { path: '/:pathMatch(.*)*', component: () => import('../views/shared/NotFound.vue') },
]

function defaultForRole() {
  const auth = useAuthStore()
  if (auth.rol === 'ADMIN') return '/dashboard'
  if (auth.rol === 'FUNCIONARIO') return '/admin/eventos'
  return '/'
}

// Solo se acepta como redirect una ruta interna. Sin esta comprobación,
// ?redirect=//evil.com se interpreta como URL protocol-relative y sale del sitio.
export function destinoSeguro(valor) {
  const v = Array.isArray(valor) ? valor[0] : valor
  if (typeof v !== 'string') return null
  if (!v.startsWith('/') || v.startsWith('//')) return null
  return v
}

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior() { return { top: 0 } },
  routes,
})

router.beforeEach((to) => {
  const auth = useAuthStore()

  // Se arrastra el destino para poder volver tras iniciar sesión o registrarse. Es
  // lo que cierra el flujo "evento bloqueado -> registro -> vuelve al evento".
  if (to.meta.auth && !auth.isAuthenticated) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }

  if (to.meta.roles && !to.meta.roles.includes(auth.rol)) {
    return defaultForRole()
  }

  if (to.meta.guest && auth.isAuthenticated) {
    return destinoSeguro(to.query.redirect) || defaultForRole()
  }
})

export default router
