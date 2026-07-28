const express = require('express');
const authMiddleware = require('../middleware/auth.middleware');
const allowRoles = require('../middleware/roles.middleware');
const { upload } = require('../utils/cloudinary');
const {
  resumenPublico, listar, obtener, crear, actualizar, eliminar,
} = require('../controllers/beneficios.controller');

const router = express.Router();

// Único endpoint público: solo cifras agregadas ({ total, comercios }) para el
// bloque-gancho del Home. Declarado ANTES del router.use de abajo.
router.get('/resumen', resumenPublico);

// A partir de aquí todo exige sesión: el requisito es que un visitante anónimo no
// pueda leer los beneficios por API, no solo que no los vea en la interfaz.
router.use(authMiddleware);

router.get('/', listar);
router.get('/:id', obtener);

router.post(
  '/',
  allowRoles('ADMIN', 'FUNCIONARIO'),
  upload.single('imagen'),
  crear,
);

router.put(
  '/:id',
  allowRoles('ADMIN', 'FUNCIONARIO'),
  upload.single('imagen'),
  actualizar,
);

router.delete(
  '/:id',
  allowRoles('ADMIN'),
  eliminar,
);

module.exports = router;
