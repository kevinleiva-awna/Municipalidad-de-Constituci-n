const express = require('express');
const { SECTORES } = require('../utils/sectores');
const prisma = require('../utils/prisma');

const router = express.Router();

// Público: el formulario de registro necesita poblar el <select> de sector antes de
// que exista sesión. Es la única fuente de verdad de la lista, así el frontend no
// mantiene una copia que se desincronice.
router.get('/sectores', (req, res) => res.json({ sectores: SECTORES }));

// Público: los recintos culturales son información pública (dónde ocurren los
// eventos) y el filtro de la cartelera los usa sin sesión. NO expone butacas: para
// eso está /eventos/:id/butacas, que exige cuenta.
router.get('/recintos', async (req, res) => {
  const recintos = await prisma.recinto.findMany({
    where: { activo: true },
    orderBy: { nombre: 'asc' },
    select: { id: true, nombre: true, slug: true, direccion: true, tieneButacas: true },
  });
  return res.json({ recintos });
});

module.exports = router;
