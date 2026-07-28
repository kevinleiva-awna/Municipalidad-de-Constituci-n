// Forma canónica del bloque de cupos que consumen el listado, el detalle y las
// inscripciones. Vive en utils y no en un controlador para que eventos e
// inscripciones no dependan uno del otro.
//
// aforo null = ilimitado. Ojo: aforo 0 es válido y significa cero cupos, así que
// nunca usar `!aforo` para detectar "ilimitado".
//
// `disponibles` se satura en 0 con Math.max porque un admin puede bajar el aforo por
// debajo de los inscritos actuales; en ese caso nadie más entra, pero el número no
// debe quedar negativo.
function calcularCupos(aforo, inscritos) {
  return {
    aforo,
    inscritos,
    disponibles: aforo === null ? null : Math.max(0, aforo - inscritos),
    completo: aforo !== null && inscritos >= aforo,
  };
}

module.exports = { calcularCupos };
