<script setup>
// El patrón "icono en cuadrado + título + subtítulo" estaba copiado en Calendario,
// GestionEventos y Suscriptores. Acá además cubre el estado de error, que hoy varias
// vistas no distinguen del estado vacío — el usuario cree que no hay contenido
// cuando en realidad la request falló.
defineProps({
  titulo: { type: String, required: true },
  mensaje: { type: String, default: '' },
  icono: { type: String, default: 'calendario' }, // calendario | busqueda | regalo | usuarios | alerta
  variant: { type: String, default: 'vacio' },    // vacio | error
})
</script>

<template>
  <div class="text-center py-16 px-6">
    <div
      class="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center mb-4"
      :class="variant === 'error' ? 'bg-red-50 text-red-500' : 'bg-slate-100 text-slate-400'"
    >
      <svg class="w-8 h-8" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24" aria-hidden="true">
        <path v-if="variant === 'error' || icono === 'alerta'" stroke-linecap="round" stroke-linejoin="round"
          d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
        <path v-else-if="icono === 'busqueda'" stroke-linecap="round" stroke-linejoin="round"
          d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
        <path v-else-if="icono === 'regalo'" stroke-linecap="round" stroke-linejoin="round"
          d="M21 11.25v8.25a1.5 1.5 0 0 1-1.5 1.5H5.25a1.5 1.5 0 0 1-1.5-1.5v-8.25M12 4.875A2.625 2.625 0 1 0 9.375 7.5H12m0-2.625V7.5m0-2.625A2.625 2.625 0 1 1 14.625 7.5H12m0 0V21m-8.625-9.75h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z" />
        <path v-else-if="icono === 'usuarios'" stroke-linecap="round" stroke-linejoin="round"
          d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
        <path v-else stroke-linecap="round" stroke-linejoin="round"
          d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 0 1 2.25-2.25h13.5A2.25 2.25 0 0 1 21 7.5v11.25m-18 0A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75m-18 0v-7.5A2.25 2.25 0 0 1 5.25 9h13.5A2.25 2.25 0 0 1 21 11.25v7.5" />
      </svg>
    </div>

    <h3 class="font-bold text-slate-900">{{ titulo }}</h3>
    <p v-if="mensaje" class="text-sm text-slate-500 mt-1.5 max-w-md mx-auto">{{ mensaje }}</p>

    <div v-if="$slots.default" class="mt-5 flex flex-wrap items-center justify-center gap-3">
      <slot />
    </div>
  </div>
</template>
