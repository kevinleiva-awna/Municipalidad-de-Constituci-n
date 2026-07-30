// Helpers de butacas numeradas: conteos para el aforo y validación de la selección
// que manda el vecino. Vive en utils, como cupos.js, para que eventos e
// inscripciones no dependan uno del otro.

const prisma = require('./prisma');
const { calcularCupos } = require('./cupos');

// Techo duro por petición, además del `maxButacas` de cada evento. Un body con 469
// ids armaría una transacción enorme sosteniendo el lock del evento; el límite lo
// corta antes de abrirla.
const MAX_BUTACAS_POR_PETICION = 20;

const MIN_LARGO_NOMBRE = 3;
const MAX_LARGO_NOMBRE = 120;

// "F12". Es como la Muni lee las butacas en el plano impreso.
function etiquetaButaca(butaca) {
  return `${butaca.fila}${butaca.numero}`;
}

// Butacas activas por recinto: el aforo real de un evento con butacas numeradas.
async function contarButacasActivas(recintoIds) {
  const ids = [...new Set(recintoIds.filter((id) => id !== null && id !== undefined))];
  if (!ids.length) return new Map();

  const grupos = await prisma.butaca.groupBy({
    by: ['recintoId'],
    where: { recintoId: { in: ids }, activa: true },
    _count: { id: true },
  });
  return new Map(grupos.map((g) => [g.recintoId, g._count.id]));
}

// Butacas tomadas por evento. No filtra por estado de la inscripción: anular BORRA
// estas filas (ver el comentario del modelo), así que todo lo que está acá es una
// reserva viva.
async function contarReservasPorEvento(eventoIds) {
  if (!eventoIds.length) return new Map();

  const grupos = await prisma.inscripcionButaca.groupBy({
    by: ['eventoId'],
    where: { eventoId: { in: eventoIds } },
    _count: { id: true },
  });
  return new Map(grupos.map((g) => [g.eventoId, g._count.id]));
}

// Bloque de cupos de un evento.
//
// Para un evento con butacas el aforo son las butacas activas del recinto y los
// "inscritos" son PERSONAS (butacas tomadas), no inscripciones: un grupo familiar de
// cuatro es una inscripción y cuatro butacas, y lo que se llena es la platea.
// `Evento.aforo` se ignora en ese caso a propósito, para que no haya dos fuentes de
// verdad del mismo número.
function cuposDeEvento(evento, conteos) {
  const { inscripciones, butacasOcupadas = 0, butacasActivas = null } = conteos || {};

  if (evento.requiereButaca) {
    return {
      ...calcularCupos(butacasActivas, butacasOcupadas),
      // El frontend necesita distinguir "12 de 469 butacas" de "12 de 469 inscritos".
      unidad: 'butacas',
      // Cuántos GRUPOS reservaron, que no es lo mismo que cuántas personas vienen.
      // Se omite en vez de mandar 0 cuando quien llama no lo contó: un 0 se leería
      // como "nadie se inscribió" teniendo la platea a medio llenar.
      ...(inscripciones === undefined ? {} : { inscripciones }),
    };
  }

  return { ...calcularCupos(evento.aforo, inscripciones || 0), unidad: 'inscritos' };
}

// Valida y normaliza la selección de butacas del body. Devuelve `{ error }` o
// `{ seleccion }` con los nombres ya recortados.
//
// Una butaca = una persona: la cantidad de asistentes del grupo es la cantidad de
// butacas, y cada una lleva el nombre de quien la ocupa para que la Muni pueda
// llamar a confirmar.
function parsearSeleccion(valor, maxButacas) {
  if (!Array.isArray(valor) || valor.length === 0) {
    return { error: 'Tienes que elegir al menos una butaca' };
  }

  const techo = Math.min(
    Number.isFinite(maxButacas) && maxButacas > 0 ? maxButacas : MAX_BUTACAS_POR_PETICION,
    MAX_BUTACAS_POR_PETICION,
  );
  if (valor.length > techo) {
    return {
      error: `Puedes reservar hasta ${techo} ${techo === 1 ? 'butaca' : 'butacas'} en este evento`,
    };
  }

  const seleccion = [];
  const vistas = new Set();

  for (const item of valor) {
    if (!item || typeof item !== 'object') {
      return { error: 'Selección de butacas inválida' };
    }

    const butacaId = Number(item.butacaId);
    if (!Number.isInteger(butacaId) || butacaId <= 0) {
      return { error: 'Selección de butacas inválida' };
    }
    if (vistas.has(butacaId)) {
      return { error: 'Hay una butaca repetida en tu selección' };
    }
    vistas.add(butacaId);

    const nombre = String(item.nombre || '').trim().replace(/\s+/g, ' ');
    if (nombre.length < MIN_LARGO_NOMBRE) {
      return { error: 'Indica el nombre y apellido de cada asistente' };
    }

    seleccion.push({ butacaId, nombre: nombre.slice(0, MAX_LARGO_NOMBRE) });
  }

  return { seleccion };
}

module.exports = {
  MAX_BUTACAS_POR_PETICION,
  etiquetaButaca,
  contarButacasActivas,
  contarReservasPorEvento,
  cuposDeEvento,
  parsearSeleccion,
};
