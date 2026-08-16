-- ============================================================================
-- 04 · VERIFICACIÓN FINAL
--
-- ESTE ARCHIVO NO MODIFICA NADA. Son solo consultas de lectura.
--
-- Correr después de haber aplicado 02 y 03. Cada paso indica el número exacto
-- que tiene que devolver. Si todos coinciden, la migración quedó completa y
-- correcta.
--
-- Enviar una captura del resultado de los 7 pasos.
-- ============================================================================

SET NAMES utf8mb4;


-- ---------------------------------------------------------------------------
-- PASO 1 — Todas las tablas nuevas tienen que existir, todas en InnoDB.
--          Deben aparecer 7 filas: Beneficio, Butaca, Evento, Inscripcion,
--          InscripcionButaca, Recinto, User.
-- ---------------------------------------------------------------------------
SELECT
    'PASO 1 - tablas (deben ser 7, todas InnoDB)' AS paso,
    TABLE_NAME AS tabla,
    ENGINE     AS motor
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN (
        'User', 'Evento', 'Inscripcion', 'Beneficio',
        'Recinto', 'Butaca', 'InscripcionButaca'
      )
ORDER BY TABLE_NAME;


-- ---------------------------------------------------------------------------
-- PASO 2 — Conteos generales.
--          recintos = 3   ·   butacas = 469   ·   butacas_sin_recinto = 0
-- ---------------------------------------------------------------------------
SELECT
    (SELECT COUNT(*) FROM `Recinto`)                          AS recintos_debe_ser_3,
    (SELECT COUNT(*) FROM `Butaca`)                           AS butacas_debe_ser_469,
    (SELECT COUNT(*) FROM `Butaca` WHERE `recintoId` IS NULL) AS sin_recinto_debe_ser_0;


-- ---------------------------------------------------------------------------
-- PASO 3 — Butacas del teatro por bloque.
--          Totales del Excel de la Dirección de Cultura:
--          IZQUIERDA 90   ·   CENTRO 285   ·   DERECHA 94   (total 469)
-- ---------------------------------------------------------------------------
SELECT
    b.`bloque`  AS bloque,
    COUNT(*)    AS cantidad
FROM `Butaca` b
JOIN `Recinto` r ON r.`id` = b.`recintoId`
WHERE r.`slug` = 'teatro-municipal'
GROUP BY b.`bloque`
ORDER BY b.`bloque`;


-- ---------------------------------------------------------------------------
-- PASO 4 — Zona de movilidad reducida. Deben ser exactamente 4 filas: Q1 a Q4.
-- ---------------------------------------------------------------------------
SELECT
    `fila`,
    `numero`,
    `bloque`
FROM `Butaca`
WHERE `tipo` = 'MOVILIDAD_REDUCIDA'
ORDER BY `numero`;


-- ---------------------------------------------------------------------------
-- PASO 5 — Los 3 recintos culturales, con los acentos bien guardados.
--
-- ⚠️  Revisar que diga "Teatro Municipal de Constitución" y "Biblioteca Pública"
--     con la tilde correcta. Si se ve "Constituci├│n" o "ConstituciÃ³n", la
--     migración se aplicó con la codificación equivocada: avisar para corregirlo.
-- ---------------------------------------------------------------------------
SELECT `id`, `nombre`, `slug`, `tieneButacas`
FROM `Recinto`
ORDER BY `id`;


-- ---------------------------------------------------------------------------
-- PASO 6 — Eventos ya publicados y a qué recinto quedaron asociados.
--
--   · Los eventos cuyo `lugar` mencionaba el teatro, la casa de la cultura o la
--     biblioteca deben tener `recintoId` con valor.
--   · El resto queda en NULL, y está bien: son eventos en otros lugares.
--   · soloInscritos y requiereButaca deben estar en 0 en TODOS los eventos ya
--     publicados. Se activan después, uno por uno, desde el panel de administración.
-- ---------------------------------------------------------------------------
SELECT
    e.`id`,
    e.`titulo`,
    e.`lugar`,
    e.`recintoId`,
    r.`nombre`         AS recinto,
    e.`soloInscritos`  AS solo_inscritos_debe_ser_0,
    e.`requiereButaca` AS requiere_butaca_debe_ser_0,
    e.`maxButacas`     AS max_butacas_debe_ser_4
FROM `Evento` e
LEFT JOIN `Recinto` r ON r.`id` = e.`recintoId`
ORDER BY e.`id`;


-- ---------------------------------------------------------------------------
-- PASO 7 — Claves foráneas. Deben aparecer estas 8:
--
--     Beneficio_creadoPorId_fkey              Beneficio          -> User
--     Butaca_recintoId_fkey                   Butaca             -> Recinto
--     Evento_recintoId_fkey                   Evento             -> Recinto
--     Inscripcion_eventoId_fkey               Inscripcion        -> Evento
--     Inscripcion_usuarioId_fkey              Inscripcion        -> User
--     InscripcionButaca_butacaId_fkey         InscripcionButaca  -> Butaca
--     InscripcionButaca_eventoId_fkey         InscripcionButaca  -> Evento
--     InscripcionButaca_inscripcionId_fkey    InscripcionButaca  -> Inscripcion   <-- la que fallaba
-- ---------------------------------------------------------------------------
SELECT
    CONSTRAINT_NAME       AS nombre_fk,
    TABLE_NAME            AS tabla,
    COLUMN_NAME           AS columna,
    REFERENCED_TABLE_NAME AS apunta_a
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE()
  AND REFERENCED_TABLE_NAME IS NOT NULL
  AND TABLE_NAME IN ('Recinto', 'Butaca', 'InscripcionButaca', 'Evento', 'Inscripcion', 'Beneficio')
ORDER BY TABLE_NAME, CONSTRAINT_NAME;


-- ============================================================================
-- Si los 7 pasos dieron los números indicados, la base quedó lista.
-- ============================================================================
