# Glossary

The product, the spreadsheet and the team speak Spanish; the code is written in English. Each Spanish term maps to one English term everywhere in the code.

## Domain terms

| Spanish (UI / sheet / team) | English (code) | Meaning |
| --- | --- | --- |
| reserva / Reservas | booking / `Booking` | A table booking; one row of the Reservas tab. |
| mesa / Mesas | table / `Table` | A physical table; one row of the Mesas tab. |
| mesa compartida | shared table (`shared`) | A table several parties can sit at. |
| forzada | forced | Booking placed by the team outside the normal table rules. |
| bloqueo / cierre / Bloqueos | closure / `Closure` | A closed range of days or hours; one row of the Bloqueos tab. |
| anular (un bloqueo) | revoke | Mark a closure as no longer active (`anulado` in the sheet). |
| carta / Carta | menu / `Menu` | The food menu; the Carta tab. |
| plato | dish / `Dish` | One menu item. |
| plato de la casa / destacado | signature dish / featured | The highlighted dish (`plato_destacado` in Config). |
| sección / Secciones | menu section / `MenuSection` | A group of dishes; the Secciones tab. |
| textos / Textos | site texts / `TextRow`, `TextOverrides` | The site's fixed texts edited from the panel; the Textos tab (`clave`, `texto_es`…). |
| horario / Horarios | schedule / `Schedule` | An arrival time offered on a weekday; the Horarios tab. |
| hora | time | A time of day, `HH:mm` in El Chaltén. |
| fecha | date | A date, `YYYY-MM-DD` in El Chaltén. |
| día de la semana | weekday | 1 = Monday … 7 = Sunday. |
| personas | party size (`partySize`) | Number of guests in a booking; min/max guests of a table. |
| cupo / ventana | availability | What can still be booked, per day and time, for a party size. |
| ventana de reserva | booking window | The range of dates the widget offers. |
| anticipación | lead time | Minimum minutes between now and a bookable time. |
| tolerancia | grace (period) | Minutes a table is held after the booking time. |
| llegaron / llegada | arrived / arrival | The party is at the table (`llego_en` in the sheet). |
| mesa liberada | released (table) | The party left; the table is free again (`liberada_en`). |
| no vino | no-show | Booking status `no_vino` in the sheet. |
| aviso | notice | A mail or WhatsApp message to the customer, or a panel alert. |
| recordatorio | reminder | Reminder message sent before the booking. |
| planilla | spreadsheet | The Google Sheets file that is the database. |
| hoja | sheet | One tab of the spreadsheet (also the bottom-sheet UI in the panel). |
| fila / columna / celda | row / column / cell | Spreadsheet structure. |
| encabezado | header | The first row of a tab, with the column names. |
| candado | lock | A write lock in Upstash: `lock:<env>:reservas` (bookings and closures), `lock:<env>:carta` (menu) and `lock:<env>:textos` (site texts). |
| presupuesto | budget | Time budget for a write under the lock. |
| panel | panel | The team's private app under `/panel`. |
| equipo | team | The restaurant staff using the panel. |
| tablero | board | The table × time grid on the panel's Today screen. |
| Hoy / Semana / Nueva / Avisos | Today / Week / New / Notices | The panel's four screens. |
| sesión | session | The panel login cookie. |
| idioma | locale (`Locale`) | `es`, `en`, `fr`, `de`, `pt`, `zh`, `ru` or `he` (AD-9). `LANG_TAG` is the page's tag (`pt-BR`, `zh-Hans`), `INTL_LOCALE` the one for Intl (`es-AR`). Config `idiomas` lists the enabled ones. |
| borrador | draft | Placeholder text or reference photo not ready for production. |
| guarda (de borradores) | draft guard | Build step that fails on drafts (`scripts/draft-guard.mjs`). |
| foto de referencia | reference photo | Stock photo used until the real shoot (`origin: "reference"`). |
| portada | hero | The first section of the home page. |
| un día | day | The "Un día" timeline section. |
| el lugar | place | The "El lugar" section. |
| la casa / manifiesto | house / manifesto | The "La casa" section. |
| encabezado / pie | header / footer | Site header and footer. |
| movimiento | motion | Scroll animations (GSAP + Lenis). |
| resultado / falla | result / fail | `Result<T, E>` and the `fail()` helper. |

## Kept in Spanish on purpose

These are data or public contracts, not code names, so they keep their spelling:

- Spreadsheet tab names (`Secciones`, `Carta`, `Horarios`, `Mesas`, `Config`, `Reservas`, `Bloqueos`, `Textos`), column headers (`nombre_es`, `mesa_id`, `llego_en`, …), Config keys (`plato_destacado`, `tolerancia_min`, …) and every value stored in the sheet (`confirmada`, `cancelada`, `no_vino`, `activo`, `anulado`, notice values `confirmacion` / `modificacion` / `cancelacion`).
- Photo keys (`cordero-asador`, `salon`, …), the `fotos/` folder and the generated image files.
- URL segments (`/reserva`, `/no-encontrada`, `/panel/entrar`, `/panel/semana`, `/panel/nueva`, `/panel/avisos`, `/panel/carta`, `/panel/textos`, `/panel/salir`), query parameters (`dia`, `vuelta`, `error=acceso`, `f`) and in-page anchors (`#dia`, `#carta`, `#lugar`, `#reservar`, `#cat-…`, `#lista`).
- Environment variables, cookie names, `localStorage` / `sessionStorage` keys and the stored panel view values (`tablero`, `lista`).
- The Upstash lock and rate-limit keys (`lock:<env>:reservas`, `lock:<env>:carta`, `lock:<env>:textos`, `limite:<env>:reservas:<ip>`).
- i18n dictionary keys (`d1.t`, `w.nombre`, `wa.p.cerrado`, …) and the placeholders inside the copy (`{dia}`, `{hora}`, `{nombre}`, …); the `e.*` keys follow the English error codes.
- Brand palette CSS variables (`--papel`, `--nogal`, `--durazno`, `--miel`, `--rosa`, `--lila`, `--ambar`), which have English aliases (`--paper`, `--ink`, `--dawn`, …).
- All user-facing copy.
