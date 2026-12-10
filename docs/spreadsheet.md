# El Muro's spreadsheet

Google Sheets is the site's only database (AD-1). Schedules, tables and configuration are edited in the spreadsheet; the site only reads them (AD-2). The menu (Secciones and Carta) is edited in the spreadsheet or from the panel's Carta screen (AD-21); uploaded dish photos live in Vercel Blob and the spreadsheet keeps their URL. The site texts (Textos) are edited from the panel's Textos screen. Bookings and closures are written only by the site, always under a lock in Upstash (AD-3).

## How to create it

1. With El Muro's Google account, create a new spreadsheet ("El Muro · Web"). One for production and another for previews (AD-12).
2. `npm run sheet-template` generates `scripts/sheet-template/output/create-spreadsheet.gs` (and a CSV per tab).
3. In the spreadsheet: **Extensions → Apps Script**, paste `create-spreadsheet.gs`, save and run `createSpreadsheet`. It builds the eight tabs with headers, formats, checkboxes, validations, protections, the menu from the PDF and the launch tables.
   > **Only on a new spreadsheet.** `createSpreadsheet` refuses to run if any of the eight tabs already has rows below the header (so it never wipes the menu or real bookings). To redo it, create another spreadsheet.
4. Share the spreadsheet with the service account's email as **Editor** (the site writes Reservas).
5. Set in Vercel `DATA_SOURCE=sheets`, `GOOGLE_SHEET_ID` (the id in the URL), `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `GOOGLE_PRIVATE_KEY`, plus what bookings need:
   - `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (lock and per-IP limit);
   - `RESEND_API_KEY` and `MAIL_FROM` (for example `El Muro <reservas@domain>`, with the domain verified in Resend);
   - `RESERVAS_SECRET` (32 characters or more, random: signs the cancellation links; if it changes, links already sent stop working);
   - in preview, `MAIL_REDIRECT`: every email goes there (Lenga), never to the customer.

   If any is missing, the site doesn't take online bookings and the widget offers WhatsApp with the booking written out.

## Migrate a spreadsheet in use

When tabs or columns change (for example, the Mesas tab and the new Reservas columns), **before publishing** the new version of the site:

1. `npm run sheet-template -- --migrate` generates `scripts/sheet-template/output/migrate-spreadsheet.gs`.
2. In the spreadsheet: **Extensions → Apps Script**, paste `migrate-spreadsheet.gs` and run `migrateSpreadsheet`.

It adds the missing tabs (with their launch data), appends the missing columns at the end with their format, checkboxes and validations, updates the `Config.clave` dropdown and appends the missing Config keys at the bottom (empty = default value). **It never touches existing rows** and can be run as many times as needed: the second time changes nothing. The Apps Script log says what it added.

**Languages (09/12/2026, AD-9):** the site has 8 languages built in (`es`, `en`, `fr`, `de`, `pt`, `zh`, `ru`, `he`). The migration appends the columns of the five newer ones to Secciones (`nombre_de`…`nombre_he`), Carta (`nombre_…`, `descripcion_…`) and Textos (`texto_…`), and the Config keys `horario_atencion_de`…`_he` and `idiomas`. It never fills existing rows: the dishes of a spreadsheet in use get their German, Portuguese, Chinese, Russian and Hebrew names from the panel ("Traducir lo que falta"), or show the Spanish one meanwhile. Without migrating, the site keeps working in es/en/fr and the newer languages show Spanish.

While a tab isn't migrated, the site still reads it and flags it in "Filas con problemas"; Reservas without the new columns doesn't accept bookings (the widget offers WhatsApp). If the Mesas tab is missing, reading the public tabs fails: that's why you migrate before publishing.

Since the panel's Carta screen (AD-21), the migration also adds the `carta_emails` key to Config and relaxes the `Carta.foto` dropdown so it accepts the URLs of uploaded photos (Sheets shows a small warning triangle on those cells; that's expected). Run it before publishing that version.

Since the panel's Textos screen (AD-21, part 2), the migration also adds the `Textos` tab (header only). Until it exists the site shows the code texts (menu and bookings are unaffected) and the panel's Textos screen says the spreadsheet needs migrating and saves nothing.

The old keys `capacidad_salon` and `duracion_mesa_min` are no longer used: the migration doesn't delete them (it doesn't touch rows), so it's best to delete them by hand.

## Rules for editors

- **Don't change the headers** (row 1). The site finds each column by its name, so column order doesn't matter, but the name does (AD-14).
- **Prices and party sizes**: whole numbers, no `$` or dots (`40000`, not `$ 40.000`). A row with a badly written price isn't shown and gets logged (AD-13).
- **Dates and times as text**: `2026-12-24`, `20:30` (`20:30:00` is also accepted). The columns already come formatted as text.
- **Checkboxes**: `visible`, `veggie`, `activo`, `compartida` and `web` are checkboxes.
- **Translations**: one column per language (`_es`, `_en`, `_fr`, `_de`, `_pt`, `_zh`, `_ru`, `_he`). If a translation is missing (or the column doesn't exist yet), the site shows the Spanish text.
- **ids**: lowercase, with hyphens, no spaces or accents (`goulash-de-cordero`). Don't repeat them.
- Changes made in the spreadsheet show on the site in about 10 minutes (600 s cache, AD-10); changes saved from the panel's Carta, Textos and Ajustes screens, within seconds. Bookings and closures, in a minute.
- **Text starting with `=`, `+`, `-` or `@`** saved from the panel is stored with a leading `'` so Sheets doesn't take it as a formula; the site shows it without the `'`.

## Tabs

### Secciones (edited by people and the panel)

| Column | Format | Notes |
| --- | --- | --- |
| `id` | text | slug, for example `postres` |
| `orden` | integer | order in the menu |
| `nombre_es`, `nombre_en`, `nombre_fr`, `nombre_de`, `nombre_pt`, `nombre_zh`, `nombre_ru`, `nombre_he` | text | `nombre_es` required |
| `visible` | checkbox | unchecked, the section isn't shown |

Sides and drinks come loaded but hidden: El Muro decides whether to show them.

### Carta (edited by people and the panel)

| Column | Format | Notes |
| --- | --- | --- |
| `id` | text | the dish's unique slug |
| `seccion_id` | text | id of a Secciones row (dropdown) |
| `orden` | integer | order within the section |
| `nombre_es`, `nombre_en`, `nombre_fr`, `nombre_de`, `nombre_pt`, `nombre_zh`, `nombre_ru`, `nombre_he` | text | `nombre_es` required |
| `descripcion_es` … `descripcion_he` (one per language) | text | optional. Without a description, the Spanish page shows the English and French names under the dish name (the printed menu's languages, if they're on), and the other pages the Spanish one |
| `precio` | integer | in pesos, unformatted |
| `foto` | text | photo manifest key (`src/content/images.ts`, dropdown) or the URL the panel writes when a photo is uploaded. Any other URL is ignored. Empty: no photo |
| `veggie` | checkbox | |
| `visible` | checkbox | |

### Horarios (edited by people and the panel)

What times guests can arrive each day (AD-4). From the panel's Ajustes: turn a time on or off, add or delete one (deleting never touches existing bookings).

| Column | Format | Notes |
| --- | --- | --- |
| `dia_semana` | integer | 1 = Monday … 7 = Sunday |
| `hora` | text `HH:mm` | one row per arrival time |
| `activo` | checkbox | |

### Mesas (edited by people and the panel)

Booking availability: each row is a table (AD-4). A booking holds its table all evening. From the panel's Ajustes: edit, reorder and create tables (never delete them: uncheck `activo`). The panel warns before saving if the change leaves `max_personas_reserva` different from the largest web table.

| Column | Format | Notes |
| --- | --- | --- |
| `id` | text | the table number (`1`, `7`). Unique and never reused: bookings copy it. A table created from the panel takes a number or short text (letters, digits, spaces, `-` or `_`, up to 12, no commas); ids already in the sheet keep working |
| `nombre` | text | optional, for the panel |
| `orden` | integer | on a tie, the lowest order is assigned first |
| `min_personas`, `max_personas` | integer | how many guests it seats; `min_personas` ≥ 1 |
| `compartida` | checkbox | long table shared by several bookings, up to `max_personas` seats in total |
| `web` | checkbox | unchecked, only assigned from the panel |
| `activo` | checkbox | unchecked, the table isn't used |
| `foto` | text | photo manifest key; required if shared (shown on the site and in the email) |

Launch data: tables 1, 7 and 8 for 2; 6 for 3; 5 for 3 or 4; 2 for 4; no shared tables. With the 2-seat tables at `min_personas` = 2, a solo guest gets "escribinos por WhatsApp" until there is a shared table (or `min_personas` is lowered to 1). `max_personas_reserva` must match the largest web table.

### Config (edited by people and the panel)

Only these keys (AD-16); any other is ignored. Empty = default value. The panel's Ajustes edits every key except `panel_emails` and `carta_emails`, which stay spreadsheet-only; a key with no row gets one when saved. It warns (without blocking) if `max_personas_reserva` doesn't match the largest active web table and if `plato_destacado` is hidden in the menu.

| Key | Default | Purpose |
| --- | --- | --- |
| `max_personas_reserva` | 4 | larger parties → WhatsApp |
| `tolerancia_min` | 15 | minutes the table is held; shown on the ticket and in the email |
| `dias_reserva_max` | 30 | how many days ahead guests can book |
| `minutos_anticipacion_min` | 120 | minimum lead time: after that, "vení directo" |
| `mail_restaurante` | — | contact in the footer; reply-to for emails. If it isn't a plausible email, it's ignored |
| `whatsapp` | — | WhatsApp number; without a country code, Argentina is assumed. If it isn't a valid number, it's ignored. The panel stores it as `+54…` |
| `instagram` | — | username, `@username` or profile URL. The panel stores the bare username |
| `horario_atencion_es`, `_en`, `_fr`, `_de`, `_pt`, `_zh`, `_ru`, `_he` | — | footer text; empty = the Spanish one |
| `idiomas` | `es,en,fr` | the site's languages, comma-separated (`es,en,fr,de`). Spanish is always on, even if it isn't written; unknown codes are ignored (and logged). A language that is off isn't in the language switcher, hreflang, the sitemap or the JSON-LD, and its home (`/de`…) answers 404; bookings already made in it keep getting their emails and WhatsApp in that language. Edited from the panel (Ajustes → Datos del local → Idiomas de la web) |
| `plato_destacado` | — | Carta id for "El plato de la casa" |
| `panel_emails` | — | team emails for the panel (comma-separated) |
| `carta_emails` | — | emails that edit the menu from the panel (comma-separated; they also need to be in `panel_emails`). `PANEL_EMAILS_ADMIN` can always |

### Textos (edited from the panel)

The site's fixed texts that El Muro can change (AD-21, part 2): one row per text, created the first time it's saved from the panel. Empty cell = the text that comes with the site (`src/content/dictionaries.ts`), in that language.

| Column | Type | Notes |
| --- | --- | --- |
| `clave` | text | the text's key (`h.lede`, `m.title`…). Only the keys the panel lists count; any other row is ignored |
| `texto_es` … `texto_he` (one per language) | text | the text in each language; empty = the original one. `{n}` and `{tolerancia_min}` must stay as in the original; `{idiomas}` (the names of the enabled languages) may stay or go. `*between asterisks*` is italics only in the titles whose original already has asterisks, and they go in pairs |

Best edited from the panel: it checks the `{…}`, the length of each place, the italics and draft markers (`[brackets]`, "demo", "boceto", which would fail the next deploy). A text typed here by hand that breaks those rules is ignored by the site, which keeps showing the original. The tab is read on its own, so if it's missing or wrong the menu and bookings keep working.

### Reservas and Bloqueos (site only)

The template creates them with their columns and a warning protection. Nobody edits them by hand: the site writes with `RAW` (nothing is taken as a formula), finds each row by `id` and each column by its header, and never deletes rows (AD-13, AD-14).

- **Reservas**: `id, fecha, hora, personas, nombre, telefono, email, idioma, nota, mesa_id, compartida, forzada, llego_en, liberada_en, estado, origen, recordatorio_enviado, aviso_error, creado_en, actualizado_en`.
  - `estado`: `confirmada`, `cancelada` or `no_vino`. Cancelling from the email sets `cancelada` and frees the table.
  - `mesa_id`: the Mesas `id`. Never shown to the customer.
  - `aviso_error`: the email that didn't go out (`confirmacion`, `cancelacion`); the booking stays as is.
- **Bloqueos**: `id, desde, hasta, hora_desde, hora_hasta, motivo, estado, creado_por, creado_en`. Without times it closes whole days; `estado` `activo` or `anulado`.
