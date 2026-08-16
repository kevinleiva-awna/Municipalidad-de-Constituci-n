-- ============================================================================
-- Migración incremental pre-prod (MySQL 8 / MariaDB 10.5+)
-- Equivalente a la migración de PostgreSQL del mismo nombre.
--
-- Agrega: datos del vecino (apellido, RUT, teléfono, dirección, sector),
--         inscripciones a eventos con control de aforo, y beneficios.
--
-- TODO ES ADITIVO EXCEPTO EL PASO 2 (split de nombre en nombre + apellido),
-- que reescribe filas existentes.
--
-- ⚠️  BACKUP OBLIGATORIO ANTES DE EJECUTAR:
--     cPanel -> phpMyAdmin -> descubreconti_app -> Exportar -> Quick -> Go
--
-- ⚠️  NUNCA correr `prisma migrate dev` apuntando a esta base: detecta drift y
--     ofrece resetearla, lo que borraría todos los datos del cliente.
--     Aplicar con phpMyAdmin (pestaña SQL) o `npx prisma migrate deploy`.
--
-- ⚠️  Antes de aplicar, correr los chequeos previos documentados en
--     README-DEPLOY.md (conteo de usuarios y colisiones de email en minúsculas).
-- ============================================================================


-- ---------------------------------------------------------------------------
-- 1) Nuevas columnas de User. Todas NULL, así que no rompe filas existentes.
-- ---------------------------------------------------------------------------
ALTER TABLE `User`
  ADD COLUMN `apellido`  VARCHAR(191) NULL,
  ADD COLUMN `rut`       VARCHAR(20)  NULL,
  ADD COLUMN `telefono`  VARCHAR(30)  NULL,
  ADD COLUMN `direccion` VARCHAR(255) NULL,
  ADD COLUMN `sector`    VARCHAR(120) NULL;


-- ---------------------------------------------------------------------------
-- 2) DATA MIGRATION — dividir el nombre completo en nombre + apellido.
--
--    Heurística chilena:
--      4+ palabras -> las 2 primeras son nombres, el resto apellidos
--      2-3 palabras -> la 1ra es nombre, el resto apellidos
--      1 palabra    -> apellido queda NULL (el vecino lo completa en su perfil)
--
-- ⚠️  NO REORDENAR ESTE SET. En MySQL las asignaciones se evalúan de izquierda a
--     derecha usando los valores YA MODIFICADOS, así que `apellido` tiene que
--     calcularse ANTES de reasignar `nombre`. Al revés, los apellidos se pierden
--     en silencio. (En PostgreSQL se usan los valores viejos, por eso el mismo
--     orden funciona en ambos motores.)
--
--     Revisar el resultado después de aplicar y corregir a mano los casos raros
--     ("María de los Ángeles Pérez" queda mal partido):
--       SELECT id, nombre, apellido, email FROM `User`;
-- ---------------------------------------------------------------------------
UPDATE `User`
SET `apellido` = CASE
      WHEN CHAR_LENGTH(TRIM(`nombre`)) - CHAR_LENGTH(REPLACE(TRIM(`nombre`), ' ', '')) >= 3
        THEN NULLIF(TRIM(SUBSTRING(TRIM(`nombre`), CHAR_LENGTH(SUBSTRING_INDEX(TRIM(`nombre`), ' ', 2)) + 2)), '')
      WHEN LOCATE(' ', TRIM(`nombre`)) > 0
        THEN NULLIF(TRIM(SUBSTRING(TRIM(`nombre`), LOCATE(' ', TRIM(`nombre`)) + 1)), '')
      ELSE NULL
    END,
    `nombre` = CASE
      WHEN CHAR_LENGTH(TRIM(`nombre`)) - CHAR_LENGTH(REPLACE(TRIM(`nombre`), ' ', '')) >= 3
        THEN SUBSTRING_INDEX(TRIM(`nombre`), ' ', 2)
      ELSE SUBSTRING_INDEX(TRIM(`nombre`), ' ', 1)
    END;


-- ---------------------------------------------------------------------------
-- 3) Normalizar emails a minúsculas — cierra el bug de case-sensitivity de
--    register/login (antes usaban el email crudo mientras newsletter sí
--    normalizaba, así que "Juan@x.cl" y "juan@x.cl" podían coexistir).
--
-- ⚠️  El BINARY del WHERE es OBLIGATORIO. La colación utf8mb4_unicode_ci es
--     case-insensitive, así que sin él `email <> LOWER(TRIM(email))` evalúa siempre
--     a falso y el UPDATE no toca ninguna fila (verificado contra MySQL real).
--     En la versión de PostgreSQL no hace falta: allí la comparación ya distingue
--     mayúsculas.
--
-- Nota: en MySQL este UPDATE es de consistencia, no de funcionamiento. Como el
-- índice UNIQUE de email también es case-insensitive, nunca pudieron coexistir
-- "Juan@x.cl" y "juan@x.cl", y el login encuentra la fila igual. En PostgreSQL sí
-- era un bug real. Se normaliza en ambos para que los datos queden iguales.
-- ---------------------------------------------------------------------------
UPDATE `User` SET `email` = LOWER(TRIM(`email`)) WHERE BINARY `email` <> LOWER(TRIM(`email`));


-- ---------------------------------------------------------------------------
-- 4) Índices de User. InnoDB permite múltiples NULL en un índice UNIQUE, así que
--    los usuarios preexistentes sin RUT no colisionan entre sí.
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX `User_rut_key` ON `User`(`rut`);
CREATE INDEX `User_sector_idx` ON `User`(`sector`);


-- ---------------------------------------------------------------------------
-- 5) Índice de la query pública de eventos (publicado + rango de fecha).
--
-- ⚠️  NO agregar aquí `CREATE INDEX Evento_creadoPorId_idx`. La migración de
--     PostgreSQL sí lo lleva, pero en MySQL ese índice YA EXISTE: Prisma lo crea
--     automáticamente sobre las columnas FK y está en 00000000000000_init_mysql.
--     Agregarlo falla con "Duplicate key name 'Evento_creadoPorId_idx'".
--     `prisma migrate diff` lo sugiere porque compara schema contra schema y no
--     sabe que el init ya lo creó — ignorar esa sugerencia.
-- ---------------------------------------------------------------------------
CREATE INDEX `Evento_publicado_fecha_idx` ON `Evento`(`publicado`, `fecha`);


-- ---------------------------------------------------------------------------
-- 6) Inscripciones a eventos.
--    ON DELETE CASCADE en eventoId es obligatorio: DELETE /api/eventos/:id es un
--    hard delete y sin cascade empezaría a fallar por violación de FK.
-- ---------------------------------------------------------------------------
CREATE TABLE `Inscripcion` (
    `id`          INTEGER NOT NULL AUTO_INCREMENT,
    `eventoId`    INTEGER NOT NULL,
    `usuarioId`   INTEGER NOT NULL,
    `estado`      ENUM('CONFIRMADA', 'CANCELADA') NOT NULL DEFAULT 'CONFIRMADA',
    `createdAt`   DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `canceladaEn` DATETIME(3) NULL,

    UNIQUE INDEX `Inscripcion_eventoId_usuarioId_key`(`eventoId`, `usuarioId`),
    INDEX `Inscripcion_eventoId_estado_idx`(`eventoId`, `estado`),
    INDEX `Inscripcion_usuarioId_idx`(`usuarioId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Inscripcion` ADD CONSTRAINT `Inscripcion_eventoId_fkey`
    FOREIGN KEY (`eventoId`) REFERENCES `Evento`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `Inscripcion` ADD CONSTRAINT `Inscripcion_usuarioId_fkey`
    FOREIGN KEY (`usuarioId`) REFERENCES `User`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- 7) Beneficios (promociones y convenios para vecinos inscritos).
-- ---------------------------------------------------------------------------
CREATE TABLE `Beneficio` (
    `id`                INTEGER NOT NULL AUTO_INCREMENT,
    `titulo`            VARCHAR(255) NOT NULL,
    `descripcion`       TEXT NULL,
    `comercio`          VARCHAR(191) NOT NULL,
    `direccionComercio` VARCHAR(255) NULL,
    `tipoDescuento`     ENUM('PORCENTAJE', 'MONTO', 'DOSXUNO', 'OTRO') NOT NULL DEFAULT 'PORCENTAJE',
    `valorDescuento`    INTEGER NULL,
    `condiciones`       TEXT NULL,
    `vigenteDesde`      DATETIME(3) NULL,
    `vigenteHasta`      DATETIME(3) NULL,
    `imagenUrl`         VARCHAR(500) NULL,
    `publicado`         BOOLEAN NOT NULL DEFAULT true,
    `createdAt`         DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt`         DATETIME(3) NOT NULL,
    `creadoPorId`       INTEGER NULL,

    INDEX `Beneficio_publicado_vigenteHasta_idx`(`publicado`, `vigenteHasta`),
    INDEX `Beneficio_creadoPorId_idx`(`creadoPorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Beneficio` ADD CONSTRAINT `Beneficio_creadoPorId_fkey`
    FOREIGN KEY (`creadoPorId`) REFERENCES `User`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;


-- ============================================================================
-- ROLLBACK del paso 2 (parcial — por eso el backup es obligatorio):
--   UPDATE `User` SET `nombre` = CONCAT(`nombre`, ' ', `apellido`), `apellido` = NULL
--   WHERE `apellido` IS NOT NULL;
--
-- ROLLBACK del resto (aditivo, seguro):
--   DROP TABLE `Inscripcion`; DROP TABLE `Beneficio`;
--   DROP INDEX `Evento_publicado_fecha_idx` ON `Evento`;
--   DROP INDEX `User_rut_key` ON `User`; DROP INDEX `User_sector_idx` ON `User`;
--   ALTER TABLE `User` DROP COLUMN `apellido`, DROP COLUMN `rut`,
--     DROP COLUMN `telefono`, DROP COLUMN `direccion`, DROP COLUMN `sector`;
-- ============================================================================
