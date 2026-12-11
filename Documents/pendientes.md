# Cosas pendientes

> Lista viva de lo que está abierto. Se actualiza en cada sesión: cuando un ítem se resuelve **se borra de acá** y su resolución (fecha + commit) se anota en la sesión correspondiente de [`decisiones.md`](./decisiones.md).
>
> Prioridad: **Alta** = antes de publicar lo último o riesgo de seguridad · **Media** = conviene antes de sumar módulos · **Baja** = cuando haya tiempo · **Futuro** = ideas y preparación, sin fecha.
>
> Última actualización: Sesión 4 cierre (2026-12-11).

## Cómo retomar la próxima sesión

1. Leé `CLAUDE.md`, este archivo y la última sesión de [`decisiones.md`](./decisiones.md).
2. `git pull` en `develop` (todas las ramas quedaron iguales en el último commit, `f798652`).
3. `pnpm install`, `pnpm db:up` y `pnpm --filter server db:migrate` (la base local `hub_dev` necesita la migración `0005`).
4. Parar `pnpm dev` antes de correr `pnpm e2e`.
5. Neon y Vercel: las CLIs por `npx` (`neonctl`, `vercel`) ya tienen la sesión iniciada en esta máquina.
6. Para publicar, en este orden: (1) migraciones nuevas a Neon con la URL **directa**; (2) variables nuevas en Vercel; (3) `develop` → `production` por fast-forward y push; (4) igualar `main`.

## Próximos pasos recomendados

1. **Confirmar las tareas de servicios y limpiar Neon:** rotar secretos, orígenes de Google y Cloudinary (primer ítem de Alta); borrar la rama `backup-pre-0005` cuando producción esté confirmada como estable. _Motivo:_ riesgo de seguridad y cabos sueltos.
2. **Arreglar el manejo de fallas del reenvío:** hoy un envío fallido borra el token anterior y gasta el tope por hora (Media, hallazgo 1). _Motivo:_ cambio chico que mejora la resiliencia con Resend caído.
3. **Decidir el botón "Ya verifiqué".** _Motivo:_ es una decisión tuya y destraba el trabajo en `CheckEmailPage`.
4. **Recuperación de contraseña** con el mismo mailer. _Motivo:_ es la próxima funcionalidad; reutilizar el patrón de la tabla de tokens y escribir `spec.md` primero.
5. **Después, las deudas de prioridad Media y Baja.** _Motivo:_ conviene bajarlas antes de sumar módulos.

## Recomendaciones

- Mantener el orden `spec.md` primero y después TDD.
- Publicar solo con el checklist de arriba.
- Después de cada deploy, quien tenga la app abierta ve "Hay una versión nueva": avisarle que toque **Recargar**.
- Considerar automatizar las migraciones antes del deploy (ver "Migraciones en producción" en Baja).
- Mantener las reviews nativas para los cambios de auth y de datos.
- Considerar un workflow de CI que corra `pnpm gate` en cada push: hoy no existe `.github/workflows`. Es una recomendación, no está decidido.

## Alta

### Verificar si quedaron hechas las tareas del lado de los servicios

- **Qué pasa:** las ibas a hacer vos (sesión 4) y no hay constancia de que estén terminadas.
- **Dónde:** Neon, Vercel, Google Cloud, Cloudinary.
- **Propuesta:** confirmar y, al confirmar, borrar este ítem:
  - **Rotar secretos** que aparecieron en la conversación (opcional pero recomendado): contraseña del rol `hub_owner` en Neon (actualizar `DATABASE_URL` en Vercel) y `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` (cierra todas las sesiones abiertas).
  - **Google Cloud:** sacar de los orígenes autorizados el dominio viejo `utilities-modular-hub.vercel.app`; dejar `http://localhost:5173` para desarrollo.
  - **Cloudinary:** borrar desde Media Library la foto de la cuenta de prueba usada antes de vaciar la base.

### Borrar la rama de respaldo `backup-pre-0005` en Neon

- **Qué pasa:** quedó la rama creada antes de aplicar la migración `0005` a producción.
- **Dónde:** Neon.
- **Propuesta:** borrarla cuando se confirme que producción es estable (por ejemplo `npx neonctl branches delete backup-pre-0005`).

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

1. **Un reenvío fallido borra el token anterior.**
   - Qué pasa: si falla el envío, el usuario pierde el link que todavía servía.
   - Dónde: servicio de verificación en `server/src/modules/auth/`.
   - Propuesta: emitir el token nuevo recién cuando el envío salió bien, o no borrar el anterior hasta entonces.
   - Además (review `review-12733bb27cbb979c`): un envío fallido igual gasta uno de los 5 reenvíos por hora y reinicia la espera de 60 s. Con Resend caído, cinco intentos dejan al usuario una hora sin poder reenviar. Conviene contar el reenvío recién cuando el mail salió.
2. **El registro espera a Resend hasta el timeout de 10 s.**
   - Qué pasa: un Resend lento hace lento el registro.
   - Dónde: `register` en el servicio de auth y el mailer.
   - Propuesta: bajar el timeout o no bloquear la respuesta (sin colas: stateless).
3. **Log de error de envío duplicado entre registro y reenvío.**
   - Dónde: servicio de auth.
   - Propuesta: extraer una función compartida.
4. **`CheckEmailPage` llama a `useSubmit` con un `FormData` vacío.**
   - Dónde: `client/` (`CheckEmailPage`).
   - Propuesta: usar una llamada directa o un form con acción explícita.
5. **Sin test del camino 502 del reenvío** (Resend falla en `resend-verification`).
   - Dónde: `server/src/modules/auth/__tests__/`.
   - Propuesta: agregar el test.
6. **Dos reenvíos simultáneos pueden saltear la espera de 60 s** (verificador, sesión 4).
   - Qué pasa: la espera se chequea leyendo la fecha del último token y después emitiendo uno nuevo, sin candado; dos pedidos exactamente simultáneos justo al terminar el minuto podrían mandar dos mails. El tope de 5 por hora lo sigue acotando y el botón se deshabilita al tocarlo, así que solo lo logra un script. No se reprodujo con dos pedidos en paralelo en los tests.
   - Dónde: `server/src/modules/auth/email-verification.service.ts` (`resendCooldownSeconds` + `issueAndSend`).
   - Propuesta: si aparece en los logs, chequear la espera dentro de una transacción con `pg_advisory_xact_lock` por usuario.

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
- **El hook del aviso de versión nueva no tiene test en navegador real:** `client/src/app/pwa/useServiceWorkerUpdate.ts`. _Propuesta:_ verificarlo a mano en el próximo deploy o agregar un test de Playwright contra el build de producción.
- **La cuenta regresiva arranca en 60 s en cada carga de la pantalla:** `CheckEmailPage`, aunque el servidor ya haya contado parte de la espera. _Propuesta:_ que el server devuelva los segundos que faltan (por ejemplo en la sesión o en un GET).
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
