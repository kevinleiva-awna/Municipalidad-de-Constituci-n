# Conectar el sitio al repositorio de GitHub

Instrucciones para quien tenga acceso al hPanel de `somoscultura.app`.

Hoy cada actualización requiere que ustedes suban un archivo al panel. Conectando
la aplicación al repositorio, las actualizaciones se aplican solas y dejan de
depender de ustedes. **Es la última vez que necesitamos molestarlos con esto.**

> El sitio ya está activo y funcionando. Esto cambia de dónde toma el código, no
> lo que hace.

---

## Antes de empezar: anotar la configuración actual

**Este paso no es opcional.** Es posible que conectar el repositorio requiera
volver a crear la aplicación, y en ese caso hay que recargar la configuración a
mano. Sin este respaldo, el sitio queda caído hasta reconstruirla.

1. Menú lateral → **Environment variables** → botón **"Mostrar todos los valores"**
2. Sacar una captura donde se lean **las diez variables completas**, nombre y valor.
3. Menú lateral → **Deployments → Settings and redeploy** → captura de esa pantalla
   (interesan *Node version*, *Build command*, *Root directory* y *Entry file*).

Guarden esas dos capturas antes de tocar nada.

---

## Conectar el repositorio

En **Deployments**, buscar la opción de cambiar el origen del código a un
repositorio de GitHub. Según la versión del panel puede aparecer como
*Connect repository*, *GitHub*, o dentro de *Source files*.

Les vamos a pasar por separado:

- El nombre del repositorio
- La rama que hay que conectar

**Sobre el acceso:** Hostinger conecta una cuenta de GitHub por hosting. El
repositorio es nuestro, así que el hosting quedaría vinculado a nuestra cuenta de
GitHub — es el arreglo habitual cuando el desarrollo lo lleva un proveedor
externo. Si prefieren que el repositorio esté a nombre de la Municipalidad,
avísennos y lo transferimos antes de conectar: es preferible resolverlo ahora y no
después.

> **Si no encuentran la opción**, deténganse y mándennos una captura de la
> pantalla de *Deployments*. Puede que en este plan haya que recrear la
> aplicación, y eso preferimos coordinarlo en vivo y no por correo.

---

## Comprobar

Abrir `https://somoscultura.app` — debe verse el sitio normalmente.

Si algo falla, en el menú lateral está **Runtime logs**: mándennos una captura.

---

## Qué NO hacer

- **No modificar `DATABASE_URL`.** Está correcta. Si parece que le falta un
  carácter al final de la contraseña, **no agregarlo**: la contraseña real de la
  base no lo tiene y agregarlo rompe la conexión.
- **No borrar variables de entorno.** Aunque se recree la aplicación, se vuelven a
  cargar las mismas.
- **No ejecutar comandos de base de datos** que ofrezca el panel (`migrate`,
  `reset`, `seed`). La base ya está cargada y verificada; volver a correrlos puede
  borrar datos.
