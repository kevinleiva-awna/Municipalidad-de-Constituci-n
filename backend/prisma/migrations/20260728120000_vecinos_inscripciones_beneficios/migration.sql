-- ============================================================================
-- Datos del vecino (apellido, RUT, teléfono, dirección, sector),
-- inscripciones a eventos con control de aforo, y beneficios.
--
-- Todo es aditivo excepto el bloque DATA MIGRATION, que reescribe filas
-- existentes de User para partir `nombre` en `nombre` + `apellido`.
--
-- El equivalente para MySQL (pre-prod) está en
-- deploy/preprod/backend/prisma/migrations/20260728120000_.../migration.sql
-- y NO es este archivo: el orden del SET del UPDATE importa distinto en MySQL.
-- ============================================================================

-- CreateEnum
CREATE TYPE "EstadoInscripcion" AS ENUM ('CONFIRMADA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "TipoDescuento" AS ENUM ('PORCENTAJE', 'MONTO', 'DOSXUNO', 'OTRO');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "apellido" TEXT,
ADD COLUMN     "direccion" TEXT,
ADD COLUMN     "rut" TEXT,
ADD COLUMN     "sector" TEXT,
ADD COLUMN     "telefono" TEXT;

-- ---------------------------------------------------------------------------
-- DATA MIGRATION — dividir el nombre completo en nombre + apellido.
--
--   Heurística chilena:
--     4+ palabras  -> las 2 primeras son nombres, el resto apellidos
--     2-3 palabras -> la 1ra es nombre, el resto apellidos
--     1 palabra    -> apellido queda NULL (el vecino lo completa en su perfil)
--
-- En PostgreSQL todas las expresiones del SET se evalúan con los valores VIEJOS
-- de la fila, así que el orden de las asignaciones es irrelevante. En MySQL NO:
-- ver la nota en la migración de pre-prod.
--
-- Casos como "María de los Ángeles Pérez" quedan mal partidos. Revisar después:
--   SELECT id, nombre, apellido, email FROM "User";
-- ---------------------------------------------------------------------------
UPDATE "User"
SET "apellido" = CASE
      WHEN CHAR_LENGTH(TRIM("nombre")) - CHAR_LENGTH(REPLACE(TRIM("nombre"), ' ', '')) >= 3
        THEN NULLIF(TRIM(SUBSTRING(TRIM("nombre") FROM CHAR_LENGTH(SPLIT_PART(TRIM("nombre"), ' ', 1)) + CHAR_LENGTH(SPLIT_PART(TRIM("nombre"), ' ', 2)) + 3)), '')
      WHEN POSITION(' ' IN TRIM("nombre")) > 0
        THEN NULLIF(TRIM(SUBSTRING(TRIM("nombre") FROM POSITION(' ' IN TRIM("nombre")) + 1)), '')
      ELSE NULL
    END,
    "nombre" = CASE
      WHEN CHAR_LENGTH(TRIM("nombre")) - CHAR_LENGTH(REPLACE(TRIM("nombre"), ' ', '')) >= 3
        THEN SPLIT_PART(TRIM("nombre"), ' ', 1) || ' ' || SPLIT_PART(TRIM("nombre"), ' ', 2)
      ELSE SPLIT_PART(TRIM("nombre"), ' ', 1)
    END;

-- ---------------------------------------------------------------------------
-- Normalizar emails a minúsculas — cierra el bug de case-sensitivity de
-- register/login, que usaban el email crudo mientras newsletter sí normalizaba.
-- Si hubiera colisiones al bajar a minúsculas este UPDATE falla por el unique;
-- resolverlas a mano primero (en dev con seed limpio no aplica).
-- ---------------------------------------------------------------------------
UPDATE "User" SET "email" = LOWER(TRIM("email")) WHERE "email" <> LOWER(TRIM("email"));

-- CreateTable
CREATE TABLE "Inscripcion" (
    "id" SERIAL NOT NULL,
    "eventoId" INTEGER NOT NULL,
    "usuarioId" INTEGER NOT NULL,
    "estado" "EstadoInscripcion" NOT NULL DEFAULT 'CONFIRMADA',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "canceladaEn" TIMESTAMP(3),

    CONSTRAINT "Inscripcion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Beneficio" (
    "id" SERIAL NOT NULL,
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT,
    "comercio" TEXT NOT NULL,
    "direccionComercio" TEXT,
    "tipoDescuento" "TipoDescuento" NOT NULL DEFAULT 'PORCENTAJE',
    "valorDescuento" INTEGER,
    "condiciones" TEXT,
    "vigenteDesde" TIMESTAMP(3),
    "vigenteHasta" TIMESTAMP(3),
    "imagenUrl" TEXT,
    "publicado" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "creadoPorId" INTEGER,

    CONSTRAINT "Beneficio_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Inscripcion_eventoId_estado_idx" ON "Inscripcion"("eventoId", "estado");

-- CreateIndex
CREATE INDEX "Inscripcion_usuarioId_idx" ON "Inscripcion"("usuarioId");

-- CreateIndex
CREATE UNIQUE INDEX "Inscripcion_eventoId_usuarioId_key" ON "Inscripcion"("eventoId", "usuarioId");

-- CreateIndex
CREATE INDEX "Beneficio_publicado_vigenteHasta_idx" ON "Beneficio"("publicado", "vigenteHasta");

-- CreateIndex
CREATE INDEX "Beneficio_creadoPorId_idx" ON "Beneficio"("creadoPorId");

-- CreateIndex
-- Los NULL no colisionan en un índice UNIQUE de Postgres, así que los usuarios
-- preexistentes sin RUT conviven sin problema.
CREATE UNIQUE INDEX "User_rut_key" ON "User"("rut");

-- CreateIndex
CREATE INDEX "User_sector_idx" ON "User"("sector");

-- CreateIndex
CREATE INDEX "Evento_publicado_fecha_idx" ON "Evento"("publicado", "fecha");

-- CreateIndex
CREATE INDEX "Evento_creadoPorId_idx" ON "Evento"("creadoPorId");

-- AddForeignKey
ALTER TABLE "Inscripcion" ADD CONSTRAINT "Inscripcion_eventoId_fkey" FOREIGN KEY ("eventoId") REFERENCES "Evento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inscripcion" ADD CONSTRAINT "Inscripcion_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Beneficio" ADD CONSTRAINT "Beneficio_creadoPorId_fkey" FOREIGN KEY ("creadoPorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
