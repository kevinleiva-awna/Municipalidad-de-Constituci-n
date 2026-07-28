import axios from 'axios'

function toFormData(beneficio, imagen) {
  const fd = new FormData()
  Object.entries(beneficio).forEach(([k, v]) => {
    if (v === null || v === undefined || v === '') return
    fd.append(k, v instanceof Date ? v.toISOString() : String(v))
  })
  if (imagen instanceof File) fd.append('imagen', imagen)
  return fd
}

export function useBeneficios() {
  async function listar(params = {}) {
    const { data } = await axios.get('/beneficios', { params })
    return data
  }

  async function obtener(id) {
    const { data } = await axios.get(`/beneficios/${id}`)
    return data.beneficio
  }

  async function crear(beneficio, imagen) {
    const { data } = await axios.post('/beneficios', toFormData(beneficio, imagen), {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    return data.beneficio
  }

  async function actualizar(id, beneficio, imagen) {
    const { data } = await axios.put(`/beneficios/${id}`, toFormData(beneficio, imagen), {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    return data.beneficio
  }

  async function eliminar(id) {
    await axios.delete(`/beneficios/${id}`)
  }

  // Único endpoint público: cifras agregadas para el gancho del Home. No devuelve
  // títulos ni nombres de comercio, así que se puede llamar sin sesión.
  async function resumenPublico() {
    const { data } = await axios.get('/beneficios/resumen')
    return data
  }

  return { listar, obtener, crear, actualizar, eliminar, resumenPublico }
}
