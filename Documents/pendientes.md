# Cosas pendientes

> Lista viva de lo que está abierto. Se actualiza en cada sesión: cuando un ítem se resuelve **se borra de acá** y su resolución (fecha + commit) se anota en la sesión correspondiente de [`decisiones.md`](./decisiones.md).
>
> Primero va lo que solo podés hacer vos; después, lo que puede hacer el asistente. Prioridad: **Alta** = antes de publicar lo último o riesgo de seguridad · **Media** = conviene antes de sumar módulos · **Baja** = cuando haya tiempo · **Futuro** = ideas y preparación, sin fecha.
>
> Última actualización: Sesión 15.

## Solo para vos

En este orden:

1. **Publicar** lo de la Sesión 15 ("Publicar", abajo), cuando quieras.
2. **Revisión en dispositivos** (bloques A a J). No hay ningún casillero confirmado todavía. Lo primero cuando la retomes: el bloque G, login con Google y subir foto en producción, que los tests locales no cubren.
3. **Consola del navegador en producción:** recorrer la app buscando errores de `Content-Security-Policy`. La CSP se publicó sin fase de prueba (sin `Report-Only`): un dominio faltante se vería como algo roto.
4. Cuando la revisión esté bien: borrar las ramas de respaldo de Neon (`backup-pre-migrate-20261215-2334`, `backup-pre-migrate-20261216-1037`, `backup-pre-migrate-20261216-1123`, `backup-pre-migrate-20261221-2145` y la que cree la próxima publicación) y la copia local de la Sesión 12 (`git stash list`, "session 12 safety snapshot").
5. Si querés, limpiar tu base local: las cuentas `…@example.com` de `hub_dev` y la base extra `hub_e2e` (`drop database hub_e2e`).

### Publicar

Lo de la Sesión 15 está solo en tu máquina (`develop`, sin push). No hay variables de entorno nuevas.

- [ ] `git push` de `develop` y mirar en GitHub → Actions la **primera corrida** del CI con las versiones nuevas de las actions (`checkout@v7`, `pnpm/action-setup@v6`, `setup-node@v7`, `upload-artifact@v7`).
- [ ] Antes de migrar, comprobación de solo lectura en producción para la `0014`: todas las filas tienen que dar `0`.

  ```sql
  select 'users.base_currency' as columna, count(*) as fuera from users where base_currency not in ('ARS', 'USD', 'EUR')
  union all select 'users.theme', count(*) from users where theme not in ('light', 'dark')
  union all select 'users.card_payment_mode', count(*) from users where card_payment_mode not in ('pesos', 'dollars')
  union all select 'expense_categories.type', count(*) from expense_categories where type not in ('expense', 'income')
  union all select 'transactions.type', count(*) from transactions where type not in ('expense', 'income')
  union all select 'transactions.currency', count(*) from transactions where currency not in ('ARS', 'USD', 'EUR')
  union all select 'transactions.base_currency', count(*) from transactions where base_currency not in ('ARS', 'USD', 'EUR')
  union all select 'exchange_rates_cache.from_currency', count(*) from exchange_rates_cache where from_currency not in ('USD')
  union all select 'exchange_rates_cache.to_currency', count(*) from exchange_rates_cache where to_currency not in ('ARS')
  union all select 'exchange_rates_cache.rate_type', count(*) from exchange_rates_cache where rate_type not in ('oficial', 'tarjeta')
  union all select 'habits.frequency_type', count(*) from habits where frequency_type not in ('daily', 'weekdays')
  union all select 'notification_deliveries.kind', count(*) from notification_deliveries where kind not in ('reminder', 'expenses_nudge', 'habits_nudge');
  ```

- [ ] `pnpm db:migrate:prod`: aplica la `0013` (tablas de Grupos) y la `0014` (`CHECK` en las columnas tipo enum), con respaldo previo. Si algún dato viejo no cumpliera un `CHECK`, la migración falla: no publiques y avisá. Si una de las dos falla, la `0013` y la `0014` se revierten juntas.
- [ ] Llevar `develop` a `production` (fast-forward) y pushear; después igualar `main`. Tus ramas locales `production` y `main` están atrasadas respecto de `origin`: actualizalas antes.
- [ ] Después del deploy, en una app que ya tenías abierta, comprobar que aparece "Hay una versión nueva".

### Opcional: automatizar las migraciones de producción

Hoy se aplican a mano antes de publicar. Automatizarlas necesita cosas que solo vos podés configurar:

- **Diseño:** un workflow de GitHub Actions al pushear a `production`: job `gate` → job de respaldo y migración (`scripts/migrate-prod.mjs`) → llamada a un **Deploy Hook** de Vercel. Si el gate o la migración fallan, no se despliega.
- **Secretos en GitHub:** `NEON_API_KEY`, `NEON_PROJECT_ID` y la URL del Deploy Hook.
- **En Vercel:** desactivar el deploy automático de `production` (si no, despliega antes de migrar) y comprobar que el *Ignored Build Step* no cancele el deploy del hook.
- Con eso listo, el asistente puede escribir el workflow.

### Revisión en dispositivos

Plataformas: **PC** = navegador de escritorio (Chrome o Edge) en https://modular-hub.matuserafini.com, y la app de escritorio si la tenés instalada; **iPhone** = la app instalada desde Safari (Compartir → Agregar a pantalla de inicio), las notificaciones no andan en Safari sin instalar; **Android** = Chrome, instalada con "Instalar app" o "Agregar a pantalla principal" (primera prueba en Android).

Antes de empezar: si ves "Hay una versión nueva", tocá **Recargar**. Las notificaciones llegan con el despertador de QStash, que pasa cada 5 minutos: esperá hasta 5 minutos después de la hora elegida.

#### A. Notificaciones: activar (PC, iPhone, Android)

- [ ] Perfil → Notificaciones → "Activar en este dispositivo" pide el permiso al tocarlo (no antes).
- [ ] "Probar notificación" llega y muestra "Enviada a N dispositivo(s)."; N cuenta todos tus dispositivos activos.
- [ ] Tocar la notificación abre la app en Perfil.
- [ ] "Desactivar en este dispositivo" y volver a activar funciona.
- [ ] Android: es la primera vez; probar todo este bloque con la app instalada.

#### B. Avisos de recordatorios (activar en PC, recibir en los tres)

Creá los recordatorios en un dispositivo; el aviso llega a todos los que tengan las notificaciones activas.

- [ ] Recordatorio para hoy, hora = ahora + 10 min, "Aviso: A su hora" → llega "Recordatorio" / "<título> · HH:MM" a esa hora (hasta 5 min después).
- [ ] Otro con "15 min antes" → llega 15 minutos antes de su hora, y el cuerpo muestra la hora del recordatorio.
- [ ] Dos recordatorios a la misma hora → llega **una sola** notificación "2 recordatorios" con los dos títulos.
- [ ] Uno que tachás antes de su hora → no avisa.
- [ ] Uno con "Sin aviso" o sin hora → no avisa.
- [ ] Tocar el aviso abre Recordatorios.
- [ ] El campo "Aviso" solo aparece cuando elegís una hora (PC y celular).

#### C. Empujoncitos y preferencias (configurar en PC o celular, recibir en los tres)

Perfil → "Qué avisos recibir". Las preferencias son de la cuenta: valen para todos tus dispositivos.

- [ ] Prender "¿Gastaste algo hoy?" con la hora = ahora + 10 min y "Guardar avisos" → muestra "Avisos guardados." y persiste al recargar.
- [ ] Sin gastos cargados hoy → llega "Gastos" / "¿Gastaste algo hoy? Anotalo en un toque."; al tocarlo abre Gastos.
- [ ] Al día siguiente (o con otra cuenta), cargar un gasto antes de la hora → no avisa. Un ingreso no cuenta como gasto.
- [ ] Prender "Hábitos pendientes" con hábitos de hoy sin marcar → llega "Te faltan N hábitos de hoy." (o "Te falta 1 hábito de hoy."); abre Hábitos.
- [ ] Horario silencioso que incluya la hora del empujoncito → el empujoncito no llega, pero un recordatorio en ese horario **sí** llega.
- [ ] Apagar "Recibir avisos" → no llega nada (la "Probar notificación" sí).
- [ ] Desactivar el módulo Gastos o Hábitos en Módulos → no llega su empujoncito.
- [ ] Cada empujoncito llega una sola vez por día.

#### D. Cuenta demo (PC y un celular, sin sesión: ventana privada o cerrar sesión)

- [ ] "Probar sin registrarte" aparece en la landing (`/`) y en el login.
- [ ] Al tocarlo entra al Resumen con datos: gastos del mes (ARS y uno en USD), hábitos "Tomar agua" y "Leer 20 minutos" con racha, recordatorios para hoy y los próximos días.
- [ ] Arriba aparece "Cuenta demo: se borra en 24 horas." con "Crear cuenta".
- [ ] "Crear cuenta" cierra la demo y lleva al registro vacío.
- [ ] En Perfil no se puede subir foto ("No disponible en la cuenta demo…") y no se ve el email.
- [ ] Se pueden activar notificaciones en la demo (opcional).
- [ ] Al día siguiente, esa demo ya no existe: la sesión manda a `/login`.
- [ ] En un celular, la franja de la demo no tapa el menú ni desborda.

#### E. Arreglos de cuenta (PC)

- [ ] "¿Olvidaste tu contraseña?" con tu email → el mail dice "30 minutos" y su link cambia la contraseña.
- [ ] Pedirlo dos veces seguidas → el segundo no manda otro mail (espera de 60 s) y el link del primero sigue sirviendo.
- [ ] Un link ya usado muestra el error de link inválido con la opción de pedir otro.

#### I. Categorías de recordatorios (PC y un celular)

- [ ] Tu cuenta ya tiene Salud, Trabajo, Casa, Pagos y Personal, y tus recordatorios anteriores siguen igual, sin categoría.
- [ ] Elegir la categoría al crear y al editar un recordatorio; en la Lista y el Resumen se ve el color con el nombre.
- [ ] En el calendario, los puntos tienen el color de cada categoría (también en el día elegido y en modo oscuro); los hechos son un aro.
- [ ] Recordatorios → "Categorías": crear una, cambiarle el color y eliminarla; sus recordatorios quedan sin categoría.
- [ ] En el celular, el alta rápida deja escribir el título cómodo.

#### H. Calendario de recordatorios (PC, iPhone y Android)

- [ ] Recordatorios → "Calendario": el mes empieza en lunes, y hoy y el día elegido se distinguen.
- [ ] Tocar un día muestra sus recordatorios abajo; tachar, editar y eliminar funcionan desde ahí.
- [ ] "Agregar para este día" abre el alta con la fecha cargada y el recordatorio aparece en su día.
- [ ] Ir a un mes viejo: lo que se tachó en una rutina sigue tachado. En un día futuro, una rutina no se puede tachar.
- [ ] "Semana" muestra los 7 días con sus horas; "Hoy" vuelve al día actual.
- [ ] Recargar conserva la vista y el día.
- [ ] En el celular no hay scroll horizontal, y los días se tocan bien con el dedo.

#### G. Cambios de la Sesión 12 (PC, iPhone y Android)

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

#### F. Lo de siempre, rápido (iPhone y Android)

- [ ] Login, Gastos (cargar un USD), Hábitos (marcar uno), Recordatorios (tachar uno), Dividir gastos y Cómo pagar abren y funcionan.
- [ ] Sin scroll horizontal y el menú lateral abre y cierra.

#### J. Grupos (dos cuentas reales; PC y un celular. Primero hay que publicar)

Necesitás dos cuentas: la tuya y otra (de otra persona, o tuya en una ventana privada o en otro celular). La cuenta demo no sirve.

- [ ] "Grupos" aparece en el menú y en Módulos; crear un grupo y "Generar link".
- [ ] "Copiar link" y "Compartir" (en el celular abre el menú de compartir del sistema).
- [ ] La otra persona abre el link sin sesión, se registra, verifica desde el mail real y llega a la invitación; "Unirme".
- [ ] Lo mismo entrando con Google.
- [ ] En el iPhone, abrir el link desde WhatsApp: se abre en el navegador y no en la app instalada. Ver si el recorrido se entiende.
- [ ] Anotar un gasto en ARS y otro en USD; los dos ven los mismos saldos, cada moneda por separado.
- [ ] Quien no administra edita solo lo que anotó y no puede eliminar; el admin edita y elimina todo.
- [ ] "Registrar pago" desde una deuda la salda.
- [ ] Salir con deuda no deja; en cero sí. Eliminar el grupo avisa si hay saldos, y la otra persona ve "No encontramos este grupo".
- [ ] En la cuenta demo, Grupos dice que no está disponible.
- [ ] En el celular no hay scroll horizontal; en modo oscuro se lee bien.

## Lo que puede hacer el asistente

### Alta y Media

Nada abierto.

### Baja

- **Grupos: una moneda saldada puede no verse en Saldos:** si sus saldos están todos en cero, aparece recién cuando una página de movimientos cargada la incluye. _Propuesta:_ que el detalle del grupo diga qué monedas tienen movimientos (cambio de contrato) y mostrarla como "Están al día".
- **La landing no muestra Grupos:** tiene una sección por módulo, menos la de Grupos. _Propuesta:_ sumarla cuando Grupos esté publicado.
- **Sin review nativa del cambio de la Sesión 12** (~5.700 líneas, superó el tope de contexto de los revisores); quedó cubierto por una revisión independiente y el gate. _Propuesta:_ si se quiere, revisar por partes `dc49451` (server) y `0238913` (client) en un worktree.
- **Revisión independiente de M1 a M10:** no se hizo en la Sesión 1; sigue sin hacerse, sobre todo en auth y dinero (parte de auth ya pasó por reviews nativas).
- **Diseño (hallmark):** revisión final en contexto limpio y modo _render_ de sloplint (necesita `puppeteer-core`).
- **Formato:** correr `pnpm exec prettier --check .` para confirmar el formato de todo el repo.
- **Dependencias deprecadas transitivas:** `@esbuild-kit/*` (viene de drizzle-kit) y `glob@11` (devDeps del client). Sus paquetes padre ya están en la última versión; se resuelve cuando ellos actualicen.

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
| `forgot-password` con un email demo responde `403` y revela que es demo | Los emails demo son sintéticos (`@demo.invalid`): no expone nada privado | Que una cuenta demo pueda tener un email real | Responder el mismo `202` |
| `rate_limits` se purga solo en el tick de QStash | Sin estado ni contadores en memoria; la tabla es chica | Tabla que crece porque QStash dejó de llamar | Purga ocasional dentro de la request |
| HSTS con `includeSubDomains` | Todos los subdominios de `matuserafini.com` se sirven con HTTPS | Necesitar un subdominio sin HTTPS | Quitar `includeSubDomains` |
| Los `DELETE` responden `200` o `204` según el recurso | La regla está en `spec.md` §3; unificar cambiaría el contrato | Un cliente nuevo que se confunda | Unificar en una versión nueva de la API |
| Destildar un recordatorio no valida la fecha (tildar sí) | Borrar una marca que no existe no cambia nada | Que destildar pase a tener efectos | Validar igual que en `complete` |
| Un empujoncito cerca de la medianoche (ej. 23:55) tiene la ventana cortada a las 00:00 | Caso raro: el tick tendría que demorarse más allá | Un aviso de la noche que no llegó | Limitar la hora elegible a 23:45 |

## Futuro

- **Grupos** (quedaron afuera de la Sesión 15, sin pedirse):
  - Reparto desigual de un gasto (por partes, porcentajes o montos).
  - Traspasar la administración a otro miembro.
  - Avisos push de la actividad del grupo.
  - Sumar mi parte de un gasto de grupo a Gastos.
- **Calendario de recordatorios:**
  - Sumar hábitos y gastos por día (descartado para la primera versión).
  - Filtrar por categoría en la Lista y el calendario ("mostrame solo Salud"): se dejó para ver si hace falta.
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

## Cómo retomar la próxima sesión

1. `git checkout develop` y `git pull`.
2. `pnpm install`.
3. Abrir **Docker Desktop** y correr `pnpm db:up`.
4. `pnpm --filter server db:migrate`: la base local `hub_dev` necesita las migraciones hasta la `0014`.
5. Parar `pnpm dev` antes de correr `pnpm e2e` (Playwright reusa lo que escuche en `:3000`/`:5173`, y usaría `hub_dev` y el límite de 20 intentos).
6. Leer `CLAUDE.md`, la sesión de arriba de [`decisiones.md`](./decisiones.md) y este archivo. Para saber dónde está cada documento, ver ["Dónde está cada cosa"](./README.md#dónde-está-cada-cosa).
7. Para publicar, en este orden: (1) migraciones nuevas a Neon con `pnpm db:migrate:prod` (crea el respaldo y usa la URL **directa** sin mostrarla); (2) variables nuevas en Vercel; (3) `develop` → `production` por fast-forward y push; (4) igualar `main`.
8. Neon y Vercel: las CLIs por `npx` (`npx neonctl`, `npx vercel`) ya tienen la sesión iniciada en esta máquina. En Vercel Hobby los logs de ejecución duran cerca de 1 hora: `npx vercel logs --deployment <url> -s 55m --json`.
9. El CI de GitHub Actions corre `pnpm gate` en cada push a `develop`.
10. Estado al cierre de la Sesión 15: publicado hasta las categorías de recordatorios (CU-21, migración `0012`); `develop` tiene además, sin push ni publicar, Grupos (CU-22) y la resolución de pendientes (migraciones `0013` y `0014`). Gate completo, observado antes del seguimiento de la review de Grupos: shared 312, client 471, server 758, E2E 105. Después del seguimiento: server `groups` 34, client `groups` 62, typecheck y lint. Para sumar otro módulo, seguir el checklist "Agregar un módulo" de `CLAUDE.md`.

## Recomendaciones

- Mantener el orden `spec.md` primero y después TDD.
- Publicar solo con el checklist de arriba.
- Después de cada deploy, quien tenga la app abierta ve "Hay una versión nueva": avisarle que toque **Recargar**.
- Mantener las reviews nativas para los cambios de auth y de datos.
- Si se rota la contraseña de `hub_owner`: Neon → `DATABASE_URL` en Vercel → redeploy (sin redeploy producción responde "db down").
