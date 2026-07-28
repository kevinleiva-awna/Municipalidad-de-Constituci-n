const { format } = require('@fast-csv/format');
const prisma = require('../utils/prisma');
const { calcularCupos } = require('../utils/cupos');
const { sanitizarCsv } = require('../utils/validaciones');
const { formatearRut } = require('../utils/rut');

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
};

// Errores de negocio: se lanzan dentro de la transacción y se traducen a HTTP fuera.
const ERRORES = {
  evento_no_encontrado: [404, 'Evento no encontrado'],
  evento_no_publicado: [403, 'Este evento todavía no está publicado'],
  evento_finalizado: [409, 'Este evento ya finalizó'],
  cuenta_inactiva: [403, 'Tu cuenta está desactivada. Contacta a la Municipalidad.'],
  ya_inscrito: [409, 'Ya estás inscrito en este evento'],
  no_inscrito: [409, 'No estás inscrito en este evento'],
  CUPOS_AGOTADOS: [409, 'Los cupos de este evento se agotaron'],
};

function errorNegocio(codigo) {
  return Object.assign(new Error(codigo), { codigoNegocio: codigo });
}

function responderErrorNegocio(res, err) {
  const [status, mensaje] = ERRORES[err.codigoNegocio];
  return res.status(status).json({ error: mensaje, codigo: err.codigoNegocio });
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

      return { inscripcion, aforo: evento.aforo, inscritos: inscritos + 1 };
    }, { timeout: 10000 });

    return res.status(201).json({
      inscripcion: resultado.inscripcion,
      cupos: calcularCupos(resultado.aforo, resultado.inscritos),
    });
  } catch (err) {
    if (err.codigoNegocio) return responderErrorNegocio(res, err);
    // Red de seguridad ante carrera: dos POST simultáneos del mismo usuario pasan
    // ambos el pre-chequeo y el segundo choca con el unique compuesto.
    if (err.code === 'P2002') {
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

      const evento = await tx.evento.findUnique({
        where: { id: eventoId },
        select: { aforo: true },
      });
      const inscritos = await tx.inscripcion.count({
        where: { eventoId, estado: 'CONFIRMADA' },
      });

      return { aforo: evento?.aforo ?? null, inscritos };
    });

    return res.json({
      anulada: true,
      cupos: calcularCupos(resultado.aforo, resultado.inscritos),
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
    select: { aforo: true },
  });
  if (!evento) return res.status(404).json({ error: 'Evento no encontrado' });

  const [inscritos, mia] = await Promise.all([
    prisma.inscripcion.count({ where: { eventoId, estado: 'CONFIRMADA' } }),
    prisma.inscripcion.findUnique({
      where: { eventoId_usuarioId: { eventoId, usuarioId: req.user.id } },
      select: { id: true, estado: true, createdAt: true },
    }),
  ]);

  const confirmada = mia && mia.estado === 'CONFIRMADA' ? mia : null;
  return res.json({
    inscrito: !!confirmada,
    miInscripcion: confirmada,
    cupos: calcularCupos(evento.aforo, inscritos),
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
      select: { id: true, createdAt: true, evento: true },
      // Las próximas de más cercana a más lejana; las pasadas de más reciente a
      // más antigua, que es el orden en que se quieren revisar.
      orderBy: { evento: { fecha: filtro === 'pasadas' ? 'desc' : 'asc' } },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  res.setHeader('X-Total-Count', total);
  return res.json({ items, total, page, limit, estado: filtro });
}

async function listarAsistentes(req, res) {
  const eventoId = parseId(req.params.id);
  if (eventoId === null) return res.status(400).json({ error: 'id inválido' });

  const evento = await prisma.evento.findUnique({
    where: { id: eventoId },
    select: { id: true, titulo: true, fecha: true, aforo: true, creadoPorId: true },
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

  const [total, confirmados, items] = await Promise.all([
    prisma.inscripcion.count({ where }),
    prisma.inscripcion.count({ where: { eventoId, estado: 'CONFIRMADA' } }),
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
    items,
    total,
    page,
    limit,
    cupos: calcularCupos(evento.aforo, confirmados),
  });
}

async function exportarAsistentes(req, res) {
  const eventoId = parseId(req.params.id);
  if (eventoId === null) return res.status(400).json({ error: 'id inválido' });

  const evento = await prisma.evento.findUnique({
    where: { id: eventoId },
    select: { id: true, titulo: true, creadoPorId: true },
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
