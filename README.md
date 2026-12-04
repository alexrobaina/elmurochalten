# El Muro · web

Sitio público de El Muro (fonda gourmet en El Chaltén) en español (`/`), inglés (`/en`) y francés (`/fr`), con la carta y la configuración leídas de Google Sheets. Hecho por Lenga Studio.

Arquitectura: `lenga-studio/_bmad-output/planning-artifacts/architecture/architecture-el-muro-2026-11-24/ARCHITECTURE-SPINE.md` (las decisiones AD-n se citan en el código). Diseño: el boceto aprobado en `lenga-studio/08-diseno/clientes/el-muro/boceto/`.

## Uso

Requiere Node 24.

```bash
npm install
cp .env.example .env.local   # DATA_SOURCE=local: datos de ejemplo, sin cuenta de Google
npm run dev                  # http://localhost:3000
```

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | servidor de desarrollo |
| `npm run build` | genera las fotos que falten, compila y corre la guarda de borradores |
| `npm run start` | sirve el build |
| `npm run lint` / `npm run typecheck` / `npm test` | ESLint, TypeScript y Vitest |
| `npm run images` | fotos de `fotos/` → AVIF + WebP en `public/img` y `src/content/images.generated.json` |
| `npm run peso` | control de peso de la portada (tope 2 MB, AD-17); correr después del build |
| `npm run planilla` | plantilla de la planilla (ver `docs/planilla.md`) |

## Estructura

```text
src/app/(es) (en)/en (fr)/fr   un layout raíz por idioma, page, not-found y no-encontrada
src/app/acciones.ts            server action del widget de reservas
src/app/(panel)/panel/         panel del equipo (layout raíz propio, login de Google, acciones); ver docs/panel.md
src/proxy.ts                   rutas desconocidas → página 404 del idioma
src/components/                una sección del boceto por archivo; Movimiento.tsx carga GSAP y Lenis tarde
src/features/{carta,config,reservas}/   dominio: tipos, puertos y servicios (sin SDK externos)
src/adapters/sheets/           Google Sheets (único que importa googleapis), parsers zod, caché con tags
src/adapters/local/            los mismos puertos con datos de ejemplo (carta real del PDF)
src/content/                   diccionario ES/EN/FR, manifiesto de fotos con origen, site.ts
src/lib/                       container, env, fechas, metadatos, JSON-LD
scripts/                       fotos, peso, guarda de borradores, plantilla de la planilla
fotos/                         originales de las fotos
```

## Datos

- `DATA_SOURCE=local` usa `src/adapters/local/planilla.json`, que tiene la forma de la planilla y pasa por los mismos parsers.
- `DATA_SOURCE=sheets` lee la planilla con una service account (`GOOGLE_*` en `.env.example`). Producción usa siempre `sheets` (lo valida `src/lib/env.ts`).
- Las lecturas se cachean con `'use cache: remote'` y los tags `hoja:carta`, `hoja:secciones`, `hoja:horarios` y `hoja:config` (600 s). Si Sheets falla se sigue sirviendo lo último cacheado; si no hay nada (primer build), la página sale sin carta y con aviso.

## Fotos y borradores (AD-11)

Cada foto está en `src/content/images.ts` con su origen (`el-muro`, `lenga` o `referencia`). Las de `referencia` (Unsplash) llevan la marca "Foto de referencia". Después de `next build`, `scripts/guarda-borradores.mjs` revisa las páginas generadas:

- en los deploys de Vercel (`VERCEL_ENV=production` o `preview`) o con `GUARDA_BORRADORES=estricta`, **falla** si quedan fotos de referencia (en las páginas o en el manifiesto, porque la planilla puede elegirlas después) o textos de borrador (`[…]`, "Demo", "boceto") y lista cuáles;
- `ALLOW_DRAFT=1` la deja pasar (para previews mientras no esté la sesión de fotos);
- en builds locales solo avisa.

Para revisarla sobre el último build: `GUARDA_BORRADORES=estricta node scripts/guarda-borradores.mjs`.

## Pendientes

- **Sesión de fotos real**: reemplazar las 16 fotos de referencia del manifiesto `src/content/images.ts` (platos, fuego, empanadas, cordero), con el mismo nombre en `fotos/` (`npm run images` regenera las variantes más viejas que su original) o con claves nuevas, y cambiar su origen. Hasta entonces el build de producción falla a propósito.
- **Texto del manifiesto** con Virginia: hoy es la propuesta del boceto, con la nota "[texto a escribir juntos]" (borrador).
- **Datos de Config**: WhatsApp, Instagram, mail, horario de atención y capacidad del salón. Sin WhatsApp cargado, los links de wa.me dejan elegir el chat.
- **Coordenadas** de `src/content/site.ts`: aproximadas, verificar.
- **Reservas** (spec propio): `crearReserva` con candado (Upstash), escritura en `Reservas`, mails (Resend), panel, recordatorios, límite de 5 intentos por IP y `/api/salud`. Hoy la server action valida y responde `servicio_no_disponible` con la reserva escrita para WhatsApp.
- **Cuentas y dominio** (AD-12): Google, Vercel Pro, Resend y Upstash a nombre de El Muro; dominio propio (`NEXT_PUBLIC_SITE_URL`).
- **Horario real para buscadores**: el JSON-LD no lleva `openingHoursSpecification` hasta tener el horario de El Muro (foodtruck, almuerzo y cena); los horarios de la hoja Horarios son solo de llegada a la cena.
- **Guarniciones y bebidas**: cargadas en la planilla pero ocultas hasta que El Muro decida.
- **Analítica y Search Console**: `NEXT_PUBLIC_GSC_VERIFICATION` ya está previsto en los metadatos.
- **Textos de privacidad** (Ley 25.326) antes de tomar reservas reales.
# elmurochalten
