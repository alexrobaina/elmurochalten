# Panel del equipo

`/panel` es donde el equipo de El Muro ve y maneja las reservas (AD-8): **Hoy** (tablero de mesas y lista del día), **Semana** (abrir y cerrar días), **Nueva** (reservas por teléfono o WhatsApp) y **Avisos**. Solo en español, pensado para el celular, con login de Google y una lista de mails. Sin librerías de auth ni base de sesiones: la sesión es una cookie firmada.

## En desarrollo

Con `DATA_SOURCE=local` y sin `GOOGLE_OAUTH_CLIENT_ID`, el login es **simulado**: "Entrar con Google" entra con `equipo@elmuro.local` (o con el mail que escribas, para probar el aviso de sin acceso). Solo existe si `DATA_SOURCE=local` y no está seteada ninguna de `VERCEL`, `NETLIFY` ni `CF_PAGES` (`isLocalDevMachine()` en `src/lib/env.ts`).

- Las reservas y los bloqueos viven en memoria y arrancan con ejemplos relativos a hoy (`src/adapters/local/samples.ts`): el servicio de la noche, una reserva en una mesa que no existe, un mail que falló, un día cerrado con una reserva, unas horas cerradas y un cierre de varios días. Se pierden al reiniciar el servidor.
- `PANEL_AHORA=18:20` (o un ISO) arranca el reloj del panel a esa hora de hoy y lo deja correr, para probar la tolerancia. Se ignora en cualquier host.
- Los mails salen a la terminal.

```bash
DATA_SOURCE=local PANEL_AHORA=18:20 npx next dev -p 3457
# http://localhost:3457/panel
```

## Producción y preview

Variables (validadas en `src/lib/env.ts`; con `DATA_SOURCE=sheets` las tres primeras son obligatorias):

| Variable | Qué es |
| --- | --- |
| `PANEL_SECRET` | 32 caracteres o más, al azar. Firma la cookie de sesión. Si cambia, todos tienen que volver a entrar. |
| `GOOGLE_OAUTH_CLIENT_ID` | Id del cliente OAuth de Google (abajo). |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Secreto de ese cliente. |
| `PANEL_EMAILS_ADMIN` | Mails de Lenga con acceso, separados por coma. Se suman a `panel_emails` de Config. |
| `NEXT_PUBLIC_SITE_URL` | El dominio. De acá sale el `redirect_uri` de Google, nunca del Host del pedido. |

Quién entra: los mails de `panel_emails` en la hoja Config (los edita El Muro, separados por coma) más `PANEL_EMAILS_ADMIN`, sin importar mayúsculas. La lista se revisa en cada pedido: sacar un mail de Config le corta el acceso en el próximo toque. Si Config no responde, el panel muestra la banda de error (no "sin acceso").

La sesión dura 30 días y se renueva sola cuando le quedan menos de 15 (en cualquier acción o en el refresco de cada minuto), así no se corta en pleno servicio. "Salir" la borra.

## Crear el cliente OAuth de Google (gratis)

Con la cuenta de Google de El Muro (AD-12), en <https://console.cloud.google.com>:

1. Crear un proyecto ("El Muro · Web") o usar el de la service account.
2. **APIs y servicios → Pantalla de consentimiento de OAuth** (Google Auth Platform → Branding / Audience):
   - Tipo de usuario: **Externo**.
   - Nombre de la app: "El Muro · Panel"; mail de asistencia y de contacto: el de El Muro.
   - Dominio autorizado: el dominio propio.
   - Scopes: solo `openid` y `.../auth/userinfo.email`. Con estos scopes **no hace falta la verificación de Google**.
3. **Credenciales → Crear credenciales → ID de cliente de OAuth → Aplicación web**:
   - Orígenes autorizados de JavaScript: `https://<dominio>` (y el dominio fijo de preview, si hay).
   - URI de redireccionamiento autorizados: `https://<dominio>/panel/auth/callback` y, para preview, `https://<dominio-de-preview>/panel/auth/callback`. Para probar el login real en desarrollo: `http://localhost:3457/panel/auth/callback` (con `NEXT_PUBLIC_SITE_URL=http://localhost:3457` y el cliente cargado, el login deja de ser simulado).
   - Copiar el id y el secreto a `GOOGLE_OAUTH_CLIENT_ID` y `GOOGLE_OAUTH_CLIENT_SECRET`.
4. Mientras la app está en modo **Testing**, solo entran los "usuarios de prueba" cargados en Audience (hasta 100). Para que entre cualquiera de la lista sin cargarlo ahí: **Audience → Publicar app**. Con `openid` y `email` se publica sin revisión.

Google solo acepta los redirect URI registrados: por eso el login funciona en producción y en un dominio de preview fijo, no en las URL de cada deploy.

## Cómo funciona

- **Login** (`src/app/(panel)/panel/auth/`): OIDC con código, `state` y PKCE (S256), con fetch directo a Google. `state`, el verifier y la ruta de vuelta van en una cookie temporal firmada (httpOnly, SameSite=Lax, 10 min) que se borra en el callback. La vuelta solo puede ser `/panel` o algo bajo `/panel/`. Del id_token se valida `aud`, `iss`, `exp` y `email_verified`.
- **Cookie de sesión**: HMAC-SHA256 con `PANEL_SECRET`; httpOnly, SameSite=Lax y, fuera de desarrollo, `Secure` con prefijo `__Host-`.
- **Escrituras** (`src/features/bookings/panel.ts`): todas bajo el mismo candado que la web (AD-3), con la misma lógica de cupo (`tables.ts`, AD-4), escribiendo solo las celdas que cambian y releyendo la celda `id` antes (AD-14). Abrir un día dentro de un cierre de varios días anula el bloqueo y crea los tramos en una sola escritura. Después de cada una, `updateTag` de `sheet:bookings` y `sheet:closures`: el widget de la web y el otro celular ven el cambio en su próxima carga (el panel se refresca cada 60 s y al volver a la pestaña).
- **Avisos al cliente**: "Nueva" siempre manda el mail de confirmación; Editar manda `modificacion` si cambian día, hora o personas; Cancelar manda `cancelacion`. Restaurar no manda mail (el toast ofrece el WhatsApp). Un mail que falla queda en Avisos con "Ya le avisé". WhatsApp nunca es automático: son links `wa.me` con el texto en el idioma de la reserva.
- **Lo que el panel no hace**: editar Mesas, Horarios o Config (se editan en la planilla); recordatorios y `/api/salud` (próxima entrega).
