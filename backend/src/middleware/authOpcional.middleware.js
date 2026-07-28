const jwt = require('jsonwebtoken');

// Identifica al usuario si trae un Bearer válido; si no lo trae, o está vencido,
// deja pasar como anónimo (req.user queda undefined). NUNCA responde 401 — de eso
// depende que la cartelera pública siga siendo pública.
//
// Va en un archivo aparte y no como variante de auth.middleware.js porque 5
// archivos de rutas hacen `require('../middleware/auth.middleware')` esperando
// una función; convertir ese export en un objeto los rompe todos.
//
// Efecto colateral a tener en cuenta: un token vencido en localStorage degrada al
// usuario a anónimo en silencio, mientras el frontend cree que hay sesión. Por eso
// GET /api/eventos devuelve el campo `acceso`, para que el cliente detecte el
// desajuste y avise "tu sesión expiró" en vez de mostrar una cartelera recortada.
function authOpcional(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return next();

  try {
    req.user = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET);
  } catch (err) {
    // Token inválido o expirado: se continúa como anónimo, sin error.
  }
  next();
}

module.exports = authOpcional;
