const { format } = require('@fast-csv/format');
const prisma = require('../utils/prisma');
const { sanitizarCsv } = require('../utils/validaciones');
const { formatearRut } = require('../utils/rut');
const { cuposDeEvento, parsearSeleccion, etiquetaButaca } = require('../utils/butacas');

// Butacas de una inscripción, tal como las ve el gestor: con el nombre de quien
// ocupa cada una, que es el dato con el que la Muni llama a confirmar asistencia.
const BUTACAS_SELECT = {
  select: {
    nombre: true,
    butaca: { select: { id: true, fila: true, numero: true, bloque: true, tipo: true } },
  },
};

// Datos del asistente que ve el gestor. Select explícito para no filtrar el
// passwordHash ni nada que no corresponda.
const ASISTENTE_SELECT = {
  id: true,
  estado: true,
  createdAt: true,
  canceladaEn: true,
  usuario: {
    select: {
      id: true, nombre: true, apellido: true, email: true,
      rut: true, telefono: true, direccion: true, sector: true,
    },
  },
  butacas: BUTACAS_SELECT,
};

// Butacas de la inscripción propia del ciudadano. Mismo contenido: son sus datos.
const MIS_BUTACAS_SELECT = BUTACAS_SELECT;

// Errores de negocio: se lanzan dentro de la transacción y se traducen a HTTP fuera.
const ERRORES = {
  evento_no_encontrado: [404, 'Evento no encontrado'],
  evento_no_publicado: [403, 'Este evento todavía no está publicado'],
  evento_finalizado: [409, 'Este evento ya finalizó'],
  cuenta_inactiva: [403, 'Tu cuenta está desactivada. Contacta a la Municipalidad.'],
  ya_inscrito: [409, 'Ya estás inscrito en este evento'],
  no_inscrito: [409, 'No estás inscrito en este evento'],
  CUPOS_AGOTADOS: [409, 'Los cupos de este evento se agotaron'],
  BUTACAS_REQUERIDAS: [400, 'Para este evento tienes que elegir tus butacas'],
  BUTACAS_NO_APLICAN: [400, 'Este evento no tiene butacas numeradas'],
  BUTACA_INVALIDA: [400, 'Alguna de las butacas elegidas no existe en esta sala'],
  BUTACA_OCUPADA: [409, 'Alguna de las butacas que elegiste ya fue tomada'],
};

// `mensaje` permite detallar el error sin inventar un código nuevo por caso: la
// selección de butacas necesita decir CUÁL butaca falló, no solo que algo falló.
function errorNegocio(codigo, mensaje) {
  return Object.assign(new Error(codigo), { codigoNegocio: codigo, mensaje });
}

function responderErrorNegocio(res, err) {
  const [status, mensaje] = ERRORES[err.codigoNegocio];
  return res.status(status).json({ error: err.mensaje || mensaje, codigo: err.codigoNegocio });
}

// Aplana las butacas de una inscripción a la forma que consume el frontend.
function butacasPlanas(inscripcion) {
  if (!inscripcion?.butacas?.length) return [];
  return inscripcion.butacas
    .map((r) => ({
      id: r.butaca.id,
      etiqueta: etiquetaButaca(r.butaca),
      fila: r.butaca.fila,
      numero: r.butaca.numero,
      tipo: r.butaca.tipo,
      nombre: r.nombre,
    }))
    .sort((a, b) => a.fila.localeCompare(b.fila) || a.numero - b.numero);
}

// Cupos actuales de un evento, contando butacas cuando corresponde. Se usa fuera de
// la transacción, para las respuestas de lectura.
async function cuposActuales(evento) {
  if (evento.requiereButaca) {
    const [butacasOcupadas, butacasActivas] = await Promise.all([
      prisma.inscripcionButaca.count({ where: { eventoId: evento.id } }),
      prisma.butaca.count({ where: { recintoId: evento.recintoId, activa: true } }),
    ]);
    return cuposDeEvento(evento, { butacasOcupadas, butacasActivas });
  }
  const inscripciones = await prisma.inscripcion.count({
    where: { eventoId: evento.id, estado: 'CONFIRMADA' },
  });
  return cuposDeEvento(evento, { inscripciones });
}

function parseId(valor) {
  const id = parseInt(valor);
  return Number.isFinite(id) ? id : null;
}

// Un FUNCIONARIO solo ve los asistentes de los eventos que él creó; el ADMIN, todos.
// Mismo criterio de propiedad que usa `actualizar` en eventos.controller.js.
function puedeVerAsistentes(user, evento) {
  return user.rol === 'ADMIN' || evento.creadoPorId === user.id;
}

async function inscribirse(req, res) {
  const eventoId = parseId(req.params.id);
  if (eventoId === null) return res.status(400).json({ error: 'id inválido' });
  const usuarioId = req.user.id;

  try {
    const resultado = await prisma.$transaction(async (tx) => {
      // Bloqueo pesimista de la fila del evento. Serializa a todos los que intentan
      // inscribirse al MISMO evento; sin esto, dos requests concurrentes leen
      // "aforo - 1" cada uno y ambos insertan, pasándose del aforo. Ni la
      // transacción interactiva ni el nivel de aislamiento por defecto
      // (READ COMMITTED en PG, REPEATABLE READ en MySQL) evitan ese phantom insert.
      //
      // Se toma un único lock por transacción y siempre el mismo, así que no hay
      // riesgo de deadlock.
      //
      // DIVERGENCIA CON backend/: MySQL cita los identificadores con backticks, no
      // con comillas dobles. Con comillas dobles MySQL lo interpreta como un string
      // literal y la query falla.
      await tx.$queryRaw`SELECT id FROM \`Evento\` WHERE id = ${eventoId} FOR UPDATE`;

      const evento = await tx.evento.findUnique({ where: { id: eventoId } });
      if (!evento) throw errorNegocio('evento_no_encontrado');
      if (!evento.publicado) throw errorNegocio('evento_no_publicado');

      const cierre = evento.fechaFin || evento.fecha;
      if (cierre < new Date()) throw errorNegocio('evento_finalizado');

      // authMiddleware no consulta la BD, así que una cuenta desactivada conserva
      // el token hasta 7 días. Acá sí verificamos: es una escritura y cuesta nada.
      const usuario = await tx.user.findUnique({
        where: { id: usuarioId },
        select: { activo: true },
      });
      if (!usuario || !usuario.activo) throw errorNegocio('cuenta_inactiva');

      const previa = await tx.inscripcion.findUnique({
        where: { eventoId_usuarioId: { eventoId, usuarioId } },
      });
      if (previa && previa.estado === 'CONFIRMADA') throw errorNegocio('ya_inscrito');

      // --- Camino con butacas numeradas (teatro) ---
      //
      // El lock de arriba ya serializó a todos los que se inscriben a ESTE evento,
      // así que las verificaciones de disponibilidad de acá no pueden competir entre
      // sí. El unique (eventoId, butacaId) queda igual como red de seguridad.
      if (evento.requiereButaca) {
        const { error, seleccion } = parsearSeleccion(req.body?.butacas, evento.maxButacas);
        if (error) throw errorNegocio('BUTACAS_REQUERIDAS', error);

        const ids = seleccion.map((s) => s.butacaId);

        // Tienen que ser butacas de la sala de ESTE evento y estar activas. Sin este
        // filtro por recintoId, un id de otra sala pasaría el unique y quedaría una
        // reserva sobre una butaca que no existe en el teatro.
        const butacas = await tx.butaca.findMany({
          where: { id: { in: ids }, recintoId: evento.recintoId, activa: true },
          select: { id: true, fila: true, numero: true },
        });
        if (butacas.length !== seleccion.length) throw errorNegocio('BUTACA_INVALIDA');

        const tomadas = await tx.inscripcionButaca.findMany({
          where: { eventoId, butacaId: { in: ids } },
          select: { butaca: { select: { fila: true, numero: true } } },
        });
        if (tomadas.length) {
          const etiquetas = tomadas.map((t) => etiquetaButaca(t.butaca)).join(', ');
          throw errorNegocio(
            'BUTACA_OCUPADA',
            `Alguien tomó ${tomadas.length === 1 ? 'la butaca' : 'las butacas'} ${etiquetas} `
            + 'mientras elegías. Vuelve a elegir.',
          );
        }

        const inscripcion = previa
          ? await tx.inscripcion.update({
            where: { id: previa.id },
            data: { estado: 'CONFIRMADA', canceladaEn: null },
          })
          : await tx.inscripcion.create({ data: { eventoId, usuarioId } });

        // Defensivo: anular ya borra las butacas, pero si quedara alguna fila de un
        // intento previo, dos reservas de la misma inscripción se sumarían al aforo.
        await tx.inscripcionButaca.deleteMany({ where: { inscripcionId: inscripcion.id } });

        await tx.inscripcionButaca.createMany({
          data: seleccion.map((s) => ({
            inscripcionId: inscripcion.id,
            butacaId: s.butacaId,
            eventoId,
            nombre: s.nombre,
          })),
        });

        const [butacasOcupadas, butacasActivas] = await Promise.all([
          tx.inscripcionButaca.count({ where: { eventoId } }),
          tx.butaca.count({ where: { recintoId: evento.recintoId, activa: true } }),
        ]);

        return {
          inscripcion,
          evento,
          cupos: cuposDeEvento(evento, { butacasOcupadas, butacasActivas }),
          butacas: seleccion.map((s) => {
            const b = butacas.find((x) => x.id === s.butacaId);
            return { id: b.id, etiqueta: etiquetaButaca(b), nombre: s.nombre };
          }),
        };
      }

      // --- Camino sin butacas: aforo simple, como siempre ---
      if (req.body?.butacas !== undefined) throw errorNegocio('BUTACAS_NO_APLICAN');

      const inscritos = await tx.inscripcion.count({
        where: { eventoId, estado: 'CONFIRMADA' },
      });
      // aforo null = ilimitado; aforo 0 = cero cupos. Comparar con !== null.
      if (evento.aforo !== null && inscritos >= evento.aforo) {
        throw errorNegocio('CUPOS_AGOTADOS');
      }

      // Reinscripción: se reactiva la fila cancelada en vez de crear otra, para no
      // chocar con el unique compuesto.
      const inscripcion = previa
        ? await tx.inscripcion.update({
          where: { id: previa.id },
          data: { estado: 'CONFIRMADA', canceladaEn: null },
        })
        : await tx.inscripcion.create({ data: { eventoId, usuarioId } });

      return {
        inscripcion,
        evento,
        cupos: cuposDeEvento(evento, { inscripciones: inscritos + 1 }),
        butacas: [],
      };
    }, { timeout: 10000 });

    return res.status(201).json({
      inscripcion: resultado.inscripcion,
      cupos: resultado.cupos,
      butacas: resultado.butacas,
    });
  } catch (err) {
    if (err.codigoNegocio) return responderErrorNegocio(res, err);
    // Red de seguridad ante carrera: dos POST simultáneos del mismo usuario pasan
    // ambos el pre-chequeo y el segundo choca con un unique compuesto. Puede ser el
    // de la inscripción (eventoId, usuarioId) o el de la butaca (eventoId, butacaId).
    if (err.code === 'P2002') {
      const campos = String(err.meta?.target || '');
      if (campos.includes('butaca')) {
        return res.status(409).json({
          error: 'Alguien tomó una de tus butacas mientras confirmabas. Vuelve a elegir.',
          codigo: 'BUTACA_OCUPADA',
        });
      }
      return res.status(409).json({ error: 'Ya estás inscrito en este evento', codigo: 'ya_inscrito' });
    }
    throw err;
  }
}

async function anular(req, res) {
  const eventoId = parseId(req.params.id);
  if (eventoId === null) return res.status(400).json({ error: 'id inválido' });
  const usuarioId = req.user.id;

  try {
    const resultado = await prisma.$transaction(async (tx) => {
      const previa = await tx.inscripcion.findUnique({
        where: { eventoId_usuarioId: { eventoId, usuarioId } },
      });
      if (!previa || previa.estado !== 'CONFIRMADA') throw errorNegocio('no_inscrito');

      // Soft cancel: deja rastro de auditoría y permite reinscribirse sobre la misma
      // fila. Un delete perdería el histórico de cancelaciones.
      await tx.inscripcion.update({
        where: { id: previa.id },
        data: { estado: 'CANCELADA', canceladaEn: new Date() },
      });

      // Las butacas SÍ se borran, a diferencia de la inscripción. El unique
      // (eventoId, butacaId) no distingue estado, así que dejarlas mantendría la
      // butaca bloqueada para el resto de los vecinos y el aforo lleno de fantasmas.
      // La auditoría de la cancelación queda en `canceladaEn`.
      const butacasLiberadas = await tx.inscripcionButaca.deleteMany({
        where: { inscripcionId: previa.id },
      });

      const evento = await tx.evento.findUnique({
        where: { id: eventoId },
        select: { id: true, aforo: true, requiereButaca: true, recintoId: true },
      });

      if (evento?.requiereButaca) {
        const [butacasOcupadas, butacasActivas] = await Promise.all([
          tx.inscripcionButaca.count({ where: { eventoId } }),
          tx.butaca.count({ where: { recintoId: evento.recintoId, activa: true } }),
        ]);
        return {
          cupos: cuposDeEvento(evento, { butacasOcupadas, butacasActivas }),
          butacasLiberadas: butacasLiberadas.count,
        };
      }

      const inscritos = await tx.inscripcion.count({
        where: { eventoId, estado: 'CONFIRMADA' },
      });

      return {
        cupos: cuposDeEvento(
          evento || { aforo: null, requiereButaca: false },
          { inscripciones: inscritos },
        ),
        butacasLiberadas: butacasLiberadas.count,
      };
    });

    return res.json({
      anulada: true,
      cupos: resultado.cupos,
      butacasLiberadas: resultado.butacasLiberadas,
    });
  } catch (err) {
    if (err.codigoNegocio) return responderErrorNegocio(res, err);
    throw err;
  }
}

// Estado de la inscripción propia + cupos actuales. Lo usa el detalle de evento para
// refrescar sin recargar la página cuando alguien pierde el último cupo.
async function estadoInscripcion(req, res) {
  const eventoId = parseId(req.params.id);
  if (eventoId === null) return res.status(400).json({ error: 'id inválido' });

  const evento = await prisma.evento.findUnique({
    where: { id: eventoId },
    select: { id: true, aforo: true, requiereButaca: true, recintoId: true, maxButacas: true },
  });
  if (!evento) return res.status(404).json({ error: 'Evento no encontrado' });

  const [cupos, mia] = await Promise.all([
    cuposActuales(evento),
    prisma.inscripcion.findUnique({
      where: { eventoId_usuarioId: { eventoId, usuarioId: req.user.id } },
      select: {
        id: true, estado: true, createdAt: true, butacas: MIS_BUTACAS_SELECT,
      },
    }),
  ]);

  const confirmada = mia && mia.estado === 'CONFIRMADA' ? mia : null;
  return res.json({
    inscrito: !!confirmada,
    miInscripcion: confirmada && { ...confirmada, butacas: butacasPlanas(confirmada) },
    cupos,
    requiereButaca: evento.requiereButaca,
    maxButacas: evento.maxButacas,
  });
}

// Mis inscripciones, con los datos del evento. ?estado=pasadas|proximas
async function misInscripciones(req, res) {
  const page  = Math.max(1, parseInt(req.query.page)  || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
  const filtro = req.query.estado === 'pasadas' ? 'pasadas' : 'proximas';
  const ahora = new Date();

  const where = {
    usuarioId: req.user.id,
    estado: 'CONFIRMADA',
    evento: filtro === 'pasadas' ? { fecha: { lt: ahora } } : { fecha: { gte: ahora } },
  };

  const [total, items] = await Promise.all([
    prisma.inscripcion.count({ where }),
    prisma.inscripcion.findMany({
      where,
      select: {
        id: true,
        createdAt: true,
        evento: { include: { recinto: { select: { id: true, nombre: true, slug: true } } } },
        butacas: MIS_BUTACAS_SELECT,
      },
      // Las próximas de más cercana a más lejana; las pasadas de más reciente a
      // más antigua, que es el orden en que se quieren revisar.
      orderBy: { evento: { fecha: filtro === 'pasadas' ? 'desc' : 'asc' } },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  res.setHeader('X-Total-Count', total);
  return res.json({
    items: items.map((i) => ({ ...i, butacas: butacasPlanas(i) })),
    total,
    page,
    limit,
    estado: filtro,
  });
}

async function listarAsistentes(req, res) {
  const eventoId = parseId(req.params.id);
  if (eventoId === null) return res.status(400).json({ error: 'id inválido' });

  const evento = await prisma.evento.findUnique({
    where: { id: eventoId },
    select: {
      id: true, titulo: true, fecha: true, aforo: true, creadoPorId: true,
      requiereButaca: true, recintoId: true, maxButacas: true,
      recinto: { select: { id: true, nombre: true, slug: true } },
    },
  });
  if (!evento) return res.status(404).json({ error: 'Evento no encontrado' });

  if (!puedeVerAsistentes(req.user, evento)) {
    return res.status(403).json({ error: 'Solo puedes ver los inscritos de tus propios eventos' });
  }

  const page  = Math.max(1, parseInt(req.query.page)  || 1);
  const limit = Math.min(200, Math.max(1, parseInt(req.query.limit) || 50));
  const estado = req.query.estado === 'CANCELADA' ? 'CANCELADA'
    : req.query.estado === 'all' ? undefined
      : 'CONFIRMADA';
  const q = (req.query.q || '').trim();

  const where = { eventoId, ...(estado ? { estado } : {}) };
  if (q) {
    // DIVERGENCIA CON backend/: acá NO va `mode: 'insensitive'`. Prisma solo lo
    // soporta en PostgreSQL y en MySQL lanza un error de argumento desconocido.
    // No hace falta: la colación utf8mb4_unicode_ci ya es case-insensitive.
    where.usuario = {
      OR: [
        { nombre:   { contains: q } },
        { apellido: { contains: q } },
        { email:    { contains: q } },
        { rut:      { contains: q.replace(/[^0-9kK]/g, '') } },
      ],
    };
  }

  const [total, cupos, items] = await Promise.all([
    prisma.inscripcion.count({ where }),
    cuposActuales(evento),
    prisma.inscripcion.findMany({
      where,
      select: ASISTENTE_SELECT,
      orderBy: { createdAt: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  res.setHeader('X-Total-Count', total);
  return res.json({
    evento,
    // `personas` es la cifra que la Muni necesita para el llamado telefónico: en un
    // evento con butacas un grupo familiar es UNA inscripción y varias personas.
    items: items.map((i) => {
      const butacas = butacasPlanas(i);
      return { ...i, butacas, personas: butacas.length || 1 };
    }),
    total,
    page,
    limit,
    cupos,
  });
}

async function exportarAsistentes(req, res) {
  const eventoId = parseId(req.params.id);
  if (eventoId === null) return res.status(400).json({ error: 'id inválido' });

  const evento = await prisma.evento.findUnique({
    where: { id: eventoId },
    select: { id: true, titulo: true, creadoPorId: true, requiereButaca: true },
  });
  if (!evento) return res.status(404).json({ error: 'Evento no encontrado' });

  if (!puedeVerAsistentes(req.user, evento)) {
    return res.status(403).json({ error: 'Solo puedes exportar los inscritos de tus propios eventos' });
  }

  const fecha = new Date().toISOString().slice(0, 10);
  // El nombre del archivo NO lleva el título del evento: los títulos tienen tildes,
  // comillas y dos puntos ('Obra: "Constitución, raíces y mar"') y meterlos en
  // Content-Disposition produce un header inválido.
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="asistentes-${eventoId}-${fecha}.csv"`);

  const csv = format({ headers: true, writeBOM: true });
  csv.pipe(res);

  const inscripciones = await prisma.inscripcion.findMany({
    where: { eventoId, estado: 'CONFIRMADA' },
    select: ASISTENTE_SELECT,
    orderBy: { createdAt: 'asc' },
  });

  for (const i of inscripciones) {
    const u = i.usuario;
    const butacas = butacasPlanas(i);

    csv.write({
      id: i.id,
      evento_id: eventoId,
      // sanitizarCsv en todo texto escrito por el vecino: Excel ejecuta como
      // fórmula cualquier celda que empiece con = + - @.
      evento_titulo: sanitizarCsv(evento.titulo),
      nombre: sanitizarCsv(u.nombre),
      apellido: sanitizarCsv(u.apellido || ''),
      email: u.email,
      rut: u.rut ? formatearRut(u.rut) : '',
      telefono: sanitizarCsv(u.telefono || ''),
      direccion: sanitizarCsv(u.direccion || ''),
      sector: sanitizarCsv(u.sector || ''),
      // Una butaca = una persona. En los eventos sin butacas numeradas el titular
      // cuenta como 1, para que la columna se pueda sumar en Excel sin excepciones.
      personas: butacas.length || 1,
      butacas: butacas.map((b) => b.etiqueta).join(' '),
      // Quién se sienta en cada butaca: el titular en la suya, sus acompañantes en
      // las demás. Es la lista con la que la Muni llama a confirmar asistencia.
      asistentes: sanitizarCsv(butacas.map((b) => `${b.etiqueta}: ${b.nombre}`).join(' | ')),
      fecha_inscripcion: i.createdAt.toISOString(),
    });
  }

  csv.end();
}

module.exports = {
  inscribirse,
  anular,
  estadoInscripcion,
  misInscripciones,
  listarAsistentes,
  exportarAsistentes,
};
