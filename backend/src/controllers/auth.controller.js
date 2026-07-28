const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../utils/prisma');
const { normalizarRut } = require('../utils/rut');
const { emailValido, normalizarEmail, textoOpcional } = require('../utils/validaciones');
const { SECTORES, sectorValido } = require('../utils/sectores');

// El payload del token NO lleva nombre ni RUT a propósito: vive 7 días en
// localStorage, así que esos datos quedarían rancios en cuanto el vecino edite su
// perfil, y expondría PII sin necesidad. El frontend obtiene los datos de /auth/me.
function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, rol: user.rol },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' },
  );
}

function publicUser(user) {
  return {
    id: user.id,
    nombre: user.nombre,
    apellido: user.apellido,
    // Azúcar para las vistas; `nombre` se mantiene tal cual para no romper el
    // Navbar, el perfil ni el store de auth existentes.
    nombreCompleto: [user.nombre, user.apellido].filter(Boolean).join(' '),
    email: user.email,
    rut: user.rut,
    telefono: user.telefono,
    direccion: user.direccion,
    sector: user.sector,
    rol: user.rol,
    createdAt: user.createdAt,
    // Los usuarios migrados quedan sin apellido ni RUT. El frontend usa esto para
    // mostrarles un banner y para bloquear la inscripción a eventos, que necesita
    // nombre y apellido para el listado de asistentes.
    perfilCompleto: Boolean(user.apellido && user.rut),
  };
}

async function register(req, res) {
  const {
    nombre, apellido, email, password, rut, telefono, direccion, sector,
  } = req.body || {};

  if (!nombre || !nombre.trim()) return res.status(400).json({ error: 'El nombre es obligatorio', campo: 'nombre' });
  if (!apellido || !apellido.trim()) return res.status(400).json({ error: 'El apellido es obligatorio', campo: 'apellido' });
  if (!password) return res.status(400).json({ error: 'La contraseña es obligatoria', campo: 'password' });
  if (password.length < 6) {
    return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres', campo: 'password' });
  }

  const emailNorm = normalizarEmail(email);
  if (!emailValido(emailNorm)) {
    return res.status(400).json({ error: 'El correo no es válido', campo: 'email' });
  }

  // El RUT es obligatorio en el auto-registro del vecino: es lo que permite
  // acreditar identidad al usar los beneficios en el comercio.
  const rutNorm = normalizarRut(rut);
  if (!rutNorm) {
    return res.status(400).json({
      error: 'El RUT no es válido. Revisa el dígito verificador.',
      campo: 'rut',
    });
  }

  const sectorLimpio = textoOpcional(sector, 120);
  if (sectorLimpio && !sectorValido(sectorLimpio)) {
    return res.status(400).json({
      error: 'El sector indicado no está en la lista de la comuna',
      campo: 'sector',
      opciones: SECTORES,
    });
  }

  // Se chequean los dos unique por separado para poder decir cuál falló: con 8
  // campos, un error genérico obliga al vecino a adivinar.
  const [porEmail, porRut] = await Promise.all([
    prisma.user.findUnique({ where: { email: emailNorm } }),
    prisma.user.findUnique({ where: { rut: rutNorm } }),
  ]);
  if (porEmail) {
    return res.status(409).json({ error: 'Ya existe una cuenta con ese correo', campo: 'email' });
  }
  if (porRut) {
    return res.status(409).json({ error: 'Ya existe una cuenta con ese RUT', campo: 'rut' });
  }

  const passwordHash = await bcrypt.hash(password, 10);

  let user;
  try {
    user = await prisma.user.create({
      data: {
        nombre: nombre.trim(),
        apellido: apellido.trim(),
        email: emailNorm,
        passwordHash,
        rut: rutNorm,
        telefono: textoOpcional(telefono, 30) ?? null,
        direccion: textoOpcional(direccion, 255) ?? null,
        sector: sectorLimpio ?? null,
        rol: 'CIUDADANO',
      },
    });
  } catch (err) {
    // Carrera: dos POST simultáneos con el mismo email o RUT pasan ambos el
    // pre-chequeo de arriba. Sin este catch, el segundo caería en el handler global
    // y devolvería 500 en vez de 409.
    if (err.code === 'P2002') {
      const campo = Array.isArray(err.meta?.target)
        ? (err.meta.target.find((t) => t.includes('rut')) ? 'rut' : 'email')
        : 'email';
      return res.status(409).json({
        error: campo === 'rut'
          ? 'Ya existe una cuenta con ese RUT'
          : 'Ya existe una cuenta con ese correo',
        campo,
      });
    }
    throw err;
  }

  const token = signToken(user);
  return res.status(201).json({ token, user: publicUser(user) });
}

async function login(req, res) {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'email y password son obligatorios' });
  }

  // La migración normaliza los emails existentes a minúsculas, así que buscar
  // normalizado es correcto. Si en pre-prod hubiera colisiones y se hubiera omitido
  // ese UPDATE, esta línea dejaría fuera a los usuarios con mayúsculas.
  const user = await prisma.user.findUnique({ where: { email: normalizarEmail(email) } });
  if (!user || !user.activo) {
    return res.status(401).json({ error: 'Credenciales inválidas' });
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    return res.status(401).json({ error: 'Credenciales inválidas' });
  }

  const token = signToken(user);
  return res.json({ token, user: publicUser(user) });
}

async function me(req, res) {
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });
  return res.json({ user: publicUser(user) });
}

async function updateMe(req, res) {
  const {
    nombre, apellido, telefono, direccion, sector, rut, password, passwordActual,
  } = req.body || {};
  const updates = {};

  if (nombre !== undefined) {
    if (!nombre.trim()) return res.status(400).json({ error: 'El nombre no puede estar vacío', campo: 'nombre' });
    updates.nombre = nombre.trim();
  }

  if (apellido !== undefined) {
    if (!apellido.trim()) return res.status(400).json({ error: 'El apellido no puede estar vacío', campo: 'apellido' });
    updates.apellido = apellido.trim();
  }

  if (telefono !== undefined)  updates.telefono  = textoOpcional(telefono, 30) ?? null;
  if (direccion !== undefined) updates.direccion = textoOpcional(direccion, 255) ?? null;

  if (sector !== undefined) {
    const sectorLimpio = textoOpcional(sector, 120);
    if (sectorLimpio && !sectorValido(sectorLimpio)) {
      return res.status(400).json({
        error: 'El sector indicado no está en la lista de la comuna',
        campo: 'sector',
        opciones: SECTORES,
      });
    }
    updates.sector = sectorLimpio ?? null;
  }

  // El RUT solo se puede fijar una vez desde el perfil. Esto es lo que permite a los
  // usuarios migrados (sin RUT) poder inscribirse a eventos; cambiar uno ya guardado
  // pasa por un admin, para que nadie mute su identidad después de usar beneficios.
  const actual = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!actual) return res.status(404).json({ error: 'Usuario no encontrado' });

  if (rut !== undefined && rut !== null && String(rut).trim() !== '') {
    if (actual.rut) {
      return res.status(409).json({
        error: 'El RUT ya está registrado y no se puede modificar. Contacta a la Municipalidad si hay un error.',
        campo: 'rut',
      });
    }
    const rutNorm = normalizarRut(rut);
    if (!rutNorm) {
      return res.status(400).json({
        error: 'El RUT no es válido. Revisa el dígito verificador.',
        campo: 'rut',
      });
    }
    updates.rut = rutNorm;
  }

  if (password) {
    if (password.length < 6) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres', campo: 'password' });
    }
    if (!passwordActual) {
      return res.status(400).json({ error: 'Debes ingresar tu contraseña actual', campo: 'passwordActual' });
    }
    const ok = await bcrypt.compare(passwordActual, actual.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: 'La contraseña actual es incorrecta', campo: 'passwordActual' });
    }
    updates.passwordHash = await bcrypt.hash(password, 10);
  }

  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ error: 'No hay cambios para guardar' });
  }

  let user;
  try {
    user = await prisma.user.update({ where: { id: req.user.id }, data: updates });
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'Ya existe una cuenta con ese RUT', campo: 'rut' });
    }
    throw err;
  }

  return res.json({ user: publicUser(user) });
}

module.exports = { register, login, me, updateMe, publicUser };
