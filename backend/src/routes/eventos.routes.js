const express = require('express');
const authMiddleware = require('../middleware/auth.middleware');
const authOpcional = require('../middleware/authOpcional.middleware');
const allowRoles = require('../middleware/roles.middleware');
const { upload } = require('../utils/cloudinary');
const {
  listar, obtener, crear, actualizar, eliminar,
} = require('../controllers/eventos.controller');
const {
  inscribirse, anular, estadoInscripcion, listarAsistentes, exportarAsistentes,
} = require('../controllers/inscripciones.controller');
const { mapaButacas } = require('../controllers/butacas.controller');

const router = express.Router();

// authOpcional, no authMiddleware: la cartelera sigue siendo pública, pero el
// controlador necesita saber si hay sesión para decidir cuánto muestra.
router.get('/', authOpcional, listar);

// --- Inscripciones del usuario autenticado ---
// Declaradas antes de '/:id' por claridad; Express compara por segmentos, así que
// no habría colisión de todas formas.
router.get('/:id/inscripcion', authMiddleware, estadoInscripcion);
router.post('/:id/inscripcion', authMiddleware, inscribirse);
router.delete('/:id/inscripcion', authMiddleware, anular);

// Mapa de butacas. authMiddleware y NO authOpcional: la selección de butacas del
// teatro es parte del pase cultural, así que un anónimo no puede ni verla ni
// sondear qué queda libre. La respuesta nunca dice quién ocupa cada butaca.
router.get('/:id/butacas', authMiddleware, mapaButacas);

// --- Asistentes (gestores) ---
// Van bajo /api/eventos y no bajo /api/admin porque admin.routes.js tiene un
// `router.use(authMiddleware, allowRoles('ADMIN'))` global y el FUNCIONARIO necesita
// ver los inscritos de sus propios eventos.
router.get('/:id/asistentes', authMiddleware, allowRoles('ADMIN', 'FUNCIONARIO'), listarAsistentes);
router.get('/:id/asistentes/exportar', authMiddleware, allowRoles('ADMIN', 'FUNCIONARIO'), exportarAsistentes);

router.get('/:id', authOpcional, obtener);

router.post(
  '/',
  authMiddleware,
  allowRoles('ADMIN', 'FUNCIONARIO'),
  upload.single('imagen'),
  crear,
);

router.put(
  '/:id',
  authMiddleware,
  allowRoles('ADMIN', 'FUNCIONARIO'),
  upload.single('imagen'),
  actualizar,
);

router.delete(
  '/:id',
  authMiddleware,
  allowRoles('ADMIN'),
  eliminar,
);

module.exports = router;
