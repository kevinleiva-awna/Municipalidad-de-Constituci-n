// Generación de archivos .ics. Extraído de DetalleEvento.vue porque
// MisInscripciones.vue necesita lo mismo.

function pad(n) {
  return String(n).padStart(2, '0')
}

function toICSDate(valor) {
  const d = new Date(valor)
  return (
    d.getUTCFullYear().toString()
    + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T'
    + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + 'Z'
  )
}

function icsEscape(texto) {
  return (texto || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

export function construirICS(evento) {
  const inicio = toICSDate(evento.fecha)
  // Sin fechaFin se asumen 2 horas de duración.
  const fin = toICSDate(evento.fechaFin || new Date(new Date(evento.fecha).getTime() + 2 * 60 * 60 * 1000))
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Cultura Constitución//ES',
    'BEGIN:VEVENT',
    `UID:evento-${evento.id}@cultura-constitucion`,
    `DTSTAMP:${toICSDate(new Date())}`,
    `DTSTART:${inicio}`,
    `DTEND:${fin}`,
    `SUMMARY:${icsEscape(evento.titulo)}`,
    `LOCATION:${icsEscape(evento.lugar)}`,
    `DESCRIPTION:${icsEscape(evento.descripcion)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
}

export function descargarICS(evento) {
  if (!evento) return
  const blob = new Blob([construirICS(evento)], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `evento-${evento.id}.ics`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
