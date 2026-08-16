// Entry point para cPanel Node.js App / Hostinger (Application startup file: app.js)
// Mantiene la misma lógica que src/server.js pero en la raíz para que el panel lo encuentre.

require('dotenv').config();

const expressApp = require('./src/app');
const prisma = require('./src/utils/prisma');

const PORT = process.env.PORT || 3001;

// ⚠️  `listen()` VA PRIMERO. No poner nada bloqueante antes.
//
//     Hostinger da 3 segundos para que la app escuche; si se pasa, aborta el
//     arranque con "App did not call listen() within 3 seconds" y deja el dominio
//     en 503. Un `await prisma.$connect()` antes del listen se come ese
//     presupuesto en cuanto la base tarda o está mal configurada. Verificado:
//     una versión anterior de este archivo conectaba primero, con reintentos, y
//     tumbaba el sitio entero cuando `DATABASE_URL` venía mal.
//
//     La conexión se calienta después, en segundo plano. Las rutas que consultan
//     la base esperan esa misma promesa en src/app.js, así que no hay carrera de
//     inicialización y el proceso nunca queda a medias: si la base falla, la SPA
//     y /api/health siguen respondiendo y el resto devuelve 503 con mensaje
//     claro, en vez de caerse el dominio completo.
expressApp.listen(PORT, () => {
  console.log(`[api] escuchando en puerto ${PORT}`);

  prisma.conectar()
    .then(() => console.log('[api] conexión a la base establecida'))
    .catch((err) => console.error('[api] sin conexión a la base:', err.message));
});
