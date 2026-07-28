-- Init MySQL schema for cultura-constitucion (pre-prod)
-- Equivalente a la migración 20260421160557_init de PostgreSQL adaptada a MySQL 8 / MariaDB 10.5+

-- CreateTable User
CREATE TABLE `User` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nombre` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `passwordHash` VARCHAR(255) NOT NULL,
    `rol` ENUM('ADMIN', 'FUNCIONARIO', 'CIUDADANO') NOT NULL DEFAULT 'CIUDADANO',
    `activo` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `User_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable Evento
CREATE TABLE `Evento` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `titulo` VARCHAR(255) NOT NULL,
    `descripcion` TEXT NULL,
    `fecha` DATETIME(3) NOT NULL,
    `fechaFin` DATETIME(3) NULL,
    `lugar` VARCHAR(255) NOT NULL,
    `artista` VARCHAR(255) NULL,
    `aforo` INTEGER NULL,
    `categoria` VARCHAR(100) NOT NULL,
    `tipo` VARCHAR(50) NOT NULL,
    `organizador` VARCHAR(255) NULL,
    `valor` INTEGER NULL,
    `imagenUrl` VARCHAR(500) NULL,
    `publicado` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `creadoPorId` INTEGER NULL,

    INDEX `Evento_creadoPorId_idx`(`creadoPorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable Suscriptor
CREATE TABLE `Suscriptor` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nombre` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `activo` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `Suscriptor_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Evento` ADD CONSTRAINT `Evento_creadoPorId_fkey`
    FOREIGN KEY (`creadoPorId`) REFERENCES `User`(`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;
