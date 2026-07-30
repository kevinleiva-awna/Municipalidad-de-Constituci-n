-- ============================================================================
-- Migración incremental pre-prod (MySQL 8 / MariaDB 10.4+)
-- Equivalente a la migración de PostgreSQL del mismo nombre.
--
-- Agrega: recintos culturales, catálogo de 469 butacas numeradas del Teatro
--         Municipal, reserva de butaca por asistente, y eventos exclusivos para
--         vecinos con pase cultural.
--
-- TODO ES ADITIVO. Las columnas nuevas de Evento llevan DEFAULT, así que los
-- eventos ya publicados quedan con el comportamiento exacto de antes: no
-- exclusivos, sin butacas, sin recinto. El único UPDATE rellena `recintoId` en
-- eventos que ya apuntaban al teatro por texto libre.
--
-- ⚠️  BACKUP OBLIGATORIO ANTES DE EJECUTAR:
--     cPanel -> phpMyAdmin -> descubreconti_app -> Exportar -> Quick -> Go
--
-- ⚠️  NUNCA correr `prisma migrate dev` apuntando a esta base: detecta drift y
--     ofrece resetearla, lo que borraría todos los datos del cliente.
--     Aplicar con phpMyAdmin (pestaña SQL) o `npx prisma migrate deploy`.
--
-- ⚠️  Este archivo usa una variable de sesión (`SET @rec := ...`) en el paso 7.
--     Si se aplica por partes, el paso 6 y el 7 tienen que ir en la MISMA
--     ejecución de phpMyAdmin: en otra sesión `@rec` llega NULL y los 469 INSERT
--     fallan por violación de FK (o peor, insertan con recintoId NULL si el
--     servidor está en modo no estricto). Verificar el conteo al final.
-- ============================================================================


-- ---------------------------------------------------------------------------
-- 0) Codificación de la sesión.
--
-- ⚠️  NO BORRAR. Este archivo está en UTF-8 y contiene tildes ("Constitución",
--     "Biblioteca Pública"). El cliente `mysql` de línea de comandos NO asume
--     UTF-8: usa el charset del sistema, y en Windows eso es la codepage de la
--     consola. Sin este SET NAMES, "Constitución" se guarda como
--     "Constituci├│n" — verificado contra MySQL real: los bytes C3 B3 (ó) se
--     reinterpretan como caracteres de caja y se re-codifican.
--
--     phpMyAdmin normalmente ya envía utf8mb4, así que ahí es redundante; pero es
--     inofensivo y cubre el caso de que la migración se aplique por terminal
--     (`mysql -u ... < migration.sql`) o con `prisma migrate deploy`.
-- ---------------------------------------------------------------------------
SET NAMES utf8mb4;
-- ============================================================================


-- ---------------------------------------------------------------------------
-- 1) Recintos. Existe sobre todo para colgar de él el catálogo de butacas:
--    `Evento.lugar` es texto libre y con él "Teatro", "teatro municipal" y
--    "Teatro Municipal " serían tres salas distintas.
-- ---------------------------------------------------------------------------
CREATE TABLE `Recinto` (
    `id`           INTEGER      NOT NULL AUTO_INCREMENT,
    `nombre`       VARCHAR(191) NOT NULL,
    `slug`         VARCHAR(191) NOT NULL,
    `direccion`    VARCHAR(255) NULL,
    `tieneButacas` BOOLEAN      NOT NULL DEFAULT false,
    `activo`       BOOLEAN      NOT NULL DEFAULT true,
    `createdAt`    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Recinto_nombre_key`(`nombre`),
    UNIQUE INDEX `Recinto_slug_key`(`slug`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;


-- ---------------------------------------------------------------------------
-- 2) Catálogo físico de butacas, independiente de los eventos.
-- ---------------------------------------------------------------------------
CREATE TABLE `Butaca` (
    `id`        INTEGER    NOT NULL AUTO_INCREMENT,
    `recintoId` INTEGER    NOT NULL,
    `fila`      VARCHAR(10) NOT NULL,
    `numero`    INTEGER    NOT NULL,
    `bloque`    ENUM('IZQUIERDA', 'CENTRO', 'DERECHA') NOT NULL,
    `tipo`      ENUM('GENERAL', 'MOVILIDAD_REDUCIDA')  NOT NULL DEFAULT 'GENERAL',
    -- Posición visual dentro de la fila (1 = extremo izquierdo). NO coincide con
    -- `numero`: la numeración impresa decrece hacia la derecha.
    `orden`     INTEGER    NOT NULL,
    `ordenFila` INTEGER    NOT NULL,
    `activa`    BOOLEAN    NOT NULL DEFAULT true,

    UNIQUE INDEX `Butaca_recintoId_fila_numero_key`(`recintoId`, `fila`, `numero`),
    INDEX `Butaca_recintoId_activa_idx`(`recintoId`, `activa`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `Butaca` ADD CONSTRAINT `Butaca_recintoId_fkey`
    FOREIGN KEY (`recintoId`) REFERENCES `Recinto`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- 3) Butacas reservadas. Una fila = una persona.
--
-- ⚠️  El UNIQUE (eventoId, butacaId) es lo ÚNICO que impide que dos vecinos tomen
--     la misma butaca del mismo evento. Por eso `eventoId` está desnormalizado acá
--     en vez de alcanzarse navegando por `Inscripcion`.
--
-- ⚠️  Acá NO hay soft cancel: anular una inscripción BORRA estas filas. Si se
--     quedaran, el UNIQUE dejaría la butaca bloqueada para siempre. Un unique
--     parcial (WHERE estado='CONFIRMADA') lo resolvería en PostgreSQL pero MySQL no
--     los soporta, y por eso el diseño es el mismo en los dos motores. La auditoría
--     de la cancelación vive en `Inscripcion.canceladaEn`.
-- ---------------------------------------------------------------------------
CREATE TABLE `InscripcionButaca` (
    `id`            INTEGER      NOT NULL AUTO_INCREMENT,
    `inscripcionId` INTEGER      NOT NULL,
    `butacaId`      INTEGER      NOT NULL,
    `eventoId`      INTEGER      NOT NULL,
    -- Nombre y apellido de quien ocupa la butaca (titular o acompañante).
    `nombre`        VARCHAR(191) NOT NULL,
    `createdAt`     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `InscripcionButaca_eventoId_butacaId_key`(`eventoId`, `butacaId`),
    INDEX `InscripcionButaca_inscripcionId_idx`(`inscripcionId`),
    INDEX `InscripcionButaca_butacaId_idx`(`butacaId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `InscripcionButaca` ADD CONSTRAINT `InscripcionButaca_inscripcionId_fkey`
    FOREIGN KEY (`inscripcionId`) REFERENCES `Inscripcion`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `InscripcionButaca` ADD CONSTRAINT `InscripcionButaca_butacaId_fkey`
    FOREIGN KEY (`butacaId`) REFERENCES `Butaca`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `InscripcionButaca` ADD CONSTRAINT `InscripcionButaca_eventoId_fkey`
    FOREIGN KEY (`eventoId`) REFERENCES `Evento`(`id`)
    ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- 4) Columnas nuevas de Evento.
--
-- ⚠️  EL ORDEN DE LOS TRES STATEMENTS IMPORTA. `CREATE INDEX Evento_recintoId_idx`
--     va ANTES del `ADD CONSTRAINT`, y no es cosmético:
--
--     MySQL exige un índice sobre la columna de una FK y, si no lo encuentra, lo
--     crea solo con el NOMBRE DE LA CONSTRAINT (`Evento_recintoId_fkey`). Prisma
--     espera que se llame `Evento_recintoId_idx` (el `@@index([recintoId])` del
--     schema), así que ese índice autogenerado se ve como drift en
--     `prisma migrate diff` para siempre — verificado contra MySQL real.
--
--     Creándolo antes con el nombre correcto, MySQL lo reutiliza para la FK y no
--     genera un segundo. Invertir el orden no rompe la app, pero deja la base
--     desalineada del schema.
-- ---------------------------------------------------------------------------
ALTER TABLE `Evento`
  ADD COLUMN `recintoId`      INTEGER NULL,
  ADD COLUMN `soloInscritos`  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `requiereButaca` BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN `maxButacas`     INTEGER NOT NULL DEFAULT 4;

CREATE INDEX `Evento_recintoId_idx` ON `Evento`(`recintoId`);

ALTER TABLE `Evento` ADD CONSTRAINT `Evento_recintoId_fkey`
    FOREIGN KEY (`recintoId`) REFERENCES `Recinto`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- 5) Los edificios culturales.
--
--    ⚠️  Yerko menciona CUATRO edificios culturales. Acá van los tres que ya
--        aparecen como `lugar` en los datos actuales; el cuarto está pendiente de
--        que la Muni lo confirme y se agrega con un INSERT igual a estos.
--        No se inventa un nombre.
-- ---------------------------------------------------------------------------
INSERT INTO `Recinto` (`nombre`, `slug`, `direccion`, `tieneButacas`) VALUES
  ('Teatro Municipal de Constitución', 'teatro-municipal',   'Plaza de Armas s/n, Constitución', true),
  ('Casa de la Cultura',               'casa-de-la-cultura', 'O''Higgins 450, Constitución',     false),
  ('Biblioteca Pública',               'biblioteca-publica', NULL,                               false);


-- ---------------------------------------------------------------------------
-- 6) Catálogo de butacas del teatro — 469 en total.
--
--    Transcripción del Excel "BUTACAS_TEATRO_NUMERACION" de la Dirección de
--    Cultura. Generado desde backend/src/utils/teatro.js, que es la única fuente
--    de verdad; no editar estas filas a mano.
--
--    Geometría: 19 filas A..S (A junto al escenario), tres bloques separados por
--    dos pasillos, numeración corrida por fila y DECRECIENTE de izquierda a
--    derecha (la butaca 1 queda al extremo derecho). Totales del Excel, que sirven
--    de verificación: izquierdo 90 · centro 285 · derecho 94 · total 469.
--    Zona de movilidad reducida: Q1-Q4 del bloque derecho.
-- ---------------------------------------------------------------------------
SET @rec := (SELECT `id` FROM `Recinto` WHERE `slug` = 'teatro-municipal');

INSERT INTO `Butaca`
  (`recintoId`, `fila`, `numero`, `bloque`, `tipo`, `orden`, `ordenFila`, `activa`)
VALUES
  -- Fila S: 15 butacas
  (@rec, 'S', 15, 'CENTRO', 'GENERAL', 1, 1, TRUE),
  (@rec, 'S', 14, 'CENTRO', 'GENERAL', 2, 1, TRUE),
  (@rec, 'S', 13, 'CENTRO', 'GENERAL', 3, 1, TRUE),
  (@rec, 'S', 12, 'CENTRO', 'GENERAL', 4, 1, TRUE),
  (@rec, 'S', 11, 'CENTRO', 'GENERAL', 5, 1, TRUE),
  (@rec, 'S', 10, 'CENTRO', 'GENERAL', 6, 1, TRUE),
  (@rec, 'S', 9, 'CENTRO', 'GENERAL', 7, 1, TRUE),
  (@rec, 'S', 8, 'CENTRO', 'GENERAL', 8, 1, TRUE),
  (@rec, 'S', 7, 'CENTRO', 'GENERAL', 9, 1, TRUE),
  (@rec, 'S', 6, 'CENTRO', 'GENERAL', 10, 1, TRUE),
  (@rec, 'S', 5, 'CENTRO', 'GENERAL', 11, 1, TRUE),
  (@rec, 'S', 4, 'CENTRO', 'GENERAL', 12, 1, TRUE),
  (@rec, 'S', 3, 'CENTRO', 'GENERAL', 13, 1, TRUE),
  (@rec, 'S', 2, 'CENTRO', 'GENERAL', 14, 1, TRUE),
  (@rec, 'S', 1, 'CENTRO', 'GENERAL', 15, 1, TRUE),
  -- Fila R: 15 butacas
  (@rec, 'R', 15, 'CENTRO', 'GENERAL', 1, 2, TRUE),
  (@rec, 'R', 14, 'CENTRO', 'GENERAL', 2, 2, TRUE),
  (@rec, 'R', 13, 'CENTRO', 'GENERAL', 3, 2, TRUE),
  (@rec, 'R', 12, 'CENTRO', 'GENERAL', 4, 2, TRUE),
  (@rec, 'R', 11, 'CENTRO', 'GENERAL', 5, 2, TRUE),
  (@rec, 'R', 10, 'CENTRO', 'GENERAL', 6, 2, TRUE),
  (@rec, 'R', 9, 'CENTRO', 'GENERAL', 7, 2, TRUE),
  (@rec, 'R', 8, 'CENTRO', 'GENERAL', 8, 2, TRUE),
  (@rec, 'R', 7, 'CENTRO', 'GENERAL', 9, 2, TRUE),
  (@rec, 'R', 6, 'CENTRO', 'GENERAL', 10, 2, TRUE),
  (@rec, 'R', 5, 'CENTRO', 'GENERAL', 11, 2, TRUE),
  (@rec, 'R', 4, 'CENTRO', 'GENERAL', 12, 2, TRUE),
  (@rec, 'R', 3, 'CENTRO', 'GENERAL', 13, 2, TRUE),
  (@rec, 'R', 2, 'CENTRO', 'GENERAL', 14, 2, TRUE),
  (@rec, 'R', 1, 'CENTRO', 'GENERAL', 15, 2, TRUE),
  -- Fila Q: 19 butacas
  (@rec, 'Q', 19, 'CENTRO', 'GENERAL', 1, 3, TRUE),
  (@rec, 'Q', 18, 'CENTRO', 'GENERAL', 2, 3, TRUE),
  (@rec, 'Q', 17, 'CENTRO', 'GENERAL', 3, 3, TRUE),
  (@rec, 'Q', 16, 'CENTRO', 'GENERAL', 4, 3, TRUE),
  (@rec, 'Q', 15, 'CENTRO', 'GENERAL', 5, 3, TRUE),
  (@rec, 'Q', 14, 'CENTRO', 'GENERAL', 6, 3, TRUE),
  (@rec, 'Q', 13, 'CENTRO', 'GENERAL', 7, 3, TRUE),
  (@rec, 'Q', 12, 'CENTRO', 'GENERAL', 8, 3, TRUE),
  (@rec, 'Q', 11, 'CENTRO', 'GENERAL', 9, 3, TRUE),
  (@rec, 'Q', 10, 'CENTRO', 'GENERAL', 10, 3, TRUE),
  (@rec, 'Q', 9, 'CENTRO', 'GENERAL', 11, 3, TRUE),
  (@rec, 'Q', 8, 'CENTRO', 'GENERAL', 12, 3, TRUE),
  (@rec, 'Q', 7, 'CENTRO', 'GENERAL', 13, 3, TRUE),
  (@rec, 'Q', 6, 'CENTRO', 'GENERAL', 14, 3, TRUE),
  (@rec, 'Q', 5, 'CENTRO', 'GENERAL', 15, 3, TRUE),
  (@rec, 'Q', 4, 'DERECHA', 'MOVILIDAD_REDUCIDA', 16, 3, TRUE),
  (@rec, 'Q', 3, 'DERECHA', 'MOVILIDAD_REDUCIDA', 17, 3, TRUE),
  (@rec, 'Q', 2, 'DERECHA', 'MOVILIDAD_REDUCIDA', 18, 3, TRUE),
  (@rec, 'Q', 1, 'DERECHA', 'MOVILIDAD_REDUCIDA', 19, 3, TRUE),
  -- Fila P: 27 butacas
  (@rec, 'P', 27, 'IZQUIERDA', 'GENERAL', 1, 4, TRUE),
  (@rec, 'P', 26, 'IZQUIERDA', 'GENERAL', 2, 4, TRUE),
  (@rec, 'P', 25, 'IZQUIERDA', 'GENERAL', 3, 4, TRUE),
  (@rec, 'P', 24, 'IZQUIERDA', 'GENERAL', 4, 4, TRUE),
  (@rec, 'P', 23, 'IZQUIERDA', 'GENERAL', 5, 4, TRUE),
  (@rec, 'P', 22, 'IZQUIERDA', 'GENERAL', 6, 4, TRUE),
  (@rec, 'P', 21, 'CENTRO', 'GENERAL', 7, 4, TRUE),
  (@rec, 'P', 20, 'CENTRO', 'GENERAL', 8, 4, TRUE),
  (@rec, 'P', 19, 'CENTRO', 'GENERAL', 9, 4, TRUE),
  (@rec, 'P', 18, 'CENTRO', 'GENERAL', 10, 4, TRUE),
  (@rec, 'P', 17, 'CENTRO', 'GENERAL', 11, 4, TRUE),
  (@rec, 'P', 16, 'CENTRO', 'GENERAL', 12, 4, TRUE),
  (@rec, 'P', 15, 'CENTRO', 'GENERAL', 13, 4, TRUE),
  (@rec, 'P', 14, 'CENTRO', 'GENERAL', 14, 4, TRUE),
  (@rec, 'P', 13, 'CENTRO', 'GENERAL', 15, 4, TRUE),
  (@rec, 'P', 12, 'CENTRO', 'GENERAL', 16, 4, TRUE),
  (@rec, 'P', 11, 'CENTRO', 'GENERAL', 17, 4, TRUE),
  (@rec, 'P', 10, 'CENTRO', 'GENERAL', 18, 4, TRUE),
  (@rec, 'P', 9, 'CENTRO', 'GENERAL', 19, 4, TRUE),
  (@rec, 'P', 8, 'CENTRO', 'GENERAL', 20, 4, TRUE),
  (@rec, 'P', 7, 'CENTRO', 'GENERAL', 21, 4, TRUE),
  (@rec, 'P', 6, 'DERECHA', 'GENERAL', 22, 4, TRUE),
  (@rec, 'P', 5, 'DERECHA', 'GENERAL', 23, 4, TRUE),
  (@rec, 'P', 4, 'DERECHA', 'GENERAL', 24, 4, TRUE),
  (@rec, 'P', 3, 'DERECHA', 'GENERAL', 25, 4, TRUE),
  (@rec, 'P', 2, 'DERECHA', 'GENERAL', 26, 4, TRUE),
  (@rec, 'P', 1, 'DERECHA', 'GENERAL', 27, 4, TRUE),
  -- Fila O: 27 butacas
  (@rec, 'O', 27, 'IZQUIERDA', 'GENERAL', 1, 5, TRUE),
  (@rec, 'O', 26, 'IZQUIERDA', 'GENERAL', 2, 5, TRUE),
  (@rec, 'O', 25, 'IZQUIERDA', 'GENERAL', 3, 5, TRUE),
  (@rec, 'O', 24, 'IZQUIERDA', 'GENERAL', 4, 5, TRUE),
  (@rec, 'O', 23, 'IZQUIERDA', 'GENERAL', 5, 5, TRUE),
  (@rec, 'O', 22, 'IZQUIERDA', 'GENERAL', 6, 5, TRUE),
  (@rec, 'O', 21, 'CENTRO', 'GENERAL', 7, 5, TRUE),
  (@rec, 'O', 20, 'CENTRO', 'GENERAL', 8, 5, TRUE),
  (@rec, 'O', 19, 'CENTRO', 'GENERAL', 9, 5, TRUE),
  (@rec, 'O', 18, 'CENTRO', 'GENERAL', 10, 5, TRUE),
  (@rec, 'O', 17, 'CENTRO', 'GENERAL', 11, 5, TRUE),
  (@rec, 'O', 16, 'CENTRO', 'GENERAL', 12, 5, TRUE),
  (@rec, 'O', 15, 'CENTRO', 'GENERAL', 13, 5, TRUE),
  (@rec, 'O', 14, 'CENTRO', 'GENERAL', 14, 5, TRUE),
  (@rec, 'O', 13, 'CENTRO', 'GENERAL', 15, 5, TRUE),
  (@rec, 'O', 12, 'CENTRO', 'GENERAL', 16, 5, TRUE),
  (@rec, 'O', 11, 'CENTRO', 'GENERAL', 17, 5, TRUE),
  (@rec, 'O', 10, 'CENTRO', 'GENERAL', 18, 5, TRUE),
  (@rec, 'O', 9, 'CENTRO', 'GENERAL', 19, 5, TRUE),
  (@rec, 'O', 8, 'CENTRO', 'GENERAL', 20, 5, TRUE),
  (@rec, 'O', 7, 'CENTRO', 'GENERAL', 21, 5, TRUE),
  (@rec, 'O', 6, 'DERECHA', 'GENERAL', 22, 5, TRUE),
  (@rec, 'O', 5, 'DERECHA', 'GENERAL', 23, 5, TRUE),
  (@rec, 'O', 4, 'DERECHA', 'GENERAL', 24, 5, TRUE),
  (@rec, 'O', 3, 'DERECHA', 'GENERAL', 25, 5, TRUE),
  (@rec, 'O', 2, 'DERECHA', 'GENERAL', 26, 5, TRUE),
  (@rec, 'O', 1, 'DERECHA', 'GENERAL', 27, 5, TRUE),
  -- Fila N: 27 butacas
  (@rec, 'N', 27, 'IZQUIERDA', 'GENERAL', 1, 6, TRUE),
  (@rec, 'N', 26, 'IZQUIERDA', 'GENERAL', 2, 6, TRUE),
  (@rec, 'N', 25, 'IZQUIERDA', 'GENERAL', 3, 6, TRUE),
  (@rec, 'N', 24, 'IZQUIERDA', 'GENERAL', 4, 6, TRUE),
  (@rec, 'N', 23, 'IZQUIERDA', 'GENERAL', 5, 6, TRUE),
  (@rec, 'N', 22, 'IZQUIERDA', 'GENERAL', 6, 6, TRUE),
  (@rec, 'N', 21, 'CENTRO', 'GENERAL', 7, 6, TRUE),
  (@rec, 'N', 20, 'CENTRO', 'GENERAL', 8, 6, TRUE),
  (@rec, 'N', 19, 'CENTRO', 'GENERAL', 9, 6, TRUE),
  (@rec, 'N', 18, 'CENTRO', 'GENERAL', 10, 6, TRUE),
  (@rec, 'N', 17, 'CENTRO', 'GENERAL', 11, 6, TRUE),
  (@rec, 'N', 16, 'CENTRO', 'GENERAL', 12, 6, TRUE),
  (@rec, 'N', 15, 'CENTRO', 'GENERAL', 13, 6, TRUE),
  (@rec, 'N', 14, 'CENTRO', 'GENERAL', 14, 6, TRUE),
  (@rec, 'N', 13, 'CENTRO', 'GENERAL', 15, 6, TRUE),
  (@rec, 'N', 12, 'CENTRO', 'GENERAL', 16, 6, TRUE),
  (@rec, 'N', 11, 'CENTRO', 'GENERAL', 17, 6, TRUE),
  (@rec, 'N', 10, 'CENTRO', 'GENERAL', 18, 6, TRUE),
  (@rec, 'N', 9, 'CENTRO', 'GENERAL', 19, 6, TRUE),
  (@rec, 'N', 8, 'CENTRO', 'GENERAL', 20, 6, TRUE),
  (@rec, 'N', 7, 'CENTRO', 'GENERAL', 21, 6, TRUE),
  (@rec, 'N', 6, 'DERECHA', 'GENERAL', 22, 6, TRUE),
  (@rec, 'N', 5, 'DERECHA', 'GENERAL', 23, 6, TRUE),
  (@rec, 'N', 4, 'DERECHA', 'GENERAL', 24, 6, TRUE),
  (@rec, 'N', 3, 'DERECHA', 'GENERAL', 25, 6, TRUE),
  (@rec, 'N', 2, 'DERECHA', 'GENERAL', 26, 6, TRUE),
  (@rec, 'N', 1, 'DERECHA', 'GENERAL', 27, 6, TRUE),
  -- Fila M: 27 butacas
  (@rec, 'M', 27, 'IZQUIERDA', 'GENERAL', 1, 7, TRUE),
  (@rec, 'M', 26, 'IZQUIERDA', 'GENERAL', 2, 7, TRUE),
  (@rec, 'M', 25, 'IZQUIERDA', 'GENERAL', 3, 7, TRUE),
  (@rec, 'M', 24, 'IZQUIERDA', 'GENERAL', 4, 7, TRUE),
  (@rec, 'M', 23, 'IZQUIERDA', 'GENERAL', 5, 7, TRUE),
  (@rec, 'M', 22, 'IZQUIERDA', 'GENERAL', 6, 7, TRUE),
  (@rec, 'M', 21, 'CENTRO', 'GENERAL', 7, 7, TRUE),
  (@rec, 'M', 20, 'CENTRO', 'GENERAL', 8, 7, TRUE),
  (@rec, 'M', 19, 'CENTRO', 'GENERAL', 9, 7, TRUE),
  (@rec, 'M', 18, 'CENTRO', 'GENERAL', 10, 7, TRUE),
  (@rec, 'M', 17, 'CENTRO', 'GENERAL', 11, 7, TRUE),
  (@rec, 'M', 16, 'CENTRO', 'GENERAL', 12, 7, TRUE),
  (@rec, 'M', 15, 'CENTRO', 'GENERAL', 13, 7, TRUE),
  (@rec, 'M', 14, 'CENTRO', 'GENERAL', 14, 7, TRUE),
  (@rec, 'M', 13, 'CENTRO', 'GENERAL', 15, 7, TRUE),
  (@rec, 'M', 12, 'CENTRO', 'GENERAL', 16, 7, TRUE),
  (@rec, 'M', 11, 'CENTRO', 'GENERAL', 17, 7, TRUE),
  (@rec, 'M', 10, 'CENTRO', 'GENERAL', 18, 7, TRUE),
  (@rec, 'M', 9, 'CENTRO', 'GENERAL', 19, 7, TRUE),
  (@rec, 'M', 8, 'CENTRO', 'GENERAL', 20, 7, TRUE),
  (@rec, 'M', 7, 'CENTRO', 'GENERAL', 21, 7, TRUE),
  (@rec, 'M', 6, 'DERECHA', 'GENERAL', 22, 7, TRUE),
  (@rec, 'M', 5, 'DERECHA', 'GENERAL', 23, 7, TRUE),
  (@rec, 'M', 4, 'DERECHA', 'GENERAL', 24, 7, TRUE),
  (@rec, 'M', 3, 'DERECHA', 'GENERAL', 25, 7, TRUE),
  (@rec, 'M', 2, 'DERECHA', 'GENERAL', 26, 7, TRUE),
  (@rec, 'M', 1, 'DERECHA', 'GENERAL', 27, 7, TRUE),
  -- Fila L: 27 butacas
  (@rec, 'L', 27, 'IZQUIERDA', 'GENERAL', 1, 8, TRUE),
  (@rec, 'L', 26, 'IZQUIERDA', 'GENERAL', 2, 8, TRUE),
  (@rec, 'L', 25, 'IZQUIERDA', 'GENERAL', 3, 8, TRUE),
  (@rec, 'L', 24, 'IZQUIERDA', 'GENERAL', 4, 8, TRUE),
  (@rec, 'L', 23, 'IZQUIERDA', 'GENERAL', 5, 8, TRUE),
  (@rec, 'L', 22, 'IZQUIERDA', 'GENERAL', 6, 8, TRUE),
  (@rec, 'L', 21, 'CENTRO', 'GENERAL', 7, 8, TRUE),
  (@rec, 'L', 20, 'CENTRO', 'GENERAL', 8, 8, TRUE),
  (@rec, 'L', 19, 'CENTRO', 'GENERAL', 9, 8, TRUE),
  (@rec, 'L', 18, 'CENTRO', 'GENERAL', 10, 8, TRUE),
  (@rec, 'L', 17, 'CENTRO', 'GENERAL', 11, 8, TRUE),
  (@rec, 'L', 16, 'CENTRO', 'GENERAL', 12, 8, TRUE),
  (@rec, 'L', 15, 'CENTRO', 'GENERAL', 13, 8, TRUE),
  (@rec, 'L', 14, 'CENTRO', 'GENERAL', 14, 8, TRUE),
  (@rec, 'L', 13, 'CENTRO', 'GENERAL', 15, 8, TRUE),
  (@rec, 'L', 12, 'CENTRO', 'GENERAL', 16, 8, TRUE),
  (@rec, 'L', 11, 'CENTRO', 'GENERAL', 17, 8, TRUE),
  (@rec, 'L', 10, 'CENTRO', 'GENERAL', 18, 8, TRUE),
  (@rec, 'L', 9, 'CENTRO', 'GENERAL', 19, 8, TRUE),
  (@rec, 'L', 8, 'CENTRO', 'GENERAL', 20, 8, TRUE),
  (@rec, 'L', 7, 'CENTRO', 'GENERAL', 21, 8, TRUE),
  (@rec, 'L', 6, 'DERECHA', 'GENERAL', 22, 8, TRUE),
  (@rec, 'L', 5, 'DERECHA', 'GENERAL', 23, 8, TRUE),
  (@rec, 'L', 4, 'DERECHA', 'GENERAL', 24, 8, TRUE),
  (@rec, 'L', 3, 'DERECHA', 'GENERAL', 25, 8, TRUE),
  (@rec, 'L', 2, 'DERECHA', 'GENERAL', 26, 8, TRUE),
  (@rec, 'L', 1, 'DERECHA', 'GENERAL', 27, 8, TRUE),
  -- Fila K: 27 butacas
  (@rec, 'K', 27, 'IZQUIERDA', 'GENERAL', 1, 9, TRUE),
  (@rec, 'K', 26, 'IZQUIERDA', 'GENERAL', 2, 9, TRUE),
  (@rec, 'K', 25, 'IZQUIERDA', 'GENERAL', 3, 9, TRUE),
  (@rec, 'K', 24, 'IZQUIERDA', 'GENERAL', 4, 9, TRUE),
  (@rec, 'K', 23, 'IZQUIERDA', 'GENERAL', 5, 9, TRUE),
  (@rec, 'K', 22, 'IZQUIERDA', 'GENERAL', 6, 9, TRUE),
  (@rec, 'K', 21, 'CENTRO', 'GENERAL', 7, 9, TRUE),
  (@rec, 'K', 20, 'CENTRO', 'GENERAL', 8, 9, TRUE),
  (@rec, 'K', 19, 'CENTRO', 'GENERAL', 9, 9, TRUE),
  (@rec, 'K', 18, 'CENTRO', 'GENERAL', 10, 9, TRUE),
  (@rec, 'K', 17, 'CENTRO', 'GENERAL', 11, 9, TRUE),
  (@rec, 'K', 16, 'CENTRO', 'GENERAL', 12, 9, TRUE),
  (@rec, 'K', 15, 'CENTRO', 'GENERAL', 13, 9, TRUE),
  (@rec, 'K', 14, 'CENTRO', 'GENERAL', 14, 9, TRUE),
  (@rec, 'K', 13, 'CENTRO', 'GENERAL', 15, 9, TRUE),
  (@rec, 'K', 12, 'CENTRO', 'GENERAL', 16, 9, TRUE),
  (@rec, 'K', 11, 'CENTRO', 'GENERAL', 17, 9, TRUE),
  (@rec, 'K', 10, 'CENTRO', 'GENERAL', 18, 9, TRUE),
  (@rec, 'K', 9, 'CENTRO', 'GENERAL', 19, 9, TRUE),
  (@rec, 'K', 8, 'CENTRO', 'GENERAL', 20, 9, TRUE),
  (@rec, 'K', 7, 'CENTRO', 'GENERAL', 21, 9, TRUE),
  (@rec, 'K', 6, 'DERECHA', 'GENERAL', 22, 9, TRUE),
  (@rec, 'K', 5, 'DERECHA', 'GENERAL', 23, 9, TRUE),
  (@rec, 'K', 4, 'DERECHA', 'GENERAL', 24, 9, TRUE),
  (@rec, 'K', 3, 'DERECHA', 'GENERAL', 25, 9, TRUE),
  (@rec, 'K', 2, 'DERECHA', 'GENERAL', 26, 9, TRUE),
  (@rec, 'K', 1, 'DERECHA', 'GENERAL', 27, 9, TRUE),
  -- Fila J: 27 butacas
  (@rec, 'J', 27, 'IZQUIERDA', 'GENERAL', 1, 10, TRUE),
  (@rec, 'J', 26, 'IZQUIERDA', 'GENERAL', 2, 10, TRUE),
  (@rec, 'J', 25, 'IZQUIERDA', 'GENERAL', 3, 10, TRUE),
  (@rec, 'J', 24, 'IZQUIERDA', 'GENERAL', 4, 10, TRUE),
  (@rec, 'J', 23, 'IZQUIERDA', 'GENERAL', 5, 10, TRUE),
  (@rec, 'J', 22, 'IZQUIERDA', 'GENERAL', 6, 10, TRUE),
  (@rec, 'J', 21, 'CENTRO', 'GENERAL', 7, 10, TRUE),
  (@rec, 'J', 20, 'CENTRO', 'GENERAL', 8, 10, TRUE),
  (@rec, 'J', 19, 'CENTRO', 'GENERAL', 9, 10, TRUE),
  (@rec, 'J', 18, 'CENTRO', 'GENERAL', 10, 10, TRUE),
  (@rec, 'J', 17, 'CENTRO', 'GENERAL', 11, 10, TRUE),
  (@rec, 'J', 16, 'CENTRO', 'GENERAL', 12, 10, TRUE),
  (@rec, 'J', 15, 'CENTRO', 'GENERAL', 13, 10, TRUE),
  (@rec, 'J', 14, 'CENTRO', 'GENERAL', 14, 10, TRUE),
  (@rec, 'J', 13, 'CENTRO', 'GENERAL', 15, 10, TRUE),
  (@rec, 'J', 12, 'CENTRO', 'GENERAL', 16, 10, TRUE),
  (@rec, 'J', 11, 'CENTRO', 'GENERAL', 17, 10, TRUE),
  (@rec, 'J', 10, 'CENTRO', 'GENERAL', 18, 10, TRUE),
  (@rec, 'J', 9, 'CENTRO', 'GENERAL', 19, 10, TRUE),
  (@rec, 'J', 8, 'CENTRO', 'GENERAL', 20, 10, TRUE),
  (@rec, 'J', 7, 'CENTRO', 'GENERAL', 21, 10, TRUE),
  (@rec, 'J', 6, 'DERECHA', 'GENERAL', 22, 10, TRUE),
  (@rec, 'J', 5, 'DERECHA', 'GENERAL', 23, 10, TRUE),
  (@rec, 'J', 4, 'DERECHA', 'GENERAL', 24, 10, TRUE),
  (@rec, 'J', 3, 'DERECHA', 'GENERAL', 25, 10, TRUE),
  (@rec, 'J', 2, 'DERECHA', 'GENERAL', 26, 10, TRUE),
  (@rec, 'J', 1, 'DERECHA', 'GENERAL', 27, 10, TRUE),
  -- Fila I: 27 butacas
  (@rec, 'I', 27, 'IZQUIERDA', 'GENERAL', 1, 11, TRUE),
  (@rec, 'I', 26, 'IZQUIERDA', 'GENERAL', 2, 11, TRUE),
  (@rec, 'I', 25, 'IZQUIERDA', 'GENERAL', 3, 11, TRUE),
  (@rec, 'I', 24, 'IZQUIERDA', 'GENERAL', 4, 11, TRUE),
  (@rec, 'I', 23, 'IZQUIERDA', 'GENERAL', 5, 11, TRUE),
  (@rec, 'I', 22, 'IZQUIERDA', 'GENERAL', 6, 11, TRUE),
  (@rec, 'I', 21, 'CENTRO', 'GENERAL', 7, 11, TRUE),
  (@rec, 'I', 20, 'CENTRO', 'GENERAL', 8, 11, TRUE),
  (@rec, 'I', 19, 'CENTRO', 'GENERAL', 9, 11, TRUE),
  (@rec, 'I', 18, 'CENTRO', 'GENERAL', 10, 11, TRUE),
  (@rec, 'I', 17, 'CENTRO', 'GENERAL', 11, 11, TRUE),
  (@rec, 'I', 16, 'CENTRO', 'GENERAL', 12, 11, TRUE),
  (@rec, 'I', 15, 'CENTRO', 'GENERAL', 13, 11, TRUE),
  (@rec, 'I', 14, 'CENTRO', 'GENERAL', 14, 11, TRUE),
  (@rec, 'I', 13, 'CENTRO', 'GENERAL', 15, 11, TRUE),
  (@rec, 'I', 12, 'CENTRO', 'GENERAL', 16, 11, TRUE),
  (@rec, 'I', 11, 'CENTRO', 'GENERAL', 17, 11, TRUE),
  (@rec, 'I', 10, 'CENTRO', 'GENERAL', 18, 11, TRUE),
  (@rec, 'I', 9, 'CENTRO', 'GENERAL', 19, 11, TRUE),
  (@rec, 'I', 8, 'CENTRO', 'GENERAL', 20, 11, TRUE),
  (@rec, 'I', 7, 'CENTRO', 'GENERAL', 21, 11, TRUE),
  (@rec, 'I', 6, 'DERECHA', 'GENERAL', 22, 11, TRUE),
  (@rec, 'I', 5, 'DERECHA', 'GENERAL', 23, 11, TRUE),
  (@rec, 'I', 4, 'DERECHA', 'GENERAL', 24, 11, TRUE),
  (@rec, 'I', 3, 'DERECHA', 'GENERAL', 25, 11, TRUE),
  (@rec, 'I', 2, 'DERECHA', 'GENERAL', 26, 11, TRUE),
  (@rec, 'I', 1, 'DERECHA', 'GENERAL', 27, 11, TRUE),
  -- Fila H: 27 butacas
  (@rec, 'H', 27, 'IZQUIERDA', 'GENERAL', 1, 12, TRUE),
  (@rec, 'H', 26, 'IZQUIERDA', 'GENERAL', 2, 12, TRUE),
  (@rec, 'H', 25, 'IZQUIERDA', 'GENERAL', 3, 12, TRUE),
  (@rec, 'H', 24, 'IZQUIERDA', 'GENERAL', 4, 12, TRUE),
  (@rec, 'H', 23, 'IZQUIERDA', 'GENERAL', 5, 12, TRUE),
  (@rec, 'H', 22, 'IZQUIERDA', 'GENERAL', 6, 12, TRUE),
  (@rec, 'H', 21, 'CENTRO', 'GENERAL', 7, 12, TRUE),
  (@rec, 'H', 20, 'CENTRO', 'GENERAL', 8, 12, TRUE),
  (@rec, 'H', 19, 'CENTRO', 'GENERAL', 9, 12, TRUE),
  (@rec, 'H', 18, 'CENTRO', 'GENERAL', 10, 12, TRUE),
  (@rec, 'H', 17, 'CENTRO', 'GENERAL', 11, 12, TRUE),
  (@rec, 'H', 16, 'CENTRO', 'GENERAL', 12, 12, TRUE),
  (@rec, 'H', 15, 'CENTRO', 'GENERAL', 13, 12, TRUE),
  (@rec, 'H', 14, 'CENTRO', 'GENERAL', 14, 12, TRUE),
  (@rec, 'H', 13, 'CENTRO', 'GENERAL', 15, 12, TRUE),
  (@rec, 'H', 12, 'CENTRO', 'GENERAL', 16, 12, TRUE),
  (@rec, 'H', 11, 'CENTRO', 'GENERAL', 17, 12, TRUE),
  (@rec, 'H', 10, 'CENTRO', 'GENERAL', 18, 12, TRUE),
  (@rec, 'H', 9, 'CENTRO', 'GENERAL', 19, 12, TRUE),
  (@rec, 'H', 8, 'CENTRO', 'GENERAL', 20, 12, TRUE),
  (@rec, 'H', 7, 'CENTRO', 'GENERAL', 21, 12, TRUE),
  (@rec, 'H', 6, 'DERECHA', 'GENERAL', 22, 12, TRUE),
  (@rec, 'H', 5, 'DERECHA', 'GENERAL', 23, 12, TRUE),
  (@rec, 'H', 4, 'DERECHA', 'GENERAL', 24, 12, TRUE),
  (@rec, 'H', 3, 'DERECHA', 'GENERAL', 25, 12, TRUE),
  (@rec, 'H', 2, 'DERECHA', 'GENERAL', 26, 12, TRUE),
  (@rec, 'H', 1, 'DERECHA', 'GENERAL', 27, 12, TRUE),
  -- Fila G: 27 butacas
  (@rec, 'G', 27, 'IZQUIERDA', 'GENERAL', 1, 13, TRUE),
  (@rec, 'G', 26, 'IZQUIERDA', 'GENERAL', 2, 13, TRUE),
  (@rec, 'G', 25, 'IZQUIERDA', 'GENERAL', 3, 13, TRUE),
  (@rec, 'G', 24, 'IZQUIERDA', 'GENERAL', 4, 13, TRUE),
  (@rec, 'G', 23, 'IZQUIERDA', 'GENERAL', 5, 13, TRUE),
  (@rec, 'G', 22, 'IZQUIERDA', 'GENERAL', 6, 13, TRUE),
  (@rec, 'G', 21, 'CENTRO', 'GENERAL', 7, 13, TRUE),
  (@rec, 'G', 20, 'CENTRO', 'GENERAL', 8, 13, TRUE),
  (@rec, 'G', 19, 'CENTRO', 'GENERAL', 9, 13, TRUE),
  (@rec, 'G', 18, 'CENTRO', 'GENERAL', 10, 13, TRUE),
  (@rec, 'G', 17, 'CENTRO', 'GENERAL', 11, 13, TRUE),
  (@rec, 'G', 16, 'CENTRO', 'GENERAL', 12, 13, TRUE),
  (@rec, 'G', 15, 'CENTRO', 'GENERAL', 13, 13, TRUE),
  (@rec, 'G', 14, 'CENTRO', 'GENERAL', 14, 13, TRUE),
  (@rec, 'G', 13, 'CENTRO', 'GENERAL', 15, 13, TRUE),
  (@rec, 'G', 12, 'CENTRO', 'GENERAL', 16, 13, TRUE),
  (@rec, 'G', 11, 'CENTRO', 'GENERAL', 17, 13, TRUE),
  (@rec, 'G', 10, 'CENTRO', 'GENERAL', 18, 13, TRUE),
  (@rec, 'G', 9, 'CENTRO', 'GENERAL', 19, 13, TRUE),
  (@rec, 'G', 8, 'CENTRO', 'GENERAL', 20, 13, TRUE),
  (@rec, 'G', 7, 'CENTRO', 'GENERAL', 21, 13, TRUE),
  (@rec, 'G', 6, 'DERECHA', 'GENERAL', 22, 13, TRUE),
  (@rec, 'G', 5, 'DERECHA', 'GENERAL', 23, 13, TRUE),
  (@rec, 'G', 4, 'DERECHA', 'GENERAL', 24, 13, TRUE),
  (@rec, 'G', 3, 'DERECHA', 'GENERAL', 25, 13, TRUE),
  (@rec, 'G', 2, 'DERECHA', 'GENERAL', 26, 13, TRUE),
  (@rec, 'G', 1, 'DERECHA', 'GENERAL', 27, 13, TRUE),
  -- Fila F: 27 butacas
  (@rec, 'F', 27, 'IZQUIERDA', 'GENERAL', 1, 14, TRUE),
  (@rec, 'F', 26, 'IZQUIERDA', 'GENERAL', 2, 14, TRUE),
  (@rec, 'F', 25, 'IZQUIERDA', 'GENERAL', 3, 14, TRUE),
  (@rec, 'F', 24, 'IZQUIERDA', 'GENERAL', 4, 14, TRUE),
  (@rec, 'F', 23, 'IZQUIERDA', 'GENERAL', 5, 14, TRUE),
  (@rec, 'F', 22, 'IZQUIERDA', 'GENERAL', 6, 14, TRUE),
  (@rec, 'F', 21, 'CENTRO', 'GENERAL', 7, 14, TRUE),
  (@rec, 'F', 20, 'CENTRO', 'GENERAL', 8, 14, TRUE),
  (@rec, 'F', 19, 'CENTRO', 'GENERAL', 9, 14, TRUE),
  (@rec, 'F', 18, 'CENTRO', 'GENERAL', 10, 14, TRUE),
  (@rec, 'F', 17, 'CENTRO', 'GENERAL', 11, 14, TRUE),
  (@rec, 'F', 16, 'CENTRO', 'GENERAL', 12, 14, TRUE),
  (@rec, 'F', 15, 'CENTRO', 'GENERAL', 13, 14, TRUE),
  (@rec, 'F', 14, 'CENTRO', 'GENERAL', 14, 14, TRUE),
  (@rec, 'F', 13, 'CENTRO', 'GENERAL', 15, 14, TRUE),
  (@rec, 'F', 12, 'CENTRO', 'GENERAL', 16, 14, TRUE),
  (@rec, 'F', 11, 'CENTRO', 'GENERAL', 17, 14, TRUE),
  (@rec, 'F', 10, 'CENTRO', 'GENERAL', 18, 14, TRUE),
  (@rec, 'F', 9, 'CENTRO', 'GENERAL', 19, 14, TRUE),
  (@rec, 'F', 8, 'CENTRO', 'GENERAL', 20, 14, TRUE),
  (@rec, 'F', 7, 'CENTRO', 'GENERAL', 21, 14, TRUE),
  (@rec, 'F', 6, 'DERECHA', 'GENERAL', 22, 14, TRUE),
  (@rec, 'F', 5, 'DERECHA', 'GENERAL', 23, 14, TRUE),
  (@rec, 'F', 4, 'DERECHA', 'GENERAL', 24, 14, TRUE),
  (@rec, 'F', 3, 'DERECHA', 'GENERAL', 25, 14, TRUE),
  (@rec, 'F', 2, 'DERECHA', 'GENERAL', 26, 14, TRUE),
  (@rec, 'F', 1, 'DERECHA', 'GENERAL', 27, 14, TRUE),
  -- Fila E: 27 butacas
  (@rec, 'E', 27, 'IZQUIERDA', 'GENERAL', 1, 15, TRUE),
  (@rec, 'E', 26, 'IZQUIERDA', 'GENERAL', 2, 15, TRUE),
  (@rec, 'E', 25, 'IZQUIERDA', 'GENERAL', 3, 15, TRUE),
  (@rec, 'E', 24, 'IZQUIERDA', 'GENERAL', 4, 15, TRUE),
  (@rec, 'E', 23, 'IZQUIERDA', 'GENERAL', 5, 15, TRUE),
  (@rec, 'E', 22, 'IZQUIERDA', 'GENERAL', 6, 15, TRUE),
  (@rec, 'E', 21, 'CENTRO', 'GENERAL', 7, 15, TRUE),
  (@rec, 'E', 20, 'CENTRO', 'GENERAL', 8, 15, TRUE),
  (@rec, 'E', 19, 'CENTRO', 'GENERAL', 9, 15, TRUE),
  (@rec, 'E', 18, 'CENTRO', 'GENERAL', 10, 15, TRUE),
  (@rec, 'E', 17, 'CENTRO', 'GENERAL', 11, 15, TRUE),
  (@rec, 'E', 16, 'CENTRO', 'GENERAL', 12, 15, TRUE),
  (@rec, 'E', 15, 'CENTRO', 'GENERAL', 13, 15, TRUE),
  (@rec, 'E', 14, 'CENTRO', 'GENERAL', 14, 15, TRUE),
  (@rec, 'E', 13, 'CENTRO', 'GENERAL', 15, 15, TRUE),
  (@rec, 'E', 12, 'CENTRO', 'GENERAL', 16, 15, TRUE),
  (@rec, 'E', 11, 'CENTRO', 'GENERAL', 17, 15, TRUE),
  (@rec, 'E', 10, 'CENTRO', 'GENERAL', 18, 15, TRUE),
  (@rec, 'E', 9, 'CENTRO', 'GENERAL', 19, 15, TRUE),
  (@rec, 'E', 8, 'CENTRO', 'GENERAL', 20, 15, TRUE),
  (@rec, 'E', 7, 'CENTRO', 'GENERAL', 21, 15, TRUE),
  (@rec, 'E', 6, 'DERECHA', 'GENERAL', 22, 15, TRUE),
  (@rec, 'E', 5, 'DERECHA', 'GENERAL', 23, 15, TRUE),
  (@rec, 'E', 4, 'DERECHA', 'GENERAL', 24, 15, TRUE),
  (@rec, 'E', 3, 'DERECHA', 'GENERAL', 25, 15, TRUE),
  (@rec, 'E', 2, 'DERECHA', 'GENERAL', 26, 15, TRUE),
  (@rec, 'E', 1, 'DERECHA', 'GENERAL', 27, 15, TRUE),
  -- Fila D: 27 butacas
  (@rec, 'D', 27, 'IZQUIERDA', 'GENERAL', 1, 16, TRUE),
  (@rec, 'D', 26, 'IZQUIERDA', 'GENERAL', 2, 16, TRUE),
  (@rec, 'D', 25, 'IZQUIERDA', 'GENERAL', 3, 16, TRUE),
  (@rec, 'D', 24, 'IZQUIERDA', 'GENERAL', 4, 16, TRUE),
  (@rec, 'D', 23, 'IZQUIERDA', 'GENERAL', 5, 16, TRUE),
  (@rec, 'D', 22, 'IZQUIERDA', 'GENERAL', 6, 16, TRUE),
  (@rec, 'D', 21, 'CENTRO', 'GENERAL', 7, 16, TRUE),
  (@rec, 'D', 20, 'CENTRO', 'GENERAL', 8, 16, TRUE),
  (@rec, 'D', 19, 'CENTRO', 'GENERAL', 9, 16, TRUE),
  (@rec, 'D', 18, 'CENTRO', 'GENERAL', 10, 16, TRUE),
  (@rec, 'D', 17, 'CENTRO', 'GENERAL', 11, 16, TRUE),
  (@rec, 'D', 16, 'CENTRO', 'GENERAL', 12, 16, TRUE),
  (@rec, 'D', 15, 'CENTRO', 'GENERAL', 13, 16, TRUE),
  (@rec, 'D', 14, 'CENTRO', 'GENERAL', 14, 16, TRUE),
  (@rec, 'D', 13, 'CENTRO', 'GENERAL', 15, 16, TRUE),
  (@rec, 'D', 12, 'CENTRO', 'GENERAL', 16, 16, TRUE),
  (@rec, 'D', 11, 'CENTRO', 'GENERAL', 17, 16, TRUE),
  (@rec, 'D', 10, 'CENTRO', 'GENERAL', 18, 16, TRUE),
  (@rec, 'D', 9, 'CENTRO', 'GENERAL', 19, 16, TRUE),
  (@rec, 'D', 8, 'CENTRO', 'GENERAL', 20, 16, TRUE),
  (@rec, 'D', 7, 'CENTRO', 'GENERAL', 21, 16, TRUE),
  (@rec, 'D', 6, 'DERECHA', 'GENERAL', 22, 16, TRUE),
  (@rec, 'D', 5, 'DERECHA', 'GENERAL', 23, 16, TRUE),
  (@rec, 'D', 4, 'DERECHA', 'GENERAL', 24, 16, TRUE),
  (@rec, 'D', 3, 'DERECHA', 'GENERAL', 25, 16, TRUE),
  (@rec, 'D', 2, 'DERECHA', 'GENERAL', 26, 16, TRUE),
  (@rec, 'D', 1, 'DERECHA', 'GENERAL', 27, 16, TRUE),
  -- Fila C: 25 butacas
  (@rec, 'C', 25, 'IZQUIERDA', 'GENERAL', 1, 17, TRUE),
  (@rec, 'C', 24, 'IZQUIERDA', 'GENERAL', 2, 17, TRUE),
  (@rec, 'C', 23, 'IZQUIERDA', 'GENERAL', 3, 17, TRUE),
  (@rec, 'C', 22, 'IZQUIERDA', 'GENERAL', 4, 17, TRUE),
  (@rec, 'C', 21, 'IZQUIERDA', 'GENERAL', 5, 17, TRUE),
  (@rec, 'C', 20, 'CENTRO', 'GENERAL', 6, 17, TRUE),
  (@rec, 'C', 19, 'CENTRO', 'GENERAL', 7, 17, TRUE),
  (@rec, 'C', 18, 'CENTRO', 'GENERAL', 8, 17, TRUE),
  (@rec, 'C', 17, 'CENTRO', 'GENERAL', 9, 17, TRUE),
  (@rec, 'C', 16, 'CENTRO', 'GENERAL', 10, 17, TRUE),
  (@rec, 'C', 15, 'CENTRO', 'GENERAL', 11, 17, TRUE),
  (@rec, 'C', 14, 'CENTRO', 'GENERAL', 12, 17, TRUE),
  (@rec, 'C', 13, 'CENTRO', 'GENERAL', 13, 17, TRUE),
  (@rec, 'C', 12, 'CENTRO', 'GENERAL', 14, 17, TRUE),
  (@rec, 'C', 11, 'CENTRO', 'GENERAL', 15, 17, TRUE),
  (@rec, 'C', 10, 'CENTRO', 'GENERAL', 16, 17, TRUE),
  (@rec, 'C', 9, 'CENTRO', 'GENERAL', 17, 17, TRUE),
  (@rec, 'C', 8, 'CENTRO', 'GENERAL', 18, 17, TRUE),
  (@rec, 'C', 7, 'CENTRO', 'GENERAL', 19, 17, TRUE),
  (@rec, 'C', 6, 'CENTRO', 'GENERAL', 20, 17, TRUE),
  (@rec, 'C', 5, 'DERECHA', 'GENERAL', 21, 17, TRUE),
  (@rec, 'C', 4, 'DERECHA', 'GENERAL', 22, 17, TRUE),
  (@rec, 'C', 3, 'DERECHA', 'GENERAL', 23, 17, TRUE),
  (@rec, 'C', 2, 'DERECHA', 'GENERAL', 24, 17, TRUE),
  (@rec, 'C', 1, 'DERECHA', 'GENERAL', 25, 17, TRUE),
  -- Fila B: 23 butacas
  (@rec, 'B', 23, 'IZQUIERDA', 'GENERAL', 1, 18, TRUE),
  (@rec, 'B', 22, 'IZQUIERDA', 'GENERAL', 2, 18, TRUE),
  (@rec, 'B', 21, 'IZQUIERDA', 'GENERAL', 3, 18, TRUE),
  (@rec, 'B', 20, 'IZQUIERDA', 'GENERAL', 4, 18, TRUE),
  (@rec, 'B', 19, 'CENTRO', 'GENERAL', 5, 18, TRUE),
  (@rec, 'B', 18, 'CENTRO', 'GENERAL', 6, 18, TRUE),
  (@rec, 'B', 17, 'CENTRO', 'GENERAL', 7, 18, TRUE),
  (@rec, 'B', 16, 'CENTRO', 'GENERAL', 8, 18, TRUE),
  (@rec, 'B', 15, 'CENTRO', 'GENERAL', 9, 18, TRUE),
  (@rec, 'B', 14, 'CENTRO', 'GENERAL', 10, 18, TRUE),
  (@rec, 'B', 13, 'CENTRO', 'GENERAL', 11, 18, TRUE),
  (@rec, 'B', 12, 'CENTRO', 'GENERAL', 12, 18, TRUE),
  (@rec, 'B', 11, 'CENTRO', 'GENERAL', 13, 18, TRUE),
  (@rec, 'B', 10, 'CENTRO', 'GENERAL', 14, 18, TRUE),
  (@rec, 'B', 9, 'CENTRO', 'GENERAL', 15, 18, TRUE),
  (@rec, 'B', 8, 'CENTRO', 'GENERAL', 16, 18, TRUE),
  (@rec, 'B', 7, 'CENTRO', 'GENERAL', 17, 18, TRUE),
  (@rec, 'B', 6, 'CENTRO', 'GENERAL', 18, 18, TRUE),
  (@rec, 'B', 5, 'CENTRO', 'GENERAL', 19, 18, TRUE),
  (@rec, 'B', 4, 'DERECHA', 'GENERAL', 20, 18, TRUE),
  (@rec, 'B', 3, 'DERECHA', 'GENERAL', 21, 18, TRUE),
  (@rec, 'B', 2, 'DERECHA', 'GENERAL', 22, 18, TRUE),
  (@rec, 'B', 1, 'DERECHA', 'GENERAL', 23, 18, TRUE),
  -- Fila A: 21 butacas
  (@rec, 'A', 21, 'IZQUIERDA', 'GENERAL', 1, 19, TRUE),
  (@rec, 'A', 20, 'IZQUIERDA', 'GENERAL', 2, 19, TRUE),
  (@rec, 'A', 19, 'IZQUIERDA', 'GENERAL', 3, 19, TRUE),
  (@rec, 'A', 18, 'CENTRO', 'GENERAL', 4, 19, TRUE),
  (@rec, 'A', 17, 'CENTRO', 'GENERAL', 5, 19, TRUE),
  (@rec, 'A', 16, 'CENTRO', 'GENERAL', 6, 19, TRUE),
  (@rec, 'A', 15, 'CENTRO', 'GENERAL', 7, 19, TRUE),
  (@rec, 'A', 14, 'CENTRO', 'GENERAL', 8, 19, TRUE),
  (@rec, 'A', 13, 'CENTRO', 'GENERAL', 9, 19, TRUE),
  (@rec, 'A', 12, 'CENTRO', 'GENERAL', 10, 19, TRUE),
  (@rec, 'A', 11, 'CENTRO', 'GENERAL', 11, 19, TRUE),
  (@rec, 'A', 10, 'CENTRO', 'GENERAL', 12, 19, TRUE),
  (@rec, 'A', 9, 'CENTRO', 'GENERAL', 13, 19, TRUE),
  (@rec, 'A', 8, 'CENTRO', 'GENERAL', 14, 19, TRUE),
  (@rec, 'A', 7, 'CENTRO', 'GENERAL', 15, 19, TRUE),
  (@rec, 'A', 6, 'CENTRO', 'GENERAL', 16, 19, TRUE),
  (@rec, 'A', 5, 'CENTRO', 'GENERAL', 17, 19, TRUE),
  (@rec, 'A', 4, 'CENTRO', 'GENERAL', 18, 19, TRUE),
  (@rec, 'A', 3, 'DERECHA', 'GENERAL', 19, 19, TRUE),
  (@rec, 'A', 2, 'DERECHA', 'GENERAL', 20, 19, TRUE),
  (@rec, 'A', 1, 'DERECHA', 'GENERAL', 21, 19, TRUE);

-- 469 butacas en total.

-- ---------------------------------------------------------------------------
-- 7) Backfill: los eventos que ya apuntaban al teatro por texto libre quedan
--    ligados al recinto. Solo se rellena `recintoId`; NO se activa `requiereButaca`
--    ni `soloInscritos`, porque eso es una decisión por evento del funcionario que
--    lo publica y activarlo acá cambiaría en silencio la visibilidad de eventos ya
--    publicados en la cartelera.
--
--    El LIKE cubre las variantes de tipeo del texto libre ("Teatro Municipal",
--    "Teatro Municipal de Constitución"). La colación utf8mb4_unicode_ci ya es
--    case-insensitive, así que el LOWER() es defensivo y no cambia el resultado.
--
--    Revisar el resultado después de aplicar:
--      SELECT id, titulo, lugar, recintoId FROM `Evento` ORDER BY id;
-- ---------------------------------------------------------------------------
UPDATE `Evento`
SET `recintoId` = (SELECT `id` FROM `Recinto` WHERE `slug` = 'teatro-municipal')
WHERE `recintoId` IS NULL
  AND LOWER(`lugar`) LIKE '%teatro%';

UPDATE `Evento`
SET `recintoId` = (SELECT `id` FROM `Recinto` WHERE `slug` = 'casa-de-la-cultura')
WHERE `recintoId` IS NULL
  AND LOWER(`lugar`) LIKE '%casa de la cultura%';

UPDATE `Evento`
SET `recintoId` = (SELECT `id` FROM `Recinto` WHERE `slug` = 'biblioteca-publica')
WHERE `recintoId` IS NULL
  AND LOWER(`lugar`) LIKE '%biblioteca%';


-- ============================================================================
-- VERIFICACIÓN POST-MIGRACIÓN (correr en phpMyAdmin y comparar los números)
--
--   -- Debe devolver 469
--   SELECT COUNT(*) FROM `Butaca` b
--     JOIN `Recinto` r ON r.id = b.recintoId WHERE r.slug = 'teatro-municipal';
--
--   -- Debe devolver IZQUIERDA 90 / CENTRO 285 / DERECHA 94
--   SELECT b.bloque, COUNT(*) FROM `Butaca` b
--     JOIN `Recinto` r ON r.id = b.recintoId
--     WHERE r.slug = 'teatro-municipal' GROUP BY b.bloque;
--
--   -- Debe devolver 4 filas: Q1, Q2, Q3, Q4
--   SELECT fila, numero FROM `Butaca`
--     WHERE tipo = 'MOVILIDAD_REDUCIDA' ORDER BY numero;
--
--   -- Ninguna butaca puede haber quedado sin recinto
--   SELECT COUNT(*) FROM `Butaca` WHERE recintoId IS NULL;   -- debe ser 0
--
-- ROLLBACK (todo aditivo, seguro):
--   DROP TABLE `InscripcionButaca`;
--   DROP TABLE `Butaca`;
--   ALTER TABLE `Evento` DROP FOREIGN KEY `Evento_recintoId_fkey`;
--   ALTER TABLE `Evento` DROP COLUMN `recintoId`, DROP COLUMN `soloInscritos`,
--     DROP COLUMN `requiereButaca`, DROP COLUMN `maxButacas`;
--   DROP TABLE `Recinto`;
-- ============================================================================
