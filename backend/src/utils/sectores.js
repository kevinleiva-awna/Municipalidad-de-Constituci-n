// Sectores y localidades de la comuna de Constitución.
//
// ⚠️ LISTA PROVISORIA — CONFIRMAR CON LA MUNICIPALIDAD (Yerko) antes de abrir el
// registro al público. Debe corresponder a las juntas de vecinos / unidades
// vecinales reales, porque de esto sale la reportería territorial.
//
// Es una lista JS y no un enum de Prisma a propósito: la Municipalidad va a
// querer agregar o renombrar sectores sin pasar por una migración de BD.
// Se valida server-side contra esta lista y se sirve al frontend en
// GET /api/opciones/sectores, así hay una sola fuente de verdad y no terminamos
// con "centro / Centro / el centro" arruinando los reportes en dos semanas.

const SECTORES = [
  'Centro',
  'Cerro Mutrún',
  'Población Costanera',
  'Villa Verde',
  'Las Brisas',
  'Quivolgo',
  'Los Pellines',
  'Putú',
  'Junquillar',
  'Santa Olga',
  'Cerro Alto',
  'Chacarillas',
  'Maquehua',
  'Dos Vientos',
  'Otro',
];

function sectorValido(sector) {
  return SECTORES.includes(sector);
}

module.exports = { SECTORES, sectorValido };
