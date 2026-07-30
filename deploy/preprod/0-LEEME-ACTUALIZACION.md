# Actualización — Pase cultural y butacas del teatro

**Versión:** 30 de julio de 2026
**Para:** Yerko Espinoza — Dirección de Cultura y Turismo, Municipalidad de Constitución

> Esta es una **actualización sobre una instalación que ya existe y ya tiene datos
> reales de vecinos**. No es una instalación desde cero. Si necesitas instalar la
> plataforma en un servidor nuevo, la guía es `0-LEEME-GUIA-CLIENTE.md`.

---

## Qué trae esta versión

Responde a lo que pediste en tus correos del 27 y 29 de julio.

**1. El vecino inscrito ve más que el visitante.** Antes los dos veían lo mismo. Ahora:

| | Visitante sin cuenta | Vecino con cuenta |
|---|---|---|
| Cartelera | Solo el mes en curso | Completa, todos los meses |
| Eventos del teatro marcados como exclusivos | **No los ve** | Los ve |
| Beneficios y descuentos del comercio local | Solo cuántos hay | El catálogo completo |
| Inscribirse a un evento | No | Sí |
| Elegir butaca en el teatro | No | Sí |

**2. Eventos exclusivos del pase cultural.** Al crear o editar un evento hay una casilla
"Exclusivo para vecinos inscritos". Marcada, ese evento **no aparece** en la cartelera
pública ni siquiera con el enlace directo: solo lo ven los vecinos con cuenta. Es el
candado que pediste para las funciones del teatro.

**3. Butacas numeradas del Teatro Municipal.** Cargamos las **469 butacas** del plano
que enviaste (filas A a S, tres bloques, dos pasillos). El vecino ve el plano, elige sus
butacas y **escribe el nombre y apellido de quién se sienta en cada una**. Una butaca es
una persona, así que la cantidad de personas del grupo es la cantidad de butacas.

**4. Listado para llamar a confirmar.** En el panel, "Asistentes" de un evento del teatro
muestra por cada inscripción: el titular con su teléfono, cuántas personas son, y qué
butaca ocupa cada una con su nombre. El mismo dato sale en el CSV para Excel.

---

## Antes de empezar

- [ ] **Backup de la base de datos.** cPanel → phpMyAdmin → `descubreconti_app` →
      pestaña **Exportar** → *Quick* → **Go**. Guarda el `.sql` en tu computador.
      Esto no es opcional: es lo que permite volver atrás si algo sale mal.
- [ ] Tener a mano el acceso a **cPanel** (File Manager, phpMyAdmin y Setup Node.js App).
- [ ] Avisar que el sitio puede quedar ~30 segundos fuera al reiniciar la aplicación.

Tiempo estimado: 15 a 20 minutos.

---

## Paso 1 — Subir el código nuevo

1. cPanel → **File Manager** → entrar a `apps/cultura-backend/`.
2. Subir el contenido de la carpeta `backend/` de este paquete, **sobreescribiendo**.
3. **NO subir** — y si el subidor lo ofrece, desmarcarlo:
   - `node_modules/` (no viene en este paquete; el servidor la reinstala solo)
   - `.env` (tiene tus claves reales; no viene en el paquete a propósito)
   - `uploads/` (son las imágenes que ya subieron los usuarios)

> Si tu cliente FTP tiene la opción *"Mirror / Sync — delete extra files"*,
> **desactívala**. Borraría `uploads/` y `.env`.

---

## Paso 2 — Aplicar el cambio en la base de datos

Esta versión agrega tablas nuevas (recintos, butacas, butacas reservadas) y carga las
469 butacas del teatro. Todo es **aditivo**: no se borra ni se modifica nada de lo que
ya existe.

1. cPanel → **phpMyAdmin** → seleccionar la base `descubreconti_app`.
2. Pestaña **SQL**.
3. Abrir el archivo
   `backend/prisma/migrations/20260730140000_recintos_butacas_pase_cultural/migration.sql`
   de este paquete, **copiar todo su contenido** y pegarlo en el cuadro.
4. Click **Continuar** (*Go*).

> ⚠️ **Pegar el archivo completo de una sola vez.** Está escrito para ejecutarse
> entero: si se aplica por partes, las 469 butacas quedan sin cargar. Si por algún
> motivo tienes que dividirlo, avísanos antes.

### Comprobar que quedó bien

En la misma pestaña **SQL**, pegar y ejecutar:

```sql
SELECT COUNT(*) AS butacas FROM `Butaca`;
```

Tiene que decir **469**. Y esta otra:

```sql
SELECT bloque, COUNT(*) FROM `Butaca` GROUP BY bloque;
```

Tiene que dar **90** (izquierda), **285** (centro) y **94** (derecha) — los mismos
totales que aparecen en tu Excel. Si los números no cuadran, no sigas: escríbenos.

---

## Paso 3 — Reiniciar la aplicación

1. cPanel → **Setup Node.js App** → click sobre `cultura-backend`.
2. Click **Restart**.

Si el paso 1 cambió las dependencias, antes del Restart hay que hacer click en
**Run NPM Install** y esperar 1 a 3 minutos. En esta versión **no** cambiaron, así que
basta con Restart.

3. Comprobar que responde: abrir
   `https://api-preprod.descubreconstitucion.cl/api/health` en el navegador.
   Debe mostrar `{"ok":true}`.

---

## Paso 4 — Subir el sitio web

1. cPanel → **File Manager** → entrar a `public_html/preprod/`.
2. **Borrar la carpeta `assets/`** que está ahí. Los archivos nuevos tienen otro
   nombre y los viejos quedarían ocupando espacio sin usarse.
3. **NO borrar** el archivo `.htaccess`.
4. Subir el contenido de la carpeta `frontend-dist/` de este paquete.
5. En el navegador, recargar con **Ctrl + Shift + R** (fuerza a descartar la versión
   guardada en caché).

---

## Paso 5 — Probar que funciona

Con el sitio abierto:

1. **Sin haber iniciado sesión**, abre la cartelera. Debes ver solo los eventos de este
   mes, y los exclusivos del teatro no deben aparecer.
2. **Inicia sesión** con tu cuenta. Ahora debe aparecer la cartelera completa, y los
   eventos exclusivos con una estrella que dice "Pase cultural".
3. Entra a un evento del teatro marcado con butacas. Debe aparecer el plano de la sala
   con el escenario abajo.
4. Elige dos butacas, escribe los nombres y confirma. Deben quedar marcadas en verde.
5. En el panel de administración, entra a ese evento → **Asistentes**. Debe aparecer tu
   inscripción con las dos butacas y los dos nombres.

---

## Cómo usarlo día a día

### Crear un evento del teatro con butacas

Panel → **Eventos** → *Nuevo evento*. Además de lo de siempre:

1. En **Recinto cultural**, elegir *"Teatro Municipal de Constitución — con butacas
   numeradas"*. El campo "Lugar" se rellena solo.
2. Marcar **"Exclusivo para vecinos inscritos"** si esa función es solo para el pase
   cultural.
3. Marcar **"Con selección de butacas"**. Aparece un campo para el **máximo de butacas
   por vecino** (por defecto 4): es el tamaño máximo del grupo familiar.
4. El campo **Aforo** se bloquea: en el teatro el aforo lo define la sala (469).

> La casilla de butacas solo se puede marcar en el Teatro Municipal. Los otros
> edificios culturales no tienen plano de butacas cargado.

### Llamar a confirmar asistencia

Panel → **Eventos** → el evento → **Asistentes**. Por cada inscripción ves el teléfono
del titular, cuántas personas son, y el nombre de quien ocupa cada butaca. El botón
**Exportar CSV** baja lo mismo para Excel.

> Ese archivo lleva RUT y teléfonos de vecinos: es dato personal (Ley 19.628). Úsalo
> solo para gestionar el evento y no lo reenvíes fuera del municipio.

### Si un vecino quiere cambiar de butaca

Hoy tiene que anular su inscripción y volver a elegir. En ese rato sus butacas quedan
libres para cualquiera, así que conviene que lo haga con tiempo. Está anotado como
mejora.

---

## Dos cosas que necesitamos que nos confirmes

**1. La zona de movilidad reducida.** En tu Excel, el rótulo "Q" del bloque derecho está
pintado de naranja, contra la leyenda "Personas con capacidades reducidas". Lo cargamos
como **las 4 butacas Q1, Q2, Q3 y Q4**. Si son otras, dinos cuáles y lo ajustamos.

**2. El cuarto edificio cultural.** Mencionaste cuatro edificios. Cargamos los tres que
ya aparecían en la plataforma: Teatro Municipal, Casa de la Cultura y Biblioteca
Pública. **No inventamos el cuarto**: mándanos su nombre y dirección y lo agregamos.

También, por si acaso: en el plano las filas van de la **A** a la **S** e **incluyen la
letra I**. Si en la sala el rotulado real se salta la I, avísanos, porque entonces la
numeración de la web no calzaría con la de las butacas físicas.

---

## Si algo sale mal

**El sitio muestra error o queda en blanco**
En Setup Node.js App → `cultura-backend` → **View logs**, buscar la última línea con
`Error`. Mándanos ese texto.

**La base de datos quedó mal**
phpMyAdmin → pestaña **Importar** → subir el `.sql` del backup del inicio. Eso devuelve
la base al estado previo.

**Volver atrás el código**
Si guardaste la carpeta anterior del backend, se renombran las dos carpetas para
intercambiarlas y se hace Restart. Para el sitio web, lo mismo con
`public_html/preprod/`.

---

## Contacto

**AWNA Digital**
Kevin Leiva — Desarrollador Full-Stack · kevin.leiva@awna.cl
Genesis González — Account Manager · genesis.gonzalez@awna.cl
