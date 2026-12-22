# Cosas pendientes

> Lista viva de lo que está abierto. Se actualiza en cada sesión: cuando un ítem se resuelve **se borra de acá** y su resolución (fecha + commit) se anota en la sesión correspondiente de [`decisiones.md`](./decisiones.md).
>
> Primero va lo que solo podés hacer vos; después, lo que puede hacer el asistente. Prioridad: **Alta** = antes de publicar lo último o riesgo de seguridad · **Media** = conviene antes de sumar módulos · **Baja** = cuando haya tiempo · **Futuro** = ideas y preparación, sin fecha.
>
> Última actualización: Sesión 16.

## Solo para vos

En este orden:

1. **Dar el OK para publicar `develop`** (no hay migraciones ni variables nuevas). Hasta entonces producción **sigue perdiendo avisos** en teléfonos dormidos. Antes de pasar a `production`, esperar el CI en verde: es la primera corrida con WebKit en Linux y va a tardar más.
2. **Revisión a mano** (abajo). Lo primero: activar los avisos en todos tus teléfonos con la misma cuenta.
3. **Consola del navegador en producción:** recorrer la app buscando errores de `Content-Security-Policy`. La CSP se publicó sin fase de prueba (sin `Report-Only`): un dominio faltante se vería como algo roto.
4. Cuando la revisión esté bien: borrar las ramas de respaldo de Neon (`backup-pre-migrate-20261215-2334`, `backup-pre-migrate-20261216-1037`, `backup-pre-migrate-20261216-1123`, `backup-pre-migrate-20261221-2145` y `backup-pre-migrate-20261222-155958`) y la copia local de la Sesión 12 (`git stash list`, "session 12 safety snapshot").
5. Si querés, limpiar tu base local: las cuentas `…@example.com` de `hub_dev` y la base extra `hub_e2e` (`drop database hub_e2e`).
6. **Elegir otro modelo para el revisor de resiliencia** en `/gentle:profiles`: `antigravity/gemini-helium-acp` no respondió en 120 s y las reviews nativas quedaron sin veredicto.
7. Opcional: actualizar tu Node a 26.15.1 (no es de seguridad).

### Opcional: automatizar las migraciones de producción

Hoy se aplican a mano antes de publicar. Automatizarlas necesita cosas que solo vos podés configurar:

- **Diseño:** un workflow de GitHub Actions al pushear a `production`: job `gate` → job de respaldo y migración (`scripts/migrate-prod.mjs`) → llamada a un **Deploy Hook** de Vercel. Si el gate o la migración fallan, no se despliega.
- **Secretos en GitHub:** `NEON_API_KEY`, `NEON_PROJECT_ID` y la URL del Deploy Hook.
- **En Vercel:** desactivar el deploy automático de `production` (si no, despliega antes de migrar) y comprobar que el *Ignored Build Step* no cancele el deploy del hook.
- Con eso listo, el asistente puede escribir el workflow.

### Revisión a mano

Solo quedan las cosas que necesitan un teléfono real, un mail real o la cuenta de producción. Lo demás lo comprueba `pnpm e2e` (abajo).

**Confirmado por vos (2026-12-22):** el bloque A (activar notificaciones y probarlas) anda en PC, iPhone y Android; el bloque D (cuenta demo) anda en celular y PC; el login con Google anda en PC, Android e iPhone.

**Antes de empezar:** tiene que estar publicado `develop` (el arreglo de los avisos que no llegaban y la lista "Dispositivos con avisos" todavía no están en producción). En cada dispositivo, si aparece "Hay una versión nueva", tocá **Recargar**.

#### 1. Activar los avisos en todos los teléfonos con la MISMA cuenta

- [ ] PC: entrá a https://modular-hub.matuserafini.com con tu cuenta.
- [ ] Android: Chrome → menú → "Instalar app" → abrila desde el ícono → entrá con **esa misma cuenta** → Perfil → Notificaciones → "Activar en este dispositivo" → Permitir.
- [ ] iPhone: Safari → Compartir → "Agregar a pantalla de inicio" → abrila desde el ícono → la misma cuenta → Perfil → Notificaciones → "Activar en este dispositivo" → Permitir.
- [ ] En cualquiera: Perfil → **"Dispositivos con avisos"** lista los tres, y el que estás usando dice "Este dispositivo". Si falta uno, ese teléfono está en otra cuenta o sin activar.

#### 2. Que los avisos lleguen de verdad (teléfonos bloqueados)

- [ ] Perfil → "Probar notificación": dice "Enviada a 3 dispositivo(s)." y llega a los tres. Tocarla abre Perfil.
- [ ] Recordatorio para hoy, hora = ahora + 15 min, Aviso "5 min antes". Bloqueá los teléfonos: llega 10 minutos después (puede tardar hasta 5 más).
- [ ] Otro igual, con un teléfono en modo avión desde antes del aviso hasta 2 minutos después: llega al sacar el modo avión.
- [ ] Perfil → "Qué avisos recibir" → "¿Gastaste algo hoy?" a ahora + 10 min → "Guardar avisos". Sin gastos cargados hoy, llega.

#### 3. Mail real

- [ ] Cerrar sesión → "¿Olvidaste tu contraseña?" → tu email. El mail dice "30 minutos" y su link deja poner una contraseña nueva y entrar con ella.

#### 4. Cuenta de producción

- [ ] Perfil → "Cambiar foto" sube una foto.
- [ ] Entrando con Google, la foto de Google se ve.

#### 5. Grupos con una segunda persona

- [ ] Crear un grupo → "Generar link" → "Compartir" en el celular abre el menú del sistema.
- [ ] La otra persona abre el link desde WhatsApp en un iPhone: se abre en el navegador, no en la app instalada. Ver si el recorrido se entiende.
- [ ] Sin cuenta: se registra, verifica desde el mail real, llega a la invitación y toca "Unirme".
- [ ] Lo mismo entrando con Google.

#### 6. iPhone con la app instalada

- [ ] Abrir el menú: "Cerrar sesión" queda entero, por encima de la barra de inicio de abajo.

#### Ya cubierto por `pnpm e2e` (no hace falta probarlo a mano)

| Bloque | Qué se comprueba solo |
| :--- | :--- |
| B y C (avisos y empujoncitos) | Del tick a la notificación mostrada y tocada, con el servicio push simulado (`e2e/push/`). |
| D (demo) | Datos de muestra, franja, Perfil, activar avisos; el vencimiento, en los tests del server. |
| E (contraseña) | Link de un solo uso y "pedir otro"; la espera de 60 s y el vencimiento, en los tests del server. |
| F (lo de siempre) | Los recorridos de cada módulo en Chromium y WebKit, sin scroll horizontal, menú, y aviso de versión nueva. |
| G | Ojo de contraseña, contraste claro y oscuro, menú (foco y fondo), "Más opciones", zona horaria y tema, cerrar sesión con avisos, cambio de cuenta y "Reintentar". |
| H (calendario) | Lunes primero, tocar días, mes viejo, día futuro, semana, recargar, editar y eliminar desde el detalle. |
| I (categorías) | Elegir, ver, colores de los puntos, crear, cambiar color y eliminar; la carga a cuentas anteriores, en los tests del server. |
| J (grupos) | Copiar y compartir el link, unirse, saldos en ARS y USD, permisos, pagos, sacar, salir, eliminar y link cancelado; el vencido, en los tests del server. |

La emulación no reemplaza al teléfono en tres cosas: la app instalada, la entrega real de las notificaciones y las zonas seguras (muesca y barra de inicio).

## Lo que puede hacer el asistente

### Alta y Media

Nada abierto.

### Baja

- **Grupos: una moneda saldada puede no verse en Saldos:** si sus saldos están todos en cero, aparece recién cuando una página de movimientos cargada la incluye. _Propuesta:_ que el detalle del grupo diga qué monedas tienen movimientos (cambio de contrato) y mostrarla como "Están al día".
- **La landing no muestra Grupos:** tiene una sección por módulo, menos la de Grupos. _Propuesta:_ sumarla ahora que Grupos está publicado.
- **Sin review nativa del cambio de la Sesión 12** (~5.700 líneas, superó el tope de contexto de los revisores); quedó cubierto por una revisión independiente y el gate. _Propuesta:_ si se quiere, revisar por partes `dc49451` (server) y `0238913` (client) en un worktree.
- **Revisión independiente de M1 a M10:** no se hizo en la Sesión 1; sigue sin hacerse, sobre todo en auth y dinero (parte de auth ya pasó por reviews nativas).
- **Diseño (hallmark):** revisión final en contexto limpio y modo _render_ de sloplint (necesita `puppeteer-core`).
- **Formato:** correr `pnpm exec prettier --check .` para confirmar el formato de todo el repo.
- **Dependencias deprecadas transitivas:** `@esbuild-kit/*` (viene de drizzle-kit). El paquete padre ya está en la última versión; se resuelve cuando actualice.
- **Versiones que quedaron atrás** (`package.json`, `client/package.json`): `vite` 8.4.5, `lucide-react` 1.95.0 y `typescript-eslint` 8.77.0 (recién publicadas al actualizar) y TypeScript 7. _Propuesta:_ subir las tres en la próxima actualización; TypeScript 7 cuando `typescript-eslint` lo admita (hoy exige menos de 6.1).
- **Dos `overrides` de seguridad** (`pnpm-workspace.yaml`). _Propuesta:_ en cada actualización, ver si `drizzle-kit` y `workbox-build` ya no los necesitan y quitarlos.
- **Un aviso se perdió al reconectar, una vez** (emulador de Android; `client/public/push-sw.js`): llegó a Chrome y no se mostró; no se repitió en 9 intentos. _Propuesta:_ si vuelve a pasar, reproducirlo mirando los logs del service worker.
- **Commits de las Sesiones 15 y 16 sin review nativa** (todos los de la 16; de la 15, todo menos la API de Grupos). _Propuesta:_ con otro modelo de revisor, revisar por partes, primero auth (`ee8e054`, `fa19067`) y avisos (`6339231`).
- **Google: otros choques de unicidad se responden como rechazo** (`googleSignIn`, `server/src/modules/auth/auth.service.ts`): una violación que no es del email ni de `googleId` termina en `401` "No se pudo iniciar sesión con Google." y queda tapada. _Propuesta:_ traducir solo esas dos y propagar el resto, como en el registro.
- **Un aviso de hace 10 a 15 minutos puede no salir** (`shared/src/reminders.ts`, `client/src/features/reminders/AlertPreview.tsx`): al guardar, el formulario dice que llega "en los próximos minutos", pero el próximo tick puede caer fuera de la ventana. _Propuesta:_ en esa franja, decir que puede no llegar.
- **E2E: un `role="status"` buscado en toda la página** (`e2e/report.spec.ts:78`): puede encontrar dos y fallar, como pasó en `profile.spec.ts`. _Propuesta:_ buscarlo dentro de la sección "Cuenta", registrando antes el cambio de test.
- **El E2E tarda cerca de 6 minutos** (`e2e/playwright.config.ts`; 5,3 en la última corrida). _Propuesta:_ medirlo en el CI y, si molesta, repartirlo en jobs.
- **El selector de zona horaria se corta en WebKit a 390 px** (`client/src/features/profile/ProfilePage.tsx`). _Propuesta:_ ajustar su ancho y verificar con `pnpm e2e:visual`.
- **El botón flotante "+" tapa contenido** (`client/src/app/shell/QuickActions.tsx`), por ejemplo los últimos interruptores de Módulos. _Propuesta:_ dejar espacio al final de la página u ocultarlo ahí (`data-hide-fab`).
- **Días de hábitos sin marcar poco visibles en oscuro** (`client/src/features/habits/HabitsPage.tsx`, borde `border-edge`). _Propuesta:_ el mismo borde que el check de recordatorios (`ink-muted` al 70 %).
- **Zonas seguras laterales en horizontal** (`client/src/app/shell/`): solo se respetan arriba y abajo. _Propuesta:_ sumar `safe-area-inset-left` y `right` y probar en un iPhone.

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
| Observabilidad solo con logs JSON en la consola de Vercel                                    | Sin servicio extra                                                   | Necesitar alertas                                             | Log drain o alertas en Vercel                                    |
| CLIs de Neon/Vercel logueadas en esta máquina                                                | Permite al asistente operar producción                               | Cambio de máquina o de cuenta                                 | Documentado en "Cómo retomar"; volver a loguearse                |
| `forgot-password` con un email demo responde `403` y revela que es demo | Los emails demo son sintéticos (`@demo.invalid`): no expone nada privado | Que una cuenta demo pueda tener un email real | Responder el mismo `202` |
| `rate_limits` se purga solo en el tick de QStash | Sin estado ni contadores en memoria; la tabla es chica | Tabla que crece porque QStash dejó de llamar | Purga ocasional dentro de la request |
| HSTS con `includeSubDomains` | Todos los subdominios de `matuserafini.com` se sirven con HTTPS | Necesitar un subdominio sin HTTPS | Quitar `includeSubDomains` |
| Los `DELETE` responden `200` o `204` según el recurso | La regla está en `spec.md` §3; unificar cambiaría el contrato | Un cliente nuevo que se confunda | Unificar en una versión nueva de la API |
| Destildar un recordatorio no valida la fecha (tildar sí) | Borrar una marca que no existe no cambia nada | Que destildar pase a tener efectos | Validar igual que en `complete` |
| Un empujoncito cerca de la medianoche (ej. 23:55) tiene la ventana cortada a las 00:00 | Caso raro: el tick tendría que demorarse más allá | Un aviso de la noche que no llegó | Limitar la hora elegible a 23:45 |
| Un aviso ya enviado no se puede retirar si el recordatorio se completa con el teléfono sin conexión | El aviso espera hasta 6 h para no perderse | Quejas de avisos de algo ya hecho | Acortar el `TTL` o mandar un push que lo cierre |
| El service worker no maneja `pushsubscriptionchange` | Registrar el `endpoint` nuevo pide el token que vive en la app; lo cubre el estado al abrir Perfil | Dispositivos que dejan de recibir sin que nadie abra la app | Endpoint para renovar la suscripción desde el service worker |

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
4. `pnpm --filter server db:migrate`: la base local `hub_dev` necesita las migraciones hasta la `0014` (en esta máquina ya las tiene).
5. Parar `pnpm dev` antes de correr `pnpm e2e` (Playwright reusa lo que escuche en `:3000`/`:5173`, y usaría `hub_dev` y el límite de 20 intentos).
6. Leer `CLAUDE.md`, la sesión de arriba de [`decisiones.md`](./decisiones.md) y este archivo. Para saber dónde está cada documento, ver ["Dónde está cada cosa"](./README.md#dónde-está-cada-cosa).
7. Para publicar, en este orden: (1) migraciones nuevas a Neon con `pnpm db:migrate:prod` (crea el respaldo y usa la URL **directa** sin mostrarla); (2) variables nuevas en Vercel; (3) `develop` → `production` por fast-forward y push; (4) igualar `main`.
8. Neon y Vercel: las CLIs por `npx` (`npx neonctl`, `npx vercel`) ya tienen la sesión iniciada en esta máquina. En Vercel Hobby los logs de ejecución duran cerca de 1 hora: `npx vercel logs --deployment <url> -s 55m --json`.
9. El CI de GitHub Actions corre `pnpm gate` en cada push a `develop`.
10. Estado al cierre de la Sesión 16: `develop` local va adelante con `19c9b2d`, `6339231`, `52f8974`, `c13d9a4` y la documentación del cierre, **sin pushear**; `origin/develop`, `production` y `main` siguen en `d9b547b` (publicación de la Sesión 15). No hay migraciones ni variables nuevas. Último gate completo: shared 321, client 498, server 780, E2E 194 (unos 11 minutos). Para correr el E2E en otra máquina: `pnpm exec playwright install chromium webkit`. Para sumar otro módulo, seguir el checklist "Agregar un módulo" de `CLAUDE.md`.

## Recomendaciones

- Mantener el orden `spec.md` primero y después TDD.
- Publicar solo con el checklist de arriba.
- Después de cada deploy, quien tenga la app abierta ve "Hay una versión nueva": avisarle que toque **Recargar**.
- Mantener las reviews nativas para los cambios de auth y de datos.
- Si se rota la contraseña de `hub_owner`: Neon → `DATABASE_URL` en Vercel → redeploy (sin redeploy producción responde "db down").
