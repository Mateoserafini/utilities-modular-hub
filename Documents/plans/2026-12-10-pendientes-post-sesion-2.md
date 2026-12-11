# Pendientes después de la sesión 2 — 2026-12-10

> Qué quedó abierto al cerrar la sesión 2: bugs y observaciones sin resolver, deuda chica, pasos antes de retomar y preparación para la app nativa. El detalle de lo que se hizo está en [`../sesiones/sesion-2.md`](../sesiones/sesion-2.md).
>
> Prioridad: **Alta** = conviene antes del deploy · **Media** = antes de sumar módulos o la app nativa · **Baja** = cuando haya tiempo.

## 1. Antes de empezar la próxima sesión

- [ ] **Hacer push de `develop`.** Los 10 commits de esta sesión están solo en local (`d8f9b03` … `9a4e221`). `production` y `main` quedaron en el estado de la sesión 1.
- [ ] **Parar `pnpm dev` antes de correr los E2E.** Playwright tiene `reuseExistingServer`: si encuentra algo escuchando en `:3000` y `:5173`, usa tu servidor de desarrollo (base `hub_dev`, límite de 20 intentos) y los tests fallan con "Demasiados intentos".
- [ ] **Limpiar `hub_dev`.** Quedaron cuentas de prueba con emails `…@example.com`, creadas por los E2E que corrieron contra tu `pnpm dev`.
- [ ] **Base extra `hub_e2e`.** Se creó en el Postgres de Docker para correr E2E en paralelo con los tests del server. Se puede dejar o borrar (`drop database hub_e2e`).
- [ ] **Verificar el formato.** Un subagente vio que `prettier --check` marcaba unos 80 archivos en su copia temporal, y lo atribuyó a su entorno. Correr `pnpm exec prettier --check .` en tu máquina para confirmar.

## 2. Bugs y observaciones abiertas

### Sesión y auth (de la review nativa del commit `83424f1`)

| Id | Prioridad | Qué pasa | Dónde | Propuesta |
| :--- | :--- | :--- | :--- | :--- |
| R3-001 | Media | Si un logout y un refresh del mismo token corren a la vez, el refresh no encuentra la fila y termina borrando **todas** las sesiones del usuario: el efecto es un re-login forzado. | `server/src/modules/auth/auth.service.ts` (`refreshSession`) | Distinguir "fila borrada por logout" de "reuso": si el token no existe dentro de la transacción, responder 401 sin borrar la familia. |
| R4-001 | Media | No hay log ni métrica cuando se usa la ventana de gracia o se borra la familia por robo, así que no se puede detectar un robo ni ajustar los 30 s en producción. Además, cada reuso dentro de la ventana emite una sesión nueva sin límite. | `auth.service.ts` | Loguear ambos eventos (sin tokens ni datos personales) y evaluar un tope de reusos por token. |
| R1-002 | Baja | Un token vencido que ya estaba revocado responde 401 sin borrar la familia (antes sí la borraba): se pierde un poco de señal de robo. | `auth.service.ts` (chequeo de vencimiento antes del de reuso) | Decidir si el reuso de un token vencido cuenta como robo. |
| R3-002 | Baja | Falta un test de un token vencido reusado dentro de la ventana de gracia. | `server/src/modules/auth/__tests__/session.test.ts` | Agregarlo. |
| R1-001 | — | Aceptado: durante 30 s, un token robado ya rotado alcanza para obtener una sesión. Es lo que se decidió con la opción C. | — | Nada, salvo revisar el valor de la ventana con datos reales (R4-001). |

### Auditoría del inicio de la sesión (severidad baja, sin tocar)

- **Rate limit con la base caída:** `server/src/core/middleware/rate-limit.ts` usa `passOnStoreError: true`, así que si su base falla, el auth queda sin límite.
- **Tablas que crecen:**
  - `rate_limits` nunca se limpia.
  - En `refresh_tokens`, los logout y los robos ahora borran sus filas, pero los tokens rotados quedan para siempre.
  - Sin cron (backend stateless), la limpieza tendría que hacerse dentro de las requests.
- **Login con Google:** vincula automáticamente una cuenta con contraseña que tenga el mismo email. El spec lo permite y exige `email_verified`; queda anotado para que lo tengas en cuenta.
- **Preview del formulario de movimientos:** `client/src/features/expenses/transactions/TransactionForm.tsx` calcula la vista previa con tasa manual usando `Number()`, o sea float. Es solo visual porque el server recalcula, pero rompe la regla "nunca float".
- **Categorías archivadas:** no se pueden editar (PATCH devuelve 404), y CU-06 dice "cualquier categoría". Decidir cuál es la regla.
- **Hábitos:**
  - `GET /habits?date=` acepta fechas futuras.
  - En un hábito semanal se puede marcar un día que no le toca: se guarda y después se ignora en la racha.
- **Respuestas de borrado distintas:** categorías y hábitos devuelven 200 con cuerpo y movimientos devuelve 204. El spec no define cuál corresponde.
- **Repositorios:** `hardDelete`, `archive` y `count…` de categorías y hábitos filtran solo por `id`. Hoy son seguros porque quien los llama verifica antes que la fila sea del usuario, pero el repositorio no lo exige.
- **Base de datos:** las columnas tipo enum (`type`, `theme`, `frequency_type`, `card_payment_mode`) no tienen `CHECK`; solo las valida Zod.
- **Código:**
  - Imports duplicados en `server/src/modules/expenses/expenses.routes.ts`.
  - El handler del reporte mensual está escrito directo en el archivo de rutas, en vez de un controller.
- **Tasa manual ignorada:** un PATCH con `exchangeRate` sobre un movimiento en moneda base se ignora sin avisar.
- **Endpoint de cotización:** devuelve la tasa oficial sin impuestos, que se aplican en el client y en el server al guardar. El spec §3 es ambiguo sobre si el endpoint debería aplicarlos.
- **Registro:** `registerUser` convierte cualquier violación de unicidad (incluido un choque del seed) en el 409 de "email ya existe". Hoy no se puede dar con las categorías reales.
- **Test de la conexión a la base:** `server/src/__tests__/db.test.ts` tiene un límite de tiempo real de 4 s que puede fallar en una máquina cargada.

## 3. Deploy (sigue pendiente desde la sesión 1)

Ver "M11 · Deploy" en [`../sesiones/sesion-1.md`](../sesiones/sesion-1.md). Lo más importante:

1. **Bloqueante:** empaquetar la función de Vercel (esbuild o tsup), o pasar a `NodeNext` con extensiones `.js`. Validarlo con `vercel build` en local.
2. Neon con la URL *pooled* y `max` del pool en 1–2.
3. Variables en Vercel. **`CORS_ALLOWED_ORIGINS` tiene que incluir el dominio de producción**: el filtro de orígenes nuevo devuelve 403 a cualquier origen que no esté en la lista ni sea el propio dominio de la API (ver el comentario en `server/src/core/middleware/origin-guard.ts`).
4. Credenciales reales de Google OAuth y Cloudinary, y probar con ellas.
5. Detalles menores de la revisión de M0: errores del parser de JSON, `res.headersSent`, regla de `/api` en `vercel.json`, ruta `/__echo` y `NODE_ENV` del `webServer` de los E2E.

## 4. Preparación para la app nativa (cuando llegue)

1. **Sesión para mobile:** hoy el refresh token viaja en una cookie httpOnly, que en una app nativa es incómoda. Agregar una variante con el refresh token en el body, guardado en el almacenamiento seguro del teléfono (Keychain en iOS, Keystore en Android). Toca auth: con tests, verificador y review.
2. **Compatibilidad de la API:** una vez publicada la app, no renombrar ni quitar campos de `/api/v1`, porque hay usuarios con versiones viejas instaladas. Los cambios incompatibles van a `/v2`.
3. **Monorepo:** agregar un paquete `mobile/` (por ejemplo Expo) que importe `@hub/shared`. Metro, el empaquetador de React Native, necesita configuración para trabajar con pnpm workspaces.
4. **`shared/` tiene que seguir siendo TypeScript puro:** sin APIs del navegador ni de Node.
5. **Captura por voz con IA (`intent.md` §5):** puede necesitar una cola o un worker por los límites de las funciones serverless.

## 5. Notas del entorno del asistente

- **Node y pnpm desde la sesión del asistente:** Node no puede atravesar los enlaces de `node_modules` que crea pnpm (Windows los marca como "punto de montaje no confiable"). Para correr el gate se usó una copia en la carpeta temporal instalada con `--config.node-linker=hoisted --config.inject-workspace-packages=true`. En tu terminal, `pnpm gate` funciona normal.
- **pnpm roto:** el ejecutable en `AppData/Local/pnpm/bin` está roto; el de `AppData/Roaming/npm` funciona.
- **RDD:** la review nativa necesita los modelos de revisión configurados (ya están) y el SHA completo de 40 caracteres en `baseRef`.
