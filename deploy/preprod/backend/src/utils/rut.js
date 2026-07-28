// RUT chileno: validación de dígito verificador + normalización.
//
// `normalizarRut` valida y normaliza en la misma pasada (devuelve null si es
// inválido) para que el controlador sea una sola línea. Guardar siempre el valor
// normalizado es lo que hace que el @unique de la BD sirva de verdad: si no,
// "12345678-5" y "12.345.678-5" quedarían como dos vecinos distintos.

function calcularDv(cuerpo) {
  let suma = 0;
  let mult = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += parseInt(cuerpo[i], 10) * mult;
    mult = mult === 7 ? 2 : mult + 1;
  }
  const resto = 11 - (suma % 11);
  if (resto === 11) return '0';
  if (resto === 10) return 'K';
  return String(resto);
}

// '12.345.678-k' -> '12345678-K'. Devuelve null si el DV no cuadra o el largo es raro.
function normalizarRut(valor) {
  const limpio = String(valor || '').toUpperCase().replace(/[^0-9K]/g, '');
  if (limpio.length < 8 || limpio.length > 10) return null;

  const cuerpo = limpio.slice(0, -1);
  const dv = limpio.slice(-1);
  if (!/^\d+$/.test(cuerpo)) return null; // la K solo puede ser dígito verificador
  if (calcularDv(cuerpo) !== dv) return null;

  return `${cuerpo}-${dv}`;
}

// Para mostrar en CSV y vistas admin: '12345678-K' -> '12.345.678-K'.
function formatearRut(valor) {
  const norm = normalizarRut(valor);
  if (!norm) return valor || '';
  const [cuerpo, dv] = norm.split('-');
  return `${cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${dv}`;
}

module.exports = { calcularDv, normalizarRut, formatearRut };
