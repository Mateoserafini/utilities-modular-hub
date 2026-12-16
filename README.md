# Utilities Modular Hub

Hub de utilidades personales: **Gestor de Gastos** (con dólares e impuestos de tarjeta), **Habit Tracker**, **Recordatorios** (cosas con fecha y rutinas que se repiten) y dos calculadoras instantáneas, **Dividir gastos** y **Cómo pagar**, en una sola app web responsive (Desktop + Mobile). Multi-usuario, con los datos de cada uno aislados.

- Visión y alcance: [`Documents/intent.md`](Documents/intent.md)
- Especificación técnica (modelo de datos, API, casos de uso): [`Documents/spec.md`](Documents/spec.md)
- Registro de sesiones y decisiones: [`Documents/decisiones.md`](Documents/decisiones.md)
- Cosas pendientes: [`Documents/pendientes.md`](Documents/pendientes.md)

## Probala online

La app está publicada en **https://modular-hub.matuserafini.com**. Creá una cuenta con email y contraseña o entrá con Google, y usala como cualquier app.

- **En la computadora:** abrí el link en cualquier navegador.
- **En el iPhone (como app):** abrí el link en **Safari** → **Compartir** → **Agregar a pantalla de inicio**. Queda un ícono "Hub" que abre la app a pantalla completa. La primera vez hay que iniciar sesión dentro de la app instalada, porque no comparte la sesión con Safari; después la sesión se conserva al cerrarla y abrirla.
- **En Android:** abrí el link en Chrome → menú → **Instalar app**.

Sin internet la app abre, pero no carga ni guarda datos: todo vive en el servidor.

### Cómo se publica

- **Hosting:** Vercel (frontend estático + la API como una sola función serverless, región São Paulo `gru1`). Base de datos en **Neon** (Postgres 17, rama `production`).
- **Publicación automática:** cada push a la rama **`production`** dispara un build y, si sale bien, queda publicado en el dominio solo. Los pushes a `develop` y `main` **no** despliegan nada (Vercel los ignora con el *Ignored Build Step*).
- **Para publicar:** trabajar en `develop` y, cuando esté listo, llevar `develop` a `production` (fast-forward) y pushear. `main` se iguala después.
- **Build:** `pnpm build:vercel` compila el client con Vite y empaqueta la API con esbuild ([`scripts/build-vercel.mjs`](scripts/build-vercel.mjs)) en el formato *Build Output API* de Vercel (`.vercel/output/`, no se sube a git).
- **Migraciones:** no corren en el deploy. Si un cambio trae migraciones nuevas, hay que aplicarlas a Neon **antes** de publicar con `pnpm db:migrate:prod` ([`scripts/migrate-prod.mjs`](scripts/migrate-prod.mjs)): crea una rama de backup `backup-pre-migrate-<fecha>` en Neon, aplica las migraciones con la URL *directa* (sin imprimirla) y muestra cuántas había antes y después. Requiere `neonctl` con sesión iniciada; `--dry-run` muestra los pasos sin ejecutarlos.
- **CI:** GitHub Actions corre `pnpm gate` ([`.github/workflows/gate.yml`](.github/workflows/gate.yml)) en cada push a `develop` y en los pull requests a `develop`/`production`. Es solo un control: no publica nada.
- **Variables de producción** (se cargan en Vercel → Settings → Environment Variables): `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ALLOWED_ORIGINS` (`https://modular-hub.matuserafini.com`), `NODE_ENV=production`, `AUTH_RATE_LIMIT_MAX`, `GOOGLE_CLIENT_ID`, `VITE_GOOGLE_CLIENT_ID`, `CLOUDINARY_URL`, `RESEND_API_KEY` (envío del email de verificación) y `APP_URL` (`https://modular-hub.matuserafini.com`, base del link del email; si falta, se usa el primer origen de `CORS_ALLOWED_ORIGINS`). `MAIL_FROM` es opcional (por defecto `Modular Hub <no-reply@matuserafini.com>`).
- **Notificaciones push** (opcionales; sin ellas la app anda igual y esa función responde 503): `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY` (par de claves VAPID, las dos; se generan una sola vez con `pnpm --filter server exec web-push generate-vapid-keys` y la privada no se comparte ni se commitea), `VAPID_SUBJECT` (opcional; `mailto:` o `https:`, por defecto sale de `MAIL_FROM`), `QSTASH_CURRENT_SIGNING_KEY` y `QSTASH_NEXT_SIGNING_KEY` (claves de firma de QStash, las dos; Upstash console → QStash → Signing keys).
- **Pasos manuales de QStash** (una sola vez, después de publicar): (1) cargar las dos signing keys en Vercel y volver a desplegar; (2) en la consola de Upstash → QStash → **Schedules** → *Create schedule*: destino `https://modular-hub.matuserafini.com/api/v1/internal/notifications/tick`, método `POST`, cron `*/5 * * * *` (cada 5 minutos). El destino tiene que ser exactamente esa URL (el server la compara con `APP_URL`, o con el primer origen de `CORS_ALLOWED_ORIGINS` si falta). Cada llamada verifica la firma y corre los avisos (recordatorios y empujoncitos, CU-18).
- Si cambia el dominio, hay que actualizar `CORS_ALLOWED_ORIGINS`, `APP_URL` y los orígenes autorizados del cliente OAuth en Google Cloud.

---

## Cómo levantarla en tu máquina

### Requisitos

- **Node 26 (LTS)** y **pnpm 12** (`npm i -g pnpm` si no lo tenés).
- **Docker Desktop** corriendo (la base de datos local es un Postgres en un contenedor).

### Primera vez

```powershell
pnpm install
```

```powershell
Copy-Item .env.example .env
```

Abrí `.env` y reemplazá `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET` por textos largos al azar (mínimo 32 caracteres). Si ya tenés un `.env` de la sesión anterior, no hace falta tocarlo.

```powershell
pnpm db:up
```

Levanta Postgres 17 en Docker, en el puerto **5433** (no 5432, para no chocar con un Postgres instalado en tu máquina). Crea dos bases: `hub_dev` (la que usás al probar) y `hub_test` (la que usan los tests; se borra y rellena sola).

```powershell
pnpm --filter server db:migrate
```

Crea las tablas en `hub_dev`. Repetilo cada vez que haya migraciones nuevas.

### Día a día

```powershell
pnpm dev
```

Abre el server en `http://localhost:3000` y la app en **http://localhost:5173**. Entrá a esa URL, creá una cuenta y listo. Para probar la vista mobile, usá las herramientas de desarrollador del navegador (modo dispositivo, 390×844).

### Qué probar en la app

1. **Registro / login**: crear cuenta; la app muestra "Revisá tu correo" hasta verificar el email. Sin `RESEND_API_KEY` en `.env`, el link de verificación se imprime en la consola del server (`pnpm dev`): abrilo en el navegador. Después: recargar (la sesión sigue), cerrar sesión desde el pie del sidebar.
2. **Resumen (Hub)**: balance del mes y hábitos de hoy con check de un toque. En Mobile, el botón flotante **+** abre "Nuevo movimiento" o "Marcar hábitos".
3. **Sidebar**: fijo en Desktop; en Mobile se abre con el botón de menú y se cierra con `Escape`, tocando afuera o al navegar.
4. **Perfil** (tu nombre al pie del sidebar): nombre, moneda base, zona horaria, tema claro/oscuro, foto, "Compras en dólares" (modo de pago del resumen + IIBB) y **Notificaciones** ("Activar en este dispositivo", "Probar notificación" y "Desactivar", más "Qué avisos recibir": interruptor general, recordatorios, "¿Gastaste algo hoy?" y "Hábitos pendientes" con su hora, y horario silencioso; el service worker solo existe en el build de producción, así que recibir la prueba de verdad se comprueba en el sitio publicado y con las variables `VAPID_*` cargadas; en iPhone solo con la app instalada).
5. **Módulos**: desactivar cualquiera (Gastos, Hábitos, Recordatorios, Dividir gastos, Cómo pagar) lo saca del sidebar sin borrar datos.
6. **Gastos → Categorías**: las 11 prearmadas, crear, editar (nombre, ícono, color), eliminar/archivar.
7. **Gastos**: cargar gastos e ingresos en ARS; cargar uno en **USD** y ver el desglose tipo impuestito (oficial + IVA + IIBB + Ganancias según el modo de pago); resumen del mes con balance y barras por categoría; navegar meses.
8. **Hábitos**: crear (diario o días específicos), marcar hoy en un toque, tildar días anteriores en la matriz, ver rachas.
9. **Dividir gastos**: cargar personas con lo que puso cada una (vacío cuenta como $ 0); aparece al instante cuánto le paga cada una a quién; **Copiar mensaje** deja el texto listo para mandar al grupo. No guarda nada: al recargar vuelve vacía.
10. **Cómo pagar**: poner tu tasa anual, el precio de contado y uno o varios planes de cuotas (por total, valor de cuota o % de recargo). Ranking al valor de hoy y recomendación; ejemplo: contado $ 100.000, 6 cuotas con 10 % de recargo y 50 % anual → conviene pagar en cuotas. No guarda nada.
11. **Recordatorios**: agregar uno con título (y opcionalmente fecha, hora, repetición diaria, semanal o mensual, y notas); aparece en Hoy, Próximos, Vencidos o Sin fecha; tildarlo en un toque, editarlo y eliminarlo (con confirmación). En el Resumen, el bloque "Recordatorios de hoy". Con hora, el campo "Aviso" elige cuándo llega la notificación (a su hora o antes); con las notificaciones activas, llega en el tick de QStash siguiente (hasta 5 minutos después).
12. **Landing**: sin sesión (ventana privada), `http://localhost:5173/` muestra la página de producto con "Crear cuenta" e "Iniciar sesión"; con sesión, `/` es el Resumen.
13. **Cuenta demo**: sin sesión, **Probar sin registrarte** (en la landing y en el login) abre el Hub con una cuenta nueva con gastos, hábitos y recordatorios de muestra y el banner "Cuenta demo: se borra en X horas"; en Perfil no se puede subir foto. **Crear cuenta** en el banner cierra la demo y lleva a `/register` con el formulario vacío. Al cumplirse las 24 horas la sesión termina y el tick de QStash borra la cuenta. Límite: 5 cuentas demo por hora e IP.

> **Login con Google y foto de perfil** necesitan credenciales reales en `.env` (`GOOGLE_CLIENT_ID`, `VITE_GOOGLE_CLIENT_ID`, `CLOUDINARY_URL`). Sin ellas el botón de Google no aparece y subir foto responde "no está configurado"; el resto funciona igual.
>
> **PWA (instalar en el celular)**: el service worker solo se genera en el build de producción (`pnpm --filter client build`); en `pnpm dev` no hay instalación offline. Para probarla en el celular, usá la versión publicada (ver "Probala online").
>
> **Cotización del dólar**: en desarrollo se consulta DolarApi de verdad (necesita internet). Si no responde, la app te pide cargar la cotización a mano.

### Tests y verificación

| Comando | Qué hace |
| :--- | :--- |
| `pnpm test` | Tests unitarios e integración de `shared`, `server` y `client` (Vitest). Necesita `pnpm db:up`. |
| `pnpm e2e` | Tests en navegador real con Playwright, en Desktop (1440×900) y Mobile (390×844). Levanta server y client solos contra `hub_test`. Parar `pnpm dev` antes: si hay algo en `:3000`/`:5173`, Playwright lo reusa y fallan. |
| `pnpm typecheck` | TypeScript estricto en todos los paquetes. |
| `pnpm lint` | ESLint. |
| `pnpm gate` | Todo lo anterior junto. Es el "gate" obligatorio antes de dar un módulo por terminado. |

La primera vez que corras `pnpm e2e` puede pedirte instalar el navegador: `pnpm exec playwright install chromium`.

Para ver el reporte visual de Playwright (con capturas si algo falla): `pnpm exec playwright show-report playwright-report`.

---

## Estructura de carpetas y por qué

Tu idea original era `client/`, `server/`, `docs/` y `README.md`. Esas cuatro piezas siguen siendo el corazón del repo (los docs están en `Documents/`, como ya los tenías). Lo demás que aparece en la raíz existe por una razón concreta; nada sobra:

```text
utilities-modular-hub/
├── client/              App React (lo que ves en el navegador)
├── server/              API Express + base de datos
├── shared/              Código que usan client y server a la vez
├── e2e/                 Tests de navegador real (Playwright)
├── docker/              Script que crea la base de tests (1 archivo)
├── scripts/             Build para Vercel e íconos de la PWA
├── Documents/           intent, spec, decisiones y pendientes (índice en Documents/README.md)
├── docker-compose.yml   Postgres local en Docker
├── package.json         Scripts de todo el repo (dev, test, gate…)
├── pnpm-workspace.yaml  Declara que client, server y shared son un solo monorepo
├── tsconfig.base.json   Reglas de TypeScript comunes (strict) que heredan todos
├── eslint.config.js     Reglas de lint de todo el repo
├── vercel.json          Cómo se despliega en Vercel
├── .env.example         Variables de entorno de ejemplo (el .env real no se sube)
└── .gitignore, .gitattributes, .prettierrc.json
```

### Por qué cada cosa

- **`shared/`**: el server valida cada request con Zod y el client usa **los mismos** esquemas para validar formularios y respuestas. También vive acá el cálculo del dólar con impuestos y los de Dividir gastos (`splits.ts`) y Cómo pagar (`payments.ts`) (todos con aritmética exacta), los módulos disponibles, los catálogos de íconos y las fechas por zona horaria. Si estuviera duplicado en client y server, tarde o temprano dirían cosas distintas. Es un paquete del monorepo (`@hub/shared`) que los otros dos importan.
- **`e2e/`**: los tests de Playwright prueban client + server + base de datos juntos, así que no pertenecen a ninguno de los dos. Por eso tienen su carpeta.
- **`scripts/`**: `build-vercel.mjs` arma lo que se publica en Vercel (el client compilado + la API empaquetada en un solo archivo, cuya entrada es `server/src/vercel.ts`). `render-icons.mjs` se corre a mano y genera los PNG de la PWA desde `client/public/icon.svg`.
- **`docker/` + `docker-compose.yml`**: base de datos local sin instalar nada más que Docker, y una base separada para tests que se puede borrar sin miedo.
- **Archivos de configuración en la raíz** (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.js`): son del monorepo entero. Con ellos un solo `pnpm install` instala todo y un solo `pnpm gate` verifica todo.
- **Tres carpetas parecidas, tres cosas distintas**: `shared/` en la raíz es el paquete `@hub/shared` que usan client y server. Adentro de cada app, la base técnica propia se llama `core/` (`server/src/core/`, `client/src/core/`) para no confundirla con ese paquete.
- **Carpetas que aparecen pero no se suben a git**: `node_modules/` (dependencias), `.vercel/` (salida del build de Vercel), `.hallmark/` (capturas y registros de la auditoría de diseño), `playwright-report/` y `test-results/` (resultados de tests), `.superpowers/`, `.atl/`, `.claude/` y `odd/` (archivos de trabajo de los asistentes; `odd/` guarda el seguimiento temporal de cada trabajo grande), `.env` (tus secretos). Están en `.gitignore`.

### Adentro de `server/src/`

```text
config/        env.ts (variables validadas con Zod), db.ts (conexión a Postgres)
db/schema/     tablas (Drizzle)        db/migrations/  SQL generado y versionado
core/          errores, middlewares (auth JWT, email verificado, validación, rate limit, orígenes, errores)
modules/       un módulo por dominio, cada uno con routes, service, repository y __tests__
  auth/            registro, login, Google, refresh, logout y verificación de email (Resend)
  users/           perfil, preferencias, módulos activos, avatar
  expenses/        categorías, movimientos, reporte mensual
  exchange-rates/  cache de cotización y cliente de DolarApi
  habits/          hábitos, check-ins y cálculo de rachas
                   (Dividir gastos y Cómo pagar no tienen módulo en el server: son calculadoras solo del client)
app.ts         arma la app (sin abrir puertos: sirve para tests y para Vercel)
main.ts        la levanta en el puerto 3000 en local
vercel.ts      entrada de la función de Vercel (exporta la app)
```

### Adentro de `client/src/`

```text
app/        router, sesión (AuthProvider), shell con sidebar, tema
features/   una carpeta por pantalla: auth, hub, expenses, habits, splits, payments, modules, profile
core/       cliente HTTP (con refresh automático), componentes, utilidades de formato
test/       helpers de tests
```

---

## Ramas

- **`develop`**: acá se desarrolla todo.
- **`production`**: recibe `develop` cuando se publica. **Cada push a esta rama se despliega solo** en https://modular-hub.matuserafini.com.
- **`main`**: copia de `production`, con extras de documentación si hace falta. No despliega.

Por ahora las tres ramas son clones de `develop`.

## Stack

React 19 + TypeScript + Tailwind 4 + Vite · Express 5 + TypeScript · PostgreSQL (Docker en local, Neon en producción) con Drizzle ORM · Zod · JWT (access en memoria + refresh en cookie httpOnly) · Vitest + Supertest + Playwright · pnpm workspaces.
