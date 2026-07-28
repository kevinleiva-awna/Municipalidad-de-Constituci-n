# Guía de despliegue pre-prod — Cultura Constitución

Documento operativo para el equipo técnico del cliente. Sigue los **10 pasos** en orden. Si algún paso falla, copia el mensaje de error y nos lo envía: no avanzar al siguiente.

**Objetivo:** dejar el sistema funcionando en `preprod.descubreconstitucion.cl` para que el cliente pruebe **antes** de pasar al dominio público.

**Tiempo estimado:** 45-60 minutos.

**Lo que se va a montar:**
- Frontend (web pública) en `https://preprod.descubreconstitucion.cl`
- Backend (API) en `https://api-preprod.descubreconstitucion.cl`
- Base de datos MySQL: la ya creada (`descubreconti_app`)

---

## 0. Antes de empezar

**Lo que recibe del equipo de desarrollo:**
- Un archivo `cultura-preprod.zip` (~300 KB) con el código y assets listos para subir.

**Lo que debe tener disponible:**
- Acceso al cPanel de `descubreconstitucion.cl`.
- Que el plan de hosting incluya **Setup Node.js App** (verificarlo en la categoría "Software" del cPanel).

> Si el cPanel **no tiene** "Setup Node.js App", avisar al equipo dev: no se puede continuar y hay que evaluar contratar un plan de hosting que sí lo soporte, o usar otro proveedor para el backend.

---

## Paso 1 — Subir el ZIP al servidor

1. Login al cPanel.
2. Abrir **File Manager** (categoría "Files").
3. Navegar a `/home/<su-cuenta>/` (la raíz personal, **arriba** de `public_html/`).
4. Click **Upload** (botón en la barra superior).
5. Arrastrar `cultura-preprod.zip` a la ventana de subida. Esperar a "Upload Complete".
6. Volver al File Manager y refrescar.

---

## Paso 2 — Descomprimir el ZIP

1. En File Manager, click derecho sobre `cultura-preprod.zip` → **Extract**.
2. Aparece un diálogo "Extract files from archive". Dejar la ruta sugerida (`/home/<su-cuenta>/`) y click **Extract Files**.
3. Esperar a que termine. Aparecerá una carpeta nueva (típicamente con la estructura del ZIP).
4. Una vez extraída, **eliminar** `cultura-preprod.zip` (click derecho → Delete) para no dejar el archivo comprimido.
5. **Mover** las dos carpetas internas a las ubicaciones correctas:

| Carpeta dentro del ZIP | Mover a |
|---|---|
| `backend/` | `/home/<su-cuenta>/apps/cultura-backend/` (crear la carpeta `apps/` si no existe) |
| `frontend-dist/` | `/home/<su-cuenta>/public_html/preprod/` (crear `preprod/` si no existe) |

> File Manager permite cortar (Ctrl+X) y pegar (Ctrl+V), o usar la opción **Move** del menú contextual.

Resultado esperado:
```
/home/<su-cuenta>/apps/cultura-backend/          ← código backend
/home/<su-cuenta>/public_html/preprod/           ← frontend estático
```

---

## Paso 3 — Crear el subdominio del frontend

1. cPanel → **Domains** (categoría "Domains") → **Create A New Domain**.
2. Completar:
   - **Domain:** `preprod.descubreconstitucion.cl`
   - **Share document root with:** desmarcar.
   - **Document Root:** `public_html/preprod`
3. Click **Submit**.

**Verificar:** abrir `https://preprod.descubreconstitucion.cl` en el navegador. Debe mostrar la página inicial del sistema (cargará pero con error de conexión al backend — eso es esperado, se arregla en el Paso 8).

> Si en lugar de la página aparece un listado de archivos del directorio o un 403, falta el archivo `.htaccess`. Verificar en File Manager que `public_html/preprod/.htaccess` existe y tiene permisos `644`.

---

## Paso 4 — Crear el subdominio del backend

Mismo procedimiento que el Paso 3, pero con otro nombre:

1. cPanel → **Domains** → **Create A New Domain**.
2. Completar:
   - **Domain:** `api-preprod.descubreconstitucion.cl`
   - **Document Root:** dejar el que sugiera (`public_html/api-preprod`). cPanel lo creará automáticamente.
3. Click **Submit**.

> No hay que poner archivos en este folder: el subdominio quedará "vacío" momentáneamente. La app Node lo va a tomar en el siguiente paso.

---

## Paso 5 — Crear la aplicación Node.js

1. cPanel → **Setup Node.js App** (categoría "Software") → **CREATE APPLICATION**.
2. Completar exactamente así:

| Campo                       | Valor                                                   |
|---|---|
| **Node.js version**         | Elegir la más alta disponible **≥ 18** (idealmente 20.x)|
| **Application mode**        | `Production`                                            |
| **Application root**        | `apps/cultura-backend`                                  |
| **Application URL**         | `api-preprod.descubreconstitucion.cl` (el del Paso 4)   |
| **Application startup file**| `app.js`                                                |
| **Passenger log file**      | dejar vacío                                             |

3. Click **CREATE**.

**Capturar y enviar al equipo dev:**
- Versión de Node.js seleccionada.
- Cualquier error que aparezca durante la creación.

---

## Paso 6 — Instalar dependencias

En el detalle de la app que se acaba de crear (cPanel debería haber redirigido ahí; si no, volver a **Setup Node.js App** y click sobre la app):

1. Click el botón **Run NPM Install**.
2. Esperar (puede tardar 1-3 minutos). Aparece una consola que muestra el progreso.
3. Al terminar debe decir algo como `added 200+ packages` sin errores rojos.

**Capturar y enviar al equipo dev:**
- Si aparece algún error: el contenido completo de la salida.
- Si todo OK: una captura del mensaje final.

---

## Paso 7 — Importar la base de datos

1. cPanel → **phpMyAdmin** (categoría "Databases").
2. En el panel izquierdo, click sobre la BD **`descubreconti_app`**.
3. Pestaña superior **Importar**.
4. Click **Examinar / Choose File** → seleccionar el archivo:
   ```
   /home/<su-cuenta>/apps/cultura-backend/prisma/migrations/00000000000000_init_mysql/migration.sql
   ```
   *Si no aparece en el dropdown, se puede subir directamente desde el File Manager: navegar a esa ruta, click derecho sobre `migration.sql` → Download → luego en phpMyAdmin usar "Examinar" desde tu PC.*
5. Dejar todos los demás campos por defecto. Click **Continuar / Go** al final.
6. Debe responder: *"La importación se ha realizado con éxito, 6 consultas ejecutadas."* (aprox.).
7. En el panel izquierdo, click sobre `descubreconti_app` para refrescar. Verás 3 tablas: **`Evento`**, **`Suscriptor`**, **`User`**.

**Capturar y enviar al equipo dev:**
- Captura del listado de tablas creadas (o del error si falló).

---

## Paso 8 — Configurar variables de entorno del backend

1. File Manager → navegar a `/home/<su-cuenta>/apps/cultura-backend/`.
2. Localizar el archivo `.env.preprod.example`. Click derecho → **Rename** → cambiar nombre a **`.env`** (con el punto adelante, sin la palabra `preprod.example`).
3. Click derecho sobre `.env` → **Edit**. Si pregunta por encoding, dejar UTF-8.
4. Verificar/completar estas líneas:

```env
# La password de la BD ya está URL-encodeada; revisar que esté así:
DATABASE_URL="mysql://descubreconti_app_us:%23AUr8%40%23-@localhost:3306/descubreconti_app"

# JWT — generar un string aleatorio de 64+ caracteres. Pueden usar este sitio:
#   https://generate-secret.vercel.app/64
# Pegar el resultado entre comillas:
JWT_SECRET="<<<PEGAR_AQUÍ_UN_STRING_ALEATORIO_DE_64_CARACTERES>>>"
JWT_EXPIRES_IN="7d"

# URL pública con la que se servirán las imágenes (debe coincidir con el subdomain del Paso 4):
UPLOAD_PUBLIC_BASE_URL="https://api-preprod.descubreconstitucion.cl/uploads"

# Puerto — dejar 3001 (cPanel lo sobreescribirá si hace falta):
PORT=3001

# URL del frontend (Paso 3) — para que el navegador pueda hablar con la API:
FRONTEND_URL="https://preprod.descubreconstitucion.cl"

NODE_ENV=production
```

5. Click **Save Changes** y cerrar el editor.

---

## Paso 9 — Permisos de la carpeta de imágenes

1. File Manager → navegar a `/home/<su-cuenta>/apps/cultura-backend/`.
2. Click derecho sobre la carpeta `uploads` → **Change Permissions**.
3. Verificar que esté en **`755`** (las casillas: Owner: rwx, Group: r-x, World: r-x).
4. Si no, marcar las casillas correspondientes y click **Change Permissions**.

---

## Paso 10 — Inicializar la base de datos y arrancar

### 10.1 — Ejecutar el seed (cargar 3 usuarios demo + 10 eventos)

En el detalle de la app Node.js del cPanel (Setup Node.js App → click sobre la app):

1. Buscar la sección **"Run JS Script"** o **"Run NPM Script"** (cerca de "Run NPM Install").
2. Si hay un dropdown de scripts, seleccionar **`prisma:seed`** y click **Run**.
3. Si no hay esa sección, ir a **Terminal** (cPanel → Advanced → Terminal). Ejecutar:
   ```bash
   cd ~/apps/cultura-backend
   node prisma/seed.js
   ```
4. Debe imprimir:
   ```
   Seed pre-prod iniciando…
     usuario: admin@constitucion.cl (ADMIN)
     usuario: funcionario@constitucion.cl (FUNCIONARIO)
     usuario: ciudadano@constitucion.cl (CIUDADANO)
     eventos creados: 10
   Seed pre-prod listo.
   ```

> Si dice "ya tiene N eventos" significa que el seed se ejecutó antes — no es error, solo no recreó datos.

### 10.2 — Arrancar la app

En el panel de la app Node.js del cPanel:

1. Click **RESTART** (esquina superior derecha).
2. Esperar 5-10 segundos.

### 10.3 — Verificar que el backend responde

Abrir en el navegador:
```
https://api-preprod.descubreconstitucion.cl/api/health
```

Debe responder exactamente:
```json
{"ok":true}
```

**Si responde `{"ok":true}`:** continuar.
**Si responde 500 o error:** click en **"Show full logs"** o **"Open logs"** en el panel de la app y enviar el contenido al equipo dev.

### 10.4 — Verificar el frontend end-to-end

Abrir:
```
https://preprod.descubreconstitucion.cl
```

Probar:
1. La home debe mostrar el listado de eventos (los 10 del seed).
2. Click **Iniciar sesión**. Probar con:
   - Email: `admin@constitucion.cl`
   - Password: `constitucion2026`
3. Debe entrar al panel admin sin errores.

**Enviar al equipo dev:**
- Captura de la home con los eventos cargados.
- Captura del panel admin tras login.
- Cualquier mensaje de error que aparezca en pantalla o en la consola del navegador (F12 → Console).

---

## ¿Algún paso falla? — Tabla de errores comunes

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| `Setup Node.js App` no aparece en cPanel | El plan de hosting no incluye Node | Contactar al proveedor del hosting o al equipo dev |
| Error al crear app: "version not supported" | Versión de Node muy vieja (<18) | Elegir 18 o 20. Si no hay disponibles, ver el primer caso. |
| `Run NPM Install` falla con `EACCES` o permisos | Permisos del Application Root | File Manager → click derecho sobre `apps/cultura-backend` → Change Permissions → `755` |
| `/api/health` responde 500 | Casi siempre: BD mal configurada en `.env` | Revisar `DATABASE_URL`, especialmente la password URL-encodeada |
| Frontend carga blanco / 404 en rutas internas | `.htaccess` no se subió o tiene permisos malos | Verificar que `public_html/preprod/.htaccess` existe (es un archivo oculto) y tiene `644` |
| `CORS error` en consola del frontend | `FRONTEND_URL` del backend no coincide | Revisar `.env` del backend y **Restart** la app Node |
| Las imágenes que se suben no se ven | `UPLOAD_PUBLIC_BASE_URL` mal configurado | Debe ser exactamente `https://api-preprod.descubreconstitucion.cl/uploads` (sin slash final). Editar `.env` y **Restart** |

---

## Checklist final para enviar al equipo dev

Al terminar, enviar **un solo mensaje** con:

- [ ] Versión de Node.js que se usó (Paso 5).
- [ ] Captura del resultado de `npm install` (Paso 6).
- [ ] Captura de las 3 tablas creadas en phpMyAdmin (Paso 7).
- [ ] Captura de la salida del seed (Paso 10.1).
- [ ] Captura de `{"ok":true}` desde el navegador (Paso 10.3).
- [ ] Captura de la home con eventos cargados (Paso 10.4).
- [ ] Captura del panel admin tras login (Paso 10.4).
- [ ] Cualquier error encontrado en el camino.

Con esto cerramos el pre-prod y el cliente puede empezar a probar.

---

## Después de las pruebas

Cuando el cliente apruebe pre-prod, el equipo dev coordina con el cliente:
1. Migración a producción en el dominio principal `descubreconstitucion.cl`.
2. Apuntar el dominio raíz al frontend de producción.
3. Configurar BD de producción (separada de pre-prod).
4. Coordinar fecha de "go live".

**Hoy no se toca el dominio público.**

---

## Datos de contacto del equipo dev (AWNA)

- Reportar issues a: `kevin.leiva@simple-soluciones.com`
- Tiempo de respuesta: en horario hábil.
- Para temas urgentes: `kevin.leiva@simple-soluciones.com`
