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

## Plan para la sesión 5

Cubre todo lo de prioridad Alta y Media. Las decisiones D1 a D8 están en la Sesión 4 de [`decisiones.md`](./decisiones.md) ("Plan y decisiones para la sesión 5"). El detalle de cada ítem sigue en las secciones Alta y Media de abajo, marcado con el bloque que lo resuelve. Lo que queda como tapón se anota en "Deuda técnica asumida".

### Lo que tenés que hacer vos (manual)

| #   | Tarea                                                                                                                                       | Dónde                               | Cuándo                                                         |
| :-- | :------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------- | :------------------------------------------------------------- |
| M1  | Rotar la contraseña del rol `hub_owner` en Neon y actualizar `DATABASE_URL` en Vercel (avisá para probar la API)                            | Neon → Roles; Vercel → Env          | Antes de publicar el Bloque A, junto con M2 (un solo redeploy) |
| M2  | Rotar `JWT_ACCESS_SECRET` y `JWT_REFRESH_SECRET` (32+ caracteres al azar; cierra todas las sesiones)                                        | Vercel → Env                        | Junto con M1                                                   |
| M3  | Sacar el origen viejo `utilities-modular-hub.vercel.app` y dejar `http://localhost:5173`                                                    | Google Cloud (orígenes autorizados) | Cuando quieras; no bloquea nada                                |
| M4  | Borrar la foto de prueba de la Media Library                                                                                                | Cloudinary                          | Cuando quieras; no bloquea nada                                |
| M5  | Confirmar que producción anda bien; después el asistente borra la rama `backup-pre-0005`                                                    | Producción; Neon                    | Antes de arrancar el Bloque B                                  |
| M6  | Commitear `.env.example` (las 3 variables de verificación) y sincronizar `production`/`main` (el asistente no puede tocar archivos `.env*`) | Repo local                          | Primero de todo                                                |
| M7  | Probar en producción con un mail real (recuperación de contraseña)                                                                          | Producción                          | Después de cada publicación que toque mails (Bloques A y B)    |

Los valores de M1 y M2 recién los toma la API en el próximo deploy: hasta entonces producción sigue con los viejos.

### Lo que hace el asistente

**Bloque A — robustez de la verificación** (sin dependencias, va primero)

1. Un reenvío fallido no borra el link anterior ni gasta cupo: el token nuevo se emite solo si el mail salió.
2. Test del 502 del reenvío.
3. Timeout de Resend en el registro: de 10 s a 5 s.
4. Log de error de envío unificado entre registro y reenvío.
5. Quitar el `FormData` vacío de `CheckEmailPage`.
6. D8: `NODE_ENV` obligatorio en entornos desplegados.
7. D1: botón "Ya verifiqué".
8. D7: limitador mixto + log de cada falla.
9. Gate + verificador + review; publicar (sin migración).

**Bloque B — recuperación de contraseña** (D2 a D5)

1. `spec.md` primero: CU-13, endpoints y errores.
2. Server con TDD: tabla de tokens de reseteo (migración `0006`); pedir reseteo con respuesta siempre igual + rate limit; resetear con token de un solo uso que cierra todas las sesiones.
3. Client: "¿Olvidaste tu contraseña?" en el login, pedir link, nueva contraseña.
4. E2E.
5. Gate + verificador + review.
6. Publicar: respaldo en Neon, migración `0006`, merge, prueba manual (M7).

**Bloque C — auditoría de la sesión 2** (en paralelo a B)

1. Preview de movimientos sin float (aritmética exacta de `shared`).
2. Categorías archivadas editables (D6).
3. Limpieza oportunista de tablas que crecen: tokens vencidos del usuario al rotar o loguear; filas vencidas de `rate_limits`.
4. Gate + review + publicar.

**Bloque D — recomendaciones**

1. CI en GitHub Actions que corra `pnpm gate` con Postgres en cada push a `develop` (si GitHub pide habilitar Actions, lo hacés vos).
2. Script `pnpm db:migrate:prod` que crea el respaldo en Neon y aplica las migraciones con la URL directa sin mostrarla.
3. Cierre de docs y ramas iguales.

### Orden sugerido

```text
Vos:       M6 → M5 → (M1 + M2) → M3 → M4 ........ M7 al publicar B y C
Asistente: Bloque A → Bloque B (spec → server → client → E2E) → publicar
                      Bloque C en paralelo a B
                      Bloque D al final
```

## Próximos pasos recomendados

El orden y el detalle están en ["Plan para la sesión 5"](#plan-para-la-sesión-5). Resumen:

1. **Vos:** M6 y M5, después M1 + M2 (y M3, M4 cuando quieras).
2. **Asistente:** Bloque A (robustez de la verificación), Bloque B (recuperación de contraseña) con Bloque C en paralelo, y Bloque D al final.
3. **Después, las deudas de prioridad Baja.** _Motivo:_ conviene bajarlas antes de sumar módulos.

## Recomendaciones

- Mantener el orden `spec.md` primero y después TDD.
- Publicar solo con el checklist de arriba.
- Después de cada deploy, quien tenga la app abierta ve "Hay una versión nueva": avisarle que toque **Recargar**.
- Automatizar las migraciones antes del deploy (ver "Migraciones en producción" en Baja) → Plan sesión 5, Bloque D (script con respaldo primero).
- Mantener las reviews nativas para los cambios de auth y de datos.
- Workflow de CI que corra `pnpm gate` en cada push: hoy no existe `.github/workflows` → Plan sesión 5, Bloque D.

## Alta

### Verificar si quedaron hechas las tareas del lado de los servicios

- **Qué pasa:** las ibas a hacer vos (sesión 4) y no hay constancia de que estén terminadas.
- **Dónde:** Neon, Vercel, Google Cloud, Cloudinary.
- **Resuelve:** tareas manuales M1 a M4 del [plan de la sesión 5](#plan-para-la-sesión-5).
- **Propuesta:** confirmar y, al confirmar, borrar este ítem:
  - **Rotar secretos** que aparecieron en la conversación (opcional pero recomendado): contraseña del rol `hub_owner` en Neon (actualizar `DATABASE_URL` en Vercel) y `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` (cierra todas las sesiones abiertas).
  - **Google Cloud:** sacar de los orígenes autorizados el dominio viejo `utilities-modular-hub.vercel.app`; dejar `http://localhost:5173` para desarrollo.
  - **Cloudinary:** borrar desde Media Library la foto de la cuenta de prueba usada antes de vaciar la base.

### Borrar la rama de respaldo `backup-pre-0005` en Neon

- **Qué pasa:** quedó la rama creada antes de aplicar la migración `0005` a producción.
- **Dónde:** Neon.
- **Propuesta:** borrarla cuando se confirme que producción es estable (por ejemplo `npx neonctl branches delete backup-pre-0005`).
- **Resuelve:** M5 (confirmás vos) y el asistente la borra → Plan sesión 5, antes del Bloque B.

### Botón "Ya verifiqué" (decidido: sí)

- **Resuelve:** D1 → Plan sesión 5, Bloque A.
- **Qué pasa:** el usuario que verifica desde el mail en otra pestaña o dispositivo, vuelve a la pantalla "Revisá tu correo" y no se entera hasta recargar.
- **Dónde:** `client/` (pantalla `CheckEmailPage`).
- **Propuesta:** botón que vuelva a consultar `/users/me` (o refresque la sesión) y entre si ya está verificado. Decidiste que sí (D1).

## Media

### Recuperación de contraseña (próxima funcionalidad)

- **Qué pasa:** hoy no hay forma de recuperar una contraseña olvidada. Se dejó para un trabajo aparte (decisión de la Sesión 4).
- **Dónde:** `server/src/modules/auth/`, `client/`, `spec.md` (caso de uso nuevo).
- **Resuelve:** D2 a D5 → Plan sesión 5, Bloque B.
- **Decisiones:** el link vence a los 30 min y sirve una sola vez (D2); al cambiar la contraseña se cierran todas las sesiones y se entra con la nueva (D3); pedir recuperación responde siempre "Si existe una cuenta con ese email, te mandamos un link" (D4); las cuentas de Google sin contraseña pueden crear una por esta vía (D5).
- **Propuesta:** reutilizar el mailer de Resend y el patrón de token de un solo uso hasheado. Actualizar `spec.md` primero; TDD, gate y review, porque toca auth.

### Hallazgos de la review nativa y avisos del verificador (verificación de email)

Review `review-1b3c0e70cf985771` (commits `b8145c6` + `3e2070a`). Resuelven: 1 a 5 y 7(a) → Plan sesión 5, Bloque A; 6 y 7(b) quedan como tapón (ver "Deuda técnica asumida").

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
   - _Decidido (D8):_ el server no arranca si falta `NODE_ENV` en un entorno desplegado. → Plan sesión 5, Bloque A.

### Auditoría de la sesión 2 (severidad baja, sin tocar)

- **Rate limit con la base caída:** `server/src/core/middleware/rate-limit.ts` usa `passOnStoreError: true`, así que si su base falla, el auth queda sin límite. _Decidido (D7, "Mixto"):_ los endpoints que mandan mails (reenviar verificación y pedir recuperación) responden 503 sin mandar nada; login, registro y refresh siguen dejando pasar como hoy; cada falla se loguea (JSON con `event`, sin datos personales). → Plan sesión 5, Bloque A.
- **Tablas que crecen:** `rate_limits` nunca se limpia, y en `refresh_tokens` los tokens rotados quedan para siempre (logout y robos sí borran sus filas). _Propuesta:_ limpieza oportunista dentro de las requests (no hay cron). → Plan sesión 5, Bloque C.
- **Login con Google vincula cuentas con contraseña** del mismo email. El spec lo permite y exige `email_verified`; con la verificación de email y el borrado de contraseña ajena (Sesión 4) el riesgo de _pre-hijacking_ quedó cubierto. _Propuesta:_ solo revisar si hay algo más para documentar en el spec (queda como tapón; ver "Deuda técnica asumida").
- **Preview del formulario de movimientos usa float:** `client/src/features/expenses/transactions/TransactionForm.tsx` calcula la vista previa con tasa manual con `Number()`. Es solo visual (el server recalcula) pero rompe la regla "nunca float". _Propuesta:_ usar el cálculo exacto de `shared`. → Plan sesión 5, Bloque C.
- **Categorías archivadas no se pueden editar** (PATCH devuelve 404) y CU-06 dice "cualquier categoría". _Decidido (D6):_ se pueden editar; se corrige el código para cumplir CU-06. → Plan sesión 5, Bloque C.

## Deuda técnica asumida (tapones a revisar)

Cosas que se dejaron a propósito de una forma "suficiente por ahora". No son errores abiertos: cada una tiene una señal que avisa cuándo conviene volver y el arreglo de fondo.

| Tapón                                                                                        | Por qué se aceptó                                                    | Señal para revisarlo                                          | Arreglo de fondo                                                 |
| :------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- | :------------------------------------------------------------ | :--------------------------------------------------------------- |
| Rate limit en la misma base que la app y con falla mixta (D7)                                | Sin dependencias nuevas; con la base caída el login falla igual      | Logs `auth.rate_limit.store_error` frecuentes o tráfico alto  | Store dedicado (Redis/Upstash) o rate limit en el edge de Vercel |
| Envío de mails dentro de la request, sin cola ni reintentos                                  | Backend stateless sin cron                                           | Resend lento o caído, quejas de mails que no llegan           | Cola/worker (Vercel Queues, QStash) o reintentos con backoff     |
| Reenvíos simultáneos sin candado (ventana de 60 s no atómica)                                | No se reprodujo; acotado por 5/hora y botón deshabilitado            | Dos mails seguidos en los logs del mismo usuario              | `pg_advisory_xact_lock` por usuario                              |
| `requireVerified` consulta la base en cada pedido privado                                    | El estado nunca queda desactualizado                                 | Latencia o costo de Neon en aumento                           | Claim en el JWT con refresh al verificar, o caché corta          |
| Cuenta regresiva de 60 s que reinicia en cada carga                                          | El server es la autoridad                                            | Quejas de espera innecesaria                                  | Que el server informe los segundos restantes                     |
| Ventana de gracia de 30 s para refresh tokens rotados (R1-001 aceptado) y sin tope de reusos | Evita deslogueos por pestañas o navegación                           | Logs `auth.refresh.grace_reuse` o `reuse_detected` frecuentes | Ajustar la ventana con datos reales o tope por token (migración) |
| Vinculación automática de Google por email                                                   | El spec lo permite; el _pre-hijacking_ quedó cubierto en la Sesión 4 | —                                                             | Revisar si se suman más proveedores                              |
| Migraciones manuales antes de publicar                                                       | Evitar migraciones automáticas sobre producción                      | Un deploy publicado sin su migración                          | Script con respaldo (Bloque D) y luego paso previo automático    |
| Sin CI (el gate corre solo local)                                                            | Proyecto personal                                                    | Un push que rompe el gate                                     | GitHub Actions (Bloque D)                                        |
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
