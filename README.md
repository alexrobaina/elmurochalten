# El Muro · web

Public site for El Muro (a gourmet fonda in El Chaltén) in up to eight languages: Spanish (`/`), English (`/en`), French (`/fr`), German (`/de`), Portuguese (`/pt`), Chinese (`/zh`), Russian (`/ru`) and Hebrew (`/he`), switched on and off from the panel (es, en and fr by default), with the menu and configuration read from Google Sheets. Built by Lenga Studio.

Architecture: `lenga-studio/_bmad-output/planning-artifacts/architecture/architecture-el-muro-2026-11-24/ARCHITECTURE-SPINE.md` (the AD-n decisions are cited in the code). Design: the approved mockup in `lenga-studio/08-diseno/clientes/el-muro/boceto/`.

## Usage

Requires Node 24.

```bash
npm install
cp .env.example .env.local   # DATA_SOURCE=local: sample data, no Google account
npm run dev                  # http://localhost:3000
```

| Command | What it does |
| --- | --- |
| `npm run dev` | development server |
| `npm run build` | generates missing photos, builds and runs the draft guard |
| `npm run start` | serves the build |
| `npm run lint` / `npm run typecheck` / `npm test` | ESLint, TypeScript and Vitest |
| `npm run images` | photos in `fotos/` → AVIF + WebP in `public/img` and `src/content/images.generated.json` |
| `npm run weight` | home page weight check (2 MB cap, AD-17) of the homes enabled in the last build; run after the build |
| `npm run weight:all` | builds with the sample data and the eight languages on, then measures every home (rebuild before deploying) |
| `npm run sheet-template` | spreadsheet template (see `docs/spreadsheet.md`) |

## Structure

```text
src/app/(es) (en)/en … (he)/he one root layout per locale (src/components/LocalePages.tsx), page, not-found and no-encontrada
src/app/actions.ts            server action for the booking widget
src/app/(panel)/panel/         team panel (its own root layout, Google login, actions); see docs/panel.md
src/proxy.ts                   unknown routes → the locale's 404 page
src/components/                one mockup section per file; Motion.tsx loads GSAP and Lenis late
src/features/{menu,texts,content,translate,config,bookings,notices,panel}/   domain: types, ports and services (no external SDKs)
src/adapters/sheets/           Google Sheets (the only one importing googleapis), zod parsers, tagged cache
src/adapters/local/            the same ports with sample data (real menu from the PDF)
src/adapters/translate/        panel translation with Claude (the only one importing @anthropic-ai/sdk) and a local fake
src/content/                   dictionary (es/en/fr; the other locales in translations/), the texts editable from the panel, photo manifest with origin, site.ts
src/lib/                       container, env, dates, metadata, JSON-LD
scripts/                       photos, weight, draft guard, spreadsheet template
fotos/                         original photos
```

## Data

- `DATA_SOURCE=local` uses `src/adapters/local/spreadsheet.json`, which has the spreadsheet's shape and goes through the same parsers.
- `DATA_SOURCE=sheets` reads the spreadsheet with a service account (`GOOGLE_*` in `.env.example`). Production always uses `sheets` (enforced by `src/lib/env.ts`).
- Reads are cached with `'use cache: remote'` and the tags `sheet:menu`, `sheet:sections`, `sheet:schedules` and `sheet:config` (600 s). If Sheets fails, the last cached data keeps being served; if there is none (first build), the page renders without the menu and with a notice.
- The site texts edited from the panel (the `Textos` tab, AD-21) are read on their own with the tag `sheet:texts` (600 s), never in the batch of public tabs: if the tab is missing or Sheets fails, the page shows the code texts (`src/content/dictionaries.ts`). Saving from the panel expires `sheet:texts`.

## Photos and drafts (AD-11)

Each photo is in `src/content/images.ts` with its origin (`el-muro`, `lenga` or `reference`). The `reference` ones (Unsplash) carry the "Foto de referencia" mark. After `next build`, `scripts/draft-guard.mjs` checks the generated pages:

- on Vercel deploys (`VERCEL_ENV=production` or `preview`) or with `GUARDA_BORRADORES=estricta`, it **fails** if reference photos (in the pages or in the manifest, since the spreadsheet can pick them later) or draft texts (`[…]`, "Demo", "boceto") remain, and lists them;
- `ALLOW_DRAFT=1` lets it pass (for previews until the photo shoot happens);
- in local builds it only warns.

To check the last build: `GUARDA_BORRADORES=estricta node scripts/draft-guard.mjs`.

## To do

- **Real photo shoot**: replace the 16 reference photos in the `src/content/images.ts` manifest (dishes, fire, empanadas, lamb), either with the same name in `fotos/` (`npm run images` regenerates variants older than their original) or with new keys, and change their origin. Until then the production build fails on purpose.
- **Manifesto text** with Virginia: today it is the mockup's proposal, with the note "[texto a escribir juntos]" (draft).
- **Config data**: WhatsApp, Instagram, email, opening hours and dining room capacity. With no WhatsApp set, the wa.me links let the guest pick the chat.
- **Coordinates** in `src/content/site.ts`: approximate, to verify.
- **Bookings** (own spec): `createBooking` with a lock (Upstash), writing to `Reservas`, emails (Resend), panel, reminders, a 5-attempt limit per IP and `/api/salud`. Today the server action validates and replies `service_unavailable` with the booking written out for WhatsApp.
- **Accounts and domain** (AD-12): Google, Vercel Pro, Resend and Upstash in El Muro's name; own domain (`NEXT_PUBLIC_SITE_URL`).
- **Real hours for search engines**: the JSON-LD has no `openingHoursSpecification` until El Muro's hours are known (food truck, lunch and dinner); the times in the Horarios tab are only dinner arrival times.
- **Sides and drinks**: loaded in the spreadsheet but hidden until El Muro decides.
- **Analytics and Search Console**: `NEXT_PUBLIC_GSC_VERIFICATION` is already wired into the metadata.
- **Privacy texts** (Law 25.326) before taking real bookings.
# elmurochalten
