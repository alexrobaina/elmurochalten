# La planilla de El Muro

Google Sheets es la única base de datos de la web (AD-1). La carta, los horarios, las mesas y la configuración se editan en la planilla; la web solo los lee (AD-2). Las reservas y los bloqueos los escribe solo la web, siempre bajo un candado en Upstash (AD-3).

## Cómo crearla

1. Con la cuenta de Google de El Muro, crear una planilla nueva ("El Muro · Web"). Una para producción y otra para previews (AD-12).
2. `npm run sheet-template` genera `scripts/sheet-template/output/create-spreadsheet.gs` (y un CSV por hoja).
3. En la planilla: **Extensiones → Apps Script**, pegar `create-spreadsheet.gs`, guardar y ejecutar `createSpreadsheet`. Arma las siete hojas con encabezados, formatos, casillas, validaciones, protecciones, la carta del PDF y las mesas de lanzamiento.
   > **Solo sobre una planilla nueva.** `createSpreadsheet` se niega a correr si alguna de las siete hojas ya tiene filas debajo del encabezado (para no borrar la carta ni las reservas reales). Para rehacerla, crear otra planilla.
4. Compartir la planilla con el mail de la service account como **Editor** (la web escribe Reservas).
5. Cargar en Vercel `DATA_SOURCE=sheets`, `GOOGLE_SHEET_ID` (el id de la URL), `GOOGLE_SERVICE_ACCOUNT_EMAIL` y `GOOGLE_PRIVATE_KEY`, más lo que piden las reservas:
   - `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` (candado y límite por IP);
   - `RESEND_API_KEY` y `MAIL_FROM` (por ejemplo `El Muro <reservas@dominio>`, con el dominio verificado en Resend);
   - `RESERVAS_SECRET` (32 caracteres o más, al azar: firma los links de cancelación; si cambia, los links ya enviados dejan de andar);
   - en preview, `MAIL_REDIRECT`: todos los mails van ahí (Lenga), nunca al cliente.

   Si falta alguna, la web no toma reservas online y el widget ofrece WhatsApp con la reserva escrita.

## Migrar una planilla en uso

Cuando cambian las hojas o las columnas (por ejemplo, la hoja Mesas y las columnas nuevas de Reservas), **antes de publicar** la versión nueva de la web:

1. `npm run sheet-template -- --migrate` genera `scripts/sheet-template/output/migrate-spreadsheet.gs`.
2. En la planilla: **Extensiones → Apps Script**, pegar `migrate-spreadsheet.gs` y ejecutar `migrateSpreadsheet`.

Suma las hojas que faltan (con sus datos de lanzamiento), agrega al final las columnas que faltan con su formato, casillas y validaciones, actualiza el desplegable de `Config.clave` y agrega abajo las claves de Config que falten (vacías = valor por defecto). **Nunca toca filas existentes** y se puede correr las veces que haga falta: la segunda vez no cambia nada. El registro de Apps Script dice qué agregó.

Mientras una hoja no esté migrada, la web la lee igual y la marca en "Filas con problemas"; Reservas sin las columnas nuevas no acepta reservas (el widget ofrece WhatsApp). Si falta la hoja Mesas, la lectura de las hojas públicas falla: por eso se migra antes de publicar.

Las claves viejas `capacidad_salon` y `duracion_mesa_min` ya no se usan: la migración no las borra (no toca filas), conviene borrarlas a mano.

## Reglas para quien edita

- **No cambiar los encabezados** (fila 1). La web ubica cada columna por su nombre, así que el orden de las columnas da igual, pero el nombre no (AD-14).
- **Precios y personas**: números enteros, sin `$` ni puntos (`40000`, no `$ 40.000`). Una fila con un precio mal escrito no se muestra y queda registrada (AD-13).
- **Fechas y horas como texto**: `2026-12-24`, `20:30` (también se acepta `20:30:00`). Las columnas ya vienen con formato de texto.
- **Casillas**: `visible`, `veggie`, `activo`, `compartida` y `web` son casillas de verificación.
- **Traducciones**: si falta `nombre_en` o `nombre_fr`, la web muestra el nombre en español.
- **ids**: en minúsculas, con guiones y sin espacios ni tildes (`goulash-de-cordero`). No repetirlos.
- Los cambios se ven en la web en unos 10 minutos (caché de 600 s, AD-10). Las reservas y los bloqueos, en un minuto.

## Hojas

### Secciones (la editan personas)

| Columna | Formato | Notas |
| --- | --- | --- |
| `id` | texto | slug, por ejemplo `postres` |
| `orden` | entero | orden en la carta |
| `nombre_es`, `nombre_en`, `nombre_fr` | texto | `nombre_es` obligatorio |
| `visible` | casilla | sin tildar, la sección no se muestra |

Guarniciones y bebidas vienen cargadas pero ocultas: El Muro decide si se muestran.

### Carta (la editan personas)

| Columna | Formato | Notas |
| --- | --- | --- |
| `id` | texto | slug único del plato |
| `seccion_id` | texto | id de una fila de Secciones (lista desplegable) |
| `orden` | entero | orden dentro de la sección |
| `nombre_es`, `nombre_en`, `nombre_fr` | texto | `nombre_es` obligatorio |
| `descripcion_es`, `descripcion_en`, `descripcion_fr` | texto | opcionales. Sin descripción, debajo del nombre van los otros idiomas |
| `precio` | entero | en pesos, sin formato |
| `foto` | texto | clave del manifiesto de fotos (`src/content/images.ts`), lista desplegable. Vacía: sin foto |
| `veggie` | casilla | |
| `visible` | casilla | |

### Horarios (la editan personas)

A qué horas se puede llegar cada día (AD-4).

| Columna | Formato | Notas |
| --- | --- | --- |
| `dia_semana` | entero | 1 = lunes … 7 = domingo |
| `hora` | texto `HH:mm` | una fila por horario de llegada |
| `activo` | casilla | |

### Mesas (la editan personas)

El cupo de las reservas: cada fila es una mesa (AD-4). Una reserva ocupa su mesa toda la noche.

| Columna | Formato | Notas |
| --- | --- | --- |
| `id` | texto | el número de la mesa (`1`, `7`). Único y sin reutilizar: las reservas lo copian |
| `nombre` | texto | opcional, para el panel |
| `orden` | entero | a igualdad, se asigna primero la de menor orden |
| `min_personas`, `max_personas` | entero | cuántas personas admite; `min_personas` ≥ 1 |
| `compartida` | casilla | mesa larga que comparten varias reservas, hasta `max_personas` lugares en total |
| `web` | casilla | sin tildar, solo se asigna desde el panel |
| `activo` | casilla | sin tildar, la mesa no se usa |
| `foto` | texto | clave del manifiesto de fotos; obligatoria si es compartida (se muestra en la web y en el mail) |

Datos de lanzamiento: mesas 1, 7 y 8 para 2; 6 para 3; 5 para 3 o 4; 2 para 4; sin compartidas. Con las mesas de 2 en `min_personas` = 2, una persona sola recibe "escribinos por WhatsApp" hasta que haya una compartida (o se baje `min_personas` a 1). `max_personas_reserva` tiene que coincidir con la mesa web más grande.

### Config (la editan personas)

Solo estas claves (AD-16); cualquier otra se ignora. Vacía = valor por defecto.

| Clave | Por defecto | Para qué |
| --- | --- | --- |
| `max_personas_reserva` | 4 | más personas → WhatsApp |
| `tolerancia_min` | 15 | minutos que se guarda la mesa; va en el ticket y en el mail |
| `dias_reserva_max` | 30 | hasta cuántos días adelante se reserva |
| `minutos_anticipacion_min` | 120 | anticipación mínima: después, "vení directo" |
| `mail_restaurante` | — | contacto en el pie; reply-to de los mails |
| `whatsapp` | — | número de WhatsApp; sin código de país se toma Argentina. Si no es un número válido, se ignora |
| `instagram` | — | usuario, `@usuario` o URL del perfil |
| `horario_atencion_es`, `_en`, `_fr` | — | texto del pie |
| `plato_destacado` | — | id de Carta para "El plato de la casa" |
| `panel_emails` | — | mails del equipo para el panel (separados por coma) |

### Reservas y Bloqueos (solo la web)

Las crea la plantilla con sus columnas y una protección de aviso. Nadie las edita a mano: la web escribe con `RAW` (nada se toma como fórmula), ubica cada fila por `id` y cada columna por su encabezado, y nunca borra filas (AD-13, AD-14).

- **Reservas**: `id, fecha, hora, personas, nombre, telefono, email, idioma, nota, mesa_id, compartida, forzada, llego_en, liberada_en, estado, origen, recordatorio_enviado, aviso_error, creado_en, actualizado_en`.
  - `estado`: `confirmada`, `cancelada` o `no_vino`. Cancelar desde el mail pasa a `cancelada` y libera la mesa.
  - `mesa_id`: el `id` de Mesas. Nunca se le muestra al cliente.
  - `aviso_error`: el mail que no salió (`confirmacion`, `cancelacion`); la reserva queda igual.
- **Bloqueos**: `id, desde, hasta, hora_desde, hora_hasta, motivo, estado, creado_por, creado_en`. Sin horas cierra días enteros; `estado` `activo` o `anulado`.
