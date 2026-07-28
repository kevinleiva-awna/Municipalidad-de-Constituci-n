const { format } = require('@fast-csv/format');
const prisma = require('../utils/prisma');
const { inicioDelDiaEnTz } = require('../utils/fechas');
const { sanitizarCsv } = require('../utils/validaciones');

async function exportarEventos(req, res) {
  const fecha = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="eventos-${fecha}.csv"`);

  const csv = format({ headers: true, writeBOM: true });
  csv.pipe(res);

  const [eventos, porEvento] = await Promise.all([
    prisma.evento.findMany({
      include: { creadoPor: { select: { nombre: true, apellido: true } } },
      orderBy: { fecha: 'asc' },
    }),
    prisma.inscripcion.groupBy({
      by: ['eventoId'],
      where: { estado: 'CONFIRMADA' },
      _count: { id: true },
    }),
  ]);
  const inscritosPorEvento = new Map(porEvento.map((g) => [g.eventoId, g._count.id]));

  for (const e of eventos) {
    const inscritos = inscritosPorEvento.get(e.id) || 0;
    csv.write({
      id: e.id,
      // sanitizarCsv: Excel ejecuta como fórmula toda celda que empiece con = + - @.
      titulo: sanitizarCsv(e.titulo),
      fecha: e.fecha.toISOString(),
      fecha_fin: e.fechaFin ? e.fechaFin.toISOString() : '',
      lugar: sanitizarCsv(e.lugar),
      categoria: sanitizarCsv(e.categoria),
      tipo: e.tipo,
      artista: sanitizarCsv(e.artista || ''),
      organizador: sanitizarCsv(e.organizador || ''),
      aforo: e.aforo ?? '',
      inscritos,
      ocupacion_pct: e.aforo ? Math.round((inscritos / e.aforo) * 100) : '',
      valor_clp: e.valor ?? 0,
      publicado: e.publicado ? 'sí' : 'no',
      creado_por: sanitizarCsv([e.creadoPor?.nombre, e.creadoPor?.apellido].filter(Boolean).join(' ')),
      imagen_url: e.imagenUrl || '',
      creado_en: e.createdAt.toISOString(),
    });
  }

  csv.end();
}

async function stats(req, res) {
  const ahora = new Date();
  const en7dias = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const en30dias = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  const hace7dias = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const hoy = inicioDelDiaEnTz();

  const vigenteAhora = [
    { OR: [{ vigenteDesde: null }, { vigenteDesde: { lte: hoy } }] },
    { OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: hoy } }] },
  ];

  const [
    totalEventos,
    eventosPublicados,
    totalUsuarios,
    usuariosActivos,
    porRol,
    porCategoria,
    proximos7,
    proximos30,
    proximosLista,
    inscripcionesConfirmadas,
    inscripcionesCanceladas,
    inscripcionesUltimos7,
    topPorEvento,
    eventosConAforo,
    vecinosTotal,
    vecinosConRut,
    vecinosConTelefono,
    vecinosPerfilIncompleto,
    porSector,
    beneficiosTotal,
    beneficiosPublicados,
    beneficiosVigentes,
  ] = await Promise.all([
    prisma.evento.count(),
    prisma.evento.count({ where: { publicado: true } }),
    prisma.user.count(),
    prisma.user.count({ where: { activo: true } }),
    prisma.user.groupBy({ by: ['rol'], _count: { id: true } }),
    prisma.evento.groupBy({
      by: ['categoria'],
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
    }),
    prisma.evento.count({ where: { publicado: true, fecha: { gte: ahora, lte: en7dias } } }),
    prisma.evento.count({ where: { publicado: true, fecha: { gte: ahora, lte: en30dias } } }),
    prisma.evento.findMany({
      where: { publicado: true, fecha: { gte: ahora } },
      orderBy: { fecha: 'asc' },
      take: 5,
      include: { creadoPor: { select: { id: true, nombre: true, apellido: true } } },
    }),
    prisma.inscripcion.count({ where: { estado: 'CONFIRMADA' } }),
    prisma.inscripcion.count({ where: { estado: 'CANCELADA' } }),
    prisma.inscripcion.count({ where: { estado: 'CONFIRMADA', createdAt: { gte: hace7dias } } }),
    prisma.inscripcion.groupBy({
      by: ['eventoId'],
      where: { estado: 'CONFIRMADA' },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
      take: 5,
    }),
    // Solo eventos futuros con aforo definido: la ocupación de eventos pasados no es
    // accionable para la Municipalidad.
    prisma.evento.findMany({
      where: { publicado: true, fecha: { gte: ahora }, aforo: { not: null } },
      select: { id: true, aforo: true },
    }),
    prisma.user.count({ where: { rol: 'CIUDADANO' } }),
    prisma.user.count({ where: { rol: 'CIUDADANO', rut: { not: null } } }),
    prisma.user.count({ where: { rol: 'CIUDADANO', telefono: { not: null } } }),
    prisma.user.count({
      where: { rol: 'CIUDADANO', OR: [{ apellido: null }, { rut: null }] },
    }),
    prisma.user.groupBy({
      by: ['sector'],
      where: { rol: 'CIUDADANO' },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
    }),
    prisma.beneficio.count(),
    prisma.beneficio.count({ where: { publicado: true } }),
    prisma.beneficio.count({ where: { publicado: true, AND: vigenteAhora } }),
  ]);

  const usuariosPorRol = porRol.reduce((acc, r) => {
    acc[r.rol] = r._count.id;
    return acc;
  }, { ADMIN: 0, FUNCIONARIO: 0, CIUDADANO: 0 });

  const totalParaPorcentaje = totalEventos || 1;
  const eventosPorCategoria = porCategoria.map((c) => ({
    nombre: c.categoria,
    cantidad: c._count.id,
    porcentaje: Math.round((c._count.id / totalParaPorcentaje) * 100),
  }));

  // Top 5 eventos por inscritos: un groupBy para el ranking y un findMany para los
  // títulos, mismo estilo de dos queries que ya usa este archivo.
  const idsTop = topPorEvento.map((g) => g.eventoId);
  const eventosTop = idsTop.length
    ? await prisma.evento.findMany({
      where: { id: { in: idsTop } },
      select: { id: true, titulo: true, fecha: true, aforo: true },
    })
    : [];
  const eventoPorId = new Map(eventosTop.map((e) => [e.id, e]));
  const topEventos = topPorEvento
    .map((g) => {
      const e = eventoPorId.get(g.eventoId);
      if (!e) return null;
      return {
        id: e.id,
        titulo: e.titulo,
        fecha: e.fecha,
        aforo: e.aforo,
        inscritos: g._count.id,
        ocupacion: e.aforo ? Math.round((g._count.id / e.aforo) * 100) : null,
      };
    })
    .filter(Boolean);

  // Ocupación promedio de los próximos eventos con aforo.
  let ocupacionPromedioProximos = null;
  if (eventosConAforo.length) {
    const inscritosPorEventoFuturo = await prisma.inscripcion.groupBy({
      by: ['eventoId'],
      where: { estado: 'CONFIRMADA', eventoId: { in: eventosConAforo.map((e) => e.id) } },
      _count: { id: true },
    });
    const mapa = new Map(inscritosPorEventoFuturo.map((g) => [g.eventoId, g._count.id]));
    const suma = eventosConAforo.reduce((acc, e) => {
      const ocupados = mapa.get(e.id) || 0;
      return acc + Math.min(100, Math.round((ocupados / e.aforo) * 100));
    }, 0);
    ocupacionPromedioProximos = Math.round(suma / eventosConAforo.length);
  }

  // groupBy sobre una columna nullable devuelve un grupo con sector: null; se
  // etiqueta para que el dashboard no muestre "null".
  const vecinosPorSector = porSector.map((s) => ({
    sector: s.sector || 'Sin especificar',
    cantidad: s._count.id,
  }));

  // Inscritos de los próximos eventos, para mostrar ocupación en el dashboard.
  const inscritosProximos = proximosLista.length
    ? await prisma.inscripcion.groupBy({
      by: ['eventoId'],
      where: { estado: 'CONFIRMADA', eventoId: { in: proximosLista.map((e) => e.id) } },
      _count: { id: true },
    })
    : [];
  const mapaProximos = new Map(inscritosProximos.map((g) => [g.eventoId, g._count.id]));

  return res.json({
    eventos: {
      total: totalEventos,
      publicados: eventosPublicados,
      borradores: totalEventos - eventosPublicados,
      proximos7dias: proximos7,
      proximos30dias: proximos30,
    },
    usuarios: {
      total: totalUsuarios,
      activos: usuariosActivos,
      porRol: usuariosPorRol,
    },
    inscripciones: {
      total: inscripcionesConfirmadas + inscripcionesCanceladas,
      confirmadas: inscripcionesConfirmadas,
      canceladas: inscripcionesCanceladas,
      ultimos7dias: inscripcionesUltimos7,
      ocupacionPromedioProximos,
      topEventos,
    },
    vecinos: {
      total: vecinosTotal,
      conRut: vecinosConRut,
      conTelefono: vecinosConTelefono,
      perfilIncompleto: vecinosPerfilIncompleto,
      porSector: vecinosPorSector,
    },
    beneficios: {
      total: beneficiosTotal,
      publicados: beneficiosPublicados,
      vigentes: beneficiosVigentes,
    },
    eventosPorCategoria,
    proximosEventos: proximosLista.map((e) => ({
      ...e,
      inscritos: mapaProximos.get(e.id) || 0,
    })),
  });
}

module.exports = { stats, exportarEventos };
