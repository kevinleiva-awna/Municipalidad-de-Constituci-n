// Fechas en hora de Chile, sin depender del TZ del proceso.
//
// Por qué esto no es un `new Date().getMonth()`: el corte de la cartelera pública
// cae a medianoche del día 1 y el servidor corre en UTC (Railway y cPanel).
// A las 23:30 del 31 de julio en Chile ya son las 03:30 UTC del 1 de agosto, así
// que un cálculo en UTC desbloquearía todo agosto para los visitantes anónimos.
// Chile además alterna UTC-4 (invierno) y UTC-3 (verano), así que hardcodear el
// offset falla la mitad del año.
//
// Se resuelve con Intl (nativo, sin dependencias nuevas; Node >= 18 trae full-ICU).

const TZ = process.env.APP_TIMEZONE || 'America/Santiago';

const MESES_ES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

// Offset de la zona en minutos para un instante dado. Chile: 240 o 180.
function offsetMinutos(instante, tz = TZ) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(instante).reduce((acc, p) => {
    acc[p.type] = p.value;
    return acc;
  }, {});

  // Algunas versiones de ICU devuelven "24" en vez de "00" para medianoche.
  const hora = partes.hour === '24' ? '00' : partes.hour;
  const comoUtc = Date.UTC(
    Number(partes.year), Number(partes.month) - 1, Number(partes.day),
    Number(hora), Number(partes.minute), Number(partes.second),
  );
  return (instante.getTime() - comoUtc) / 60000;
}

// Convierte una hora "de pared" chilena al instante UTC equivalente.
// Doble pasada por si el primer tanteo cae al otro lado de un cambio de hora.
function instanteEnTz(anio, mesIdx, dia, hora = 0, minuto = 0, tz = TZ) {
  const tentativo = Date.UTC(anio, mesIdx, dia, hora, minuto, 0);
  let off = offsetMinutos(new Date(tentativo), tz);
  off = offsetMinutos(new Date(tentativo + off * 60000), tz);
  return new Date(tentativo + off * 60000);
}

// { anio, mes } (mes 1-12) de un instante, leído en hora de Chile.
function mesEnTz(instante, tz = TZ) {
  const local = new Date(instante.getTime() - offsetMinutos(instante, tz) * 60000);
  return { anio: local.getUTCFullYear(), mes: local.getUTCMonth() + 1 };
}

// Rango [inicio, fin) del mes en curso, como instantes UTC.
// No cachear el resultado: el proceso vive semanas y cruzaría el fin de mes
// con el valor viejo. Son ~4 llamadas a Intl, cuesta microsegundos.
function rangoMesActual(ahora = new Date(), tz = TZ) {
  const { anio, mes } = mesEnTz(ahora, tz);
  const mesIdx = mes - 1;
  const finAnio = mesIdx === 11 ? anio + 1 : anio;
  const finMesIdx = (mesIdx + 1) % 12;
  return {
    anio,
    mes,
    inicio: instanteEnTz(anio, mesIdx, 1, 0, 0, tz),
    fin: instanteEnTz(finAnio, finMesIdx, 1, 0, 0, tz),
  };
}

// Medianoche de hoy en Chile. Se usa para vigencias: un beneficio que vence
// "hoy" tiene que seguir válido todo el día.
function inicioDelDiaEnTz(ahora = new Date(), tz = TZ) {
  const local = new Date(ahora.getTime() - offsetMinutos(ahora, tz) * 60000);
  return instanteEnTz(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 0, 0, tz);
}

module.exports = {
  TZ,
  MESES_ES,
  offsetMinutos,
  instanteEnTz,
  mesEnTz,
  rangoMesActual,
  inicioDelDiaEnTz,
};
