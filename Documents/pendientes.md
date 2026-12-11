# Cosas pendientes

> Lista viva de lo que está abierto. Se actualiza en cada sesión: cuando un ítem se resuelve **se borra de acá** y su resolución (fecha + commit) se anota en la sesión correspondiente de [`decisiones.md`](./decisiones.md).
>
> Prioridad: **Alta** = antes de publicar lo último o riesgo de seguridad · **Media** = conviene antes de sumar módulos · **Baja** = cuando haya tiempo · **Futuro** = ideas y preparación, sin fecha.
>
> Última actualización: Sesión 4 (2026-12-11).

## Alta

### Publicar la verificación de email

- **Qué pasa:** `develop` tiene la verificación de email (`b8145c6`, `3e2070a`), pero `production` todavía no. Hasta publicar, la app online sigue sin pedir verificación.
- **Dónde:** Neon, Vercel, ramas `develop` → `production`.
- **Propuesta:** en este orden:
  1. Aplicar la migración `0005` a Neon con la **URL directa** (`DATABASE_URL=<neon-directa> pnpm --filter server db:migrate`) **antes** de desplegar: marca como verificadas las cuentas existentes; si se despliega primero, quedarían bloqueadas.
  2. Cargar en Vercel `RESEND_API_KEY`, `APP_URL` (`https://modular-hub.matuserafini.com`) y confirmar `NODE_ENV=production`.
  3. Merge de `develop` en `production` (y luego `main`).
  4. Probar en producción: registro, mail, link, y el reenvío.

### Verificar si quedaron hechas las tareas del lado de los servicios

- **Qué pasa:** las ibas a hacer vos (sesión 4) y no hay constancia de que estén terminadas.
- **Dónde:** Neon, Vercel, Google Cloud, Cloudinary.
- **Propuesta:** confirmar y, al confirmar, borrar este ítem:
  - **Rotar secretos** que aparecieron en la conversación (opcional pero recomendado): contraseña del rol `hub_owner` en Neon (actualizar `DATABASE_URL` en Vercel) y `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` (cierra todas las sesiones abiertas).
  - **Google Cloud:** sacar de los orígenes autorizados el dominio viejo `utilities-modular-hub.vercel.app`; dejar `http://localhost:5173` para desarrollo.
  - **Cloudinary:** borrar desde Media Library la foto de la cuenta de prueba usada antes de vaciar la base.

### Decidir si hace falta un botón "Ya verifiqué"

- **Qué pasa:** el usuario que verifica desde el mail en otra pestaña o dispositivo, vuelve a la pantalla "Revisá tu correo" y no se entera hasta recargar.
- **Dónde:** `client/` (pantalla `CheckEmailPage`).
- **Propuesta:** botón que vuelva a consultar `/users/me` (o refresque la sesión) y entre si ya está verificado. Decisión tuya: ¿vale la pena o alcanza con recargar?

## Media

### Recuperación de contraseña (próxima funcionalidad)

- **Qué pasa:** hoy no hay forma de recuperar una contraseña olvidada. Se dejó para un trabajo aparte (decisión de la Sesión 4).
- **Dónde:** `server/src/modules/auth/`, `client/`, `spec.md` (caso de uso nuevo).
- **Propuesta:** reutilizar el mailer de Resend y el patrón de token de un solo uso hasheado. Actualizar `spec.md` primero; TDD, gate y review, porque toca auth. Cuidar que un reseteo cierre las sesiones abiertas.

### Hallazgos de la review nativa y avisos del verificador (verificación de email)

Review `review-1b3c0e70cf985771` (commits `b8145c6` + `3e2070a`):

1. **El rate limiter de `resend` corre antes de `requireAuth`.**
   - Qué pasa: las llamadas sin autenticar consumen el cupo por IP.
   - Dónde: `server/src/modules/auth/` (rutas).
   - Propuesta: pasar `requireAuth` antes del limitador, o limitar por usuario.
2. **Un reenvío fallido borra el token anterior.**
   - Qué pasa: si falla el envío, el usuario pierde el link que todavía servía.
   - Dónde: servicio de verificación en `server/src/modules/auth/`.
   - Propuesta: emitir el token nuevo recién cuando el envío salió bien, o no borrar el anterior hasta entonces.
3. **El registro espera a Resend hasta el timeout de 10 s.**
   - Qué pasa: un Resend lento hace lento el registro.
   - Dónde: `register` en el servicio de auth y el mailer.
   - Propuesta: bajar el timeout o no bloquear la respuesta (sin colas: stateless).
4. **Log de error de envío duplicado entre registro y reenvío.**
   - Dónde: servicio de auth.
   - Propuesta: extraer una función compartida.
5. **`CheckEmailPage` llama a `useSubmit` con un `FormData` vacío.**
   - Dónde: `client/` (`CheckEmailPage`).
   - Propuesta: usar una llamada directa o un form con acción explícita.
6. **Sin test del camino 502 del reenvío** (Resend falla en `resend-verification`).
   - Dónde: `server/src/modules/auth/__tests__/`.
   - Propuesta: agregar el test.

Avisos del verificador (`gentle-ai-verify`), también sin resolver:

7. **Dos avisos:** (a) el default de `NODE_ENV` es `development`; la app depende de que Vercel tenga `NODE_ENV=production` (el README lo exige), y con `development` y sin `RESEND_API_KEY` se loguearía el link del mail; (b) dos reenvíos en paralelo pueden dejar dos tokens válidos (está limitado por rate limit y es el mismo usuario).
   - Propuesta (a): cambiar el default a `production` o fallar si falta en un entorno desplegado. (b): aceptarlo o hacer el reemplazo atómico.

### Auditoría de la sesión 2 (severidad baja, sin tocar)

- **Rate limit con la base caída:** `server/src/core/middleware/rate-limit.ts` usa `passOnStoreError: true`, así que si su base falla, el auth queda sin límite. _Propuesta:_ decidir si en producción conviene fallar cerrado.
- **Tablas que crecen:** `rate_limits` nunca se limpia, y en `refresh_tokens` los tokens rotados quedan para siempre (logout y robos sí borran sus filas). _Propuesta:_ limpieza oportunista dentro de las requests (no hay cron).
- **Login con Google vincula cuentas con contraseña** del mismo email. El spec lo permite y exige `email_verified`; con la verificación de email y el borrado de contraseña ajena (Sesión 4) el riesgo de _pre-hijacking_ quedó cubierto. _Propuesta:_ solo revisar si hay algo más para documentar en el spec.
- **Preview del formulario de movimientos usa float:** `client/src/features/expenses/transactions/TransactionForm.tsx` calcula la vista previa con tasa manual con `Number()`. Es solo visual (el server recalcula) pero rompe la regla "nunca float". _Propuesta:_ usar el cálculo exacto de `shared`.
- **Categorías archivadas no se pueden editar** (PATCH devuelve 404) y CU-06 dice "cualquier categoría". _Propuesta:_ decidir la regla y alinear spec y código.

## Baja

- **Hábitos:** `GET /habits?date=` acepta fechas futuras; en un hábito semanal se puede marcar un día que no le toca (se guarda y después se ignora en la racha). Dónde: módulo `habits` del server. _Propuesta:_ rechazar ambos con 400.
- **Contradicciones spec vs código sin decisión** (detectadas al sincronizar la documentación en la Sesión 4; no se tocaron ni spec ni código):
  - `spec.md` §1.1 y §1.2 prometen un `seed.ts` reproducible de desarrollo; en `server/src/db/` solo existe `seed-e2e.ts` (cotización fija de los E2E). _Propuesta:_ decidir si se escribe el seed o se saca del spec.
  - `spec.md` §2 y §3 nombran los campos de la API en snake_case (`base_currency`, `card_payment_mode`, `iibb_rate`, `group_name`, `frequency_type`, `target_days`, `log_date`), pero el JSON real es camelCase (`baseCurrency`, `cardPaymentMode`, `iibbRate`, `groupName`, `frequencyType`, `targetDays`, `date`; ver `shared/src/users.ts`, `habits.ts`). _Propuesta:_ aclarar en el spec que las columnas son snake_case y el JSON camelCase.
  - `Documents/README.md` dice que ante una diferencia gana `spec.md`; `CLAUDE.md` dice que se pregunta. _Propuesta:_ unificar la regla.
- **Respuestas de borrado distintas:** categorías y hábitos devuelven 200 con cuerpo y movimientos devuelve 204; el spec no define cuál corresponde. _Propuesta:_ definir en `spec.md` y unificar.
- **Repositorios sin filtro de dueño:** `hardDelete`, `archive` y `count…` de categorías y hábitos filtran solo por `id`; hoy son seguros porque quien los llama verifica antes. _Propuesta:_ exigir `userId` en el repositorio.
- **Base de datos sin `CHECK`** en las columnas tipo enum (`type`, `theme`, `frequency_type`, `card_payment_mode`); solo las valida Zod. _Propuesta:_ migración con `CHECK`.
- **Código:** imports duplicados en `server/src/modules/expenses/expenses.routes.ts`, y el handler del reporte mensual está escrito directo en el archivo de rutas en vez de un controller. _Propuesta:_ limpiar.
- **Tasa manual ignorada:** un PATCH con `exchangeRate` sobre un movimiento en moneda base se ignora sin avisar. _Propuesta:_ responder 400 o documentarlo.
- **Endpoint de cotización:** devuelve la tasa oficial sin impuestos, que se aplican en el client y en el server al guardar; el spec §3 es ambiguo. _Propuesta:_ aclarar el spec.
- **Registro:** `registerUser` convierte cualquier violación de unicidad (incluido un choque del seed) en el 409 de "email ya existe". Hoy no se puede dar con las categorías reales. _Propuesta:_ distinguir por constraint.
- **Test de conexión a la base:** `server/src/__tests__/db.test.ts` tiene un límite de tiempo real de 4 s que puede fallar en una máquina cargada. _Propuesta:_ subir el límite o inyectar el reloj.
- **Detalles menores de la revisión de M0:**
  - Otros errores del parser de JSON (encoding no soportado, request abortada) responden 500 en vez de 4xx.
  - El manejador de errores no verifica `res.headersSent`.
  - La regla de `vercel.json` sirve `index.html` también para `/api` sin barra final.
  - La ruta de prueba `/__echo` depende solo de `NODE_ENV === 'test'`.
  - El `webServer` de los E2E no fija `NODE_ENV`.
- **Diseño (hallmark):**
  - Paleta propia para categorías y hábitos (gate 74): hoy son los colores por defecto de Tailwind; cambiarlos exige tocar tests validados que los nombran, así que necesita tu OK.
  - _Skeletons_ de carga con la forma de lo que viene, en lugar de "Cargando…".
  - Revisión final de hallmark en contexto limpio (no se corrió, para ahorrar consumo) y modo _render_ de sloplint (necesita `puppeteer-core`).
- **Probar la PWA en Android** (en iPhone ya se probó en la Sesión 3).
- **Revisión independiente de M1 a M10:** no se hizo en la Sesión 1; sigue sin hacerse, sobre todo en auth y dinero (parte de auth ya pasó por reviews nativas).
- **Migraciones en producción:** hoy se aplican a mano a Neon antes de publicar. _Propuesta:_ automatizarlas como paso previo al deploy.
- **Dependencias deprecadas transitivas:** `@esbuild-kit/*` (viene de drizzle-kit) y `glob@11` (devDeps del client). Sus paquetes padre ya están en la última versión; se resuelve cuando ellos actualicen.
- **Entorno de desarrollo:**
  - Parar `pnpm dev` antes de `pnpm e2e`: Playwright usa `reuseExistingServer` y, si encuentra algo en `:3000` y `:5173`, se conecta a tu servidor de desarrollo (base `hub_dev`, límite de 20 intentos).
  - Limpiar las cuentas `…@example.com` que quedaron en `hub_dev` y decidir si se borra la base extra `hub_e2e` (`drop database hub_e2e`).
  - Correr `pnpm exec prettier --check .` en tu máquina para confirmar el formato de todo el repo.

## Futuro

- **Preparación para la app nativa** (`intent.md` §5):
  1. **Sesión para mobile:** hoy el refresh token viaja en una cookie httpOnly, incómoda en una app nativa. Agregar una variante con el refresh token en el body, guardado en el almacenamiento seguro del teléfono (Keychain / Keystore). Toca auth: con tests, verificador y review.
  2. **Compatibilidad de la API:** una vez publicada la app, no renombrar ni quitar campos de `/api/v1`; los cambios incompatibles van a `/v2`.
  3. **Monorepo:** agregar un paquete `mobile/` (por ejemplo Expo) que importe `@hub/shared`. Metro necesita configuración para pnpm workspaces.
  4. **`shared/` tiene que seguir siendo TypeScript puro:** sin APIs del navegador ni de Node.
- **Captura por voz o texto con IA** (`intent.md` §5.3): puede necesitar una cola o un worker por los límites de las funciones serverless.
- **Nuevos módulos** (`intent.md` §5.2): anotador relámpago, contador de rachas ("días desde que dejé X") y otros de utilidad personal.
- **Capacidades SaaS / Freemium** (`intent.md` §5.4): planes, límites de uso, módulos premium y facturación.
- **App mobile nativa** (`intent.md` §5.5): cliente (por ejemplo React Native) conectado a la misma API REST + JWT.
