require('express-async-errors');
const express = require('express');
const cors = require('cors');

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

app.use('/api/auth', authRoutes);
app.use('/api/eventos', eventosRoutes);
app.use('/api/beneficios', beneficiosRoutes);
app.use('/api/mis-inscripciones', inscripcionesRoutes);
app.use('/api/opciones', opcionesRoutes);
app.use('/api/newsletter', newsletterPublic);
app.use('/api/admin/usuarios', usuariosRoutes);
app.use('/api/admin/suscriptores', newsletterAdmin);
app.use('/api/admin', adminRoutes);

app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

module.exports = app;
