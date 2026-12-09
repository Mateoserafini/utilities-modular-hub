# Diseño de implementación por módulos — Utilities Modular Hub v1

> **Estado:** Aprobado · 2026-12-09
> **Fuentes:** `Documents/intent.md`, `Documents/spec.md`, `CLAUDE.md`. Este documento no repite el modelo de datos ni la API: define **en qué orden y en qué piezas** se construyen.

## 1. Intención

Pasar de Fase 0 (solo documentación) a código, en **módulos chicos que entren en una sesión de trabajo** (el usuario tiene un límite de uso acotado). Cada módulo debe terminar en un estado estable: gate en verde + commit, de modo que cortar entre módulos nunca deje trabajo a medias.

- **Objetivo:** v1 completa (Core + Gastos + Hábitos + PWA + deploy en Vercel/Neon) construida en ~12 módulos verticales.
- **No-objetivos:** nada de la sección 5 de `intent.md` (Resend, IA, SaaS, app nativa). Cotización automática para monedas distintas de USD↔ARS.
- **Anti-objetivos:** módulos que dejen backend sin UI probada durante muchas sesiones; tests relajados para pasar el gate; un plan gigante escrito de una vez que consuma el límite antes de codear.

## 2. Enfoques considerados

| Enfoque | Trade-off | Decisión |
| :--- | :--- | :--- |
| **A. Rebanadas verticales** (API + UI + tests por funcionalidad) | Cada módulo es usable y pasa el gate completo con E2E; implica alternar client/server dentro del módulo. | **Elegido por el usuario.** |
| B. Por capas (todo backend → todo frontend) | Foco en un lado, pero sin E2E hasta el final: choca con el gate por fase. | Descartado. |
| C. Un módulo por fase del roadmap | Cada fase es demasiado grande para una sesión. | Descartado. |

## 3. Decisiones tomadas

**Acordadas con el usuario:**
- Rebanadas verticales (enfoque A).
- **Refresh token en cookie `httpOnly`** (`Secure` en prod, `SameSite=Lax`, `path=/api/v1/auth`). Client y API bajo el **mismo dominio** de Vercel.
- **Cotización automática solo USD↔ARS** (DolarApi, tipo `tarjeta`). Cualquier otro par exige cotización manual.
- Express desplegado en Vercel como función única (`api/index.ts` que exporta la app).
- **Postgres en Docker** para tests de integración y E2E (Docker 29 + Compose v5 verificados).

**Decisiones mías (corregibles):**
- **pnpm workspaces:** `client/`, `server/`, `shared/` (esquemas Zod y tipos compartidos de la API, catálogo de íconos, claves de módulos).
- **Dev local también contra Postgres en Docker**; Neon queda para producción (y previews si se quiere). Razón: dev rápido, gratis, reseteable.
- **Driver `drizzle-orm/node-postgres` (`pg`) en todos los entornos**, usando en producción el **connection string pooled de Neon**. Razón: el seeding de CU-01 necesita transacciones interactivas, que el driver HTTP de Neon no soporta. Cumple el "pooler" del spec; si querés el driver `@neondatabase/serverless` en modo WebSocket, se cambia solo en `config/db.ts`.
- **Access token** JWT de 15 min en memoria del client; **refresh** de 30 días con rotación y revocación en `refresh_tokens`.
- **Cotización:** TTL 60 min; ARS→USD = `1 / rate`; fallback al último valor cacheado (marcando `exchange_rate_source`) y, si no hay ninguno, se exige tasa manual.
- **Rachas semanales (`weekdays`):** solo cuentan los `target_days`; un día que no es objetivo no corta la racha.
- **E2E de Google OAuth:** el endpoint se prueba en integración con el verificador de Google mockeado; Playwright no hace login real con Google.
- **Plan detallado por módulo, justo a tiempo:** al arrancar cada módulo se escribe su plan (`superpowers:writing-plans`) en `Documents/plans/`, no todos juntos. Así cada sesión gasta el presupuesto en ese módulo.

## 4. Definición de "módulo terminado"

1. Typecheck (`tsc --noEmit`, strict) en `client/`, `server/` y `shared/`.
2. Lint (`eslint`).
3. Tests modulares (Vitest + Supertest contra Postgres en Docker).
4. Suite E2E completa de Playwright (Desktop 1440×900 y Mobile 390×844) — la existente hasta ese momento.
5. Commit Conventional Commits en inglés, sin atribución a Claude.
6. Si un test falla tras 3 intentos de corregir el código: frenar y avisar (regla de CLAUDE.md).

## 5. Módulos

Cada módulo indica qué deja funcionando y qué tests suma. Los números de CU y E2E refieren a `spec.md`.

### M0 — Base del monorepo y tooling
- pnpm workspace, `tsconfig` base strict, ESLint, Prettier.
- `server/`: Express mínimo con `GET /api/v1/health`, `config/env.ts` (Zod), `errorHandler` + `AppError`s, helmet, CORS por allowlist, `express.json({ limit: '100kb' })`.
- `api/index.ts` + `vercel.json` (rewrite `/api/*` a la función; resto al build de Vite).
- Drizzle + drizzle-kit configurado (sin tablas aún), `docker-compose.yml` con Postgres (dev y test en bases separadas).
- `client/`: Vite + React + TS + Tailwind, página placeholder.
- Vitest en server/client, Playwright con proyectos Desktop y Mobile y un smoke test.
- **Completar la sección "Comandos" de CLAUDE.md.**
- *Tests:* health endpoint, env inválido falla; E2E smoke carga la app.

### M1 — DB core + Auth por email (API)
- Esquemas y migración: `users`, `refresh_tokens`, `user_modules`, `expense_categories`.
- `register` (transacción: usuario + módulos + categorías sembradas), `login`, `refresh` (rotación), `logout`; cookies httpOnly; bcryptjs cost 12; rate limit en rutas de auth; middleware `authJwt`.
- *Tests:* todo lo de `auth` en spec §6.1 (CU-01, CU-02 email).
- *Decisiones de implementación:* tabla extra `rate_limits` (key, hits, reset_at) para que el rate limiting no dependa de memoria (backend stateless); límite por ruta (`register`, `login`, `refresh`) de `AUTH_RATE_LIMIT_MAX` (default 20) cada 15 min por IP. El refresh token es un JWT (con `jti`) del que se guarda solo el SHA-256; reusar uno ya rotado revoca todas las sesiones del usuario. Colores de las categorías sembradas: elección propia (`server/src/modules/expenses/default-categories.ts`).

### M2 — Shell del client + login/registro
- Router, `AuthProvider`, cliente HTTP con refresh automático (reintento único ante 401).
- Pantallas de login y registro (envía `timezone` del navegador).
- Shell: sidebar fijo en Desktop, off-canvas en Mobile (cierra con toque afuera y `Escape`), Hub vacío.
- *E2E:* #1 (sin el chequeo de categorías, que entra en M4) y la parte de sidebar de #5.
- *Cambio de requerimiento documentado:* la página placeholder de M0 (título "Utilities Hub" + indicador "API: ok") se elimina; `/` pasa a ser el Hub protegido. Por eso se reemplazan `client/src/app/__tests__/App.test.tsx` y el test E2E "la app carga y ve la API sana" por tests del flujo de auth. El health check sigue cubierto por `server/src/__tests__/health.test.ts`; el test E2E "sin overflow horizontal" se mantiene sin cambios.

### M3 — Perfil, preferencias y módulos activos
- `GET/PATCH /users/me`, `PATCH /users/me/modules/:moduleKey`.
- Pantalla de perfil (nombre, moneda base, timezone, tema claro/oscuro) y de "Gestionar módulos"; el sidebar refleja los módulos activos.
- *Tests:* `users` §6.1 (CU-03 sin avatar, CU-04).

### M4 — Google OAuth + avatar en Cloudinary
- `POST /auth/google` (verificación de `idToken`, vinculación por `google_id`/email, seeding si es nuevo) + botón en el client.
- `POST /users/me/avatar` (Cloudinary) + uploader en perfil.
- *Requiere del usuario:* Google Client ID y credenciales de Cloudinary en `.env`.
- *Tests:* integración con verificador de Google y Cloudinary mockeados.

### M5 — Categorías (API + UI)
- Catálogo oficial de íconos SVG en `shared/` (incluye los de las categorías sembradas).
- CRUD completo con archivado vs borrado físico (CU-05, CU-06, CU-07), protección IDOR.
- Pantalla de categorías con pestañas Gastos/Ingresos, selector de ícono y color.
- *E2E:* #2 y el chequeo de categorías sembradas de #1.
- *Decisiones de implementación:* la tabla `transactions` (spec §2.2 completa) se crea en M5 para que el borrado decida entre eliminar y archivar. `DELETE /expenses/categories/:id` responde `200 { data: { id, result: 'deleted' | 'archived' } }`. Una categoría archivada responde 404 a edición y borrado. Catálogo: 40 íconos de Lucide en `shared/src/categories.ts`; paleta sugerida de 12 colores, aunque la API acepta cualquier `#RRGGBB` (se guarda en minúsculas).

### M6 — Movimientos en moneda base
- Tabla `transactions` + migración; CRUD con filtros `month`, `type`, `categoryId`.
- Composer inline (`+ Nuevo movimiento`), listado del mes, edición y borrado. Descripción opcional (muestra la categoría si es `null`).
- *Tests:* precisión monetaria exacta (NUMERIC como string, sin floats), IDOR.

### M7 — Multimoneda y cotizaciones
- Tabla `exchange_rates_cache`; cliente DolarApi validado con Zod; TTL, fallback, tasa manual.
- `GET /exchange-rates`; snapshot al crear/editar movimientos; equivalente en vivo en el composer.
- *Tests:* `exchange-rates` §6.1 completo (CU-08 alternativos).
- *Cambio de requerimiento documentado:* M6 rechazaba (400) cualquier moneda distinta de la base como restricción temporal. M7 la levanta, así que el test de M6 "moneda distinta de la base → 400 hasta habilitar multimoneda" (`server/src/modules/expenses/__tests__/transactions.test.ts`) se reemplaza por "moneda no soportada → 400"; el comportamiento multimoneda se cubre en `transactions-fx.test.ts`.
- *Ajuste acordado con el usuario (M7b, 2026-12-09):* la multimoneda es solo para base ARS y solo USD (se elimina el caso ARS→USD, y con él la limitación de precisión). La tasa ya no es el "dólar tarjeta" de DolarApi sino el **oficial** + impuestos de tarjeta (IVA 21 %, IIBB configurable, Ganancias 30 % solo si el resumen se paga en pesos), con desglose guardado en `exchange_rate_details` (ver `spec.md` CU-08). Preferencias nuevas en `users`: `card_payment_mode` e `iibb_rate`; el modo de pago se puede cambiar por movimiento. Como el requerimiento cambió explícitamente, se actualizan los tests de M7 que fijaban `tarjeta`, EUR con tasa manual y los montos derivados.
- *Decisiones de implementación:* TTL 60 min. Fuente del snapshot: `same_currency`, `manual`, `dolarapi:oficial` o `dolarapi:oficial:stale` (API caída, se usó la cache vencida). Sin cache ni API → 503 `RATE_UNAVAILABLE` y la UI pide tasa manual. La tasa efectiva se calcula con aritmética decimal exacta (BigInt) en `shared`, así client y server muestran el mismo desglose.

### M8 — Balance, dashboard por categorías y reporte mensual
- `GET /expenses/reports/monthly` (SUM en SQL, porcentajes) y vista de reporte con selector de mes (default: mes actual en `users.timezone`).
- *E2E:* #3 completo.

### M9 — Hábitos (API)
- Tablas `habits` y `habit_logs`; CRUD; `toggle` con rechazo de fechas futuras según timezone.
- Cálculo de `currentStreak`/`bestStreak` como función pura testeada primero (diarios, semanales, borde de medianoche con timezone).
- *Tests:* `habits` §6.1 completo (CU-10, CU-11).

### M10 — Hábitos (UI)
- Listado con check-in táctil, matriz de 7 días, rachas, alta/edición/archivado.
- *E2E:* #4.

### M11 — Hub, PWA y deploy
- Hub con resumen de los módulos activos (balance del mes, hábitos de hoy).
- PWA: manifest, íconos, meta tags iOS/Android.
- Proyecto en Neon, migraciones en prod, variables en Vercel, deploy.
- **Antes del deploy:** la función `api/index.ts` usa imports sin extensión (válidos con `moduleResolution: Bundler`) y `@hub/shared` exporta `.ts`; `@vercel/node` no los resuelve en ESM. Empaquetar la función (esbuild/tsup) o pasar a `NodeNext` con extensiones `.js`, y validar con `vercel build`.
- Pool de `pg` en serverless: bajar `max` a 1–2 con la URL pooled de Neon.
- *E2E:* #5 completo; revisión con `/hallmark audit`.

## 6. Estrategia de ramas (acordada con el usuario)

- **`develop`:** toda la implementación se hace acá; cada módulo cerrado es uno o más commits en `develop`.
- **`production`:** recibe `develop` cuando se decide publicar (merge fast-forward). Es la rama que despliega Vercel a producción.
- **`main`:** clon de `production` para la cara pública del repo; puede llevar commits extra solo de documentación (README, descripción). Se actualiza mergeando `production`.
- Idealmente las tres apuntan al mismo contenido, salvo esos extras de `main`.
- Nunca se trabaja directo en `production` ni en `main`.

## 7. Lo que queda para quien construya

- Estructura interna de cada módulo según `spec.md` §1.2 y la skill `nodejs-backend-patterns`.
- Diseño visual: skill `hallmark` (el `DESIGN.md` anterior está borrado sin commitear; ver nota abajo).
- Librería de fechas/timezone, router del client, data fetching (TanStack Query es mi elección por defecto) y set de íconos: se definen en el plan de M0/M2/M5.

## 8. Notas

- `CLAUDE.md` y `skills-lock.json` están en `.gitignore`; es intencional según el archivo, se deja así.
