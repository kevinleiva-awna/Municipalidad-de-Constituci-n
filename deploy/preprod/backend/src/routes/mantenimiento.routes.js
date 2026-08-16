// Reinicio remoto del proceso.
//
// POR QUÉ EXISTE: en Hostinger el proceso Node corre en un contexto que la sesión
// SSH no ve (`pgrep` no lo encuentra aunque el sitio funcione), así que no hay
// forma de reiniciarlo sin entrar al panel. Sin esto, actualizar el backend por
// SSH es inútil: los archivos nuevos quedan en disco y el proceso sigue con el
// código viejo en memoria. Medido el 2026-08-16: llevaba 20 horas corriendo sin
// reciclar, no hay reinicio por inactividad.
//
// Con esto el despliegue por SSH queda: copiar archivos -> llamar a esta ruta.
//
// ⚠️  NO ES UN ENDPOINT DE ADMINISTRACIÓN NORMAL. No usa el JWT de la app: tiene
//     que funcionar aunque la base esté caída, que es justo cuando hace falta
//     reiniciar. Por eso lleva su propio token y se monta ANTES de la puerta de
//     disponibilidad de /api en src/app.js.

const crypto = require('crypto');
const express = require('express');
const prisma = require('../utils/prisma');

const router = express.Router();

const TOKEN = process.env.RESTART_TOKEN || '';

// ⚠️  Sin RESTART_TOKEN la ruta queda DESHABILITADA, no abierta. No es un detalle:
//     sin token sería un botón público para tumbar el sitio en bucle.
if (!TOKEN) {
  console.warn('[api] reinicio remoto deshabilitado: falta RESTART_TOKEN');
}

// Comparación en tiempo constante, para no filtrar el token carácter a carácter
// midiendo cuánto tarda en fallar. Se hashea antes porque `timingSafeEqual` exige
// buffers del mismo largo y comparar largos filtraría el tamaño del token.
function tokenValido(recibido) {
  if (!TOKEN || typeof recibido !== 'string' || recibido.length === 0) return false;

  const a = crypto.createHash('sha256').update(recibido).digest();
  const b = crypto.createHash('sha256').update(TOKEN).digest();
  return crypto.timingSafeEqual(a, b);
}

router.post('/reiniciar', (req, res) => {
  // El token viaja en cabecera, nunca en la URL: las query strings quedan en los
  // logs de acceso del servidor y en el historial de cualquier proxy.
  if (!tokenValido(req.get('X-Restart-Token'))) {
    // 404 y no 401, tanto si la ruta está deshabilitada como si el token es
    // incorrecto: no hay razón para confirmarle a un desconocido que existe.
    if (TOKEN) console.warn('[api] intento de reinicio rechazado');
    return res.status(404).json({ error: 'Ruta no encontrada' });
  }

  console.log('[api] reinicio solicitado, saliendo para que el supervisor relance');
  res.status(202).json({ ok: true, mensaje: 'Reiniciando' });

  // Salir recién cuando la respuesta terminó de escribirse, o el cliente recibe
  // una conexión cortada y no sabe si el reinicio se aceptó.
  res.on('finish', () => {
    // ⚠️  Código 1 y no 0. Está verificado que el supervisor de Hostinger relanza
    //     el proceso tras una salida con error: lo hizo una decena de veces el
    //     2026-08-15, cuando una versión de app.js fallaba al conectar y salía
    //     con exit(1). Que también relance tras una salida limpia NO está
    //     comprobado, y si no lo hiciera el sitio quedaría caído hasta que
    //     alguien entre al panel. Ante la duda, el camino ya observado.
    const salir = () => process.exit(1);

    // Cerrar el pool antes de salir, para no dejar conexiones colgando del lado
    // de MySQL. Con tope: si $disconnect se cuelga, se sale igual.
    prisma.$disconnect().then(salir, salir);
    setTimeout(salir, 2000).unref();
  });
});

module.exports = router;
