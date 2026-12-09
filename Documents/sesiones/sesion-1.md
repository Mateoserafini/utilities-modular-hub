# Sesión 1 — 2026-12-09

> Para retomar en la próxima sesión: leer este archivo, `README.md` y la sección **"Lo que queda"** al final.

## Resumen

Se pasó de un repo solo con documentación a una app funcional con **M0 a M10 terminados** (11 de 12 módulos del plan). Todo está en la rama **`develop`** y pusheado. El gate completo pasa: typecheck + lint + **327 tests de Vitest** (58 shared, 68 client, 201 server) + **34 tests E2E** de Playwright en Desktop y Mobile.

**Falta M11**: Hub con resumen, PWA, auditoría de diseño y deploy (detalle al final).

## Cómo se trabajó

1. **Planificación** (skill de brainstorming): se leyeron `CLAUDE.md`, `intent.md` y `spec.md` y se armó el plan de 12 módulos verticales (cada uno con API + UI + tests, cerrado con gate y commit). Documento: `Documents/design/2026-12-09-implementation-modules-design.md`.
2. **Estrategia de ramas** acordada: `develop` → `production` → `main`.
3. **M0** se hizo con plan detallado (`Documents/plans/2026-12-09-m0-monorepo-base.md`) y revisión final de un revisor independiente. **Desde M1** se implementó directo desde el diseño, a pedido, para ahorrar consumo: TDD (test primero), gate y commit por módulo, sin revisor independiente.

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

## Registro de decisiones

### Decisiones que tomaste vos

| # | Decisión | Contexto |
| :--- | :--- | :--- |
| 1 | Planificar con la skill de brainstorming y dividir la implementación en **módulos chicos**, por el límite de uso. | Inicio de la sesión. |
| 2 | Enfoque **A: rebanadas verticales** (cada módulo con API + UI + tests). | Entre A (vertical), B (por capas) y C (una fase por módulo). |
| 3 | **Postgres en Docker** para desarrollo y tests (ya tenías Docker y Postgres instalados). | Pregunta sobre la base de tests. |
| 4 | **Refresh token en cookie httpOnly**. | Propuesta aceptada. |
| 5 | Cotización automática **solo para pesos argentinos**. | Propuesta aceptada. |
| 6 | Express adaptado a **una función de Vercel** (`api/index.ts`), "a mi manera". | Propuesta aceptada. |
| 7 | Estrategia de ramas **`develop` → `production` → `main`** (main como copia de production con más descripción). | Pedido tuyo después de aprobar el diseño. |
| 8 | Commitear la documentación como "M0 aprobado" y **pushear las tres ramas**. | Pedido tuyo. |
| 9 | Ejecutar M0 **nativo en esta sesión** (no con subagentes). | Elección entre nativo y subagentes. |
| 10 | **Desde M1, sin plan detallado**: implementar directo desde el diseño. | Pedido tuyo para ahorrar espacio. |
| 11 | Seguir con M4 (Google y Cloudinary) aunque no hubiera credenciales todavía. | Pregunta sobre saltar a M5. |
| 12 | **Multimoneda solo con base ARS**: cada usuario elige su moneda base y solo con pesos puede cargar además en dólares. | Aclaración tuya con la captura de impuestito. |
| 13 | **Calcular el precio en pesos como impuestito.org**: oficial + IVA + IIBB + Ganancias según el pago. | Misma aclaración. |
| 14 | El modo de pago del resumen es **preferencia del perfil, cambiable en cada movimiento**. | Propuesta aceptada ("dale, perfecto"). |
| 15 | **Actualizar `spec.md`** con ese cálculo antes de seguir. | Pedido tuyo. |
| 16 | No quitar nada de la estructura de carpetas; explicarla en un README y dejar este registro de sesión. | Pedido tuyo al cierre. |

### Decisiones que tomé yo (el asistente)

Cada una se puede cambiar; el motivo está al lado.

**Arquitectura y herramientas**

| Decisión | Motivo |
| :--- | :--- |
| Monorepo con **pnpm workspaces** y un paquete `shared/` | Client y server usan los mismos esquemas Zod, el mismo cálculo de dinero y los mismos catálogos; duplicarlos haría que diverjan. |
| Carpetas `e2e/`, `api/`, `docker/` en la raíz | E2E prueba todo junto; Vercel exige `api/` en la raíz; la base de tests necesita un script de inicio. (Detalle en el README.) |
| Postgres en el puerto **5433** | Tu Postgres local probablemente ocupa el 5432. |
| Desarrollo local también contra Docker (no Neon) | Rápido, gratis y se puede resetear; Neon queda para producción. |
| Driver **`pg` (node-postgres)** en todos los entornos | El registro necesita transacciones de varios pasos, que el driver HTTP de Neon no soporta. En producción se usa la URL *pooled* de Neon. |
| **TypeScript 6.0** (no 7) | `typescript-eslint` todavía no soporta TypeScript 7. |
| **helmet 8.3** (no 9.0) | La 9.0 salió el mismo día; la política de antigüedad mínima de pnpm la rechaza y no quise saltearla. |
| Autorizar el script de instalación de **esbuild** | Sin eso `pnpm install` termina con error (rompería Vercel). |
| `.gitattributes` con finales de línea LF | Evita avisos de CRLF en Windows; Vercel compila en Linux. |
| **TanStack Query**, **react-router 8**, íconos **Lucide** | Estándares del ecosistema; los nombres de íconos del spec coinciden con Lucide. |
| `createApp()` con dependencias inyectables (DB, reloj, Google, Cloudinary, DolarApi) | Permite testear zona horaria, servicios externos y fallos sin mocks de módulos. |

**Seguridad y sesión**

| Decisión | Motivo |
| :--- | :--- |
| Access token de **15 min en memoria**; refresh de **30 días** en cookie httpOnly, `SameSite=Lax`, acotada a `/api/v1/auth` | Minimiza exposición: el JS de la página nunca ve el refresh. |
| El refresh es un **JWT con `jti`** y en la base se guarda **solo su SHA-256** | Cumple el spec ("Refresh JWT", `token_hash`). |
| Reusar un refresh ya rotado **revoca todas las sesiones** del usuario | Señal de posible robo del token. |
| Login con email inexistente: **mismo mensaje y mismo tiempo** que contraseña incorrecta | Evita descubrir qué emails están registrados. |
| **Rate limiting guardado en Postgres** (tabla extra `rate_limits`), 20 intentos por 15 min por IP y por ruta | El spec pide rate limiting y `CLAUDE.md` prohíbe estado en memoria. |
| Si la tabla de rate limit falla, el login no se bloquea | Prioriza que puedas entrar. |
| `trust proxy` activado | En Vercel la IP real llega por `X-Forwarded-For`. |
| Contraseña de **8 a 72 caracteres** | bcrypt ignora lo que pasa de 72 bytes. |
| Google: un email ya vinculado a **otra** cuenta de Google se rechaza | No re-vincular en silencio. |
| Cuenta creada con Google queda con `email_verified = true` | Google ya verificó el email. |
| Foto: el tipo se detecta por los **primeros bytes**, no por lo que dice el navegador | El `Content-Type` del cliente no es confiable. |
| Sin credenciales de Google o Cloudinary, esos endpoints responden **503** | El resto de la app funciona igual. |

**Datos y reglas de negocio**

| Decisión | Motivo |
| :--- | :--- |
| Monedas: **ARS, USD, EUR** (EUR solo como moneda base) | El spec dice "ARS, USD, EUR, etc.". |
| Colores de las 11 categorías iniciales | El spec define nombres e íconos, no colores. |
| Catálogo de **40 íconos** para categorías y **16** para hábitos | Suficiente variedad; el client obliga a mapear cada ícono nuevo. |
| `DELETE` de categorías y hábitos responde `{ id, result: 'deleted' \| 'archived' }` | La UI necesita saber qué avisar. |
| Una categoría o hábito archivado responde 404 al editarlo | Archivado = fuera de uso. |
| La tabla `transactions` se creó en M5 (no en M6) | El borrado de categorías necesita saber si tienen movimientos. |
| Montos viajan como **texto** y se aceptan con coma o punto | Nunca pasan por float. |
| La tasa efectiva se calcula con **BigInt** en `shared` | Exactitud y el mismo desglose en client y server. |
| Cotización: TTL **60 min**, valor `venta` del oficial, timeout 3 s | Rango del spec (30–60 min). |
| Fuente del snapshot: `same_currency`, `manual`, `dolarapi:oficial`, `dolarapi:oficial:stale` | Saber de dónde salió cada tasa. |
| Editar solo el monto **conserva** la tasa del snapshot | El histórico no cambia con la cotización. |
| Los movimientos viejos conservan **su** moneda base si cambiás la tuya; el reporte los deja afuera y lo avisa | No mezclar pesos con dólares en un total. |
| Hábitos: desmarcar **borra** el registro del día | Más simple; la columna `completed` existe para respetar el spec. |
| Hábitos: se pueden marcar **días pasados sin límite** | El spec pide tildar cualquier día visible. |
| Rachas semanales: los días que no tocan **no cortan** | Comportamiento esperado de "lunes, miércoles y viernes". |

**Interfaz**

| Decisión | Motivo |
| :--- | :--- |
| De la skill hallmark se aplicaron solo las **reglas mínimas** (colores por tokens, foco visible, movimiento reducido, sin overflow horizontal) | El flujo completo apunta a sitios de marketing y consumiría mucho. La auditoría queda para M11. |
| Paleta propia en tokens OKLCH, con tema oscuro | Tailwind por defecto deshabilitado para forzar el uso de tokens. |
| Preferencias de tarjeta en un **formulario aparte** del perfil | El test de M3 fija exactamente qué envía el formulario principal. |
| Barras del reporte hechas a mano (sin la skill de visualización) | Ahorro de consumo; son barras simples y accesibles. |
| E2E de un solo viewport separados con **tags** en vez de `skip` | Que el reporte del gate no muestre tests salteados. |
| Cotización fija sembrada en `hub_test` para los E2E | Que los E2E no dependan de internet ni de DolarApi. |

### Pequeñas modificaciones y correcciones en el camino

- **Revisión de M0** (revisor independiente): el pool de Postgres no tenía listener de errores ni timeout de queries → corregido con tests. El problema de imports en Vercel se dejó para M11.
- **ESLint**: se permitió el prefijo `_` en parámetros sin usar (Express necesita los 4 parámetros del manejador de errores).
- **Errores de validación**: ahora devuelven el mensaje del primer problema ("La contraseña debe tener al menos 8 caracteres.") en vez de "Datos inválidos.".
- **`.env` con variables opcionales vacías** (`GOOGLE_CLIENT_ID=`) rompía el arranque → ahora cuentan como "no configuradas".
- **Vite** lee el `.env` de la raíz (el mismo que el server).
- **Cliente HTTP** acepta `FormData` (para la foto).
- **Esquema de hábitos** no aceptaba `targetDays: null`, que envía la pantalla → con la API real daba 400; corregido.
- **Precisión ARS→USD**: con `NUMERIC(14,4)` perdía precisión; quedó resuelto por tu decisión de multimoneda solo con base ARS.
- **Lockfile**: en un commit quedó afuera y se commiteó aparte.
- **Tests recién escritos** con errores propios (premisas equivocadas, mocks que devolvían datos inválidos, cuentas mal hechas en el comentario) se corrigieron antes de darlos por válidos. Ningún test validado se relajó.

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
