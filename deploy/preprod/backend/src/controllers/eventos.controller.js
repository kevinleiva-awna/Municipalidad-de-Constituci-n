const prisma = require('../utils/prisma');
const { esGestor } = require('../middleware/roles.middleware');
const { rangoMesActual, mesEnTz, MESES_ES } = require('../utils/fechas');
const { calcularCupos } = require('../utils/cupos');

// El nombre del funcionario que creó un evento NO sale al público: solo se incluye
// para ADMIN/FUNCIONARIO.
const CREADOR_SELECT = { select: { id: true, nombre: true, apellido: true } };

// Cuántos meses bloqueados se detallan en el teaser. Con más, la grilla del Home se
// llena de candados; el resto se resume en `hayMasMeses`.
const MAX_MESES_TEASER = 6;

// Techo de filas que se leen para agrupar los bloqueados por mes. Solo se lee la
// columna `fecha`, así que es barato, pero conviene un límite explícito.
const MAX_FECHAS_TEASER = 2000;

function parseDate(v) {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

function parseIntOrNull(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function eventoFromBody(body, file) {
  const data = {};
  if (body.titulo      !== undefined) data.titulo      = body.titulo.trim();
  if (body.descripcion !== undefined) data.descripcion = body.descripcion.trim() || null;
  if (body.fecha       !== undefined) data.fecha       = parseDate(body.fecha);
  if (body.fechaFin    !== undefined) data.fechaFin    = parseDate(body.fechaFin);
  if (body.lugar       !== undefined) data.lugar       = body.lugar.trim();
  if (body.artista     !== undefined) data.artista     = body.artista.trim() || null;
  if (body.aforo       !== undefined) data.aforo       = parseIntOrNull(body.aforo);
  if (body.categoria   !== undefined) data.categoria   = body.categoria.trim();
  if (body.tipo        !== undefined) data.tipo        = body.tipo.trim();
  if (body.organizador !== undefined) data.organizador = body.organizador.trim() || null;
  if (body.valor       !== undefined) data.valor       = parseIntOrNull(body.valor);
  if (body.publicado   !== undefined) data.publicado   = body.publicado === true || body.publicado === 'true';
  if (file)                           data.imagenUrl   = file.path;
  return data;
}

function validarCreacion(data) {
  if (!data.titulo)    return 'titulo es obligatorio';
  if (!data.fecha)     return 'fecha es obligatoria y debe ser válida';
  if (!data.lugar)     return 'lugar es obligatorio';
  if (!data.categoria) return 'categoria es obligatoria';
  if (!data.tipo)      return 'tipo es obligatorio';
  return null;
}

// Inscripciones confirmadas por evento, para los badges de cupos del listado.
async function contarInscritos(eventoIds) {
  if (!eventoIds.length) return new Map();
  const grupos = await prisma.inscripcion.groupBy({
    by: ['eventoId'],
    where: { eventoId: { in: eventoIds }, estado: 'CONFIRMADA' },
    _count: { id: true },
  });
  return new Map(grupos.map((g) => [g.eventoId, g._count.id]));
}

// Metadatos del teaser para visitantes anónimos: cuántos eventos quedan fuera de la
// ventana visible y en qué meses. NO devuelve ningún dato del evento — solo lee la
// columna `fecha` y agrupa en JS.
//
// Se agrupa en JS y no con date_trunc/DATE_FORMAT para no escribir SQL distinto por
// motor (Postgres en dev, MySQL en pre-prod) y para poder agrupar en hora de Chile
// en vez de la del servidor de base de datos.
async function resumenBloqueados(whereBase, rangoFecha, limite) {
  // Respeta un `desde` explícito si ya estaba más adelante que el corte de mes.
  const gte = rangoFecha.gte && rangoFecha.gte > limite ? rangoFecha.gte : limite;
  const where = {
    ...whereBase,
    fecha: { gte, ...(rangoFecha.lte ? { lte: rangoFecha.lte } : {}) },
  };

  const [total, fechas] = await Promise.all([
    prisma.evento.count({ where }),
    prisma.evento.findMany({
      where,
      select: { fecha: true },
      orderBy: { fecha: 'asc' },
      take: MAX_FECHAS_TEASER,
    }),
  ]);

  const acumulado = new Map();
  for (const { fecha } of fechas) {
    const { anio, mes } = mesEnTz(fecha);
    const clave = `${anio}-${String(mes).padStart(2, '0')}`;
    const actual = acumulado.get(clave)
      || { clave, anio, mes, etiqueta: MESES_ES[mes - 1], cantidad: 0 };
    actual.cantidad += 1;
    acumulado.set(clave, actual);
  }

  const meses = [...acumulado.values()];
  return {
    total,
    meses: meses.slice(0, MAX_MESES_TEASER),
    hayMasMeses: meses.length > MAX_MESES_TEASER,
    desde: limite.toISOString(),
  };
}

async function listar(req, res) {
  const gestor = esGestor(req.user);
  const anonimo = !req.user;

  const { categoria, lugar, tipo, desde, hasta, publicado } = req.query;
  const page  = Math.max(1, parseInt(req.query.page)  || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));

  const whereBase = {};
  if (gestor) {
    // Solo un gestor puede pedir borradores. Antes cualquier anónimo con
    // ?publicado=all o ?publicado=false leía los eventos sin publicar.
    if (publicado === 'true')       whereBase.publicado = true;
    else if (publicado === 'false') whereBase.publicado = false;
    else if (publicado !== 'all')   whereBase.publicado = true;
  } else {
    whereBase.publicado = true;
  }

  if (categoria) whereBase.categoria = categoria;
  if (lugar)     whereBase.lugar     = lugar;
  if (tipo)      whereBase.tipo      = tipo;

  const desdeDate = parseDate(desde);
  const hastaDate = parseDate(hasta);
  const rangoFecha = {};
  if (desdeDate) rangoFecha.gte = desdeDate;
  if (hastaDate) rangoFecha.lte = hastaDate;

  // Gating: el visitante sin cuenta solo ve hasta el fin del mes en curso (hora de
  // Chile). El pasado queda visible a propósito — el calendario público navega
  // meses hacia atrás y bloquearlo lo dejaría roto.
  const { fin: limiteMes } = rangoMesActual();
  const whereVisible = { ...whereBase };
  if (anonimo) {
    whereVisible.fecha = { ...rangoFecha, lt: limiteMes };
  } else if (Object.keys(rangoFecha).length) {
    whereVisible.fecha = rangoFecha;
  }

  const [total, eventos] = await Promise.all([
    prisma.evento.count({ where: whereVisible }),
    prisma.evento.findMany({
      where: whereVisible,
      orderBy: { fecha: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
      ...(gestor ? { include: { creadoPor: CREADOR_SELECT } } : {}),
    }),
  ]);

  const inscritosPorEvento = await contarInscritos(eventos.map((e) => e.id));
  const items = eventos.map((e) => ({
    ...e,
    cupos: calcularCupos(e.aforo, inscritosPorEvento.get(e.id) || 0),
  }));

  res.setHeader('X-Total-Count', total);

  // `acceso` permite al frontend detectar el token vencido: authOpcional degrada a
  // anónimo en silencio, y sin esta señal el vecino vería la cartelera recortada
  // creyendo que tiene sesión.
  const payload = { items, total, page, limit, acceso: anonimo ? 'anonimo' : 'autenticado' };

  if (anonimo) {
    payload.bloqueados = await resumenBloqueados(whereBase, rangoFecha, limiteMes);
  }

  return res.json(payload);
}

async function obtener(req, res) {
  const id = parseInt(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'id inválido' });

  const gestor = esGestor(req.user);

  const evento = await prisma.evento.findUnique({
    where: { id },
    ...(gestor ? { include: { creadoPor: CREADOR_SELECT } } : {}),
  });
  if (!evento) return res.status(404).json({ error: 'Evento no encontrado' });

  // Los borradores dan 404 para quien no sea gestor: no confirmamos que existan.
  // Antes este endpoint no filtraba por `publicado`, así que con un id adivinable
  // (son autoincrementales) cualquiera leía los eventos sin publicar.
  if (!evento.publicado && !gestor) {
    return res.status(404).json({ error: 'Evento no encontrado' });
  }

  // Un evento publicado fuera de la ventana anónima da 403, no 404: su existencia
  // ya se publica en el teaser, y un link compartido por WhatsApp necesita llegar a
  // una pantalla de "regístrate" en vez de a un "no existe".
  //
  // Tiene que ser 403 y no 401: el interceptor global del frontend trata los 401
  // como sesión expirada y expulsaría al visitante a /login sin explicación.
  if (!req.user && evento.fecha >= rangoMesActual().fin) {
    return res.status(403).json({
      error: 'Este evento es parte de la cartelera completa, disponible para vecinos registrados',
      codigo: 'REQUIERE_CUENTA',
    });
  }

  const inscritos = await prisma.inscripcion.count({
    where: { eventoId: id, estado: 'CONFIRMADA' },
  });

  const miInscripcion = req.user
    ? await prisma.inscripcion.findUnique({
      where: { eventoId_usuarioId: { eventoId: id, usuarioId: req.user.id } },
      select: { id: true, estado: true, createdAt: true },
    })
    : null;

  return res.json({
    evento: { ...evento, cupos: calcularCupos(evento.aforo, inscritos) },
    miInscripcion: miInscripcion && miInscripcion.estado === 'CONFIRMADA' ? miInscripcion : null,
  });
}

async function crear(req, res) {
  const data = eventoFromBody(req.body, req.file);
  const err = validarCreacion(data);
  if (err) return res.status(400).json({ error: err });

  data.creadoPorId = req.user.id;

  const evento = await prisma.evento.create({
    data,
    include: { creadoPor: CREADOR_SELECT },
  });
  return res.status(201).json({ evento });
}

async function actualizar(req, res) {
  const id = parseInt(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'id inválido' });

  const actual = await prisma.evento.findUnique({ where: { id } });
  if (!actual) return res.status(404).json({ error: 'Evento no encontrado' });

  if (req.user.rol === 'FUNCIONARIO' && actual.creadoPorId !== req.user.id) {
    return res.status(403).json({ error: 'Solo puedes editar tus propios eventos' });
  }

  const data = eventoFromBody(req.body, req.file);

  const evento = await prisma.evento.update({
    where: { id },
    data,
    include: { creadoPor: CREADOR_SELECT },
  });
  return res.json({ evento });
}

async function eliminar(req, res) {
  const id = parseInt(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'id inválido' });

  const actual = await prisma.evento.findUnique({ where: { id } });
  if (!actual) return res.status(404).json({ error: 'Evento no encontrado' });

  // Borrar el evento arrastra sus inscripciones (onDelete: Cascade). Se devuelve el
  // conteo para que el panel pueda advertirlo y quede en el log del servidor.
  const inscripcionesEliminadas = await prisma.inscripcion.count({
    where: { eventoId: id, estado: 'CONFIRMADA' },
  });

  await prisma.evento.delete({ where: { id } });

  if (inscripcionesEliminadas > 0) {
    console.warn(
      `[eventos] Evento ${id} ("${actual.titulo}") eliminado por usuario ${req.user.id} `
      + `junto a ${inscripcionesEliminadas} inscripciones confirmadas.`,
    );
  }

  return res.status(200).json({ eliminado: true, inscripcionesEliminadas });
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
