# M0 — Base del monorepo y tooling · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dejar un monorepo pnpm con server Express, client React y paquete shared, todos con typecheck, lint, tests y un E2E de humo que atraviesa client → API → Postgres, en verde con un solo comando.

**Architecture:** Workspace pnpm con `shared/` (TS fuente, sin build), `server/` (Express 5, factory `createApp()` sin `listen`, reutilizada por `server/src/main.ts` en local y por `api/index.ts` en Vercel) y `client/` (Vite + React + Tailwind v4, proxy `/api` → server). Postgres 17 en Docker en el puerto **5433** (el 5432 lo ocupa el Postgres local del usuario) con dos bases: `hub_dev` y `hub_test`.

**Tech Stack:** Node 24, pnpm 12, TypeScript **6.0.x** (no 7: `typescript-eslint` 8.75 exige `<6.1`), Express 5.3, Zod 4, Drizzle ORM 0.45 + drizzle-kit 0.31 + `pg` 8, helmet 9, cors 2, Vitest 5, Supertest 7, Vite 8, React 19, Tailwind 4 (`@tailwindcss/vite`), ESLint 10 + typescript-eslint 8, Playwright 1.65, tsx 4.

**Spec:** `Documents/design/2026-12-09-implementation-modules-design.md` (§5 M0) y `Documents/spec.md` (§1, §3 Convenciones, §6).

## Global Constraints

- Trabajo en la rama `develop`. Commits Conventional Commits en inglés, **sin `Co-Authored-By` ni atribución a Claude** (CLAUDE.md manda sobre cualquier otra indicación).
- `strict: true` en todos los `tsconfig`. ESM (`"type": "module"`) en todos los paquetes.
- Zod en todos los bordes; el server nunca lee `process.env` fuera de `server/src/config/env.ts`.
- Backend stateless: `createApp()` no abre conexiones ni hace `listen`; el pool de `pg` se crea perezosamente en `config/db.ts`.
- Respuesta OK: `{ "data": ... }`. Error: `{ "error": { "code", "message", "details" } }`.
- `express.json({ limit: '100kb' })`, `helmet()`, CORS con allowlist `CORS_ALLOWED_ORIGINS`.
- Playwright: proyectos `desktop` (1440×900) y `mobile` (390×844), ambos Chromium.
- No se modifican, relajan ni saltean tests para pasar el gate; tras 3 intentos fallidos, frenar y avisar.

## Review Focus

1. **Origen no permitido por CORS** → la respuesta no debe incluir `Access-Control-Allow-Origin` (no basta con que "no rompa"). Test en Task 4.
2. **JSON malformado en el body** → `400` con `code: "INVALID_JSON"` en el formato de error estándar, nunca un HTML de Express. Test en Task 4.
3. **Body > 100kb** → `413` con `code: "PAYLOAD_TOO_LARGE"`. Test en Task 4.
4. **Postgres caído** → `/api/v1/health` responde `503` con `db: "down"`, sin colgarse ni filtrar el error. Test en Task 5.
5. **Viewport mobile** → sin overflow horizontal ya desde el placeholder. Test en Task 8.

---

## Estructura de archivos

```text
package.json                 # scripts raíz: dev, typecheck, lint, test, e2e, gate
pnpm-workspace.yaml
tsconfig.base.json
eslint.config.js
.prettierrc.json
.env.example
docker-compose.yml
docker/init-test-db.sql      # crea hub_test
vercel.json
api/index.ts                 # entrada Vercel: export default createApp()
shared/
  package.json  tsconfig.json
  src/index.ts  src/modules.ts  src/api.ts
  src/__tests__/api.test.ts
server/
  package.json  tsconfig.json  vitest.config.ts  drizzle.config.ts
  src/main.ts                # listen local
  src/app.ts                 # createApp()
  src/config/env.ts  src/config/db.ts
  src/shared/errors/app-error.ts
  src/shared/middleware/error-handler.ts  src/shared/middleware/not-found.ts
  src/modules/health/health.routes.ts
  src/db/schema/index.ts     # vacío en M0
  src/__tests__/env.test.ts  src/__tests__/app.test.ts  src/__tests__/health.test.ts
client/
  package.json  tsconfig.json  vite.config.ts  index.html
  src/main.tsx  src/app/App.tsx  src/index.css
  src/app/__tests__/App.test.tsx
e2e/
  playwright.config.ts  smoke.spec.ts
```

---

### Task 1: Raíz del workspace, tooling y Postgres en Docker

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.js`, `.prettierrc.json`, `.env.example`, `docker-compose.yml`, `docker/init-test-db.sql`

**Interfaces:**
- Produces: `tsconfig.base.json` (todos extienden de acá); bases `postgres://hub:hub@localhost:5433/hub_dev` y `.../hub_test`; scripts raíz `typecheck`, `lint`, `test`, `e2e`, `gate` (se completan en las tareas siguientes con `pnpm -r`).

- [ ] **Step 1: Crear archivos raíz**
  - `package.json`: `"private": true`, `"type": "module"`, `"packageManager": "pnpm@12.21.0"`, `"engines": { "node": ">=24" }`. devDeps: `typescript@~6.0.3`, `eslint@^10`, `typescript-eslint@^8.75`, `prettier`, `@types/node@^24`.
    Scripts: `"typecheck": "pnpm -r typecheck"`, `"lint": "eslint ."`, `"test": "pnpm -r test"`, `"db:up": "docker compose up -d --wait"`.
  - `pnpm-workspace.yaml`: `packages: [shared, server, client]`.
  - `tsconfig.base.json`: `strict`, `target: ES2023`, `module: ESNext`, `moduleResolution: Bundler`, `noEmit`, `skipLibCheck`, `isolatedModules`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`.
  - `eslint.config.js`: flat config con `typescript-eslint` `recommended`; ignora `**/dist`, `playwright-report`, `test-results`, `server/src/db/migrations`.
  - `docker-compose.yml`: servicio `db`, imagen `postgres:17-alpine`, `POSTGRES_USER=hub`, `POSTGRES_PASSWORD=hub`, `POSTGRES_DB=hub_dev`, puerto `5433:5432`, volumen nombrado, monta `docker/init-test-db.sql` en `/docker-entrypoint-initdb.d/`, healthcheck `pg_isready -U hub`.
  - `docker/init-test-db.sql`: `CREATE DATABASE hub_test OWNER hub;`
  - `.env.example`: `NODE_ENV`, `PORT=3000`, `DATABASE_URL=postgres://hub:hub@localhost:5433/hub_dev`, `TEST_DATABASE_URL=postgres://hub:hub@localhost:5433/hub_test`, `CORS_ALLOWED_ORIGINS=http://localhost:5173`.

- [ ] **Step 2: Instalar y levantar la DB**
  Run: `pnpm install` y `pnpm db:up`
  Expected: install sin errores de peer deps; contenedor `healthy`.

- [ ] **Step 3: Verificar ambas bases**
  Run: `docker compose exec db psql -U hub -d hub_dev -c "\l"`
  Expected: aparecen `hub_dev` y `hub_test`.

- [ ] **Step 4: Copiar `.env.example` a `.env`** (está en `.gitignore`) y commit
  ```bash
  git add package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json eslint.config.js .prettierrc.json .env.example docker-compose.yml docker/
  git commit -m "build: set up pnpm workspace, tooling and postgres in docker"
  ```

---

### Task 2: Paquete `@hub/shared`

**Files:**
- Create: `shared/package.json`, `shared/tsconfig.json`, `shared/src/index.ts`, `shared/src/modules.ts`, `shared/src/api.ts`
- Test: `shared/src/__tests__/api.test.ts`

**Interfaces:**
- Produces (exportado desde `@hub/shared`, consumido como TS fuente vía `"exports": { ".": "./src/index.ts" }`):
  - `MODULE_KEYS: readonly ['expenses', 'habits']`, `type ModuleKey`
  - `apiErrorSchema: z.ZodType<ApiError>` donde `ApiError = { error: { code: string; message: string; details: unknown[] } }`
  - `healthResponseSchema` para `{ data: { status: 'ok' | 'degraded'; db: 'up' | 'down' } }`, `type HealthResponse`

- [ ] **Step 1: Test que falla**
  ```ts
  it('acepta un error con el formato estándar', () => {
    expect(apiErrorSchema.safeParse({ error: { code: 'NOT_FOUND', message: 'x', details: [] } }).success).toBe(true);
  });
  it('rechaza un error sin code', () => {
    expect(apiErrorSchema.safeParse({ error: { message: 'x', details: [] } }).success).toBe(false);
  });
  it('MODULE_KEYS contiene expenses y habits', () => {
    expect(MODULE_KEYS).toEqual(['expenses', 'habits']);
  });
  ```
- [ ] **Step 2:** `pnpm --filter @hub/shared test` → FAIL (módulos inexistentes).
- [ ] **Step 3:** Implementar `modules.ts`, `api.ts`, `index.ts`. Scripts del paquete: `"test": "vitest run"`, `"typecheck": "tsc -p ."`. Dep: `zod@^4`; devDep `vitest@^5`.
- [ ] **Step 4:** `pnpm --filter @hub/shared test` y `pnpm --filter @hub/shared typecheck` → PASS.
- [ ] **Step 5: Commit** — `feat: add shared package with api error and health schemas`

---

### Task 3: Configuración de entorno validada (server)

**Files:**
- Create: `server/package.json`, `server/tsconfig.json`, `server/vitest.config.ts`, `server/src/config/env.ts`
- Test: `server/src/__tests__/env.test.ts`

**Interfaces:**
- Produces: `parseEnv(source: Record<string, string | undefined>): Env` (lanza `Error` con los campos inválidos en el mensaje) y `getEnv(): Env` (memoiza `parseEnv(process.env)`, carga `.env` de la raíz con `dotenv` solo si `NODE_ENV !== 'production'`).
  `Env = { NODE_ENV: 'development' | 'test' | 'production'; PORT: number; DATABASE_URL: string; CORS_ALLOWED_ORIGINS: string[] }`

- [ ] **Step 1: Tests que fallan**
  ```ts
  const valid = { NODE_ENV: 'test', DATABASE_URL: 'postgres://hub:hub@localhost:5433/hub_test', CORS_ALLOWED_ORIGINS: 'http://localhost:5173, http://localhost:4173' };
  it('parsea y separa los orígenes por coma', () => {
    const env = parseEnv(valid);
    expect(env.CORS_ALLOWED_ORIGINS).toEqual(['http://localhost:5173', 'http://localhost:4173']);
    expect(env.PORT).toBe(3000);
  });
  it('falla sin DATABASE_URL', () => {
    expect(() => parseEnv({ ...valid, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
  });
  it('falla si algún origen no es URL', () => {
    expect(() => parseEnv({ ...valid, CORS_ALLOWED_ORIGINS: 'nope' })).toThrow(/CORS_ALLOWED_ORIGINS/);
  });
  ```
- [ ] **Step 2:** `pnpm --filter server test` → FAIL.
- [ ] **Step 3:** Implementar `env.ts` con `z.object` (`PORT: z.coerce.number().int().default(3000)`, orígenes: split por coma, trim, cada uno `z.url()`, al menos uno). `server/vitest.config.ts`: setea `process.env.DATABASE_URL = process.env.TEST_DATABASE_URL` en un `setupFiles` (los tests nunca tocan `hub_dev`). Scripts: `test`, `typecheck`, `dev: "tsx watch src/main.ts"`.
- [ ] **Step 4:** `pnpm --filter server test` → PASS.
- [ ] **Step 5: Commit** — `feat(server): validate environment with zod`

---

### Task 4: `createApp()`, errores y hardening HTTP

**Files:**
- Create: `server/src/app.ts`, `server/src/shared/errors/app-error.ts`, `server/src/shared/middleware/error-handler.ts`, `server/src/shared/middleware/not-found.ts`
- Test: `server/src/__tests__/app.test.ts`

**Interfaces:**
- Consumes: `getEnv()` (Task 3), `ApiError` (Task 2).
- Produces:
  - `class AppError extends Error { constructor(status: number, code: string, message: string, details?: unknown[]) }` + subclases `NotFoundError(message?)` → 404 `NOT_FOUND`, `UnauthorizedError` → 401 `UNAUTHORIZED`, `ConflictError` → 409 `CONFLICT`, `ValidationError(details)` → 400 `VALIDATION_ERROR`.
  - `errorHandler: ErrorRequestHandler` — `AppError` → su status/code; `ZodError` → 400 `VALIDATION_ERROR` con `details = issues`; error de body-parser `entity.parse.failed` → 400 `INVALID_JSON`; `entity.too.large` → 413 `PAYLOAD_TOO_LARGE`; cualquier otro → 500 `INTERNAL_ERROR` con mensaje genérico (el detalle solo a `console.error`).
  - `createApp(): Express` — orden: `helmet()`, `cors({ origin: allowlist })`, `express.json({ limit: '100kb' })`, rutas bajo `/api/v1`, `notFound`, `errorHandler`. Para testear sin DB, en esta tarea monta un `POST /api/v1/__echo` **solo cuando `NODE_ENV === 'test'`** que devuelve `{ data: req.body }`.

- [ ] **Step 1: Tests que fallan** (Supertest sobre `createApp()`)
  ```ts
  it('ruta desconocida → 404 con formato estándar', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(apiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');
  });
  it('JSON malformado → 400 INVALID_JSON', async () => {
    const res = await request(app).post('/api/v1/__echo').set('Content-Type', 'application/json').send('{"a":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
  it('body > 100kb → 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await request(app).post('/api/v1/__echo').send({ big: 'x'.repeat(101 * 1024) });
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
  it('origen permitido recibe ACAO', async () => {
    const res = await request(app).get('/api/v1/nope').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });
  it('origen no permitido no recibe ACAO', async () => {
    const res = await request(app).get('/api/v1/nope').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
  it('aplica headers de helmet', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
  ```
- [ ] **Step 2:** `pnpm --filter server test` → FAIL.
- [ ] **Step 3:** Implementar errores, middlewares y `createApp()`. Deps: `express@^5.3`, `helmet@^9`, `cors@^2.8`, `zod@^4`, `dotenv`, `@hub/shared: workspace:*`; devDeps `@types/express`, `@types/cors`, `supertest`, `@types/supertest`, `tsx`, `vitest`.
- [ ] **Step 4:** `pnpm --filter server test` → PASS.
- [ ] **Step 5: Commit** — `feat(server): add app factory with error handling and http hardening`

---

### Task 5: Conexión a Postgres con Drizzle + `GET /api/v1/health`

**Files:**
- Create: `server/src/config/db.ts`, `server/drizzle.config.ts`, `server/src/db/schema/index.ts`, `server/src/modules/health/health.routes.ts`
- Modify: `server/src/app.ts` (montar `healthRouter`)
- Test: `server/src/__tests__/health.test.ts`

**Interfaces:**
- Consumes: `getEnv()`, `createApp()`, `healthResponseSchema`.
- Produces:
  - `getDb(): NodePgDatabase<typeof schema>` — crea un único `pg.Pool` perezosamente con `DATABASE_URL` (`max: 5`, `connectionTimeoutMillis: 3000`); `closeDb(): Promise<void>` para tests.
  - `pingDb(): Promise<boolean>` — `SELECT 1`, devuelve `false` ante cualquier error.
  - `createApp(deps?: { pingDb?: () => Promise<boolean> })` — amplía la firma de Task 4; default `pingDb` real.
  - `createHealthRouter(pingDb: () => Promise<boolean>): Router` — `GET /health` → `200 { data: { status: 'ok', db: 'up' } }` o `503 { data: { status: 'degraded', db: 'down' } }`.
  - `drizzle.config.ts`: `dialect: 'postgresql'`, `schema: './src/db/schema/index.ts'`, `out: './src/db/migrations'`. Scripts `db:generate`, `db:migrate`.

- [ ] **Step 1: Tests que fallan**
  ```ts
  it('health con DB arriba → 200 ok/up', async () => {
    const res = await request(createApp()).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(healthResponseSchema.parse(res.body).data).toEqual({ status: 'ok', db: 'up' });
  });
  it('health con DB caída → 503 degraded/down', async () => {
    const res = await request(createApp({ pingDb: async () => false })).get('/api/v1/health');
    expect(res.status).toBe(503);
    expect(res.body.data).toEqual({ status: 'degraded', db: 'down' });
  });
  ```
  `afterAll(closeDb)`.
- [ ] **Step 2:** `pnpm --filter server test` → FAIL.
- [ ] **Step 3:** Implementar. Deps: `drizzle-orm@^0.45`, `pg@^8`; devDeps `drizzle-kit@^0.31`, `@types/pg`. La dependencia se inyecta (sin mocks de módulo ESM).
- [ ] **Step 4:** `pnpm --filter server test` → PASS (requiere `pnpm db:up`).
- [ ] **Step 5: Commit** — `feat(db): connect to postgres with drizzle and expose health check`

---

### Task 6: Entrada local y de Vercel

**Files:**
- Create: `server/src/main.ts`, `api/index.ts`, `vercel.json`
- Modify: `tsconfig` de server para incluir `../api/**/*.ts`

**Interfaces:**
- Consumes: `createApp()`, `getEnv()`.
- Produces: `main.ts` hace `createApp().listen(getEnv().PORT)` y loguea la URL. `api/index.ts`: `export default createApp();`.
  `vercel.json`: `installCommand: "pnpm install"`, `buildCommand: "pnpm --filter client build"`, `outputDirectory: "client/dist"`, `rewrites: [{ source: "/api/(.*)", destination: "/api" }, { source: "/((?!api/).*)", destination: "/index.html" }]`.

- [ ] **Step 1:** Crear los tres archivos.
- [ ] **Step 2:** Run `pnpm --filter server dev` y, en otra terminal, `curl http://localhost:3000/api/v1/health`
  Expected: `{"data":{"status":"ok","db":"up"}}`.
- [ ] **Step 3:** `pnpm --filter server typecheck` → sin errores (incluye `api/index.ts`).
- [ ] **Step 4: Commit** — `build(server): add local entry and vercel function entry`

> El deploy real a Vercel/Neon es M11; acá solo se deja la entrada lista y tipada.

---

### Task 7: Client Vite + React + Tailwind

**Files:**
- Create: `client/package.json`, `client/tsconfig.json`, `client/vite.config.ts`, `client/index.html`, `client/src/main.tsx`, `client/src/app/App.tsx`, `client/src/index.css`
- Test: `client/src/app/__tests__/App.test.tsx`

**Interfaces:**
- Consumes: `healthResponseSchema` de `@hub/shared`.
- Produces: `App` renderiza un `<h1>` "Utilities Hub" y un estado de API con `data-testid="api-status"` cuyo texto es `API: ok`, `API: degraded` o `API: unreachable` (fetch a `/api/v1/health` validado con Zod; cualquier fallo de red o de esquema → `unreachable`).
  `vite.config.ts`: plugins `react()` y `tailwindcss()`; `server.port: 5173`, `strictPort: true`; proxy `/api` → `http://localhost:3000`; bloque `test` con `environment: 'jsdom'`.
  `index.html`: `<meta name="viewport" content="width=device-width, initial-scale=1">`, `lang="es"`.

- [ ] **Step 1: Tests que fallan** (Testing Library, `fetch` mockeado con `vi.stubGlobal`)
  ```ts
  it('muestra API: ok cuando health responde ok', async () => {
    stubFetch(200, { data: { status: 'ok', db: 'up' } });
    render(<App />);
    expect(await screen.findByTestId('api-status')).toHaveTextContent('API: ok');
  });
  it('muestra API: unreachable si la respuesta no cumple el esquema', async () => {
    stubFetch(200, { foo: 1 });
    render(<App />);
    expect(await screen.findByTestId('api-status')).toHaveTextContent('API: unreachable');
  });
  ```
- [ ] **Step 2:** `pnpm --filter client test` → FAIL.
- [ ] **Step 3:** Implementar. Deps: `react@^19`, `react-dom@^19`, `@hub/shared: workspace:*`; devDeps: `vite@^8`, `@vitejs/plugin-react@^6`, `tailwindcss@^4`, `@tailwindcss/vite@^4`, `vitest@^5`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@types/react`, `@types/react-dom`. Scripts: `dev`, `build: "tsc -p . && vite build"`, `test`, `typecheck`. `index.css`: `@import "tailwindcss";`.
- [ ] **Step 4:** `pnpm --filter client test` y `pnpm --filter client build` → PASS.
- [ ] **Step 5: Commit** — `feat(client): scaffold vite react app with tailwind and api status`

---

### Task 8: Playwright E2E de humo (Desktop + Mobile)

**Files:**
- Create: `e2e/playwright.config.ts`, `e2e/smoke.spec.ts`
- Modify: `package.json` raíz (devDep `@playwright/test@^1.65`, script `"e2e": "playwright test -c e2e"`)

**Interfaces:**
- Consumes: server (`pnpm --filter server dev`, puerto 3000) y client (`pnpm --filter client dev`, puerto 5173).
- Produces: config con `projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }, { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } }]`; `webServer` con ambos procesos (`reuseExistingServer: !process.env.CI`), el del server con `DATABASE_URL` apuntando a `hub_test`; `baseURL: 'http://localhost:5173'`.

- [ ] **Step 1: Test que falla**
  ```ts
  test('la app carga y ve la API sana', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Utilities Hub' })).toBeVisible();
    await expect(page.getByTestId('api-status')).toHaveText('API: ok');
  });
  test('sin overflow horizontal', async ({ page }) => {
    await page.goto('/');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  });
  ```
- [ ] **Step 2:** `pnpm exec playwright install chromium`, luego `pnpm e2e` → PASS en `desktop` y `mobile` (4 tests). Si falla, comprobar que `pnpm db:up` esté corriendo.
- [ ] **Step 3: Commit** — `test: add playwright smoke suite for desktop and mobile`

---

### Task 9: Gate único y comandos en CLAUDE.md

**Files:**
- Modify: `package.json` raíz, `CLAUDE.md` (sección Comandos; el archivo está en `.gitignore`, no se commitea)

**Interfaces:**
- Produces: `"gate": "pnpm typecheck && pnpm lint && pnpm test && pnpm e2e"`; `"dev": "pnpm --parallel --filter server --filter client dev"`.

- [ ] **Step 1:** Agregar scripts. Reemplazar en CLAUDE.md los `[pendiente]` por:
  - DB: `pnpm db:up` (Postgres Docker en 5433; `hub_dev` y `hub_test`)
  - Dev: `pnpm dev`
  - Test: `pnpm test` (módulos) · `pnpm e2e` (Playwright)
  - Lint / Typecheck: `pnpm lint` · `pnpm typecheck`
  - Gate completo: `pnpm gate`
- [ ] **Step 2:** Run `pnpm gate`
  Expected: typecheck sin errores en shared/server/client, lint sin errores, todos los tests de Vitest en verde, Playwright 4/4 en verde.
- [ ] **Step 3: Commit** — `build: add single gate command`
- [ ] **Step 4:** `git push` de `develop`. (`production`/`main` no se tocan en M0.)

---

## Fuera de M0

Tablas reales, auth, JWT, rate limiting (M1); router, shell y sidebar (M2); deploy real (M11).
