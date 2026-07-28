# Guía de despliegue pre-prod — cPanel + Node.js + MySQL

Bundle preparado para subir a `descubreconstitucion.cl` como **pre-prod**, sin tocar el dominio público todavía.

> Las credenciales que llegaron por chat se asumen vigentes solo para esta subida. **Rotar después** del primer login.

---

## 0. Lo que ya está armado en `deploy/preprod/`

```
deploy/preprod/
├── backend/                  ← subir vía FTP a una carpeta fuera de public_html
│   ├── app.js                ← entry point para cPanel
│   ├── package.json          ← deps + scripts (sin cloudinary, con multer local)
│   ├── .env.preprod.example  ← renombrar a ".env" en el server y completar
│   ├── uploads/              ← imágenes (filesystem local, reemplaza Cloudinary)
│   ├── src/                  ← código Express
│   │   └── utils/storage.js  ← multer disk storage + Express estático /uploads
│   └── prisma/               ← schema MySQL + migration MySQL + seed
│       ├── schema.prisma
│       ├── seed.js           ← 3 usuarios demo + 10 eventos
│       └── migrations/
│           └── 00000000000000_init_mysql/migration.sql
│
└── frontend-dist/            ← se genera con `npm run build` (paso 5)
    └── .htaccess             ← ya creado, copiar tal cual
```

---

## 1. Pre-requisitos en cPanel

Confirmar en cPanel que están disponibles los módulos:
- **Setup Node.js App** (categoría "Software")
- **MySQL Databases** (la BD `descubreconti_app` ya está creada según credenciales recibidas)
- **phpMyAdmin** (para importar el schema y revisar datos)
- **File Manager** o **FTP** (FileZilla con `ftp.descubreconstitucion.cl`)

Versión de Node.js requerida: **18 o superior** (idealmente 20).

---

## 2. Subir el backend por FTP

1. Conectar FTP con:
   - Host: `ftp.descubreconstitucion.cl`
   - Usuario: `app@descubreconstitucion.cl`
   - Carpeta de destino sugerida: `/home/<cuenta>/apps/cultura-backend/` (fuera de `public_html`).

2. Subir **todo el contenido** de `deploy/preprod/backend/` (sin `node_modules` — no se ha generado).

3. En el servidor, renombrar `.env.preprod.example` → `.env` y completar:
   - `DATABASE_URL` — ya viene con la password URL-encodeada. Confirmar el host (`localhost` en cPanel).
   - `JWT_SECRET` — generar uno nuevo (instrucción está en el archivo).
   - `UPLOAD_PUBLIC_BASE_URL` — la URL pública del backend Node.js seguida de `/uploads`. Se conoce tras el paso 3.
   - `FRONTEND_URL` — la URL donde quedará el frontend (paso 6).

> **Sobre las imágenes:** este bundle pre-prod **no usa Cloudinary**. Las imágenes se guardan en el filesystem del servidor, en la carpeta `uploads/` del Application Root, y se sirven vía Express como `/uploads/*`. La carpeta `uploads/` ya viene en el bundle. Asegurar que tiene permisos de escritura para el usuario del proceso Node (`chmod 755` o el equivalente desde File Manager). El límite por imagen es 5 MB; formatos permitidos: jpg, png, webp.

---

## 3. Crear la app Node.js en cPanel

cPanel → **Setup Node.js App** → **CREATE APPLICATION**:

| Campo                       | Valor                                            |
|---|---|
| Node.js version             | 20.x                                             |
| Application mode            | Production                                       |
| Application root            | `apps/cultura-backend` (donde se subió por FTP)  |
| Application URL             | dejar el subdominio que cPanel sugiera, o crear `api-preprod.descubreconstitucion.cl` |
| Application startup file    | `app.js`                                         |

Crear → te lleva al detalle de la app. Click **Run NPM Install** (cPanel ejecuta `npm install` con el `package.json` que subiste).

> Si "Run NPM Install" no aparece o falla, abrir **Terminal** de cPanel (categoría "Advanced") y desde el `Application Root` ejecutar `npm install`.

---

## 4. Inicializar la base de datos

Dos caminos — elige el que tu cPanel permita:

### Camino A — Terminal/SSH (recomendado)
Desde el `Application Root` del backend, ejecutar:
```bash
npm run init-db
```
Esto corre `prisma migrate deploy` (crea las tablas) y `prisma db seed` (carga 3 usuarios + 10 eventos).

### Camino B — phpMyAdmin (si no hay terminal)
1. cPanel → **phpMyAdmin** → seleccionar BD `descubreconti_app`.
2. Pestaña **Importar** → subir el archivo `backend/prisma/migrations/00000000000000_init_mysql/migration.sql` → Continuar.
3. Tras crear las tablas, hacer el primer arranque de la app (paso 5). El seed se puede correr aparte:
   - Desde "Run JS Script" o "Run NPM Script" en cPanel: ejecutar `prisma:seed`.
   - O abrir terminal y `node prisma/seed.js`.
   - Si no hay forma de ejecutar JS, registrar un admin manualmente desde el endpoint `/api/auth/register` y luego promoverlo a `ADMIN` desde phpMyAdmin (`UPDATE User SET rol='ADMIN' WHERE email='tu@email'`).

---

## 5. Arrancar el backend

En el panel de la app Node.js (cPanel), click **RESTART** (o "Start" si está detenida).

**Validar:**
- Anotar la URL pública que cPanel asigna (algo como `https://api-preprod.descubreconstitucion.cl/`).
- Probar en navegador:  `https://<URL-asignada>/api/health` → debe responder `{"ok":true}`.
- Si responde 500: revisar los logs en el panel de la app ("View logs").

Esa URL `https://<URL-asignada>` es la que va en `FRONTEND_URL` del `.env` (con el dominio del frontend, no el de la app Node — re-leer paso 2 si confunde) **y** la que va en `VITE_API_URL` del frontend (ver paso 6).

---

## 6. Compilar y subir el frontend

En local, desde la carpeta `frontend/`:

```bash
npm install
# Editar frontend/.env.preprod si el backend NO está en el mismo dominio que el frontend.
npm run build -- --mode preprod
```

Eso genera `frontend/dist/`. Copiar:
1. Todo el contenido de `dist/` → carpeta destino en cPanel (ver opciones abajo).
2. Encima copiar el archivo `deploy/preprod/frontend-dist/.htaccess` (ya creado, **ajustar `RewriteBase` si va en subcarpeta**).

**Dónde subirlo (escoger una opción):**

| Opción | Ruta cPanel | URL final |
|---|---|---|
| **A. Subdomain dedicado (recomendado)** | crear subdomain `preprod` que apunte a `/public_html/preprod/` y subir el dist ahí | `https://preprod.descubreconstitucion.cl` |
| **B. Subcarpeta del dominio principal** | `/public_html/preprod/` directo | `https://descubreconstitucion.cl/preprod/` — en `.htaccess` descomentar `RewriteBase /preprod` |

> El cliente aún no quiere usar el dominio principal — la opción A es la más limpia porque no toca lo que hay en `public_html/`.

---

## 7. Verificar end-to-end

1. Abrir la URL del frontend.
2. Login con `admin@constitucion.cl` / `constitucion2026` → debe entrar al panel admin.
3. Ir a `/admin/eventos` → deben listarse los 10 eventos del seed.
4. Probar crear un evento con imagen (validar Cloudinary).
5. Probar suscripción al newsletter desde el home.

---

## 8. Troubleshooting

| Síntoma | Causa probable | Fix |
|---|---|---|
| `CORS error` en consola | `FRONTEND_URL` del backend no coincide con la URL real del frontend | Editar `.env` del backend y **Restart** la app |
| 500 en login | BD vacía o seed no corrido | Ejecutar `npm run init-db` o el camino B del paso 4 |
| `ER_ACCESS_DENIED_FOR_USER` | Password de BD mal encodeada en `DATABASE_URL` | Confirmar URL-encoding: `#`→`%23`, `@`→`%40`, `$`→`%24` |
| 404 en rutas SPA al recargar (`/admin/eventos`) | Falta `.htaccess` o `RewriteBase` mal | Verificar `.htaccess` en la carpeta del frontend |
| Imágenes no suben | Carpeta `uploads/` sin permisos de escritura | `chmod 755 uploads/` desde Terminal o File Manager → Permissions |
| Imágenes suben pero no se ven | `UPLOAD_PUBLIC_BASE_URL` mal configurado | Debe ser `<URL-app-Node>/uploads` (sin slash final). Editar `.env` y **Restart** |
| App Node se queda "stopped" tras instalar | Versión de Node incorrecta | Cambiar a 20.x desde el panel y reinstalar |

---

## 9. Siguiente paso (cuando el cliente apruebe)

Para promover pre-prod → producción en el dominio principal:
1. Crear segunda BD MySQL en cPanel (`descubreconti_prod`).
2. Clonar la app Node.js apuntando a esa BD.
3. Mover el frontend a `public_html/` raíz.
4. Apuntar `DATABASE_URL` y `FRONTEND_URL` a los valores prod.

Hoy **NO** se toca nada de eso.
