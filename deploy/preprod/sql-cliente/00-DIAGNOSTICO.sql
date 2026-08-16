-- ============================================================================
-- 00 · DIAGNÓSTICO — Error #1824 "Failed to open the referenced table 'Inscripcion'"
--
-- ESTE ARCHIVO NO MODIFICA NADA. Son solo consultas de lectura.
-- Se puede correr con total tranquilidad, cuantas veces haga falta.
--
-- CÓMO CORRERLO:
--   cPanel -> phpMyAdmin -> seleccionar la base `descubreconti_app`
--   -> pestaña "SQL" -> pegar TODO este archivo -> Continuar
--
-- QUÉ HACER DESPUÉS:
--   Sacar una captura de pantalla del resultado de los 4 pasos y enviarla.
--   El LEEME.md explica cómo interpretarlos.
-- ============================================================================

SET NAMES utf8mb4;


-- ---------------------------------------------------------------------------
-- PASO A — ¿Qué tablas existen y con qué motor?
--
-- Lo que hay que mirar:
--   · ¿Aparece `Inscripcion`?  Si NO aparece, esa es la causa del error #1824:
--     falta aplicar la migración 02 antes que la 03.
--   · ¿Aparece escrita en minúsculas (`inscripcion`)? Entonces el problema es
--     otro (servidor sensible a mayúsculas) — avisar antes de seguir.
--   · La columna ENGINE debe decir InnoDB en TODAS. MySQL no puede crear claves
--     foráneas contra tablas MyISAM.
-- ---------------------------------------------------------------------------
SELECT
    'PASO A - tablas existentes' AS paso,
    TABLE_NAME                   AS tabla,
    ENGINE                       AS motor,
    TABLE_COLLATION              AS colacion
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN (
        'User', 'Evento', 'Inscripcion', 'Beneficio',
        'Recinto', 'Butaca', 'InscripcionButaca'
      )
ORDER BY TABLE_NAME;


-- ---------------------------------------------------------------------------
-- PASO B — Resumen automático: qué migración falta.
--
-- Lee el resultado de la columna `diagnostico`, ya viene interpretado.
-- ---------------------------------------------------------------------------
SELECT
    'PASO B - resumen' AS paso,
    COALESCE(SUM(TABLE_NAME = 'Inscripcion'), 0)                                       AS existe_inscripcion,
    COALESCE(SUM(TABLE_NAME IN ('Recinto', 'Butaca', 'InscripcionButaca')), 0)         AS restos_de_la_03,
    CASE
      WHEN COALESCE(SUM(TABLE_NAME = 'Inscripcion'), 0) = 0
       AND COALESCE(SUM(TABLE_NAME IN ('Recinto', 'Butaca', 'InscripcionButaca')), 0) > 0
        THEN 'CONFIRMADO: falta la migracion 02 (no existe la tabla Inscripcion) y quedaron restos de la 03. Correr en orden: 01, 02, 03, 04.'
      WHEN COALESCE(SUM(TABLE_NAME = 'Inscripcion'), 0) = 0
        THEN 'CONFIRMADO: falta la migracion 02 (no existe la tabla Inscripcion). No hay restos que limpiar. Correr en orden: 02, 03, 04. Saltar el archivo 01.'
      WHEN COALESCE(SUM(TABLE_NAME IN ('Recinto', 'Butaca', 'InscripcionButaca')), 0) > 0
        THEN 'Inscripcion ya existe, pero quedaron restos de la 03. Correr en orden: 01, 03, 04. Saltar el archivo 02.'
      ELSE
        'Inscripcion existe y no hay restos. Correr en orden: 03, 04. Saltar los archivos 01 y 02.'
    END AS diagnostico
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('Inscripcion', 'Recinto', 'Butaca', 'InscripcionButaca');


-- ---------------------------------------------------------------------------
-- PASO C — ¿La migración 03 alcanzó a tocar la tabla Evento?
--
-- Si el intento fallido se cortó en la clave foránea (que es lo esperado), acá
-- NO debería aparecer ninguna fila. Si aparecen `recintoId`, `soloInscritos`,
-- `requiereButaca` o `maxButacas`, el archivo corrió más allá de lo previsto:
-- AVISAR ANTES DE SEGUIR, porque la limpieza del paso 01 no alcanza.
-- ---------------------------------------------------------------------------
SELECT
    'PASO C - columnas nuevas en Evento' AS paso,
    COLUMN_NAME                          AS columna,
    COLUMN_DEFAULT                       AS valor_por_defecto
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME   = 'Evento'
  AND COLUMN_NAME IN ('recintoId', 'soloInscritos', 'requiereButaca', 'maxButacas')
ORDER BY COLUMN_NAME;


-- ---------------------------------------------------------------------------
-- PASO D — Claves foráneas ya creadas sobre las tablas nuevas.
--
-- Sirve para saber exactamente en qué statement se cortó el intento anterior.
-- Lo normal tras el error #1824 es ver solo `Butaca_recintoId_fkey`.
-- ---------------------------------------------------------------------------
SELECT
    'PASO D - claves foraneas' AS paso,
    CONSTRAINT_NAME            AS nombre_fk,
    TABLE_NAME                 AS tabla,
    COLUMN_NAME                AS columna,
    REFERENCED_TABLE_NAME      AS apunta_a
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE()
  AND REFERENCED_TABLE_NAME IS NOT NULL
  AND TABLE_NAME IN ('Recinto', 'Butaca', 'InscripcionButaca', 'Evento', 'Inscripcion')
ORDER BY TABLE_NAME, CONSTRAINT_NAME;


-- ============================================================================
-- FIN DEL DIAGNÓSTICO — no se modificó ningún dato.
-- ============================================================================
