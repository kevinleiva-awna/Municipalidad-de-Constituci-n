-- ============================================================================
-- Recintos culturales, butacas numeradas del teatro y eventos exclusivos del
-- pase cultural. (PostgreSQL — la copia MySQL de pre-prod es equivalente.)
--
-- Contexto: la Dirección de Cultura necesita que los eventos del Teatro Municipal
-- sean visibles solo para vecinos con cuenta, y que esos vecinos elijan butaca
-- declarando quién ocupa cada una, para después llamar a confirmar asistencia.
--
-- Todo es ADITIVO: columnas nuevas con DEFAULT, tablas nuevas y un UPDATE que solo
-- rellena `recintoId` en eventos que ya apuntaban al teatro por texto libre.
-- Ninguna fila existente pierde datos.
-- ============================================================================


-- ---------------------------------------------------------------------------
-- 0) Codificación de la sesión. El archivo está en UTF-8 y lleva tildes
--    ("Constitución", "Biblioteca Pública"). Prisma ya conecta en UTF-8, así que
--    acá es defensivo; importa si alguien lo aplica a mano con psql desde una
--    consola con otra codepage. La versión MySQL de esta migración lo necesita de
--    verdad (ver el paso 0 de su archivo).
-- ---------------------------------------------------------------------------
SET client_encoding TO 'UTF8';
-- ============================================================================


-- ---------------------------------------------------------------------------
-- 1) Enums del catálogo de butacas.
-- ---------------------------------------------------------------------------
CREATE TYPE "BloqueButaca" AS ENUM ('IZQUIERDA', 'CENTRO', 'DERECHA');
CREATE TYPE "TipoButaca" AS ENUM ('GENERAL', 'MOVILIDAD_REDUCIDA');


-- ---------------------------------------------------------------------------
-- 2) Recintos. Existe sobre todo para colgar de él el catálogo de butacas:
--    `Evento.lugar` es texto libre y con él "Teatro", "teatro municipal" y
--    "Teatro Municipal " serían tres salas distintas.
-- ---------------------------------------------------------------------------
CREATE TABLE "Recinto" (
    "id"           SERIAL       NOT NULL,
    "nombre"       TEXT         NOT NULL,
    "slug"         TEXT         NOT NULL,
    "direccion"    TEXT,
    "tieneButacas" BOOLEAN      NOT NULL DEFAULT false,
    "activo"       BOOLEAN      NOT NULL DEFAULT true,
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Recinto_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Recinto_nombre_key" ON "Recinto"("nombre");
CREATE UNIQUE INDEX "Recinto_slug_key"   ON "Recinto"("slug");


-- ---------------------------------------------------------------------------
-- 3) Catálogo físico de butacas, independiente de los eventos.
-- ---------------------------------------------------------------------------
CREATE TABLE "Butaca" (
    "id"        SERIAL         NOT NULL,
    "recintoId" INTEGER        NOT NULL,
    "fila"      TEXT           NOT NULL,
    "numero"    INTEGER        NOT NULL,
    "bloque"    "BloqueButaca" NOT NULL,
    "tipo"      "TipoButaca"   NOT NULL DEFAULT 'GENERAL',
    -- Posición visual dentro de la fila (1 = extremo izquierdo). NO coincide con
    -- `numero`: la numeración impresa decrece hacia la derecha.
    "orden"     INTEGER        NOT NULL,
    "ordenFila" INTEGER        NOT NULL,
    "activa"    BOOLEAN        NOT NULL DEFAULT true,

    CONSTRAINT "Butaca_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Butaca_recintoId_fila_numero_key" ON "Butaca"("recintoId", "fila", "numero");
CREATE INDEX "Butaca_recintoId_activa_idx" ON "Butaca"("recintoId", "activa");

ALTER TABLE "Butaca" ADD CONSTRAINT "Butaca_recintoId_fkey"
    FOREIGN KEY ("recintoId") REFERENCES "Recinto"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- 4) Butacas reservadas. Una fila = una persona.
--
-- ⚠️  El UNIQUE (eventoId, butacaId) es lo ÚNICO que impide que dos vecinos tomen
--     la misma butaca del mismo evento. Por eso `eventoId` está desnormalizado acá
--     en vez de alcanzarse navegando por `Inscripcion`.
--
-- ⚠️  Acá NO hay soft cancel: anular una inscripción BORRA estas filas. Si se
--     quedaran, el UNIQUE dejaría la butaca bloqueada para siempre. Un unique
--     parcial (WHERE estado='CONFIRMADA') lo resolvería en PostgreSQL pero no existe
--     en MySQL, y pre-prod es MySQL. La auditoría vive en Inscripcion.canceladaEn.
-- ---------------------------------------------------------------------------
CREATE TABLE "InscripcionButaca" (
    "id"            SERIAL       NOT NULL,
    "inscripcionId" INTEGER      NOT NULL,
    "butacaId"      INTEGER      NOT NULL,
    "eventoId"      INTEGER      NOT NULL,
    -- Nombre y apellido de quien ocupa la butaca (titular o acompañante).
    "nombre"        TEXT         NOT NULL,
    "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InscripcionButaca_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InscripcionButaca_eventoId_butacaId_key" ON "InscripcionButaca"("eventoId", "butacaId");
CREATE INDEX "InscripcionButaca_inscripcionId_idx" ON "InscripcionButaca"("inscripcionId");
CREATE INDEX "InscripcionButaca_butacaId_idx" ON "InscripcionButaca"("butacaId");

ALTER TABLE "InscripcionButaca" ADD CONSTRAINT "InscripcionButaca_inscripcionId_fkey"
    FOREIGN KEY ("inscripcionId") REFERENCES "Inscripcion"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "InscripcionButaca" ADD CONSTRAINT "InscripcionButaca_butacaId_fkey"
    FOREIGN KEY ("butacaId") REFERENCES "Butaca"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "InscripcionButaca" ADD CONSTRAINT "InscripcionButaca_eventoId_fkey"
    FOREIGN KEY ("eventoId") REFERENCES "Evento"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- 5) Columnas nuevas de Evento. Todas con DEFAULT, así que las filas existentes
--    quedan exactamente con el comportamiento de antes: no exclusivas, sin
--    butacas, sin recinto.
-- ---------------------------------------------------------------------------
ALTER TABLE "Evento"
  ADD COLUMN "recintoId"      INTEGER,
  ADD COLUMN "soloInscritos"  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "requiereButaca" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "maxButacas"     INTEGER NOT NULL DEFAULT 4;

CREATE INDEX "Evento_recintoId_idx" ON "Evento"("recintoId");

ALTER TABLE "Evento" ADD CONSTRAINT "Evento_recintoId_fkey"
    FOREIGN KEY ("recintoId") REFERENCES "Recinto"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- 6) Los edificios culturales.
--
--    ⚠️  Yerko menciona CUATRO edificios culturales. Acá van los tres que ya
--        aparecen como `lugar` en los datos actuales; el cuarto está pendiente de
--        que la Muni lo confirme y se agrega con un INSERT igual a estos.
--        No se inventa un nombre.
-- ---------------------------------------------------------------------------
INSERT INTO "Recinto" ("nombre", "slug", "direccion", "tieneButacas") VALUES
  ('Teatro Municipal de Constitución', 'teatro-municipal',  'Plaza de Armas s/n, Constitución', true),
  ('Casa de la Cultura',               'casa-de-la-cultura', 'O''Higgins 450, Constitución',    false),
  ('Biblioteca Pública',               'biblioteca-publica', NULL,                              false);


-- ---------------------------------------------------------------------------
-- 7) Catálogo de butacas del teatro — 469 en total.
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
INSERT INTO "Butaca"
  ("recintoId", "fila", "numero", "bloque", "tipo", "orden", "ordenFila", "activa")
SELECT r.id, v.fila, v.numero, v.bloque::"BloqueButaca", v.tipo::"TipoButaca",
       v.orden, v."ordenFila", TRUE
FROM "Recinto" r
CROSS JOIN (VALUES
  -- Fila S: 15 butacas
  ('S', 15, 'CENTRO', 'GENERAL', 1, 1),
  ('S', 14, 'CENTRO', 'GENERAL', 2, 1),
  ('S', 13, 'CENTRO', 'GENERAL', 3, 1),
  ('S', 12, 'CENTRO', 'GENERAL', 4, 1),
  ('S', 11, 'CENTRO', 'GENERAL', 5, 1),
  ('S', 10, 'CENTRO', 'GENERAL', 6, 1),
  ('S', 9, 'CENTRO', 'GENERAL', 7, 1),
  ('S', 8, 'CENTRO', 'GENERAL', 8, 1),
  ('S', 7, 'CENTRO', 'GENERAL', 9, 1),
  ('S', 6, 'CENTRO', 'GENERAL', 10, 1),
  ('S', 5, 'CENTRO', 'GENERAL', 11, 1),
  ('S', 4, 'CENTRO', 'GENERAL', 12, 1),
  ('S', 3, 'CENTRO', 'GENERAL', 13, 1),
  ('S', 2, 'CENTRO', 'GENERAL', 14, 1),
  ('S', 1, 'CENTRO', 'GENERAL', 15, 1),
  -- Fila R: 15 butacas
  ('R', 15, 'CENTRO', 'GENERAL', 1, 2),
  ('R', 14, 'CENTRO', 'GENERAL', 2, 2),
  ('R', 13, 'CENTRO', 'GENERAL', 3, 2),
  ('R', 12, 'CENTRO', 'GENERAL', 4, 2),
  ('R', 11, 'CENTRO', 'GENERAL', 5, 2),
  ('R', 10, 'CENTRO', 'GENERAL', 6, 2),
  ('R', 9, 'CENTRO', 'GENERAL', 7, 2),
  ('R', 8, 'CENTRO', 'GENERAL', 8, 2),
  ('R', 7, 'CENTRO', 'GENERAL', 9, 2),
  ('R', 6, 'CENTRO', 'GENERAL', 10, 2),
  ('R', 5, 'CENTRO', 'GENERAL', 11, 2),
  ('R', 4, 'CENTRO', 'GENERAL', 12, 2),
  ('R', 3, 'CENTRO', 'GENERAL', 13, 2),
  ('R', 2, 'CENTRO', 'GENERAL', 14, 2),
  ('R', 1, 'CENTRO', 'GENERAL', 15, 2),
  -- Fila Q: 19 butacas
  ('Q', 19, 'CENTRO', 'GENERAL', 1, 3),
  ('Q', 18, 'CENTRO', 'GENERAL', 2, 3),
  ('Q', 17, 'CENTRO', 'GENERAL', 3, 3),
  ('Q', 16, 'CENTRO', 'GENERAL', 4, 3),
  ('Q', 15, 'CENTRO', 'GENERAL', 5, 3),
  ('Q', 14, 'CENTRO', 'GENERAL', 6, 3),
  ('Q', 13, 'CENTRO', 'GENERAL', 7, 3),
  ('Q', 12, 'CENTRO', 'GENERAL', 8, 3),
  ('Q', 11, 'CENTRO', 'GENERAL', 9, 3),
  ('Q', 10, 'CENTRO', 'GENERAL', 10, 3),
  ('Q', 9, 'CENTRO', 'GENERAL', 11, 3),
  ('Q', 8, 'CENTRO', 'GENERAL', 12, 3),
  ('Q', 7, 'CENTRO', 'GENERAL', 13, 3),
  ('Q', 6, 'CENTRO', 'GENERAL', 14, 3),
  ('Q', 5, 'CENTRO', 'GENERAL', 15, 3),
  ('Q', 4, 'DERECHA', 'MOVILIDAD_REDUCIDA', 16, 3),
  ('Q', 3, 'DERECHA', 'MOVILIDAD_REDUCIDA', 17, 3),
  ('Q', 2, 'DERECHA', 'MOVILIDAD_REDUCIDA', 18, 3),
  ('Q', 1, 'DERECHA', 'MOVILIDAD_REDUCIDA', 19, 3),
  -- Fila P: 27 butacas
  ('P', 27, 'IZQUIERDA', 'GENERAL', 1, 4),
  ('P', 26, 'IZQUIERDA', 'GENERAL', 2, 4),
  ('P', 25, 'IZQUIERDA', 'GENERAL', 3, 4),
  ('P', 24, 'IZQUIERDA', 'GENERAL', 4, 4),
  ('P', 23, 'IZQUIERDA', 'GENERAL', 5, 4),
  ('P', 22, 'IZQUIERDA', 'GENERAL', 6, 4),
  ('P', 21, 'CENTRO', 'GENERAL', 7, 4),
  ('P', 20, 'CENTRO', 'GENERAL', 8, 4),
  ('P', 19, 'CENTRO', 'GENERAL', 9, 4),
  ('P', 18, 'CENTRO', 'GENERAL', 10, 4),
  ('P', 17, 'CENTRO', 'GENERAL', 11, 4),
  ('P', 16, 'CENTRO', 'GENERAL', 12, 4),
  ('P', 15, 'CENTRO', 'GENERAL', 13, 4),
  ('P', 14, 'CENTRO', 'GENERAL', 14, 4),
  ('P', 13, 'CENTRO', 'GENERAL', 15, 4),
  ('P', 12, 'CENTRO', 'GENERAL', 16, 4),
  ('P', 11, 'CENTRO', 'GENERAL', 17, 4),
  ('P', 10, 'CENTRO', 'GENERAL', 18, 4),
  ('P', 9, 'CENTRO', 'GENERAL', 19, 4),
  ('P', 8, 'CENTRO', 'GENERAL', 20, 4),
  ('P', 7, 'CENTRO', 'GENERAL', 21, 4),
  ('P', 6, 'DERECHA', 'GENERAL', 22, 4),
  ('P', 5, 'DERECHA', 'GENERAL', 23, 4),
  ('P', 4, 'DERECHA', 'GENERAL', 24, 4),
  ('P', 3, 'DERECHA', 'GENERAL', 25, 4),
  ('P', 2, 'DERECHA', 'GENERAL', 26, 4),
  ('P', 1, 'DERECHA', 'GENERAL', 27, 4),
  -- Fila O: 27 butacas
  ('O', 27, 'IZQUIERDA', 'GENERAL', 1, 5),
  ('O', 26, 'IZQUIERDA', 'GENERAL', 2, 5),
  ('O', 25, 'IZQUIERDA', 'GENERAL', 3, 5),
  ('O', 24, 'IZQUIERDA', 'GENERAL', 4, 5),
  ('O', 23, 'IZQUIERDA', 'GENERAL', 5, 5),
  ('O', 22, 'IZQUIERDA', 'GENERAL', 6, 5),
  ('O', 21, 'CENTRO', 'GENERAL', 7, 5),
  ('O', 20, 'CENTRO', 'GENERAL', 8, 5),
  ('O', 19, 'CENTRO', 'GENERAL', 9, 5),
  ('O', 18, 'CENTRO', 'GENERAL', 10, 5),
  ('O', 17, 'CENTRO', 'GENERAL', 11, 5),
  ('O', 16, 'CENTRO', 'GENERAL', 12, 5),
  ('O', 15, 'CENTRO', 'GENERAL', 13, 5),
  ('O', 14, 'CENTRO', 'GENERAL', 14, 5),
  ('O', 13, 'CENTRO', 'GENERAL', 15, 5),
  ('O', 12, 'CENTRO', 'GENERAL', 16, 5),
  ('O', 11, 'CENTRO', 'GENERAL', 17, 5),
  ('O', 10, 'CENTRO', 'GENERAL', 18, 5),
  ('O', 9, 'CENTRO', 'GENERAL', 19, 5),
  ('O', 8, 'CENTRO', 'GENERAL', 20, 5),
  ('O', 7, 'CENTRO', 'GENERAL', 21, 5),
  ('O', 6, 'DERECHA', 'GENERAL', 22, 5),
  ('O', 5, 'DERECHA', 'GENERAL', 23, 5),
  ('O', 4, 'DERECHA', 'GENERAL', 24, 5),
  ('O', 3, 'DERECHA', 'GENERAL', 25, 5),
  ('O', 2, 'DERECHA', 'GENERAL', 26, 5),
  ('O', 1, 'DERECHA', 'GENERAL', 27, 5),
  -- Fila N: 27 butacas
  ('N', 27, 'IZQUIERDA', 'GENERAL', 1, 6),
  ('N', 26, 'IZQUIERDA', 'GENERAL', 2, 6),
  ('N', 25, 'IZQUIERDA', 'GENERAL', 3, 6),
  ('N', 24, 'IZQUIERDA', 'GENERAL', 4, 6),
  ('N', 23, 'IZQUIERDA', 'GENERAL', 5, 6),
  ('N', 22, 'IZQUIERDA', 'GENERAL', 6, 6),
  ('N', 21, 'CENTRO', 'GENERAL', 7, 6),
  ('N', 20, 'CENTRO', 'GENERAL', 8, 6),
  ('N', 19, 'CENTRO', 'GENERAL', 9, 6),
  ('N', 18, 'CENTRO', 'GENERAL', 10, 6),
  ('N', 17, 'CENTRO', 'GENERAL', 11, 6),
  ('N', 16, 'CENTRO', 'GENERAL', 12, 6),
  ('N', 15, 'CENTRO', 'GENERAL', 13, 6),
  ('N', 14, 'CENTRO', 'GENERAL', 14, 6),
  ('N', 13, 'CENTRO', 'GENERAL', 15, 6),
  ('N', 12, 'CENTRO', 'GENERAL', 16, 6),
  ('N', 11, 'CENTRO', 'GENERAL', 17, 6),
  ('N', 10, 'CENTRO', 'GENERAL', 18, 6),
  ('N', 9, 'CENTRO', 'GENERAL', 19, 6),
  ('N', 8, 'CENTRO', 'GENERAL', 20, 6),
  ('N', 7, 'CENTRO', 'GENERAL', 21, 6),
  ('N', 6, 'DERECHA', 'GENERAL', 22, 6),
  ('N', 5, 'DERECHA', 'GENERAL', 23, 6),
  ('N', 4, 'DERECHA', 'GENERAL', 24, 6),
  ('N', 3, 'DERECHA', 'GENERAL', 25, 6),
  ('N', 2, 'DERECHA', 'GENERAL', 26, 6),
  ('N', 1, 'DERECHA', 'GENERAL', 27, 6),
  -- Fila M: 27 butacas
  ('M', 27, 'IZQUIERDA', 'GENERAL', 1, 7),
  ('M', 26, 'IZQUIERDA', 'GENERAL', 2, 7),
  ('M', 25, 'IZQUIERDA', 'GENERAL', 3, 7),
  ('M', 24, 'IZQUIERDA', 'GENERAL', 4, 7),
  ('M', 23, 'IZQUIERDA', 'GENERAL', 5, 7),
  ('M', 22, 'IZQUIERDA', 'GENERAL', 6, 7),
  ('M', 21, 'CENTRO', 'GENERAL', 7, 7),
  ('M', 20, 'CENTRO', 'GENERAL', 8, 7),
  ('M', 19, 'CENTRO', 'GENERAL', 9, 7),
  ('M', 18, 'CENTRO', 'GENERAL', 10, 7),
  ('M', 17, 'CENTRO', 'GENERAL', 11, 7),
  ('M', 16, 'CENTRO', 'GENERAL', 12, 7),
  ('M', 15, 'CENTRO', 'GENERAL', 13, 7),
  ('M', 14, 'CENTRO', 'GENERAL', 14, 7),
  ('M', 13, 'CENTRO', 'GENERAL', 15, 7),
  ('M', 12, 'CENTRO', 'GENERAL', 16, 7),
  ('M', 11, 'CENTRO', 'GENERAL', 17, 7),
  ('M', 10, 'CENTRO', 'GENERAL', 18, 7),
  ('M', 9, 'CENTRO', 'GENERAL', 19, 7),
  ('M', 8, 'CENTRO', 'GENERAL', 20, 7),
  ('M', 7, 'CENTRO', 'GENERAL', 21, 7),
  ('M', 6, 'DERECHA', 'GENERAL', 22, 7),
  ('M', 5, 'DERECHA', 'GENERAL', 23, 7),
  ('M', 4, 'DERECHA', 'GENERAL', 24, 7),
  ('M', 3, 'DERECHA', 'GENERAL', 25, 7),
  ('M', 2, 'DERECHA', 'GENERAL', 26, 7),
  ('M', 1, 'DERECHA', 'GENERAL', 27, 7),
  -- Fila L: 27 butacas
  ('L', 27, 'IZQUIERDA', 'GENERAL', 1, 8),
  ('L', 26, 'IZQUIERDA', 'GENERAL', 2, 8),
  ('L', 25, 'IZQUIERDA', 'GENERAL', 3, 8),
  ('L', 24, 'IZQUIERDA', 'GENERAL', 4, 8),
  ('L', 23, 'IZQUIERDA', 'GENERAL', 5, 8),
  ('L', 22, 'IZQUIERDA', 'GENERAL', 6, 8),
  ('L', 21, 'CENTRO', 'GENERAL', 7, 8),
  ('L', 20, 'CENTRO', 'GENERAL', 8, 8),
  ('L', 19, 'CENTRO', 'GENERAL', 9, 8),
  ('L', 18, 'CENTRO', 'GENERAL', 10, 8),
  ('L', 17, 'CENTRO', 'GENERAL', 11, 8),
  ('L', 16, 'CENTRO', 'GENERAL', 12, 8),
  ('L', 15, 'CENTRO', 'GENERAL', 13, 8),
  ('L', 14, 'CENTRO', 'GENERAL', 14, 8),
  ('L', 13, 'CENTRO', 'GENERAL', 15, 8),
  ('L', 12, 'CENTRO', 'GENERAL', 16, 8),
  ('L', 11, 'CENTRO', 'GENERAL', 17, 8),
  ('L', 10, 'CENTRO', 'GENERAL', 18, 8),
  ('L', 9, 'CENTRO', 'GENERAL', 19, 8),
  ('L', 8, 'CENTRO', 'GENERAL', 20, 8),
  ('L', 7, 'CENTRO', 'GENERAL', 21, 8),
  ('L', 6, 'DERECHA', 'GENERAL', 22, 8),
  ('L', 5, 'DERECHA', 'GENERAL', 23, 8),
  ('L', 4, 'DERECHA', 'GENERAL', 24, 8),
  ('L', 3, 'DERECHA', 'GENERAL', 25, 8),
  ('L', 2, 'DERECHA', 'GENERAL', 26, 8),
  ('L', 1, 'DERECHA', 'GENERAL', 27, 8),
  -- Fila K: 27 butacas
  ('K', 27, 'IZQUIERDA', 'GENERAL', 1, 9),
  ('K', 26, 'IZQUIERDA', 'GENERAL', 2, 9),
  ('K', 25, 'IZQUIERDA', 'GENERAL', 3, 9),
  ('K', 24, 'IZQUIERDA', 'GENERAL', 4, 9),
  ('K', 23, 'IZQUIERDA', 'GENERAL', 5, 9),
  ('K', 22, 'IZQUIERDA', 'GENERAL', 6, 9),
  ('K', 21, 'CENTRO', 'GENERAL', 7, 9),
  ('K', 20, 'CENTRO', 'GENERAL', 8, 9),
  ('K', 19, 'CENTRO', 'GENERAL', 9, 9),
  ('K', 18, 'CENTRO', 'GENERAL', 10, 9),
  ('K', 17, 'CENTRO', 'GENERAL', 11, 9),
  ('K', 16, 'CENTRO', 'GENERAL', 12, 9),
  ('K', 15, 'CENTRO', 'GENERAL', 13, 9),
  ('K', 14, 'CENTRO', 'GENERAL', 14, 9),
  ('K', 13, 'CENTRO', 'GENERAL', 15, 9),
  ('K', 12, 'CENTRO', 'GENERAL', 16, 9),
  ('K', 11, 'CENTRO', 'GENERAL', 17, 9),
  ('K', 10, 'CENTRO', 'GENERAL', 18, 9),
  ('K', 9, 'CENTRO', 'GENERAL', 19, 9),
  ('K', 8, 'CENTRO', 'GENERAL', 20, 9),
  ('K', 7, 'CENTRO', 'GENERAL', 21, 9),
  ('K', 6, 'DERECHA', 'GENERAL', 22, 9),
  ('K', 5, 'DERECHA', 'GENERAL', 23, 9),
  ('K', 4, 'DERECHA', 'GENERAL', 24, 9),
  ('K', 3, 'DERECHA', 'GENERAL', 25, 9),
  ('K', 2, 'DERECHA', 'GENERAL', 26, 9),
  ('K', 1, 'DERECHA', 'GENERAL', 27, 9),
  -- Fila J: 27 butacas
  ('J', 27, 'IZQUIERDA', 'GENERAL', 1, 10),
  ('J', 26, 'IZQUIERDA', 'GENERAL', 2, 10),
  ('J', 25, 'IZQUIERDA', 'GENERAL', 3, 10),
  ('J', 24, 'IZQUIERDA', 'GENERAL', 4, 10),
  ('J', 23, 'IZQUIERDA', 'GENERAL', 5, 10),
  ('J', 22, 'IZQUIERDA', 'GENERAL', 6, 10),
  ('J', 21, 'CENTRO', 'GENERAL', 7, 10),
  ('J', 20, 'CENTRO', 'GENERAL', 8, 10),
  ('J', 19, 'CENTRO', 'GENERAL', 9, 10),
  ('J', 18, 'CENTRO', 'GENERAL', 10, 10),
  ('J', 17, 'CENTRO', 'GENERAL', 11, 10),
  ('J', 16, 'CENTRO', 'GENERAL', 12, 10),
  ('J', 15, 'CENTRO', 'GENERAL', 13, 10),
  ('J', 14, 'CENTRO', 'GENERAL', 14, 10),
  ('J', 13, 'CENTRO', 'GENERAL', 15, 10),
  ('J', 12, 'CENTRO', 'GENERAL', 16, 10),
  ('J', 11, 'CENTRO', 'GENERAL', 17, 10),
  ('J', 10, 'CENTRO', 'GENERAL', 18, 10),
  ('J', 9, 'CENTRO', 'GENERAL', 19, 10),
  ('J', 8, 'CENTRO', 'GENERAL', 20, 10),
  ('J', 7, 'CENTRO', 'GENERAL', 21, 10),
  ('J', 6, 'DERECHA', 'GENERAL', 22, 10),
  ('J', 5, 'DERECHA', 'GENERAL', 23, 10),
  ('J', 4, 'DERECHA', 'GENERAL', 24, 10),
  ('J', 3, 'DERECHA', 'GENERAL', 25, 10),
  ('J', 2, 'DERECHA', 'GENERAL', 26, 10),
  ('J', 1, 'DERECHA', 'GENERAL', 27, 10),
  -- Fila I: 27 butacas
  ('I', 27, 'IZQUIERDA', 'GENERAL', 1, 11),
  ('I', 26, 'IZQUIERDA', 'GENERAL', 2, 11),
  ('I', 25, 'IZQUIERDA', 'GENERAL', 3, 11),
  ('I', 24, 'IZQUIERDA', 'GENERAL', 4, 11),
  ('I', 23, 'IZQUIERDA', 'GENERAL', 5, 11),
  ('I', 22, 'IZQUIERDA', 'GENERAL', 6, 11),
  ('I', 21, 'CENTRO', 'GENERAL', 7, 11),
  ('I', 20, 'CENTRO', 'GENERAL', 8, 11),
  ('I', 19, 'CENTRO', 'GENERAL', 9, 11),
  ('I', 18, 'CENTRO', 'GENERAL', 10, 11),
  ('I', 17, 'CENTRO', 'GENERAL', 11, 11),
  ('I', 16, 'CENTRO', 'GENERAL', 12, 11),
  ('I', 15, 'CENTRO', 'GENERAL', 13, 11),
  ('I', 14, 'CENTRO', 'GENERAL', 14, 11),
  ('I', 13, 'CENTRO', 'GENERAL', 15, 11),
  ('I', 12, 'CENTRO', 'GENERAL', 16, 11),
  ('I', 11, 'CENTRO', 'GENERAL', 17, 11),
  ('I', 10, 'CENTRO', 'GENERAL', 18, 11),
  ('I', 9, 'CENTRO', 'GENERAL', 19, 11),
  ('I', 8, 'CENTRO', 'GENERAL', 20, 11),
  ('I', 7, 'CENTRO', 'GENERAL', 21, 11),
  ('I', 6, 'DERECHA', 'GENERAL', 22, 11),
  ('I', 5, 'DERECHA', 'GENERAL', 23, 11),
  ('I', 4, 'DERECHA', 'GENERAL', 24, 11),
  ('I', 3, 'DERECHA', 'GENERAL', 25, 11),
  ('I', 2, 'DERECHA', 'GENERAL', 26, 11),
  ('I', 1, 'DERECHA', 'GENERAL', 27, 11),
  -- Fila H: 27 butacas
  ('H', 27, 'IZQUIERDA', 'GENERAL', 1, 12),
  ('H', 26, 'IZQUIERDA', 'GENERAL', 2, 12),
  ('H', 25, 'IZQUIERDA', 'GENERAL', 3, 12),
  ('H', 24, 'IZQUIERDA', 'GENERAL', 4, 12),
  ('H', 23, 'IZQUIERDA', 'GENERAL', 5, 12),
  ('H', 22, 'IZQUIERDA', 'GENERAL', 6, 12),
  ('H', 21, 'CENTRO', 'GENERAL', 7, 12),
  ('H', 20, 'CENTRO', 'GENERAL', 8, 12),
  ('H', 19, 'CENTRO', 'GENERAL', 9, 12),
  ('H', 18, 'CENTRO', 'GENERAL', 10, 12),
  ('H', 17, 'CENTRO', 'GENERAL', 11, 12),
  ('H', 16, 'CENTRO', 'GENERAL', 12, 12),
  ('H', 15, 'CENTRO', 'GENERAL', 13, 12),
  ('H', 14, 'CENTRO', 'GENERAL', 14, 12),
  ('H', 13, 'CENTRO', 'GENERAL', 15, 12),
  ('H', 12, 'CENTRO', 'GENERAL', 16, 12),
  ('H', 11, 'CENTRO', 'GENERAL', 17, 12),
  ('H', 10, 'CENTRO', 'GENERAL', 18, 12),
  ('H', 9, 'CENTRO', 'GENERAL', 19, 12),
  ('H', 8, 'CENTRO', 'GENERAL', 20, 12),
  ('H', 7, 'CENTRO', 'GENERAL', 21, 12),
  ('H', 6, 'DERECHA', 'GENERAL', 22, 12),
  ('H', 5, 'DERECHA', 'GENERAL', 23, 12),
  ('H', 4, 'DERECHA', 'GENERAL', 24, 12),
  ('H', 3, 'DERECHA', 'GENERAL', 25, 12),
  ('H', 2, 'DERECHA', 'GENERAL', 26, 12),
  ('H', 1, 'DERECHA', 'GENERAL', 27, 12),
  -- Fila G: 27 butacas
  ('G', 27, 'IZQUIERDA', 'GENERAL', 1, 13),
  ('G', 26, 'IZQUIERDA', 'GENERAL', 2, 13),
  ('G', 25, 'IZQUIERDA', 'GENERAL', 3, 13),
  ('G', 24, 'IZQUIERDA', 'GENERAL', 4, 13),
  ('G', 23, 'IZQUIERDA', 'GENERAL', 5, 13),
  ('G', 22, 'IZQUIERDA', 'GENERAL', 6, 13),
  ('G', 21, 'CENTRO', 'GENERAL', 7, 13),
  ('G', 20, 'CENTRO', 'GENERAL', 8, 13),
  ('G', 19, 'CENTRO', 'GENERAL', 9, 13),
  ('G', 18, 'CENTRO', 'GENERAL', 10, 13),
  ('G', 17, 'CENTRO', 'GENERAL', 11, 13),
  ('G', 16, 'CENTRO', 'GENERAL', 12, 13),
  ('G', 15, 'CENTRO', 'GENERAL', 13, 13),
  ('G', 14, 'CENTRO', 'GENERAL', 14, 13),
  ('G', 13, 'CENTRO', 'GENERAL', 15, 13),
  ('G', 12, 'CENTRO', 'GENERAL', 16, 13),
  ('G', 11, 'CENTRO', 'GENERAL', 17, 13),
  ('G', 10, 'CENTRO', 'GENERAL', 18, 13),
  ('G', 9, 'CENTRO', 'GENERAL', 19, 13),
  ('G', 8, 'CENTRO', 'GENERAL', 20, 13),
  ('G', 7, 'CENTRO', 'GENERAL', 21, 13),
  ('G', 6, 'DERECHA', 'GENERAL', 22, 13),
  ('G', 5, 'DERECHA', 'GENERAL', 23, 13),
  ('G', 4, 'DERECHA', 'GENERAL', 24, 13),
  ('G', 3, 'DERECHA', 'GENERAL', 25, 13),
  ('G', 2, 'DERECHA', 'GENERAL', 26, 13),
  ('G', 1, 'DERECHA', 'GENERAL', 27, 13),
  -- Fila F: 27 butacas
  ('F', 27, 'IZQUIERDA', 'GENERAL', 1, 14),
  ('F', 26, 'IZQUIERDA', 'GENERAL', 2, 14),
  ('F', 25, 'IZQUIERDA', 'GENERAL', 3, 14),
  ('F', 24, 'IZQUIERDA', 'GENERAL', 4, 14),
  ('F', 23, 'IZQUIERDA', 'GENERAL', 5, 14),
  ('F', 22, 'IZQUIERDA', 'GENERAL', 6, 14),
  ('F', 21, 'CENTRO', 'GENERAL', 7, 14),
  ('F', 20, 'CENTRO', 'GENERAL', 8, 14),
  ('F', 19, 'CENTRO', 'GENERAL', 9, 14),
  ('F', 18, 'CENTRO', 'GENERAL', 10, 14),
  ('F', 17, 'CENTRO', 'GENERAL', 11, 14),
  ('F', 16, 'CENTRO', 'GENERAL', 12, 14),
  ('F', 15, 'CENTRO', 'GENERAL', 13, 14),
  ('F', 14, 'CENTRO', 'GENERAL', 14, 14),
  ('F', 13, 'CENTRO', 'GENERAL', 15, 14),
  ('F', 12, 'CENTRO', 'GENERAL', 16, 14),
  ('F', 11, 'CENTRO', 'GENERAL', 17, 14),
  ('F', 10, 'CENTRO', 'GENERAL', 18, 14),
  ('F', 9, 'CENTRO', 'GENERAL', 19, 14),
  ('F', 8, 'CENTRO', 'GENERAL', 20, 14),
  ('F', 7, 'CENTRO', 'GENERAL', 21, 14),
  ('F', 6, 'DERECHA', 'GENERAL', 22, 14),
  ('F', 5, 'DERECHA', 'GENERAL', 23, 14),
  ('F', 4, 'DERECHA', 'GENERAL', 24, 14),
  ('F', 3, 'DERECHA', 'GENERAL', 25, 14),
  ('F', 2, 'DERECHA', 'GENERAL', 26, 14),
  ('F', 1, 'DERECHA', 'GENERAL', 27, 14),
  -- Fila E: 27 butacas
  ('E', 27, 'IZQUIERDA', 'GENERAL', 1, 15),
  ('E', 26, 'IZQUIERDA', 'GENERAL', 2, 15),
  ('E', 25, 'IZQUIERDA', 'GENERAL', 3, 15),
  ('E', 24, 'IZQUIERDA', 'GENERAL', 4, 15),
  ('E', 23, 'IZQUIERDA', 'GENERAL', 5, 15),
  ('E', 22, 'IZQUIERDA', 'GENERAL', 6, 15),
  ('E', 21, 'CENTRO', 'GENERAL', 7, 15),
  ('E', 20, 'CENTRO', 'GENERAL', 8, 15),
  ('E', 19, 'CENTRO', 'GENERAL', 9, 15),
  ('E', 18, 'CENTRO', 'GENERAL', 10, 15),
  ('E', 17, 'CENTRO', 'GENERAL', 11, 15),
  ('E', 16, 'CENTRO', 'GENERAL', 12, 15),
  ('E', 15, 'CENTRO', 'GENERAL', 13, 15),
  ('E', 14, 'CENTRO', 'GENERAL', 14, 15),
  ('E', 13, 'CENTRO', 'GENERAL', 15, 15),
  ('E', 12, 'CENTRO', 'GENERAL', 16, 15),
  ('E', 11, 'CENTRO', 'GENERAL', 17, 15),
  ('E', 10, 'CENTRO', 'GENERAL', 18, 15),
  ('E', 9, 'CENTRO', 'GENERAL', 19, 15),
  ('E', 8, 'CENTRO', 'GENERAL', 20, 15),
  ('E', 7, 'CENTRO', 'GENERAL', 21, 15),
  ('E', 6, 'DERECHA', 'GENERAL', 22, 15),
  ('E', 5, 'DERECHA', 'GENERAL', 23, 15),
  ('E', 4, 'DERECHA', 'GENERAL', 24, 15),
  ('E', 3, 'DERECHA', 'GENERAL', 25, 15),
  ('E', 2, 'DERECHA', 'GENERAL', 26, 15),
  ('E', 1, 'DERECHA', 'GENERAL', 27, 15),
  -- Fila D: 27 butacas
  ('D', 27, 'IZQUIERDA', 'GENERAL', 1, 16),
  ('D', 26, 'IZQUIERDA', 'GENERAL', 2, 16),
  ('D', 25, 'IZQUIERDA', 'GENERAL', 3, 16),
  ('D', 24, 'IZQUIERDA', 'GENERAL', 4, 16),
  ('D', 23, 'IZQUIERDA', 'GENERAL', 5, 16),
  ('D', 22, 'IZQUIERDA', 'GENERAL', 6, 16),
  ('D', 21, 'CENTRO', 'GENERAL', 7, 16),
  ('D', 20, 'CENTRO', 'GENERAL', 8, 16),
  ('D', 19, 'CENTRO', 'GENERAL', 9, 16),
  ('D', 18, 'CENTRO', 'GENERAL', 10, 16),
  ('D', 17, 'CENTRO', 'GENERAL', 11, 16),
  ('D', 16, 'CENTRO', 'GENERAL', 12, 16),
  ('D', 15, 'CENTRO', 'GENERAL', 13, 16),
  ('D', 14, 'CENTRO', 'GENERAL', 14, 16),
  ('D', 13, 'CENTRO', 'GENERAL', 15, 16),
  ('D', 12, 'CENTRO', 'GENERAL', 16, 16),
  ('D', 11, 'CENTRO', 'GENERAL', 17, 16),
  ('D', 10, 'CENTRO', 'GENERAL', 18, 16),
  ('D', 9, 'CENTRO', 'GENERAL', 19, 16),
  ('D', 8, 'CENTRO', 'GENERAL', 20, 16),
  ('D', 7, 'CENTRO', 'GENERAL', 21, 16),
  ('D', 6, 'DERECHA', 'GENERAL', 22, 16),
  ('D', 5, 'DERECHA', 'GENERAL', 23, 16),
  ('D', 4, 'DERECHA', 'GENERAL', 24, 16),
  ('D', 3, 'DERECHA', 'GENERAL', 25, 16),
  ('D', 2, 'DERECHA', 'GENERAL', 26, 16),
  ('D', 1, 'DERECHA', 'GENERAL', 27, 16),
  -- Fila C: 25 butacas
  ('C', 25, 'IZQUIERDA', 'GENERAL', 1, 17),
  ('C', 24, 'IZQUIERDA', 'GENERAL', 2, 17),
  ('C', 23, 'IZQUIERDA', 'GENERAL', 3, 17),
  ('C', 22, 'IZQUIERDA', 'GENERAL', 4, 17),
  ('C', 21, 'IZQUIERDA', 'GENERAL', 5, 17),
  ('C', 20, 'CENTRO', 'GENERAL', 6, 17),
  ('C', 19, 'CENTRO', 'GENERAL', 7, 17),
  ('C', 18, 'CENTRO', 'GENERAL', 8, 17),
  ('C', 17, 'CENTRO', 'GENERAL', 9, 17),
  ('C', 16, 'CENTRO', 'GENERAL', 10, 17),
  ('C', 15, 'CENTRO', 'GENERAL', 11, 17),
  ('C', 14, 'CENTRO', 'GENERAL', 12, 17),
  ('C', 13, 'CENTRO', 'GENERAL', 13, 17),
  ('C', 12, 'CENTRO', 'GENERAL', 14, 17),
  ('C', 11, 'CENTRO', 'GENERAL', 15, 17),
  ('C', 10, 'CENTRO', 'GENERAL', 16, 17),
  ('C', 9, 'CENTRO', 'GENERAL', 17, 17),
  ('C', 8, 'CENTRO', 'GENERAL', 18, 17),
  ('C', 7, 'CENTRO', 'GENERAL', 19, 17),
  ('C', 6, 'CENTRO', 'GENERAL', 20, 17),
  ('C', 5, 'DERECHA', 'GENERAL', 21, 17),
  ('C', 4, 'DERECHA', 'GENERAL', 22, 17),
  ('C', 3, 'DERECHA', 'GENERAL', 23, 17),
  ('C', 2, 'DERECHA', 'GENERAL', 24, 17),
  ('C', 1, 'DERECHA', 'GENERAL', 25, 17),
  -- Fila B: 23 butacas
  ('B', 23, 'IZQUIERDA', 'GENERAL', 1, 18),
  ('B', 22, 'IZQUIERDA', 'GENERAL', 2, 18),
  ('B', 21, 'IZQUIERDA', 'GENERAL', 3, 18),
  ('B', 20, 'IZQUIERDA', 'GENERAL', 4, 18),
  ('B', 19, 'CENTRO', 'GENERAL', 5, 18),
  ('B', 18, 'CENTRO', 'GENERAL', 6, 18),
  ('B', 17, 'CENTRO', 'GENERAL', 7, 18),
  ('B', 16, 'CENTRO', 'GENERAL', 8, 18),
  ('B', 15, 'CENTRO', 'GENERAL', 9, 18),
  ('B', 14, 'CENTRO', 'GENERAL', 10, 18),
  ('B', 13, 'CENTRO', 'GENERAL', 11, 18),
  ('B', 12, 'CENTRO', 'GENERAL', 12, 18),
  ('B', 11, 'CENTRO', 'GENERAL', 13, 18),
  ('B', 10, 'CENTRO', 'GENERAL', 14, 18),
  ('B', 9, 'CENTRO', 'GENERAL', 15, 18),
  ('B', 8, 'CENTRO', 'GENERAL', 16, 18),
  ('B', 7, 'CENTRO', 'GENERAL', 17, 18),
  ('B', 6, 'CENTRO', 'GENERAL', 18, 18),
  ('B', 5, 'CENTRO', 'GENERAL', 19, 18),
  ('B', 4, 'DERECHA', 'GENERAL', 20, 18),
  ('B', 3, 'DERECHA', 'GENERAL', 21, 18),
  ('B', 2, 'DERECHA', 'GENERAL', 22, 18),
  ('B', 1, 'DERECHA', 'GENERAL', 23, 18),
  -- Fila A: 21 butacas
  ('A', 21, 'IZQUIERDA', 'GENERAL', 1, 19),
  ('A', 20, 'IZQUIERDA', 'GENERAL', 2, 19),
  ('A', 19, 'IZQUIERDA', 'GENERAL', 3, 19),
  ('A', 18, 'CENTRO', 'GENERAL', 4, 19),
  ('A', 17, 'CENTRO', 'GENERAL', 5, 19),
  ('A', 16, 'CENTRO', 'GENERAL', 6, 19),
  ('A', 15, 'CENTRO', 'GENERAL', 7, 19),
  ('A', 14, 'CENTRO', 'GENERAL', 8, 19),
  ('A', 13, 'CENTRO', 'GENERAL', 9, 19),
  ('A', 12, 'CENTRO', 'GENERAL', 10, 19),
  ('A', 11, 'CENTRO', 'GENERAL', 11, 19),
  ('A', 10, 'CENTRO', 'GENERAL', 12, 19),
  ('A', 9, 'CENTRO', 'GENERAL', 13, 19),
  ('A', 8, 'CENTRO', 'GENERAL', 14, 19),
  ('A', 7, 'CENTRO', 'GENERAL', 15, 19),
  ('A', 6, 'CENTRO', 'GENERAL', 16, 19),
  ('A', 5, 'CENTRO', 'GENERAL', 17, 19),
  ('A', 4, 'CENTRO', 'GENERAL', 18, 19),
  ('A', 3, 'DERECHA', 'GENERAL', 19, 19),
  ('A', 2, 'DERECHA', 'GENERAL', 20, 19),
  ('A', 1, 'DERECHA', 'GENERAL', 21, 19)
) AS v(fila, numero, bloque, tipo, orden, "ordenFila")
WHERE r.slug = 'teatro-municipal';

-- 469 butacas en total.

-- ---------------------------------------------------------------------------
-- 8) Backfill: los eventos que ya apuntaban al teatro por texto libre quedan
--    ligados al recinto. Solo se rellena `recintoId`; NO se activa `requiereButaca`
--    ni `soloInscritos`, porque eso es una decisión por evento del funcionario que
--    lo publica y activarlo acá cambiaría en silencio la visibilidad de eventos ya
--    publicados.
--
--    El LIKE cubre las variantes de tipeo del texto libre ("Teatro Municipal",
--    "Teatro Municipal de Constitución"). Revisar el resultado después de aplicar:
--      SELECT id, titulo, lugar, "recintoId" FROM "Evento" ORDER BY id;
-- ---------------------------------------------------------------------------
UPDATE "Evento"
SET "recintoId" = (SELECT "id" FROM "Recinto" WHERE "slug" = 'teatro-municipal')
WHERE "recintoId" IS NULL
  AND LOWER("lugar") LIKE '%teatro%';

UPDATE "Evento"
SET "recintoId" = (SELECT "id" FROM "Recinto" WHERE "slug" = 'casa-de-la-cultura')
WHERE "recintoId" IS NULL
  AND LOWER("lugar") LIKE '%casa de la cultura%';

UPDATE "Evento"
SET "recintoId" = (SELECT "id" FROM "Recinto" WHERE "slug" = 'biblioteca-publica')
WHERE "recintoId" IS NULL
  AND LOWER("lugar") LIKE '%biblioteca%';


-- ============================================================================
-- VERIFICACIÓN POST-MIGRACIÓN
--
--   -- Debe devolver 469
--   SELECT COUNT(*) FROM "Butaca" b
--     JOIN "Recinto" r ON r.id = b."recintoId" WHERE r.slug = 'teatro-municipal';
--
--   -- Debe devolver 90 / 285 / 94
--   SELECT b.bloque, COUNT(*) FROM "Butaca" b
--     JOIN "Recinto" r ON r.id = b."recintoId"
--     WHERE r.slug = 'teatro-municipal' GROUP BY b.bloque;
--
--   -- Debe devolver 4 filas: Q1..Q4
--   SELECT fila, numero FROM "Butaca"
--     WHERE tipo = 'MOVILIDAD_REDUCIDA' ORDER BY numero;
--
-- ROLLBACK (todo aditivo, seguro):
--   DROP TABLE "InscripcionButaca";
--   DROP TABLE "Butaca";
--   ALTER TABLE "Evento" DROP CONSTRAINT "Evento_recintoId_fkey";
--   DROP INDEX "Evento_recintoId_idx";
--   ALTER TABLE "Evento" DROP COLUMN "recintoId", DROP COLUMN "soloInscritos",
--     DROP COLUMN "requiereButaca", DROP COLUMN "maxButacas";
--   DROP TABLE "Recinto";
--   DROP TYPE "TipoButaca"; DROP TYPE "BloqueButaca";
-- ============================================================================
