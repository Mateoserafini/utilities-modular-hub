# Especificación Técnica y Casos de Uso (`spec.md`) — Utilities Modular Hub v1

> **Estado:** v1 implementada y publicada en https://modular-hub.matuserafini.com (al cierre de la Sesión 17, 2026-12-24; módulos: "Gastos", "Hábitos", "Recordatorios", "Dividir gastos", "Cómo pagar" y "Grupos")  
> **Documentos relacionados:** [intent.md](./intent.md) · [CLAUDE.md](../CLAUDE.md)

---

## 1. Arquitectura General y Decisiones Técnicas

### 1.1. Stack v1 (PERN + TypeScript)
- **Frontend (`client/`):** React + TypeScript (`strict: true`) + **Tailwind CSS** + Vite + soporte **PWA** (`manifest.webmanifest`, íconos iOS/Android, `apple-mobile-web-app-capable` y un service worker de `vite-plugin-pwa` que cachea solo la app, nunca la API, y existe solo en el build de producción).
- **Backend (`server/`):** Node.js 26 + TypeScript (`strict: true`) + Express 5, desplegado en **Vercel** como una única función stateless (región `gru1`, São Paulo). `scripts/build-vercel.mjs` empaqueta la API con **esbuild** en un solo archivo ESM (entrada `server/src/vercel.ts`) y la publica con la *Build Output API* (`.vercel/output/`), junto al client compilado; no hay `api/index.ts`.
- **Base de datos:** PostgreSQL 17 en **Neon** (región `aws-sa-east-1`; rama `production` para la app, rama `preview` para previews), conectado con el driver **`pg`** (node-postgres) en todos los entornos (en producción, con la URL *pooled* de Neon; el registro necesita transacciones de varios pasos, que el driver HTTP de Neon no soporta) y administrado con **Drizzle ORM** + migraciones SQL versionadas (`drizzle-kit`) + script `seed-e2e.ts` para los E2E.
- **Validación:** **Zod** en todos los bordes (`body`, `query`, `params`, variables de entorno y respuestas de APIs externas).
- **Media:** **Cloudinary** para fotos de perfil (y futuras imágenes).
- **Notificaciones:** **Web Push** (paquete `web-push`, claves VAPID) para avisar a cada dispositivo, y **Upstash QStash** (`@upstash/qstash`) como despertador externo: llama cada pocos minutos a un endpoint firmado. El backend sigue stateless: no hay cron jobs ni estado en memoria dentro del server; solo QStash agenda, y el server verifica su firma.
- **Email:** **Resend** (API HTTP vía `fetch`, sin SDK) para el mail de verificación de cuentas con contraseña.
- **Testing:** **Vitest** (+ Supertest) para tests unitarios e integración modulares, y **Playwright** para tests End-to-End en navegador real (Desktop y Mobile).
- **Despliegue:** cada push a la rama `production` publica solo (Vercel ignora `develop` y `main`). Las migraciones no corren en el deploy: se aplican a Neon a mano, con la URL directa, antes de publicar. Vercel instala con `NODE_ENV=development` (con `production`, pnpm omite las devDependencies) y la app exige `NODE_ENV=production` en sus variables: con `VERCEL` definida y `NODE_ENV` ausente o vacío, `parseEnv` lanza un error que nombra `NODE_ENV` y la función no arranca (la entrada `server/src/vercel.ts` lo muestra como falla de inicio); en local, sin `NODE_ENV`, el default sigue siendo `development`.

### 1.2. Estructura Modular de Carpetas

```text
server/
  src/
    app.ts                  # createApp() con dependencias inyectables (DB, reloj, Google, Cloudinary, DolarApi, mailer, Web Push, verificador de QStash); no abre puertos
    main.ts                 # la levanta en el puerto 3000 (local)
    vercel.ts               # entrada de la función de Vercel (exporta la app)
    config/                 # env.ts (validado con Zod; opcionales: GOOGLE_CLIENT_ID, CLOUDINARY_URL, RESEND_API_KEY, MAIL_FROM, APP_URL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, QSTASH_CURRENT_SIGNING_KEY, QSTASH_NEXT_SIGNING_KEY; solo E2E: E2E_HOOKS), db.ts (pool `pg`)
    core/                   # base técnica del server (no confundir con el paquete shared/)
      errors/               # AppError y subclases (NotFound, Unauthorized, Forbidden, EmailNotVerified, Conflict, ServiceUnavailable, Upstream, Validation) y log-error (log sin valores privados, §3)
      middleware/           # auth-jwt (requireAuth), require-verified, reject-demo, validate (Zod), rate-limit (Postgres), origin-guard, not-found, error-handler
      utils/                # image-sniff (tipo real de la foto por sus bytes)
    modules/
      health/               # GET /health
      auth/                 # routes, controller, service, repository, cookies del refresh, tokens, mailer (Resend), verificación de email, hooks E2E, __tests__
      users/                # perfil, moneda base, timezone, módulos activos, avatar (Cloudinary), __tests__
      expenses/             # categories, transactions, reports, __tests__
      exchange-rates/       # cache en DB + cliente DolarApi, __tests__
      habits/               # habits CRUD, logs, cálculo de rachas, __tests__
      reminders/            # recordatorios CRUD, completar/deshacer ocurrencias, __tests__
      notifications/        # suscripciones Web Push, prueba de envío, endpoint firmado de QStash (tick), __tests__
      groups/               # gastos compartidos: grupos, invitaciones, miembros, gastos y pagos, __tests__
    db/
      schema/               # definiciones Drizzle por dominio
      migrations/           # migraciones SQL versionadas (0000 a 0014)
      migrate.ts, migrate-test.ts
      seed-e2e.ts           # siembra la cotización fija que usan los E2E
    test/                   # helpers de tests (DB de test, usuarios ya verificados)

client/
  src/
    app/                    # router, AuthProvider y guards (RequireAuth, RequireModule), ThemeSync, layout Shell (Sidebar Desktop/Mobile, acción rápida)
    core/                   # base técnica del client (no confundir con el paquete shared/)
      api/                  # cliente HTTP con refresh token automático
      components/           # botones, inputs, switches, íconos SVG (catálogo consistente)
      utils/                # formato de dinero, color (contraste de tinta)
    features/
      auth/                 # login, registro, botón Google OAuth, pantalla "Revisá tu correo", /verify-email
      landing/              # landing pública de `/` (§5): LandingPage, Shot (captura según el tema) y captures.ts (tamaños; generado por `pnpm landing:captures`). Las imágenes viven en client/public/landing/
      hub/                  # vista Resumen: mes, lista "Hoy", primeros pasos, Grupos y calculadoras (§5)
      expenses/             # composer inline, listado, gestión de categorías, reporte mensual
      habits/               # listado, check-in táctil, matriz semanal, rachas
      reminders/            # anotador: alta rápida, secciones Vencidos / Hoy / Próximos / Sin fecha, check por ocurrencia
      modules/              # pantalla de activar/desactivar módulos
      splits/               # calculadora "Dividir gastos" (solo client: sin API ni persistencia)
      payments/             # comparador "Cómo pagar" (solo client: sin API ni persistencia)
      groups/               # "Grupos": lista, detalle con saldos y movimientos, invitación y unión
      profile/              # perfil, foto, preferencias de tarjeta (modo de pago e IIBB), sección Notificaciones (permiso, suscripción Web Push)
    styles/                 # tokens y base del diseño
    test/                   # mock estricto de la API y setup de tests

shared/                     # paquete @hub/shared (TypeScript puro): esquemas Zod y tipos de la API, cálculo de dinero y de la tasa con impuestos (BigInt), catálogos de íconos, módulos, fechas por zona horaria, recurrencia de recordatorios (ocurrencias y secciones del listado)
e2e/                        # tests Playwright (Desktop y Mobile) contra client + server + DB de test; visual/ tiene la pasada visual y las capturas de la landing
scripts/                    # build-vercel.mjs (build para Vercel) y render-icons.mjs (íconos de la PWA)
docker/                     # init-test-db.sql (crea hub_test); el Postgres local vive en docker-compose.yml
```

---

## 2. Modelo de Datos (PostgreSQL / Neon)

Reglas transversales del esquema:
- Todas las PK son `UUID` generados por DB (`gen_random_uuid()`).
- Todas las tablas de recursos de usuario incluyen `user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE` e índice por `user_id`.
- **Dinero:** siempre `NUMERIC(14, 2)` (nunca `FLOAT` / `DOUBLE`).
- **Tasas de cambio:** `NUMERIC(14, 4)`.
- Las tablas técnicas que no son recursos de usuario (`rate_limits`, `exchange_rates_cache`) no llevan `user_id`.
- Excepción: las tablas de Grupos (§2.6) son de un grupo y el acceso se decide por la membresía.
- Las columnas tipo enum (tipo, moneda, tema, modo de pago, frecuencia, clase de aviso, etc.) tienen además un `CHECK` en la base con los mismos valores que aceptan los esquemas (migración `0014`).

### 2.1. Tablas del Core

#### `users`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `email` | `VARCHAR(255)` | `UNIQUE NOT NULL` (normalizado en minúsculas) |
| `password_hash` | `TEXT` | Nullable (para cuentas solo Google OAuth) |
| `google_id` | `VARCHAR(255)` | `UNIQUE`, nullable |
| `name` | `VARCHAR(120)` | `NOT NULL` |
| `avatar_url` | `TEXT` | Nullable (URL de Cloudinary) |
| `base_currency` | `CHAR(3)` | `NOT NULL DEFAULT 'ARS'` |
| `timezone` | `VARCHAR(64)` | `NOT NULL DEFAULT 'America/Argentina/Buenos_Aires'` |
| `theme` | `VARCHAR(16)` | `NOT NULL DEFAULT 'light'` (`light` \| `dark`) |
| `card_payment_mode` | `VARCHAR(16)` | `NOT NULL DEFAULT 'pesos'` (`pesos` \| `dollars`): cómo paga el resumen de la tarjeta; define si aplica la percepción de Ganancias. Editable por movimiento. |
| `iibb_rate` | `NUMERIC(5, 2)` | `NOT NULL DEFAULT 2.00` (% de Ingresos Brutos de su provincia, 0–10) |
| `email_verified` | `BOOLEAN` | `NOT NULL DEFAULT false`. `true` al verificar el link enviado con Resend (CU-12) o al entrar con Google. La migración `0005` marcó como verificadas todas las cuentas existentes. Sin verificar, los endpoints privados responden 403. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `demo_expires_at` | `TIMESTAMPTZ` | Nullable. `NULL` en toda cuenta real. Si tiene valor, la cuenta es una **cuenta demo** (CU-19) y vence en ese instante: la sesión no lo sobrepasa y el tick de QStash borra al usuario con todos sus datos. Índice parcial `users_demo_expires_at_idx` (`WHERE demo_expires_at IS NOT NULL`). Migración `0011`: solo agrega la columna y el índice; no toca datos. |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

Una cuenta demo no tiene `password_hash` ni `google_id`, su `email` es sintético (`demo-<uuid>@demo.invalid`, dominio reservado que no recibe correo) y nace con `email_verified = true`.

#### `refresh_tokens`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `user_id` | `UUID` | FK → `users.id` (`ON DELETE CASCADE`) |
| `token_hash` | `TEXT` | `UNIQUE NOT NULL` (SHA-256 del token) |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` |
| `revoked_at` | `TIMESTAMPTZ` | Nullable. Se completa al rotar el token (habilita la ventana de gracia de 30 s, ver `POST /auth/refresh`); el logout, la detección de robo y el cambio de contraseña (CU-13) **borran** las filas en vez de marcarlas. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

Sin cron: al emitir una sesión (registro, login, Google o refresh) se borran solo los tokens de ese usuario que ya vencieron. Los rotados se conservan aunque haya pasado la ventana de gracia: hacen falta para detectar su reuso como robo (se cierran todas las sesiones del usuario).

La sesión de una cuenta demo nunca sobrevive a su vencimiento: `expires_at` de sus refresh tokens es `MIN(ahora + 30 días, users.demo_expires_at)` (el JWT lleva el mismo `exp`) y lo mismo vale para el access token (CU-19).

#### `rate_limits`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `key` | `VARCHAR(255)` | PK (`auth:<ruta>:<IP>`) |
| `hits` | `INTEGER` | `NOT NULL` |
| `reset_at` | `TIMESTAMPTZ` | `NOT NULL` (fin de la ventana de 15 min) |

Contadores del rate limiting de `/auth/*` (y endpoints privados acotados), guardados en Postgres porque el backend es stateless y no puede compartir memoria entre instancias. La limpieza de filas con `reset_at` vencido corre en el tick de QStash (`purgeRateLimitsJob` dentro de `tickJobs`), sin estado ni contadores en memoria. Las claves por IP (`auth:demo:<IP>`, CU-19) no son datos del usuario: no llevan `user_id`, no se borran al purgar una cuenta demo y vencen solas con su ventana.

#### `email_verification_tokens`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `user_id` | `UUID` | FK → `users.id` (`ON DELETE CASCADE`), indexado |
| `token_hash` | `TEXT` | `UNIQUE NOT NULL` (SHA-256 del token; el token son 32 bytes aleatorios en base64url y nunca se guarda) |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` (1 hora después de emitido) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

Un usuario tiene a lo sumo un token vigente: emitir uno nuevo borra los anteriores y usarlo lo borra (un solo uso).

#### `password_reset_tokens`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `user_id` | `UUID` | FK → `users.id` (`ON DELETE CASCADE`), indexado |
| `token_hash` | `TEXT` | `UNIQUE NOT NULL` (SHA-256 del token; el token son 32 bytes aleatorios en base64url y nunca se guarda) |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` (30 minutos después de emitido) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

Misma regla que la verificación de email: a lo sumo un token vigente por usuario (emitir uno nuevo borra los anteriores) y de un solo uso. La migración `0006` solo crea la tabla; no toca datos.

#### `user_modules`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `user_id` | `UUID` | FK → `users.id` (`ON DELETE CASCADE`) |
| `module_key` | `VARCHAR(40)` | `NOT NULL` (`expenses` \| `habits` \| `splits` \| `payments` \| `reminders` \| `groups`) |
| `enabled` | `BOOLEAN` | `NOT NULL DEFAULT true` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| *Constraint* | `UNIQUE(user_id, module_key)` | Un estado por módulo y usuario |

Un módulo sin fila para el usuario se considera **activo** (así los usuarios anteriores a un módulo nuevo lo ven sin migración de datos): `GET /users/me` lo lista como `enabled: true` y la fila se crea recién cuando el usuario lo cambia con `PATCH /users/me/modules/:moduleKey`.

---

### 2.2. Tablas del Módulo Gestor de Gastos

#### `expense_categories`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `user_id` | `UUID` | FK → `users.id` (`ON DELETE CASCADE`) |
| `name` | `VARCHAR(60)` | `NOT NULL` |
| `description` | `VARCHAR(160)` | Nullable (opcional; puede quedar en `NULL` y agregarse o editarse luego) |
| `type` | `VARCHAR(16)` | `NOT NULL` (`expense` \| `income`) |
| `icon` | `VARCHAR(40)` | `NOT NULL` (clave del catálogo oficial de íconos SVG, ej. `home`, `utensils`, `bolt`, `briefcase`) |
| `color` | `CHAR(7)` | `NOT NULL` (hex `#RRGGBB` validado por Zod) |
| `is_default_seed` | `BOOLEAN` | `NOT NULL DEFAULT false` (solo informativo; **todas** son editables por el usuario) |
| `archived_at` | `TIMESTAMPTZ` | Nullable (soft-archive para preservar historial) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| *Constraint* | `UNIQUE(user_id, type, LOWER(name))` WHERE `archived_at IS NULL` | Evita duplicados activos por tipo |

**Categorías sembradas automáticamente al crear un usuario (100% editables):**
- **Gastos (`expense`):** `Alquiler` (`home`), `Impuestos` (`receipt`), `Luz` (`zap`), `Gas` (`flame`), `Comida` (`utensils`), `Transporte` (`car`), `Suscripciones` (`headphones`), `Otros gastos` (`tag`).
- **Ingresos (`income`):** `Sueldo` (`briefcase`), `Freelance` (`laptop`), `Otros ingresos` (`wallet`).

#### `transactions`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `user_id` | `UUID` | FK → `users.id` (`ON DELETE CASCADE`) |
| `category_id` | `UUID` | FK → `expense_categories.id` (`ON DELETE RESTRICT`) |
| `type` | `VARCHAR(16)` | `NOT NULL` (`expense` \| `income`) |
| `description` | `VARCHAR(160)` | Nullable (opcional para carga rápida sin fricción; si es `NULL`, la UI muestra el nombre de la categoría) |
| `amount` | `NUMERIC(14, 2)` | `NOT NULL CHECK (amount > 0)` (monto en moneda original) |
| `currency` | `CHAR(3)` | `NOT NULL` (ej. `ARS`, `USD`) |
| `base_currency` | `CHAR(3)` | `NOT NULL` (moneda base del usuario al momento del registro) |
| `exchange_rate` | `NUMERIC(14, 4)` | `NOT NULL DEFAULT 1.0000` (**snapshot** de la tasa efectiva: cotización oficial con impuestos incluidos, o manual) |
| `exchange_rate_source` | `VARCHAR(60)` | Nullable (ej. `dolarapi:oficial`, `dolarapi:oficial:stale`, `manual`, `same_currency`) |
| `exchange_rate_details` | `JSONB` | Nullable. Desglose congelado del cálculo automático: `{ officialRate, ivaPct, iibbPct, gananciasPct, paymentMode }`. `NULL` en moneda base o tasa manual. |
| `base_amount` | `NUMERIC(14, 2)` | `NOT NULL` (`ROUND(amount * exchange_rate, 2)`) |
| `is_recurring` | `BOOLEAN` | `NOT NULL DEFAULT false` (útil para ingresos mensuales o gastos fijos) |
| `occurred_at` | `DATE` | `NOT NULL` (fecha editable del movimiento) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| *Índice* | `(user_id, occurred_at DESC)` | Acelera listados y reportes mensuales |

#### `exchange_rates_cache`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `from_currency` | `CHAR(3)` | `NOT NULL` (ej. `USD`) |
| `to_currency` | `CHAR(3)` | `NOT NULL` (ej. `ARS`) |
| `rate_type` | `VARCHAR(32)` | `NOT NULL` (ej. `oficial`) |
| `rate` | `NUMERIC(14, 4)` | `NOT NULL` |
| `source` | `VARCHAR(60)` | `NOT NULL` (ej. `dolarapi`) |
| `fetched_at` | `TIMESTAMPTZ` | `NOT NULL` |
| `expires_at` | `TIMESTAMPTZ` | `NOT NULL` (TTL: 60 min) |
| *Constraint* | `UNIQUE(from_currency, to_currency, rate_type)` | Un registro vigente por par/tipo |

---

### 2.3. Tablas del Módulo Habit Tracker

#### `habits`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `user_id` | `UUID` | FK → `users.id` (`ON DELETE CASCADE`) |
| `name` | `VARCHAR(80)` | `NOT NULL` |
| `group_name` | `VARCHAR(40)` | Nullable (ej. `Salud`, `Estudio`, `Personal`) |
| `icon` | `VARCHAR(40)` | `NOT NULL DEFAULT 'check-circle'` |
| `color` | `CHAR(7)` | `NOT NULL DEFAULT '#0f766e'` (default SQL histórico; la API aplica la paleta Hum `DEFAULT_HABIT_COLOR = '#1d786e'`) |
| `frequency_type` | `VARCHAR(16)` | `NOT NULL DEFAULT 'daily'` (`daily` \| `weekdays`) |
| `target_days` | `SMALLINT[]` | Nullable (ej. `[1,3,5]` para Lun/Mié/Vie; `1=Lun..7=Dom`) |
| `archived_at` | `TIMESTAMPTZ` | Nullable |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

#### `habit_logs`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `user_id` | `UUID` | FK → `users.id` (`ON DELETE CASCADE`) |
| `habit_id` | `UUID` | FK → `habits.id` (`ON DELETE CASCADE`) |
| `log_date` | `DATE` | `NOT NULL` (fecha local según `users.timezone`) |
| `completed` | `BOOLEAN` | `NOT NULL DEFAULT true` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| *Constraint* | `UNIQUE(habit_id, log_date)` | Un check-in por hábito y día local |

---

### 2.4. Tablas del Módulo Recordatorios

#### `reminders`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `user_id` | `UUID` | FK → `users.id` (`ON DELETE CASCADE`), indexado |
| `title` | `VARCHAR(120)` | `NOT NULL` (1 a 120 caracteres, recortado) |
| `notes` | `VARCHAR(1000)` | Nullable (hasta 1000 caracteres) |
| `date` | `DATE` | Nullable. Fecha única, o fecha de inicio si se repite, en el calendario local del usuario (`users.timezone`). Sin fecha = nota suelta. |
| `time` | `TIME` | Nullable. Hora local (`HH:MM`); solo con fecha. Desde la fase 3 dispara el aviso push (CU-18). |
| `recurrence` | `VARCHAR(16)` | `NOT NULL DEFAULT 'none'`, `CHECK (recurrence IN ('none', 'daily', 'weekly', 'monthly'))` |
| `weekdays` | `SMALLINT[]` | Nullable. Días de la semana de un recordatorio semanal (`0 = domingo … 6 = sábado`, sin repetidos, al menos uno). `NULL` en el resto. |
| `notify_before_minutes` | `SMALLINT` | Nullable, `DEFAULT 0`, `CHECK (notify_before_minutes BETWEEN 0 AND 1440)`. Cuántos minutos antes de su hora avisa (`0` = a su hora); `NULL` = sin aviso. Solo cuenta si tiene hora. Migración `0009`: las filas existentes quedan en `0`. |
| `category_id` | `UUID` | Nullable, FK → `reminder_categories.id` (`ON DELETE SET NULL`), indexado. `NULL` = sin categoría (los recordatorios anteriores a la migración `0012` quedan así). |
| `done_at` | `TIMESTAMPTZ` | Nullable. Cuándo se marcó hecho un recordatorio que no se repite; los que se repiten usan `reminder_completions`. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| *Constraints* | `CHECK (recurrence = 'none' OR date IS NOT NULL)`, `CHECK ((recurrence = 'weekly' AND weekdays IS NOT NULL AND cardinality(weekdays) > 0) OR (recurrence <> 'weekly' AND weekdays IS NULL))`, `CHECK (time IS NULL OR date IS NOT NULL)` | Un recordatorio que se repite necesita fecha de inicio; `weekdays` es obligatorio si y solo si es semanal. |

#### `reminder_completions`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `reminder_id` | `UUID` | FK → `reminders.id` (`ON DELETE CASCADE`) |
| `occurrence_date` | `DATE` | `NOT NULL` (la fecha local de la ocurrencia que se tachó) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| *Constraint* | `PRIMARY KEY(reminder_id, occurrence_date)` | Una marca por ocurrencia (tachar dos veces no duplica) |

Borrar un recordatorio es físico y se lleva sus marcas (cascada). La migración `0007` solo crea las dos tablas; no toca datos. El modelo ya sirve a las fases siguientes (avisos y una vista de calendario): fecha y hora locales más una recurrencia que se expande a ocurrencias en cualquier rango.

#### `reminder_categories`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `user_id` | `UUID` | FK → `users.id` (`ON DELETE CASCADE`) |
| `name` | `VARCHAR(40)` | `NOT NULL` (1 a 40 caracteres, recortado) |
| `color` | `CHAR(7)` | `NOT NULL`. Hexadecimal; la app ofrece la paleta de `CATEGORY_COLORS`. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| *Constraint* | `UNIQUE (user_id, lower(name))` | Sin nombres repetidos por usuario, sin distinguir mayúsculas. |

Son propias de Recordatorios: no se comparten con `expense_categories`. Categorías iniciales: **Salud** `#c24136`, **Trabajo** `#2576a6`, **Casa** `#d9a426`, **Pagos** `#2b7a4b` y **Personal** `#884c9e`. Se crean con cada usuario nuevo (registro, Google y demo, en la misma transacción) y la migración `0012` las carga una sola vez para los usuarios existentes; borradas por el usuario, no vuelven. La `0012` no modifica ningún recordatorio.

### 2.5. Tablas de Notificaciones

#### `push_subscriptions`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `user_id` | `UUID` | FK → `users.id` (`ON DELETE CASCADE`), indexado |
| `endpoint` | `TEXT` | `NOT NULL UNIQUE`. URL `https` que entrega el servicio push del navegador; identifica al dispositivo. |
| `p256dh` | `TEXT` | `NOT NULL`. Clave pública del navegador para cifrar el mensaje. |
| `auth` | `TEXT` | `NOT NULL`. Secreto de autenticación del mensaje. |
| `user_agent` | `VARCHAR(255)` | Nullable. `User-Agent` del navegador al suscribirse, recortado a 255 caracteres (solo para reconocer el dispositivo). |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| `last_success_at` | `TIMESTAMPTZ` | Nullable. Último envío aceptado por el servicio push. |
| `failure_count` | `INTEGER` | `NOT NULL DEFAULT 0`. Envíos fallidos seguidos (vuelve a 0 con un envío aceptado o al volver a suscribirse). |

Una fila por dispositivo. `endpoint`, `p256dh` y `auth` son credenciales de envío: nunca se devuelven por la API ni se escriben en los logs. La migración `0008` solo crea esta tabla; no toca datos.

#### `notification_preferences`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `user_id` | `UUID` | PK, FK → `users.id` (`ON DELETE CASCADE`) |
| `enabled` | `BOOLEAN` | `NOT NULL DEFAULT true`. Interruptor general: en `false` no llega ningún aviso (la prueba de CU-17 sí). |
| `reminders_enabled` | `BOOLEAN` | `NOT NULL DEFAULT true`. Avisos de recordatorios. |
| `expenses_nudge_enabled` | `BOOLEAN` | `NOT NULL DEFAULT false`. "¿Gastaste algo hoy?". |
| `expenses_nudge_time` | `TIME` | `NOT NULL DEFAULT '21:00'`. Hora local del empujoncito de gastos. |
| `habits_nudge_enabled` | `BOOLEAN` | `NOT NULL DEFAULT false`. "Te faltan N hábitos". |
| `habits_nudge_time` | `TIME` | `NOT NULL DEFAULT '20:00'`. Hora local del empujoncito de hábitos. |
| `quiet_start` | `TIME` | Nullable. Inicio del horario silencioso (hora local). |
| `quiet_end` | `TIME` | Nullable. Fin del horario silencioso; puede ser menor que el inicio (cruza la medianoche, ej. 23:00 → 08:00). |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| *Constraint* | `CHECK ((quiet_start IS NULL) = (quiet_end IS NULL))` | Horario silencioso completo o ninguno. |

Un usuario sin fila tiene los valores por defecto (recordatorios prendidos, empujoncitos apagados, sin horario silencioso); la fila se crea al guardar por primera vez. No hace falta migración de datos.

#### `notification_deliveries`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `user_id` | `UUID` | FK → `users.id` (`ON DELETE CASCADE`) |
| `kind` | `VARCHAR(32)` | `NOT NULL`: `reminder`, `expenses_nudge` o `habits_nudge`. |
| `ref_key` | `VARCHAR(80)` | `NOT NULL`. Qué se avisó: `<reminderId>:<YYYY-MM-DD>:<HH:MM>:<minutos de anticipación>` (la ocurrencia, con la hora y la anticipación de ese momento) o `<YYYY-MM-DD>` (el día local del empujoncito). |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()`, indexado |
| *Constraint* | `PRIMARY KEY(user_id, kind, ref_key)` | Cada aviso se registra **antes** de enviarse (`INSERT … ON CONFLICT DO NOTHING`) y solo se envía si la fila es nueva: repetir el tick o dos ticks simultáneos nunca lo duplican. Si ningún dispositivo lo aceptó por una falla pasajera, la fila se borra para que otro tick lo reintente (CU-18). |

Cada tick borra las filas de más de 30 días. La migración `0009` crea las dos tablas y la columna `reminders.notify_before_minutes`; no toca datos existentes.

---

### 2.6. Tablas del Módulo Grupos (CU-22)

Migración `0013_expense_groups`. Acá las filas no son de un usuario sino de un **grupo**: no llevan `user_id` propio y el acceso se decide por la membresía (ver CU-22).

#### `expense_groups`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `name` | `VARCHAR(60)` | `NOT NULL` |
| `invite_token_hash` | `TEXT` | `UNIQUE`, nullable (SHA-256 del token de invitación; el token no se guarda) |
| `invite_expires_at` | `TIMESTAMPTZ` | Nullable |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

#### `group_members`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK (es el `memberId` de la API) |
| `group_id` | `UUID` | FK → `expense_groups.id` (`ON DELETE CASCADE`) |
| `user_id` | `UUID` | FK → `users.id` (`ON DELETE RESTRICT`), indexado |
| `role` | `VARCHAR(16)` | `NOT NULL CHECK (role IN ('admin', 'member'))` |
| `left_at` | `TIMESTAMPTZ` | Nullable. Con valor, salió del grupo; volver a unirse reactiva la misma fila. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| *Constraints* | | `UNIQUE(group_id, user_id)`, `UNIQUE(group_id, id)` (para las FK compuestas) y un solo admin por grupo (índice único parcial sobre `group_id` `WHERE role = 'admin'`) |

#### `group_expenses`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `group_id` | `UUID` | FK → `expense_groups.id` (`ON DELETE CASCADE`) |
| `description` | `VARCHAR(160)` | `NOT NULL` |
| `amount` | `NUMERIC(14, 2)` | `NOT NULL CHECK (amount > 0)` |
| `currency` | `CHAR(3)` | `NOT NULL CHECK (currency IN ('ARS', 'USD'))` |
| `occurred_at` | `DATE` | `NOT NULL` (`date` en la API) |
| `paid_by_member_id` | `UUID` | `NOT NULL`; FK compuesta `(group_id, paid_by_member_id)` → `group_members` |
| `created_by_member_id` | `UUID` | `NOT NULL`; FK compuesta igual. Quién lo anotó (permisos) |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |
| *Constraint / índice* | | `UNIQUE(group_id, id)`; índice `(group_id, occurred_at DESC)` |

#### `group_expense_shares`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `group_id` | `UUID` | `NOT NULL` |
| `expense_id` | `UUID` | FK compuesta `(group_id, expense_id)` → `group_expenses` (`ON DELETE CASCADE`) |
| `member_id` | `UUID` | FK compuesta `(group_id, member_id)` → `group_members` |
| `amount` | `NUMERIC(14, 2)` | `NOT NULL CHECK (amount >= 0)` (repartir 0,01 entre 3 deja partes en 0) |
| *Constraint* | | `PRIMARY KEY(expense_id, member_id)` |

#### `group_payments`
| Columna | Tipo | Restricciones / Notas |
| :--- | :--- | :--- |
| `id` | `UUID` | PK |
| `group_id` | `UUID` | FK → `expense_groups.id` (`ON DELETE CASCADE`), indexado |
| `from_member_id` / `to_member_id` | `UUID` | `NOT NULL`; FK compuestas → `group_members`; `CHECK (from_member_id <> to_member_id)` |
| `amount` | `NUMERIC(14, 2)` | `NOT NULL CHECK (amount > 0)` |
| `currency` | `CHAR(3)` | `NOT NULL CHECK (currency IN ('ARS', 'USD'))` |
| `occurred_at` | `DATE` | `NOT NULL` |
| `created_by_member_id` | `UUID` | `NOT NULL`; FK compuesta → `group_members` |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` |

Las FK compuestas garantizan que pagador, participantes y autor son del mismo grupo. Las que apuntan a `group_members` son `NO ACTION` (no `RESTRICT`), para que borrar un grupo se lleve todo en cascada.

---

## 3. Contratos de API REST (`/api/v1`)

### Convenciones
- El JSON de la API usa camelCase; la base de datos usa snake_case.
- Respuestas exitosas: `{ "data": ... }` (y `"meta"` cuando haya paginación o totales).
- Respuestas de error (centralizadas por `errorHandler`):
  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "El monto debe ser mayor a cero.",
      "details": []
    }
  }
  ```
- **Log de errores inesperados:** una línea JSON `{ event, errors }` (el error y sus causas) escrita por `logError` (`core/errors/log-error.ts`), para los errores no controlados de la API, los del pool de la base y las fallas de cotización y de foto de perfil. Lleva nombre, código, restricción, tabla, SQL con placeholders, estado HTTP y stack. **Nunca** los `params` del SQL ni el `detail` de Postgres (ahí viajan emails, hashes y demás valores), ni el mensaje de los errores de la base. En los demás mensajes se ocultan los emails, claves, tokens, firmas y credenciales en URL que puedan repetir.
- **Respuestas de `DELETE`:** `200` con cuerpo cuando la respuesta informa qué pasó (archivado o eliminado: categorías de Gastos y hábitos); `204` sin cuerpo en el resto.
- Autenticación: Header `Authorization: Bearer <access_token>`. Todos los endpoints privados extraen `userId` únicamente del JWT verificado (nunca del body/query). El access token dura 15 min y el client lo guarda solo en memoria.
- **Refresh token:** JWT con `jti` de 30 días que viaja en la cookie `refresh_token` (`httpOnly`, `SameSite=Lax`, `Secure` en producción, `path=/api/v1/auth`); el JS de la página nunca lo ve y no aparece en el body. Register, login, Google y refresh lo setean; logout y un refresh rechazado por sesión inválida (`401 UNAUTHORIZED`) lo borran (un fallo transitorio `500` de base de datos conserva la cookie). Client y API viven bajo el mismo dominio.
- **Códigos de error** (`error.code`): `VALIDATION_ERROR` 400 (también `415` u otro `4xx` cuando no se puede leer el cuerpo: charset o codificación no soportados, gzip corrupto, request abortada; "No se pudo leer el cuerpo del pedido."), `INVALID_JSON` 400, `INVALID_TOKEN` 400, `UNAUTHORIZED` 401, `FORBIDDEN` 403 (sin permiso para la acción, CU-22), `EMAIL_NOT_VERIFIED` 403, `FORBIDDEN_ORIGIN` 403, `NOT_FOUND` 404 (también rutas inexistentes), `CONFLICT` 409, `PAYLOAD_TOO_LARGE` 413, `RATE_LIMITED` 429, `INTERNAL_ERROR` 500, `UPSTREAM_ERROR` 502, `SERVICE_UNAVAILABLE` 503 (integración no configurada), `RATE_UNAVAILABLE` 503 (sin cotización disponible), `DEMO_ACCOUNT` 403 (acción no disponible en una cuenta demo, CU-19).
- **Email sin verificar:** los routers privados (`/users`, `/expenses`, `/habits`, `/reminders`, `/exchange-rates`, `/notifications`, salvo la clave pública, y `/groups`) consultan `users.email_verified` en cada request (middleware `requireVerified`, después de `requireAuth`; no es un claim del JWT, así nunca queda desactualizado). Si es `false` responden `403` con `{ "error": { "code": "EMAIL_NOT_VERIFIED", "message": "Verificá tu email para continuar." } }`. Las rutas `/auth/*` no se ven afectadas: el usuario sin verificar inicia sesión y refresca normalmente.
- **Hardening y seguridad HTTP (obligatorio en `server/`):**
  - **Contraseñas:** hasheadas con **`bcryptjs`** (implementación JS pura, sin binarios nativos, apta para Vercel Serverless) con cost >= 12; `password_hash` nunca se serializa en respuestas ni logs. La validación exige entre 8 caracteres y un máximo de **72 bytes UTF-8** (el límite real de `bcryptjs`, evitando truncado silencioso con tildes o emojis).
  - **CORS estricto:** allowlist explícita mediante `CORS_ALLOWED_ORIGINS` (en desarrollo solo el origen/puerto específico del cliente, ej. `http://localhost:5173`; en producción solo el dominio exacto de producción, `https://modular-hub.matuserafini.com`). Además, un middleware (`origin-guard`) responde `403 FORBIDDEN_ORIGIN` a todo pedido con `Origin` fuera de la lista que tampoco sea el propio origen de la API (protocolo + `Host`, que depende de `trust proxy`); los pedidos sin `Origin` pasan. Sin esto `cors` solo omitiría los headers y la request se ejecutaría igual.
  - **Validación estricta de payloads:** todos los `body`, `query` y `params` pasan por esquemas **Zod** que descartan propiedades desconocidas, junto con límite de tamaño en `express.json({ limit: '100kb' })`.
  - **Protección adicional:** `helmet` para headers de seguridad HTTP en la API, cabeceras de seguridad HTTP en los estáticos/SPA de Vercel (`scripts/build-vercel.mjs`: `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` y `Content-Security-Policy` con `frame-ancestors 'none'`), y rate limiting en rutas de autenticación (`/auth/login`, `/auth/register`, `/auth/google`, `/auth/refresh`, `/auth/verify-email`, `/auth/resend-verification`, `/auth/forgot-password`, `/auth/reset-password`): `AUTH_RATE_LIMIT_MAX` (default 20) pedidos cada 15 min por IP y por ruta (`/auth/refresh` tolera 10 veces más, porque el client lo llama en cada carga de página), con contadores en la tabla `rate_limits`. Si la base del limitador falla, cada falla se loguea como JSON `{ "event": "auth.rate_limit.store_error", "name": "<limitador>" }` (sin IP, usuario ni email) y, en los limitadores que mandan mails (`/auth/resend-verification`, tanto el de IP como el tope por usuario, y el de IP de `/auth/forgot-password`; el tope por cuenta de la recuperación, en cambio, falla en silencio: no envía pero responde el mismo `202`, para no revelar si la cuenta existe), el pedido se corta con `503 SERVICE_UNAVAILABLE` ("No se pudo procesar el pedido. Probá de nuevo en unos minutos.") sin enviar nada (opción `failClosed`); en los demás (login, registro, Google, refresh, verify-email, reset-password) el pedido sigue sin contarse. Excedido: `429 RATE_LIMITED`.
  - **Proxy:** `trust proxy` activado (en Vercel la IP real llega por `X-Forwarded-For`).

### Endpoints

| Módulo | Método y Ruta | Propósito |
| :--- | :--- | :--- |
| **Sistema** | `GET /api/v1/health` | Público. `200 { data: { status: 'ok', db: 'up' } }`; con la base caída, `503 { status: 'degraded', db: 'down' }`. |
| **Auth** | `POST /api/v1/auth/register` | Registro email + contraseña + seeding atómico de categorías y módulos. `201` con `{ user, accessToken }` y el refresh en cookie. |
| **Auth** | `POST /api/v1/auth/login` | Login email + contraseña → `{ user, accessToken }` en el body y el Refresh JWT en la cookie. |
| **Auth** | `POST /api/v1/auth/google` | Verifica `idToken` de Google OAuth, crea usuario (con seeding si es nuevo, `201`) o inicia sesión (`200`). Sin `GOOGLE_CLIENT_ID` responde `503`; si Google rechaza el token, `401`. Si el alta choca porque el `email` o el `googleId` ya existen, entra a la cuenta de ese `googleId` o responde `401`; cualquier otra violación de unicidad no se trata como rechazo (`500`). |
| **Auth** | `POST /api/v1/auth/refresh` | Lee el Refresh Token de la cookie, lo rota y emite nuevo Access Token. Un token rotado hace menos de 30 s se acepta otra vez y emite otra sesión (respuesta abortada por navegación, dos pestañas); reusarlo después se trata como robo y borra todos los refresh tokens del usuario. Si la fila desaparece mientras se rota (un logout simultáneo la borró), responde 401 sin cerrar las demás sesiones. El uso de la ventana de gracia y la detección de robo dejan un aviso en los logs (JSON con `event` y `userId`, nunca el token). |
| **Auth** | `POST /api/v1/auth/logout` | Borra el Refresh Token actual y la cookie; responde `204` (un token cerrado nunca entra en la ventana de gracia). |
| **Auth** | `POST /api/v1/auth/verify-email` | Público (sin access token), con rate limit. Body `{ token }`. Token válido → marca `email_verified = true`, borra el token y responde `200 { data: { emailVerified: true } }`. Desconocido, usado o vencido → `400 INVALID_TOKEN` ("El link de verificación no es válido o venció. Pedí uno nuevo.") sin cambiar nada. |
| **Auth** | `POST /api/v1/auth/resend-verification` | Requiere access token (se chequea antes de cualquier límite: sin token → `401` sin consumir cupo). Límites por usuario: 60 s desde el último mail enviado (registro o reenvío) y 5 reenvíos por hora; la espera y la emisión del token corren bajo un candado por usuario (`pg_try_advisory_xact_lock`): si llega otro reenvío mientras el primero tiene el candado, responde `429` al instante con la espera completa, así dos reenvíos simultáneos mandan un solo mail y dejan un solo token válido; excedido → `429 RATE_LIMITED` con header `Retry-After` (segundos que faltan), sin emitir ni enviar nada. Sin verificar → primero guarda el token nuevo en DB, después envía el mail con Resend (fuera de la transacción) y, si el envío salió, borra los tokens anteriores y responde `204`. Si Resend falla → borra el token nuevo y responde `502 UPSTREAM_ERROR` ("No se pudo enviar el email. Probá de nuevo."): el link anterior sigue válido, la espera de 60 s no se reinicia y el intento no gasta uno de los 5 reenvíos por hora. Ya verificado → `204` sin enviar. Sin mailer configurado (sin `RESEND_API_KEY` fuera de desarrollo) → `503 SERVICE_UNAVAILABLE` ("El envío de emails no está configurado."). Una cuenta demo recibe `403 DEMO_ACCOUNT` (se chequea justo después de la autenticación, sin consumir cupo). |
| **Auth** | `POST /api/v1/auth/forgot-password` | Público (sin access token). Body `{ email }`. Siempre responde `202 { data: { message: "Si existe una cuenta con ese email, te mandamos un link para restablecer la contraseña." } }` si el email es válido, exista o no la cuenta, sea de contraseña, solo de Google o sin verificar, para no revelar qué emails están registrados. Si la cuenta existe y no hay límite en curso, primero guarda el token nuevo, después manda el mail (link `${APP_URL}/reset-password?token=<token>`, vence en 30 minutos) y, si el envío salió, borra los tokens anteriores de ese usuario; si Resend falla o no hay mailer configurado, borra el token nuevo (los anteriores siguen sirviendo) e igual responde `202` (el fallo solo se loguea, sin el token). Así un mail enviado nunca lleva un link que no se guardó. Todo esto corre bajo un candado por cuenta (`pg_try_advisory_xact_lock`) que repite el chequeo de la espera: un pedido simultáneo para la misma cuenta no envía nada y responde el mismo `202`, así dos pedidos a la vez no se borran los tokens entre sí. Límites por cuenta: 60 s desde el último mail y 5 por hora; excedidos responden el mismo `202` sin enviar nada (nunca `429`, porque lo revelaría). Si falla el contador por cuenta o la consulta de la espera, también responde el mismo `202` sin enviar (se loguea `auth.rate_limit.store_error`; un `503` solo para cuentas existentes revelaría que existen). El tiempo de respuesta de una cuenta existente es algo mayor (espera el envío); es una diferencia residual conocida. El rate limit por IP, que no depende de la cuenta, **corta** si falla el limitador: `429 RATE_LIMITED` al excederlo, `503 SERVICE_UNAVAILABLE` si falla la base del limitador. Email inválido → `400 VALIDATION_ERROR`. Si el email es el de una cuenta demo (CU-19) responde `403 DEMO_ACCOUNT` sin enviar nada (esos emails son sintéticos, no revela nada privado). |
| **Auth** | `POST /api/v1/auth/reset-password` | Público (sin access token), con rate limit por IP (si falla el limitador, el pedido sigue). Body `{ token, password }` (la contraseña sigue las reglas del registro: 8 caracteres a 72 bytes UTF-8). Token válido → en una transacción lo consume (un solo uso), guarda la contraseña nueva (también para cuentas solo de Google), marca `email_verified = true` (el link prueba que el email es suyo), borra **todos** los refresh tokens del usuario y sus tokens de verificación pendientes, y responde `200 { data: { message: "Tu contraseña se actualizó. Iniciá sesión con la nueva." } }` sin abrir sesión. Desconocido, usado o vencido → `400 INVALID_TOKEN` ("El link para restablecer la contraseña no es válido o venció. Pedí uno nuevo.") sin cambiar nada. |
| **Auth** | `POST /api/v1/auth/demo` | Público (sin access token). Body opcional `{ timezone? }` (zona IANA validada; por defecto `America/Argentina/Buenos_Aires`; propiedades desconocidas descartadas). Crea **una cuenta demo nueva por pedido** (CU-19) con el seeding de CU-01 más datos de muestra, en dos transacciones (primero el usuario; después el seeding y la sesión), y responde `201 { data: { user, accessToken } }` con el refresh en la cookie, igual que el registro. `user.demoExpiresAt` (ISO 8601) solo aparece en cuentas demo (en las reales no está la clave) y la sesión no sobrepasa ese instante. Límite por IP: 5 pedidos por hora (`429 RATE_LIMITED`, "Ya creaste varias cuentas demo. Probá de nuevo en un rato."; si falla la base del limitador, `503 SERVICE_UNAVAILABLE` sin crear nada). Tope global: con 200 cuentas demo vigentes (`demo_expires_at` en el futuro) responde `503 SERVICE_UNAVAILABLE` ("Hay muchas cuentas demo en uso ahora. Probá de nuevo en unas horas.") sin crear nada; ese `503` no gasta uno de los 5 intentos por hora (cualquier otro resultado sí). El conteo y la inserción del usuario corren en una primera transacción bajo un candado (`pg_advisory_xact_lock`) para que pedidos simultáneos no pasen el tope; el seeding y la sesión corren después, sin el candado, y si fallan se borra el usuario recién creado. |
| **Users** | `GET /api/v1/users/me` | Obtiene perfil, preferencias (`baseCurrency`, `timezone`, `theme`, `cardPaymentMode`, `iibbRate`) y módulos activos. |
| **Users** | `PATCH /api/v1/users/me` | Actualiza nombre, `baseCurrency`, `timezone`, `theme`, `cardPaymentMode`, `iibbRate`. |
| **Users** | `POST /api/v1/users/me/avatar` | Sube foto de perfil a Cloudinary (máx. 2 MB, `413` si la supera; PNG, JPEG o WebP, el tipo se detecta por los primeros bytes y no por el `Content-Type`) y guarda `avatarUrl`. Sin `CLOUDINARY_URL`, o con un valor inválido (se ignora con un aviso que no muestra el valor), responde 503; el resto de la API funciona igual. Una cuenta demo recibe `403 DEMO_ACCOUNT` antes de procesar el archivo (nada sale hacia Cloudinary). |
| **Users** | `PATCH /api/v1/users/me/modules/:moduleKey` | Activa o desactiva un módulo (`expenses`, `habits`, `splits`, `payments`, `reminders`, `groups`). |
| **Gastos** | `GET /api/v1/expenses/categories` | Lista categorías activas del usuario (filtrable por `type=expense\|income`). |
| **Gastos** | `POST /api/v1/expenses/categories` | Crea categoría personalizada (`name`, `type`, `icon`, `color`, `description?`). |
| **Gastos** | `PATCH /api/v1/expenses/categories/:id` | Edita **cualquier** categoría del usuario, también las archivadas (`name`, `icon`, `color`, `description?`). |
| **Gastos** | `DELETE /api/v1/expenses/categories/:id` | Elimina si no tiene movimientos; archiva (`archived_at`) si ya tiene historial. |
| **Gastos** | `GET /api/v1/expenses/transactions` | Lista movimientos filtrables por `month=YYYY-MM`, `type`, `categoryId`. |
| **Gastos** | `POST /api/v1/expenses/transactions` | Registra gasto o ingreso; si `currency !== baseCurrency` (solo USD con base ARS), aplica cotización oficial + impuestos de tarjeta (o tasa manual) y guarda snapshot con desglose. Un monto convertido que no entra en `NUMERIC(14, 2)` responde `400 VALIDATION_ERROR` (al crear y al editar). |
| **Gastos** | `PATCH /api/v1/expenses/transactions/:id` | Edita monto, moneda, cotización manual, categoría, descripción o fecha. Un `exchangeRate` sobre un movimiento en moneda base → `400 VALIDATION_ERROR` ("Un movimiento en la moneda base no lleva cotización."). |
| **Gastos** | `DELETE /api/v1/expenses/transactions/:id` | Elimina un movimiento validando `user_id`. |
| **Gastos** | `GET /api/v1/expenses/reports/monthly?month=YYYY-MM` | Balance neto, total ingresos, total gastos y desglose por categoría en moneda base, más `excludedCount` y `otherCurrencies` para los movimientos guardados con otra moneda base (CU-09). |
| **Divisas** | `GET /api/v1/exchange-rates?from=USD&to=ARS&type=oficial` | Devuelve la cotización oficial desde cache DB (TTL 60 min; si venció la refresca desde DolarApi con un timeout de 3 s). Si la API falla y hay un valor previo, lo devuelve con `stale: true`; si no hay ninguno, `503 RATE_UNAVAILABLE`. Solo existe el par `USD`→`ARS` tipo `oficial`. Devuelve la cotización oficial **sin** impuestos de tarjeta: según las preferencias del usuario los aplica el client para la vista previa y el server al guardar el movimiento. |
| **Hábitos** | `GET /api/v1/habits?date=YYYY-MM-DD` | Lista hábitos activos con estado del día (`doneToday`), matriz de últimos 7 días (`week`), racha actual y mejor racha. `meta.date` informa la fecha de referencia. Una fecha futura → `400 VALIDATION_ERROR`. |
| **Hábitos** | `POST /api/v1/habits` | Crea hábito (`name`, `groupName`, `icon`, `color`, `frequencyType`, `targetDays`). |
| **Hábitos** | `PATCH /api/v1/habits/:id` | Edita hábito del usuario. |
| **Hábitos** | `DELETE /api/v1/habits/:id` | Archiva o elimina hábito del usuario. |
| **Hábitos** | `POST /api/v1/habits/:id/toggle` | Marca o desmarca cumplimiento para una fecha local (`date`, default "hoy" en `users.timezone`); desmarcar borra el registro del día. Una fecha futura, o marcar un día que no le toca al hábito, responde `400 VALIDATION_ERROR`; desmarcar un día que no toca sí se puede. |
| **Recordatorios** | `GET /api/v1/reminders` | Lista todos los recordatorios del usuario (más viejos primero), cada uno con `completions`: las fechas de ocurrencia tachadas entre 60 días atrás y 60 días adelante. `meta.today` es "hoy" en `users.timezone`; el client arma las secciones con esa fecha. Query opcional `from` y `to` (`YYYY-MM-DD`, van juntas, para el calendario de CU-20): la lista es la misma, pero `completions` trae las fechas tachadas de ese rango (inclusivo) en lugar de la ventana de 60 días. Una sola de las dos, una fecha inválida, `from` posterior a `to` o un rango de más de 62 días → `400 VALIDATION_ERROR` ("Indicá un rango de fechas válido de hasta 62 días."). Sin `from` ni `to` responde igual que siempre. |
| **Recordatorios** | `POST /api/v1/reminders` | Crea (`201`). Body: `title`, `notes?`, `date?`, `time?`, `recurrence` (`none` por defecto \| `daily` \| `weekly` \| `monthly`), `weekdays?` (obligatorio si es semanal), `notifyBeforeMinutes?` (entero de 0 a 1440 o `null` = sin aviso; por defecto `0`, a su hora). Si se repite, `date` es obligatoria. `categoryId?` (UUID de una categoría propia o `null`; por defecto sin categoría; ajena o inexistente → `400 VALIDATION_ERROR`, "Elegí una categoría válida.", igual en el `PATCH`). Las respuestas incluyen `notifyBeforeMinutes` y `categoryId`. |
| **Recordatorios** | `GET /api/v1/reminders/categories` | Lista las categorías del usuario por nombre: `{ id, name, color }`. |
| **Recordatorios** | `POST /api/v1/reminders/categories` | Crea (`201`). Body `{ name, color }`. Nombre repetido (sin distinguir mayúsculas) → `409 CONFLICT` ("Ya tenés una categoría con ese nombre."). |
| **Recordatorios** | `PATCH /api/v1/reminders/categories/:id` | Edita `name` y/o `color`; mismo `409`. Ajena o inexistente → `404` ("Categoría no encontrada."). |
| **Recordatorios** | `DELETE /api/v1/reminders/categories/:id` | Borrado físico, `204`. Sus recordatorios **no se borran**: quedan sin categoría. Ajena o inexistente → `404`. |
| **Recordatorios** | `PATCH /api/v1/reminders/:id` | Edición parcial. Se valida el resultado completo (los campos no enviados conservan su valor). Cambiar la recurrencia o la fecha **no borra** nada en silencio: las marcas y `doneAt` se conservan (una marca que ya no coincide con una ocurrencia simplemente no se ve). `weekdays` se descarta si la recurrencia resultante no es semanal. |
| **Recordatorios** | `DELETE /api/v1/reminders/:id` | Borrado físico con sus marcas. `204` sin cuerpo. |
| **Recordatorios** | `POST /api/v1/reminders/:id/complete` | Body `{ date? }`. Marca hecha una ocurrencia (recurrente: `date` obligatoria, debe ser una ocurrencia y no futura) o el recordatorio único (la `date` se ignora). Idempotente: repetirlo no cambia nada. `200` con el recordatorio. |
| **Recordatorios** | `DELETE /api/v1/reminders/:id/complete?date=YYYY-MM-DD` | Deshace la marca (recurrente: `date` obligatoria). Idempotente. `200` con el recordatorio. |
| **Notificaciones** | `GET /api/v1/notifications/vapid-public-key` | Público (sin access token). `200 { data: { publicKey } }` con la clave pública VAPID, para que el client se suscriba; es la única fuente (el client no la lleva en una variable propia). Sin claves VAPID válidas → `503 SERVICE_UNAVAILABLE` ("Las notificaciones todavía no están configuradas en el servidor."). |
| **Notificaciones** | `POST /api/v1/notifications/subscriptions` | Body = la `PushSubscription` del navegador (`{ endpoint, keys: { p256dh, auth } }`; `endpoint` es una URL `https` sin puertos no estándar ni credenciales embebidas de un servicio de push conocido —`fcm.googleapis.com`, `updates.push.services.mozilla.com`, `*.push.apple.com` o `*.notify.windows.com`—, y `p256dh` / `auth` son claves base64url válidas de 65 y 16 bytes respectivamente, si no `400`; las propiedades desconocidas, como `expirationTime`, se descartan). Con rate limit por usuario y tope de dispositivos activos (**10** en cuentas normales, **2** en cuentas demo): si el usuario ya alcanzó su tope y registra un `endpoint` nuevo responde `409 CONFLICT` ("Alcanzaste el máximo de dispositivos con notificaciones activas."); actualizar un `endpoint` ya propio sigue permitido. Guarda el dispositivo del usuario (upsert por `endpoint`: repetirlo no duplica; si el `endpoint` era de otro usuario, pasa al usuario actual y `failure_count` vuelve a 0) y responde `201 { data: { id } }`. Sin claves VAPID → `503`. |
| **Notificaciones** | `GET /api/v1/notifications/subscriptions` | `200 { data: [{ id, label, createdAt, lastSuccessAt, endpointHash }] }`: los dispositivos del usuario, los más viejos primero. `label` sale del user agent ("Chrome en Windows", "iPhone", "Dispositivo desconocido"); `endpointHash` es el SHA-256 (hex) del `endpoint`, para que el navegador reconozca el suyo. Nunca devuelve `endpoint`, claves ni user agent. Funciona aunque no haya claves VAPID. |
| **Notificaciones** | `DELETE /api/v1/notifications/subscriptions/:id` | Quita un dispositivo propio: `204`. Ajeno o inexistente → `404` ("Dispositivo no encontrado."); `id` que no es UUID → `400`. Funciona aunque no haya claves VAPID. |
| **Notificaciones** | `DELETE /api/v1/notifications/subscriptions` | Body o query `{ endpoint }`. Borra solo la suscripción propia con ese `endpoint`; `204` siempre, exista o no o sea ajena (idempotente, no revela nada). Sin `endpoint` válido → `400 VALIDATION_ERROR`. Funciona aunque no haya claves VAPID. |
| **Notificaciones** | `POST /api/v1/notifications/test` | Envía "Utilities Hub" / "¡Listo! Las notificaciones funcionan en este dispositivo." a todos los dispositivos del usuario y responde `200 { data: { sent, failed } }`. Un `404`/`410` del servicio push borra esa suscripción (cuenta como fallido); otro error suma 1 a `failure_count` y cuenta como fallido; un envío aceptado pone `failure_count = 0` y `last_success_at`. Límite: 5 pedidos cada 10 minutos por usuario (`429 RATE_LIMITED`). Sin claves VAPID → `503` (sin gastar cupo). Los logs (JSON) nunca llevan el `endpoint` ni las claves. |
| **Notificaciones** | `GET /api/v1/notifications/preferences` | `200 { data: preferencias }`: `{ enabled, remindersEnabled, expensesNudgeEnabled, expensesNudgeTime, habitsNudgeEnabled, habitsNudgeTime, quietStart, quietEnd }` (horas `HH:MM`; sin fila, los valores por defecto). Funciona aunque no haya claves VAPID. |
| **Notificaciones** | `PATCH /api/v1/notifications/preferences` | Edición parcial (al menos un campo; los demás conservan su valor) y `200` con las preferencias completas. Hora que no es `HH:MM` → `400` ("La hora debe tener el formato HH:MM."); solo un extremo del horario silencioso, o inicio igual al fin → `400` ("Completá el inicio y el fin del horario silencioso." / "El horario silencioso no puede empezar y terminar a la misma hora."), sin guardar nada. |
| **Notificaciones** | `POST /api/v1/internal/notifications/tick` | **Público, sin JWT**, solo para QStash. Exige la cabecera `Upstash-Signature` válida sobre el cuerpo crudo (`@upstash/qstash` `Receiver` con `QSTASH_CURRENT_SIGNING_KEY` y `QSTASH_NEXT_SIGNING_KEY`). Sin las dos claves → `503 SERVICE_UNAVAILABLE`; firma ausente o inválida → `401 UNAUTHORIZED` sin ejecutar nada. Firma válida → corre `purgeDemoAccountsJob` primero (borra las cuentas demo vencidas, CU-19), las tareas de avisos de CU-18 (recordatorios, empujoncito de gastos, empujoncito de hábitos), la limpieza de avisos viejos y `purgeRateLimitsJob` (borra filas vencidas de `rate_limits`) con la hora actual, loguea `{ "event": "notifications.tick", "jobs": N }` y responde `200 { data: { ok: true } }`. Una tarea que falla se loguea (`{ "event": "notifications.job_failed", "job": "<nombre>", "error": "<tipo de error>" }`, nunca el mensaje) y no frena a las demás; el tick igual responde `200`. Repetir la llamada no duplica avisos (`notification_deliveries`). Sin claves VAPID las tareas no envían nada. El cuerpo se lee crudo solo en esta ruta; el resto de la API sigue con `express.json`. |
| **Grupos** | `GET /api/v1/groups` | Mis grupos (solo donde soy miembro activo), del más viejo al más nuevo: `id`, `name`, `isAdmin`, `memberCount` (activos) y `net: { ARS, USD }` (mi saldo). Todas las rutas de Grupos usan `requireAuth`, `requireVerified` y `rejectDemo` (CU-22). |
| **Grupos** | `POST /api/v1/groups` | Body `{ name }` (1 a 60). Crea el grupo con quien lo pide como único admin; `201` con el detalle. |
| **Grupos** | `GET /api/v1/groups/:id` | Detalle: `id`, `name`, `isAdmin`, `myMemberId`, `inviteExpiresAt` (solo para el admin y con un link vigente; si no `null`), `members: [{ id, name, avatarUrl, role, active }]` (también los que salieron), `balances: { ARS, USD }` con `[{ memberId, net }]` (incluye a quienes salieron, en `0.00`), `transfers: { ARS, USD }` con `[{ fromMemberId, toMemberId, amount }]` y `currenciesWithEntries?` (las monedas con algún gasto o pago, aunque sus saldos estén en cero; el server siempre lo envía, opcional para un client nuevo contra un server anterior). |
| **Grupos** | `PATCH /api/v1/groups/:id` | Solo admin. Body `{ name }`; `200` con el detalle. |
| **Grupos** | `DELETE /api/v1/groups/:id` | Solo admin. Borra el grupo con sus miembros, gastos y pagos, para todos; `204`. |
| **Grupos** | `POST /api/v1/groups/:id/invitation` | Solo admin. Genera el link (vence a los 7 días) e invalida el anterior; `201 { data: { token, expiresAt } }`. Es la única vez que se ve el token. |
| **Grupos** | `DELETE /api/v1/groups/:id/invitation` | Solo admin. Cancela el link; `204` haya o no uno. |
| **Grupos** | `POST /api/v1/groups/invitations/preview` | Body `{ token }`. `200 { data: { groupId, name, adminName, memberCount, alreadyMember } }`. Un body mal formado responde como una invitación inválida (`400 INVALID_TOKEN`). Rate limit por usuario: 30 pedidos cada 15 minutos, compartido con `accept`. |
| **Grupos** | `POST /api/v1/groups/invitations/accept` | Body `{ token }`. Se une (o reactiva su membresía) y responde `200 { data: { groupId } }`; si ya era miembro, lo mismo sin cambiar nada. Mismo `400 INVALID_TOKEN` y mismo rate limit que `preview`. |
| **Grupos** | `POST /api/v1/groups/:id/leave` | Salir del grupo; `204`. |
| **Grupos** | `DELETE /api/v1/groups/:id/members/:memberId` | Solo admin. Saca a un miembro; `204`. Si ya había salido, `204` sin cambiar nada; si es el admin, `409`. |
| **Grupos** | `GET /api/v1/groups/:id/entries` | Query `cursor?` (opaco) y `limit` (1 a 100, por defecto 20). Gastos y pagos en una sola lista, los más nuevos primero (por fecha y, dentro del día, por alta): `{ data: [...], meta: { nextCursor } }` (`null` en la última página). Cada uno trae `kind` (`expense` \| `payment`), `id`, `amount`, `currency`, `date`, `createdByMemberId`, `canEdit` y `canDelete`; los gastos además `description`, `paidByMemberId` y `shares: [{ memberId, amount }]`; los pagos `fromMemberId` y `toMemberId`. |
| **Grupos** | `POST /api/v1/groups/:id/expenses` | Body `{ description, amount, currency, date, paidByMemberId, participantIds }`; `201` con el gasto (misma forma que en `entries`). |
| **Grupos** | `PATCH /api/v1/groups/:id/expenses/:expenseId` | Body completo, como el alta; `200` con el gasto y las partes recalculadas. |
| **Grupos** | `DELETE /api/v1/groups/:id/expenses/:expenseId` | Solo admin; `204`. |
| **Grupos** | `POST /api/v1/groups/:id/payments` | Body `{ amount, currency, date, fromMemberId, toMemberId }`; `201` con el pago. |
| **Grupos** | `PATCH /api/v1/groups/:id/payments/:paymentId` | Body completo, como el alta; `200` con el pago. |
| **Grupos** | `DELETE /api/v1/groups/:id/payments/:paymentId` | Solo admin; `204`. |

Variables de entorno de notificaciones (todas opcionales; si faltan o son inválidas se ignoran con un aviso que no muestra el valor, y esa función responde `503`): `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` (par VAPID, en base64url; se necesitan las dos), `VAPID_SUBJECT` (`mailto:` o `https:`; por defecto `mailto:` con la dirección de `MAIL_FROM`, o `mailto:no-reply@matuserafini.com`), `QSTASH_CURRENT_SIGNING_KEY` y `QSTASH_NEXT_SIGNING_KEY` (claves de firma de QStash; se necesitan las dos).

---

## 4. Historias de Usuario y Casos de Uso

### Historias de Usuario Principales
1. **HU-01:** Como usuario, quiero registrarme con email/contraseña o con mi cuenta de Google sin fricción, para empezar a usar mis módulos desde PC o celular.
2. **HU-02:** Como usuario, quiero tener categorías prearmadas básicas al crear mi cuenta (alquiler, impuestos, luz, gas, comida, sueldo, etc.), para comenzar a cargar movimientos sin configurar todo desde cero.
3. **HU-03:** Como usuario, quiero poder crear categorías personalizadas (tanto de gastos como de ingresos) y **editar todas las categorías existentes** eligiendo nombre, ícono y color, para distinguirlas a mi gusto.
4. **HU-04:** Como usuario, quiero cargar gastos e ingresos manuales (mensuales o eventuales) con fecha editable, y si cargo un gasto en otra moneda (ej. USD) ver al instante cuánto me va a costar en pesos con los impuestos de la tarjeta (IVA, IIBB y, si pago en pesos, percepción de Ganancias), con su desglose, guardando ese snapshot.
5. **HU-05:** Como usuario, quiero ver mi balance rápido, distribución por categorías y reporte mensual para entender en qué se va mi dinero.
6. **HU-06:** Como usuario, quiero crear hábitos, tildar mi cumplimiento diario en un toque y ver mis rachas reales según mi zona horaria.
7. **HU-07:** Como usuario, quiero activar o desactivar módulos según lo que necesite y navegar con un sidebar consistente tanto en escritorio como en mobile.
8. **HU-08:** Como usuario, quiero cargar cuánto gastó cada persona de un grupo y ver al instante quién le debe cuánto a quién, con un mensaje para copiar y pasar al grupo, sin guardar nada.
9. **HU-09:** Como usuario, quiero anotar cosas con fecha (un turno médico dentro de dos meses, algo de la semana que viene) y rutinas que se repiten, y ver qué vence, qué toca hoy y qué viene, para no olvidarme.

---

### Casos de Uso Detallados

#### CU-01 — Registro con Email y Contraseña + Seeding Inicial
- **Actor:** Visitante no autenticado.
- **Precondiciones:** Email no registrado previamente.
- **Flujo principal:**
  1. El usuario ingresa nombre, email y contraseña (entre 8 caracteres y 72 bytes UTF-8: bcrypt ignora lo que pasa de 72 bytes). El cliente envía también la `timezone` detectada por el navegador (`Intl.DateTimeFormat().resolvedOptions().timeZone`).
  2. El backend valida los datos con Zod y verifica que el email no exista.
  3. Hashea la contraseña con `bcryptjs` e inicia una **transacción DB**:
     - Crea el registro en `users` (`email_verified = false`, `base_currency = 'ARS'`).
     - Inserta `user_modules` (`expenses = true`, `habits = true`, `splits = true`, `payments = true`, `reminders = true`, `groups = true`).
     - Siembra las categorías iniciales atómicas en `expense_categories` (gastos e ingresos) asignadas a ese `user_id`.
  4. Genera Access Token + Refresh Token (guardando `token_hash` en `refresh_tokens`) y retorna los datos del usuario (`emailVerified: false`).
  5. Después de confirmar la transacción, genera un token de verificación (vence en 1 hora), guarda primero su hash en `email_verification_tokens`, envía con Resend (timeout de 5 s, fuera de la transacción), dentro de la misma request, el mail con el link `${APP_URL}/verify-email?token=<token>` y, si el envío falla, borra ese token nuevo (CU-12).
- **Flujos alternativos / Excepciones:**
  - *Email ya registrado:* retorna `409 Conflict` con mensaje claro.
  - *Contraseña débil o email inválido:* retorna `400 Validation Error`.
  - *Falla el envío del mail:* el registro igual responde `201`; el error se loguea como JSON `{ event: "auth.verification.send_failed", userId, reason }` (igual que en el reenvío, sin el token ni el contenido del mail), no queda token y el usuario puede pedir otro mail (CU-12).
  - *Sin `RESEND_API_KEY`:* en desarrollo el link se loguea con `console.info` para probar localmente; en producción se loguea un aviso sin el link.
- **Postcondiciones:** Usuario autenticado pero con el email sin verificar: solo ve la pantalla "Revisá tu correo" y los endpoints privados responden `403 EMAIL_NOT_VERIFIED` hasta que verifique (CU-12). Sus categorías editables quedan listas para cuando lo haga.

#### CU-02 — Inicio de Sesión (Email/Contraseña y Google OAuth)
- **Actor:** Usuario registrado o nuevo usuario vía Google.
- **Precondiciones:** Credenciales válidas o token de Google válido.
- **Flujo principal (Email):** Valida email/password contra `password_hash`, emite par JWT y redirige al Hub. Si el email todavía no está verificado, el login igual emite la sesión (`emailVerified: false`), pero el cliente muestra solo la pantalla "Revisá tu correo" (con reenviar y cerrar sesión) y los endpoints privados responden `403 EMAIL_NOT_VERIFIED` (CU-12).
- **Flujo principal (Google OAuth):**
  1. El cliente completa el flujo OAuth con Google y envía el `idToken` a `POST /api/v1/auth/google`.
  2. El backend verifica la firma y audiencia del token con Google.
  3. Si existe un usuario con ese `google_id` o `email`, lo vincula e inicia sesión; si no existe, crea el usuario y ejecuta el mismo **seeding atómico** de CU-01. Las cuentas de Google quedan con `email_verified = true` (Google ya verificó el email) y no reciben mail de verificación. Si la cuenta que se vincula por email tenía contraseña y **no** estaba verificada, se borra esa contraseña y se cierran sus sesiones: pudo crearla otra persona con ese email, y Google prueba quién es el dueño. La vinculación automática por email es intencional mientras Google sea el único proveedor externo y exige que el token de Google traiga `email_verified`; si se suma otro proveedor, se revisa esta regla.
- **Excepciones:** Credenciales inválidas → `401 Unauthorized` (mensaje y tiempo de respuesta iguales exista o no el email, para no revelar qué emails están registrados). Un email ya vinculado a **otra** cuenta de Google se rechaza con `401` (no se re-vincula en silencio). Al crear la cuenta, solo un choque de `email` o de `googleId` se responde así; otra violación de unicidad es un error (`500`) y no crea nada. Sin `GOOGLE_CLIENT_ID`, el endpoint de Google responde `503` y el resto de la app funciona igual.
- **Contraseña olvidada:** la pantalla de login ofrece "¿Olvidaste tu contraseña?" (CU-13).

#### CU-03 — Configurar Perfil y Preferencias
- **Actor:** Usuario autenticado.
- **Precondiciones:** Sesión activa.
- **Flujo principal:**
  1. El usuario abre Perfil/Configuración desde el pie del sidebar.
  2. Puede actualizar nombre, moneda base (`ARS`, `USD` o `EUR`; la multimoneda de CU-08 solo aplica con `ARS`), zona horaria, preferencias de tarjeta (modo de pago del resumen e IIBB), tema (`light`/`dark`) y foto de perfil (subida a Cloudinary).
  3. El sistema persiste los cambios y actualiza la interfaz inmediatamente.
- **Postcondiciones:** Nuevos gastos usan la nueva moneda base y el Habit Tracker usa la nueva zona horaria para calcular "hoy".

#### CU-04 — Gestionar Módulos Activos
- **Actor:** Usuario autenticado.
- **Precondiciones:** Sesión activa.
- **Flujo principal:**
  1. El usuario accede a "Gestionar módulos" en el sidebar.
  2. Activa o desactiva el switch de `Gastos`, `Hábitos`, `Dividir gastos`, `Cómo pagar`, `Recordatorios` o `Grupos`.
  3. El sistema llama a `PATCH /api/v1/users/me/modules/:moduleKey`.
  4. El sidebar y el Hub reflejan inmediatamente solo los módulos habilitados, sin borrar datos históricos de módulos desactivados.
- **Alcance:** un módulo desactivado solo se oculta en la interfaz; la API no se bloquea. (Sus avisos de CU-18 sí dejan de mandarse.)

#### CU-05 — Crear Categoría Personalizada (Gasto o Ingreso)
- **Actor:** Usuario autenticado.
- **Precondiciones:** Módulo `expenses` activo.
- **Flujo principal:**
  1. El usuario entra a la sección **Categorías** (en pestaña Gastos o Ingresos) y selecciona "Nueva categoría".
  2. Ingresa nombre, selecciona tipo (`expense` o `income`), elige un **ícono** del catálogo SVG, un **color** de la paleta (o selector hex válido) y opcionalmente una descripción (puede quedar en `null` y agregarse después).
  3. El backend valida con Zod (`icon` dentro del catálogo permitido, `color` hex `#RRGGBB`, `description` opcional/nullable, nombre único activo para ese usuario y tipo) y crea la categoría asociada exclusivamente a `user_id`.
- **Excepciones:** Nombre duplicado en el mismo tipo → `409 Conflict`.
- **Postcondiciones:** La nueva categoría aparece de inmediato en el selector de movimientos y reportes con su ícono y color.

#### CU-06 — Editar Cualquier Categoría (Incluidas las Prearmadas)
- **Actor:** Usuario autenticado.
- **Precondiciones:** Existe una categoría perteneciente al `user_id` del usuario (sea creada por el usuario o sembrada automáticamente en CU-01).
- **Flujo principal:**
  1. El usuario selecciona cualquier categoría (ej. `Comida` o `Alquiler`) y toca "Editar".
  2. Modifica su nombre, descripción (opcional/nullable), **ícono** SVG y/o **color**.
  3. El frontend envía `PATCH /api/v1/expenses/categories/:id`.
  4. El backend verifica estrictamente que `category.user_id === req.user.id`, valida los nuevos campos con Zod y actualiza el registro.
  5. También se pueden editar las categorías archivadas (siguen archivadas y fuera del listado activo); borrarlas sigue respondiendo 404.
- **Excepciones:** Categoría inexistente o perteneciente a otro usuario → `404 Not Found` (protección contra IDOR).
- **Postcondiciones:** Todos los movimientos pasados y futuros asociados a esa categoría reflejan inmediatamente el nuevo nombre, ícono y color sin alterar otros usuarios.

#### CU-07 — Archivar / Eliminar Categoría
- **Actor:** Usuario autenticado.
- **Precondiciones:** Categoría perteneciente al usuario.
- **Flujo principal:**
  1. El usuario solicita eliminar una categoría.
  2. Si la categoría **no** tiene movimientos asociados, el backend la elimina físicamente.
  3. Si **sí** tiene movimientos históricos, el backend realiza un soft-archive (`archived_at = now()`), ocultándola de los selectores de nuevos movimientos pero preservando su nombre/ícono/color en los reportes históricos.

#### CU-08 — Registrar Gasto o Ingreso (Moneda Base o Multimoneda)
- **Actor:** Usuario autenticado.
- **Precondiciones:** Al menos una categoría activa del tipo seleccionado.
- **Flujo principal:**
  1. El usuario abre el compositor inline (`+ Nuevo movimiento`).
  2. Selecciona tipo (`Gasto` o `Ingreso`), ingresa monto, moneda (`ARS`, `USD`, etc.), categoría, fecha (default hoy, editable), si es recurrente/mensual y **opcionalmente** una descripción (puede quedar en `null` para registrar gastos en segundos y completarse o editarse más adelante; si es `null`, la UI muestra el nombre de la categoría como título del movimiento).
  3. Si `currency !== base_currency`:
     - **Alcance v1:** la multimoneda existe solo para usuarios con `base_currency = 'ARS'`, y la única moneda extranjera es `USD`. Un usuario con otra moneda base carga todo en su moneda base.
     - El cliente consulta `GET /api/v1/exchange-rates?from=USD&to=ARS&type=oficial` y muestra en vivo el desglose y el total en pesos (como impuestito.org):
       - Sin impuestos: `amount × cotización oficial`.
       - IVA: 21 %.
       - IIBB: `users.iibb_rate` (default 2 %).
       - Percepción de Ganancias: 30 % solo si el resumen se paga en pesos (`card_payment_mode = 'pesos'`); 0 % si se paga con dólares propios. El modo se elige por movimiento, con default en la preferencia del usuario.
       - Tasa efectiva = `ROUND(oficial × (1 + (IVA + IIBB + Ganancias) / 100), 4)`. Ej.: oficial 1.656,70 pagando con dólares (+23 %) → 2.037,7410; USD 10 → $ 20.377,41.
       - Cada línea se redondea a 2 decimales y el último impuesto presente es el total menos lo demás, así el desglose suma exactamente el total.
     - Al guardar, el backend obtiene la cotización oficial (cache DB o API externa), calcula la tasa efectiva con precisión decimal exacta y persiste el **snapshot** (`exchange_rate` = tasa efectiva, `exchange_rate_source`, `exchange_rate_details` con el desglose, `base_amount = ROUND(amount × exchange_rate, 2)`).
     - El usuario puede sobrescribir con una **tasa manual** (ej. el valor real del resumen); en ese caso `exchange_rate_source = 'manual'` y `exchange_rate_details = NULL`.
  4. Si `currency === base_currency`, persiste `exchange_rate = 1.0000` y `base_amount = amount`.
- **Flujos alternativos:**
  - *API externa caída y cache expirado:* si existe un valor previo en `exchange_rates_cache`, se usa como fallback (`exchange_rate_source = 'dolarapi:oficial:stale'`, y la UI avisa); si no existe ninguno, el endpoint responde `503 RATE_UNAVAILABLE` y el sistema permite ingresar una cotización manual sin bloquear al usuario.
  - *Cambio de moneda base posterior:* los movimientos viejos conservan su `base_currency`; el reporte los deja afuera de los totales principales y los informa aparte (CU-09).
  - *Editar solo el monto, la descripción, la fecha o la categoría:* conserva la tasa del snapshot (manual o automática; el histórico no cambia con la cotización) y recalcula `base_amount` con esa tasa. Solo un cambio explícito de `exchangeRate`, `paymentMode` o `currency` vuelve a tomar la tasa; un `paymentMode` sobre un movimiento con tasa manual la reemplaza por la automática de ese modo.
  - *Al editar en el client:* se muestran la tasa guardada y su fuente ("Tasa guardada (manual | oficial + impuestos | …)") en lugar del desglose de hoy, y la categoría actual sigue elegible aunque esté archivada ("<nombre> (archivada)"); `categoryId` solo se envía si cambió.
- **Postcondiciones:** El movimiento aparece en el listado y actualiza inmediatamente balance y totales del mes.

#### CU-09 — Consultar Balance Rápido, Dashboard y Reporte Mensual
- **Actor:** Usuario autenticado.
- **Precondiciones:** Sesión activa.
- **Flujo principal:**
  1. El usuario selecciona un mes (default mes actual en su `timezone`).
  2. El backend calcula en SQL (`SUM(base_amount)`) ingresos totales, gastos totales, balance neto (`ingresos - gastos`) y agrupación por categoría con porcentajes.
  3. La interfaz muestra los montos en `tabular-nums`, diferenciando ingresos/gastos y mostrando el monto original junto al equivalente ARS en movimientos multimoneda.
  4. Los totales principales suman solo movimientos cuyo `base_currency` es la moneda base actual del usuario. Si el mes tiene movimientos guardados con otra moneda base (porque el usuario la cambió), se informa su cantidad (`excludedCount`) y se totalizan aparte, sin convertir, en `otherCurrencies`: un bloque por moneda con ingresos, gastos, balance y cantidad.

#### CU-10 — Crear y Gestionar Hábitos
- **Actor:** Usuario autenticado.
- **Precondiciones:** Módulo `habits` activo.
- **Flujo principal:**
  1. El usuario crea un hábito definiendo nombre, grupo opcional, ícono, color y frecuencia (`daily` o días específicos de la semana).
  2. Puede editarlo o archivarlo en cualquier momento sin afectar registros de otros hábitos.

#### CU-11 — Check-in Diario y Cálculo de Rachas por Zona Horaria
- **Actor:** Usuario autenticado.
- **Precondiciones:** Hábito activo perteneciente al usuario.
- **Flujo principal:**
  1. El usuario toca el checkbox del hábito para el día actual (o un día de la semana visible).
  2. El cliente envía `POST /api/v1/habits/:id/toggle` con la fecha local (`YYYY-MM-DD`) en el campo `date` del body.
  3. El backend verifica que la fecha no sea futura respecto a `users.timezone` y, al marcar, que sea un día que le toca al hábito, inserta o alterna `habit_logs(habit_id, log_date)` (desmarcar borra el registro del día; se pueden marcar días pasados sin límite) y recalcula:
     - **Racha actual (`currentStreak`):** días consecutivos cumplidos hacia atrás desde hoy (o desde ayer si hoy todavía no se marcó, para no mostrar 0 mientras el día sigue en curso), respetando `targetDays` si es un hábito semanal (los días que no tocan no cortan la racha).
     - **Mejor racha (`bestStreak`):** máxima secuencia histórica del hábito.
  4. La UI actualiza el estado y la racha al instante.

#### CU-14 — Dividir Gastos entre Varias Personas
- **Actor:** Usuario autenticado (email verificado).
- **Precondiciones:** Módulo `splits` activo (ruta `/splits`, entrada "Dividir gastos" en el sidebar). Es una calculadora **solo del client**: no hay endpoint, tabla ni persistencia (ni `localStorage`); cada visita empieza vacía y al recargar se pierde todo.
- **Flujo principal:**
  1. La pantalla muestra una fila por persona (nombre + monto; arranca con 3 filas vacías, se pueden agregar y quitar) y un selector de moneda (`ARS` por defecto; `ARS`, `USD` o `EUR`, una sola moneda por cuenta).
  2. El usuario escribe quién es cada persona y cuánto gastó en total (un monto por persona; vacío cuenta como 0, y una persona con 0 también participa del reparto).
  3. El total se reparte en **partes iguales entre todas las personas con nombre**. Con aritmética exacta en centavos (nunca float): `parte = total / n`, y los centavos que sobran se reparten de a uno, en el orden de las filas, de modo que las partes suman exactamente el total. `saldo = gastado − parte`.
  4. Mientras escribe, la pantalla muestra al instante el total, cuánto le toca a cada uno y la lista de pagos "X le paga $ N a Y". Los pagos salen del algoritmo voraz: el mayor deudor le paga al mayor acreedor hasta saldar (empate: el primero en el orden de las filas), con a lo sumo `n − 1` pagos y orden determinista.
  5. "Copiar mensaje" copia al portapapeles un texto plano, por ejemplo:
     ```text
     Total: $ 30.000,00 · cada uno: $ 10.000,00
     • Tomás le paga $ 7.000,00 a Mateo
     • Juan le paga $ 10.000,00 a Mateo
     ```
     (montos con el formato de dinero del resto de la app para la moneda elegida). Si el reparto deja centavos sueltos, la línea dice `cada uno: aprox. $ …`. El botón muestra "Copiado" unos segundos como confirmación.
- **Flujos alternativos / Excepciones:**
  - *Menos de 2 personas con nombre:* sin resultado; se muestra "Agregá al menos 2 personas para dividir.".
  - *Todos gastaron lo mismo (o el total es 0):* sin pagos; se muestra "No hay deudas: están todos a mano." (y el mensaje copiado lo dice).
  - *Fila sin nombre pero con monto:* "Poné un nombre a cada persona.". Una fila totalmente vacía se ignora.
  - *Nombres repetidos* (sin distinguir mayúsculas ni espacios de los bordes): "Hay nombres repetidos: cada persona necesita un nombre distinto." (no se calcula, para que el mensaje no sea ambiguo).
  - *Monto inválido* (negativo, con letras, con más de 2 decimales o de más de 12 dígitos enteros): "El monto debe ser un número mayor o igual a 0, con hasta 2 decimales.". Se acepta coma o punto decimal.
  - *Portapapeles no disponible o rechazado:* el mensaje queda en un campo de texto seleccionable, con el aviso "No se pudo copiar. Copialo a mano.".
- **Postcondiciones:** Nada se guarda; ningún dato sale del navegador.

#### CU-15 — Comparar Cómo Pagar (Contado vs. Cuotas)
- **Actor:** Usuario autenticado (email verificado).
- **Precondiciones:** Módulo `payments` ("Cómo pagar", ruta `/payments`, entrada "Cómo pagar" en el sidebar; un usuario sin fila lo ve activo, sin migración). Es una calculadora **solo del client**: no hay endpoint, tabla ni persistencia (ni `localStorage`); cada visita empieza vacía.
- **Entradas (todas opcionales salvo que se indique):**
  - *Precio de lista:* precio del producto; solo sirve de referencia para calcular el recargo de un plan (no compite como opción).
  - *Efectivo*, *Transferencia* y *Débito:* lo que cuesta pagar hoy con cada medio. Solo participan los que se completan.
  - *Tasa anual:* "¿Cuánto rinde tu plata o cuánta inflación esperás? (% anual)", de 0 a 1000 con hasta 2 decimales (coma o punto). Vacía cuenta como 0 % y la pantalla lo avisa.
  - *Planes en cuotas* (varios; se agregan y quitan; arranca con uno vacío): cantidad de cuotas (entero de 1 a 60) y cómo se carga el costo, a elección: **Total**, **Valor de cuota** o **% de recargo**, más el valor. La app deriva los otros dos: `total = cuotas × valor de cuota`, `cuota = total / cuotas` y `recargo % = (total − referencia) / referencia`. La referencia del recargo es el precio de lista y, si está vacío, el de efectivo; la pantalla dice cuál se usó. Un plan totalmente vacío se ignora.
- **Método (valor presente):** tasa mensual `m = (1 + anual)^(1/12) − 1`. Efectivo, transferencia y débito se pagan hoy (valor presente = precio). Un plan paga `total / cuotas` cada mes, con la primera cuota un mes después de la compra: `VP = Σ (total / cuotas) / (1 + m)^k`, con `k = 1..cuotas`. Los montos se manejan en centavos exactos (BigInt) y todo monto mostrado se redondea half-up a centavos. Con 0 % el valor presente de un plan es su total.
- **Salidas:**
  1. *Ranking* por valor presente (menor primero). Desempate determinista: primero los medios de pago contado (efectivo, transferencia, débito) y luego los planes, en el orden cargado. La primera opción es la **recomendada**, con el **ahorro** frente a la siguiente (`VP siguiente − VP recomendada`; con una sola opción no hay ahorro).
  2. Por plan: total, valor de cuota, recargo % (con su referencia) y **tasa anual implícita** (tipo CFT): la tasa anual que iguala el valor presente del plan con el precio contado más barato, resuelta numéricamente por bisección acotada (hasta 100.000 % anual; más que eso se muestra "más de 100.000 %"). Un plan sin interés da 0,00 %; un plan más barato que el contado no tiene tasa implícita y se muestra "Sale más barato que el contado".
  3. *Punto de equilibrio:* "Con una tasa menor a X % anual conviene pagar de contado." (X = menor tasa implícita entre los planes). Si algún plan sale más barato que el contado: "Con cualquier tasa conviene pagar en N cuotas: sale más barato que el contado." (N = cuotas de ese plan). Sin precio contado o sin planes no hay frase.
  4. *Explicación* de una línea con el valor presente de la opción recomendada y su comparación.
  5. *Supuestos* visibles: la primera cuota se paga el mes siguiente; los medios contado se pagan hoy; no se consideran impuestos ni comisiones extra.
- **Flujos alternativos / Excepciones:**
  - *Nada cargado:* "Cargá al menos un precio o un plan en cuotas.".
  - *Monto inválido* (cero, negativo, con letras, con más de 2 decimales o de más de 12 dígitos enteros): "El monto debe ser un número mayor a 0, con hasta 2 decimales.".
  - *Cuotas inválidas:* "Las cuotas deben ser un número entero entre 1 y 60.".
  - *Tasa inválida:* "La tasa anual debe ser un número entre 0 y 1000, con hasta 2 decimales.".
  - *Recargo inválido* (modo % recargo): "El recargo debe ser un número entre 0 y 1000, con hasta 2 decimales." (0 es válido: plan sin interés).
  - *Plan incompleto:* "Completá la cantidad de cuotas y el valor de cada plan.".
  - *Recargo sin referencia:* "Para calcular el recargo cargá el precio de lista o el de efectivo.".
- **Ejemplo:** contado $ 100.000, un plan de 6 cuotas con 10 % de recargo (6 × $ 18.333,33 = $ 110.000) y 50 % anual → valor presente del plan $ 97.893,88 < $ 100.000: se recomienda pagar en cuotas (ahorro $ 2.106,12 frente al contado) y la tasa implícita del plan es 39,18 % anual.
- **Postcondiciones:** Nada se guarda; ningún dato sale del navegador.

#### CU-12 — Verificar Email
- **Actor:** Usuario registrado con email y contraseña (con o sin sesión abierta).
- **Precondiciones:** Cuenta con `email_verified = false` y un mail de verificación recibido (CU-01) o pedido de nuevo.
- **Flujo principal:**
  1. El usuario abre el link `${APP_URL}/verify-email?token=<token>` del mail (remitente `Modular Hub <no-reply@matuserafini.com>`, en castellano, aclara que vence en 1 hora).
  2. El cliente envía `POST /api/v1/auth/verify-email` con `{ token }`.
  3. El backend busca el SHA-256 del token en `email_verification_tokens`; si existe y no venció, marca `users.email_verified = true` y borra el token (un solo uso).
  4. Responde `200 { data: { emailVerified: true } }`; el cliente muestra el éxito y, si hay sesión abierta, actualiza el usuario y habilita el Hub.
- **Flujo alternativo (reenviar):**
  1. Desde la pantalla "Revisá tu correo" (que muestra su email, "Ya verifiqué", "Reenviar email" y "Cerrar sesión"), el usuario pide otro mail. El botón queda deshabilitado con una cuenta regresiva ("Reenviar en m:ss") durante los 60 s posteriores al último envío.
  2. El cliente envía `POST /api/v1/auth/resend-verification` con su access token.
  3. El backend guarda primero el token nuevo en `email_verification_tokens`, envía el mail con Resend (fuera de la transacción) y, si el envío salió, borra los anteriores del usuario y responde `204`; si Resend falla, borra el token nuevo (los anteriores siguen vigentes). Si la cuenta ya está verificada responde `204` sin enviar nada.
- **Flujo alternativo ("Ya verifiqué"):**
  1. El usuario verificó desde otra pestaña o dispositivo y toca "Ya verifiqué" en la pantalla "Revisá tu correo".
  2. El cliente envía `POST /api/v1/auth/refresh` (devuelve el usuario de la sesión; `/users/me` responde `403` a una cuenta sin verificar).
  3. Si el usuario ya está verificado, el cliente lo actualiza y aparece el Hub. Si no, muestra "Todavía no verificaste tu email. Abrí el link del mail." y se queda en la pantalla.
- **Excepciones:**
  - *Link inválido, ya usado o vencido:* `400 INVALID_TOKEN` ("El link de verificación no es válido o venció. Pedí uno nuevo."), sin cambiar nada; el cliente muestra ese mensaje.
  - *Demasiados pedidos de verificación o reenvío:* `429 RATE_LIMITED`; en el reenvío, con `Retry-After` y por usuario (60 s entre envíos, 5 por hora).
  - *Link ya usado con la sesión abierta y el email ya verificado:* el cliente muestra "Tu email ya está verificado." y ofrece ir al Hub, en vez del error.
  - *Envío de emails no configurado:* el reenvío responde `503 SERVICE_UNAVAILABLE`.
  - *Resend falla en el reenvío:* `502 UPSTREAM_ERROR`; se conserva el link anterior, no se reinicia la espera ni se consume cupo.
  - *Falla la base del limitador:* el reenvío responde `503 SERVICE_UNAVAILABLE` ("No se pudo procesar el pedido. Probá de nuevo en unos minutos.") sin enviar el mail.
- **Postcondiciones:** `users.email_verified = true`, sin tokens de verificación pendientes para el usuario y acceso completo a los endpoints privados.

#### CU-13 — Recuperar Contraseña
- **Actor:** Usuario que olvidó su contraseña, o cuenta de Google que quiere sumar una contraseña; no autenticado (si tiene sesión abierta, las pantallas también funcionan).
- **Precondiciones:** Acceso al email de la cuenta.
- **Flujo principal:**
  1. En el login el usuario toca "¿Olvidaste tu contraseña?", va a `/forgot-password`, ingresa su email y envía `POST /api/v1/auth/forgot-password`.
  2. El backend responde siempre `202` con el mismo mensaje ("Si existe una cuenta con ese email, te mandamos un link para restablecer la contraseña."), exista o no la cuenta. Si existe (con contraseña, solo de Google o sin verificar), genera un token (32 bytes aleatorios en base64url, vence en 30 minutos), primero guarda su SHA-256 en `password_reset_tokens`, después envía con Resend (fuera de la transacción) el mail "Restablecé tu contraseña en Modular Hub" con el link `${APP_URL}/reset-password?token=<token>` (aclara que vence en 30 minutos y que se ignore si no lo pidió) y, si el envío salió, borra los tokens anteriores del usuario; si falla el envío o no hay mailer configurado, borra el token nuevo (los anteriores siguen sirviendo).
  3. El usuario abre el link, `/reset-password?token=<token>`, ingresa la contraseña nueva dos veces (8 caracteres a 72 bytes UTF-8) y el cliente envía `POST /api/v1/auth/reset-password` con `{ token, password }`.
  4. En una transacción el backend consume el token (un solo uso), guarda el hash `bcryptjs` de la contraseña nueva, marca `email_verified = true`, borra todos los refresh tokens del usuario (se cierran las sesiones en todos lados) y borra sus tokens de verificación pendientes.
  5. Responde `200 { data: { message: "Tu contraseña se actualizó. Iniciá sesión con la nueva." } }`; el cliente muestra el mensaje y un link "Iniciar sesión". No se abre sesión: el usuario entra con la contraseña nueva, y la anterior deja de servir.
- **Flujos alternativos / Excepciones:**
  - *Cuenta que no existe:* mismo `202` y mismo mensaje, sin enviar nada ni guardar nada.
  - *Cuenta solo de Google:* recibe el mail igual; al completar el cambio queda con contraseña y puede entrar con ambos métodos.
  - *Pedidos repetidos para la misma cuenta (menos de 60 s del último mail, o más de 5 por hora):* mismo `202` sin enviar nada (nunca `429`, para no revelar la cuenta).
  - *Falla el envío o no hay mailer (sin `RESEND_API_KEY` fuera de desarrollo):* mismo `202`; el fallo se loguea como JSON `{ event: "auth.password_reset.send_failed", userId, reason }` o con un aviso `auth.password_reset.mailer_missing`, sin el token ni el contenido del mail, y no queda token nuevo.
  - *Demasiados pedidos desde la misma IP:* `429 RATE_LIMITED`. Falla la base del limitador por IP: el pedido de recuperación responde `503 SERVICE_UNAVAILABLE` sin enviar el mail (para todos por igual); si falla el contador por cuenta, responde el mismo `202` sin enviar; el cambio de contraseña sigue.
  - *Link inválido, usado o vencido:* `400 INVALID_TOKEN` ("El link para restablecer la contraseña no es válido o venció. Pedí uno nuevo."), sin cambiar nada; el cliente muestra el mensaje y un link a `/forgot-password`.
  - *Contraseña fuera de las reglas:* `400 VALIDATION_ERROR` sin consumir el token.
- **Postcondiciones:** La contraseña nueva funciona y la anterior no; no queda ninguna sesión abierta; el token de reseteo ya no sirve; el email queda verificado.

#### CU-16 — Recordatorios (Anotador con Fechas y Rutinas)
- **Actor:** Usuario autenticado (email verificado).
- **Precondiciones:** Módulo `reminders` ("Recordatorios", ruta `/reminders`, entrada "Recordatorios" en el sidebar; un usuario sin fila lo ve activo, sin migración). Desde la fase 3, un recordatorio con hora avisa por push (CU-18).
- **Flujo principal:**
  1. La pantalla tiene arriba un alta rápida: título (obligatorio) y, opcionalmente, fecha, hora, "Aviso" (solo con hora: `Sin aviso`, `A su hora` —por defecto—, `5 min antes`, `15 min antes`, `30 min antes`, `1 hora antes`, `1 día antes`), "Se repite" (`No se repite`, `Todos los días`, `Cada semana`, `Cada mes`), los días de la semana (si es semanal) y notas. "Agregar" crea el recordatorio con `POST /api/v1/reminders`.
  2. El listado se arma en el client con "hoy" según `users.timezone` (`meta.today` de `GET /api/v1/reminders`) y se agrupa en secciones:
     - **Vencidos:** un recordatorio que no se repite, con fecha anterior a hoy y sin hacer; de los que se repiten, la ocurrencia pasada más reciente sin tachar dentro de los últimos 7 días (una sola por recordatorio).
     - **Hoy:** los que tienen una ocurrencia hoy, hechos o no (los hechos se ven tachados).
     - **Próximos:** la próxima ocurrencia posterior a hoy. De los que se repiten, solo si cae dentro de los próximos 60 días; un recordatorio único con fecha futura se lista siempre, por lejos que esté ("médico dentro de dos meses"). Orden por fecha y luego por hora (sin hora primero).
     - **Sin fecha:** las notas sueltas sin hacer.
     Un recordatorio único ya hecho deja de listarse, salvo el de hoy, que queda tachado en **Hoy**.
  3. Cada fila tiene un check de un toque: tacha **esa ocurrencia** (`POST /api/v1/reminders/:id/complete` con `date`) y otro toque la destilda (`DELETE /api/v1/reminders/:id/complete?date=`). Un recordatorio único se marca hecho (`done_at`).
  4. Editar abre el mismo formulario con los datos (`PATCH`); eliminar (ícono de papelera) pide confirmación en la misma fila ("Cancelar" / "Confirmar", como en Gastos) y hace un borrado físico (`DELETE`, `204`).
  5. En el Resumen (Hub), si el módulo está activo, los recordatorios se ven en la lista **Hoy** (§5): los vencidos arriba con su check (tacharlo marca **esa** ocurrencia) y después los de hoy.
- **Cuándo te avisamos (alta y edición):** con fecha, hora y un "Aviso" distinto de `Sin aviso`, el formulario dice, en la zona horaria del usuario, cuándo va a llegar y a cuántos dispositivos ("Te avisamos hoy a las 16:45, en 2 dispositivos."; "mañana", o la fecha completa). Usa la regla del server (`upcomingReminderAlert` y `reminderAlertMayBeMissed`, en `shared`) con tres franjas según el atraso del aviso: **menos de 10 minutos**, llega ("en los próximos minutos"); **de 10 a 15**, puede no llegar porque el próximo tick (cada 5 minutos) puede caer fuera de la ventana ("Ese momento pasó hace rato: puede que no te llegue. Elegí otro aviso u otra hora."); **15 o más**, no llega: "Ese momento ya pasó: no te va a llegar. Elegí otro aviso." (en uno que se repite, "El de hoy ya pasó; te avisamos desde el próximo." y el momento del próximo). Si la cuenta no tiene dispositivos con avisos, o tiene apagados "Recibir avisos" o "Recordatorios", lo dice con un link a Perfil. Se actualiza al pasar el tiempo, no hace pedidos por cada tecla y **nunca impide guardar**.
- **Recurrencia (lógica pura en `shared`, sobre fechas `YYYY-MM-DD` sin horas):**
  - `none`: solo `date`. `daily`: todos los días desde `date`. `weekly`: los días elegidos (`0 = domingo … 6 = sábado`) desde `date` (puede elegir varios). `monthly`: el mismo día del mes que `date`; en los meses que no tienen ese día (31 en abril, 29 y 30 en febrero) cae en el último día del mes, y el mes siguiente vuelve al día original (31/01 → 28/02 o 29/02 → 31/03). Febrero de años bisiestos incluido.
  - `occurrencesBetween(recordatorio, desde, hasta)` devuelve las fechas de ocurrencia del rango (inclusivo) y `nextOccurrence(recordatorio, desde)`, la primera en o después de `desde`.
- **Flujos alternativos / Excepciones:**
  - *Título vacío o de más de 120 caracteres, notas de más de 1000, fecha inexistente (2026-02-30), hora que no es `HH:MM`:* `400 VALIDATION_ERROR` con el mensaje en castellano (ej. "El título es obligatorio.").
  - *Se repite sin fecha:* `400` ("Un recordatorio que se repite necesita fecha de inicio."). *Semanal sin días:* `400` ("Elegí al menos un día."). *Hora sin fecha:* `400` ("Para elegir una hora, elegí también la fecha.").
  - *Tachar una ocurrencia que no existe, futura, o sin fecha en uno que se repite:* `400` ("Esa fecha no es una ocurrencia de este recordatorio.", "No podés marcar un día que todavía no llegó.", "Indicá la fecha de la ocurrencia.").
  - *Recordatorio ajeno o inexistente (cualquier ruta con `:id`):* `404` ("Recordatorio no encontrado."), sin revelar si existe (IDOR).
  - *Tachar o destildar dos veces:* idempotente, mismo resultado.
  - *Sin conexión o error del server:* el check vuelve a su estado y se muestra el error.
- **Postcondiciones:** nada se pierde al editar: las marcas y el estado "hecho" se conservan aunque cambie la recurrencia o la fecha. Eliminar borra el recordatorio y sus marcas.

#### CU-17 — Activar notificaciones
- **Actor:** Usuario autenticado (email verificado).
- **Precondiciones:** Activa el dispositivo; qué avisos llegan se elige en CU-18. Funciona en navegadores de escritorio y Android; en iPhone solo con la app instalada como PWA (iOS 16.4 o más nuevo).
- **Flujo principal:**
  1. En Perfil hay una sección **Notificaciones** que muestra el estado de este dispositivo: sin soporte, bloqueado, inactivo, activo o desconocido. **"Activo" solo si** hay permiso, el navegador tiene una suscripción hecha con la clave VAPID actual **y esa suscripción figura en la cuenta actual** (`GET /api/v1/notifications/subscriptions`). Se vuelve a comprobar al volver a la app. Si no está activo lo explica y ofrece "Activar en este dispositivo"; nunca cambia una suscripción de cuenta sin ese toque.
  2. "Activar en este dispositivo" pide el permiso del navegador **en ese toque** (nunca al abrir la app), se suscribe con la clave pública de `GET /api/v1/notifications/vapid-public-key` y guarda la suscripción con `POST /api/v1/notifications/subscriptions`.
  3. Con el dispositivo activo aparecen "Probar notificación" (`POST /api/v1/notifications/test`; muestra "Enviada a N dispositivo(s)." y la notificación llega) y "Desactivar en este dispositivo" (cancela la suscripción del navegador y `DELETE /api/v1/notifications/subscriptions`).
  - **Dispositivos con avisos** (también en un navegador sin push): aclara "Los avisos llegan solo a los dispositivos de esta cuenta." y lista cada uno con su nombre ("Chrome en Windows", "Chrome en Android", "iPhone"), la marca "Este dispositivo", el último aviso enviado y "Quitar" (`DELETE /api/v1/notifications/subscriptions/:id`; en este dispositivo también cancela la suscripción del navegador). Sin ninguno: "Ningún dispositivo tiene los avisos activados en esta cuenta."
  4. QStash llama cada 5 minutos a `POST /api/v1/internal/notifications/tick` (agenda creada a mano en la consola de Upstash); el tick verifica la firma y corre los avisos de CU-18.
- **Flujos alternativos / Excepciones:**
  - *iPhone sin instalar (no está en modo `standalone`):* no hay botón; explica "En iPhone, primero instalá la app (Compartir → Agregar a pantalla de inicio) y abrila desde el ícono."
  - *Navegador sin service worker, `PushManager` o `Notification`:* "Este navegador no permite notificaciones." y no hay botón.
  - *Suscripción del navegador que no figura en la cuenta* (otra sesión, otra cuenta, cierre de sesión que no llegó al server, o el server la borró por `404`/`410` o 10 fallas): "Este dispositivo tenía los avisos activados en otra sesión o se desconectó de tu cuenta. Activalos acá para que lleguen a esta cuenta." *Hecha con otra clave VAPID:* "Los avisos de este dispositivo quedaron desactualizados. Activalos de nuevo para que te lleguen." (activar borra la vieja y se suscribe de nuevo).
  - *No se puede comprobar (sin red o error del server):* "No pudimos comprobar si los avisos están activos en este dispositivo." con "Reintentar"; no se muestra activo ni inactivo.
  - *Falla al activar:* se deshace la suscripción del navegador solo si se creó en ese intento.
  - *Sesión vencida:* no se cancela la suscripción; el estado se resuelve al volver a abrir Perfil. El service worker no maneja `pushsubscriptionchange` (no tiene credenciales para registrar la nueva).
  - *Permiso rechazado (`denied`):* explica que hay que habilitar las notificaciones de este sitio en la configuración del navegador; el botón no se ofrece.
  - *Servidor sin claves VAPID (`503`):* "Las notificaciones todavía no están configuradas en el servidor." y el botón queda deshabilitado.
  - *Una suscripción que el servicio push da de baja (`404`/`410` al probar):* el server la borra y cuenta como fallida.
  - *Tick sin firma o con firma inválida:* `401`, no ejecuta nada; sin claves de QStash: `503`.
- **Postcondiciones:** `push_subscriptions` tiene una fila por dispositivo activo del usuario (un `endpoint` pertenece a un solo usuario); desactivar la borra. La API nunca devuelve ni loguea `endpoint` o claves.

#### CU-18 — Avisos de los módulos y preferencias
- **Actor:** Usuario autenticado (email verificado) con al menos un dispositivo activo (CU-17). El tick de QStash dispara los envíos.
- **Precondiciones:** Fase 3 de notificaciones. Todo se calcula en `users.timezone`. El tick corre cada 5 minutos, así que un aviso puede llegar hasta 5 minutos después de su hora.
- **Preferencias (Perfil → Notificaciones → "Qué avisos recibir"):**
  - "Recibir avisos" (interruptor general, prendido por defecto).
  - "Recordatorios" (prendido por defecto).
  - "¿Gastaste algo hoy?" con su hora (apagado por defecto, 21:00).
  - "Hábitos pendientes" con su hora (apagado por defecto, 20:00).
  - "Horario silencioso" con desde/hasta (apagado por defecto). Frena **solo los empujoncitos**; los recordatorios avisan igual, porque el usuario eligió esa hora.
  - "Guardar avisos" hace `PATCH /api/v1/notifications/preferences` y muestra "Avisos guardados.". Las preferencias son de la cuenta (valen para todos sus dispositivos) y se ven aunque este dispositivo no tenga las notificaciones activas.
- **Flujo del tick (cada tarea por separado):**
  1. **Recordatorios:** para cada recordatorio con hora y con aviso (`notify_before_minutes` no nulo) de un usuario con el interruptor general y "Recordatorios" prendidos y el módulo `reminders` activo, cada ocurrencia sin tachar (un recordatorio único, sin `done_at`) cuya hora de aviso (fecha + hora local de la ocurrencia, menos los minutos de anticipación) cae en los últimos 15 minutos genera un aviso. Si un usuario tiene uno solo: título "Recordatorio" y cuerpo `<título> · HH:MM`; si tiene varios en el mismo tick, llega **una sola** notificación: título "N recordatorios" y cuerpo con los títulos separados por " · ". Al tocarla abre `/reminders`.
  2. **¿Gastaste algo hoy?:** con el empujoncito y el módulo `expenses` activos, si la hora local está entre su hora y 15 minutos después, no está en horario silencioso y hoy no hay ningún movimiento de tipo gasto con fecha de hoy: título "Gastos", cuerpo "¿Gastaste algo hoy? Anotalo en un toque."; abre `/expenses`. A lo sumo uno por día.
  3. **Hábitos pendientes:** con el empujoncito y el módulo `habits` activos, en la misma ventana y fuera del horario silencioso, si quedan N > 0 hábitos activos que tocan hoy sin marcar: título "Hábitos", cuerpo "Te faltan N hábitos de hoy." ("Te falta 1 hábito de hoy." con uno); abre `/habits`. A lo sumo uno por día.
  Cada aviso se envía a todos los dispositivos del usuario con las mismas reglas que la prueba de CU-17 (`404`/`410` borra la suscripción, otro error suma a `failure_count`).
- **Entrega:** todos los envíos van con `Urgency: high`, para despertar a un teléfono en reposo. El `TTL` (cuánto lo guarda el servicio push si el teléfono no está disponible) es de **6 horas** en los recordatorios (tarde todavía sirve: el cuerpo lleva la hora), hasta el fin del día local del usuario en los empujoncitos y de 60 s en la prueba de CU-17. Cada aviso lleva un `tag` estable (`reminder-<hash de las claves de entrega>`, `expenses-nudge`, `habits-nudge`): un reenvío reemplaza al anterior en vez de duplicarlo, y uno nuevo suena (`renotify`). Un mensaje sin `tag` se muestra igual que siempre.
- **Reintento:** si **ningún** dispositivo aceptó el aviso y al menos uno falló por una causa pasajera (sin respuesta, por red o timeout; `429`; o `5xx`), su registro se borra y el siguiente tick lo vuelve a intentar mientras siga dentro de su ventana de 15 minutos. Antes deja en `notification_deliveries` una marca `retry:<clave>`: los reintentos no vuelven a sumar a `failure_count`, así que cada aviso cuenta a lo sumo una falla por dispositivo (un envío agrupado suma si lleva al menos un aviso que no se había intentado). No se reintenta si algún dispositivo lo aceptó (aunque después falle anotarlo) ni si todos fallaron por otra causa (como `400`, `403`, `404` o `410`). Un envío que dio timeout pero sí llegó puede repetirse: es preferible a perder un recordatorio.
- **Cambio de hora o de anticipación:** la clave del aviso es `id:fecha:hora:anticipación`, así que un recordatorio al que le cambian la hora o la anticipación el mismo día avisa de nuevo cuando su nuevo momento cae en la ventana. Un registro con la clave anterior (`id:fecha`) frena el aviso solo si se hizo cuando este ya tocaba.
- **Flujos alternativos / Excepciones:**
  - *Interruptor general apagado, tipo apagado o módulo desactivado:* no llega ese aviso.
  - *Tick repetido, demorado (dentro de los 15 minutos) o dos ticks a la vez:* cada aviso aceptado llega una sola vez.
  - *Tick perdido por más de 15 minutos:* ese aviso no se manda tarde.
  - *Recordatorio tachado o hecho antes de su hora, sin hora o con "Sin aviso":* no avisa.
  - *Una tarea falla (por ejemplo, la base):* se loguea `{ "event": "notifications.job_failed", "job": "<tarea>", "error": "<tipo de error>" }` y las demás siguen. *Falla un usuario dentro de una tarea (por ejemplo, una zona horaria inválida):* se loguea `{ "event": "notifications.user_failed", "job": "<tarea>", "error": "<tipo de error>" }` y los demás usuarios reciben su aviso.
  - *Sin claves VAPID:* no se envía nada y la API sigue igual.
- **Postcondiciones:** `notification_deliveries` registra cada aviso enviado (o que no corresponde reintentar) para no repetirlo; las filas de más de 30 días se borran solas.

#### CU-19 — Probar con una cuenta demo
- **Actor:** Visitante sin cuenta (un reclutador, alguien que solo quiere mirar).
- **Precondiciones:** Ninguna. No hay una cuenta demo compartida: cada pedido crea la suya.
- **Flujo principal:**
  1. La landing (`/`) y la pantalla de login ofrecen el botón **"Probar sin registrarte"**. Un toque envía `POST /api/v1/auth/demo` con la `timezone` detectada por el navegador.
  2. El backend valida el límite por IP (5 por hora) y, en una primera transacción bajo un candado global, el tope de 200 cuentas demo vigentes y la inserción del usuario. Después, en una segunda transacción sin el candado, el seeding y la sesión:
     - Crea el registro en `users`: `name = 'Cuenta demo'`, `email = 'demo-<uuid>@demo.invalid'`, sin contraseña ni `google_id`, `email_verified = true`, `base_currency = 'ARS'`, `timezone` del pedido (o Buenos Aires) y `demo_expires_at = ahora + 24 h`.
     - Hace el seeding de CU-01 (`user_modules` y categorías iniciales).
     - Siembra datos de muestra, con fechas relativas a "hoy" en `users.timezone`:
       - **Gastos:** tres gastos en ARS (Comida $ 12.500 hoy; Transporte $ 3.200 hace 3 días; Suscripciones $ 5.990 hace 2 días), un gasto en USD (USD 20 en Suscripciones, hace 1 día, con tasa **fija guardada** `1450.0000`, `exchange_rate_source = 'manual'`, `base_amount = 29000.00`; nunca se consulta DolarApi) y un ingreso (Sueldo $ 850.000 el día 1 del mes local, así hay un ingreso este mes).
       - **Hábitos:** "Tomar agua" (diario, con check-in hoy y los 4 días anteriores: racha de 5), "Leer 20 minutos" (diario, los 3 días anteriores) y "Caminar" (diario, sin check-ins).
       - **Recordatorios:** "Llamar al médico" (hoy, sin hora), "Reunión con el equipo" (mañana a las 10:00, aviso 15 minutos antes), "Pagar la luz" (en 3 días) y "Comprar yerba" (nota suelta, sin fecha).
     - Emite la sesión como el registro (`201 { data: { user, accessToken } }` y la cookie de refresh), con `user.demoExpiresAt`.
  3. El cliente abre el Hub (con las sugerencias "Probá la demo", §5) con un banner fijo "Cuenta demo: se borra en X horas" y un botón **"Crear cuenta"** que lleva a `/register` (el registro empieza de cero: no se convierte la cuenta demo en real).
- **La sesión termina en el vencimiento:** el access token y el refresh token llevan `exp = MIN(emisión + TTL normal, demo_expires_at)` y `refresh_tokens.expires_at` se acota igual. `POST /auth/refresh` con la cuenta vencida responde `401 UNAUTHORIZED` ("La sesión expiró. Volvé a iniciar sesión.") y borra la cookie; el cliente va a `/login`, como cualquier sesión vencida (§5).
- **Restricciones de una cuenta demo (nada sale de la base):** responden `403 DEMO_ACCOUNT` ("Esta función no está disponible en la cuenta demo. Creá una cuenta para usarla.") la subida de avatar (`POST /users/me/avatar`, Cloudinary), el reenvío de verificación (`POST /auth/resend-verification`) y la recuperación de contraseña (`POST /auth/forgot-password` con su email). Cambiar el email o la contraseña y vincular Google no existen como endpoints autenticados (Google solo entra por `POST /auth/google` con una cuenta ajena), así que no hay nada que bloquear en la API; el cliente igual oculta o deshabilita esos controles en Perfil. Grupos tampoco está disponible: toda su API responde `403 DEMO_ACCOUNT` (CU-22). Siguen permitidos: nombre, moneda, zona horaria, tema, módulos, el uso normal de Gastos, Hábitos y Recordatorios y las **notificaciones push** (las suscripciones se borran con la cuenta).
- **Borrado:** cada tick de QStash corre `purgeDemoAccountsJob` primero: toma un lote de hasta 100 cuentas demo vencidas (`demo_expires_at <= ahora`), las más viejas primero (el resto queda para los ticks siguientes), borra explícitamente sus `transactions` —para no depender del orden interno de triggers frente a `transactions.category_id ON DELETE RESTRICT`— y luego borra esos usuarios. Todas las demás tablas con FK a `users` tienen `ON DELETE CASCADE`: `refresh_tokens`, `email_verification_tokens`, `password_reset_tokens`, `user_modules`, `expense_categories`, `habits`, `habit_logs`, `reminders`, `push_subscriptions`, `notification_preferences` y `notification_deliveries`; `reminder_completions` se va por su recordatorio y `habit_logs` también por su hábito. No quedan filas con el `user_id`. Los contadores de `rate_limits` por IP no son datos del usuario y los limpia `purgeRateLimitsJob` al vencer su ventana.
- **Flujos alternativos / Excepciones:**
  - *Límite por IP excedido:* `429 RATE_LIMITED`; el botón muestra el mensaje y no crea nada.
  - *Tope global alcanzado:* `503 SERVICE_UNAVAILABLE` con el mensaje de arriba; no crea nada y no gasta un intento del límite por IP.
  - *Falla el seeding o la sesión:* se borra el usuario recién creado y responde `500`. Si ese borrado también falla, queda una cuenta vacía y sin sesión, que cuenta para el tope hasta que vence y se purga.
  - *Zona horaria inválida:* `400 VALIDATION_ERROR` ("Zona horaria inválida.").
  - *Sin QStash configurado:* las cuentas vencidas no se borran hasta que haya tick (la sesión igual termina en el vencimiento y no cuentan para el tope, que solo mira las vigentes).
  - *Login con el email sintético:* siempre `401` (no hay contraseña).
- **Postcondiciones:** Existe un usuario aislado por `user_id`, con datos de muestra y vencimiento a las 24 h; al vencer, su sesión muere y el tick lo borra por completo.

---

#### CU-20 — Calendario de recordatorios
- **Actor:** Usuario autenticado (email verificado), también en una cuenta demo.
- **Precondiciones:** Módulo `reminders` activo. Es otra vista de los mismos recordatorios de CU-16: no es un módulo aparte ni guarda datos nuevos (sin migración). No muestra hábitos ni gastos.
- **Flujo principal:**
  1. En Recordatorios, un selector **"Lista" / "Calendario"** cambia la vista. Se entra en Lista, como siempre. Dentro del calendario, otro selector elige **"Mes" / "Semana"** (Mes por defecto).
  2. La vista y el día elegido viven en la URL (`/reminders?vista=mes&fecha=YYYY-MM-DD` o `vista=semana`): recargar, compartir el link o volver atrás conserva dónde estaba. Sin `vista` es la Lista. Un valor inválido se ignora (Lista, o hoy si falla la fecha).
  3. **Mes:** grilla de semanas completas de lunes a domingo, con los días de los meses vecinos atenuados. Cada día muestra sus recordatorios: en Desktop, hasta 3 títulos (con la hora si tiene) y "+N más"; en Mobile, hasta 3 puntos. Hoy y el día elegido se distinguen entre sí. Tocar un día lo elige; tocar uno de un mes vecino pasa a ese mes.
  4. **Semana:** los 7 días de lunes a domingo con todos sus recordatorios y su hora: 7 columnas en Desktop y días apilados en Mobile. No es una grilla por horas.
  5. **Detalle del día:** debajo del calendario, en las dos vistas, el día elegido con su fecha completa y sus recordatorios, con las mismas acciones de la Lista (tachar, editar, eliminar con confirmación). Sin recordatorios: "No hay nada para este día.".
  6. **"Agregar para este día"** abre el formulario de alta con esa fecha cargada.
  7. "Anterior" y "Siguiente" se mueven de a un mes o una semana; "Hoy" vuelve al día actual según `users.timezone` (`meta.today`).
- **Reglas:**
  - Las ocurrencias salen de `occurrencesBetween` (`shared`). Orden dentro del día: sin hora primero, después por hora y después por título.
  - Los hechos también se muestran, tachados, en su día. Los recordatorios sin fecha no aparecen en el calendario.
  - El client pide `GET /reminders?from&to` con el rango visible, para que lo tachado en meses viejos se vea bien. Después de crear, tachar, editar o eliminar vuelve a pedir ese rango: la respuesta de esas acciones trae solo las marcas de la ventana de 60 días, así que no reemplaza lo que se ve.
  - Una ocurrencia futura de un recordatorio que se repite se ve, pero no se puede tachar todavía (la API responde `400`, CU-16): su check aparece deshabilitado.
  - Se navega entre los años 1900 y 2100 (el rango de fechas válido); en los bordes el botón que se pasaría queda deshabilitado.
  - **Accesibilidad:** cada día es un botón cuyo nombre es la fecha completa y la cantidad de recordatorios (ej. "miércoles 9 de diciembre de 2026, 2 recordatorios"); hoy lleva `aria-current="date"` y el elegido `aria-pressed`. Los puntos y colores nunca son la única señal. Sin scroll horizontal en 390 px.
- **Flujos alternativos / Excepciones:**
  - *Falla la carga:* mensaje de error con "Reintentar"; el selector y la navegación siguen disponibles.
  - *Cambio de mes o semana:* mientras llega el rango nuevo la grilla ya muestra los días correctos.
- **Postcondiciones:** la vista no guarda nada; las acciones tienen el mismo efecto que en CU-16.

#### CU-21 — Categorías de recordatorios
- **Actor:** Usuario autenticado (email verificado), también en una cuenta demo (sus recordatorios de muestra ya traen categoría).
- **Precondiciones:** Módulo `reminders` activo. Cada usuario empieza con Salud, Trabajo, Casa, Pagos y Personal.
- **Flujo principal:**
  1. El alta y la edición de un recordatorio suman **"Categoría"** (opcional; "Sin categoría" por defecto), junto a los demás campos de "Más opciones".
  2. En la Lista, el detalle del día y la lista "Hoy" del Resumen, cada recordatorio con categoría muestra su color **y su nombre**.
  3. En el calendario (CU-20) cada recordatorio lleva el color de su categoría: en Mobile, el punto de ese color (hasta 3 por día, uno por recordatorio); en Desktop y en la vista Semana, un punto de color antes del título. Sin categoría, el punto es neutro. Un recordatorio hecho mantiene el color con el punto hueco (y el título tachado donde se ve).
  4. **"Categorías"**, un enlace en Recordatorios, abre `/reminders/categories`: listar, crear (nombre y color de la paleta), editar y eliminar con confirmación en la misma fila. Al eliminar avisa: "Los recordatorios de esta categoría quedan sin categoría.".
- **Reglas:**
  - El color nunca es la única señal: el nombre está en el detalle y en la Lista. Los puntos se distinguen del fondo en claro, en oscuro y sobre el día elegido.
  - Editar el nombre o el color se ve enseguida en todos sus recordatorios. Eliminar una categoría vuelve a pedir los recordatorios, también el rango del calendario.
  - No hay filtro por categoría ni se comparten con Gastos.
- **Flujos alternativos / Excepciones:**
  - *Nombre vacío o de más de 40 caracteres, color inválido:* `400 VALIDATION_ERROR` con mensaje en castellano. *Repetido:* `409`.
  - *Categoría de otro usuario:* `404` en `/categories/:id` y `400` como `categoryId`, sin revelar que existe.
  - *Falla la carga de categorías:* los recordatorios se ven igual, con el punto neutro y sin nombre; editar uno en ese estado no le cambia la categoría.
- **Postcondiciones:** borrar una categoría nunca borra recordatorios ni sus marcas.

#### CU-22 — Grupos: gastos compartidos entre usuarios
- **Actor:** Usuario autenticado (email verificado), **no** en una cuenta demo.
- **Precondiciones:** Módulo `groups` ("Grupos", ruta `/groups`, entrada en el sidebar y en Módulos). Es un módulo aparte de "Dividir gastos" (CU-14), que no cambia.
- **Flujo principal:**
  1. **Crear:** cualquier usuario crea un grupo con un nombre (1 a 60 caracteres) y queda como su único **administrador**. Un grupo de dos es el caso "individual": no hay un tipo aparte.
  2. **Invitar:** el admin genera un link y lo comparte; quien lo abre confirma que se une (ver "Invitación").
  3. **Anotar un gasto:** cualquier miembro carga descripción (1 a 160), monto, moneda (`ARS` o `USD`), fecha, quién pagó y entre quiénes se divide (el formulario arranca con todos marcados; la API exige la lista, con al menos 1).
  4. **Ver:** el grupo muestra siempre, por moneda, el saldo de cada uno, la lista simplificada de quién le paga a quién y la lista completa de gastos y pagos.
  5. **Saldar:** un miembro registra un pago de un miembro a otro (monto, moneda y fecha) y los saldos se mueven.
  6. **Salir o borrar:** un miembro sale o el admin lo saca, con saldo cero en las dos monedas; el admin no puede salir, elimina el grupo. Eliminarlo borra todo para todos, con una confirmación que avisa si hay saldos distintos de cero.
- **Quiénes pueden figurar en un gasto o un pago** (pagador, participantes, quien paga y quien recibe):
  - Al **crear**, solo miembros activos.
  - Al **editar**, miembros activos o que ya eran parte de ese mismo movimiento, aunque hayan salido.
  - En los dos casos sigue decidiendo el saldo: si alguien que salió quedaría con saldo distinto de cero, `409`.
- **Reglas de saldos:**
  - Dinero en `NUMERIC(14, 2)`, cálculo exacto en centavos (BigInt, `shared/src/groups.ts`), nunca float. `ARS` y `USD` llevan saldos **separados** y nunca se convierten.
  - El gasto se reparte en **partes iguales** entre los participantes; los centavos sobrantes van de a uno en orden ascendente de `memberId` (no depende del orden en que se mandan). Cada parte se guarda.
  - Saldo neto de un miembro = lo que pagó − sus partes + pagos que hizo − pagos que recibió. Positivo: le deben. Negativo: debe. Los saldos de cada moneda suman **exactamente cero**.
  - Se muestran las monedas con movimientos: una saldada sigue a la vista con "Están al día." (`currenciesWithEntries`). Una sin movimientos no se muestra.
  - "Quién le paga a quién" sale de los saldos netos con el mismo algoritmo voraz de CU-14: el mayor deudor paga al mayor acreedor (empate: el menor `memberId`), con a lo sumo `n − 1` pagos.
- **Permisos** (los aplica el servidor; la interfaz oculta lo que no se puede):

| Acción | Administrador | Miembro |
| :--- | :--- | :--- |
| Ver el grupo, cargar gastos | Sí | Sí |
| Registrar un pago | Entre cualesquiera | Solo si es quien paga o quien recibe |
| Editar un gasto o pago | Cualquiera | Solo los que él anotó |
| Eliminar un gasto o pago | Cualquiera | No (puede editar los suyos) |
| Renombrar, eliminar el grupo, invitar, cancelar el link, sacar miembros | Sí | No |
| Salir del grupo | No | Sí, con saldo cero |

- **Invitación (link para compartir):**
  - El link es `/groups/join#<token>`: el token va en el fragmento, así no llega a los logs del servidor, y la API lo recibe en el body de un `POST`.
  - Vence a los **7 días**. Generar uno nuevo invalida el anterior y el admin puede cancelarlo. Solo se guarda su hash, así que el link se muestra una vez, al generarlo.
  - Quien lo abre inicia sesión o se registra, ve el nombre del grupo, el del admin y la cantidad de miembros, y confirma. Si ya es miembro, va directo al grupo.
  - La invitación **sobrevive todo el camino de ingreso**: login, cambiar entre login y registro, Google y la verificación de email abierta desde el mail en otra pestaña del mismo navegador.
  - Volver a unirse después de haber salido reactiva la misma membresía.
- **Excepción al aislamiento por usuario:** es el único módulo donde los datos no se filtran por `user_id` sino por **membresía**: todos los miembros activos de un grupo ven sus gastos, pagos y saldos. El `userId` sigue saliendo solo del JWT, y con él se busca la membresía. Quien no es miembro (o ya salió) recibe `404` para todo lo del grupo, igual que si no existiera. De los demás miembros se ven **nombre y foto**, nunca el email.
- **Reglas generales:**
  - Sin conexión con el módulo Gastos: un gasto de grupo no crea un movimiento personal.
  - Hasta **50 miembros activos** por grupo. `preview` y `accept` de invitaciones tienen rate limit por usuario.
  - La historia sigue mostrando a quienes salieron. Ninguna operación puede dejar a alguien que salió con saldo distinto de cero.
  - **Concurrencia:** toda modificación corre en una transacción que primero bloquea la fila del grupo y recién ahí comprueba membresía, rol y saldos.
- **Flujos alternativos / Excepciones:**
  - *Sin token:* `401`. *Email sin verificar:* `403 EMAIL_NOT_VERIFIED`. *Cuenta demo:* `403 DEMO_ACCOUNT` en toda la API de Grupos, y la pantalla lo explica.
  - *No es miembro, o el grupo, gasto, pago o miembro de la URL no existe en ese grupo:* `404 NOT_FOUND`.
  - *Miembro sin permiso para la acción:* `403 FORBIDDEN`.
  - *Datos inválidos* (nombre, monto, moneda, fecha, sin participantes o repetidos, pago a uno mismo) *o un `memberId` del body que no puede figurar (no es del grupo, o salió y no era parte del movimiento que se edita):* `400 VALIDATION_ERROR`.
  - *Invitación inválida, vencida o cancelada:* un mismo error, `400 INVALID_TOKEN` ("La invitación no es válida o venció. Pedí un link nuevo.").
  - *Salir o sacar a alguien con saldo distinto de cero, que el admin salga o se saque a sí mismo, una operación que dejaría con saldo a quien ya salió, o unirse a un grupo con 50 miembros activos:* `409 CONFLICT`.
  - *Demasiados intentos de invitación:* `429 RATE_LIMITED`.
  - Un pedido rechazado no cambia nada.
- **Fuera de alcance:** reparto desigual, traspasar la administración y avisos push de la actividad del grupo.
- **Postcondiciones:** los saldos de cada moneda suman cero; eliminar el grupo no deja filas suyas.

## 5. Lineamientos UX / UI Aprobados para v1

- **Navegación unificada Desktop + Mobile:** sidebar fijo en Desktop y sidebar off-canvas en Mobile (cierre por toque afuera o tecla `Escape`).
- **Tema:** soporte Claro/Oscuro (`users.theme`).
- **Carga rápida:** registrar movimientos y hábitos en 1–2 toques, inline en lugar de modales innecesarios.
- **Resumen (inicio con sesión):** saluda con la fecha del día del usuario y muestra, en este orden en el celular y en el DOM: **Gastos del mes**, **Hoy**, **Primeros pasos**, **Grupos** y **Calculadoras**. En el celular, el balance y "Nuevo movimiento" se ven enteros sin bajar. En Desktop, el mes va arriba a la izquierda (columna ancha) con Grupos debajo, Hoy y Primeros pasos a la derecha y las calculadoras abajo; con una sola de las dos columnas, queda angosto. Con el módulo Gastos apagado, Hoy va primero (en Desktop, a la izquierda, y Grupos a la derecha). Solo se ven los módulos activos.
  - **Hoy** es una sola lista: los **vencidos** arriba (todos, con el link "N vencido(s)" a Recordatorios), los recordatorios de hoy por hora, los sin hora y los hábitos que tocan hoy. Lo hecho queda tachado en su lugar (un vencido tachado, mientras la pantalla siga abierta). El contador "N de M hechos" incluye vencidos y solo aparece cuando cargaron todas las fuentes. Si una fuente falla o tarda, la otra se ve igual; cada error tiene su "Reintentar" y el error de un check se ve en su fila. Sin nada: "Hoy no tenés nada anotado. Lo que sumes aparece acá." con los botones para crear.
  - **Primeros pasos:** "Anotá un gasto", "Creá un hábito o un recordatorio" y "Activá los avisos" (la cuenta tiene algún dispositivo), solo de módulos activos. Se tildan con datos reales; no aparece hasta saber todos, ni si alguno no se pudo saber. El primero se tilda con cualquier movimiento (gasto o ingreso) del mes actual o el anterior. Desaparece al completarse o cerrarse, y eso se recuerda por cuenta en ese dispositivo (`localStorage`). En la demo es "Probá la demo", con tres sugerencias.
  - **Gastos del mes:** la hoja pera con balance, ingresos y gastos ("Todavía no anotaste movimientos este mes." si está vacío), "Nuevo movimiento" y "Ver gastos".
  - **Grupos:** lo que me deben y lo que debo por moneda (ARS y USD aparte, en centavos exactos, sin compensar un grupo con otro; "Estás al día" en cero) y los grupos. En la demo solo explica que no está disponible y no pide nada.
  - **Calculadoras:** un botón por cada una.
- **Landing pública:** `/` muestra una página de producto a quien **no tiene sesión** y nunca la tuvo en esa pestaña; no hace pedidos a la API salvo el refresh de sesión que ya existe. Con sesión, `/` es el Resumen. El resto de las rutas privadas siguen mandando a `/login` y **cerrar sesión (o que se venza) lleva a `/login`**, no a la landing. Login y registro tienen un enlace "Volver al inicio". No promete funciones que no existen. En orden:
  - **Inicio (hero):** "Probar sin registrarte" como acción principal (CU-19), "Crear cuenta" → `/register` e "Iniciar sesión" → `/login`, todo en la primera pantalla, y una captura del Resumen.
  - **Así se usa:** 5 pasos con captura y texto: gastos, hábitos, recordatorios con aviso (se activan en cada dispositivo; en iPhone, con la app instalada), Grupos (la demo no lo incluye) y las calculadoras.
  - **Cómo empezar:** probar o crear la cuenta, elegir módulos e instalarla en el celular.
  - **Quién ve tus datos:** gastos, hábitos y recordatorios, solo la cuenta; en Grupos, los miembros comparten gastos, pagos y saldos; las calculadoras no guardan nada; la contraseña se recupera por email.
  - **Llamado final:** otra vez la demo, "Crear cuenta" e "Iniciar sesión".
  - **Capturas:** reales, en WebP (claro y oscuro, 1x y 2x), con texto alternativo y tamaño fijo para no mover la página; se baja solo la del tema de la app (sin sesión, el claro) y son diferidas salvo la primera. Se regeneran con `pnpm landing:captures` cuando cambia una pantalla que se muestra, y se versionan.
- **PWA:** Manifest + meta tags iOS/Android para instalación en pantalla de inicio, y service worker que cachea solo la app (nunca la API; sin conexión la app abre pero no carga ni guarda datos). Las capturas de la landing (`.webp`) quedan fuera del precache. Probada en iPhone (Safari y app instalada); Android sin probar aún.
- **Diseño:** tema "Hum" (papel crema, tinta azul-negra, tipografía Chillax cargada desde Fontshare, controles de cartulina; el modo oscuro es una hoja de tinta), con tokens en `client/src/styles/`. El color de tinta sobre cada color de categoría o hábito se calcula según su contraste real.

---

## 6. Estrategia de Testing Modular, E2E y Gate Obligatorio

### 6.1. Tests Modulares (Unitarios e Integración)
Cada módulo de dominio mantiene sus propios tests aislados (`__tests__/`). Se corren con `pnpm test` (Vitest por paquete: `shared`, `server` contra Postgres en Docker y `client` con jsdom).

Reglas transversales de la suite:
- **Mock de API estricto en el client:** un pedido sin mock hace fallar el test (nunca devuelve 404 en silencio).
- Cada endpoint privado se prueba sin token (`401`); el `403 EMAIL_NOT_VERIFIED` de las rutas privadas se prueba en `auth/__tests__/email-verification.test.ts`.
- Un pedido rechazado no cambia lo guardado, y los errores se aseveran por código (no con `toThrow()` genérico).
- Sin selectores por clase CSS ni inserts directos a la base: los tests usan la interfaz pública.
- Seguridad HTTP: `origin-guard` (`403 FORBIDDEN_ORIGIN`), rate limit en Postgres y ventana de gracia del refresh.
- Logs (`core/errors/__tests__/log-error.test.ts`, con errores reales de la base, y los tests de cotización y avatar): sin `params`, `detail` ni credenciales.

- **`auth`:** hash de contraseñas, generación/verificación/rotación de JWT, registro con seeding atómico de categorías, rechazo de emails duplicados, aislamiento ante credenciales inválidas. Verificación de email: el registro envía un mail con el link (mailer falso inyectado) y sigue respondiendo `201` si el envío falla; un usuario sin verificar recibe `403 EMAIL_NOT_VERIFIED` en los endpoints privados pero refresca su sesión; token válido verifica, token inválido/usado/vencido → `400 INVALID_TOKEN` sin cambios; reenviar invalida el token anterior, no envía si ya está verificado y responde `503` sin mailer; el mailer de Resend se prueba con `fetch` simulado. Recuperación de contraseña (CU-13): mismo `202` para cuentas existentes, inexistentes, solo de Google y sin verificar; mail con el link y vencimiento de 30 minutos; límites por cuenta silenciosos y por IP con `429`/`503`; reseteo con token de un solo uso que cambia la contraseña (también la de una cuenta de Google), verifica el email y cierra todas las sesiones, y `400 INVALID_TOKEN` sin cambios para tokens desconocidos, usados o vencidos; el hook de E2E de enlace de reseteo no se monta fuera de `E2E_HOOKS=1`. Limpieza oportunista: al emitir una sesión se borran los refresh tokens vencidos del usuario (un rotado hace más de 30 s sigue detectándose como reuso), y el limitador borra a veces las filas vencidas de `rate_limits`. Los helpers de los demás módulos registran usuarios ya verificados; por ese cambio de requerimiento, los tests de `users` que leen `GET /users/me` esperan `emailVerified: true` (un usuario sin verificar recibe 403 ahí), y `emailVerified: false` se sigue comprobando en la respuesta del registro y en login/refresh de un usuario sin verificar.
- **`demo` (en `server`, `auth/__tests__/demo.test.ts`, por HTTP con reloj inyectado):** `POST /auth/demo` responde `201` con `user.demoExpiresAt` a 24 h, cookie de refresh y usuario verificado sin contraseña; los datos de muestra se ven por los `GET` públicos (gastos ARS y USD con la tasa fija, ingreso del mes, hábitos con racha, recordatorios de hoy y próximos, "hoy" por la `timezone` pedida) sin llamar a DolarApi; un usuario real no tiene `demoExpiresAt`; cada demo es un usuario nuevo; `timezone` inválida → `400`; el access y el refresh token no sobrepasan el vencimiento y el refresh vencido → `401`; cada restricción → `403 DEMO_ACCOUNT` sin cambiar nada (avatar sin llegar al uploader, reenvío, recuperación de contraseña) y las notificaciones push siguen permitidas; `purgeDemoAccountsJob` borra las demo vencidas con **cero filas** en todas las tablas que referencian al usuario, y deja intactos a los usuarios reales y a las demo vigentes; límite por IP (`429` al sexto pedido); tope global (`503` sin crear nada); `tickJobs` incluye la purga. Los tests existentes no cambian: `demoExpiresAt` solo se serializa cuando no es nulo.
- **`users`:** actualización de moneda base/`timezone`/preferencias de tarjeta, activación/desactivación de módulos, avatar (tipo por bytes, límite de 2 MB, `503` sin Cloudinary).
- **`expenses`:**
  - CRUD de categorías (incluyendo **edición de categorías prearmadas con cambio de nombre, ícono y color** y bloqueo IDOR entre usuarios).
  - Soft-archive de categoría con movimientos vs borrado físico sin movimientos.
  - Precisión monetaria exacta (sin errores de punto flotante).
  - Cálculo de balance y reporte mensual con mezcla de ARS + USD, y con movimientos de otra moneda base (`excludedCount`, `otherCurrencies`).
  - Overflow de `base_amount` → `400` (aritmética exacta con BigInt).
- **`exchange-rates`:** lectura desde cache dentro del TTL, refresco al expirar TTL, fallback ante fallo de API externa, cálculo exacto de la tasa efectiva con impuestos según modo de pago e IIBB, guardado del desglose y edición de snapshot; rechazo de multimoneda cuando la moneda base no es ARS.
- **`habits`:** cálculo de `currentStreak` y `bestStreak` para hábitos diarios y semanales, borde de medianoche con `timezone` (ej. `America/Argentina/Buenos_Aires` a las 22:30 hs local vs UTC), rechazo de días futuros.
- **`splits` (en `shared`, `splits.test.ts`):** reparto exacto en centavos (100 entre 3 → 33,34 / 33,33 / 33,33 en el orden de las filas), saldos, pagos voraces con a lo sumo `n − 1` transferencias, todos iguales → sin pagos, un solo pagador, validación del esquema (nombres obligatorios, recortados y únicos sin distinguir mayúsculas, montos ≥ 0 con ≤ 2 decimales, máximo de 12 dígitos enteros) y texto exacto del mensaje. El client prueba la pantalla con el mock estricto de la API (no hace ningún pedido propio), el copiado con y sin portapapeles y que no persiste nada. `users` y el registro comprueban que `splits` figura activo sin fila y se siembra para usuarios nuevos.
- **`payments` (en `shared`, `payments.test.ts`):** derivación de total / cuota / recargo desde cualquiera de los tres (con ida y vuelta), valor presente exacto en centavos (110.000 en 6 cuotas a 50 % anual → 97.893,88; con 0 % → el total), tasa implícita por bisección (sin interés → 0 %, 1 cuota de 110.000 contra 100.000 → 213,84 %, plan más barato que el contado → sin tasa), punto de equilibrio, ranking con recomendación y ahorro (ejemplo del usuario, 0 % → gana el contado, varios planes, empates con contado primero y luego orden de carga), texto de la explicación y validación del esquema (montos > 0 con ≤ 2 decimales, cuotas 1 a 60, tasa 0 a 1000, plan incompleto, recargo sin referencia, nada cargado). El client prueba la pantalla con el mock estricto de la API (no hace ningún pedido propio), el ejemplo renderizado, los mensajes de validación y que no persiste nada. `users` y el registro comprueban que `payments` figura activo sin fila y se siembra para usuarios nuevos.
- **`reminders`:**
  - En `shared` (`reminders.test.ts`): esquemas (título 1 a 120, notas, fecha real, hora `HH:MM`, recurrencia, días sin repetir y ordenados, mensajes en castellano) y la lógica de fechas: `occurrencesBetween` / `nextOccurrence` para `none`, diario, semanal con varios días y mensual (día 31 → último día del mes, febrero bisiesto y no bisiesto, vuelta al 31), y las secciones Vencidos / Hoy / Próximos / Sin fecha con sus reglas (ventana de 7 días, límite de 60 días solo para los que se repiten, hechos ocultos, orden).
  - En `server` (`reminders.test.ts`, por HTTP): `401` sin token en cada ruta, CRUD, validaciones (`400` con mensaje), IDOR (`404` en cada ruta con `:id` para el recordatorio de otro usuario, sin cambiarlo), tachar y destildar idempotentes, recurrente sin fecha, semanal sin días, ocurrencia inválida o futura, borrado físico que se lleva las marcas, el `PATCH` que conserva las marcas, y "hoy" por `users.timezone` en el borde de medianoche (22:30 en Buenos Aires = 01:30 UTC del día siguiente). `users` y el registro comprueban que `reminders` figura activo sin fila y se siembra para usuarios nuevos.
  - En `client`: la pantalla con el mock estricto de la API (secciones, estados vacíos, alta, check, edición, eliminación con confirmación, validación) y la lista "Hoy" del Resumen (solo con los módulos activos).
  - Calendario (CU-20): en `shared`, la grilla del mes (de lunes a domingo, meses que empiezan en domingo o lunes, febrero bisiesto), la semana de una fecha y las ocurrencias agrupadas por día con su orden; en `server`, `GET /reminders?from&to` (marcas del rango y fuera de la ventana de 60 días, bordes inclusivos, `400` en cada rango inválido, sin parámetros responde igual que antes, sin datos de otro usuario); en `client`, el selector, las dos vistas, la URL, la navegación y "Hoy", el detalle con sus acciones, el alta con la fecha cargada, el check deshabilitado en el futuro y el error con "Reintentar".
  - Categorías (CU-21): en `server`, CRUD por HTTP (`401`, validaciones, `409` por nombre repetido, `404` ajena), las 5 iniciales en registro, Google y demo, `categoryId` al crear y editar (propia, `null`, ajena → `400`, omitida en el `PATCH` conserva), eliminar deja el recordatorio y sus marcas sin categoría, el borrado de una demo no deja categorías, y la migración `0012` cargando las 5 a un usuario previo sin tocar sus recordatorios; en `client`, el campo en alta y edición, color y nombre en Lista, detalle y Resumen, los puntos del calendario, la pantalla de categorías y la falla de carga.
- **`notifications`:**
  - En `shared` (`notifications.test.ts`): esquema de la suscripción (endpoint `https`, claves obligatorias, propiedades desconocidas descartadas).
  - En `server` (`notifications.test.ts`, por HTTP, con el envío Web Push y el verificador de QStash inyectados como fakes): `401` sin token en las rutas privadas, `503` sin VAPID (clave pública, suscribir y probar) y que el resto de la API siga igual, suscribir (`201`), repetir sin duplicar, reasignar un `endpoint` ajeno, validación de la suscripción, borrar solo la propia (`204` idempotente), prueba con `sent`/`failed`, borrado de la suscripción con `410`/`404`, `failure_count` ante otros errores, lista y borrado por `id` de dispositivos solo propios (sin `endpoint`, claves ni user agent), `TTL`, urgencia y `tag` de cada envío (las cabeceras, contra la librería `web-push` real en `senders.test.ts`), rate limit de 5 cada 10 minutos, logs sin `endpoint` ni claves; el tick responde `503` sin claves de QStash, `401` sin firma o con firma inválida (sin ejecutar la lista de tareas) y `200` con firma válida sobre el cuerpo crudo, y que `express.json` siga funcionando en el resto de la API; una tarea que falla no frena a las demás. Avisos (CU-18, con reloj inyectado): recordatorio a su hora y con anticipación (incluido el día anterior), en la zona del usuario, agrupado si son varios, sin repetir en un segundo tick, sin aviso si está tachado, hecho, sin hora, con "Sin aviso", fuera de la ventana de 15 minutos, con el tipo, el interruptor general o el módulo apagados; empujoncitos de gastos y hábitos en su ventana, uno por día, solo si no hay gastos hoy o quedan hábitos de hoy, frenados por el horario silencioso (también el que cruza la medianoche) que no frena a los recordatorios; preferencias (`GET` con valores por defecto, `PATCH` parcial, validaciones `400` sin cambios, `401` sin token).
  - En `shared`: conversión de fecha y hora local a instante según la zona horaria (incluido un cambio de horario de verano) y esquemas de las preferencias. `env.test.ts` cubre el parseo de las variables VAPID y QStash (faltantes o inválidas se ignoran con aviso).
  - En `client`: los helpers de detección (sin soporte, iPhone sin instalar, permiso pendiente, rechazado, concedido; con `Notification`, `PushManager`, `navigator.serviceWorker` y `matchMedia` simulados), `urlBase64ToUint8Array`, la sección de Perfil en cada estado (incluido el `503`), activar, probar y desactivar con el mock estricto de la API, y el estado confirmado por el server (otra cuenta, clave vieja, sin red, al volver el foco), la lista de dispositivos, "Cuándo te avisamos" en el formulario, y los manejadores `push` / `notificationclick` del service worker (`public/push-sw.js`) ejecutados con un `self` simulado.
- **`groups`:**
  - En `shared` (`groups.test.ts`): esquemas, reparto exacto en centavos, saldos por moneda que suman cero y la lista de quién le paga a quién.
  - En `server` (`groups/__tests__/`, por HTTP sobre Postgres real): permisos por rol, invitación (vencimiento, reemplazo, cancelación, límite de intentos), salir, sacar y volver a unirse, `404` para quien no es miembro, `403` en la cuenta demo, paginación y concurrencia. `users` y el registro comprueban que `groups` figura en la lista de módulos.
  - En `client`: lista, detalle, formularios y unión por link con el mock estricto de la API, incluida la invitación que sobrevive el ingreso.
- **`hub` (en `client`, `features/hub/__tests__/`):** la lista "Hoy" (vencidos, contador, errores y vacío por fuente), "Primeros pasos" y las sugerencias de la demo, Grupos con sus totales por moneda y los módulos apagados.
- **`landing` (en `client`, `landing.test.tsx` y `App.test.tsx`):** sin sesión, `/` muestra la landing en lugar de redirigir al login; con sesión muestra el Resumen; las demás rutas privadas siguen yendo a `/login`; los botones llevan a `/register` y `/login`; las secciones y sus textos; las capturas con texto alternativo, tamaño fijo, carga diferida salvo la primera y según el tema.
- **`shared`:** esquemas Zod, cálculo exacto de la tasa efectiva y del desglose (reproduce USD 10 → $ 20.377,41), normalización de montos y fechas por zona horaria.

### 6.2. Tests End-to-End en Navegador Real (Playwright)
Suite E2E (`pnpm e2e`, en `e2e/`) ejecutable en navegador real: `Desktop 1440×900` y `Mobile 390×844` (Chromium), `iPhone` (WebKit, 390 px) y `push` (Web Push contra el build de producción); los tests de un solo viewport se separan con tags `@desktop`/`@mobile`, no con `skip`. Aparte, `pnpm e2e:visual` captura las pantallas principales para revisarlas a mano. Levanta server y client solos contra la base `hub_test` con una cotización fija sembrada (`seed-e2e.ts`), sin depender de internet ni de DolarApi; el `webServer` fija `RESEND_API_KEY=''` para no mandar mails reales. Flujos críticos:
1. **Registro / Login y Seeding:** crear cuenta nueva, ver la pantalla "Revisá tu correo", verificar el email (hook de E2E `POST /api/v1/__e2e/verify-email`, montado solo con `E2E_HOOKS=1` y fuera de producción) y comprobar que aparecen las categorías prearmadas y el Hub.
2. **Gestión de Categorías:** crear una categoría personalizada con ícono y color, **editar una categoría prearmada** cambiándole nombre, ícono y color, y verificar persistencia tras recargar la página; eliminar una categoría con movimientos la archiva y sin movimientos la quita (CU-07).
3. **Flujo Gasto Multimoneda + Balance:** cargar un ingreso en ARS y un gasto en USD, verificar visualización del equivalente aproximado en ARS, guardar y validar actualización del balance y reporte mensual; pagar con dólares no suma Ganancias; cambiar la moneda base separa los movimientos viejos en "Otras monedas base" (CU-09).
4. **Flujo Habit Tracker:** crear hábito, marcar check-in del día, verificar incremento de racha y persistencia tras recargar.
5. **Responsive + Sidebar Mobile:** verificar en viewport `390×844` que no hay overflow horizontal, abrir y cerrar el sidebar mobile, y navegar entre Resumen, Gastos, Hábitos y Módulos.
6. **Perfil y módulos:** guardar preferencias (tema, modo de pago e IIBB) y que persistan; desactivar un módulo lo saca del sidebar y conserva sus datos (CU-04).
7. **Recuperar contraseña:** registrarse, cerrar sesión, pedir el link desde "¿Olvidaste tu contraseña?", abrir el link (token del hook de E2E `POST /api/v1/__e2e/password-reset-link`, que emite el token sin enviar mail) y poner una contraseña nueva; iniciar sesión con la nueva funciona y con la vieja no (CU-13).
8. **Hub y PWA:** el Resumen muestra el balance del mes, la lista "Hoy" con check de un toque, Grupos y las calculadoras (acción rápida en Mobile); el manifest es válido, los íconos accesibles y están los meta tags de iOS.
9. **Dividir gastos (CU-14):** "Dividir gastos" aparece en el sidebar; cargar personas y montos muestra los pagos al instante, "Copiar mensaje" muestra "Copiado" y deja el texto en el portapapeles, y al recargar la pantalla vuelve vacía.
10. **Cómo pagar (CU-15):** "Cómo pagar" aparece en el sidebar; cargar contado $ 100.000, un plan de 6 cuotas con 10 % de recargo y 50 % anual recomienda pagar en cuotas (con el valor presente y el ahorro), y al recargar la pantalla vuelve vacía.
11. **Recordatorios (CU-16):** "Recordatorios" aparece en el sidebar; crear un recordatorio único para hoy y uno semanal, verlos en "Hoy" y "Próximos", tachar uno y verlo tachado en la lista "Hoy" del Resumen, y eliminar otro con confirmación.
12. **Landing pública:** sin sesión, `/` muestra la landing (un `h1` y los 5 pasos de "Así se usa") sin redirigir al login; "Crear cuenta" lleva a `/register` y "Volver al inicio" regresa a `/`; la demo, crear cuenta e iniciar sesión se ven sin bajar en el celular; solo pide la sesión a la API; las capturas de un solo tema cargan sin mover la página; contraste, objetivos de 44 px y sin desborde en claro y oscuro.
13. **Notificaciones (CU-17 y CU-18):** Perfil muestra la sección "Notificaciones" con su estado y el botón "Activar en este dispositivo" (o la explicación del estado); no se exige un servicio push real. Prender "¿Gastaste algo hoy?" y guardar persiste tras recargar.
14. **Cuenta demo (CU-19):** sin sesión, "Probar sin registrarte" (landing y login) abre el Hub con el banner "Cuenta demo: se borra en X horas", gastos, hábitos y recordatorios de muestra; en Perfil no se puede subir foto ni tocar email/contraseña; "Crear cuenta" lleva a `/register` con el formulario vacío.
15. **Calendario (CU-20):** en Recordatorios, pasar a "Calendario", ver en su día un recordatorio creado, tacharlo desde el detalle, agregar otro con "Agregar para este día", cambiar a "Semana" y que la vista siga al recargar; sin scroll horizontal en Mobile.
16. **Categorías de recordatorios (CU-21):** crear una categoría con su color, asignarla a un recordatorio nuevo y verla en la Lista y en el calendario; eliminarla y que el recordatorio siga, sin categoría.
17. **Grupos (CU-22):** con dos y tres usuarios en contextos separados: invitar con un link a alguien sin sesión, que se registra, verifica en otra pestaña y se une; gastos entre algunos o todos, en ARS y USD; saldos vistos por cada uno; permisos de miembro y admin; saldar con pagos; salir rechazado con deuda y permitido en cero; eliminar el grupo y que los demás vean que no existe; sin scroll horizontal en Mobile.

### 6.3. Reglas Innegociables de Calidad y Entrega
1. **Inmutabilidad de tests:** Una vez escrito y validado un test, **no puede modificarse, relajarse ni saltearse** para hacerlo pasar. Si un test falla tras un cambio, debe corregirse el código de producción. Solo se puede modificar un test si el requerimiento cambió explícitamente y se documentó/justificó previamente.
2. **Gate obligatorio antes de entregar:** Antes de presentar cualquier fase o versión al usuario, deben ejecutarse y pasar al 100%:
   - Typecheck (`tsc --noEmit` con `strict: true` en `shared/`, `client/`, `server/` y `e2e/`).
   - Lint (`eslint`).
   - Todos los tests modulares (unitarios e integración).
   - Toda la suite End-to-End de Playwright en navegador real (Desktop, Mobile, iPhone y push).
