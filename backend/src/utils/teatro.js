// Plano de butacas del Teatro Municipal de Constitución.
//
// Transcripción literal del Excel "BUTACAS_TEATRO_NUMERACION" entregado por la
// Dirección de Cultura (Yerko Espinoza, 29-07-2026). Esta es la ÚNICA fuente de
// verdad del catálogo: de acá salen tanto el seed de desarrollo como los INSERT de
// la migración de pre-prod, para que las dos bases queden con las mismas butacas.
//
// Geometría de la sala:
//   - 19 filas rotuladas A..S. La A es la más cercana al escenario, la S la del
//     fondo. El rótulo incluye la letra I, que el Excel no salta.
//   - Tres bloques separados por dos pasillos: izquierdo, centro y derecho.
//   - La numeración es CORRIDA POR FILA y DECRECIENTE de izquierda a derecha en el
//     plano, así que la butaca 1 siempre queda al extremo derecho y la de número
//     más alto al extremo izquierdo.
//   - Los bloques laterales se angostan en A, B y C: la platea es en abanico.
//   - Las filas S y R solo tienen bloque central.
//
// El Excel marca en naranja el rótulo "Q" del bloque derecho, contra la leyenda
// "Personas con capacidades reducidas". Leído literal, la zona accesible son las 4
// butacas Q1-Q4 del bloque derecho; el resto es público general. Está pendiente que
// Yerko lo confirme (ver README, sección Butacas).

// Cada fila declara cuántas butacas tiene en cada bloque. `tipoDerecha` solo se usa
// donde el plano marca la zona de movilidad reducida.
const FILAS_TEATRO = [
  { fila: 'S', izquierda: 0, centro: 15, derecha: 0 },
  { fila: 'R', izquierda: 0, centro: 15, derecha: 0 },
  { fila: 'Q', izquierda: 0, centro: 15, derecha: 4, tipoDerecha: 'MOVILIDAD_REDUCIDA' },
  { fila: 'P', izquierda: 6, centro: 15, derecha: 6 },
  { fila: 'O', izquierda: 6, centro: 15, derecha: 6 },
  { fila: 'N', izquierda: 6, centro: 15, derecha: 6 },
  { fila: 'M', izquierda: 6, centro: 15, derecha: 6 },
  { fila: 'L', izquierda: 6, centro: 15, derecha: 6 },
  { fila: 'K', izquierda: 6, centro: 15, derecha: 6 },
  { fila: 'J', izquierda: 6, centro: 15, derecha: 6 },
  { fila: 'I', izquierda: 6, centro: 15, derecha: 6 },
  { fila: 'H', izquierda: 6, centro: 15, derecha: 6 },
  { fila: 'G', izquierda: 6, centro: 15, derecha: 6 },
  { fila: 'F', izquierda: 6, centro: 15, derecha: 6 },
  { fila: 'E', izquierda: 6, centro: 15, derecha: 6 },
  { fila: 'D', izquierda: 6, centro: 15, derecha: 6 },
  { fila: 'C', izquierda: 5, centro: 15, derecha: 5 },
  { fila: 'B', izquierda: 4, centro: 15, derecha: 4 },
  { fila: 'A', izquierda: 3, centro: 15, derecha: 3 },
];

// Totales impresos en el propio Excel (celdas C29, M29, AF29 y M31). Se verifican
// contra la transcripción al cargar el módulo: si alguien edita FILAS_TEATRO y
// descuadra la sala, tiene que reventar acá y no en producción con un aforo mal
// contado.
const TOTALES_EXCEL = { izquierda: 90, centro: 285, derecha: 94, total: 469 };

const RECINTO_TEATRO = {
  nombre: 'Teatro Municipal de Constitución',
  slug: 'teatro-municipal',
  direccion: 'Plaza de Armas s/n, Constitución',
  tieneButacas: true,
};

// Genera las butacas de una fila, de izquierda a derecha en el plano.
//
// `orden` es la posición visual dentro de la fila (1 = extremo izquierdo) y es lo
// que usa el frontend para dibujar. El número impreso en la butaca se deriva de él:
// como la numeración decrece hacia la derecha, `numero = total - orden + 1`.
function butacasDeFila(def, ordenFila) {
  const total = def.izquierda + def.centro + def.derecha;
  const bloques = [
    { bloque: 'IZQUIERDA', cantidad: def.izquierda, tipo: def.tipoIzquierda },
    { bloque: 'CENTRO', cantidad: def.centro, tipo: def.tipoCentro },
    { bloque: 'DERECHA', cantidad: def.derecha, tipo: def.tipoDerecha },
  ];

  const butacas = [];
  let orden = 0;
  for (const { bloque, cantidad, tipo } of bloques) {
    for (let i = 0; i < cantidad; i += 1) {
      orden += 1;
      butacas.push({
        fila: def.fila,
        numero: total - orden + 1,
        bloque,
        tipo: tipo || 'GENERAL',
        orden,
        ordenFila,
      });
    }
  }
  return butacas;
}

// Catálogo completo, en orden de dibujo: fila del fondo (S) hacia el escenario (A),
// y dentro de cada fila de izquierda a derecha. Mismo orden en que está dibujado el
// Excel, para que el mapa de la web se pueda comparar con el plano impreso.
function catalogoTeatro() {
  return FILAS_TEATRO.flatMap((def, i) => butacasDeFila(def, i + 1));
}

// Agrupa el catálogo por fila. Es la forma que consume el mapa del frontend.
function filasTeatro() {
  return FILAS_TEATRO.map((def, i) => ({
    fila: def.fila,
    ordenFila: i + 1,
    butacas: butacasDeFila(def, i + 1),
  }));
}

function verificarCatalogo() {
  const catalogo = catalogoTeatro();
  const conteo = (bloque) => catalogo.filter((b) => b.bloque === bloque).length;

  const reales = {
    izquierda: conteo('IZQUIERDA'),
    centro: conteo('CENTRO'),
    derecha: conteo('DERECHA'),
    total: catalogo.length,
  };

  for (const clave of Object.keys(TOTALES_EXCEL)) {
    if (reales[clave] !== TOTALES_EXCEL[clave]) {
      throw new Error(
        `teatro.js: el catálogo no cuadra con el Excel en "${clave}": `
        + `esperado ${TOTALES_EXCEL[clave]}, obtenido ${reales[clave]}.`,
      );
    }
  }

  // Una fila no puede repetir número: sería una butaca ambigua en la sala y además
  // choca con el unique (recintoId, fila, numero).
  const vistas = new Set();
  for (const b of catalogo) {
    const clave = `${b.fila}-${b.numero}`;
    if (vistas.has(clave)) throw new Error(`teatro.js: butaca duplicada ${clave}.`);
    vistas.add(clave);
  }

  return reales;
}

verificarCatalogo();

module.exports = {
  FILAS_TEATRO,
  TOTALES_EXCEL,
  RECINTO_TEATRO,
  catalogoTeatro,
  filasTeatro,
  verificarCatalogo,
};
