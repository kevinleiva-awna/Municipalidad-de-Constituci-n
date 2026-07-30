# Workflow de actualizaciones — pre-prod

Cómo gestionar nuevos cambios al pre-prod **después** del primer despliegue. Cubre los 4 escenarios típicos, qué NO tocar nunca, cómo hacer rollback y opciones para automatizar cuando esto se vuelva frecuente.

---

## Antes que nada — qué NO tocar en producción jamás

| Recurso | Por qué no se toca |
|---|---|
| `apps/cultura-backend/uploads/` | Son las imágenes que los usuarios subieron desde la app. Borrarlas deja eventos sin imagen y rompe los `imagenUrl` guardados en la BD. |
| `apps/cultura-backend/.env` | Tiene la `DATABASE_URL` real, el `JWT_SECRET` (si se reemplaza, todos los usuarios pierden sesión) y la `UPLOAD_PUBLIC_BASE_URL`. Solo se edita variable por variable, nunca se sobreescribe completo. |
| `apps/cultura-backend/node_modules/` | Se reinstala desde cPanel con "Run NPM Install" cuando cambia `package.json`. Subir esto por FTP rompe binarios precompilados (Prisma engine). |
| Base de datos `descubreconti_app` | No se borra ni se "recrea" para deployar. Las modificaciones de schema van via migración SQL incremental. |

> **Regla:** sincronizar **archivos**, no carpetas completas con "borrar destino primero". Si tu cliente FTP tiene la opción "Mirror / Sync — delete extra files", **desactivarla**.

---

## Escenario 1 — Cambio solo en frontend (Vue, estilos, textos)

**Caso típico:** se ajustó un componente, se cambió un texto, se actualizó un color.

### Pasos

**Equipo dev — local:**
```bash
cd frontend
npm run build -- --mode preprod
# se genera frontend/dist/ con los archivos nuevos
```

**Subida al servidor:**
1. cPanel → File Manager → `public_html/preprod/`.
2. **Borrar la carpeta `assets/`** (los nombres tienen hash, los viejos quedan huérfanos si no).
3. **No borrar** `.htaccess`.
4. Subir el contenido de `frontend/dist/` (drag & drop al File Manager o subir un ZIP del dist y descomprimir).
5. Hard refresh en el navegador (Ctrl+Shift+R) para invalidar el service worker PWA.

### Verificar
- Abrir DevTools (F12) → Network → "Disable cache" → recargar.
- En Application → Service Workers debe aparecer "activated and running" con la versión nueva.

### Notas
- **No requiere** restart del backend.
- Los usuarios con la PWA instalada pueden ver la versión vieja por 1-2 visitas hasta que workbox haga `skipWaiting`. Es esperado.

---

## Escenario 2 — Cambio solo en backend (sin nuevas dependencias, sin cambios de BD)

**Caso típico:** se arregló un bug en un controller, se ajustó una ruta, se cambió un mensaje de error.

### Pasos

**Equipo dev — local:**
- Identificar qué archivos cambiaron (`git diff --name-only`).

**Subida al servidor:**
1. cPanel → File Manager → `apps/cultura-backend/src/`.
2. Subir **solo los archivos modificados** a la misma ruta donde están en el server (sobreescribir).
3. NO subir `.env`, NO subir `node_modules/`, NO subir `uploads/`.

**Aplicar:**
4. cPanel → Setup Node.js App → click sobre `cultura-backend` → **Restart**.

### Verificar
- `https://api-preprod.descubreconstitucion.cl/api/health` debe responder `{"ok":true}`.
- Probar la funcionalidad que se modificó.

### Si rompió algo
- "View logs" en el panel de la app Node → buscar el error.
- Si es estructural: rollback (ver sección al final).

---

## Escenario 3 — Backend con nuevas dependencias (cambia `package.json`)

**Caso típico:** se agregó una librería (ej. para enviar mail, para generar PDFs, para validación).

### Pasos

**Equipo dev — local:**
- Verificar que la nueva dep funciona sin binarios nativos (cPanel shared no compila C++). Evitar `sharp`, `node-canvas`, `bcrypt` (clásico, usar `bcryptjs`).

**Subida al servidor:**
1. Subir archivos `src/` modificados (Escenario 2).
2. Subir `package.json` actualizado (sobreescribir el del server).
3. NO subir `package-lock.json` del local — dejar que cPanel genere el suyo.
4. NO subir `node_modules/`.

**Aplicar:**
5. cPanel → Setup Node.js App → click sobre `cultura-backend` → **Run NPM Install**.
6. Esperar a que termine (1-3 minutos).
7. Click **Restart**.

### Verificar
- Logs de la app no muestran `Cannot find module 'xxx'`.
- `/api/health` responde OK.

---

## Escenario 4 — Cambio en el schema de la base de datos

**Caso típico:** se agregó un campo a una tabla, se creó una tabla nueva.

> Este es el escenario más delicado. La migración se aplica **una sola vez** sobre la BD existente, sin recrear las tablas (eso borraría todos los datos del cliente).

### Pasos

**Equipo dev — local:**
1. Editar `deploy/preprod/backend/prisma/schema.prisma` con el cambio (ej: nueva columna).
2. Generar la migración **manualmente** en un archivo SQL nuevo. Ejemplo:
   ```
   deploy/preprod/backend/prisma/migrations/20260615120000_add_telefono_evento/migration.sql
   ```
   Contenido tipo:
   ```sql
   -- Agrega columna 'telefono' a Evento (nullable)
   ALTER TABLE `Evento` ADD COLUMN `telefono` VARCHAR(20) NULL;
   ```
3. **NO** usar `prisma migrate dev` porque pediría borrar y recrear — no es lo que queremos.
4. Subir cambios al server siguiendo Escenario 2 o 3 (incluyendo `schema.prisma` actualizado y el código de los controllers/rutas que usen el nuevo campo).

**Aplicar la migración en la BD del server:**

**Opción A — phpMyAdmin (lo más simple):**
1. cPanel → phpMyAdmin → seleccionar `descubreconti_app`.
2. Pestaña **SQL** → pegar el contenido del nuevo `migration.sql`.
3. Click **Continuar**.

**Opción B — Terminal cPanel (si está disponible):**
```bash
cd ~/apps/cultura-backend
npx prisma migrate deploy
```
Prisma detecta la migración nueva y la aplica.

**Reiniciar la app:**
4. cPanel → Setup Node.js App → **Restart**.

### Verificar
- En phpMyAdmin, abrir la tabla modificada → confirmar que la columna nueva existe.
- Probar el endpoint que usa el campo nuevo.
- Los datos preexistentes deben estar intactos (el `ALTER TABLE ADD COLUMN` no toca filas existentes).

### Cosas que NUNCA hacer en este escenario
- `DROP TABLE` o `TRUNCATE` sobre tablas con datos del cliente.
- Cambiar tipo de columna sin migrar los datos (`VARCHAR(50)` → `VARCHAR(10)` puede perder datos).
- Eliminar columnas que el código viejo todavía usa (si hay rollback parcial, queda inconsistente).

### Caso concreto: migración de recintos y butacas

`20260730140000_recintos_butacas_pase_cultural` es la primera migración que además de estructura **carga datos** (3 recintos y las 469 butacas del teatro). Tres cosas específicas:

1. **Los pasos 5, 6 y 7 van en la MISMA ejecución.** El paso 6 usa una variable de sesión
   (`SET @rec := (SELECT id FROM Recinto WHERE slug = 'teatro-municipal')`). En otra
   sesión `@rec` llega `NULL` y los 469 `INSERT` fallan por FK. Pegar el archivo
   completo en la pestaña SQL de phpMyAdmin, de una vez.

2. **No borrar el `SET NAMES utf8mb4;` del paso 0.** El archivo lleva tildes
   ("Constitución", "Biblioteca Pública") y el cliente `mysql` de terminal no asume
   UTF-8: usa la codepage del sistema. Sin ese `SET NAMES`, "Constitución" se guarda
   como `Constituci├│n` — verificado contra MySQL real.

3. **Verificar los conteos al terminar**, con las queries que están al final del propio
   archivo. Deben dar: 469 butacas en total, y por bloque 90 / 285 / 94. Si no cuadran,
   el catálogo quedó incompleto y el aforo del teatro va a estar mal.

Después de aplicar, revisar el backfill del paso 7 (liga los eventos que ya apuntaban
al teatro por texto libre):

```sql
SELECT id, titulo, lugar, recintoId, soloInscritos, requiereButaca FROM `Evento` ORDER BY id;
```

El backfill **solo rellena `recintoId`**. No activa `soloInscritos` ni `requiereButaca`
a propósito: eso cambiaría en silencio la visibilidad de eventos ya publicados. Los
activa el funcionario evento por evento desde el panel.

---

## Escenario 5 — Cambio masivo (mejor re-empaquetar)

Si tocaste muchos archivos o no estás seguro qué cambió, **mejor re-subir todo el backend** que ir archivo por archivo.

**Equipo dev — local:**
```bash
# Regenerar el ZIP solo del backend
cd deploy/preprod
# Crear ZIP del backend (excluyendo .env y uploads vacío)
```
Y subirlo al server, descomprimir y mover **solo lo que cambió** (NO borrar `uploads/` ni `.env`).

Más seguro:
1. Subir el nuevo ZIP del backend a `apps/`.
2. Descomprimir en una carpeta temporal `apps/cultura-backend-new/`.
3. Mover `uploads/` y `.env` del server actual al temporal.
4. Renombrar `cultura-backend` → `cultura-backend-old` (rollback rápido).
5. Renombrar `cultura-backend-new` → `cultura-backend`.
6. Run NPM Install + Restart.
7. Verificar. Si OK, borrar `cultura-backend-old` después de unos días.

---

## Rollback rápido

### Frontend (estático)
- Mantener una copia del `public_html/preprod/` previo en `public_html/preprod-backup-AAAAMMDD/`.
- Para rollback: renombrar carpetas (swap).

### Backend (Node.js)
- Como en el Escenario 5: tener la carpeta vieja al lado y hacer swap renombrando.
- Restart de la app Node.

### Base de datos
- **Sí o sí: backup antes de migrar.** En phpMyAdmin → tab Exportar → "Quick" → Go → guardar el `.sql` local.
- Si la migración rompió algo: importar el backup desde phpMyAdmin para restaurar el estado previo.
- **Nunca migrar BD sin backup previo**, ni siquiera en pre-prod cuando ya hay datos del cliente probando.

---

## Workflow recomendado a medida que esto se vuelve frecuente

Si las actualizaciones pasan de "cada tanto" a "varias por semana", vale la pena automatizar.

### Opción 1 — GitHub Actions con deploy FTP

Crear `.github/workflows/deploy-preprod.yml` que:
1. Se dispara con push a la rama `preprod`.
2. Hace `npm install && npm run build` en `frontend/`.
3. Sube `frontend/dist/` por FTP a `public_html/preprod/`.
4. Sube `backend/src/` por FTP a `apps/cultura-backend/src/`.
5. Trigger restart de la app Node vía cPanel API (requiere token).

**Pros:** push → deploy automático. **Contras:** requiere guardar credenciales FTP como secret en GitHub.

### Opción 2 — Webhook + script en el servidor

Si el cPanel tiene SSH:
1. Clonar el repo en `apps/cultura-backend/` directo.
2. Script `update.sh` que hace `git pull && npm install && npx prisma migrate deploy && restart app`.
3. Webhook de GitHub que llama un endpoint que ejecuta `update.sh`.

**Pros:** un solo `git push`. **Contras:** requiere SSH habilitado.

### Opción 3 — Mantener el workflow manual

Es lo más simple y lo más seguro para pre-prod. Para un par de actualizaciones por semana es totalmente viable.

---

## Quién hace cada actualización

Depende de los accesos que el cliente otorgue al equipo dev:

| Acceso que dio el cliente | Quién hace los updates |
|---|---|
| Solo FTP existente (`app@`) sin permisos a `apps/` | El cliente con la guía paso a paso (no escala) |
| FTP secundario con permisos a `apps/` y `public_html/preprod/` | El equipo dev directo |
| Team Manager con permisos Database + Web | El equipo dev autónomo |
| SSH/Terminal | El equipo dev con scripts |

> Una vez aprobado el pre-prod, **la conversación obvia con el cliente es renegociar accesos** para que el equipo dev pueda iterar rápido sin pedir intervención cada vez.

---

## Checklist antes de cada update

- [ ] Backup de la BD desde phpMyAdmin (Export → Quick → Go).
- [ ] Branch `preprod` del repo está al día con lo que voy a subir.
- [ ] El cambio se probó en local con la BD MySQL local (no solo con la PostgreSQL de Railway).
- [ ] Si hay migración SQL, leer el SQL antes de aplicarlo en phpMyAdmin.
- [ ] Avisar al cliente con 5 minutos de anticipo si va a haber downtime (~30 segundos para restart).
- [ ] Después del deploy: probar `/api/health`, probar login, probar el flujo que se modificó.
