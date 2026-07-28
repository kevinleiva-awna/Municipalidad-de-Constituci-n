// Seed pre-prod — 3 usuarios demo (uno por rol) + 10 eventos culturales + beneficios
//
// ⚠️  NO CORRER ESTE SEED EN PRE-PROD DESPUÉS DE LA PRIMERA CARGA.
//     Los upsert usan `update: {}`, así que no sobreescriben datos existentes, pero
//     tras la migración de vecinos/inscripciones/beneficios ya hay datos reales del
//     cliente y no hay razón para volver a ejecutarlo.

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

const PASSWORD_DEMO = 'constitucion2026';

const USUARIOS = [
  {
    nombre: 'Administradora', apellido: 'Demo', email: 'admin@constitucion.cl',
    rol: 'ADMIN', rut: '11111111-1', telefono: '+56912340001', sector: 'Centro',
  },
  {
    nombre: 'Funcionario', apellido: 'Demo', email: 'funcionario@constitucion.cl',
    rol: 'FUNCIONARIO', rut: '12345678-5', telefono: '+56912340002', sector: 'Centro',
  },
  {
    nombre: 'Ciudadano', apellido: 'Demo', email: 'ciudadano@constitucion.cl',
    rol: 'CIUDADANO', rut: '7654321-6', telefono: '+56912340003',
    sector: 'Población Costanera',
  },
];

// Convenios de ejemplo para que la página de beneficios no arranque vacía.
// La Municipalidad los reemplaza por los reales desde el panel.
const BENEFICIOS = [
  {
    titulo: '2x1 en entradas de teatro',
    descripcion: 'Dos entradas por el precio de una en funciones de martes a jueves.',
    comercio: 'Teatro Municipal de Constitución',
    direccionComercio: 'Plaza de Armas s/n',
    tipoDescuento: 'DOSXUNO',
    valorDescuento: null,
    condiciones: 'Sujeto a disponibilidad. Una promoción por vecino por función.',
    vigenteHasta: new Date('2026-12-31T23:59:00-04:00'),
  },
  {
    titulo: '$3.000 de descuento en talleres',
    descripcion: 'Rebaja directa en el valor de cualquier taller de la Casa de la Cultura.',
    comercio: 'Casa de la Cultura',
    direccionComercio: "O'Higgins 450",
    tipoDescuento: 'MONTO',
    valorDescuento: 3000,
    vigenteHasta: new Date('2026-12-31T23:59:00-04:00'),
  },
];

const EVENTOS = [
  {
    titulo: 'Festival de Verano Costanera 2026',
    descripcion: 'Tres días de música en vivo frente al río Maule. Artistas locales y nacionales.',
    fecha: new Date('2026-07-12T20:00:00-04:00'),
    fechaFin: new Date('2026-07-14T23:30:00-04:00'),
    lugar: 'Costanera de Constitución',
    artista: 'Varios artistas',
    aforo: 3000,
    categoria: 'Festival',
    tipo: 'gratuito',
    organizador: 'Municipalidad de Constitución',
    valor: 0,
  },
  {
    titulo: 'Concierto de cámara — Cuarteto Maule',
    descripcion: 'Repertorio clásico latinoamericano interpretado por el Cuarteto Maule.',
    fecha: new Date('2026-07-25T19:30:00-04:00'),
    lugar: 'Teatro Municipal de Constitución',
    artista: 'Cuarteto Maule',
    aforo: 280,
    categoria: 'Música',
    tipo: 'pago',
    organizador: 'Dirección de Cultura',
    valor: 5000,
  },
  {
    titulo: 'Obra de teatro: "Constitución, raíces y mar"',
    descripcion: 'Pieza original sobre la historia de la comuna escrita por la compañía local Maule Escénico.',
    fecha: new Date('2026-08-02T20:00:00-04:00'),
    lugar: 'Teatro Municipal de Constitución',
    artista: 'Compañía Maule Escénico',
    aforo: 280,
    categoria: 'Teatro',
    tipo: 'pago',
    organizador: 'Maule Escénico',
    valor: 3500,
  },
  {
    titulo: 'Exposición fotográfica: "Piedra de la Iglesia"',
    descripcion: 'Muestra de fotografía documental sobre el emblema natural de la comuna.',
    fecha: new Date('2026-08-10T10:00:00-04:00'),
    fechaFin: new Date('2026-09-10T19:00:00-04:00'),
    lugar: 'Casa de la Cultura',
    artista: 'Colectivo Lente Maulino',
    aforo: 150,
    categoria: 'Fotografía',
    tipo: 'gratuito',
    organizador: 'Casa de la Cultura',
    valor: 0,
  },
  {
    titulo: 'Encuentro de cueca brava',
    descripcion: 'Ruedas de cueca abiertas a la comunidad con grupos invitados.',
    fecha: new Date('2026-08-15T18:00:00-04:00'),
    lugar: 'Plaza de Armas',
    artista: 'Conjunto Folclórico Constitución',
    aforo: 800,
    categoria: 'Danza',
    tipo: 'gratuito',
    organizador: 'Municipalidad de Constitución',
    valor: 0,
  },
  {
    titulo: 'Feria del libro local',
    descripcion: 'Editoriales independientes y autores de la región. Talleres de escritura.',
    fecha: new Date('2026-08-22T11:00:00-04:00'),
    fechaFin: new Date('2026-08-23T19:00:00-04:00'),
    lugar: 'Biblioteca Pública',
    aforo: 400,
    categoria: 'Literatura',
    tipo: 'gratuito',
    organizador: 'Biblioteca Pública Municipal',
    valor: 0,
  },
  {
    titulo: 'Ciclo de cine chileno',
    descripcion: 'Proyección de cuatro películas chilenas premiadas en festivales 2024-2025.',
    fecha: new Date('2026-09-05T19:00:00-04:00'),
    fechaFin: new Date('2026-09-06T22:00:00-04:00'),
    lugar: 'Teatro Municipal de Constitución',
    aforo: 280,
    categoria: 'Cine',
    tipo: 'gratuito',
    organizador: 'Dirección de Cultura',
    valor: 0,
  },
  {
    titulo: 'Taller de cerámica patrimonial',
    descripcion: 'Cuatro sesiones de cerámica tradicional con maestra artesana de Quinchamalí.',
    fecha: new Date('2026-09-12T10:00:00-04:00'),
    fechaFin: new Date('2026-10-03T13:00:00-04:00'),
    lugar: 'Casa de la Cultura',
    artista: 'María Salinas',
    aforo: 20,
    categoria: 'Patrimonio',
    tipo: 'pago',
    organizador: 'Casa de la Cultura',
    valor: 25000,
  },
  {
    titulo: 'Pintura mural participativa',
    descripcion: 'Mural colectivo en la Costanera abierto a vecinos de todas las edades.',
    fecha: new Date('2026-09-20T10:00:00-04:00'),
    fechaFin: new Date('2026-09-20T18:00:00-04:00'),
    lugar: 'Costanera de Constitución',
    aforo: 200,
    categoria: 'Arte',
    tipo: 'gratuito',
    organizador: 'Dirección de Cultura',
    valor: 0,
  },
  {
    titulo: 'Feria del comercio local',
    descripcion: 'Productores, artesanos y emprendedores de la comuna en un fin de semana ferial.',
    fecha: new Date('2026-10-04T10:00:00-04:00'),
    fechaFin: new Date('2026-10-05T19:00:00-04:00'),
    lugar: 'Plaza de Armas',
    aforo: 1500,
    categoria: 'Comercio local',
    tipo: 'gratuito',
    organizador: 'Municipalidad de Constitución',
    valor: 0,
  },
];

async function main() {
  console.log('Seed pre-prod iniciando…');

  const passwordHash = await bcrypt.hash(PASSWORD_DEMO, 10);

  for (const u of USUARIOS) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: { ...u, passwordHash, activo: true },
    });
    console.log(`  usuario: ${u.email} (${u.rol})`);
  }

  const admin = await prisma.user.findUnique({ where: { email: 'admin@constitucion.cl' } });

  const existentes = await prisma.evento.count();
  if (existentes > 0) {
    console.log(`Seed eventos omitido — la BD ya tiene ${existentes} eventos.`);
  } else {
    for (const e of EVENTOS) {
      await prisma.evento.create({ data: { ...e, publicado: true, creadoPorId: admin.id } });
    }
    console.log(`  eventos creados: ${EVENTOS.length}`);
  }

  const beneficiosExistentes = await prisma.beneficio.count();
  if (beneficiosExistentes > 0) {
    console.log(`Seed beneficios omitido — la BD ya tiene ${beneficiosExistentes}.`);
  } else {
    for (const b of BENEFICIOS) {
      await prisma.beneficio.create({ data: { ...b, publicado: true, creadoPorId: admin.id } });
    }
    console.log(`  beneficios creados: ${BENEFICIOS.length}`);
  }

  console.log('Seed pre-prod listo.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
