# Instrucciones para el equipo técnico del cliente — Despliegue pre-prod Cultura Constitución

Documento para coordinar el primer despliegue en `descubreconstitucion.cl` como **pre-prod**, sin tocar el dominio público todavía.

Hay dos opciones equivalentes. Elegir la que les acomode:

- **Opción A (recomendada):** otorgar acceso temporal limitado al equipo de desarrollo vía Team Manager.
- **Opción B:** el equipo del cliente ejecuta los pasos y entrega la información de salida.

---

## OPCIÓN A — Acceso temporal limitado vía cPanel Team Manager

Esto **no entrega** la clave principal del cPanel ni acceso global. Es la práctica estándar para devs externos.

### Pasos para el admin del cPanel

1. Login al cPanel principal de `descubreconstitucion.cl`.
2. Buscar el módulo **"Manage Team"** (categoría "Preferences") — disponible en cPanel ≥ 110.
3. Click **Create Team User**.
4. Completar:
   - **Username:** `dev-awna-preprod` (o el que prefieran)
   - **Email:** mail del desarrollador
   - **Password:** generar uno temporal y compartirlo por canal seguro (Bitwarden/1Password, no email)
   - **Roles:** marcar **solamente**:
     - `Database` (para crear/importar tablas en `descubreconti_app`)
     - `Web` (para Node.js Selector + File Manager + Domains/Subdomains)
   - **Expiration:** 14 días (renovable)
5. Guardar. Compartir usuario + password temporal con el desarrollador.

> Si la versión de cPanel **no tiene Team Manager**, ir a la Opción B.

### Después del despliegue

Una vez confirmado el funcionamiento, el admin puede:
- Deshabilitar al usuario temporal desde el mismo módulo.
- Cambiar la password del usuario `app@` que se usa por FTP (sugerido).

---

## OPCIÓN B — El equipo del cliente ejecuta los pasos

El desarrollo entrega un bundle de archivos listos para subir. El equipo del cliente ejecuta 5 acciones y devuelve la información de salida.

### Lo que entregamos nosotros (ya está listo)

Carpeta `deploy/preprod/` con:
- `backend/` → código Node.js + schema MySQL + seed (sin `node_modules`)
- `frontend-dist/` → frontend ya compilado (HTML/CSS/JS estático)
- `README-DEPLOY.md` → guía completa
- `INSTRUCCIONES-CLIENTE.md` (este archivo)

### Acción 1 — Subir archivos por FTP

**Lo hacemos nosotros** con las credenciales FTP que ya tenemos (`app@descubreconstitucion.cl`), siempre que ese usuario FTP tenga acceso a las siguientes carpetas:

- `/home/<cuenta>/apps/cultura-backend/` ← código del backend
- `/home/<cuenta>/public_html/preprod/` ← frontend estático (ver Acción 4)

**Confirmar al equipo dev:**
- ¿La cuenta FTP `app@` tiene permiso de escritura en `/home/<cuenta>/`?
- Si no, ¿pueden crear una cuenta FTP secundaria con acceso a `apps/` y `public_html/preprod/`? (cPanel → FTP Accounts)

### Acción 2 — Confirmar versión de Node.js disponible

cPanel → **Setup Node.js App** → **CREATE APPLICATION** → desplegable "Node.js version".

**Devolver al equipo dev:**
- Lista de versiones disponibles (necesitamos **≥ 18**, idealmente **20**).

### Acción 3 — Crear la aplicación Node.js

cPanel → **Setup Node.js App** → **CREATE APPLICATION**:

| Campo                       | Valor                                                  |
|---|---|
| Node.js version             | **20.x** (o la más alta ≥ 18)                          |
| Application mode            | **Production**                                         |
| Application root            | `apps/cultura-backend`                                 |
| Application URL             | dejar el subdominio sugerido por cPanel **o** crear `api-preprod.descubreconstitucion.cl` |
| Application startup file    | `app.js`                                               |

Después de crear → click **Run NPM Install** (instala dependencias).

**Devolver al equipo dev:**
- La **URL pública** que cPanel asigna a la app (algo como `https://nodejsapp-xxx.descubreconstitucion.cl` o el subdominio configurado).
- Captura de cualquier error que aparezca durante `npm install`.

### Acción 4 — Crear subdominio para el frontend

cPanel → **Domains** → **Create A New Domain**:

| Campo            | Valor                                       |
|---|---|
| Domain           | `preprod.descubreconstitucion.cl`           |
| Document Root    | `public_html/preprod`                       |

(Si la versión de cPanel usa "Subdomains" en vez de "Domains", es equivalente.)

**Devolver al equipo dev:**
- Confirmación de que el subdominio responde con un index vacío o página de bienvenida cPanel.

### Acción 5 — Importar la base de datos

La BD `descubreconti_app` ya existe. Solo falta crear las tablas:

cPanel → **phpMyAdmin** → seleccionar `descubreconti_app` → pestaña **Importar** → subir el archivo:

```
apps/cultura-backend/prisma/migrations/00000000000000_init_mysql/migration.sql
```

(Está dentro del bundle subido en la Acción 1.)

Click **Continuar**. Debe crear 3 tablas: `User`, `Evento`, `Suscriptor`.

**Devolver al equipo dev:**
- Captura del listado de tablas creadas, o mensaje de error si lo hubo.

### Acción 6 — Editar variables de entorno y arrancar

El archivo `.env.preprod.example` está dentro de `apps/cultura-backend/`. Hay que:

1. Por File Manager, renombrarlo a `.env`.
2. Editar y completar:
   - `JWT_SECRET` (generar uno aleatorio — instrucción en el archivo)
   - `UPLOAD_PUBLIC_BASE_URL` = `<URL-app-Node>/uploads` (la URL del paso 3 + `/uploads`)
   - `FRONTEND_URL` = `https://preprod.descubreconstitucion.cl`
3. Guardar.
4. Confirmar que la carpeta `apps/cultura-backend/uploads/` tiene permisos `755` (rwxr-xr-x). Desde File Manager → click derecho sobre la carpeta → Change Permissions.
5. Volver a Node.js App → click **RESTART**.

> **Nota:** este bundle pre-prod almacena las imágenes subidas en el filesystem del propio servidor (carpeta `uploads/`), no en un servicio externo. No hay credenciales de Cloudinary que configurar.

**Devolver al equipo dev:**
- Resultado de visitar `https://<URL-de-la-app>/api/health` — debe responder `{"ok": true}`.
- Si responde 500: el contenido de "View logs" del panel de la app.

---

## Información sensible que el equipo dev necesita confirmar

Para no compartirla por email, dejar en Bitwarden / 1Password / canal seguro:

1. **Password del usuario FTP secundario** (si fue necesario crearlo en la Acción 1).
2. **Password temporal del usuario Team Manager** (si se usó la Opción A).
3. La URL pública asignada por cPanel a la app Node.js (no es sensible pero es necesaria).

---

## Lo que el equipo dev (AWNA) entrega de su lado

- Bundle `deploy/preprod/` listo (ya está).
- Soporte ante cualquier error en logs.

> Las imágenes se almacenan dentro del servidor (no se usan servicios externos), por lo que no se requieren credenciales adicionales para configurar.

---

## Resumen — Lo mínimo que necesitamos del cliente para avanzar

**Si va por Opción A:**
- Usuario y password temporal de Team Manager con permisos Database + Web (14 días).

**Si va por Opción B:**
1. Confirmación de que la cuenta FTP `app@` tiene acceso a `/home/<cuenta>/` o creación de cuenta FTP secundaria.
2. Versión de Node.js disponible.
3. URL pública asignada por cPanel a la app Node.js (tras la Acción 3).
4. Confirmación de subdominio `preprod.descubreconstitucion.cl` creado (Acción 4).
5. Confirmación de importación SQL exitosa (Acción 5).
6. Resultado del `/api/health` tras el restart (Acción 6).

Con esa información cerramos pre-prod y el cliente prueba antes de aprobar el deploy a producción.
