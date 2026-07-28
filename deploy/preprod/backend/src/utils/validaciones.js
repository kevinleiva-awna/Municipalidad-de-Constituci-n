// Validaciones y saneamiento compartidos por los controladores.

function emailValido(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Todo email se guarda y se busca normalizado. Antes register/login usaban el
// valor crudo mientras newsletter sí normalizaba, así que "Juan@x.cl" y
// "juan@x.cl" podían coexistir como cuentas distintas.
function normalizarEmail(email) {
  return String(email || '').trim().toLowerCase();
}

// undefined = "el campo no vino, no tocar"; null = "vino vacío, limpiar".
function textoOpcional(valor, max = 255) {
  if (valor === undefined || valor === null) return undefined;
  const s = String(valor).trim();
  return s === '' ? null : s.slice(0, max);
}

// Excel y LibreOffice interpretan como fórmula toda celda que empiece con
// = + - @ o un control. Ahora que nombre/direccion/sector los escribe el vecino,
// estos CSV llevan input no confiable que el municipio abre en Excel.
function sanitizarCsv(valor) {
  const s = valor === null || valor === undefined ? '' : String(valor);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

module.exports = { emailValido, normalizarEmail, textoOpcional, sanitizarCsv };
