-- ============================================================================
-- 01 · LIMPIEZA DE RESTOS del intento fallido de la migración 03
--
-- ⚠️  NO CORRER ESTE ARCHIVO A CIEGAS.
--
--     Correrlo SOLO si el PASO A del diagnóstico (00-DIAGNOSTICO.sql) mostró
--     que existen las tablas `Recinto`, `Butaca` o `InscripcionButaca`.
--
--     Si el diagnóstico NO las mostró, SALTAR este archivo y pasar
--     directamente al 02.
--
-- ⚠️  Si el PASO C del diagnóstico mostró columnas nuevas en `Evento`
--     (recintoId, soloInscritos, requiereButaca, maxButacas), NO correr este
--     archivo y avisar: la limpieza necesaria es mayor y hay que revisarla.
--
-- ⚠️  BACKUP PREVIO OBLIGATORIO:
--     cPanel -> phpMyAdmin -> descubreconti_app -> Exportar -> Quick -> Continuar
--
-- POR QUÉ HACE FALTA:
--   El intento anterior de la migración 03 alcanzó a crear tres tablas antes de
--   fallar en la clave foránea. Quedaron vacías y a medio configurar. Volver a
--   correr la 03 sin borrarlas fallaría con "Table 'Recinto' already exists".
--   Se borran para que la migración 03 pueda correr limpia y completa.
--
-- QUÉ SE PIERDE:
--   Nada. Estas tres tablas se crearon en el intento fallido y están vacías
--   (el PASO 1 de acá abajo lo confirma antes de borrar). Los datos reales de la
--   Muni — usuarios, eventos, inscripciones — están en OTRAS tablas y este
--   archivo no las toca.
-- ============================================================================

SET NAMES utf8mb4;


-- ---------------------------------------------------------------------------
-- PASO 1 — CONFIRMAR QUE ESTÁN VACÍAS.
--
-- ⚠️  MIRAR ESTE RESULTADO ANTES DE CONTINUAR.
--     Las tres columnas tienen que dar 0. Si alguna da distinto de 0, DETENERSE
--     acá, no correr el paso 2, y avisar: significa que la migración sí llegó a
--     guardar datos y borrarla los perdería.
--
-- Si esta consulta falla con "Table ... doesn't exist", significa que el intento
-- anterior creó menos tablas de las previstas. No es un problema: saltear este
-- PASO 1 y correr directamente el PASO 2, que ya usa DROP TABLE IF EXISTS y es
-- seguro con las tablas que sí existan.
-- ---------------------------------------------------------------------------
SELECT
    (SELECT COUNT(*) FROM `Recinto`)           AS recintos_debe_ser_0,
    (SELECT COUNT(*) FROM `Butaca`)            AS butacas_debe_ser_0,
    (SELECT COUNT(*) FROM `InscripcionButaca`) AS reservas_debe_ser_0;


-- ---------------------------------------------------------------------------
-- PASO 2 — BORRAR LAS TABLAS VACÍAS.
--
-- El orden importa: primero las que dependen de otras.
-- `IF EXISTS` evita el error si alguna no llegó a crearse.
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS `InscripcionButaca`;
DROP TABLE IF EXISTS `Butaca`;
DROP TABLE IF EXISTS `Recinto`;


-- ---------------------------------------------------------------------------
-- PASO 3 — Comprobar que quedaron borradas. Debe devolver 0 filas.
-- ---------------------------------------------------------------------------
SELECT TABLE_NAME AS todavia_existe
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('Recinto', 'Butaca', 'InscripcionButaca');


-- ============================================================================
-- LISTO. Continuar con 02-vecinos-inscripciones-beneficios.sql
-- ============================================================================
