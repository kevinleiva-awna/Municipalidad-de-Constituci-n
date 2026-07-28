const bcrypt = require('bcryptjs');
const { format } = require('@fast-csv/format');
const prisma = require('../utils/prisma');
const { normalizarRut, formatearRut } = require('../utils/rut');
const {
  emailValido, normalizarEmail, textoOpcional, sanitizarCsv,
} = require('../utils/validaciones');
const { SECTORES, sectorValido } = require('../utils/sectores');

const PUBLIC_SELECT = {
  id: true,
  nombre: true,
  apellido: true,
  email: true,
  rut: true,
  telefono: true,
  direccion: true,
  sector: true,
  rol: true,
  activo: true,
  createdAt: true,
};

const ROLES_VALIDOS = ['ADMIN', 'FUNCIONARIO', 'CIUDADANO'];

function generarPassword(len = 12) {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += alfabeto[Math.floor(Math.random() * alfabeto.length)];
  }
  return out;
}

async function listar(req, res) {
  const usuarios = await prisma.user.findMany({
    select: PUBLIC_SELECT,
    orderBy: { id: 'asc' },
  });
  return res.json({ usuarios });
}

async function crearFuncionario(req, res) {
  const {
    nombre, apellido, email, rol, rut, telefono, direccion, sector,
  } = req.body || {};
  if (!nombre || !nombre.trim() || !email) {
    return res.status(400).json({ error: 'nombre y email son obligatorios' });
  }

  const emailNorm = normalizarEmail(email);
  if (!emailValido(emailNorm)) {
    return res.status(400).json({ error: 'El correo no es válido', campo: 'email' });
  }

  const rolFinal = rol && ROLES_VALIDOS.includes(rol) ? rol : 'FUNCIONARIO';

  // A diferencia del auto-registro del vecino, acá el RUT es OPCIONAL: los
  // funcionarios no necesitan acreditar identidad para usar beneficios.
  let rutNorm = null;
  if (rut !== undefined && rut !== null && String(rut).trim() !== '') {
    rutNorm = normalizarRut(rut);
    if (!rutNorm) {
      return res.status(400).json({ error: 'El RUT no es válido', campo: 'rut' });
    }
  }

  const sectorLimpio = textoOpcional(sector, 120);
  if (sectorLimpio && !sectorValido(sectorLimpio)) {
    return res.status(400).json({ error: 'Sector inválido', campo: 'sector', opciones: SECTORES });
  }

  const existente = await prisma.user.findUnique({ where: { email: emailNorm } });
  if (existente) {
    return res.status(409).json({ error: 'Ya existe una cuenta con ese correo', campo: 'email' });
  }
  if (rutNorm) {
    const porRut = await prisma.user.findUnique({ where: { rut: rutNorm } });
    if (porRut) {
      return res.status(409).json({ error: 'Ya existe una cuenta con ese RUT', campo: 'rut' });
    }
  }

  const passwordTemporal = generarPassword(12);
  const passwordHash = await bcrypt.hash(passwordTemporal, 10);

  let user;
  try {
    user = await prisma.user.create({
      data: {
        nombre: nombre.trim(),
        apellido: textoOpcional(apellido, 191) ?? null,
        email: emailNorm,
        rol: rolFinal,
        rut: rutNorm,
        telefono: textoOpcional(telefono, 30) ?? null,
        direccion: textoOpcional(direccion, 255) ?? null,
        sector: sectorLimpio ?? null,
        passwordHash,
        activo: true,
      },
      select: PUBLIC_SELECT,
    });
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'El correo o el RUT ya están registrados' });
    }
    throw err;
  }

  return res.status(201).json({ user, passwordTemporal });
}

// Reportería territorial: es lo que justifica pedirle el sector al vecino.
async function exportarUsuarios(req, res) {
  const fecha = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="usuarios-${fecha}.csv"`);

  const csv = format({ headers: true, writeBOM: true });
  csv.pipe(res);

  const [usuarios, porUsuario] = await Promise.all([
    prisma.user.findMany({ select: PUBLIC_SELECT, orderBy: { id: 'asc' } }),
    prisma.inscripcion.groupBy({
      by: ['usuarioId'],
      where: { estado: 'CONFIRMADA' },
      _count: { id: true },
    }),
  ]);
  const inscripcionesPorUsuario = new Map(porUsuario.map((g) => [g.usuarioId, g._count.id]));

  for (const u of usuarios) {
    csv.write({
      id: u.id,
      // sanitizarCsv en todo texto que escribe el vecino: Excel ejecuta como fórmula
      // cualquier celda que empiece con = + - @.
      nombre: sanitizarCsv(u.nombre),
      apellido: sanitizarCsv(u.apellido || ''),
      email: u.email,
      rut: u.rut ? formatearRut(u.rut) : '',
      telefono: sanitizarCsv(u.telefono || ''),
      direccion: sanitizarCsv(u.direccion || ''),
      sector: sanitizarCsv(u.sector || ''),
      rol: u.rol,
      activo: u.activo ? 'sí' : 'no',
      inscripciones_confirmadas: inscripcionesPorUsuario.get(u.id) || 0,
      fecha_registro: u.createdAt.toISOString(),
    });
  }

  csv.end();
}

async function cambiarRol(req, res) {
  const id = parseInt(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'id inválido' });

  const { rol } = req.body || {};
  if (!ROLES_VALIDOS.includes(rol)) {
    return res.status(400).json({ error: 'Rol inválido' });
  }

  if (req.user.id === id && rol !== 'ADMIN') {
    return res.status(400).json({ error: 'No puedes quitarte tu propio rol ADMIN' });
  }

  const actual = await prisma.user.findUnique({ where: { id } });
  if (!actual) return res.status(404).json({ error: 'Usuario no encontrado' });

  const user = await prisma.user.update({
    where: { id },
    data: { rol },
    select: PUBLIC_SELECT,
  });
  return res.json({ user });
}

async function desactivar(req, res) {
  const id = parseInt(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'id inválido' });

  if (req.user.id === id) {
    return res.status(400).json({ error: 'No puedes desactivar tu propia cuenta' });
  }

  const actual = await prisma.user.findUnique({ where: { id } });
  if (!actual) return res.status(404).json({ error: 'Usuario no encontrado' });

  const user = await prisma.user.update({
    where: { id },
    data: { activo: false },
    select: PUBLIC_SELECT,
  });
  return res.json({ user });
}

async function reactivar(req, res) {
  const id = parseInt(req.params.id);
  if (!Number.isFinite(id)) return res.status(400).json({ error: 'id inválido' });

  const actual = await prisma.user.findUnique({ where: { id } });
  if (!actual) return res.status(404).json({ error: 'Usuario no encontrado' });

  const user = await prisma.user.update({
    where: { id },
    data: { activo: true },
    select: PUBLIC_SELECT,
  });
  return res.json({ user });
}

module.exports = {
  listar, crearFuncionario, exportarUsuarios, cambiarRol, desactivar, reactivar,
};
