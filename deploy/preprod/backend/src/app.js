require('express-async-errors');
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const authRoutes = require('./routes/auth.routes');
const eventosRoutes = require('./routes/eventos.routes');
const usuariosRoutes = require('./routes/usuarios.routes');
const adminRoutes = require('./routes/admin.routes');
const beneficiosRoutes = require('./routes/beneficios.routes');
const inscripcionesRoutes = require('./routes/inscripciones.routes');
const opcionesRoutes = require('./routes/opciones.routes');
const { router: newsletterPublic, adminRouter: newsletterAdmin } = require('./routes/newsletter.routes');
// DIVERGENCIA CON backend/: pre-prod guarda las imágenes en el filesystem local en
// vez de Cloudinary, así que sirve /uploads como estático (ver más abajo).
const { UPLOAD_DIR } = require('./utils/storage');
const prisma = require('./utils/prisma');

const app = express();

app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true,
  exposedHeaders: ['X-Total-Count'],
}));
app.use(express.json());

// Servir imágenes subidas (pre-prod usa filesystem local en vez de Cloudinary).
// Cacheo agresivo: los filenames incluyen timestamp+random, son inmutables.
app.use('/uploads', express.static(UPLOAD_DIR, {
  maxAge: '30d',
  fallthrough: false,
}));

app.get('/api/health', (req, res) => res.json({ ok: true }));

// Reinicio remoto. VA ANTES de la puerta de disponibilidad a propósito: tiene que
// funcionar con la base caída, que es justo cuando hace falta reiniciar.
app.use('/api/_mantenimiento', require('./routes/mantenimiento.routes'));

// Puerta de disponibilidad de la base.
//
// Toda ruta de /api que consulte datos espera la MISMA promesa de conexión (ver
// utils/prisma.js). Eso serializa el arranque del motor de Prisma: sin esto, dos
// consultas simultáneas como primeras del proceso lo matan con
// "PANIC: timer has gone away".
//
// /api/health queda fuera a propósito: es la sonda que usa el panel para saber si
// el proceso está vivo, y tiene que responder aunque la base esté caída.
app.use('/api', async (req, res, next) => {
  if (req.path === '/health') return next();

  try {
    await prisma.conectar();
    return next();
  } catch (err) {
    console.error('[api] base no disponible:', err.message);
    return res.status(503).json({ error: 'Base de datos no disponible' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/eventos', eventosRoutes);
app.use('/api/beneficios', beneficiosRoutes);
app.use('/api/mis-inscripciones', inscripcionesRoutes);
app.use('/api/opciones', opcionesRoutes);
app.use('/api/newsletter', newsletterPublic);
app.use('/api/admin/usuarios', usuariosRoutes);
app.use('/api/admin/suscriptores', newsletterAdmin);
app.use('/api/admin', adminRoutes);

// --- SPA: solo si el build del frontend viaja dentro del bundle ---
//
// DIVERGENCIA ENTRE ENTORNOS. En cPanel la SPA la sirve Apache desde public_html
// y este backend solo expone /api y /uploads. En Hostinger no hay tal cosa: el
// proceso Node atiende TODO el dominio, así que la SPA tiene que salir de acá o
// la raíz del sitio devuelve el 404 JSON de más abajo.
//
// El bloque se activa solo si existe `public/index.html`. Sin esa carpeta —que es
// el caso del bundle de cPanel— no hace nada y el comportamiento es idéntico al
// de antes.
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

if (fs.existsSync(path.join(PUBLIC_DIR, 'index.html'))) {
  app.use(express.static(PUBLIC_DIR, {
    index: false, // el catch-all de abajo se encarga de "/"
    maxAge: '1y',
    setHeaders: (res, filePath) => {
      // Los assets llevan hash en el nombre (Vite), así que un año es seguro.
      // El service worker y el manifest NO: son el mecanismo por el que la PWA
      // detecta que hay versión nueva. Cacheados, el vecino queda clavado en la
      // versión vieja hasta que limpie el navegador.
      if (/(sw\.js|registerSW\.js|manifest\.webmanifest)$/.test(filePath)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
    },
  }));

  // Cualquier GET que no sea de la API ni de /uploads cae en index.html, para que
  // las rutas de Vue Router (/admin/eventos, /evento/12) funcionen al recargar.
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();

    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });
}

app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

module.exports = app;
