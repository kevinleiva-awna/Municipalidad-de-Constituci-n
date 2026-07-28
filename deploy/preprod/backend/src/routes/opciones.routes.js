const express = require('express');
const { SECTORES } = require('../utils/sectores');

const router = express.Router();

// Público: el formulario de registro necesita poblar el <select> de sector antes de
// que exista sesión. Es la única fuente de verdad de la lista, así el frontend no
// mantiene una copia que se desincronice.
router.get('/sectores', (req, res) => res.json({ sectores: SECTORES }));

module.exports = router;
