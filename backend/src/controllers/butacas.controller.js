const prisma = require('../utils/prisma');
const { etiquetaButaca } = require('../utils/butacas');

// Mapa de butacas de un evento.
//
// Exige sesión (lo monta eventos.routes.js detrás de authMiddleware): la selección de
// butacas del teatro es parte del pase cultural y un visitante anónimo no debe poder
// ni verla ni sondearla por API.
//
// ⚠️  La respuesta NO dice QUIÉN ocupa cada butaca. Un vecino solo ve LIBRE / OCUPADA
//     y cuáles son suyas. Los nombres de los asistentes existen para que la Muni
//     llame a confirmar y salen únicamente por /eventos/:id/asistentes, que es de
//     gestores. Filtrarlos acá expondría el nombre completo de cualquier vecino a
//     cualquier otro con cuenta.
async function mapaButacas(req, res) {
  const eventoId = parseInt(req.params.id);
  if (!Number.isFinite(eventoId)) return res.status(400).json({ error: 'id inválido' });

  const evento = await prisma.evento.findUnique({
    where: { id: eventoId },
    select: {
      id: true,
      titulo: true,
      publicado: true,
      fecha: true,
      fechaFin: true,
      requiereButaca: true,
      maxButacas: true,
      recintoId: true,
      recinto: { select: { id: true, nombre: true, slug: true } },
    },
  });
  if (!evento) return res.status(404).json({ error: 'Evento no encontrado' });

  // Mismo criterio que el detalle: un borrador no existe para quien no es gestor.
  const gestor = ['ADMIN', 'FUNCIONARIO'].includes(req.user.rol);
  if (!evento.publicado && !gestor) {
    return res.status(404).json({ error: 'Evento no encontrado' });
  }

  if (!evento.requiereButaca || !evento.recintoId) {
    return res.status(400).json({
      error: 'Este evento no tiene butacas numeradas',
      codigo: 'SIN_BUTACAS',
    });
  }

  const [butacas, reservas] = await Promise.all([
    prisma.butaca.findMany({
      where: { recintoId: evento.recintoId },
      orderBy: [{ ordenFila: 'asc' }, { orden: 'asc' }],
      select: {
        id: true, fila: true, numero: true, bloque: true, tipo: true, orden: true,
        ordenFila: true, activa: true,
      },
    }),
    prisma.inscripcionButaca.findMany({
      where: { eventoId },
      select: { butacaId: true, inscripcion: { select: { usuarioId: true } } },
    }),
  ]);

  const ocupadas = new Map(reservas.map((r) => [r.butacaId, r.inscripcion.usuarioId]));

  // Agrupado por fila, en el orden en que se dibuja el plano: fila del fondo
  // primero, escenario al final; dentro de la fila, de izquierda a derecha.
  const filas = [];
  let filaActual = null;
  let ocupadasTotal = 0;
  let miasTotal = 0;

  for (const b of butacas) {
    if (!filaActual || filaActual.fila !== b.fila) {
      filaActual = { fila: b.fila, ordenFila: b.ordenFila, butacas: [] };
      filas.push(filaActual);
    }

    const usuarioId = ocupadas.get(b.id);
    let estado = 'LIBRE';
    if (!b.activa) estado = 'INACTIVA';
    else if (usuarioId !== undefined) {
      estado = usuarioId === req.user.id ? 'MIA' : 'OCUPADA';
    }

    if (estado === 'OCUPADA' || estado === 'MIA') ocupadasTotal += 1;
    if (estado === 'MIA') miasTotal += 1;

    filaActual.butacas.push({
      id: b.id,
      numero: b.numero,
      etiqueta: etiquetaButaca(b),
      bloque: b.bloque,
      tipo: b.tipo,
      orden: b.orden,
      estado,
    });
  }

  const activas = butacas.filter((b) => b.activa).length;

  return res.json({
    evento: {
      id: evento.id,
      titulo: evento.titulo,
      fecha: evento.fecha,
      requiereButaca: true,
      maxButacas: evento.maxButacas,
      // El cierre de la reserva es el mismo que el de la inscripción.
      finalizado: (evento.fechaFin || evento.fecha) < new Date(),
    },
    recinto: evento.recinto,
    filas,
    resumen: {
      total: butacas.length,
      activas,
      ocupadas: ocupadasTotal,
      disponibles: Math.max(0, activas - ocupadasTotal),
      mias: miasTotal,
    },
  });
}

module.exports = { mapaButacas };
