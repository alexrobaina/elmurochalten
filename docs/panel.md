# Team panel

`/panel` is where the El Muro team sees and manages bookings (AD-8): **Hoy** (Today: table board and the day's list), **Semana** (Week: open and close days), **Nueva** (New: phone or WhatsApp bookings) and **Avisos** (Notices). Whoever is in `carta_emails` also gets **Carta** (Menu: sections, dishes and their photos, AD-21) and **Textos** (the site's fixed texts in ES/EN/FR, AD-21 part 2). Spanish only, built for phones, with Google login and an email allowlist. No auth libraries or session store: the session is a signed cookie.

## In development

With `DATA_SOURCE=local` and no `GOOGLE_OAUTH_CLIENT_ID`, login is **simulated**: "Entrar con Google" signs in as `equipo@elmuro.local` (or with the email you type, to test the no-access notice). It only exists if `DATA_SOURCE=local` and none of `VERCEL`, `NETLIFY` or `CF_PAGES` is set (`isLocalDevMachine()` in `src/lib/env.ts`).

- Bookings and closures live in memory and start with samples relative to today (`src/adapters/local/samples.ts`): the evening service, a booking on a table that doesn't exist, a failed email, a closed day with a booking, some closed hours and a multi-day closure. They are lost when the server restarts.
- `PANEL_AHORA=18:20` (or an ISO timestamp) starts the panel clock at that time today and lets it run, to test the grace period. Ignored on any host.
- Emails are printed to the terminal.
- The menu (Secciones and Carta) is also an in-memory copy of `src/adapters/local/spreadsheet.json`: edits from Carta show on `/`, `/en` and `/fr` on reload and are lost on restart. Uploaded photos go to `public/uploads-local/` (ignored by git); only `next dev` serves them (`next start` only serves what `public/` had at build time). The simulated login (`equipo@elmuro.local`) can edit the menu; any other typed email can't unless it is in `carta_emails`.
- The Textos tab starts empty (header only), in memory: the site shows the code texts until something is saved from Textos, and edits are lost on restart.

```bash
DATA_SOURCE=local PANEL_AHORA=18:20 npx next dev -p 3457
# http://localhost:3457/panel
```

## Production and preview

Variables (validated in `src/lib/env.ts`; with `DATA_SOURCE=sheets` the first three are required):

| Variable | What it is |
| --- | --- |
| `PANEL_SECRET` | 32 characters or more, random. Signs the session cookie. If it changes, everyone has to sign in again. |
| `GOOGLE_OAUTH_CLIENT_ID` | Google OAuth client id (below). |
| `GOOGLE_OAUTH_CLIENT_SECRET` | That client's secret. |
| `PANEL_EMAILS_ADMIN` | Lenga emails with access, comma-separated. Added to `panel_emails` from Config. |
| `NEXT_PUBLIC_SITE_URL` | The domain. Google's `redirect_uri` comes from here, never from the request's Host. |
| `BLOB_READ_WRITE_TOKEN` | Optional. Vercel Blob store for the dish photos uploaded from Carta (Vercel → Storage → create a Blob store and connect it to the project, which sets this variable for production and preview). Without it, Carta edits texts and the photo buttons are replaced by a notice. Production and preview can share the store: paths carry a unique id. |

Who gets in: the emails in `panel_emails` in the Config tab (edited by El Muro, comma-separated) plus `PANEL_EMAILS_ADMIN`, case-insensitive. The list is checked on every request: removing an email from Config cuts its access on the next tap. If Config doesn't respond, the panel shows the error band (not "no access").

Who edits the menu: the emails in `carta_emails` (Config, comma-separated) plus `PANEL_EMAILS_ADMIN`, checked on every request too. They also need to be in `panel_emails` to get into the panel. The rest of the team doesn't see the Carta tab; `/panel/carta` tells them they have no access to the menu and the menu actions answer `no_access` without writing. The site texts (Textos) use the same permission: same tab rule, same notice on `/panel/textos`, same `no_access`.

The session lasts 30 days and renews itself when fewer than 15 remain (on any action or on the per-minute refresh), so it never expires mid-service. "Salir" deletes it.

## Create the Google OAuth client (free)

With El Muro's Google account (AD-12), at <https://console.cloud.google.com>:

1. Create a project ("El Muro · Web") or use the service account's one.
2. **APIs & Services → OAuth consent screen** (Google Auth Platform → Branding / Audience):
   - User type: **External**.
   - App name: "El Muro · Panel"; support and contact email: El Muro's.
   - Authorized domain: the own domain.
   - Scopes: only `openid` and `.../auth/userinfo.email`. With these scopes **Google verification is not needed**.
3. **Credentials → Create credentials → OAuth client ID → Web application**:
   - Authorized JavaScript origins: `https://<domain>` (and the fixed preview domain, if any).
   - Authorized redirect URIs: `https://<domain>/panel/auth/callback` and, for preview, `https://<preview-domain>/panel/auth/callback`. To test the real login in development: `http://localhost:3457/panel/auth/callback` (with `NEXT_PUBLIC_SITE_URL=http://localhost:3457` and the client set, login stops being simulated).
   - Copy the id and secret into `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`.
4. While the app is in **Testing** mode, only the "test users" added in Audience (up to 100) can sign in. To let anyone on the list in without adding them there: **Audience → Publish app**. With `openid` and `email` it is published without review.

Google only accepts registered redirect URIs: that's why login works in production and on a fixed preview domain, not on each deploy's URL.

## How it works

- **Login** (`src/app/(panel)/panel/auth/`): OIDC code flow with `state` and PKCE (S256), using plain fetch to Google. `state`, the verifier and the return path go in a short-lived signed cookie (httpOnly, SameSite=Lax, 10 min) that is deleted in the callback. The return path can only be `/panel` or something under `/panel/`. From the id_token, `aud`, `iss`, `exp` and `email_verified` are validated.
- **Session cookie**: HMAC-SHA256 with `PANEL_SECRET`; httpOnly, SameSite=Lax and, outside development, `Secure` with the `__Host-` prefix.
- **Writes** (`src/features/bookings/panel.ts`): all under the same lock as the site (AD-3), with the same availability logic (`tables.ts`, AD-4), writing only the cells that change and re-reading the `id` cell first (AD-14). Opening a day inside a multi-day closure revokes the closure and creates the remaining ranges in a single write. After each one, `updateTag` of `sheet:bookings` and `sheet:closures`: the site widget and the other phone see the change on their next load (the panel refreshes every 60 s and when returning to the tab).
- **Customer notices**: "Nueva" always sends the confirmation email; Edit sends `modificacion` if the day, time or party size changes; Cancel sends `cancelacion`. Restore sends no email (the toast offers WhatsApp). A failed email stays in Avisos with "Ya le avisé". WhatsApp is never automatic: they are `wa.me` links with the text in the booking's language.
- **Carta** (`src/features/menu/editor.ts`, AD-21): create, edit, reorder (up/down swaps `orden` with the neighbour), hide and delete sections and dishes in ES/EN/FR, and upload a photo per dish. Writes take their own lock, `lock:<env>:carta`, read Secciones and Carta uncached inside it, find the row by `id` (re-reading the cell; if someone moved rows, the id column is read again) and write only the cells that change, as RAW and with `safeCell`. A new item's `id` is the slug of `nombre_es` (`goulash-de-cordero-2` if taken) and never changes. A section with dishes (hidden ones included) can't be deleted. After each save, `updateTag` of `sheet:menu` and `sheet:sections`: the site shows it within seconds, not 10 minutes. The form is generic, built from `src/features/content/schema.ts` (field types `text`, `longtext`, `integer`, `checkbox`, `select`, `photo`), which also produces the zod validation.
- **Dish photos**: the browser shrinks them (longest side ≤ 2000 px, JPEG) before sending; the server checks them with sharp (JPEG, PNG or WebP, under 4 MB) and uploads 480/800/1200/1600 px in AVIF and WebP to Vercel Blob as `carta/<dish-id>/<ulid>-<width>.<format>`. `Carta.foto` stores the 1200 WebP URL (only the panel's upload sets it: through the form `foto` can only be cleared or set to a manifest key); the site derives the others and shows them with the same `<picture>` as the manifest photos (no Vercel image optimization). If Blob fails the spreadsheet isn't touched; replacing or removing an uploaded photo deletes the old one from Blob, unless another dish still points to it. What the site accepts as an uploaded photo is a Vercel Blob public URL (`https://<store>.public.blob.vercel-storage.com/…`, any store) with our path layout, `carta/<dish-id>/<ulid>-1200.webp`; the store itself isn't checked. A `foto` that is neither a manifest key nor such a URL is ignored by the site and logged.
- **Textos** (`src/features/texts/`, AD-21 part 2): the site texts seen on the page, by block in page order (cover, the house, a day, menu titles and notes, the place and its captions, the numbers, where we are, bookings `r.*` and footer; about 60 texts in 9 blocks). The list of what is editable lives in `src/content/editable-texts.ts` (`TEXT_GROUPS`); the booking form, confirmation, WhatsApp and mail templates, accessibility and SEO texts stay in code only. Each text is saved in the `Textos` tab (`clave | texto_es | texto_en | texto_fr`), which overrides `src/content/dictionaries.ts` per locale: the sheet's text in the requested locale, else the code text in that locale (empty = the code text). The form is the same generic `EntityForm` with one localized field; the empty fields show the code text as placeholder and "Partir del texto original" copies it in to edit from there. The `{placeholders}` of a text (`{n}`, `{tolerancia_min}`) must be exactly the code text's ("Tiene que incluir {n}"). Each place has its own maximum (600 by default; labels, the cover title lines, the button and the round badge much less, `max` in `editable-texts.ts`). `*italics*` only where the site renders them (the titles whose code text already has asterisks: a day, the menu, the place, where we are, bookings), and in pairs; anywhere else asterisks are rejected because the site would print them. Draft markers (`[brackets]`, "demo", "boceto", the draft guard's rule) are rejected: they would fail the next production build. The site drops a hand-typed cell that breaks any of these. A text with Spanish but no EN/FR shows "revisá EN y FR" in the list; when a save changes Spanish and not the other languages, the toast says which ones to review. Writes take their own lock, `lock:<env>:textos`, read Textos uncached inside it, find the row by `clave` (re-reading the cell) or append it, and write only the columns changed against what the form opened with, RAW + `safeCell`. After each save, `updateTag` of `sheet:texts`: the site shows it in the three locales within seconds. Textos is read on its own (`readTextSheet`, never in the public `batchGet`): if the tab is missing or Sheets fails, the site shows the code texts and the menu and bookings are unaffected; the panel says "falta migrar la planilla" and saves nothing.
- **What the panel doesn't do**: edit Mesas, Horarios or Config (edited in the spreadsheet); machine translation of the texts (next part); reminders and `/api/salud` (next delivery).
