// Teléfono chileno: se guarda canónico (+569XXXXXXXX) y se muestra espaciado.

export function limpiarTelefono(valor) {
  return String(valor ?? '').replace(/\D/g, '')
}

// Devuelve los 8-9 dígitos nacionales, descartando el 56 del país si viene.
function digitosNacionales(valor) {
  let d = limpiarTelefono(valor)
  if (d.startsWith('56')) d = d.slice(2)
  return d
}

// '912345678' -> '+56 9 1234 5678'
export function formatearTelefono(valor) {
  const d = digitosNacionales(valor)
  if (!d) return ''
  if (d.length <= 1) return `+56 ${d}`
  const resto = d.slice(1)
  const partes = [d[0]]
  if (resto.length <= 4) partes.push(resto)
  else partes.push(resto.slice(0, 4), resto.slice(4, 8))
  return `+56 ${partes.filter(Boolean).join(' ')}`
}

export function canonicoTelefono(valor) {
  const d = digitosNacionales(valor)
  return d ? `+56${d}` : ''
}

// Móviles chilenos: 9 dígitos empezando en 9. Se aceptan también fijos de 8-9
// dígitos para no rechazar a vecinos sin celular. El campo es opcional.
export function telefonoValido(valor) {
  const d = digitosNacionales(valor)
  return d.length === 0 || (d.length >= 8 && d.length <= 9)
}
