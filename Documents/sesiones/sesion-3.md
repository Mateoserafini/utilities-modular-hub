# Sesión 3 — 2026-12-11

> Para retomar en la próxima sesión: leer este archivo (sobre todo **"Lo que queda"**) y el [`README.md`](../../README.md), que ya explica cómo se publica. Los pendientes de auth y de la auditoría siguen en [`../plans/2026-12-10-pendientes-post-sesion-2.md`](../plans/2026-12-10-pendientes-post-sesion-2.md) §2 y §4.

## Resumen

**La app quedó publicada y en uso diario** en **https://modular-hub.matuserafini.com**: Vercel para el frontend y la API, y Neon para la base de datos. Se resolvió el bloqueante de la función de Vercel, que venía desde la sesión 1. También se actualizaron todas las dependencias, Node incluido, y se probó la PWA en un iPhone real.

Las tres ramas (`develop`, `production`, `main`) quedaron iguales y pusheadas. Cada push a `production` se despliega solo.

Gate en local: typecheck y lint pasan. Tests unitarios: shared 75, client 116, server 259. E2E: 54/54 (Desktop + Mobile). `pnpm build:vercel` también pasa.

## Qué se hizo

| Commit | Qué cambió |
| :--- | :--- |
| `8186e77` build | La API se empaqueta con **esbuild** en un solo archivo ESM y se publica con la *Build Output API* de Vercel. Se agregaron `scripts/build-vercel.mjs` y `server/src/vercel.ts`, y se borró `api/index.ts`. Se resolvió así el problema de imports sin extensión y de `@hub/shared` en `.ts`. |
| `36ed49c` build | Vercel instala con `NODE_ENV=development`. Con `NODE_ENV=production`, pnpm salteaba las devDependencies y el build fallaba. |
| `e17c079` build | **Node 26 LTS** (`engines` 26.x, runtime `nodejs26.x`), pnpm 12.29 y dependencias al día: helmet 9, express-rate-limit 8.7, react-router 8.5, jsdom 31, @types/node 26, entre otras. TypeScript queda en 6.0 a propósito, porque typescript-eslint todavía no soporta TS 7. |
| (este cierre) docs | README con "Probala online" y "Cómo se publica", spec con el dominio de producción, regla de despliegue en `CLAUDE.md` y esta sesión. |

### Infraestructura

- **Neon:** proyecto `utilities-modular-hub` (Postgres 17, `aws-sa-east-1`, base `hub`).
  - Rama `production`, usada por la app con la URL *pooled*.
  - Rama `preview`, para los deploys de preview.
  - Las 5 migraciones se aplicaron con la URL directa.
  - Al final de la sesión se **vació** la base de las dos ramas, a pedido, para empezar el uso real. Se conservaron las tablas y el registro de migraciones.
- **Vercel:** proyecto `utilities-modular-hub`, conectado a GitHub.
  - Región de la función: `gru1` (São Paulo).
  - *Production branch*: `production`.
  - *Ignored Build Step*: solo construye `production`.
  - *Deployment Protection* estándar: las URLs de cada deploy piden login de Vercel, pero el dominio público no.
- **Dominio:** compraste `matuserafini.com` y apuntaste el subdominio `modular-hub.matuserafini.com` al proyecto. El dominio `utilities-modular-hub.vercel.app` ya no está asignado. `CORS_ALLOWED_ORIGINS` se actualizó al subdominio nuevo.
- **Variables cargadas por vos:** `GOOGLE_CLIENT_ID`, `VITE_GOOGLE_CLIENT_ID` y `CLOUDINARY_URL`.
- **Variables cargadas por el asistente:** las demás (base de datos, secretos JWT generados al azar, CORS, `NODE_ENV`, rate limit).

### Pruebas en producción

- Health de la API con la base arriba.
- Registro y login con email.
- Subida de avatar a Cloudinary.
- Runtime Node 26.
- **Probado por vos en iPhone:**
  - login desde Safari;
  - instalada como app, la sesión se conserva al cerrarla y abrirla;
  - cerrar sesión y volver a entrar funciona;
  - **login con Google desde el teléfono funciona**.

## Registro de decisiones

### Decisiones que tomaste vos

1. Desplegar en **Vercel + Neon**, con todo lo publicado basado en la rama `production`.
2. Por ahora las tres ramas son **clones de `develop`**.
3. Actualizar **todas** las dependencias, Node 26 incluido.
4. Vaciar la base de producción para empezar el uso diario.
5. **Dominio propio:** `modular-hub.matuserafini.com`.

### Decisiones que tomé yo (el asistente)

- **Empaquetar con esbuild + Build Output API** en lugar de pasar todo el server a `NodeNext` con extensiones `.js`. Es un cambio mucho más chico y no toca el código de la app.
- **Ignored Build Step:** `develop` y `main` no despliegan, para no gastar builds ni crear previews con la base de preview sin querer.
- **TypeScript 6.0 en vez de 7:** el lint dejaría de funcionar con TS 7.
- **Rollback de emergencia:** se hizo cuando la variable pública del cliente de Google tenía cargado el *client secret* (ver "Incidentes").

## Incidentes de la sesión

- **`CLOUDINARY_URL` mal cargada:** tenía el prefijo `CLOUDINARY_URL=` o comillas. El SDK de Cloudinary lee la variable al importarse y, si es inválida, **tira abajo toda la API** (500 en todo), no solo la subida de fotos. Se corrigió el valor. El código sigue igual (ver pendientes).
- **Client secret de Google en `VITE_GOOGLE_CLIENT_ID`:** las variables `VITE_*` terminan en el JS público, así que el secreto quedó expuesto. Se hizo rollback, reseteaste el secreto en Google Cloud y se cargó el Client ID correcto. Se verificó el bundle final: no contiene `GOCSPX`.
- **"OAuth client was not found" (401 invalid_client):** el Client ID era el correcto. Se resolvió del lado de Google Cloud: tiempo de propagación y configuración de la pantalla de consentimiento. El flujo de Google (popup con ID token) **no usa redirect URIs**; solo hacen falta los orígenes JavaScript autorizados.
- **Secretos visibles en la conversación:** la contraseña de Neon y los secretos JWT aparecieron en el transcript de la sesión. Si querés máxima prolijidad, rotalos (ver pendientes).

## Lo que queda

### Próximo: mailer con Resend (verificación de email)

Ahora hay dominio propio, que era la condición de `intent.md` §5 para activar Resend. Objetivo: **no aceptar cualquier email** en el registro con contraseña.

1. **Resend:** crear la cuenta, verificar el dominio `matuserafini.com` (registros DNS SPF/DKIM) y elegir un remitente, por ejemplo `no-reply@matuserafini.com`. Cargar `RESEND_API_KEY` en Vercel y validarla con Zod en `env.ts`.
2. **Diseño:**
   - Usar la columna `users.email_verified`, que ya existe.
   - Token de verificación de un solo uso, con vencimiento, guardado hasheado (tabla nueva).
   - Endpoints para verificar y reenviar el mail (con rate limit).
   - Definir qué puede hacer un usuario sin verificar: nada, o solo ver la pantalla de "revisá tu correo".
   - Los usuarios de Google ya llegan verificados (`email_verified` de Google).
   - Backend stateless: el envío se hace dentro de la request, sin colas ni cron.
3. **Antes de implementar:** actualizar `spec.md`, con el caso de uso nuevo y la regla de acceso para cuentas sin verificar. Seguir con TDD, gate y review, porque toca auth.
4. **Después:** recuperación de contraseña con el mismo mailer.

### Otros pendientes

- **Que una `CLOUDINARY_URL` inválida no tire abajo toda la API:** validarla antes de importar el SDK, o cargar el SDK solo al subir un avatar.
- **Rotar secretos expuestos en la conversación** (opcional):
  - contraseña del rol `hub_owner` en Neon → actualizar `DATABASE_URL` en Vercel;
  - `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET` → cierra todas las sesiones abiertas.
- **Google Cloud:** sacar de los orígenes autorizados el dominio viejo `utilities-modular-hub.vercel.app`, que ya no se usa. Dejar `http://localhost:5173` para desarrollo.
- **Cloudinary:** queda la foto de la cuenta de prueba que se usó antes de vaciar la base. Se puede borrar desde Media Library.
- **Migraciones en producción:** hoy se aplican a mano. Más adelante se puede automatizar como paso previo al deploy.
- **Dependencias deprecadas transitivas:** `@esbuild-kit/*`, que viene de drizzle-kit, y `glob@11`, que viene de devDeps del client. Sus paquetes padre ya están en la última versión; se resuelve cuando ellos actualicen.
- **Siguen abiertos de la sesión 2:** R3-001 y R4-001 (auth, prioridad media), los hallazgos bajos de la auditoría y la preparación para la app nativa. Ver el plan de pendientes §2 y §4.
