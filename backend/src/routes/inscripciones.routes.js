const express = require('express');
const authMiddleware = require('../middleware/auth.middleware');
const { misInscripciones } = require('../controllers/inscripciones.controller');

const router = express.Router();

// Las rutas por evento (POST/DELETE/GET .../inscripcion y .../asistentes) viven en
// eventos.routes.js, anidadas bajo /api/eventos/:id. Acá va solo la vista propia del
// ciudadano, que no cuelga de un evento concreto.
router.get('/', authMiddleware, misInscripciones);

module.exports = router;
