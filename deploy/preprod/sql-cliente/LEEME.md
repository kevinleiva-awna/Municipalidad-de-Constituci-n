# Corrección del error #1824 — instrucciones paso a paso

**Base de datos:** `descubreconti_app`
**Herramienta:** cPanel → phpMyAdmin
**Tiempo estimado:** 15 minutos

---

## Qué pasó

Al aplicar la migración de butacas, MySQL devolvió:

```
#1824 - Failed to open the referenced table 'Inscripcion'
```

Ese mensaje significa que la tabla `Inscripcion` **no existe** en la base de datos. La
migración de butacas necesita apuntar hacia ella, y no la puede encontrar.

La causa es de orden: hay **dos** migraciones pendientes y se corrió primero la segunda.
La tabla `Inscripcion` la crea la migración `02`, no la `03`.

| Archivo | Qué crea |
|---|---|
| `02-vecinos-inscripciones-beneficios.sql` | Datos del vecino, **tabla `Inscripcion`**, tabla `Beneficio` |
| `03-recintos-butacas-pase-cultural.sql` | Recintos, las 469 butacas del teatro, reservas y pase cultural |

No hay nada que arreglar en el SQL: solo hay que aplicarlas **en orden**.

---

## Antes de empezar: BACKUP OBLIGATORIO

1. cPanel → **phpMyAdmin**
2. Seleccionar la base `descubreconti_app` en el panel izquierdo
3. Pestaña **Exportar** → método **Quick** → formato **SQL** → **Continuar**
4. Guardar el archivo `.sql` que se descarga

**No continuar sin este backup.** La migración `02` incluye un paso que reescribe filas
existentes de la tabla `User` (separa el nombre completo en nombre + apellido). Es el
único paso no reversible automáticamente de todo el proceso.

---

## Los 5 archivos, en orden

Correr uno por uno. **No pasar al siguiente si el anterior dio error.**

### 0. `00-DIAGNOSTICO.sql` — confirmar la causa

phpMyAdmin → base `descubreconti_app` → pestaña **SQL** → pegar todo el archivo → **Continuar**.

Solo lee, no modifica nada. Devuelve 4 resultados; el importante es el **PASO B**, que trae
el diagnóstico ya interpretado en texto.

- Si el **PASO A** no muestra la tabla `Inscripcion` → confirmado, seguir con el resto.
- Si el **PASO A** muestra `Inscripcion` en minúsculas, o con motor `MyISAM` en vez de
  `InnoDB` → **detenerse y avisar**, el arreglo es distinto.
- Si el **PASO C** muestra columnas en `Evento` → **detenerse y avisar**, el intento
  anterior llegó más lejos de lo previsto.

Conviene enviar una captura de este resultado antes de continuar.

### 1. `01-LIMPIEZA-RESTOS.sql` — borrar lo que quedó a medias

**Correr solo si el PASO A del diagnóstico mostró las tablas `Recinto`, `Butaca` o
`InscripcionButaca`.** Si no aparecieron, saltar este archivo y pasar al 02.

El intento fallido alcanzó a crear esas tres tablas vacías antes de cortarse. Hay que
borrarlas para que la migración `03` pueda correr completa.

El archivo primero muestra tres conteos que **tienen que dar 0**. Si alguno da distinto de
cero, detenerse y avisar.

### 2. `02-vecinos-inscripciones-beneficios.sql` — la migración que faltaba

Esta es la que crea la tabla `Inscripcion` y resuelve el error.

phpMyAdmin → pestaña **Importar** → **Seleccionar archivo** → elegir este `.sql` → **Continuar**.

Debe terminar sin errores.

### 3. `03-recintos-butacas-pase-cultural.sql` — la que estaba fallando

phpMyAdmin → pestaña **Importar** → **Seleccionar archivo** → elegir este `.sql` → **Continuar**.

⚠️ **Este archivo tiene que correr COMPLETO de una sola vez.** No dividirlo, no pegarlo por
partes, no correr solo algunos bloques. Internamente usa una variable de sesión para asociar
las 469 butacas a su recinto, y esa variable se pierde entre ejecuciones separadas: si se
corre por trozos, las butacas fallan o quedan mal asociadas.

Por eso conviene usar **Importar** (sube el archivo entero) y no copiar y pegar en la
pestaña SQL.

### 4. `04-VERIFICACION-FINAL.sql` — comprobar que quedó bien

phpMyAdmin → pestaña **SQL** → pegar todo → **Continuar**.

Solo lee, no modifica nada. Devuelve 7 resultados y cada uno indica el número exacto que
debe dar. Los principales:

| Verificación | Valor esperado |
|---|---|
| Butacas cargadas | **469** |
| Recintos | **3** |
| Butacas por bloque | IZQUIERDA **90** · CENTRO **285** · DERECHA **94** |
| Butacas de movilidad reducida | **4** (Q1 a Q4) |
| Butacas sin recinto | **0** |
| Claves foráneas | **8** |

Enviar una captura de estos 7 resultados como comprobante final.

---

## Preguntas frecuentes

**¿Esto borra datos de la Muni?**
No. Usuarios, eventos, inscripciones y beneficios existentes se conservan. El único paso que
reescribe filas es el separado de nombre y apellido en `User`, y por eso el backup es
obligatorio. Las tablas que borra el archivo `01` son las vacías del intento fallido.

**¿Cambia algo en el sitio para los vecinos?**
No de inmediato. Los eventos ya publicados quedan exactamente igual que antes: sin butacas,
sin restricción de pase cultural. Las funciones nuevas se activan después, evento por evento,
desde el panel de administración.

**¿Qué pasa si un archivo da error a la mitad?**
Detenerse, no correr los siguientes, y enviar una captura del mensaje de error completo
(incluyendo la consulta que muestra phpMyAdmin).

**¿Se puede usar `prisma migrate dev`?**
**No.** Nunca contra esta base. Detecta diferencias y ofrece resetearla, lo que borraría
todos los datos. Si se prefiere línea de comandos, el único comando válido es
`npx prisma migrate deploy`.
