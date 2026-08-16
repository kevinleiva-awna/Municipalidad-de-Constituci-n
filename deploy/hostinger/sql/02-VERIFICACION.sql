-- =============================================================================
-- VERIFICACIÓN POST-CARGA — Cultura Constitución · BD `u183493460_cultura`
--
-- Solo lee, no modifica nada. Correr después de `01-CARGA-COMPLETA.sql`.
-- Cada consulta trae el valor esperado en la propia salida: la columna
-- `resultado` debe decir OK en las 9. Si alguna dice REVISAR, parar y avisar.
--
-- phpMyAdmin -> base `u183493460_cultura` -> pestaña SQL -> pegar todo -> Continuar.
-- =============================================================================

SET NAMES utf8mb4;

-- 1) Las 9 tablas del esquema (8 del modelo + _prisma_migrations)
SELECT '1. Tablas creadas' AS chequeo, COUNT(*) AS valor, 9 AS esperado,
       IF(COUNT(*) = 9, 'OK', 'REVISAR') AS resultado
FROM information_schema.tables
WHERE table_schema = DATABASE();

-- 2) Butacas del Teatro Municipal
SELECT '2. Butacas del teatro' AS chequeo, COUNT(*) AS valor, 469 AS esperado,
       IF(COUNT(*) = 469, 'OK', 'REVISAR') AS resultado
FROM `Butaca` b
JOIN `Recinto` r ON r.id = b.recintoId
WHERE r.slug = 'teatro-municipal';

-- 3) Butacas por bloque — IZQUIERDA 90 · CENTRO 285 · DERECHA 94
SELECT CONCAT('3. Bloque ', b.bloque) AS chequeo, COUNT(*) AS valor,
       CASE b.bloque WHEN 'IZQUIERDA' THEN 90 WHEN 'CENTRO' THEN 285 WHEN 'DERECHA' THEN 94 END AS esperado,
       IF(COUNT(*) = CASE b.bloque WHEN 'IZQUIERDA' THEN 90 WHEN 'CENTRO' THEN 285 WHEN 'DERECHA' THEN 94 END,
          'OK', 'REVISAR') AS resultado
FROM `Butaca` b
JOIN `Recinto` r ON r.id = b.recintoId
WHERE r.slug = 'teatro-municipal'
GROUP BY b.bloque;

-- 4) Butacas de movilidad reducida (Q1 a Q4)
SELECT '4. Movilidad reducida' AS chequeo, COUNT(*) AS valor, 4 AS esperado,
       IF(COUNT(*) = 4, 'OK', 'REVISAR') AS resultado
FROM `Butaca` WHERE tipo = 'MOVILIDAD_REDUCIDA';

-- 5) Ninguna butaca puede haber quedado huérfana
SELECT '5. Butacas sin recinto' AS chequeo, COUNT(*) AS valor, 0 AS esperado,
       IF(COUNT(*) = 0, 'OK', 'REVISAR') AS resultado
FROM `Butaca` WHERE recintoId IS NULL;

-- 6) Recintos
SELECT '6. Recintos' AS chequeo, COUNT(*) AS valor, 3 AS esperado,
       IF(COUNT(*) = 3, 'OK', 'REVISAR') AS resultado
FROM `Recinto`;

-- 7) Seed: 3 usuarios, 10 eventos, 2 beneficios
SELECT '7. Usuarios / Eventos / Beneficios' AS chequeo,
       CONCAT((SELECT COUNT(*) FROM `User`), ' / ',
              (SELECT COUNT(*) FROM `Evento`), ' / ',
              (SELECT COUNT(*) FROM `Beneficio`)) AS valor,
       '3 / 10 / 2' AS esperado,
       IF((SELECT COUNT(*) FROM `User`) = 3
          AND (SELECT COUNT(*) FROM `Evento`) = 10
          AND (SELECT COUNT(*) FROM `Beneficio`) = 2, 'OK', 'REVISAR') AS resultado;

-- 8) Migraciones registradas — sin esto `prisma migrate deploy` re-aplicaría todo
SELECT '8. Migraciones registradas' AS chequeo, COUNT(*) AS valor, 3 AS esperado,
       IF(COUNT(*) = 3, 'OK', 'REVISAR') AS resultado
FROM `_prisma_migrations` WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;

-- 9) Claves foráneas
--
-- Son 9, no 8. El "8" que aparece en deploy/preprod/sql-cliente/LEEME.md cuenta
-- solo las que AGREGAN las migraciones 02 y 03 (Inscripcion x2, Beneficio x1,
-- Evento_recintoId x1, Butaca x1, InscripcionButaca x3), porque ese documento
-- describe una actualización sobre una base que ya existía. Acá la base se creó
-- desde cero, así que se suma la `Evento_creadoPorId_fkey` del init: 8 + 1 = 9.
SELECT '9. Claves foráneas' AS chequeo, COUNT(*) AS valor, 9 AS esperado,
       IF(COUNT(*) = 9, 'OK', 'REVISAR') AS resultado
FROM information_schema.table_constraints
WHERE table_schema = DATABASE() AND constraint_type = 'FOREIGN KEY';

-- 10) Tildes bien guardadas (control de codificación utf8mb4).
--     Debe verse "Constitución" y "Población Costanera", no "Constituci├│n".
SELECT '10. Codificación' AS chequeo,
       (SELECT `lugar` FROM `Evento` WHERE `lugar` LIKE 'Costanera%' LIMIT 1) AS valor,
       'Costanera de Constitución' AS esperado,
       IF((SELECT `lugar` FROM `Evento` WHERE `lugar` LIKE 'Costanera%' LIMIT 1)
          = 'Costanera de Constitución', 'OK', 'REVISAR') AS resultado;

-- 11) Eventos enlazados a su recinto (informativo: teatro 3, casa 2, biblioteca 1, sin recinto 4)
SELECT '11. Eventos por recinto' AS chequeo,
       COALESCE(r.slug, '(sin recinto)') AS valor, COUNT(*) AS cantidad
FROM `Evento` e
LEFT JOIN `Recinto` r ON r.id = e.recintoId
GROUP BY r.slug
ORDER BY cantidad DESC;
