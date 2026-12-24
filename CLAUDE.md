# Proyecto: Utilities Modular Hub

Hub modular de utilidades personales (PERN + TypeScript, API REST + JWT, PWA). v1 publicada y en uso. Módulos: Gestor de Gastos (ARS + USD con impuestos de tarjeta), Habit Tracker, Recordatorios (`reminders`, CU-16), notificaciones push por dispositivo desde Perfil (CU-17) con avisos programados vía QStash y preferencias con horario silencioso (fase 3, CU-18), Dividir gastos (`splits`, CU-14) y Cómo pagar (`payments`, CU-15; estos dos son calculadoras solo del client), y Grupos (`groups`, CU-22): gastos compartidos entre usuarios. Landing pública en `/` para quien no tiene sesión, con cuenta demo efímera de 24 h ("Probar sin registrarte", CU-19). Login por email (verificado con Resend) o Google, y recuperación de contraseña por email. Multi-usuario con datos aislados por `user_id`; la única excepción es Grupos, donde el acceso se decide por la membresía (el `userId` sigue saliendo solo del JWT).

Fuentes de verdad: `Documents/intent.md` (visión y alcance), `Documents/spec.md` (modelo de datos, API, casos de uso, testing). Léelos antes de implementar; no los repitas aquí.

## Comandos

- DB: `pnpm db:up` (Postgres 17 en Docker, puerto 5433; bases `hub_dev` y `hub_test`). Copiar `.env.example` a `.env`.
- Dev: `pnpm dev` (server :3000 + client :5173 con proxy `/api`). Sin `RESEND_API_KEY`, el link de verificación de email se imprime en la consola del server.
- Test: `pnpm test` (Vitest por paquete) · `pnpm e2e` (Playwright, proyectos `desktop` 1440 px, `mobile` Chromium 390 px, `iphone` WebKit 390 px y `push` Web Push contra el build en :4173; uno solo con `--project=iphone`). **Parar `pnpm dev` antes de `pnpm e2e`**: Playwright reusa lo que esté escuchando en :3000/:5173 y los tests fallan.
- Pasada visual (fuera de `pnpm e2e` y del gate): `pnpm e2e:visual` deja capturas y `audit.txt` en `visual-output/` (ignorada por git).
- Capturas de la landing: `pnpm landing:captures` cuando cambia una pantalla que la landing muestra (inicio, Gastos, Hábitos, formulario de recordatorios, Grupos, Dividir gastos, Cómo pagar). Escribe archivos versionados (`client/public/landing/`, `features/landing/captures.ts`): mirarlos y commitearlos. Con `pnpm dev` parado.
- Lint / Typecheck: `pnpm lint` · `pnpm typecheck`
- Gate completo (obligatorio antes de dar por terminado cualquier trabajo): `pnpm gate`
- Migraciones: `pnpm --filter server db:generate --name <nombre>` · `pnpm --filter server db:migrate`

## Estructura

- `client/src/`: `app/` (router, providers, shell), `core/`, `features/<módulo>/`
- `server/src/`: `config/`, `core/`, `modules/<módulo>/` (routes, controller, service, repository, schemas, `__tests__`), `db/` (schema, migrations, seed-e2e)
- `shared/` (raíz) es el paquete `@hub/shared` común a client y server; `core/` es la base técnica interna de cada uno.
- Detalle completo en `Documents/spec.md` §1.2.

## Reglas

- Dinero siempre `NUMERIC` (nunca float); `userId` solo del JWT verificado, nunca del body/query.
- Valida con Zod en todos los bordes (body, query, params, env, APIs externas).
- Backend stateless (Vercel Serverless): sin estado en memoria ni cron jobs propios. La planificación externa va solo por Upstash QStash llamando a endpoints firmados (`/api/v1/internal/...`, que verifican la firma sobre el cuerpo crudo y se montan fuera de `requireAuth`); siguen sin estado en memoria.
- Fechas y "hoy" según `users.timezone`, no UTC.
- Todo router privado nuevo se monta con `router.use(requireAuth, requireVerified)`: sin el segundo, un usuario con el email sin verificar podría usarlo.
- Integraciones opcionales (Google, Cloudinary, Resend, Web Push, QStash): si su variable falta o es inválida, se ignora con un aviso y esa función responde 503; nunca tiran abajo la API.
- Ante contradicción entre código y `spec.md` sin decisión registrada, pregunta; no decidas en silencio. Lo decidido se anota en `Documents/decisiones.md` y se corrige el que estaba mal.

## Agregar un módulo

- Clave nueva en `MODULE_KEYS` de `shared`. Sin migración: un usuario sin fila en `user_modules` lo ve activado, y el seeding de registro/Google se deriva de `MODULE_KEYS`.
- Client: ruta, entrada en el sidebar (`client/src/app/shell/nav.ts`), `ModulesPage` y `meOk` de `client/src/test/api-mock.ts`.
- La lógica pura va en `shared` con dinero exacto (centavos/BigInt, nunca float).
- Una calculadora solo del client no hace pedidos a la API ni persiste nada (ni `localStorage`). Un router privado nuevo del server sigue con `requireAuth` + `requireVerified`.
- Cambia la lista de módulos, así que cambian tests: `api.test` de shared, `users`/`register`/`google` del server y los locators de E2E (usar `exact: true`, ej. "Gastos" vs "Dividir gastos"). Se registra como cambio de requerimiento en `decisiones.md` antes de tocarlos.
- Documentar: `spec.md` (CU nuevo, §1.2, §6), `intent.md`, README ("Qué probar") y la sesión en `decisiones.md`.

## Tests

- Los tests no se modifican, relajan ni saltean para hacerlos pasar: se corrige el código. Si fallan tras 3 intentos, detente y avisa antes de tocar el test.
- Única excepción: un cambio de requerimiento documentado que obliga a cambiar un test. La justificación se escribe en `Documents/decisiones.md` antes de tocarlo.
- Una integración externa (librería o servicio) necesita al menos un test contra la librería real, no solo mocks.
- Helpers: `register()` del server y `registerViaUi` de E2E devuelven usuarios **ya verificados**. Un test que necesite un usuario sin verificar lo registra sin el helper (E2E: `registerUnverifiedViaUi`).
- Antes de dar un trabajo por terminado: typecheck + lint + tests modulares + E2E Playwright (`desktop`, `mobile`, `iphone` y `push`) al 100% (`pnpm gate`).

## Documentación (`Documents/`)

- `decisiones.md`: historial por sesión, la más nueva arriba. Al cerrar una sesión se agrega la suya.
- `pendientes.md`: lo que falta, por prioridad. Al resolver un ítem se borra de ahí y se anota (fecha + commit) en la sesión de `decisiones.md`.
- El seguimiento temporal de un trabajo grande va en `odd/` (ignorada por git) y se borra al cerrarlo.
- Índice y reglas: `Documents/README.md`.

## Skills (`.claude/skills/` y `.agents/skills/`)

`.agents/skills/` espeja `.claude/skills/` (junto con el puente `AGENTS.md` en la raíz) para compatibilidad con Antigravity manteniendo las mismas reglas y skills que Claude Code / Gentle Shell.

- `neon-postgres`: conexión a Neon, pooler/driver serverless, Drizzle y migraciones.
- `nodejs-backend-patterns`: módulos Express (routes/controller/service), middleware, auth y manejo de errores.
- `hallmark`: diseño del frontend; usar `/hallmark audit <ruta>` para revisar. No ejecutar `install-hook.mjs` sin pedirlo.
- `impeccable` (`pbakaus/impeccable`): auditoría y pulido UI/UX apoyado en `Documents/PRODUCT.md` y `Documents/DESIGN.md`.

## Ramas y publicación

- Trabajar siempre en `develop`. `production` recibe `develop` al publicar; `main` es clon de `production` (+ solo extras de docs). Nunca commitear directo en `production`/`main`.
- Producción: https://modular-hub.matuserafini.com (Vercel + Neon). Cada push a `production` se despliega solo; `develop` y `main` no despliegan.
- Para publicar, en este orden: (1) aplicar las migraciones nuevas a Neon con `pnpm db:migrate:prod` (backup automático + URL **directa**, sin imprimirla); (2) cargar en Vercel las variables nuevas (lista en el `README.md`, "Cómo se publica"); (3) llevar `develop` a `production` (fast-forward) y pushear; (4) igualar `main`.

## Commits

- Nunca agregues `Co-Authored-By`, "Generated with Claude Code" ni ninguna atribución a Claude en commits ni PRs. El autor es solo el usuario.
- Formato Conventional Commits: `tipo(alcance opcional): descripción`, en inglés, minúscula, imperativo, sin punto final. Una línea para cambios chicos; para grandes, línea en blanco y el porqué. Cambio incompatible: `tipo(alcance)!:`.
- Tipos: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `build`, `perf`, `style`, `ci`.
- Alcances: `auth`, `users`, `expenses`, `exchange-rates`, `habits`, `splits`, `payments`, `groups`, `client`, `server`, `shared`, `db`, `e2e`.
- Ejemplos: `docs: trim UX guidelines in spec`, `feat(expenses): add inline transaction composer`, `fix(habits): compute streak using user timezone`.
