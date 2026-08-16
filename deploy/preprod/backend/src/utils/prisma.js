const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

// Conexión memoizada, compartida por todo el proceso.
//
// ⚠️  Existe para evitar un crash, no por prolijidad. Prisma arranca su motor Rust
//     de forma perezosa, en la primera consulta. Si dos consultas entran a la vez
//     siendo las primeras —la portada dispara `evento.count()` y `evento.findMany()`
//     en un Promise.all— las dos ven `libraryStarted: false`, compiten por
//     inicializarlo y el proceso muere con "PANIC: timer has gone away". No es
//     recuperable. Verificado en el runtime de Hostinger el 2026-08-15.
//
//     Devolver siempre la MISMA promesa garantiza un único arranque del motor:
//     la segunda consulta espera la conexión de la primera en vez de abrir otra.
//
//     Si falla se descarta la promesa, para que el siguiente request reintente en
//     vez de quedar cacheado el error para siempre (caso típico: la base todavía
//     no acepta conexiones cuando el proceso arranca).
let conexion = null;

function conectar() {
  if (!conexion) {
    conexion = prisma.$connect();
    conexion.catch(() => { conexion = null; });
  }
  return conexion;
}

// Se cuelga del cliente para no romper los `require('../utils/prisma')` que ya
// existen en los controllers, que esperan el PrismaClient como export directo.
prisma.conectar = conectar;

module.exports = prisma;
