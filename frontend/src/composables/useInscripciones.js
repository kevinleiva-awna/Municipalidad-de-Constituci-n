import axios from 'axios'

// Wrappers finos sobre la API, sin estado — mismo patrón que useEventos.
// Sin estado a propósito: así no queda caché de un usuario visible para el siguiente
// después de un logout.
export function useInscripciones() {
  async function estado(eventoId) {
    const { data } = await axios.get(`/eventos/${eventoId}/inscripcion`)
    return data
  }

  // `butacas` solo va en los eventos con platea numerada: es un array de
  // `{ butacaId, nombre }`, una entrada por persona del grupo. El backend rechaza
  // mandarlo en un evento sin butacas, así que no se envía si no corresponde.
  async function inscribirse(eventoId, butacas = null) {
    const body = butacas?.length ? { butacas } : undefined
    const { data } = await axios.post(`/eventos/${eventoId}/inscripcion`, body)
    return data
  }

  async function anular(eventoId) {
    const { data } = await axios.delete(`/eventos/${eventoId}/inscripcion`)
    return data
  }

  async function mias(params = {}) {
    const { data } = await axios.get('/mis-inscripciones', { params })
    return data
  }

  async function asistentes(eventoId, params = {}) {
    const { data } = await axios.get(`/eventos/${eventoId}/asistentes`, { params })
    return data
  }

  async function descargarAsistentesCSV(eventoId) {
    const response = await axios.get(`/eventos/${eventoId}/asistentes/exportar`, {
      responseType: 'blob',
    })
    const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const fecha = new Date().toISOString().slice(0, 10)
    a.href = url
    a.download = `asistentes-${eventoId}-${fecha}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  return { estado, inscribirse, anular, mias, asistentes, descargarAsistentesCSV }
}
