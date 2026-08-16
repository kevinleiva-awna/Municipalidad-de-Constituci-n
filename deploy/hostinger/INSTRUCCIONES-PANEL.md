# Activación de la aplicación en el panel de Hostinger

Instrucciones para la persona que tenga acceso al panel de control (hPanel) de
`somoscultura.app`. Son unos minutos.

Todo el sitio ya está instalado, configurado y probado en el servidor. Falta solo
declarar la aplicación para que el hosting la mantenga funcionando.

---

## Datos que va a necesitar

| Campo | Valor |
|---|---|
| Dominio | `somoscultura.app` |
| Carpeta de la aplicación | `/home/u183493460/apps/cultura-backend` |
| Archivo de arranque | `app.js` |
| Versión de Node.js | **20** |
| Modo | Producción (`production`) |

---

## Paso 1 — Entrar al panel

1. Ir a **hpanel.hostinger.com** e iniciar sesión.
2. En la lista de servicios, entrar al hosting de **somoscultura.app**.

## Paso 2 — Buscar la sección de Node.js

En el menú lateral, buscar **Avanzado** y dentro de ahí **Node.js**.
Según la versión del panel puede aparecer como **Aplicaciones web**, **Web Apps**
o **Aplicaciones**.

> **Si esa sección no existe**, detenerse acá: significa que el plan contratado no
> incluye aplicaciones Node.js. Sacar una captura del menú lateral completo y
> enviárnosla — en ese caso hay que evaluar un cambio de plan y no tiene sentido
> seguir con los pasos siguientes.

## Paso 3 — Crear la aplicación

Completar con los datos de la tabla de arriba:

- **Versión de Node.js:** 20
- **Modo:** Producción
- **Carpeta / Application root:** `/home/u183493460/apps/cultura-backend`
- **Archivo de arranque / Startup file:** `app.js`
- **URL de la aplicación:** el dominio principal `somoscultura.app`

Guardar o **Crear**.

> Si el panel exige que la carpeta esté dentro del directorio del dominio y no
> acepta la ruta indicada, **no mover nada** y avisarnos: el traslado hay que
> hacerlo de una forma específica o el sitio deja de funcionar.

## Paso 4 — Instalar dependencias (solo si el panel lo pide)

Las dependencias ya están instaladas. Si aparece un botón **Run NPM Install** o
**Instalar dependencias**, se puede pulsar sin problema: no rompe nada.

## Paso 5 — Arrancar

Pulsar **Start** o **Restart**.

## Paso 6 — Comprobar que quedó funcionando

Abrir en el navegador:

```
https://somoscultura.app/api/health
```

Debe mostrar exactamente esto:

```
{"ok":true}
```

Si aparece eso, la aplicación está funcionando correctamente.

Si da error, en el panel hay un botón **View logs** o **Registros**: sacar captura
del contenido y enviárnosla.

## Paso 7 — Avisarnos

Enviarnos:

1. Confirmación de que el paso 6 mostró `{"ok":true}`.
2. **La URL exacta que el panel le asignó a la aplicación.** Es importante: si no
   quedó en `somoscultura.app` sino en otra dirección, tenemos que ajustar el sitio
   antes de publicarlo.

Con eso nosotros publicamos la parte visible y el sitio queda en línea.

---

## Qué NO hacer

- **No borrar ni editar el archivo `.env`** de la carpeta de la aplicación. Contiene
  la configuración de la base de datos y las claves de seguridad del sitio.
- **No mover la carpeta de la aplicación** dentro de `public_html`. Quedaría
  accesible desde internet y expondría esas claves.
- **No ejecutar comandos de base de datos** que ofrezca el panel (`migrate`,
  `reset`, `seed`). La base ya está cargada y verificada; volver a correrlos puede
  borrar datos.
