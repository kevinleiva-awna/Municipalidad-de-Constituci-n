// RUT chileno en el cliente: formateo mientras se escribe + validación de dígito
// verificador, para no gastar un round-trip en un error evidente.
//
// El servidor valida y normaliza de nuevo (backend/src/utils/rut.js): esta copia es
// por experiencia de uso, no por seguridad. Si se cambia el algoritmo, hay que
// cambiar las dos.

export function limpiarRut(valor) {
  return String(valor ?? '').replace(/[^0-9kK]/g, '').toUpperCase()
}

export function calcularDv(cuerpo) {
  let suma = 0
  let mult = 2
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += parseInt(cuerpo[i], 10) * mult
    mult = mult === 7 ? 2 : mult + 1
  }
  const resto = 11 - (suma % 11)
  if (resto === 11) return '0'
  if (resto === 10) return 'K'
  return String(resto)
}

// Para mostrar: 123456785 -> 12.345.678-5
export function formatearRut(valor) {
  const limpio = limpiarRut(valor)
  if (limpio.length <= 1) return limpio
  const cuerpo = limpio.slice(0, -1)
  const dv = limpio.slice(-1)
  return `${cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${dv}`
}

// Lo que se envía al backend: 12345678-5, sin puntos.
export function canonicoRut(valor) {
  const limpio = limpiarRut(valor)
  if (limpio.length <= 1) return limpio
  return `${limpio.slice(0, -1)}-${limpio.slice(-1)}`
}

export function validarRut(valor) {
  const limpio = limpiarRut(valor)
  // Mismo rango que el backend: cuerpos de 7 a 9 dígitos + DV.
  if (limpio.length < 8 || limpio.length > 10) return false
  const cuerpo = limpio.slice(0, -1)
  if (!/^\d+$/.test(cuerpo)) return false // la K solo puede ser dígito verificador
  return calcularDv(cuerpo) === limpio.slice(-1)
}
