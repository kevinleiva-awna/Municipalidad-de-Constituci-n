# Actualización desde el panel de Hostinger

Instrucciones para quien tenga acceso al hPanel de `somoscultura.app`.
Son unos minutos.

> El sitio ya está activo. Esto es una actualización, no una puesta en marcha.
> La configuración inicial (campo *Entry file* y las nueve variables) está
> documentada en `README.md`.

---

## 1. Agregar una variable nueva

Menú lateral → **Environment variables** → **Add**

| Nombre | Valor |
|---|---|
| `RESTART_TOKEN` | *(lo enviamos por separado — es una clave)* |

Sirve para que podamos aplicar las actualizaciones sin molestarlos cada vez.
Sin esta variable la función queda desactivada, que es el comportamiento seguro
por defecto.

> Después de guardar, usar **"Mostrar todos los valores"** y confirmar que el
> valor quedó tal cual se envió, sin comillas ni espacios alrededor.
>
> Este panel ya alteró un valor una vez: a `DATABASE_URL` le cambió el comienzo
> `mysql://` por `http://` y el sitio dejó de conectarse a la base. Conviene
> revisar siempre después de guardar.

## 2. Subir el archivo

**Deployments → Settings and redeploy** → sección *Source files* →
**Upload new files** → elegir el `.zip` que enviamos.

Ningún otro campo se modifica: *Entry file* sigue siendo `app.js`.

## 3. Guardar

**Save and redeploy** y esperar a que termine.

## 4. Comprobar

Abrir `https://somoscultura.app` — debe verse el sitio normalmente.

Si algo falla, en el menú lateral está **Runtime logs**: enviarnos una captura.

---

## Qué NO hacer

- **No modificar `DATABASE_URL`.** Está correcta. Si parece que le falta un
  carácter al final de la contraseña, **no agregarlo**: la contraseña real de la
  base no lo tiene y agregarlo rompe la conexión.
- **No mover la carpeta de la aplicación** dentro de `public_html`. Quedaría
  accesible desde internet y expondría las claves.
- **No ejecutar comandos de base de datos** que ofrezca el panel (`migrate`,
  `reset`, `seed`). La base ya está cargada y verificada; volver a correrlos
  puede borrar datos.
- **No compartir el `RESTART_TOKEN`.** Quien lo tenga puede reiniciar el sitio.
