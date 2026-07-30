// Seed de desarrollo — usuarios demo, eventos, beneficios e inscripciones.
//
// Las fechas se calculan RELATIVAS al mes en curso a propósito: el gating de la
// cartelera pública corta al fin del mes actual, así que un seed con fechas fijas
// deja de servir como fixture al mes siguiente. Siempre genera:
//   - 2 eventos ya pasados del mes en curso
//   - 3 eventos futuros del mes en curso  -> lo que ve el ANÓNIMO
//   - 6 eventos en los 3 meses siguientes -> lo que queda BLOQUEADO
//   - 2 exclusivos del pase cultural con butacas numeradas del teatro
//   - 1 borrador (publicado: false)       -> no debe verlo nadie que no sea gestor
//
// Incluye un evento con aforo 2 y dos inscripciones para poder probar
// "Cupos agotados" sin tener que armar datos a mano.
//
// Uno de los exclusivos cae en el MES EN CURSO a propósito: por fecha sería visible
// para un anónimo, y `soloInscritos` lo esconde igual. Es el caso que distingue los
// dos candados de la cartelera.

const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { RECINTO_TEATRO, catalogoTeatro } = require('../src/utils/teatro');

const prisma = new PrismaClient();

const PASSWORD_DEMO = 'constitucion2026';

// Fecha de pared en hora de Chile. Para el seed basta el offset -04:00: ningún
// evento cae en el borde exacto de un cambio de hora. En runtime el offset real lo
// resuelve utils/fechas.js.
function enMes(desplazamientoMeses, dia, hora = 20, minuto = 0) {
  const hoy = new Date();
  const base = new Date(Date.UTC(hoy.getFullYear(), hoy.getMonth() + desplazamientoMeses, dia, hora, minuto));
  return new Date(`${base.toISOString().slice(0, 19)}-04:00`);
}

// Acota el día para no desbordar al mes siguiente en febrero o meses de 30 días.
function diaDelMesActual(dia) {
  const hoy = new Date();
  const ultimo = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0).getDate();
  return Math.min(dia, ultimo);
}

const USUARIOS = [
  {
    nombre: 'Administradora', apellido: 'Demo', email: 'admin@constitucion.cl',
    rol: 'ADMIN', rut: '11111111-1', telefono: '+56912340001',
    direccion: 'Freire 123', sector: 'Centro',
  },
  {
    nombre: 'Funcionario', apellido: 'Demo', email: 'funcionario@constitucion.cl',
    rol: 'FUNCIONARIO', rut: '12345678-5', telefono: '+56912340002',
    direccion: "O'Higgins 456", sector: 'Centro',
  },
  {
    nombre: 'Ciudadano', apellido: 'Demo', email: 'ciudadano@constitucion.cl',
    rol: 'CIUDADANO', rut: '7654321-6', telefono: '+56912340003',
    direccion: 'Costanera 789', sector: 'Población Costanera',
  },
  {
    nombre: 'Vecina', apellido: 'Pérez Soto', email: 'vecina@constitucion.cl',
    rol: 'CIUDADANO', rut: '13579135-2', telefono: '+56912340004',
    direccion: 'Los Pellines s/n', sector: 'Los Pellines',
  },
  // Simula un usuario migrado: sin apellido ni RUT. Sirve para probar el banner de
  // "completa tu perfil" y el bloqueo de inscripción por perfil incompleto.
  {
    nombre: 'Vecino', apellido: null, email: 'migrado@constitucion.cl',
    rol: 'CIUDADANO', rut: null, telefono: null, direccion: null, sector: null,
  },
];

const EVENTOS = [
  // --- Mes en curso, ya pasados ---
  {
    titulo: 'Concierto de cámara — Cuarteto Maule',
    descripcion: 'Repertorio clásico latinoamericano interpretado por el Cuarteto Maule.',
    fecha: enMes(0, diaDelMesActual(3), 19, 30),
    lugar: 'Teatro Municipal de Constitución',
    artista: 'Cuarteto Maule', aforo: 280,
    categoria: 'Música', tipo: 'pago',
    organizador: 'Dirección de Cultura', valor: 5000,
  },
  {
    titulo: 'Cine al aire libre en la Costanera',
    descripcion: 'Proyección familiar al atardecer frente al río Maule.',
    fecha: enMes(0, diaDelMesActual(8), 21, 0),
    lugar: 'Costanera de Constitución',
    aforo: null,
    categoria: 'Cine', tipo: 'gratuito',
    organizador: 'Dirección de Cultura', valor: 0,
  },

  // --- Mes en curso, futuros: esto es lo que ve el ANÓNIMO ---
  {
    titulo: 'Encuentro de cueca brava',
    descripcion: 'Ruedas de cueca abiertas a la comunidad con grupos invitados.',
    fecha: enMes(0, diaDelMesActual(27), 18, 0),
    lugar: 'Plaza de Armas',
    artista: 'Conjunto Folclórico Constitución', aforo: 800,
    categoria: 'Danza', tipo: 'gratuito',
    organizador: 'Municipalidad de Constitución', valor: 0,
  },
  {
    titulo: 'Taller de cerámica patrimonial',
    descripcion: 'Cuatro sesiones de cerámica tradicional con maestra artesana de Quinchamalí.',
    fecha: enMes(0, diaDelMesActual(28), 10, 0),
    fechaFin: enMes(1, 18, 13, 0),
    lugar: 'Casa de la Cultura',
    artista: 'María Salinas',
    // Aforo 2 a propósito: con las 2 inscripciones del seed queda AGOTADO.
    aforo: 2,
    categoria: 'Patrimonio', tipo: 'pago',
    organizador: 'Casa de la Cultura', valor: 25000,
  },
  {
    titulo: 'Feria del libro local',
    descripcion: 'Editoriales independientes y autores de la región. Talleres de escritura.',
    fecha: enMes(0, diaDelMesActual(30), 11, 0),
    fechaFin: enMes(0, diaDelMesActual(31), 19, 0),
    lugar: 'Biblioteca Pública',
    aforo: 400,
    categoria: 'Literatura', tipo: 'gratuito',
    organizador: 'Biblioteca Pública Municipal', valor: 0,
  },

  // --- Meses siguientes: BLOQUEADOS para el anónimo ---
  {
    titulo: 'Obra de teatro: "Constitución, raíces y mar"',
    descripcion: 'Pieza original sobre la historia de la comuna, por la compañía local Maule Escénico.',
    fecha: enMes(1, 2, 20, 0),
    lugar: 'Teatro Municipal de Constitución',
    artista: 'Compañía Maule Escénico', aforo: 280,
    categoria: 'Teatro', tipo: 'pago',
    organizador: 'Maule Escénico', valor: 3500,
  },
  {
    titulo: 'Exposición fotográfica: "Piedra de la Iglesia"',
    descripcion: 'Muestra de fotografía documental sobre el emblema natural de la comuna.',
    fecha: enMes(1, 10, 10, 0),
    fechaFin: enMes(2, 10, 19, 0),
    lugar: 'Casa de la Cultura',
    artista: 'Colectivo Lente Maulino', aforo: 150,
    categoria: 'Fotografía', tipo: 'gratuito',
    organizador: 'Casa de la Cultura', valor: 0,
  },
  {
    titulo: 'Festival de la Costanera',
    descripcion: 'Tres días de música en vivo frente al río Maule. Artistas locales y nacionales.',
    fecha: enMes(1, 20, 20, 0),
    fechaFin: enMes(1, 22, 23, 30),
    lugar: 'Costanera de Constitución',
    artista: 'Varios artistas', aforo: 3000,
    categoria: 'Festival', tipo: 'gratuito',
    organizador: 'Municipalidad de Constitución', valor: 0,
  },
  {
    titulo: 'Ciclo de cine chileno',
    descripcion: 'Proyección de cuatro películas chilenas premiadas en festivales recientes.',
    fecha: enMes(2, 5, 19, 0),
    fechaFin: enMes(2, 6, 22, 0),
    lugar: 'Teatro Municipal de Constitución',
    aforo: 280,
    categoria: 'Cine', tipo: 'gratuito',
    organizador: 'Dirección de Cultura', valor: 0,
  },
  {
    titulo: 'Pintura mural participativa',
    descripcion: 'Mural colectivo en la Costanera abierto a vecinos de todas las edades.',
    fecha: enMes(2, 20, 10, 0),
    fechaFin: enMes(2, 20, 18, 0),
    lugar: 'Costanera de Constitución',
    aforo: 200,
    categoria: 'Arte', tipo: 'gratuito',
    organizador: 'Dirección de Cultura', valor: 0,
  },
  {
    titulo: 'Feria del comercio local',
    descripcion: 'Productores, artesanos y emprendedores de la comuna en un fin de semana ferial.',
    fecha: enMes(3, 4, 10, 0),
    fechaFin: enMes(3, 5, 19, 0),
    lugar: 'Plaza de Armas',
    aforo: 1500,
    categoria: 'Comercio local', tipo: 'gratuito',
    organizador: 'Municipalidad de Constitución', valor: 0,
  },

  // --- Exclusivos del pase cultural, con butacas numeradas del teatro ---
  //
  // Uno en el mes en curso a propósito: es el caso que distingue los dos candados.
  // Por fecha sería visible para un anónimo; `soloInscritos` lo esconde igual.
  {
    titulo: 'Gala lírica — exclusivo pase cultural',
    descripcion: 'Función gratuita para vecinos inscritos en el pase cultural. '
      + 'Elige tus butacas e indica quién ocupa cada una.',
    fecha: enMes(0, diaDelMesActual(26), 20, 0),
    lugar: 'Teatro Municipal de Constitución',
    artista: 'Ensamble Lírico del Maule',
    categoria: 'Música', tipo: 'gratuito',
    organizador: 'Dirección de Cultura', valor: 0,
    recintoSlug: 'teatro-municipal',
    soloInscritos: true, requiereButaca: true, maxButacas: 4,
  },
  {
    titulo: 'Ciclo de cine familiar en el teatro',
    descripcion: 'Cuatro funciones gratuitas con butaca asignada, solo para vecinos inscritos.',
    fecha: enMes(1, 15, 19, 0),
    lugar: 'Teatro Municipal de Constitución',
    categoria: 'Cine', tipo: 'gratuito',
    organizador: 'Dirección de Cultura', valor: 0,
    recintoSlug: 'teatro-municipal',
    soloInscritos: true, requiereButaca: true, maxButacas: 6,
  },

  // --- Borrador: no debe verlo nadie que no sea ADMIN/FUNCIONARIO ---
  {
    titulo: 'BORRADOR — Gala aniversario de la comuna',
    descripcion: 'Sin confirmar. No debe ser visible en la cartelera pública.',
    fecha: enMes(1, 28, 20, 0),
    lugar: 'Teatro Municipal de Constitución',
    aforo: 280,
    categoria: 'Música', tipo: 'pago',
    organizador: 'Dirección de Cultura', valor: 8000,
    publicado: false,
  },
];

// Los edificios culturales. `tieneButacas` solo en el teatro: es el único con platea
// numerada. Yerko menciona cuatro edificios; el cuarto está pendiente de que la Muni
// lo confirme, así que no se inventa (ver README).
const RECINTOS = [
  RECINTO_TEATRO,
  {
    nombre: 'Casa de la Cultura',
    slug: 'casa-de-la-cultura',
    direccion: "O'Higgins 450, Constitución",
    tieneButacas: false,
  },
  {
    nombre: 'Biblioteca Pública',
    slug: 'biblioteca-publica',
    direccion: null,
    tieneButacas: false,
  },
];

const BENEFICIOS = [
  {
    titulo: '20% de descuento en cafetería',
    descripcion: 'Presentando tu RUT como vecino inscrito, en cualquier consumo de la carta.',
    comercio: 'Café Mutrún', direccionComercio: 'Freire 210, Constitución',
    tipoDescuento: 'PORCENTAJE', valorDescuento: 20,
    condiciones: 'No acumulable con otras promociones. Excluye fines de semana largos.',
    vigenteHasta: enMes(3, 28, 23, 59),
  },
  {
    titulo: '2x1 en entradas de teatro',
    descripcion: 'Dos entradas por el precio de una en funciones de martes a jueves.',
    comercio: 'Teatro Municipal de Constitución', direccionComercio: 'Plaza de Armas s/n',
    tipoDescuento: 'DOSXUNO', valorDescuento: null,
    condiciones: 'Sujeto a disponibilidad. Una promoción por vecino por función.',
    vigenteHasta: enMes(2, 28, 23, 59),
  },
  {
    titulo: '$3.000 de descuento en talleres',
    descripcion: 'Rebaja directa en el valor de cualquier taller de la Casa de la Cultura.',
    comercio: 'Casa de la Cultura', direccionComercio: "O'Higgins 450",
    tipoDescuento: 'MONTO', valorDescuento: 3000,
    vigenteHasta: enMes(4, 15, 23, 59),
  },
  {
    // Vence pronto: sirve para probar el chip "Últimos días".
    titulo: '15% en librería local',
    descripcion: 'Descuento en libros de autores regionales.',
    comercio: 'Librería El Maule', direccionComercio: 'Montt 88',
    tipoDescuento: 'PORCENTAJE', valorDescuento: 15,
    vigenteHasta: enMes(1, 5, 23, 59),
  },
  {
    // Ya vencido: verifica que el vecino no lo vea y el admin sí en el historial.
    titulo: 'Convenio vencido de prueba',
    descripcion: 'Sirve para verificar que los vencidos no aparecen al vecino.',
    comercio: 'Comercio de prueba',
    tipoDescuento: 'PORCENTAJE', valorDescuento: 10,
    vigenteHasta: enMes(-1, 15, 23, 59),
  },
  {
    titulo: 'BORRADOR — Convenio en negociación',
    descripcion: 'No publicado. No debe aparecer al vecino.',
    comercio: 'Comercio reservado',
    tipoDescuento: 'OTRO', valorDescuento: null,
    publicado: false,
  },
];

async function main() {
  console.log('Seed de desarrollo iniciando…');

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

  // Recintos y butacas. La migración ya los inserta, así que acá es idempotente: el
  // upsert por slug cubre tanto una BD migrada como una recién creada con `db push`.
  const recintosPorSlug = new Map();
  for (const r of RECINTOS) {
    const recinto = await prisma.recinto.upsert({
      where: { slug: r.slug },
      update: {},
      create: r,
    });
    recintosPorSlug.set(r.slug, recinto);
  }
  console.log(`  recintos: ${RECINTOS.length}`);

  const teatro = recintosPorSlug.get(RECINTO_TEATRO.slug);
  const butacasExistentes = await prisma.butaca.count({ where: { recintoId: teatro.id } });
  if (butacasExistentes > 0) {
    console.log(`  butacas: omitido, el teatro ya tiene ${butacasExistentes}.`);
  } else {
    const catalogo = catalogoTeatro();
    await prisma.butaca.createMany({
      data: catalogo.map((b) => ({ ...b, recintoId: teatro.id })),
    });
    console.log(`  butacas creadas: ${catalogo.length} en "${teatro.nombre}"`);
  }

  const eventosExistentes = await prisma.evento.count();
  if (eventosExistentes > 0) {
    console.log(`  eventos: omitido, la BD ya tiene ${eventosExistentes}.`);
  } else {
    for (const e of EVENTOS) {
      // `recintoSlug` es azúcar del seed, no una columna: se traduce a recintoId.
      const { recintoSlug, ...datos } = e;
      await prisma.evento.create({
        data: {
          publicado: true,
          ...datos,
          creadoPorId: admin.id,
          ...(recintoSlug ? { recintoId: recintosPorSlug.get(recintoSlug).id } : {}),
        },
      });
    }
    console.log(`  eventos creados: ${EVENTOS.length}`);
  }

  const beneficiosExistentes = await prisma.beneficio.count();
  if (beneficiosExistentes > 0) {
    console.log(`  beneficios: omitido, la BD ya tiene ${beneficiosExistentes}.`);
  } else {
    for (const b of BENEFICIOS) {
      await prisma.beneficio.create({ data: { publicado: true, ...b, creadoPorId: admin.id } });
    }
    console.log(`  beneficios creados: ${BENEFICIOS.length}`);
  }

  // Llena el aforo del taller (aforo 2) para poder probar "Cupos agotados".
  const taller = await prisma.evento.findFirst({ where: { titulo: { contains: 'cerámica' } } });
  if (taller) {
    const inscritos = ['ciudadano@constitucion.cl', 'vecina@constitucion.cl'];
    for (const email of inscritos) {
      const u = await prisma.user.findUnique({ where: { email } });
      await prisma.inscripcion.upsert({
        where: { eventoId_usuarioId: { eventoId: taller.id, usuarioId: u.id } },
        update: {},
        create: { eventoId: taller.id, usuarioId: u.id },
      });
    }
    console.log(`  inscripciones: ${inscritos.length} en "${taller.titulo}" (aforo ${taller.aforo} -> agotado)`);
  }

  // Un grupo familiar con butacas tomadas en la gala, para que el mapa no se vea
  // vacío al probar y para tener un caso de "OCUPADA" que no es del usuario logueado.
  const gala = await prisma.evento.findFirst({ where: { requiereButaca: true }, orderBy: { fecha: 'asc' } });
  if (gala) {
    const vecina = await prisma.user.findUnique({ where: { email: 'vecina@constitucion.cl' } });
    const yaTiene = await prisma.inscripcionButaca.count({ where: { eventoId: gala.id } });

    if (yaTiene === 0) {
      const elegidas = await prisma.butaca.findMany({
        where: { recintoId: gala.recintoId, fila: 'H', numero: { in: [14, 13, 12] } },
        select: { id: true, fila: true, numero: true },
      });

      const inscripcion = await prisma.inscripcion.upsert({
        where: { eventoId_usuarioId: { eventoId: gala.id, usuarioId: vecina.id } },
        update: { estado: 'CONFIRMADA', canceladaEn: null },
        create: { eventoId: gala.id, usuarioId: vecina.id },
      });

      const nombres = ['Vecina Pérez Soto', 'Rodrigo Pérez Soto', 'Emilia Pérez Soto'];
      await prisma.inscripcionButaca.createMany({
        data: elegidas.map((b, i) => ({
          inscripcionId: inscripcion.id,
          butacaId: b.id,
          eventoId: gala.id,
          nombre: nombres[i],
        })),
      });

      const etiquetas = elegidas.map((b) => `${b.fila}${b.numero}`).join(', ');
      console.log(`  butacas reservadas: ${etiquetas} en "${gala.titulo}" (3 personas)`);
    }
  }

  console.log(`Seed listo. Password de los usuarios demo: ${PASSWORD_DEMO}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
