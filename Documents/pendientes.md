# Cosas pendientes

> Lista viva de lo que está abierto. Se actualiza en cada sesión: cuando un ítem se resuelve **se borra de acá** y su resolución (fecha + commit) se anota en la sesión correspondiente de [`decisiones.md`](./decisiones.md).
>
> Prioridad: **Alta** = antes de publicar lo último o riesgo de seguridad · **Media** = conviene antes de sumar módulos · **Baja** = cuando haya tiempo · **Futuro** = ideas y preparación, sin fecha.
>
> Última actualización: Sesión 7 (2026-12-14).

## Cómo retomar la próxima sesión

1. Leé `CLAUDE.md`, este archivo y la última sesión de [`decisiones.md`](./decisiones.md).
2. `git pull` en `develop`.
3. `pnpm install`, `pnpm db:up` y `pnpm --filter server db:migrate` (la base local `hub_dev` necesita las migraciones hasta la `0007`, la de recordatorios).
4. Parar `pnpm dev` antes de correr `pnpm e2e`.
5. Neon y Vercel: las CLIs por `npx` (`neonctl`, `vercel`) ya tienen la sesión iniciada en esta máquina.
6. Para publicar, en este orden: (1) migraciones nuevas a Neon con `pnpm db:migrate:prod` (crea el respaldo y usa la URL **directa** sin mostrarla); (2) variables nuevas en Vercel; (3) `develop` → `production` por fast-forward y push; (4) igualar `main`.
7. El CI de GitHub Actions corre `pnpm gate` en cada push a `develop`.
8. Estado al cierre de la Sesión 7: `develop` con los Recordatorios (CU-16, migración `0007`) publicados en producción y la landing pública en `/`. Gate de la fase 1: shared 200, server 404, client 202, E2E 68 (la landing suma tests). Para sumar otro módulo, seguir el checklist "Agregar un módulo" de `CLAUDE.md`.

## Próximos pasos recomendados

1. **Vos:** probar Recordatorios y la landing en producción (celular y escritorio) y ajustar textos si hace falta.
2. **Vos:** crear la cuenta en Upstash (QStash) para la fase 2 y avisar. No se cargan variables en Vercel hasta que lo pidas.
3. Borrar la rama de Neon `backup-pre-migrate-20261214-2319` cuando producción esté estable.
4. Fase 2 de notificaciones (ver "Notificaciones y calendario (fases 2–4)").
5. El hallazgo Alta de la revisión de módulos (editar un movimiento con categoría archivada la cambia en silencio).

## Recomendaciones

- Mantener el orden `spec.md` primero y después TDD.
- Publicar solo con el checklist de arriba.
- Después de cada deploy, quien tenga la app abierta ve "Hay una versión nueva": avisarle que toque **Recargar**.
- Mantener las reviews nativas para los cambios de auth y de datos.
- Si se rota la contraseña de `hub_owner`: Neon → `DATABASE_URL` en Vercel → redeploy (sin redeploy producción responde "db down").

## Alta

### Revisión de módulos (sesión 7)

Revisión de solo lectura sobre el commit `37c7784`.

1. **Editar un movimiento cuya categoría está archivada la reasigna en silencio.**
   - Dónde: `client/src/features/expenses/transactions/TransactionForm.tsx:118` (`selected` cae en `options[0]`; las opciones son solo categorías activas y el envío siempre manda `categoryId`). Sin test en el client.
   - Propuesta: incluir la categoría inicial (archivada) en las opciones al editar y mandar `categoryId` solo si cambió; agregar el test.

## Media

### Revisión de módulos (sesión 7)

2. **Editar un movimiento en USD con tasa manual muestra el desglose de hoy, y cambiar el modo de pago reemplaza la tasa manual por la automática sin avisar.**
   - Dónde: `TransactionForm.tsx:127` y `:155`; `updateTransaction` / recompute en `server/src/modules/expenses/transactions.service.ts`.
   - Propuesta: mostrar la tasa y la fuente guardadas al editar; no recalcular una tasa manual salvo que se cambie a propósito.
3. **El Resumen dice "No tenés módulos activos" si solo están activos Dividir gastos y/o Cómo pagar** (no tienen tarjeta de acceso).
   - Dónde: `client/src/features/hub/HubPage.tsx:172`.
   - Propuesta: calcular el estado vacío sobre todos los módulos, o sumar accesos directos a las calculadoras.
4. **El estado vacío se muestra como error (`role="alert"`) y se anuncia en cada tecla.**
   - Dónde: `client/src/features/splits/SplitsPage.tsx:42` y `client/src/features/payments/PaymentsPage.tsx:69` (`FormError`).
   - Propuesta: texto neutro y atenuado mientras no hay datos; `aria-live="polite"` para la validación.
5. **Montos cortados en mobile (probable).**
   - Dónde: `MonthSummary.tsx:34` (`truncate`) y `:57` (`w-28 shrink-0`); el saldo grande de `HubPage.tsx:29` no hace wrap.
   - Propuesta: sin `truncate` en dinero, con wrap o tamaño adaptable y el valor completo en el `title`.
6. **La frase del punto de equilibrio "siempre" de Cómo pagar difiere del spec CU-15.**
   - Dónde: `shared/src/payments.ts` (`buildBreakEvenSentence`) y `payments.test.ts:350`.
   - Propuesta: decidir cuál vale y registrarlo (corregir el spec o el código).
7. **Faltan tests:** editar un movimiento con categoría archivada, el Resumen con solo las calculadoras activas y editar un movimiento de tasa manual sin cambiar el modo de pago. Van junto con sus arreglos (puntos 1, 2 y 3).

### Hallazgos de las reviews de la sesión 5

Reviews `review-4660c75e1432ea54` (bloques A + C + D) y `review-8cc96d5e393fc5dc` (bloque B). Ninguno bloquea.

1. **Diferencia de tiempo en `forgot-password` entre cuenta existente e inexistente.** Aceptada; ya está en "Deuda técnica asumida".
2. **"30 minutos" escrito a mano.**
   - Qué pasa: el mail de reseteo y la pantalla dicen "30 minutos" fijo en vez de derivarlo de `RESET_TOKEN_TTL_MS`.
   - Dónde: servicio y mail de reseteo en `server/src/modules/auth/`; pantallas de recuperación en `client/`.
   - Propuesta: derivar el texto de la constante (en `shared` si lo usan los dos lados).
3. **`ResetPasswordPage` decide "link rechazado" comparando el texto del error.**
   - Dónde: `client/` (`ResetPasswordPage`).
   - Propuesta: comparar con el código `INVALID_TOKEN`.
4. **`ForgotPasswordPage` hace `setMessage(null)` sin comentario.**
   - Dónde: `client/` (`ForgotPasswordPage`).
   - Propuesta: agregar un comentario que explique por qué se limpia el mensaje.
5. **Sin test de la falla de la consulta de espera (`isInResetCooldown`)** en `forgot-password`.
   - Dónde: `server/src/modules/auth/__tests__/`.
   - Propuesta: agregar el test (debe responder el mismo 202).
6. **Mail enviado y después falla la escritura del token → link muerto.**
   - Qué pasa: se loguea como `send_failed`, el mismo patrón que el reenvío de verificación.
   - Dónde: servicio de reseteo en `server/src/modules/auth/`.
   - Propuesta: distinguir el evento del log, o guardar el token antes de enviar y borrarlo si el envío falla.
7. **El purge de `rate_limits` corre dentro de la request cada 50 incrementos y `reset_at` no tiene índice.**
   - Qué pasa: picos de latencia ocasionales.
   - Dónde: `server/src/core/middleware/rate-limit.ts` (store) y `server/src/db/schema`.
   - Propuesta: índice en `reset_at` (migración) o mover el purge fuera del camino caliente.
8. **Un `decrement` fallido durante una caída combinada de Resend y la base gasta cupo** (review del bloque A).
   - Dónde: store del rate limit.
   - Propuesta: aceptarlo o reintentar el decrement.
9. **`express-rate-limit` avisa en los logs de Vercel que su export por defecto está deprecado** (`WRN_ERL_DEPRECATED_DEFAULT_EXPORT`).
   - Dónde: `server/src/core/middleware/rate-limit.ts` y donde se importe.
   - Propuesta: usar el export con nombre `rateLimit`.

### Hallazgos que siguen abiertos de la verificación de email

Review `review-1b3c0e70cf985771` y avisos del verificador (sesión 4). Quedan como tapón (ver "Deuda técnica asumida"):

- **Dos reenvíos simultáneos pueden saltear la espera de 60 s.** La espera se chequea leyendo la fecha del último token y después emitiendo uno nuevo, sin candado; el tope de 5 por hora lo acota y el botón se deshabilita al tocarlo, así que solo lo logra un script. Dónde: `server/src/modules/auth/email-verification.service.ts` (`resendCooldownSeconds` + `issueAndSend`). _Propuesta:_ si aparece en los logs, chequear la espera dentro de una transacción con `pg_advisory_xact_lock` por usuario.
- **Dos reenvíos en paralelo pueden dejar dos tokens válidos** (mismo usuario, acotado por rate limit). _Propuesta:_ aceptarlo o hacer el reemplazo atómico.

### Auditoría de la sesión 2 (severidad baja, sin tocar)

- **Login con Google vincula cuentas con contraseña** del mismo email. El spec lo permite y exige `email_verified`; con la verificación de email y el borrado de contraseña ajena (Sesión 4) el riesgo de _pre-hijacking_ quedó cubierto. _Propuesta:_ solo revisar si hay algo más para documentar en el spec (queda como tapón; ver "Deuda técnica asumida").

## Deuda técnica asumida (tapones a revisar)

Cosas que se dejaron a propósito de una forma "suficiente por ahora". No son errores abiertos: cada una tiene una señal que avisa cuándo conviene volver y el arreglo de fondo.

| Tapón                                                                                        | Por qué se aceptó                                                    | Señal para revisarlo                                          | Arreglo de fondo                                                 |
| :------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- | :------------------------------------------------------------ | :--------------------------------------------------------------- |
| Rate limit en la misma base que la app y con falla mixta (D7)                                | Sin dependencias nuevas; con la base caída el login falla igual      | Logs `auth.rate_limit.store_error` frecuentes o tráfico alto  | Store dedicado (Redis/Upstash) o rate limit en el edge de Vercel |
| Envío de mails dentro de la request, sin cola ni reintentos                                  | Backend stateless sin cron                                           | Resend lento o caído, quejas de mails que no llegan           | Cola/worker (Vercel Queues, QStash) o reintentos con backoff     |
| Diferencia de tiempo en `forgot-password` entre cuenta existente e inexistente               | Solo la existente manda un mail; igualarlo exigiría una cola         | Indicios de enumeración de cuentas                            | Mail fuera de la request (cola) o igualar el tiempo              |
| Purge de `rate_limits` dentro de la request (cada 50 incrementos, sin índice en `reset_at`)  | Sin cron en Vercel; el volumen es chico                              | Picos de latencia en el auth                                  | Índice en `reset_at` o limpieza fuera del camino caliente        |
| Reenvíos simultáneos sin candado (ventana de 60 s no atómica)                                | No se reprodujo; acotado por 5/hora y botón deshabilitado            | Dos mails seguidos en los logs del mismo usuario              | `pg_advisory_xact_lock` por usuario                              |
| `requireVerified` consulta la base en cada pedido privado                                    | El estado nunca queda desactualizado                                 | Latencia o costo de Neon en aumento                           | Claim en el JWT con refresh al verificar, o caché corta          |
| Cuenta regresiva de 60 s que reinicia en cada carga                                          | El server es la autoridad                                            | Quejas de espera innecesaria                                  | Que el server informe los segundos restantes                     |
| Ventana de gracia de 30 s para refresh tokens rotados (R1-001 aceptado) y sin tope de reusos | Evita deslogueos por pestañas o navegación                           | Logs `auth.refresh.grace_reuse` o `reuse_detected` frecuentes | Ajustar la ventana con datos reales o tope por token (migración) |
| Vinculación automática de Google por email                                                   | El spec lo permite; el _pre-hijacking_ quedó cubierto en la Sesión 4 | —                                                             | Revisar si se suman más proveedores                              |
| E2E no prueba el mail real (usa la ruta de test `/__e2e`)                                    | El token solo vive en el mail                                        | Bug en el link real no detectado                              | Bandeja de prueba (Resend test, Mailpit) en E2E                  |
| Aviso de versión nueva sin test en navegador real                                            | jsdom no tiene service worker                                        | Aviso que no aparece tras un deploy                           | Prueba manual en el próximo deploy o Playwright contra el build  |
| Observabilidad solo con logs JSON en la consola de Vercel                                    | Sin servicio extra                                                   | Necesitar alertas                                             | Log drain o alertas en Vercel                                    |
| CLIs de Neon/Vercel logueadas en esta máquina                                                | Permite al asistente operar producción                               | Cambio de máquina o de cuenta                                 | Documentado en "Cómo retomar"; volver a loguearse                |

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
- **Actualizar las actions del workflow a versiones con Node 24:** `.github/workflows/gate.yml`. GitHub avisa que `actions/checkout@v4`, `actions/setup-node@v4` y `pnpm/action-setup@v4` usan el runtime Node.js 20, deprecado. _Propuesta:_ subirlas a versiones con Node 24 cuando existan.
- **Probar la PWA en Android** (en iPhone ya se probó en la Sesión 3).
- **Revisión independiente de M1 a M10:** no se hizo en la Sesión 1; sigue sin hacerse, sobre todo en auth y dinero (parte de auth ya pasó por reviews nativas).
- **Migraciones en producción:** hoy se aplican a mano a Neon antes de publicar. _Propuesta:_ automatizarlas como paso previo al deploy.
- **Dependencias deprecadas transitivas:** `@esbuild-kit/*` (viene de drizzle-kit) y `glob@11` (devDeps del client). Sus paquetes padre ya están en la última versión; se resuelve cuando ellos actualicen.
- **Entorno de desarrollo:**
  - Parar `pnpm dev` antes de `pnpm e2e`: Playwright usa `reuseExistingServer` y, si encuentra algo en `:3000` y `:5173`, se conecta a tu servidor de desarrollo (base `hub_dev`, límite de 20 intentos).
  - Limpiar las cuentas `…@example.com` que quedaron en `hub_dev` y decidir si se borra la base extra `hub_e2e` (`drop database hub_e2e`).
  - Correr `pnpm exec prettier --check .` en tu máquina para confirmar el formato de todo el repo.

### Revisión de módulos (sesión 7)

- **Desglose de impuestos de tarjeta:** los componentes se redondean por separado y pueden diferir en 0,01 del total. Dónde: `shared/src/card-rate.ts:58-75`. _Propuesta:_ que el último componente sea el total menos la suma de los demás.
- **Accesibilidad:** los `radiogroup` no se mueven con las flechas (`Segmented` de `TransactionForm`, `HabitForm`, `CategoryForm`); el grupo de días de `HabitForm` no tiene nombre; el `aria-label` del `li` en `PaymentsPage.tsx:263` oculta su contenido. _Propuesta:_ navegación con flechas, nombre al grupo y sacar el `aria-label` del `li`.
- **Texto de ahorro en Cómo pagar:** "Ahorrás $X frente a Efectivo" debería decir "frente a pagar en efectivo". Dónde: `PaymentsPage.tsx:277` y el test `payments.test.tsx:74` (cambio de requerimiento a registrar antes de tocarlo).
- **Módulos desactivados:** el server no bloquea las APIs de un módulo desactivado (CU-04 pide solo ocultarlo en la UI) y `useModuleEnabled` asume `true` mientras carga (`useMe.ts:49`), con parpadeo o redirección. _Propuesta:_ documentar la decisión en el spec y mostrar un estado de carga.
- **Cotización:** DolarApi `venta` se parsea como float y luego `toFixed(4)`. Dónde: `server/src/modules/exchange-rates/dolar-api.ts:27`. _Propuesta:_ aceptar un decimal en texto o validar que tenga como mucho 4 decimales.
- **Recordatorios, aviso del verificador:** una fila editada a mano con `weekdays` fuera de 0–6 podría colgar la generación de ocurrencias; la base no impone el rango 0–6 ni la unicidad. Dónde: `reminders.weekdays` (migración `0007`) y `occurrencesBetween` en `shared`. _Propuesta:_ `CHECK` del rango y de la unicidad, y filtrar valores inválidos en `occurrencesBetween`.
- **Recordatorios, aviso de la review:** deshacer una marca no valida la fecha (a diferencia de marcar). Despreciable: borrar una marca que no existe no cambia nada. _Propuesta:_ validar igual que en `complete` si se toca el módulo.

## Notificaciones y calendario (fases 2–4)

Análisis de la Sesión 7. La fase 1 (Recordatorios, sin avisos) ya está publicada; el resto quedó definido así. Decisión tuya: el despertador es **Upstash QStash** (plan gratis).

### Fase 2 — Notificaciones push

- **Web Push** con claves **VAPID** (variables nuevas en Vercel) y tabla `push_subscriptions` (una fila por dispositivo del usuario).
- **Service worker** con el manejador del evento `push` y del toque en la notificación.
- **Permiso:** pedirlo con un botón explícito, nunca al abrir la app; explicar qué pasa si se rechaza.
- **iPhone:** solo anda con la app **instalada como PWA** (iOS 16.4 o más nuevo); en Safari común no hay push. La pantalla tiene que explicarlo.
- **Botón "Probar notificación"** para comprobar que llega en cada dispositivo.
- **Preferencias** por usuario, con **horario silencioso**.
- **Despertador:** Upstash QStash llama cada pocos minutos a un endpoint protegido con un secreto (firma de QStash) e **idempotente** (repetir la llamada no duplica avisos). Esto **cambia la regla de `CLAUDE.md` "sin cron jobs"**: se actualiza cuando se implemente. El backend sigue stateless.
- Queda pendiente que crees la cuenta en Upstash y avises (ver "Próximos pasos").

### Fase 3 — Avisos y empujoncitos

- **Aviso de cada recordatorio** a su hora o con X de anticipación.
- **Empujoncitos:** "¿gastaste algo hoy?" solo si no cargó nada hoy; "te faltan N hábitos" si quedan hábitos del día sin tildar. Todo según `users.timezone`.

### Fase 4 — Calendario

- Vista de calendario sobre los mismos recordatorios (no es un módulo aparte). Quizás sumar hábitos y gastos por día.

## Futuro

- **Preparación para la app nativa** (`intent.md` §5):
  1. **Sesión para mobile:** hoy el refresh token viaja en una cookie httpOnly, incómoda en una app nativa. Agregar una variante con el refresh token en el body, guardado en el almacenamiento seguro del teléfono (Keychain / Keystore). Toca auth: con tests, verificador y review.
  2. **Compatibilidad de la API:** una vez publicada la app, no renombrar ni quitar campos de `/api/v1`; los cambios incompatibles van a `/v2`.
  3. **Monorepo:** agregar un paquete `mobile/` (por ejemplo Expo) que importe `@hub/shared`. Metro necesita configuración para pnpm workspaces.
  4. **`shared/` tiene que seguir siendo TypeScript puro:** sin APIs del navegador ni de Node.
- **Ideas ofrecidas para los módulos nuevos, sin decidir** (se ofrecieron como opcionales en la Sesión 6; no se pidieron):
  - _Cómo pagar:_ sumar impuestos de tarjeta (como en Gastos) y planes en cuotas en dólares.
  - _Dividir gastos:_ ponerle un título al reparto.
- **Captura por voz o texto con IA** (`intent.md` §5.3): puede necesitar una cola o un worker por los límites de las funciones serverless.
- **Nuevos módulos** (`intent.md` §5.2): contador de rachas ("días desde que dejé X") y otros de utilidad personal.
- **Capacidades SaaS / Freemium** (`intent.md` §5.4): planes, límites de uso, módulos premium y facturación.
- **App mobile nativa** (`intent.md` §5.5): cliente (por ejemplo React Native) conectado a la misma API REST + JWT.
