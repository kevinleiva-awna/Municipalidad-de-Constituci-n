# Automatización de deploys con GitHub Actions

Cómo configurar para que cada `git push` a la rama `preprod` actualice automáticamente el servidor cPanel, sin tocar el panel web ni hacer FTP manual.

---

## Cómo funciona

```
  git push origin preprod
          │
          ▼
  ┌────────────────────────────────┐
  │ GitHub Actions runner          │
  │  1. Checkout código            │
  │  2. npm ci + build frontend    │
  │  3. Empaqueta backend pre-prod │
  │  4. FTP upload frontend        │
  │  5. FTP upload backend         │
  │  6. Sube tmp/restart.txt       │
  └────────────┬───────────────────┘
               │
               ▼
  ┌────────────────────────────────┐
  │ cPanel + Passenger             │
  │  - Sirve frontend nuevo        │
  │  - Detecta restart.txt cambió  │
  │  - Reinicia app Node sola      │
  │    en ~5 segundos              │
  └────────────────────────────────┘
               │
               ▼
  GitHub Actions:
  smoke-test al /api/health
  ✓ verde si responde {"ok":true}
```

---

## Prerequisitos en el servidor (una sola vez)

Antes del primer deploy automatizado, el cliente debe haber hecho **al menos una vez** el primer deploy manual siguiendo `GUIA-CLIENTE.md`. Es decir: la app Node debe estar creada en cPanel, las tablas BD existir y la app debe arrancar al menos una vez.

Además, el usuario FTP `app@descubreconstitucion.cl` necesita permisos de escritura en:
- `/home/<cuenta>/public_html/preprod/`
- `/home/<cuenta>/apps/cultura-backend/`

> **Si el usuario FTP actual no tiene esos permisos** (cuenta chrooted a otra ruta), pedirle al cliente que cree una cuenta FTP secundaria con acceso a esas dos carpetas. cPanel → FTP Accounts → Create FTP Account → Directory: dejar en blanco para acceso global.

---

## Configurar GitHub (una sola vez)

### 1. Crear la rama `preprod`

```bash
# Desde el repo local
git checkout main
git pull
git checkout -b preprod
git push -u origin preprod
```

A partir de ahora, **lo que se mergee a `preprod` se despliega automáticamente**. La rama `main` sigue siendo para producción (Railway/Vercel) sin cambios.

### 2. Agregar el secret FTP_PASSWORD

GitHub UI:
1. Ir al repo → **Settings** → **Secrets and variables** → **Actions**.
2. Click **New repository secret**.
3. Nombre: `FTP_PASSWORD`
4. Valor: la password actual del usuario FTP `app@descubreconstitucion.cl`.
5. Click **Add secret**.

> **No commitear la password en el repo**, nunca. El secret se inyecta solo dentro del runner.

### 3. (Opcional) Cambiar el usuario FTP

Si el cliente creó un usuario FTP secundario con permisos amplios, editar `.github/workflows/deploy-preprod.yml`:

```yaml
env:
  FTP_USERNAME: nuevo-usuario@descubreconstitucion.cl  # cambiar acá
```

---

## Uso diario

### Deploy normal — push a `preprod`

```bash
# Desarrollar en main como siempre
git checkout main
# ... hacer cambios ...
git commit -m "fix: validación de email en newsletter"
git push

# Cuando esté listo para llevarlo a pre-prod:
git checkout preprod
git merge main
git push origin preprod
# ↑ esto dispara el workflow
```

GitHub Actions corre automáticamente. Mirar el progreso en:
```
https://github.com/<owner>/<repo>/actions
```

Tarda **2-4 minutos** end-to-end:
- ~30s checkout + setup Node
- ~60s npm ci + build
- ~30-60s FTP upload (depende de cuántos archivos cambiaron)
- 15s sleep + health check

Al terminar, el workflow valida `https://api-preprod.descubreconstitucion.cl/api/health` y marca verde si el backend respondió `{"ok":true}`.

### Deploy manual (sin push)

Útil cuando quieres reintentar sin commitear nada:

1. GitHub UI → Actions → seleccionar el workflow "Deploy a pre-prod (cPanel)".
2. Botón **Run workflow** (esquina superior derecha).
3. Branch: `preprod`. Click verde.

### Rollback

GitHub Actions guarda el historial de cada deploy con el SHA del commit. Para revertir:

```bash
git checkout preprod
git revert <sha-del-commit-malo>
git push
# ↑ dispara un nuevo deploy con el código anterior
```

O si querés hacer rollback duro:

```bash
git checkout preprod
git reset --hard <sha-bueno>
git push --force-with-lease
```

> **Cuidado con `--force-with-lease`** — solo en pre-prod, jamás en main.

---

## Qué se automatiza y qué NO

### Se automatiza
- ✅ Frontend (build + upload).
- ✅ Backend código (`src/`, `app.js`, `package.json`, `prisma/schema.prisma`).
- ✅ Reinicio de la app Node via `tmp/restart.txt`.
- ✅ Health check post-deploy.

### NO se automatiza (y por qué)
- ❌ **Instalación de nuevas dependencias** (`npm install` en server). Si modificas `package.json` con una dep nueva, hay que ir manualmente a cPanel → Setup Node.js App → **Run NPM Install**. Razón: no podemos ejecutar comandos arbitrarios en el server por FTP.
- ❌ **Migraciones de BD** (`prisma migrate deploy`). Cuando cambies `schema.prisma`, hay que correr la migración SQL manualmente vía phpMyAdmin o terminal cPanel. Razón: la BD MySQL de cPanel típicamente solo acepta conexiones de `localhost`, no desde GitHub Actions.
- ❌ **Edición de `.env`**. Las variables de entorno se editan a mano desde File Manager. Razón: si las pusiéramos en el repo, leak de credenciales.
- ❌ **Creación inicial de la app Node, subdomains, BD**. Eso es el primer deploy manual (`GUIA-CLIENTE.md`).

---

## Cómo manejar los casos NO automatizados

### Agregaste una dependencia nueva

1. Push a `preprod` normal. El workflow sube el `package.json` actualizado.
2. La app Node va a fallar al arrancar (`Cannot find module 'xxx'`).
3. Entrar a cPanel → Setup Node.js App → **Run NPM Install**. Click.
4. Al terminar, click **Restart**.

> Esto se puede mitigar agregando un paso manual antes de mergear a `preprod`: revisar si `package.json` cambió. Si sí, avisar al cliente o tener acceso al cPanel para correr el install.

### Cambiaste el schema de BD

1. Crear el archivo de migración SQL en `deploy/preprod/backend/prisma/migrations/<timestamp>_<nombre>/migration.sql`.
2. Commit + push a `preprod`. El workflow sube la migración al server (en la carpeta `prisma/`).
3. **Aplicar manualmente:** cPanel → phpMyAdmin → seleccionar BD → pestaña SQL → pegar contenido del nuevo `migration.sql` → Continuar.
4. Listo: el código nuevo (que también se subió) ya está corriendo con la BD actualizada.

> Si esto se vuelve frecuente, evaluar pedirle al cliente acceso a la terminal cPanel para que `prisma migrate deploy` corra solo.

### Necesitás cambiar una variable de `.env`

1. cPanel → File Manager → `apps/cultura-backend/.env` → Edit.
2. Cambiar el valor.
3. cPanel → Setup Node.js App → **Restart**.

(O subir un archivo dummy `tmp/restart.txt` por FTP para gatillar el restart sin entrar al panel.)

---

## Troubleshooting

| Síntoma | Causa probable | Fix |
|---|---|---|
| Workflow falla en step "Upload via FTP" con `530 Login authentication failed` | `FTP_PASSWORD` mal en secrets de GitHub | Editar el secret y reintentar |
| Workflow OK pero `/api/health` responde 500 | El restart no se ejecutó (Passenger no detectó cambio) | Confirmar que `tmp/restart.txt` tiene timestamp nuevo en el server. Si no, problema de permisos FTP en `tmp/` |
| Workflow OK pero el frontend muestra versión vieja | Service worker cacheado | Esperar 1-2 visitas o instruir hard refresh (Ctrl+Shift+R) |
| `MODULE_NOT_FOUND` tras un deploy | `package.json` cambió pero no se hizo `npm install` en server | Ir a cPanel → app Node → Run NPM Install + Restart |
| `Prisma schema is invalid` | Migración SQL no se aplicó | Aplicar la migración via phpMyAdmin (sección "Cambiaste el schema de BD") |
| Health check del workflow falla pero la app sí responde | Tiempo de restart > 65s | Aumentar `sleep 15` a `sleep 30` en el workflow |

---

## Lo que esto NO reemplaza

- **El primer deploy manual** sigue siendo necesario (crear app Node, importar BD inicial, configurar `.env`).
- **El acceso a cPanel** sigue siendo necesario para casos no automatizables (deps nuevas, migraciones BD, edición `.env`).

Lo que GANAS con este workflow es **velocidad para el 80% de los cambios** (frontend y backend sin deps/schema nuevas), que son los más frecuentes en iteración.

---

## Próximos niveles de automatización (si esto se vuelve insuficiente)

1. **Webhook + script `update.sh` en el server** (requiere SSH habilitado en cPanel).
2. **CI/CD completo con migración BD automática** (requiere acceso de BD desde fuera o un proxy SSH).
3. **Mover el backend a Render/Fly.io** y dejar solo el frontend estático en cPanel — vuelve a la arquitectura híbrida pero con auto-deploy completo en el backend.

Cada uno requiere más infra del cliente. La opción actual es el sweet spot de simplicidad/utilidad para pre-prod.
