# Sesión 1 — 2026-12-09

> Para retomar en la próxima sesión: leer este archivo, `README.md` y la sección **"Lo que queda"** al final.

## Resumen

Se pasó de un repo solo con documentación a una app funcional con **M0 a M10 terminados** (11 de 12 módulos del plan). Todo está en la rama **`develop`** y pusheado. El gate completo pasa: typecheck + lint + **327 tests de Vitest** (58 shared, 68 client, 201 server) + **34 tests E2E** de Playwright en Desktop y Mobile.

**Falta M11**: Hub con resumen, PWA, auditoría de diseño y deploy (detalle al final).

## Cómo se trabajó

1. **Planificación** (skill de brainstorming): se leyeron `CLAUDE.md`, `intent.md` y `spec.md` y se armó el plan de 12 módulos verticales (cada uno con API + UI + tests, cerrado con gate y commit). Documento: `Documents/design/2026-12-09-implementation-modules-design.md`.
2. **Estrategia de ramas** acordada: `develop` → `production` → `main`.
3. **M0** se hizo con plan detallado (`Documents/plans/2026-12-09-m0-monorepo-base.md`) y revisión final de un revisor independiente. **Desde M1** se implementó directo desde el diseño, a pedido, para ahorrar consumo: TDD (test primero), gate y commit por módulo, sin revisor independiente.

## Decisiones acordadas con vos

- Rebanadas verticales por módulo.
- Refresh token en **cookie httpOnly**; client y API en el mismo dominio de Vercel.
- **Postgres en Docker** para desarrollo y tests (puerto 5433); Neon solo para producción.
- Express en Vercel como una función (`api/index.ts`).
- Trabajo en `develop`; `production` y `main` se actualizan al publicar.
- **Multimoneda solo con base ARS y solo USD.** El precio en pesos se calcula como impuestito.org: **cotización oficial + IVA 21 % + IIBB (configurable, default 2 %) + Ganancias 30 % solo si el resumen se paga en pesos**. El modo de pago es preferencia del perfil y se puede cambiar por movimiento. Quedó escrito en `spec.md` (CU-08 y tablas).

## Qué se construyó, módulo por módulo

| Módulo | Qué quedó funcionando |
| :--- | :--- |
| **M0 · Base** | Monorepo pnpm (`client`, `server`, `shared`), TypeScript estricto, ESLint, Prettier, Postgres en Docker (`hub_dev` y `hub_test`), Express con `GET /api/v1/health`, errores con formato estándar, helmet, CORS con allowlist, límite 100 kb, Vite + React + Tailwind, Vitest, Playwright Desktop/Mobile, `pnpm gate`. Revisión independiente: se corrigió el pool de Postgres (listener de errores y timeout de queries). |
| **M1 · Auth API** | Tablas `users`, `refresh_tokens`, `user_modules`, `expense_categories`. Registro con seeding atómico (11 categorías + 2 módulos en una transacción), login (mensaje y tiempo iguales exista o no el email), refresh con rotación y detección de reuso, logout, middleware `requireAuth`, rate limiting **guardado en Postgres** (tabla extra `rate_limits`) para respetar el backend stateless. |
| **M2 · Shell** | Router, sesión en memoria con refresh automático (un solo refresh aunque fallen varias requests juntas), login y registro (envía la zona horaria), sidebar fijo en Desktop y off-canvas en Mobile. |
| **M3 · Perfil y módulos** | `GET/PATCH /users/me`, activar/desactivar módulos, pantalla de perfil (nombre, moneda, zona horaria, tema claro/oscuro), pantalla de módulos; el sidebar y las rutas respetan los módulos activos. |
| **M4 · Google y avatar** | `POST /auth/google` (verifica el idToken contra las claves de Google, vincula cuentas por email, crea usuario nuevo con seeding), botón oficial de Google, subida de foto a Cloudinary (máx. 2 MB, tipo real detectado por bytes). Probado con servicios simulados; **sin credenciales reales todavía**. |
| **M5 · Categorías** | CRUD con archivado si tienen movimientos, catálogo de 40 íconos, pantalla con pestañas Gastos/Ingresos, selector de ícono y color. Se creó la tabla `transactions` acá. |
| **M6 · Movimientos** | CRUD en moneda base con montos `NUMERIC` exactos (nunca float), "hoy" según la zona horaria del usuario, filtros por mes/tipo/categoría, compositor inline, listado mensual. |
| **M7 + M7b · Multimoneda** | Cache de cotización en DB (TTL 60 min, fallback a la última si DolarApi falla, 503 si no hay nada). Tras tu aclaración: oficial + impuestos de tarjeta con desglose guardado en `exchange_rate_details`, preferencias `card_payment_mode` e `iibb_rate`, tasa manual opcional. Cálculo exacto (BigInt) en `shared`, reproduce tu ejemplo al centavo (USD 10 → $ 20.377,41). |
| **M8 · Reporte** | `GET /expenses/reports/monthly`: ingresos, gastos, balance y totales por categoría con porcentaje, calculados en SQL. Tarjetas de resumen y barras por categoría en la pantalla de Gastos. |
| **M9 · Hábitos API** | Tablas `habits` y `habit_logs`, rachas como función pura (diarios y semanales; el día en curso no corta la racha), CRUD, toggle que rechaza días futuros según la zona horaria del usuario. |
| **M10 · Hábitos UI** | Tarjetas con check de un toque, matriz de 7 días clickeable, rachas, alta/edición/archivado, días específicos. |

## Tests modificados (con justificación escrita antes)

La regla de `CLAUDE.md` dice que los tests no se tocan salvo cambio explícito de requerimiento documentado. Pasó en tres casos, y en cada uno la justificación se commiteó en el documento de diseño **antes** de cambiar el test:

1. **M2**: la página placeholder de M0 ("Utilities Hub" + "API: ok") dejó de existir; se reemplazaron sus tests por los del flujo de auth.
2. **M7**: el test de M6 que rechazaba monedas distintas de la base era una restricción temporal; se reemplazó por "moneda no soportada → 400".
3. **M7b**: tu aclaración sobre impuestos cambió el cálculo; se actualizaron los tests de M7 que fijaban el "dólar tarjeta", EUR con tasa manual y los montos derivados.

Además, a los datos de prueba de tests anteriores se les agregaron los campos nuevos del usuario y del movimiento. Ninguna aserción se relajó. Varios tests **recién escritos** (que nunca habían pasado) tenían errores propios y se corrigieron antes de darlos por válidos.

## Decisiones técnicas tomadas por el asistente

Están registradas con su motivo en el documento de diseño. Las principales:

- `pg` (node-postgres) en todos los entornos, con la URL *pooled* de Neon en producción (el driver HTTP de Neon no soporta las transacciones del registro).
- TypeScript 6.0 (no 7) porque `typescript-eslint` todavía no soporta 7.
- helmet 8.3 (la 9.0 se publicó el mismo día y la política de antigüedad mínima de pnpm la rechaza).
- `DELETE` de categorías y hábitos responde `{ id, result: 'deleted' | 'archived' }`.
- Los reportes suman solo movimientos registrados con la moneda base actual; los demás se informan aparte.
- Para hábitos, desmarcar borra el registro del día.
- TanStack Query para datos del servidor; `react-router` 8; íconos de Lucide.
- Monedas soportadas: ARS, USD, EUR (EUR solo como moneda base).

---

## Lo que queda

### M11 · Hub

- **Pantalla Resumen (`/`)**: hoy solo dice "Hola, {nombre}". Falta el resumen combinado de los módulos activos:
  - Gastos: balance del mes actual (ingresos, gastos, saldo) con acceso a "Nuevo movimiento".
  - Hábitos: hábitos de hoy con su check de un toque y racha.
  - Cada bloque se muestra solo si el módulo está activo.
- **Botón de acción rápida en Mobile** (pedido en `intent.md` §6): cargar un gasto o marcar un hábito en 1–2 toques desde cualquier pantalla.
- **E2E #5 completo**: navegación Resumen → Gastos → Hábitos → Módulos en Mobile sin overflow (la mayor parte ya está cubierta en `e2e/shell.spec.ts`).

### M11 · PWA

- `manifest.webmanifest` (nombre, colores, `display: standalone`, `start_url`).
- Íconos para Android (192 y 512, incluido *maskable*) y `apple-touch-icon` para iOS.
- Meta tags: `apple-mobile-web-app-capable`, `theme-color`, `apple-mobile-web-app-status-bar-style`.
- Decidir si se agrega un service worker (para instalar alcanza con el manifest; el service worker sirve para abrir sin conexión). Recomendación: plugin `vite-plugin-pwa` con caché solo de la app, nunca de la API.
- Probar la instalación en un celular real (Android e iOS).

### M11 · Diseño

- **Nadie revisó todavía lo visual.** Hay que recorrer la app en Desktop y Mobile, en claro y oscuro.
- Correr `/hallmark audit` sobre `client/` (está pendiente desde M2: se aplicaron solo las reglas mínimas de hallmark).

### M11 · Deploy (necesita tus cuentas)

1. **Neon**: crear el proyecto y obtener la URL *pooled*. Correr las migraciones contra producción (`DATABASE_URL=<neon> pnpm --filter server db:migrate`).
2. **Arreglar la función de Vercel** (bloqueante, detectado en la revisión de M0): `api/index.ts` y el server usan imports sin extensión y `@hub/shared` exporta `.ts`; `@vercel/node` no los resuelve. Solución: empaquetar la función con esbuild/tsup o pasar a `NodeNext` con extensiones `.js`. Validar con `vercel build` local.
3. **Pool de Postgres en serverless**: bajar `max` de 5 a 1–2.
4. **Vercel**: crear el proyecto conectado al repo, rama de producción `production`. Variables: `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ALLOWED_ORIGINS` (el dominio de Vercel), `NODE_ENV=production`, y opcionales `GOOGLE_CLIENT_ID`, `VITE_GOOGLE_CLIENT_ID`, `CLOUDINARY_URL`.
5. **Google OAuth**: crear el Client ID en Google Cloud y autorizar los orígenes (`http://localhost:5173` y el dominio de Vercel).
6. **Cloudinary**: crear la cuenta y copiar `CLOUDINARY_URL`.
7. Publicar: merge de `develop` en `production` y luego en `main`.

### Detalles menores pendientes (de la revisión de M0)

- Otros errores del parser de JSON (encoding no soportado, request abortada) responden 500 en vez de 4xx.
- El manejador de errores no verifica `res.headersSent`.
- La regla de `vercel.json` sirve `index.html` también para `/api` sin barra final.
- La ruta de prueba `/__echo` depende solo de `NODE_ENV === 'test'`.
- El `webServer` de los E2E no fija `NODE_ENV`.

### Otros

- **Revisión independiente de M1 a M10**: no se hizo, para ahorrar consumo. Conviene una pasada (por ejemplo con `/code-review`) antes del deploy, sobre todo en auth y dinero.
- Probar con credenciales reales: login con Google y subida de foto.
- Tu cambio en `.gitignore` (agrega `.claude`) sigue sin commitear. Ojo: también ignoraría `.claude/skills/`, que `CLAUDE.md` trata como parte del proyecto.
- `production` y `main` siguen en el commit de documentación inicial.
