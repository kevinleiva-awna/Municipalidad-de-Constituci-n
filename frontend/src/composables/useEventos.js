import axios from 'axios'

function toFormData(evento, imagen) {
  const fd = new FormData()
  Object.entries(evento).forEach(([k, v]) => {
    if (v === null || v === undefined || v === '') return
    fd.append(k, v instanceof Date ? v.toISOString() : String(v))
  })
  if (imagen instanceof File) fd.append('imagen', imagen)
  return fd
}

// Normaliza los metadatos del teaser de cartelera bloqueada.
//
// Tolerante a propósito: el service worker puede servir una respuesta cacheada por un
// build anterior, y una forma inesperada no debe tumbar la vista. Acepta también la
// variante simple `meses: ['agosto', ...]`.
function normalizarBloqueados(raw) {
  if (!raw) return null

  const meses = (raw.meses || []).map((m, i) => (
    typeof m === 'string'
      ? { clave: `mes-${i}`, etiqueta: m, cantidad: null }
      : {
        clave: m.clave ?? `${m.anio}-${m.mes}` ?? `mes-${i}`,
        etiqueta: m.etiqueta,
        cantidad: m.cantidad ?? null,
      }
  )).filter((m) => m.etiqueta)

  const total = Number(raw.total) || meses.reduce((acc, m) => acc + (m.cantidad || 0), 0)
  if (!total && !meses.length) return null

  return { total, meses, hayMasMeses: Boolean(raw.hayMasMeses) }
}

export function useEventos() {
  async function listar(params = {}) {
    const { data } = await axios.get('/eventos', { params })
    return { ...data, bloqueados: normalizarBloqueados(data.bloqueados) }
  }

  // Devuelve el payload completo: el detalle ahora trae también la inscripción propia
  // del usuario, no solo el evento.
  async function obtener(id) {
    const { data } = await axios.get(`/eventos/${id}`)
    return data
  }

  async function crear(evento, imagen) {
    const { data } = await axios.post('/eventos', toFormData(evento, imagen), {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    return data.evento
  }

  async function actualizar(id, evento, imagen) {
    const { data } = await axios.put(`/eventos/${id}`, toFormData(evento, imagen), {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    return data.evento
  }

  async function eliminar(id) {
    const { data } = await axios.delete(`/eventos/${id}`)
    return data
  }

  // Mapa de butacas de un evento. Exige sesión: el backend responde 401 al anónimo.
  // Nunca trae los nombres de quienes ocupan las butacas, solo su estado.
  async function butacas(id) {
    const { data } = await axios.get(`/eventos/${id}/butacas`)
    return data
  }

  // Recintos culturales. Público, alimenta el <select> del formulario de eventos.
  async function recintos() {
    const { data } = await axios.get('/opciones/recintos')
    return data.recintos || []
  }

  async function descargarCSV() {
    const response = await axios.get('/admin/eventos/exportar', { responseType: 'blob' })
    const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const fecha = new Date().toISOString().slice(0, 10)
    a.href = url
    a.download = `eventos-${fecha}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  return { listar, obtener, crear, actualizar, eliminar, descargarCSV, butacas, recintos }
}
