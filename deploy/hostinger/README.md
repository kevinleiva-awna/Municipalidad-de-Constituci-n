# Despliegue Hostinger — `somoscultura.app`

Entorno nuevo, distinto al de `deploy/preprod/` (que apunta a `descubreconstitucion.cl`).
Este documento refleja el estado real del servidor verificado por SSH.

---

## Estado actual

**En línea desde el 2026-08-16.** `https://somoscultura.app` sirve la SPA, la API
responde y los datos salen de la base. Sin errores de consola.

| Pieza | Estado |
|---|---|
| Base de datos | ✅ Cargada y verificada — esquema + 469 butacas + seed |
| App Node en el panel | ✅ Activada — corre y sirve el dominio |
| API | ✅ Eventos, beneficios, recintos y login operativos |
| Frontend | ✅ Publicado y renderizando |
| Cabeceras de caché en estáticos | ⚠️ Pendiente (ver *LiteSpeed sirve `public/`*) |

Comprobado en el navegador: la portada muestra 5 eventos próximos con el bloqueo por
mes funcionando (1 visible, 4 sólo con cuenta), las 2 promociones y las categorías.
El gating por `APP_TIMEZONE` corta donde debe.

**Arquitectura confirmada: mismo origen.** El proceso Node atiende todo
`somoscultura.app` — no hay Apache sirviendo la SPA por separado. Por eso el
backend sirve el build del frontend desde `public/` (ver *Servido de la SPA*) y
`VITE_API_URL` es la ruta relativa `/api`, sin CORS de por medio.

Efecto lateral útil: con el proceso Node atendiendo todas las rutas, los archivos
del backend dejaron de ser descargables aunque el deploy los escriba dentro de
`public_html`. Verificado: `/package.json`, `/src/app.js` y `/app.js` dan 404.

---

## Infraestructura verificada

```
Host      45.152.44.161:65002   (u183493460@br-asc-web794.main-hosting.eu)
Dominio   somoscultura.app
BD        u183493460_cultura    MariaDB 11.8.8, utf8mb4
Node      /opt/alt/alt-nodejs20/root/usr/bin/node  →  v20.19.4 (con ICU completo)
PHP       8.3.31
Disco     474 MB usados
```

Rutas en el servidor:

```
~/apps/cultura-backend/          backend + node_modules + .env  (FUERA del árbol web)
~/apps/frontend-dist/            build de la SPA, en staging, sin publicar
~/domains/somoscultura.app/public_html/    VACÍO — listo para recibir el frontend
```

---

## Dos hallazgos que cuestan horas si se olvidan

### 1. `DATABASE_URL` debe usar `127.0.0.1`, nunca `localhost`

En este servidor `localhost` resuelve a IPv6 `::1`, y **no existe grant para `::1`**:

```
mysql -h 127.0.0.1        →  conecta como u183493460_cultura@127.0.0.1   ✅
mysql --protocol=TCP -h localhost  →  ERROR 1045 ... 'u183493460_cultura'@'::1'  ❌
```

El cliente `mysql` sin `--protocol` usa el socket unix y funciona, lo que despista:
parece que la contraseña es correcta (lo es) mientras Prisma falla con
`Authentication failed ... credentials are not valid`. El error apunta a la
contraseña y el problema es la resolución de nombre.

El `.env` del servidor ya está con `@127.0.0.1:3306`.

### 2. `npx prisma` falla con "Permission denied"

Usar el binario por Node directamente:

```bash
node node_modules/prisma/build/index.js generate
```

El archivo tiene permisos de ejecución correctos; el que falla es el wrapper de `npx`.

### 3. Crash de Prisma: `PANIC: timer has gone away`

Síntoma engañoso: `/api/health` responde `{"ok":true}` y **todo** lo que toca la base
devuelve 500. Parece un problema de credenciales y no lo es — en los *Runtime logs*
aparece `PrismaClientRustPanicError`, o sea el motor Rust muriéndose, no un rechazo
de autenticación.

La secuencia del log señala una carrera en el arranque perezoso del motor:

```
sending request, this.libraryStarted: false
sending request, this.libraryStarted: false     <- dos consultas en paralelo
library starting
library already starting
PANIC: timer has gone away
```

Son las dos consultas del `Promise.all` de `eventos.controller.js` (`count` +
`findMany`) llegando juntas como primera consulta del proceso. Ambas intentan
inicializar el motor y revienta. No es recuperable: el proceso queda vivo sirviendo
`/api/health` y fallando todo lo demás.

Dos causas que se suman, y las dos hay que atacar:

**a) Arranque perezoso bajo concurrencia.** Resuelto con una conexión memoizada en
`utils/prisma.js` (`prisma.conectar()`) más una puerta en `src/app.js`: todas las
rutas de `/api` que consultan datos esperan la **misma** promesa, así que el motor
arranca una sola vez.

> ⚠️  **`listen()` tiene que ir primero, sin nada bloqueante antes.** Hostinger da
> 3 segundos y si se pasa aborta con *"App did not call listen() within 3 seconds"*
> dejando el dominio en 503. Una versión de `app.js` hacía `await prisma.$connect()`
> con reintentos antes de escuchar, y con `DATABASE_URL` mal configurada tumbaba el
> sitio entero en vez de degradarlo. Medido: desde el arranque hasta poder llamar
> `listen()` hay ~250 ms de `require`s, así que el margen sobra — siempre que no se
> espere nada antes.
>
> Tampoco usar `process.exit(1)` si la base falla: con la puerta de disponibilidad,
> la SPA y `/api/health` siguen sirviendo y solo las rutas de datos devuelven 503
> con mensaje claro.

**b) Pool sobredimensionado.** Por defecto Prisma abre `núcleos × 2 + 1` conexiones.
En un servidor compartido con muchos núcleos eso se acerca o supera el
`MAX_USER_CONNECTIONS 75` del usuario MySQL, y bajo el techo de procesos de la
cuenta (el mismo que mata las sesiones SSH) el motor no consigue sus hilos.
Se acota desde `DATABASE_URL`:

```
mysql://u183493460_cultura:<CONTRASEÑA>@127.0.0.1:3306/u183493460_cultura?connection_limit=3&pool_timeout=20&connect_timeout=15
```

La contraseña va URL-encodeada y **no se versiona**: el valor vigente vive solo en
*Environment variables* del panel.

---

## Servido de la SPA

`src/app.js` sirve el build del frontend desde `public/`, con catch-all para las
rutas de Vue Router. El bloque está condicionado a que exista `public/index.html`,
así que el bundle de cPanel —donde Apache sirve la SPA por separado— no cambia de
comportamiento.

Reglas de cacheo, verificadas localmente:

| Ruta | Respuesta |
|---|---|
| `/`, `/admin/eventos`, `/evento/12` | `index.html`, sin caché |
| `/assets/<hash>.js` | 1 año (Vite hashea los nombres) |
| `sw.js`, `registerSW.js`, `manifest.webmanifest` | **sin caché** — si se cachean, la PWA nunca detecta versiones nuevas |
| `/api/*` sin match | 404 JSON, no el `index.html` |

---

### LiteSpeed sirve `public/`, no Express

Los archivos que existen bajo `public/` los entrega LiteSpeed directamente; a Node
solo llega lo que no encuentra ahí. Se nota en las cabeceras:

| Ruta | Quién la sirve | Evidencia |
|---|---|---|
| `/assets/*.js`, `/sw.js`, `/favicon.svg` | LiteSpeed | sin `x-powered-by`, mime viejo (`application/x-javascript`), `manifest.webmanifest` como `text/plain` |
| `/package.json`, `/admin/eventos`, `/api/*` | Express | `x-powered-by: Express` |

Consecuencia: **el `setHeaders` de `express.static` no se aplica a esos archivos** —
llegan sin `Cache-Control`. No rompe nada (los navegadores revalidan el service
worker igual), pero se pierde el cacheo largo de los assets con hash.

Se arregla con un `.htaccess` **dentro de `public/`**, que LiteSpeed sí lee. Solo
cabeceras de caché: **no** agregar reglas de rewrite ahí, o se interfiere con el
proxy hacia Node.

Nota tranquilizadora: que `/package.json` devuelva 200 **no** es una filtración. Lo
responde el catch-all de la SPA con `index.html`; el archivo real nunca sale. Al
verificar, mirar el contenido y no el código de estado.

---

## Empaquetar y desplegar

```powershell
cd frontend; npm run build -- --mode hostinger
powershell -ExecutionPolicy Bypass -File deploy/hostinger/empaquetar.ps1
```

Genera `deploy/hostinger/cultura-somoscultura.zip`, que se sube en
**Deployments → Settings and redeploy → Upload new files**.

La carpeta interna se llama `cultura-preprod/backend` a propósito: es la ruta que el
panel tiene guardada en *Root directory*. Renombrarla obliga a cambiarla también ahí.

> **No empaquetar con `Compress-Archive`.** En PowerShell 5.1 escribe los nombres de
> entrada con backslash y al descomprimir en Linux no crea carpetas: deja archivos
> llamados `cultura-preprod\backend\app.js` y el despliegue falla. El script arma el
> ZIP entrada por entrada normalizando el separador, y aborta si detecta alguna mal.

---

## Cómo se activa la app en el panel

La sección es **Deployments → Settings and redeploy**. El campo decisivo es
**Entry file**: mientras estuvo vacío, Hostinger extraía el ZIP y corría
`npm install` sin levantar ningún proceso — de ahí el `app_type: "other"` del
`.metadata.json` y el dominio devolviendo 403.

| Campo | Valor |
|---|---|
| Framework preset | `Other` |
| Node version | `20.x` |
| Build command | `None` |
| Package manager | `npm` |
| Output directory | *(vacío)* |
| **Entry file** | **`app.js`** |
| Root directory | `cultura-preprod/backend` — lo deriva de la estructura del ZIP |

Las variables van en **Environment variables** del menú lateral, no en un `.env`:
el ZIP no lo lleva y el deploy reescribe la carpeta en cada actualización. Son las
nueve de `.env.preprod.example` más `UPLOAD_DIR`. **No definir `PORT`** — lo inyecta
la plataforma.

> El panel se traduce solo si el navegador tiene traducción automática, y traduce
> también los **nombres** de las variables en el listado (`DATABASE_URL` se muestra
> como "URL DE LA BASE DE DATOS"). Los valores guardados están bien, pero conviene
> desactivarla antes de editar algo.

### El panel reescribe `mysql://` como `http://`

Pasó el 2026-08-15: el valor guardado quedó como
`http://u183493460_cultura:...@127.0.0.1:3306/...` y Prisma abortó con
*"the URL must start with the protocol `mysql://`"*. El host y los parámetros
estaban intactos; solo el esquema cambió. Aparentemente el campo valida el valor
como URL web y normaliza protocolos que no conoce.

**Al guardar `DATABASE_URL`, releer el valor con "Mostrar todos los valores" y
confirmar que sigue empezando con `mysql://`.**

### Las variables NO se pueden editar por SSH

Existe `~/domains/somoscultura.app/hbuilds/config/.env` con las nueve variables, y
es tentador arreglarlas ahí. **No funciona**: se comprobó editándolo: la plataforma
inyecta las variables desde su propio almacén y ese archivo no es la fuente. El
proceso siguió arrancando con el valor viejo. El panel es el único lugar donde se
cambian.

### Efectos del redeploy que hay que tener presentes

- Reescribe por completo la carpeta de la aplicación. Cualquier archivo puesto a
  mano por SSH desaparece, `.env` incluido.
- Por eso `UPLOAD_DIR` apunta a `/home/u183493460/uploads-persistente`, fuera del
  árbol del deploy: si las imágenes que sube la Muni quedaran dentro, se perderían
  en cada actualización.

### SSH deja de funcionar con la app corriendo

Autentica bien y el servidor cierra la sesión al instante. Es el techo de procesos
de la cuenta: el proceso Node y sus hilos consumen la cuota y no queda margen para
una consola. **Diagnóstico y despliegue pasan por el panel de acá en adelante** —
los *Runtime logs* del menú lateral son la única ventana al proceso.

---

## Archivos SQL

En `sql/`, pensados para phpMyAdmin (pestaña **Importar**, no copiar y pegar):

| Archivo | Qué hace |
|---|---|
| `01-CARGA-COMPLETA.sql` | Base de cero: 3 migraciones + registro en `_prisma_migrations` con checksum real + seed |
| `02-VERIFICACION.sql` | Solo lee. 11 chequeos, todos deben decir `OK` |

`01` **ya fue aplicado** el 2026-08-15. Re-ejecutarlo sobre esta base falla con
"table already exists" — es esperado, no volver a correrlo.

El registro en `_prisma_migrations` lleva el SHA-256 real de cada `migration.sql`, así que
un `prisma migrate deploy` futuro las ve aplicadas y no intenta rehacerlas.

### Resultado de la verificación (2026-08-15)

```
Tablas 9/9 · Butacas 469/469 · IZQ 90 · CENTRO 285 · DER 94
Movilidad reducida 4 · Butacas huérfanas 0 · Recintos 3
Usuarios/Eventos/Beneficios 3/10/2 · Migraciones 3 · FK 9
Codificación: "Costanera de Constitución" ✅
```

> Las FK son **9**, no las 8 de `deploy/preprod/sql-cliente/LEEME.md`. Ese documento
> cuenta solo las que agregan las migraciones 02 y 03, porque describe una
> actualización sobre una base existente. Acá se creó desde cero y se suma la
> `Evento_creadoPorId_fkey` del init.

---

## Prueba de humo del backend

Levanta el backend en un puerto temporal, lo ejercita y lo apaga:

```bash
ssh cultura 'export PATH=/opt/alt/alt-nodejs20/root/usr/bin:$PATH; cd ~/apps/cultura-backend; PORT=3999 node app.js & sleep 5; curl -s localhost:3999/api/health; curl -s localhost:3999/api/eventos | head -c 200; kill %1'
```

Resultado del 2026-08-15: `/api/health` OK · 10 eventos con tildes correctas ·
login de admin emitió JWT · 3 recintos · 0 errores en log.

---

## Publicar el frontend (cuando se decida la arquitectura)

```bash
# Opción B — SPA servida por Apache
ssh cultura 'cp -r ~/apps/frontend-dist/. ~/domains/somoscultura.app/public_html/'
```

El `.htaccess` ya viene incluido en el staging (rewrite SPA + cache de assets + gzip).

Para recompilar con otra URL de API: editar `frontend/.env.hostinger` y

```bash
cd frontend && npm run build -- --mode hostinger
```

---

## Seguridad

**Resuelto.** El backend estaba subido dentro de `public_html`, o sea servido por Apache:
`https://somoscultura.app/package.json` devolvía HTTP 200 y `src/`, `prisma/` y
`.env.preprod.example` eran descargables. Se movió a `~/apps/cultura-backend/`.
Verificado: esas rutas ahora dan 404.

Nunca volver a poner el backend bajo `public_html`. Si el `.env` hubiera estado ahí,
la contraseña de la base y el `JWT_SECRET` habrían quedado públicos.

**Contraseña de la base — rotada el 2026-08-16.** La original quedó invalidada. El
valor vigente está solo en *Environment variables* del panel; no se versiona ni se
guarda en ningún archivo del repo.

> ⚠️  **Al rotarla, el `#` final no se aplicó.** Se pidió una contraseña terminada
> en `#` y la base quedó con la misma cadena **sin** el numeral — comprobado
> probando las variantes contra MySQL. El `DATABASE_URL` del panel quedó
> consistente con lo que de verdad se guardó, y por eso el sitio funciona.
>
> Moraleja: después de rotar, **verificar la contraseña real contra la base** en vez
> de asumir que se guardó lo que se escribió. Y no "corregir" `DATABASE_URL`
> agregándole el carácter que parece faltar: rompe la conexión.

Evitar `#` en contraseñas que vayan dentro de una URL de conexión. Sin codificar,
`#` abre el fragmento de la URL: se pierde la contraseña **y todo lo que venga
después** (host, base, parámetros). Falla de forma mucho más confusa que un error
de credenciales. Lo mismo aplica a `?`, `@`, `/` y `%`. Lo más simple es usar
contraseñas largas puramente alfanuméricas y no tener que codificar nada.

**Credenciales del seed.** Los 3 usuarios demo tienen contraseña `constitucion2026`.
Cambiarlas en el primer login, o borrar los usuarios demo antes de entregar al cliente.

`.env` está en modo `600` y no se versiona.
