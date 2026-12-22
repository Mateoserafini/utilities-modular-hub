# Cosas pendientes

> Lista viva de lo que está abierto. Se actualiza en cada sesión: cuando un ítem se resuelve **se borra de acá** y su resolución (fecha + commit) se anota en la sesión correspondiente de [`decisiones.md`](./decisiones.md).
>
> Prioridad: **Alta** = antes de publicar lo último o riesgo de seguridad · **Media** = conviene antes de sumar módulos · **Baja** = cuando haya tiempo · **Futuro** = ideas y preparación, sin fecha.
>
> Última actualización: Sesión 12.

## Cómo retomar la próxima sesión

1. `git checkout develop` y `git pull`.
2. `pnpm install`.
3. Abrir **Docker Desktop** y correr `pnpm db:up`.
4. `pnpm --filter server db:migrate`: la base local `hub_dev` necesita las migraciones hasta la `0012` (`reminder_categories`).
5. Parar `pnpm dev` antes de correr `pnpm e2e` (Playwright reusa lo que escuche en `:3000`/`:5173`).
6. Leer `CLAUDE.md`, la sesión de arriba de [`decisiones.md`](./decisiones.md) y este archivo. Para saber dónde está cada documento, ver ["Dónde está cada cosa"](./README.md#dónde-está-cada-cosa).
7. Para publicar, en este orden: (1) migraciones nuevas a Neon con `pnpm db:migrate:prod` (crea el respaldo y usa la URL **directa** sin mostrarla); (2) variables nuevas en Vercel; (3) `develop` → `production` por fast-forward y push; (4) igualar `main`.
8. Neon y Vercel: las CLIs por `npx` (`npx neonctl`, `npx vercel`) ya tienen la sesión iniciada en esta máquina. En Vercel Hobby los logs de ejecución duran cerca de 1 hora: `npx vercel logs --deployment <url> -s 55m --json`.
9. El CI de GitHub Actions corre `pnpm gate` en cada push a `develop`.
10. Estado al cierre de la Sesión 14: `production` y `main` en `099297c` (hasta el calendario, CU-20); `develop` suma las categorías de recordatorios (CU-21, migración `0012`), sin publicar. Gate: shared 284, client 374, server 642, E2E 101. Para sumar otro módulo, seguir el checklist "Agregar un módulo" de `CLAUDE.md`.

## Próximos pasos recomendados

1. **Vos: revisión de todo lo publicado en las Sesiones 10 a 13.** No hay ningún casillero confirmado todavía. La guía completa está abajo, en "Revisión en dispositivos" (bloques A a I). Lo primero cuando la retomes: el bloque G, login con Google y subir foto en producción, que los tests locales no cubren.
2. Cuando la revisión esté bien: borrar las ramas de respaldo de Neon (`backup-pre-migrate-20261215-2334`, `backup-pre-migrate-20261216-1037` y `backup-pre-migrate-20261216-1123`) y la copia local de la Sesión 12 (`git stash list`, "session 12 safety snapshot").
3. Publicar las categorías de recordatorios (CU-21): están en `develop`. Primero la migración `0012` con `pnpm db:migrate:prod` y después `develop` a `production` y `main`. No hay variables nuevas.
4. Los hallazgos de Media que quedan y después Baja.

## Revisión en dispositivos

Plataformas: **PC** = navegador de escritorio (Chrome o Edge) en https://modular-hub.matuserafini.com, y la app de escritorio si la tenés instalada; **iPhone** = la app instalada desde Safari (Compartir → Agregar a pantalla de inicio), las notificaciones no andan en Safari sin instalar; **Android** = Chrome, instalada con "Instalar app" o "Agregar a pantalla principal" (primera prueba en Android).

Antes de empezar: si ves "Hay una versión nueva", tocá **Recargar**. Las notificaciones llegan con el despertador de QStash, que pasa cada 5 minutos: esperá hasta 5 minutos después de la hora elegida.

### A. Notificaciones: activar (PC, iPhone, Android)

- [ ] Perfil → Notificaciones → "Activar en este dispositivo" pide el permiso al tocarlo (no antes).
- [ ] "Probar notificación" llega y muestra "Enviada a N dispositivo(s)."; N cuenta todos tus dispositivos activos.
- [ ] Tocar la notificación abre la app en Perfil.
- [ ] "Desactivar en este dispositivo" y volver a activar funciona.
- [ ] Android: es la primera vez; probar todo este bloque con la app instalada.

### B. Avisos de recordatorios (activar en PC, recibir en los tres)

Creá los recordatorios en un dispositivo; el aviso llega a todos los que tengan las notificaciones activas.

- [ ] Recordatorio para hoy, hora = ahora + 10 min, "Aviso: A su hora" → llega "Recordatorio" / "<título> · HH:MM" a esa hora (hasta 5 min después).
- [ ] Otro con "15 min antes" → llega 15 minutos antes de su hora, y el cuerpo muestra la hora del recordatorio.
- [ ] Dos recordatorios a la misma hora → llega **una sola** notificación "2 recordatorios" con los dos títulos.
- [ ] Uno que tachás antes de su hora → no avisa.
- [ ] Uno con "Sin aviso" o sin hora → no avisa.
- [ ] Tocar el aviso abre Recordatorios.
- [ ] El campo "Aviso" solo aparece cuando elegís una hora (PC y celular).

### C. Empujoncitos y preferencias (configurar en PC o celular, recibir en los tres)

Perfil → "Qué avisos recibir". Las preferencias son de la cuenta: valen para todos tus dispositivos.

- [ ] Prender "¿Gastaste algo hoy?" con la hora = ahora + 10 min y "Guardar avisos" → muestra "Avisos guardados." y persiste al recargar.
- [ ] Sin gastos cargados hoy → llega "Gastos" / "¿Gastaste algo hoy? Anotalo en un toque."; al tocarlo abre Gastos.
- [ ] Al día siguiente (o con otra cuenta), cargar un gasto antes de la hora → no avisa. Un ingreso no cuenta como gasto.
- [ ] Prender "Hábitos pendientes" con hábitos de hoy sin marcar → llega "Te faltan N hábitos de hoy." (o "Te falta 1 hábito de hoy."); abre Hábitos.
- [ ] Horario silencioso que incluya la hora del empujoncito → el empujoncito no llega, pero un recordatorio en ese horario **sí** llega.
- [ ] Apagar "Recibir avisos" → no llega nada (la "Probar notificación" sí).
- [ ] Desactivar el módulo Gastos o Hábitos en Módulos → no llega su empujoncito.
- [ ] Cada empujoncito llega una sola vez por día.

### D. Cuenta demo (PC y un celular, sin sesión: ventana privada o cerrar sesión)

- [ ] "Probar sin registrarte" aparece en la landing (`/`) y en el login.
- [ ] Al tocarlo entra al Resumen con datos: gastos del mes (ARS y uno en USD), hábitos "Tomar agua" y "Leer 20 minutos" con racha, recordatorios para hoy y los próximos días.
- [ ] Arriba aparece "Cuenta demo: se borra en 24 horas." con "Crear cuenta".
- [ ] "Crear cuenta" cierra la demo y lleva al registro vacío.
- [ ] En Perfil no se puede subir foto ("No disponible en la cuenta demo…") y no se ve el email.
- [ ] Se pueden activar notificaciones en la demo (opcional).
- [ ] Al día siguiente, esa demo ya no existe: la sesión manda a `/login`.
- [ ] En un celular, la franja de la demo no tapa el menú ni desborda.

### E. Arreglos de cuenta (PC)

- [ ] "¿Olvidaste tu contraseña?" con tu email → el mail dice "30 minutos" y su link cambia la contraseña.
- [ ] Pedirlo dos veces seguidas → el segundo no manda otro mail (espera de 60 s) y el link del primero sigue sirviendo.
- [ ] Un link ya usado muestra el error de link inválido con la opción de pedir otro.

### I. Categorías de recordatorios (PC y un celular; cuando estén publicadas)

- [ ] Tu cuenta ya tiene Salud, Trabajo, Casa, Pagos y Personal, y tus recordatorios anteriores siguen igual, sin categoría.
- [ ] Elegir la categoría al crear y al editar un recordatorio; en la Lista y el Resumen se ve el color con el nombre.
- [ ] En el calendario, los puntos tienen el color de cada categoría (también en el día elegido y en modo oscuro); los hechos son un aro.
- [ ] Recordatorios → "Categorías": crear una, cambiarle el color y eliminarla; sus recordatorios quedan sin categoría.
- [ ] En el celular, el alta rápida deja escribir el título cómodo.

### H. Calendario de recordatorios (PC, iPhone y Android)

- [ ] Recordatorios → "Calendario": el mes empieza en lunes, y hoy y el día elegido se distinguen.
- [ ] Tocar un día muestra sus recordatorios abajo; tachar, editar y eliminar funcionan desde ahí.
- [ ] "Agregar para este día" abre el alta con la fecha cargada y el recordatorio aparece en su día.
- [ ] Ir a un mes viejo: lo que se tachó en una rutina sigue tachado. En un día futuro, una rutina no se puede tachar.
- [ ] "Semana" muestra los 7 días con sus horas; "Hoy" vuelve al día actual.
- [ ] Recargar conserva la vista y el día.
- [ ] En el celular no hay scroll horizontal, y los días se tocan bien con el dedo.

### G. Cambios de la Sesión 12 (PC, iPhone y Android)

- [ ] Login con Google funciona en producción (con los headers de seguridad nuevos) y la foto de perfil se ve.
- [ ] Subir una foto de perfil (cuenta real) funciona.
- [ ] El ojo de "ver/ocultar contraseña" en login, registro y reseteo.
- [ ] Modo oscuro: los checks de Recordatorios, el resumen del Hub y los colores nuevos de categorías y hábitos (paleta Hum) se leen bien.
- [ ] Celular (390 px): el menú lateral atrapa el foco y no deja scrollear el fondo; la franja de la demo no tapa nada.
- [ ] Recordatorios en el celular: la barra compacta con "Más opciones" despliega fecha, hora, aviso y repetición.
- [ ] Perfil: "Detectar automáticamente" la zona horaria y la vista previa del tema.
- [ ] Cerrar sesión con notificaciones activas: ese dispositivo deja de recibir avisos.
- [ ] Cambiar de cuenta (o entrar a la demo) en la misma pestaña no muestra datos de la cuenta anterior.
- [ ] Si aparece un error de carga, el botón "Reintentar" lo recupera.

### F. Lo de siempre, rápido (iPhone y Android)

- [ ] Login, Gastos (cargar un USD), Hábitos (marcar uno), Recordatorios (tachar uno), Dividir gastos y Cómo pagar abren y funcionan.
- [ ] Sin scroll horizontal y el menú lateral abre y cierra.

## Recomendaciones

- Mantener el orden `spec.md` primero y después TDD.
- Publicar solo con el checklist de arriba.
- Después de cada deploy, quien tenga la app abierta ve "Hay una versión nueva": avisarle que toque **Recargar**.
- Mantener las reviews nativas para los cambios de auth y de datos.
- Si se rota la contraseña de `hub_owner`: Neon → `DATABASE_URL` en Vercel → redeploy (sin redeploy producción responde "db down").

## Alta

Nada abierto con prioridad alta.

## Media

### Review de la cuenta demo (`review-dc17238cc530c72c`, no bloquean)

- **El candado global de alta de cuentas demo es bloqueante y cubre todo el seeding:** las altas simultáneas se encolan ocupando conexiones del pool. _Propuesta:_ `pg_try_advisory_xact_lock` y `503` si está tomado, o sacar el seeding del candado (contar e insertar el usuario bajo candado, sembrar después).
- **El límite por IP gasta un intento aunque el alta termine en `503` por el tope global.** _Propuesta:_ chequear el tope antes del limitador o devolver el intento en ese caso.
- **El purge de cuentas demo es un solo `DELETE` sin lotes:** si QStash deja de llamar un tiempo, el siguiente tick borra todo junto. _Propuesta:_ borrar de a lotes (por ejemplo 100 por tick).
- **`forgot-password` con un email demo responde `403`** y eso revela que es demo; los emails son sintéticos (`@demo.invalid`), así que no expone nada privado.
- **`expirationSeconds` usa `Date.now()` y no el reloj inyectado:** solo afecta a tests con reloj adelantado.

### Revisión de la Sesión 12 (no bloquean)

- **Sin review nativa:** el cambio de la Sesión 12 (~5.700 líneas) superó el tope de contexto de los revisores (`lens_context_budget_exceeded`). Quedó cubierto por una revisión independiente de solo lectura y el gate completo. _Propuesta:_ si se quiere review nativa, revisar por partes los commits `dc49451` (server) y `0238913` (client) en un worktree.
- **Tope de dispositivos push (`409`) sin mensaje propio en el client:** al pasar de 10 dispositivos (2 en la demo) se ve un error genérico. _Propuesta:_ mostrar "Llegaste al máximo de dispositivos; desactivá uno".
- **`rate_limits` solo se purga en el tick de QStash:** si QStash deja de llamar, la tabla crece. _Propuesta:_ aceptarlo o volver a un purge ocasional en la request.
- **CSP sin fase de prueba:** se publicó directo (sin `Content-Security-Policy-Report-Only`); un dominio faltante se vería como algo roto. Revisar la consola del navegador en producción.
- **HSTS con `includeSubDomains`:** cualquier subdominio de `matuserafini.com` sin HTTPS quedaría inaccesible.

### Categorías de recordatorios (review `review-c3e28619ddc02c91`, no bloquean)

- **Eliminar una categoría justo mientras se guarda un recordatorio con ella** puede responder `500` en vez de `400`. Dónde: `reminders.service.ts` (`assertOwnCategory`). _Propuesta:_ traducir la violación de clave foránea al mismo `400`.
- **Dos primeros ingresos simultáneos con la misma cuenta de Google** entran los dos desde `bb3928e`; lo cubre el test que ya existía (TST-047), que depende del orden real de los pedidos. _Propuesta:_ un test que fuerce el orden.

## Deuda técnica asumida (tapones a revisar)

Cosas que se dejaron a propósito de una forma "suficiente por ahora". No son errores abiertos: cada una tiene una señal que avisa cuándo conviene volver y el arreglo de fondo.

| Tapón                                                                                        | Por qué se aceptó                                                    | Señal para revisarlo                                          | Arreglo de fondo                                                 |
| :------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- | :------------------------------------------------------------ | :--------------------------------------------------------------- |
| Rate limit en la misma base que la app y con falla mixta (D7)                                | Sin dependencias nuevas; con la base caída el login falla igual      | Logs `auth.rate_limit.store_error` frecuentes o tráfico alto  | Store dedicado (Redis/Upstash) o rate limit en el edge de Vercel |
| Envío de mails dentro de la request, sin cola ni reintentos                                  | Backend stateless sin cron                                           | Resend lento o caído, quejas de mails que no llegan           | Cola/worker (Vercel Queues, QStash) o reintentos con backoff     |
| Diferencia de tiempo en `forgot-password` entre cuenta existente e inexistente               | Solo la existente manda un mail; igualarlo exigiría una cola         | Indicios de enumeración de cuentas                            | Mail fuera de la request (cola) o igualar el tiempo              |
| Un `decrement` fallido del rate limit durante una caída de Resend y de la base gasta un intento | Decisión tuya (Sesión 10): doble caída, cuesta un intento | Quejas de límite alcanzado sin haber recibido mails | Reintentar el decrement una vez |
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
  - La ruta de prueba `/__echo` depende solo de `NODE_ENV === 'test'`.
- **Diseño (hallmark):**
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
- **Módulos desactivados:** el server no bloquea las APIs de un módulo desactivado (CU-04 pide solo ocultarlo en la UI) y `useModuleEnabled` asume `true` mientras carga (`useMe.ts:49`), con parpadeo o redirección. _Propuesta:_ documentar la decisión en el spec y mostrar un estado de carga.
- **Cotización:** DolarApi `venta` se parsea como float y luego `toFixed(4)`. Dónde: `server/src/modules/exchange-rates/dolar-api.ts:27`. _Propuesta:_ aceptar un decimal en texto o validar que tenga como mucho 4 decimales.
- **Recordatorios, aviso de la review:** deshacer una marca no valida la fecha (a diferencia de marcar). Despreciable: borrar una marca que no existe no cambia nada. _Propuesta:_ validar igual que en `complete` si se toca el módulo.

### Auditoría integral (sesión 12)

- **Backend (pospuestos Baja):** condiciones de carrera aisladas `23503`/borrado concurrente en rutas secundarias (`SRV-018`); guard defensivo de bucle infinito en `habits/streaks.ts` ante datos corruptos en DB (`SRV-019`); segundos en el nombre de backup y timeouts explícitos en `scripts/migrate-prod.mjs` (`SRV-022`).
- **Client & PWA (pospuestos Baja):** limpiar `time`/`recurrence` al vaciar la fecha en `ReminderForm` (`CLI-020`); deriva de "hoy" al cruzar medianoche con la pestaña abierta (`CLI-021`); botón de reintento ante error VAPID no-503 (`CLI-022`); reset de `remove.error` y mostrar error de `HabitRow` en Hub (`CLI-024`); badge monocromo transparente para notificaciones en Android (`CLI-025`); `try/catch` en `Intl.supportedValuesOf` y `ErrorBoundary` global (`CLI-026`); `navigate('/register', { replace: true })` en `DemoBanner` (`CLI-031`).
- **UI (pospuesto Baja):** unificar componente `StatusNotice` para avisos `role="status"` (`IMP-040`).

## Notificaciones y calendario (fases 2–4)

Análisis de la Sesión 7. Las fases 1 (Recordatorios) y 2 (infraestructura push) están publicadas; la 3 (avisos) está hecha en la Sesión 10 y falta publicarla; queda la 4. Decisión tuya: el despertador es **Upstash QStash** (plan gratis).

### Fase 3 — Detalles abiertos

- Un empujoncito con hora cerca de la medianoche (ej. 23:55) tiene la ventana cortada a las 00:00: si el tick se demora más allá, ese día no llega. _Propuesta:_ aceptarlo o limitar la hora elegible a 23:45.
- Un aviso es "a lo sumo una vez": se registra antes de enviarse, así que si fallan todos los dispositivos (o el proceso muere entre el registro y el envío) no se reintenta (review `review-80e741e699b1ce13`, R3-001). _Propuesta:_ si aparece en los logs, borrar el registro cuando ningún dispositivo aceptó el envío.
- Un recordatorio ya avisado al que se le cambia la hora el mismo día no vuelve a avisar (la clave es `id:fecha`; R3-003). _Propuesta:_ incluir la hora en la clave.
- `notifications.job_failed` loguea solo el nombre de la tarea, sin el tipo de error (R4). _Propuesta:_ sumar el tipo como en `notifications.user_failed`.

### Fase 4 — Calendario (hecha)

Resuelta en la Sesión 13 (ver [`decisiones.md`](./decisiones.md)). Ideas abiertas:

- Sumar hábitos y gastos por día (descartado para la primera versión).
- Filtrar por categoría en la Lista y el calendario ("mostrame solo Salud"): se dejó para ver si hace falta.
- En la semana, en el celular, el detalle del día queda debajo de los 7 días: al tocar uno hay que bajar para verlo. _Propuesta:_ llevar la pantalla al detalle, o abrirlo dentro del día.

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
