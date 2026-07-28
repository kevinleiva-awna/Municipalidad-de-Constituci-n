const prisma = require('../utils/prisma');
const { esGestor } = require('../middleware/roles.middleware');
const { inicioDelDiaEnTz } = require('../utils/fechas');
const { textoOpcional } = require('../utils/validaciones');

const CREADOR_SELECT = { select: { id: true, nombre: true, apellido: true } };

const TIPOS_DESCUENTO = ['PORCENTAJE', 'MONTO', 'DOSXUNO', 'OTRO'];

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

// Vigencia con `inicioDelDiaEnTz` y no `new Date()`: un beneficio que vence "hoy"
// tiene que seguir válido todo el día en Chile, no expirar a mediodía.
function filtroVigencia() {
  const hoy = inicioDelDiaEnTz();
  return [
    { OR: [{ vigenteDesde: null }, { vigenteDesde: { lte: hoy } }] },
    { OR: [{ vigenteHasta: null }, { vigenteHasta: { gte: hoy } }] },
  ];
}

function beneficioFromBody(body, file) {
  const data = {};
  if (body.titulo            !== undefined) data.titulo            = body.titulo.trim();
  if (body.descripcion       !== undefined) data.descripcion       = textoOpcional(body.descripcion, 5000) ?? null;
  if (body.comercio          !== undefined) data.comercio          = body.comercio.trim();
  if (body.direccionComercio !== undefined) data.direccionComercio = textoOpcional(body.direccionComercio, 255) ?? null;
  if (body.tipoDescuento     !== undefined) data.tipoDescuento     = String(body.tipoDescuento).toUpperCase();
  if (body.valorDescuento    !== undefined) data.valorDescuento    = parseIntOrNull(body.valorDescuento);
  if (body.condiciones       !== undefined) data.condiciones       = textoOpcional(body.condiciones, 5000) ?? null;
  if (body.vigenteDesde      !== undefined) data.vigenteDesde      = parseDate(body.vigenteDesde);
  if (body.vigenteHasta      !== undefined) data.vigenteHasta      = parseDate(body.vigenteHasta);
  if (body.publicado         !== undefined) data.publicado         = body.publicado === true || body.publicado === 'true';
  if (file)                                 data.imagenUrl         = file.path;
  return data;
}

// `parcial` = true en PUT, donde los campos ausentes se dejan como están.
function validarBeneficio(data, parcial = false) {
  if (!parcial || data.titulo !== undefined) {
    if (!data.titulo) return { error: 'El título es obligatorio', campo: 'titulo' };
  }
  if (!parcial || data.comercio !== undefined) {
    if (!data.comercio) return { error: 'El comercio es obligatorio', campo: 'comercio' };
  }

  if (data.tipoDescuento !== undefined && !TIPOS_DESCUENTO.includes(data.tipoDescuento)) {
    return { error: `Tipo de descuento inválido. Opciones: ${TIPOS_DESCUENTO.join(', ')}`, campo: 'tipoDescuento' };
  }

  const tipo = data.tipoDescuento;
  if (tipo === 'PORCENTAJE') {
    if (data.valorDescuento === null || data.valorDescuento === undefined) {
      return { error: 'Indica el porcentaje de descuento', campo: 'valorDescuento' };
    }
    if (data.valorDescuento < 1 || data.valorDescuento > 100) {
      return { error: 'El porcentaje debe estar entre 1 y 100', campo: 'valorDescuento' };
    }
  } else if (tipo === 'MONTO') {
    if (data.valorDescuento === null || data.valorDescuento === undefined) {
      return { error: 'Indica el monto del descuento', campo: 'valorDescuento' };
    }
    if (data.valorDescuento <= 0) {
      return { error: 'El monto debe ser mayor que cero', campo: 'valorDescuento' };
    }
  } else if (tipo === 'DOSXUNO' || tipo === 'OTRO') {
    // Estos tipos no llevan valor numérico; se fuerza a null para que no queden
    // restos de un cambio de tipo en la edición.
    data.valorDescuento = null;
  }

  if (data.vigenteDesde && data.vigenteHasta && data.vigenteHasta < data.vigenteDesde) {
    return { error: 'La fecha de término no puede ser anterior a la de inicio', campo: 'vigenteHasta' };
  }

  return null;
}

// Único endpoint público del módulo: solo cifras agregadas, para el bloque-gancho
// bloqueado del Home. Sin títulos ni nombres de comercio.
async function resumenPublico(req, res) {
  const where = { publicado: true, AND: filtroVigencia() };
  const [total, comercios] = await Promise.all([
    prisma.beneficio.count({ where }),
    prisma.beneficio.groupBy({ by: ['comercio'], where }),
  ]);
  return res.json({ total, comercios: comercios.length });
}

async function listar(req, res) {
  const gestor = esGestor(req.user);
  const {
    q, comercio, tipoDescuento, vigentes, publicado,
  } = req.query;
  const page  = Math.max(1, parseInt(req.query.page)  || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));

  const where = {};

  // Igual que en eventos: solo un gestor puede pedir borradores.
  if (gestor) {
    if (publicado === 'true')       where.publicado = true;
    else if (publicado === 'false') where.publicado = false;
    else if (publicado !== 'all')   where.publicado = true;
  } else {
    where.publicado = true;
  }

  // El vecino ve solo vigentes por defecto; el admin puede pedir el historial
  // completo con ?vigentes=all para no perder de vista los convenios vencidos.
  const modoVigencia = vigentes === undefined ? 'true' : String(vigentes);
  if (modoVigencia !== 'all') {
    if (modoVigencia === 'false') {
      // Solo vencidos: útil para el filtro "Vencidos" del panel.
      where.vigenteHasta = { lt: inicioDelDiaEnTz() };
    } else {
      where.AND = filtroVigencia();
    }
  }

  if (comercio) where.comercio = comercio;
  if (tipoDescuento && TIPOS_DESCUENTO.includes(String(tipoDescuento).toUpperCase())) {
    where.tipoDescuento = String(tipoDescuento).toUpperCase();
  }

  const termino = (q || '').trim();
  if (termino) {
    // DIVERGENCIA CON backend/: acá NO va `mode: 'insensitive'`. Prisma solo lo
    // soporta en PostgreSQL y en MySQL lanza un error de argumento desconocido.
    // No hace falta: la colación utf8mb4_unicode_ci ya es case-insensitive.
    where.OR = [
      { titulo:      { contains: termino } },
      { comercio:    { contains: termino } },
      { descripcion: { contains: termino } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.beneficio.count({ where }),
    prisma.beneficio.findMany({
      where,
      orderBy: [{ vigenteHasta: 'asc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
      ...(gestor ? { include: { creadoPor: CREADOR_SELECT } } : {}),
    }),
  ]);

  res.setHeader('X-Total-Count', total);
  return res.json({ items, total, page, limit });
}

async function obtener(req, res) {
  const id = parseInt(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'id inválido' });

  const gestor = esGestor(req.user);
  const beneficio = await prisma.beneficio.findUnique({
    where: { id },
    ...(gestor ? { include: { creadoPor: CREADOR_SELECT } } : {}),
  });
  if (!beneficio) return res.status(404).json({ error: 'Beneficio no encontrado' });

  // Borradores: 404 para el vecino, igual criterio que en eventos.
  if (!beneficio.publicado && !gestor) {
    return res.status(404).json({ error: 'Beneficio no encontrado' });
  }

  return res.json({ beneficio });
}

async function crear(req, res) {
  const data = beneficioFromBody(req.body, req.file);
  if (data.tipoDescuento === undefined) data.tipoDescuento = 'PORCENTAJE';

  const err = validarBeneficio(data, false);
  if (err) return res.status(400).json(err);

  data.creadoPorId = req.user.id;

  const beneficio = await prisma.beneficio.create({
    data,
    include: { creadoPor: CREADOR_SELECT },
  });
  return res.status(201).json({ beneficio });
}

async function actualizar(req, res) {
  const id = parseInt(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'id inválido' });

  const actual = await prisma.beneficio.findUnique({ where: { id } });
  if (!actual) return res.status(404).json({ error: 'Beneficio no encontrado' });

  // Mismo criterio de propiedad que en eventos.
  if (req.user.rol === 'FUNCIONARIO' && actual.creadoPorId !== req.user.id) {
    return res.status(403).json({ error: 'Solo puedes editar los beneficios que creaste' });
  }

  const data = beneficioFromBody(req.body, req.file);

  // Se valida contra la mezcla de lo actual y lo que llega: si el body cambia el
  // tipo a MONTO sin mandar valor, tiene que fallar; si solo cambia el título, el
  // tipo y el valor ya guardados deben seguir siendo coherentes.
  const err = validarBeneficio({ ...actual, ...data }, true);
  if (err) return res.status(400).json(err);
  // validarBeneficio puede haber anulado el valor (DOSXUNO / OTRO); reflejarlo.
  if (data.tipoDescuento === 'DOSXUNO' || data.tipoDescuento === 'OTRO') {
    data.valorDescuento = null;
  }

  const beneficio = await prisma.beneficio.update({
    where: { id },
    data,
    include: { creadoPor: CREADOR_SELECT },
  });
  return res.json({ beneficio });
}

async function eliminar(req, res) {
  const id = parseInt(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'id inválido' });

  const actual = await prisma.beneficio.findUnique({ where: { id } });
  if (!actual) return res.status(404).json({ error: 'Beneficio no encontrado' });

  await prisma.beneficio.delete({ where: { id } });
  return res.status(204).end();
}

module.exports = {
  resumenPublico, listar, obtener, crear, actualizar, eliminar,
};
