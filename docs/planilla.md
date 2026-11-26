# La planilla de El Muro

Google Sheets es la única base de datos de la web (AD-1). La carta, los horarios y la configuración se editan en la planilla; la web solo los lee (AD-2). Las reservas y los bloqueos los escribe solo la web (spec de reservas).

## Cómo crearla

1. Con la cuenta de Google de El Muro, crear una planilla nueva ("El Muro · Web"). Una para producción y otra para previews (AD-12).
2. `npm run planilla` genera `scripts/plantilla-planilla/salida/crear-planilla.gs` (y un CSV por hoja).
3. En la planilla: **Extensiones → Apps Script**, pegar `crear-planilla.gs`, guardar y ejecutar `crearPlanilla`. Arma las seis hojas con encabezados, formatos, casillas, validaciones, protecciones y la carta del PDF.
   > **Solo sobre una planilla nueva.** `crearPlanilla` se niega a correr si alguna de las seis hojas ya tiene filas debajo del encabezado (para no borrar la carta ni las reservas reales). Para rehacerla, crear otra planilla.
4. Compartir la planilla con el mail de la service account (**Lector** alcanza para este spec; el spec de reservas pide **Editor**).
5. Cargar en Vercel `DATA_SOURCE=sheets`, `GOOGLE_SHEET_ID` (el id de la URL), `GOOGLE_SERVICE_ACCOUNT_EMAIL` y `GOOGLE_PRIVATE_KEY`.

## Reglas para quien edita

- **No cambiar los encabezados** (fila 1). La web ubica cada columna por su nombre, así que el orden de las columnas da igual, pero el nombre no (AD-14).
- **Precios y personas**: números enteros, sin `$` ni puntos (`40000`, no `$ 40.000`). Una fila con un precio mal escrito no se muestra y queda registrada (AD-13).
- **Fechas y horas como texto**: `2026-12-24`, `20:30` (también se acepta `20:30:00`). Las columnas ya vienen con formato de texto.
- **Casillas**: `visible`, `veggie` y `activo` son casillas de verificación.
- **Traducciones**: si falta `nombre_en` o `nombre_fr`, la web muestra el nombre en español.
- **ids**: en minúsculas, con guiones y sin espacios ni tildes (`goulash-de-cordero`). No repetirlos.
- Los cambios se ven en la web en unos 10 minutos (caché de 600 s, AD-10).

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

### Config (la editan personas)

Solo estas claves (AD-16); cualquier otra se ignora. Vacía = valor por defecto.

| Clave | Por defecto | Para qué |
| --- | --- | --- |
| `capacidad_salon` | — | personas que entran en el salón |
| `duracion_mesa_min` | 105 | minutos que dura una mesa |
| `max_personas_reserva` | 8 | más personas → WhatsApp |
| `dias_reserva_max` | 30 | hasta cuántos días adelante se reserva |
| `minutos_anticipacion_min` | 120 | anticipación mínima |
| `mail_restaurante` | — | contacto en el pie; reply-to de los mails |
| `whatsapp` | — | número de WhatsApp; sin código de país se toma Argentina. Si no es un número válido, se ignora |
| `instagram` | — | usuario, `@usuario` o URL del perfil |
| `horario_atencion_es`, `_en`, `_fr` | — | texto del pie |
| `plato_destacado` | — | id de Carta para "El plato de la casa" |
| `panel_emails` | — | mails del equipo para el panel (separados por coma) |

### Reservas y Bloqueos (solo la web)

Las crea la plantilla con sus columnas y una protección de aviso. Las usa el spec de reservas; nadie las edita a mano.

- **Reservas**: `id, fecha, hora, personas, nombre, telefono, email, idioma, nota, estado, origen, recordatorio_enviado, aviso_error, creado_en, actualizado_en`.
- **Bloqueos**: `id, desde, hasta, hora_desde, hora_hasta, motivo, estado, creado_por, creado_en`.
