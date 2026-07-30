const prisma = require('../utils/prisma');
const { esGestor } = require('../middleware/roles.middleware');
const { rangoMesActual, mesEnTz, MESES_ES, inicioDelDiaEnTz } = require('../utils/fechas');
const {
  cuposDeEvento, contarButacasActivas, contarReservasPorEvento, etiquetaButaca,
} = require('../utils/butacas');

// El nombre del funcionario que creó un evento NO sale al público: solo se incluye
// para ADMIN/FUNCIONARIO.
const CREADOR_SELECT = { select: { id: true, nombre: true, apellido: true } };

// El recinto sí es público: es dónde ocurre el evento.
const RECINTO_SELECT = {
  select: { id: true, nombre: true, slug: true, tieneButacas: true },
};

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

// multipart/form-data manda todo como string, así que los booleanos llegan "true".
function parseBool(v) {
  return v === true || v === 'true' || v === '1' || v === 1;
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
  if (body.publicado   !== undefined) data.publicado   = parseBool(body.publicado);
  if (file)                           data.imagenUrl   = file.path;

  // recintoId 0 (o vacío) significa "desligar del recinto", no "el recinto con id 0".
  // Hace falta un valor explícito porque el FormData del panel descarta los strings
  // vacíos, y sin sentinel no habría forma de volver un evento del teatro a un lugar
  // de texto libre.
  if (body.recintoId !== undefined) {
    const id = parseIntOrNull(body.recintoId);
    data.recintoId = id !== null && id > 0 ? id : null;
  }
  if (body.soloInscritos  !== undefined) data.soloInscritos  = parseBool(body.soloInscritos);
  if (body.requiereButaca !== undefined) data.requiereButaca = parseBool(body.requiereButaca);
  if (body.maxButacas     !== undefined) data.maxButacas     = parseIntOrNull(body.maxButacas);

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

// Coherencia entre recinto y butacas. Se valida contra la mezcla de lo guardado y lo
// que llega, porque un PUT parcial puede activar `requiereButaca` sin volver a
// mandar el `recintoId`.
//
// Además sincroniza `lugar` con el nombre del recinto: los filtros públicos y las
// tarjetas siguen mostrando `lugar`, y si quedaran desalineados el evento aparecería
// en el filtro de una sala y con las butacas de otra.
async function validarRecintoYButacas(data, actual = null) {
  const recintoId = data.recintoId !== undefined ? data.recintoId : (actual?.recintoId ?? null);
  const requiere = data.requiereButaca !== undefined
    ? data.requiereButaca
    : (actual?.requiereButaca ?? false);

  let recinto = null;
  if (recintoId !== null) {
    recinto = await prisma.recinto.findUnique({ where: { id: recintoId } });
    if (!recinto) return { error: 'El recinto indicado no existe', campo: 'recintoId' };
    if (data.lugar === undefined) data.lugar = recinto.nombre;
  }

  if (requiere) {
    if (!recinto) {
      return {
        error: 'Para pedir selección de butacas hay que elegir un recinto con butacas numeradas',
        campo: 'recintoId',
      };
    }
    if (!recinto.tieneButacas) {
      return { error: `${recinto.nombre} no tiene butacas numeradas`, campo: 'recintoId' };
    }
    if (data.maxButacas !== undefined && (data.maxButacas === null || data.maxButacas < 1)) {
      return { error: 'El máximo de butacas por inscripción debe ser al menos 1', campo: 'maxButacas' };
    }
  }

  // Cambiar de recinto o apagar las butacas cuando ya hay reservas dejaría filas de
  // InscripcionButaca apuntando a butacas de otra sala. Es un 409, no un 400: el
  // body es válido, el estado del evento es el que no lo permite.
  if (actual) {
    const cambiaRecinto = data.recintoId !== undefined && data.recintoId !== actual.recintoId;
    const apagaButacas = actual.requiereButaca && requiere === false;
    if (cambiaRecinto || apagaButacas) {
      const reservas = await prisma.inscripcionButaca.count({ where: { eventoId: actual.id } });
      if (reservas > 0) {
        return {
          conflicto: cambiaRecinto
            ? `Este evento ya tiene ${reservas} butacas reservadas: no se puede cambiar de recinto. `
              + 'Anula las inscripciones o crea un evento nuevo.'
            : `Este evento ya tiene ${reservas} butacas reservadas: no se puede desactivar la `
              + 'selección de butacas. Anula las inscripciones primero.',
        };
      }
    }
  }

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

// Anexa el bloque `cupos` a una lista de eventos. Para los que exigen butacas el
// aforo son las butacas activas del recinto y los "inscritos" son personas sentadas,
// no inscripciones (ver utils/butacas.js).
async function conCupos(eventos) {
  if (!eventos.length) return [];

  const ids = eventos.map((e) => e.id);
  const conButacas = eventos.filter((e) => e.requiereButaca);

  const [inscritosPorEvento, reservasPorEvento, butacasPorRecinto] = await Promise.all([
    contarInscritos(ids),
    contarReservasPorEvento(conButacas.map((e) => e.id)),
    contarButacasActivas(conButacas.map((e) => e.recintoId)),
  ]);

  return eventos.map((e) => ({
    ...e,
    cupos: cuposDeEvento(e, {
      inscripciones: inscritosPorEvento.get(e.id) || 0,
      butacasOcupadas: reservasPorEvento.get(e.id) || 0,
      butacasActivas: e.recintoId === null ? null : (butacasPorRecinto.get(e.recintoId) ?? 0),
    }),
  }));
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

  // Los exclusivos del pase cultural están bloqueados aunque caigan dentro del mes
  // visible, así que entran al teaser desde hoy y no desde el corte de mes. Sin
  // esto, un evento del teatro de este mes desaparecía del conteo y el vecino no
  // tenía cómo enterarse de que existe.
  const hoy = inicioDelDiaEnTz();
  const gteExclusivos = rangoFecha.gte && rangoFecha.gte > hoy ? rangoFecha.gte : hoy;

  const where = {
    ...whereBase,
    ...(rangoFecha.lte ? { fecha: { lte: rangoFecha.lte } } : {}),
    OR: [
      { fecha: { gte } },
      { soloInscritos: true, fecha: { gte: gteExclusivos } },
    ],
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
    // Segundo candado, independiente de la fecha: los eventos exclusivos del pase
    // cultural no salen nunca sin sesión, ni aunque caigan en el mes visible. Es lo
    // que pidió la Dirección de Cultura para el teatro.
    whereVisible.soloInscritos = false;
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
      include: {
        recinto: RECINTO_SELECT,
        ...(gestor ? { creadoPor: CREADOR_SELECT } : {}),
      },
    }),
  ]);

  const items = await conCupos(eventos);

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
    include: {
      recinto: RECINTO_SELECT,
      ...(gestor ? { creadoPor: CREADOR_SELECT } : {}),
    },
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
  //
  // `soloInscritos` da el mismo 403 pero sin mirar la fecha: es un evento reservado
  // a los vecinos del pase cultural.
  if (!req.user && (evento.soloInscritos || evento.fecha >= rangoMesActual().fin)) {
    return res.status(403).json({
      error: evento.soloInscritos
        ? 'Este evento es exclusivo para vecinos inscritos en el pase cultural'
        : 'Este evento es parte de la cartelera completa, disponible para vecinos registrados',
      codigo: 'REQUIERE_CUENTA',
      // Distingue las dos pantallas del frontend: la cartelera recortada por fecha
      // se desbloquea sola el mes que viene; la exclusiva, nunca sin cuenta.
      exclusivo: evento.soloInscritos,
    });
  }

  const [conCuposEvento] = await conCupos([evento]);

  const miInscripcion = req.user
    ? await prisma.inscripcion.findUnique({
      where: { eventoId_usuarioId: { eventoId: id, usuarioId: req.user.id } },
      select: {
        id: true,
        estado: true,
        createdAt: true,
        butacas: {
          select: {
            id: true,
            nombre: true,
            butaca: { select: { id: true, fila: true, numero: true, bloque: true, tipo: true } },
          },
        },
      },
    })
    : null;

  const confirmada = miInscripcion && miInscripcion.estado === 'CONFIRMADA' ? miInscripcion : null;

  return res.json({
    evento: conCuposEvento,
    miInscripcion: confirmada && {
      ...confirmada,
      // Aplanado para el frontend: "F12" es como se lee la butaca en el plano.
      butacas: confirmada.butacas
        .map((r) => ({
          id: r.butaca.id,
          etiqueta: etiquetaButaca(r.butaca),
          fila: r.butaca.fila,
          numero: r.butaca.numero,
          tipo: r.butaca.tipo,
          nombre: r.nombre,
        }))
        .sort((a, b) => a.fila.localeCompare(b.fila) || a.numero - b.numero),
    },
  });
}

async function crear(req, res) {
  const data = eventoFromBody(req.body, req.file);

  // El recinto se valida antes que los obligatorios: rellena `lugar` con el nombre
  // del recinto, así que elegir "Teatro Municipal" ya satisface el campo.
  const errRecinto = await validarRecintoYButacas(data);
  if (errRecinto) return res.status(400).json(errRecinto);

  const err = validarCreacion(data);
  if (err) return res.status(400).json({ error: err });

  data.creadoPorId = req.user.id;

  const evento = await prisma.evento.create({
    data,
    include: { creadoPor: CREADOR_SELECT, recinto: RECINTO_SELECT },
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

  const errRecinto = await validarRecintoYButacas(data, actual);
  if (errRecinto) {
    // `conflicto` = el body es válido pero el estado del evento no permite el cambio
    // (ya hay butacas reservadas).
    if (errRecinto.conflicto) {
      return res.status(409).json({ error: errRecinto.conflicto, codigo: 'BUTACAS_RESERVADAS' });
    }
    return res.status(400).json(errRecinto);
  }

  const evento = await prisma.evento.update({
    where: { id },
    data,
    include: { creadoPor: CREADOR_SELECT, recinto: RECINTO_SELECT },
  });
  return res.json({ evento });
}

async function eliminar(req, res) {
  const id = parseInt(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'id inválido' });

  const actual = await prisma.evento.findUnique({ where: { id } });
  if (!actual) return res.status(404).json({ error: 'Evento no encontrado' });

  // Borrar el evento arrastra sus inscripciones y sus butacas reservadas
  // (onDelete: Cascade). Se devuelven los conteos para que el panel pueda advertirlo
  // y quede en el log del servidor.
  const [inscripcionesEliminadas, butacasLiberadas] = await Promise.all([
    prisma.inscripcion.count({ where: { eventoId: id, estado: 'CONFIRMADA' } }),
    prisma.inscripcionButaca.count({ where: { eventoId: id } }),
  ]);

  await prisma.evento.delete({ where: { id } });

  if (inscripcionesEliminadas > 0 || butacasLiberadas > 0) {
    console.warn(
      `[eventos] Evento ${id} ("${actual.titulo}") eliminado por usuario ${req.user.id} `
      + `junto a ${inscripcionesEliminadas} inscripciones confirmadas y `
      + `${butacasLiberadas} butacas reservadas.`,
    );
  }

  return res.status(200).json({ eliminado: true, inscripcionesEliminadas, butacasLiberadas });
}

module.exports = { listar, obtener, crear, actualizar, eliminar };
