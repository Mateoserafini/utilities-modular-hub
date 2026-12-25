# Decisiones y registro de sesiones

> Historial de todo lo que se fue decidiendo y haciendo, una sección por sesión de trabajo. **La más nueva va arriba.** Es un registro que solo crece: no se reescribe lo viejo, se agrega una sesión nueva. Lo que quedó sin resolver vive en [`pendientes.md`](./pendientes.md); cuando un pendiente se resuelve, sale de ahí y su resolución (fecha + commit) se anota acá, en la sesión en que se resolvió.

---

## Sesión 18 — la plata vuelve arriba en el inicio

### Resumen

El pedido: "La verdad que no me gustó la parte de los gastos que es lo que yo creo que es más principal. Total haces un desliz para abajo y ya ves las cosas que tienes que hacer hoy. Los gastos, como para que sepas lo general es y puedas anotar algo rápido, me parece que es lo más importante porque es por lo que yo he diseñado la aplicación, así que me gustaría que vuelva a estar arriba. Bueno, revierta ese cambio".

### Decisiones

- **Primero la plata, porque la app se diseñó para los gastos.** Reemplaza el orden de la Sesión 17. Se revierte **solo el orden**: se mantienen la lista única "Hoy", Grupos, las calculadoras, "Primeros pasos" y las sugerencias de la demo.
- **Celular, DOM y orden de lectura:** la hoja del mes (con "Nuevo movimiento" y "Ver gastos"), Hoy, "Primeros pasos" o las sugerencias de la demo, Grupos y las calculadoras.
- **Desktop:** la hoja del mes arriba a la izquierda, en la columna ancha, y con el balance otra vez hasta `3.6rem`; Hoy a la derecha, Grupos debajo del mes y las calculadoras abajo.
- **Con el módulo Gastos apagado,** Hoy va primero, como hasta ahora.
- **Balance:** desde `lg` se mide según el ancho de la hoja, hasta `3.6rem`: a 1024 px, un balance de siete cifras se partía en dos líneas.
- **Ingresos y Gastos de la hoja:** en una hoja angosta (celulares de 360 px) bajan a `1rem`: `$ 1.850.000,00` se partía en mitad del número, y se veía en la captura nueva de la landing.
- **Captura del inicio en la landing:** ahora llega hasta lo primero de "Hoy" (antes, hasta el balance). Las demás capturas no cambian.

### Cambios de requerimiento que obligan a cambiar tests

- `client/src/features/hub/__tests__/hub-today.test.tsx`, test `va debajo de Hoy y tilda lo que ya está según los datos`: el mes pasa de ir después de "Primeros pasos" a ir antes de "Hoy". Nada más cambia en ese test.

### Qué se hizo

| Commit (2026-12-25) | Qué cambió |
| :--- | :--- |
| `7a66fb1` feat(client) | El mes vuelve arriba en el inicio. |

### Verificación

- **Gate** (sobre `7a66fb1`): shared 324, client 542 y server 819 (1.685 tests unitarios y de integración) y E2E 216. shared y server no cambiaron.
- **E2E en local:** la primera corrida tuvo 21 fallos en WebKit, la mayoría registros que tardaron más de 5 s. La segunda, sin cambios, pasó, y el CI también. Probablemente fue la carga de la máquina; no está demostrado.

### Publicación

Publicado el 2026-12-25. CI en verde en 15 min 59 s (corrida `51835522153`). `develop`, `production` y `main` alineadas. Sin migraciones ni variables de entorno nuevas. Deploy de Vercel en *Ready*; health `ok`.

Comprobado en producción, en WebKit (perfil de iPhone 14) y con la demo: el orden es Gastos del mes, Hoy, "Probá la demo", Grupos y Calculadoras, y "Nuevo movimiento" se ve entero sin desplazar.

---

## Sesión 17 — inicio ordenado alrededor de hoy

### Resumen

El pedido: "la pantalla de inicio de cuando vos estás logueado cómo es mejor mostrar las cosas". Se aprobó la maqueta `design/home/01-una-lista.html`: el Resumen pasa a tener una sola lista **Hoy** (vencidos, recordatorios y hábitos), después el mes, Grupos y las calculadoras, y **Primeros pasos** debajo de Hoy. En la misma sesión se resolvieron pendientes visuales (el "+" flotante, la zona horaria en el celular y los días sin marcar de Hábitos) y funcionales (monedas saldadas en Grupos, avisos de hace 10 a 15 minutos y choques de unicidad al entrar con Google).

El segundo pedido fue la landing: "que tal vez se pueda mostrar algún tipo de... un tutorial un poco mejor", "Un poquito más largo, no exageradamente". Se aprobó `design/landing/01-filas.html`: la landing muestra la app con capturas reales. Además, una verificación independiente encontró que los errores de la base se logueaban con sus valores, y se corrigió.

Sin migraciones ni variables de entorno nuevas.

### Decisiones

**Inicio**

- **Una sola lista "Hoy":** vencidos (todos, sin tope), recordatorios por hora, sin hora y hábitos que tocan hoy. Tachar un vencido marca **esa** ocurrencia; queda tachado en su lugar mientras la pantalla siga abierta, y cuenta en "N de M hechos". El contador aparece recién cuando cargaron todas las fuentes.
- **Grupos:** "Te deben" y "Debés" se suman por separado en cada moneda, en centavos: un grupo no compensa a otro. En la demo no pide nada.
- **Primeros pasos:** sin endpoint nuevo. El movimiento se busca en el resumen del mes actual y el anterior; al completarse se recuerda como cerrada (por cuenta, en `localStorage`), así ese límite no la trae de vuelta. No aparece mientras no se sepan todos los pasos.
- **Foco sobre la hoja pera:** el anillo azul casi no se veía; va en la tinta de la hoja, salvo dentro de un aviso con fondo propio.
- **Balance del mes:** baja a `clamp(1.75rem, 7vw, 2.75rem)`, como en la maqueta.

**Pendientes visuales**

- **El "+" flotante no tapa controles:** se esconde (sin recibir toques) mientras un control de la página queda debajo, salvo que tenga el foco o el menú abierto; y no se muestra en Módulos ni en Perfil, como ya pasaba con los formularios abiertos. En la demo a 390 px, "Probá la demo" deja libre su columna.
- **Zona horaria en el celular:** el selector cortaba los nombres largos; Perfil muestra el nombre completo debajo.
- **Hábitos:** los días sin marcar llevan borde, para que se vean en modo oscuro.

**Pendientes funcionales**

- **Grupos, moneda saldada:** el detalle trae `currenciesWithEntries`; una moneda con movimientos se muestra aunque esté en cero ("Están al día."). El campo es opcional en el contrato para un client nuevo contra un server anterior.
- **Avisos viejos:** con menos de 10 minutos de atraso el formulario sigue diciendo que llega; de 10 a 15 dice que puede no llegar (el tick corre cada 5 minutos y puede caer fuera de la ventana); con 15 o más, que no llega. El server no cambia.
- **Google:** solo los choques de `email` y `googleId` se responden como rechazo; cualquier otra violación de unicidad sigue de largo como error.
- **Banner de la demo (visto en producción):** con el reloj del visitante atrasado decía "se borra en 25 horas"; las horas que muestra ahora tienen como tope la duración de la demo (24).

**Landing**

- **Primera pantalla:** la hoja pera con "Probar sin registrarte" como acción principal (en tinta, a lo grande), "Crear cuenta" e "Iniciar sesión", y al lado una captura del inicio.
- **"Así se usa":** 5 pasos con captura y texto corto: gastos, hábitos, recordatorios con aviso, Grupos (aclarando que la demo no lo incluye) y las calculadoras.
- Después, **"Cómo empezar"** (3 pasos, con la instalación en el celular), **"Quién ve tus datos"** y un llamado final que repite la demo y las cuentas.
- **"Cada cuenta ve solo sus propios datos."** dejó de ser exacta con Grupos: ahora se dice qué ve solo la cuenta y qué comparten los miembros de un grupo.
- **Los avisos se anuncian:** la landing dice que los recordatorios avisan y que hay que activarlos en cada dispositivo. `spec.md` §5 decía que no los anunciaba; se corrigió.
- **Capturas:** reales, en WebP, claro y oscuro, en 1x y 2x. Las genera `pnpm landing:captures` (sin dependencias nuevas) y se versionan; se baja solo la del tema actual y quedan **fuera del precache** de la PWA.

**Logs sin valores privados**

- **Causa:** la verificación independiente del cambio de Google (`d55fdef`) dio el comportamiento por cumplido y encontró un bloqueante anterior a la sesión: el manejador de errores logueaba los `params` del SQL y el `detail` de los errores de la base, donde pueden ir emails, hashes y otros valores.
- **Regla:** los errores inesperados se loguean con `logError` (`server/src/core/errors/log-error.ts`): una línea JSON con el evento, el nombre, el código, la restricción, la tabla, el SQL con placeholders y el stack. Sin `params` ni `detail` y sin el mensaje de los errores de la base; en los demás mensajes se ocultan emails, claves, tokens, firmas y credenciales en URL.
- **Alcance:** manejador de errores y pool de la base (`cc3ced0`), y fallas de cotización y de foto de perfil (`55e8e60`).

### Cambios de requerimiento que obligan a cambiar tests

**a) "Hábitos de hoy" y "Recordatorios de hoy" son una sola sección, "Hoy".** Cambian los nombres de región en `client/src/features/hub/__tests__/` (`hub`, `hub-reminders` y `habit-errors`) y en `e2e/` (`hub`, `demo`, `load-errors`, `reminders` y `reminder-categories`). En `client/src/features/reminders/__tests__/reminder-categories.test.tsx`, el test `el Resumen muestra color y nombre en "Recordatorios de hoy"` pasa a llamarse `el Resumen muestra color y nombre en "Hoy"` y la región `Recordatorios de hoy` pasa a `Hoy`; nada más cambia en ese archivo.

**b) Los vencidos se ven en Hoy y cuentan.** Antes solo se contaban con un link; ahora se listan arriba con su check y entran en "N de M hechos". Se mantiene el link "N vencido(s)" a Recordatorios. En `hub-reminders.test.tsx` "Pagar patente" pasa a verse y el contador pasa de "1 de 1" a "1 de 2 hechos".

**c) Errores y estado vacío de la lista única.** "No se pudieron cargar." pasa a decir qué falló ("No se pudieron cargar los hábitos." o "…los recordatorios."). "Todavía no tenés hábitos." y "Todavía no tenés recordatorios." pasan a "Hoy no tenés nada anotado. Lo que sumes aparece acá.", con los mismos links para crear. En `load-errors.spec.ts` los dos "Reintentar" quedan dentro de "Hoy".

**d) El Resumen pide la lista de grupos.** El mock compartido (`client/src/test/api-mock.ts`) responde `GET /groups` sin mock propio con ningún grupo, como ya hacía con las categorías y los dispositivos.

**e) `role="status"` de toda la página en `e2e/report.spec.ts`.** Como en la Sesión 16 (e) con `profile.spec.ts`: "cambiar la moneda base…" buscaba `role="status"` en toda la página y puede haber más de uno; ahora lo busca dentro de la sección "Cuenta". El texto esperado no cambia.

**f) El "+" escondido no se mide en el contraste.** Desde `168a65c` el botón flotante se vuelve invisible (opacidad 0) y deja de recibir toques mientras un control de la página queda debajo (`data-covering`), así que `e2e/contrast.ts` lo medía como ícono sin contraste ("1.00 < 3") en el calendario, Hábitos y las categorías. Se saltea **solo** lo que está dentro de `[data-covering]`; el resto se sigue midiendo igual. Para que el "+" no quede sin medir, `dark-mode.spec.ts` comprueba que en el Resumen está a la vista en el celular, donde se mide en los dos temas.

**g) Un aviso de hace 10 a 15 minutos ya no se promete.** En `client/src/features/reminders/__tests__/alert-preview.test.tsx`, el test `dentro de los últimos 15 minutos todavía llega` pasa a llamarse `con menos de 10 minutos de atraso todavía llega` y su hora pasa de `16:01` a `16:06`; nada más cambia en ese test.

**h) La landing muestra la app** (maqueta aprobada `design/landing/01-filas.html`). Las tarjetas por módulo pasan a ser los 5 pasos de "Así se usa", "Usala en el celular" queda dentro de "Cómo empezar", "Tus datos son tuyos" pasa a "Quién ve tus datos" y hay un segundo "Probar sin registrarte" en el llamado final.

- `client/src/app/__tests__/landing.test.tsx`, `describe cada módulo, la instalación y las garantías`: los `h3` `Gastos`, `Hábitos`, `Recordatorios`, `Dividir gastos` y `Cómo pagar` pasan a `Anotá tus gastos`, `Marcá tus hábitos`, `Recordatorios que te avisan`, `Compartí gastos en Grupos` y `Hacé las cuentas antes de pagar`; los `h2` `Usala en el celular` y `Tus datos son tuyos` pasan a `Cómo empezar` y `Quién ve tus datos`.
- `e2e/landing.spec.ts`: los mismos cinco `h3`.
- El botón de demo se busca dentro de la región `Inicio`, porque en `/` ahora hay dos: en `client/src/app/__tests__/demo.test.tsx` (`en / crea la cuenta demo…` y `queda deshabilitado mientras el pedido está en curso`) y en `e2e/` (`demo` y `hub`). Lo que se comprueba no cambia.

### Qué se hizo

| Commit (2026-12-23) | Qué cambió |
| :--- | :--- |
| `81eab19` docs | Snapshot del sistema de diseño y maquetas del inicio y la landing (`design/`). |
| `168a65c` fix(client) | El "+" flotante no tapa controles, nombre completo de la zona horaria y días de hábitos visibles. Resuelve esos tres pendientes. |
| `d55fdef` fix(auth) | Google solo trata como rechazo los choques de `email` y `googleId`. Resuelve ese pendiente. |
| `0711d4b` fix(client) | Monedas saldadas a la vista en Grupos y aviso de 10 a 15 minutos. Resuelve esos dos pendientes. |
| `5893459` feat(client) | El inicio ordenado alrededor de "Hoy"; incluye el `role="status"` de `report.spec.ts` (pendiente resuelto). |
| `cc3ced0` fix(server) | Sin valores privados en los logs de errores. |
| `55e8e60` fix(server) | Lo mismo en las fallas de cotización y de foto de perfil. |
| `34fabee` feat(client) | La landing muestra la app, ahora con Grupos (pendiente resuelto), y `pnpm landing:captures`. |
| `19225c4` docs | Documentación del inicio nuevo, el recorrido de la landing y los arreglos de pendientes. |
| `829e43c` fix(server) | Las cinco notas de la review de logs: se ocultan los valores privados en todo mensaje logueado. |

### Verificación y review nativa

- **Verificación independiente** de `d55fdef`: comportamiento cumplido; el hallazgo de los logs quedó corregido (`cc3ced0` y `55e8e60`).
- **Review nativa:** `review-39e3fcba0cc6a9ab`, **aprobada**, sobre el cambio de logs (sus cinco notas se resolvieron en `829e43c`), y `review-78bd31b692091988`, **aprobada sin hallazgos**, sobre el ingreso con Google (`d55fdef`). El resto de la sesión no tiene review nativa.
- **Gate final** (sobre `829e43c`): shared 324, client 540 y server 819 (1.683 tests unitarios y de integración) y E2E 216 en 5,6 minutos; en total, 11 min 29 s. `pnpm audit` sin vulnerabilidades conocidas. El total de client incluye 5 tests del banner de la demo, agregados después de ese gate.

### Publicación

Publicado el 2026-12-24. CI en verde en 18 min 15 s (corrida `51535429294`). `production` en `829e43c`, y `main` quedó igualada con el commit de documentación del cierre. Sin migraciones ni variables de entorno nuevas. Deploy de Vercel en *Ready*; health `ok` con la base arriba.

Comprobado en producción como visitante, en WebKit (perfil de iPhone 14) y en Chromium a 1440 px:

- La landing está completa, sin imágenes rotas ni scroll horizontal.
- "Probar sin registrarte" abre el inicio nuevo, con "Hoy".
- Tachar un ítem funciona.
- En ese recorrido (landing, demo, inicio) la consola no mostró errores de CSP; solo el `401` esperado de la renovación de sesión.

Ahí no se comprobaron el login con Google, la subida de la foto de perfil ni teléfonos reales.

---

## Sesión 16 — avisos que llegan, tests con iPhone y push, revisión automatizada y dependencias

### Resumen

La sesión (2026-12-22) tuvo cuatro frentes: actualizar las dependencias, arreglar los avisos de recordatorios, cubrir los avisos de punta a punta y sumar un iPhone emulado a los tests, y automatizar la revisión en dispositivos (con sus arreglos de pantalla y una pasada visual). Todo está publicado; no hay migraciones ni variables de entorno nuevas.

El pedido de los avisos: "No me llegaba la notificación cuando le digo que lo recuerdo un ratito antes." Eran dos cosas: un teléfono dormido perdía el aviso, y no se veía a qué dispositivos iba a llegar. El aviso ahora sale urgente y espera al teléfono; además el estado de "este dispositivo" lo confirma el server para la cuenta actual, Perfil lista y quita los dispositivos de la cuenta, y el formulario del recordatorio dice cuándo y en cuántos dispositivos va a avisar (CU-16, CU-17 y CU-18). Sin migración.

### Causas encontradas

1. **El envío no esperaba al teléfono** (reproducido en producción con un emulador de Android 17). Todo salía con `TTL` de 60 s y sin urgencia: si el teléfono estaba en reposo (Doze) o sin conexión un momento, el servicio push lo aceptaba y después lo descartaba. Un aviso de "5 min antes" fue aceptado por FCM (`201`) a las 17:40:01 y nunca apareció; la prueba, con la pantalla prendida, sí llegaba.
2. **Cuenta y dispositivo no coincidían** (producción, solo lectura). El tick corría cada 5 minutos y los avisos salían a tiempo. La cuenta con los recordatorios tenía **una** sola suscripción (Chrome en la PC); el teléfono estaba suscripto en **otra** cuenta. La app mostraba "activas en este dispositivo" mirando solo la suscripción del navegador, sin preguntar de qué cuenta era.

Además, un aviso cuyo momento ya había pasado al guardar no se informaba en ningún lado.

### Decisiones

- **Entrega elegida por cada envío,** todos con `Urgency: high`: los recordatorios viven **6 horas** (tarde todavía sirve: el cuerpo lleva la hora); los empujoncitos, hasta que termina el día local del usuario; la prueba sigue en 60 s.
- **`tag` estable por aviso** (hash de las claves de entrega en los recordatorios; `expenses-nudge` y `habits-nudge`): un reenvío reemplaza al anterior en vez de duplicarlo, con `renotify` para que un aviso nuevo suene. Un mensaje sin `tag` se muestra como antes. Los títulos y textos no cambian.
- Un aviso que ya venció sin mostrarse no se recupera.
- **"Activo" lo confirma el server.** Hace falta permiso, suscripción del navegador hecha con la clave VAPID actual y que esa suscripción figure en la cuenta. Si no, se explica y se ofrece activarla: nunca se mueve de cuenta sola. Sin red el estado es "desconocido" con "Reintentar". Se vuelve a comprobar al volver a la app.
- **El navegador reconoce la suya por un hash** (SHA-256 del `endpoint`) que viene en la lista de la cuenta. La API sigue sin devolver `endpoint`, claves ni user agent, y nunca dice que una suscripción es de otro.
- **Si falla activar, solo se deshace una suscripción creada en ese intento**: una que ya existía puede ser la que está usando otra cuenta.
- **Regla compartida:** la ventana de 15 minutos y el momento de cada aviso viven en `shared` (`upcomingReminderAlert`), y las usan el server y el formulario. El server no cambia de comportamiento: un aviso de hace menos de 15 minutos todavía sale.
- **Sesión vencida:** no se cancela nada. El server ya no puede autenticar el borrado, y cancelar en el navegador dejaría sin avisos en silencio a quien vuelve a entrar; lo cubre el estado al abrir Perfil.
- **`pushsubscriptionchange` no se maneja en el service worker:** para registrar el `endpoint` nuevo haría falta el access token, que vive en la memoria de la app, o rotar la cookie de refresh desde el worker (arriesga cerrar la sesión). Lo cubre el estado al abrir Perfil.

### Cambios de requerimiento que obligan a cambiar tests

**a) Una suscripción en el navegador ya no alcanza para mostrar "activas".** En `client/src/features/profile/notifications/__tests__/NotificationsSection.test.tsx` cambian solo los mocks de `/notifications/subscriptions`: el `GET` responde la lista de dispositivos de la cuenta (antes no existía, y el mock del `POST` o del `DELETE` respondía cualquier método). Las comprobaciones no cambian.

**b) El mensaje de cada aviso programado lleva `tag`.** En `server/src/modules/notifications/__tests__/alerts.test.ts`, las comparaciones del mensaje completo (recordatorio, agrupado, gastos y hábitos) suman `tag`; título, cuerpo y url no cambian.

**c) Perfil y el formulario de recordatorios consultan los dispositivos y las preferencias.** El mock compartido (`client/src/test/api-mock.ts`) responde esos dos `GET` sin mock propio con "ningún dispositivo" y las preferencias por defecto, como ya hacía con las categorías.

**d) E2E con un tercer navegador, WebKit con perfil de iPhone** (pedido: probar iPhone y Android en la PC). Tres specs cambian porque el requerimiento pasa a incluir un navegador que se comporta distinto:

- `e2e/profile.spec.ts`: en `iphone`, "notificaciones: Perfil muestra la sección…" espera la explicación de cómo instalar la app y ningún botón (CU-17 en un iPhone sin instalar); en los demás sigue esperando el botón.
- `e2e/splits.spec.ts`: Playwright no puede leer el portapapeles en WebKit; ahí solo se comprueba "Copiado". En Chromium se sigue comparando el texto copiado.
- `e2e/demo.spec.ts`: cada proyecto crea dos demos y el límite es de 5 por hora e IP, así que `iphone` pide las suyas desde otra IP (`x-forwarded-for`).

**e) Espera acotada en Perfil.** En `e2e/profile.spec.ts`, "guarda preferencias…" buscaba `role="status"` en toda la página y a veces encontraba dos; ahora lo busca dentro de la sección "Cuenta". El texto esperado no cambia.

### Qué quedó automatizado

Los bloques B a J de la revisión en dispositivos, salvo lo que necesita un teléfono real, un mail real o la cuenta de producción (lista corta en [`pendientes.md`](./pendientes.md)).

- **E2E nuevos:** contraste claro y oscuro con la paleta completa (`dark-mode.spec.ts`, `contrast.ts`), "Reintentar" (`load-errors.spec.ts`), cerrar sesión con avisos, avisos en la demo y aviso de versión nueva contra el build (`push/session.spec.ts`; resuelve el tapón "Aviso de versión nueva sin test en navegador real").
- **E2E ampliados:** ojo de contraseña y cambio de cuenta sin recargar, menú móvil, "Más opciones", zona horaria y vista previa del tema, calendario, categorías, datos de la demo, link vencido de contraseña, y en Grupos copiar, compartir, sacar a un miembro y link cancelado. En ellos solo se suman comprobaciones; los pasos para registrar y pedir a la API pasan a `e2e/helpers.ts`.
- **Pasada visual:** `pnpm e2e:visual`, fuera de `pnpm e2e` y del gate.
- **Sigue a mano:** login con Google (no hay un atajo de E2E y no se agregó uno), entrega real de las notificaciones, app instalada en iPhone, menú de compartir del sistema, foto en Cloudinary y mails reales.

### Defectos encontrados por la automatización y corregidos

| Defecto | Corrección |
| :--- | :--- |
| Con el menú del celular abierto, el fondo se podía scrollear: `html` tiene `overflow-x: clip`, así que el `overflow: hidden` de `body` no llegaba a la ventana. | El bloqueo va en `html`. |
| Un check de recordatorio sin marcar casi no se veía, sobre todo en oscuro. | Borde `ink-muted` al 70 %, como los campos. |
| En 390 px, "Do" quedaba solo en otra línea al elegir días. | Menos separación en el celular. |
| En 390 px, "Suscripciones" se cortaba en "Gastos por categoría". | El monto reserva menos ancho en el celular. |
| "Se repite todos los meses" medía 20 px de alto y cada día de la matriz de hábitos 43 px de ancho. | Los dos llegan a 44 px. |
| En un iPhone instalado, "Cerrar sesión" podía quedar bajo la barra de inicio (visto en el código; no se puede emular). | El pie del menú respeta `safe-area-inset-bottom`. |

### Dependencias

- Actualizadas en `19c9b2d` (entre ellas Playwright, Vite, React Router, TanStack Query, ESLint y jsdom) y `pnpm` pasa a 12.30.1.
- `pnpm audit`: de 4 moderadas a 0, con dos `overrides` acotados en `pnpm-workspace.yaml` (`@esbuild-kit/core-utils>esbuild` y `workbox-build>glob`). Cada uno se quita cuando su paquete padre deje de necesitarlo.
- **Quedaron atrás:** TypeScript 7 (`typescript-eslint` exige una versión menor que 6.1) y `vite` 8.4.5, `lucide-react` 1.95.0 y `typescript-eslint` 8.77.0, publicadas hacía menos de 3 días.
- **Node:** la versión local, 26.15.0, es la última de seguridad. Existe la 26.15.1, que no es de seguridad.

### Cómo se probó en el emulador

Envíos reales por FCM a un **emulador** de Android 17 (no un teléfono físico).

| Configuración | Resultado |
| :--- | :--- |
| Anterior (`TTL` de 60 s, sin urgencia) | Se perdieron 2 de 2 (en reposo y en modo avión). |
| Nueva | Llegaron 11 de 12: en reposo 1/1, modo avión 6/6 en rondas repetidas, con conexión 3/3 y uno demorado por el corte que se mostró después. |

El que falta llegó a Chrome al reconectar y no se mostró. No se reprodujo en 9 intentos más; la causa no se conoce (quedó en [`pendientes.md`](./pendientes.md)).

### Qué se hizo

| Commit | Qué cambió |
| :--- | :--- |
| `19c9b2d` build | Dependencias actualizadas y `pnpm audit` sin hallazgos. |
| `6339231` fix(server) | Avisos que esperan a un teléfono dormido, estado "activo" confirmado por el server, lista de dispositivos y "cuándo te avisamos" en el formulario. |
| `52f8974` test(e2e) | Avisos del tick a la notificación (proyecto `push`), proyecto `iphone` (WebKit) y el CI instala `webkit`. |
| `c13d9a4` test(e2e) | Bloques de la revisión en dispositivos automatizados, arreglos de pantalla y pasada visual (`pnpm e2e:visual`). |

### Verificación y review nativa

- **Gate final:** shared 321, client 498 y server 780 (1.599 tests unitarios y de integración) y E2E 194 (`desktop`, `mobile`, `iphone` y `push`) en 5,3 minutos; en total, unos 11 minutos.
- **Verificación independiente** de `6339231` y `52f8974`: sin bloqueantes; 100.800 combinaciones de la vista previa del formulario contra la regla del server, sin diferencias.
- **Review nativa: sin veredicto.** En `review-baea116606d69cf2` (avisos) y, en la Sesión 15, en `review-ffcb23982bf771fb` (auth), el revisor `antigravity/gemini-helium-acp` no dio una primera respuesta en 120 s. La Sesión 15 además dejó la mayoría de sus commits sin review nativa: solo se aprobó la API de Grupos.

### Herramientas

Context7 quedó configurado a nivel de usuario (`~/.gentle-shell/agent/mcp.json`); está disponible al abrir una sesión nueva. También sirve la CLI: `npx ctx7@latest`.

### Publicación

Publicado el 2026-12-22. CI en verde en 16 min 26 s (corrida `51193776969`), la primera con WebKit en Linux. `production` en `b925117` (el commit de documentación del cierre), y `main` quedó igualada. Sin migraciones. Deploy de Vercel en *Ready*; health `ok` con la base arriba.

Comprobado en producción en el emulador de Android 17, con una cuenta demo:

- Apareció "Hay una versión nueva" y **Recargar** funcionó.
- Perfil listó "Chrome en Android" como "Este dispositivo".
- Un recordatorio a las 20:34 con Aviso "5 min antes" lo envió el tick de las 20:30 con el teléfono en reposo profundo (Doze). A las 20:33, todavía dormido, no se había mostrado; se mostró a las 20:33:49, apenas se despertó.

O sea que un aviso puede esperar hasta que el teléfono se despierte. Fue con Doze forzado en un emulador: un teléfono real puede mostrarlo antes.

---

## Sesión 15 — grupos de gastos compartidos

### Resumen

Módulo nuevo "Grupos" (CU-22): gastos compartidos entre usuarios de la app, con saldos por moneda y quién le paga a quién. Migración `0013`. En la misma sesión se resuelven los pendientes que puede resolver el asistente.

### Decisiones

- **Tuyas:**
  - Invitación por **link para compartir**.
  - Permisos, en tus palabras: "El administrador puede editar y eliminar gastos del grupo, de todos los usuarios, pero un usuario cualquiera que no sea administrador puede eliminar sus propios gastos, no eliminarlos sino modificarlos."
  - `ARS` y `USD` con saldos separados.
  - Sin conexión con el módulo Gastos, por ahora.
- **Del asistente:**
  - Clave `groups`, nombre "Grupos", ruta `/groups`, separado de la calculadora "Dividir gastos", que no cambia.
  - Crea cualquier usuario verificado que no sea demo y es el único admin; dos personas es el caso "individual". El admin renombra y elimina; eliminar borra todo para todos, con aviso si hay saldos.
  - El link vence a los 7 días, uno nuevo invalida el anterior y se puede cancelar; solo se guarda el hash. El token va en el fragmento (`/groups/join#<token>`) y llega a la API en el body. Inválido, vencido o cancelado dan el mismo error. La invitación sobrevive login, registro, Google y la verificación de email en otra pestaña.
  - Gasto: cualquier miembro (todos marcados por defecto en el formulario; la API exige la lista). Partes iguales en centavos, los sobrantes por orden de `memberId`, y se guardan.
  - Quienes salieron: al crear un gasto o un pago, pagador, participantes y partes del pago tienen que ser miembros activos; al editar, activos **o ya parte de ese mismo movimiento**. En los dos casos decide la regla de que nadie que salió quede con saldo (`409`).
  - El admin edita y elimina cualquier gasto o pago; el resto edita solo los que anotó y no elimina. Un no admin solo registra pagos en los que participa.
  - Saldos por moneda que suman cero y lista simplificada de pagos, reutilizando el algoritmo de CU-14.
  - Salir o sacar a alguien exige saldo cero; el admin no sale. La historia conserva a quienes salieron, volver a unirse reactiva la membresía y nada puede dejarles saldo (`409`).
  - Quien no es miembro recibe `404`; entre miembros solo se ven nombre y foto. Es la excepción al aislamiento por `user_id`.
  - Las cuentas demo no usan Grupos (`rejectDemo`).
  - Toda modificación bloquea primero la fila del grupo dentro de una transacción.
  - Hasta 50 miembros activos; rate limit por usuario al ver y aceptar invitaciones.
- **Supuesto (no pedido):** quedan afuera el reparto desigual, traspasar la administración y los avisos push de la actividad del grupo; van a "Futuro" como ideas.

### Cambios de requerimiento que obligan a cambiar tests

**a) El desglose de tarjeta suma exactamente el total** (pendiente resuelto; autorizado). Cada línea se redondeaba por separado y la suma podía diferir en 0,01. Ahora el último impuesto presente es el total menos lo demás. En `shared/src/__tests__/card-rate.test.ts`, Ganancias de USD 0,02 pagando en pesos pasa de `'9.94'` a `'9.95'`, con el nombre y el comentario de ese test.

**b) Un aviso que ningún dispositivo aceptó por una falla pasajera se reintenta dentro de su ventana** (CU-18). Antes se enviaba a lo sumo una vez. Cambia `server/src/modules/notifications/__tests__/alerts.test.ts`, "fallo total (500) registra delivery y no reintenta". Contrapartida aceptada: un envío que dio timeout pero sí llegó puede repetirse; es peor perder un recordatorio.

**c) `notifications.job_failed` incluye el tipo de error** (`error`, nunca el mensaje). Cambian los logs esperados en `server/src/modules/notifications/__tests__/notifications.test.ts` y `server/src/modules/auth/__tests__/cleanup.test.ts`.

**d) `MODULE_KEYS` suma `groups`.** La lista de módulos pasa de 5 a 6, así que cambian solo los valores esperados de estos tests (se agrega `groups`; no se relaja ninguna comprobación):

- `shared/src/__tests__/api.test.ts`: la lista de `MODULE_KEYS`.
- `server/src/modules/users/__tests__/users.test.ts`: las dos listas completas de módulos.
- `server/src/modules/auth/__tests__/register.test.ts`: los módulos sembrados al registrarse.
- `server/src/modules/auth/__tests__/google.test.ts` y `demo.test.ts`: la cantidad de módulos (5 → 6).
- `client`: `meOk` (`client/src/test/api-mock.ts`) suma `groups`; los tests que apagan "todos" los módulos a mano (`hub.test.tsx`, `hub-reminders.test.tsx`, `reminders/__tests__/category-fixtures.ts`) también tienen que apagarlo si el Resumen lo muestra.
- E2E: los locators que choquen con "Grupos" usan `exact: true`.

**e) El badge de las notificaciones es monocromo** (`CLI-025`, pendiente resuelto; autorizado). Android usa solo la transparencia del badge, así que el ícono de la app se veía como un cuadrado lleno. Pasa a `/icons/badge-96.png`, blanco sobre transparente; el ícono grande no cambia. En `client/src/app/pwa/__tests__/push-sw.test.ts` cambia solo el `badge` esperado.

**f) El registro responde "ya existe una cuenta con ese email" solo cuando choca el email** (pendiente resuelto; aprobado). `registerUser` convertía cualquier violación de unicidad, también un choque del seeding, en ese `409`. Ahora solo la de `users_email_unique`; el resto se propaga (`500`). En `server/src/modules/auth/__tests__/register.test.ts`, "si falla el seeding no queda ningún usuario creado" deja de esperar `ConflictError` y pasa a esperar la violación de unicidad sin traducir; las comprobaciones de que no queda nada no cambian.

### Qué se hizo

| Commit | Qué cambió y qué pendientes resuelve |
| :--- | :--- |
| `183b969` fix(shared) | El desglose de tarjeta suma exactamente el total. |
| `5e1ed65` feat(shared) | CU-22 en el spec y la lógica de dinero de Grupos. |
| `96b7e6e` ci | Actions del workflow en versiones con Node 24. |
| `6948995` fix(db) | Segundos en el nombre del respaldo y timeouts en `migrate-prod.mjs` (`SRV-022`). |
| `45e80c9` fix(client) | `CLI-020`, `021`, `022`, `024`, `025`, `026` e `IMP-040`; mensaje propio al llegar al tope de dispositivos; sin parpadeo mientras cargan los módulos; en la Semana del celular, el detalle del día tocado queda a la vista. |
| `1684312` fix(server) | Un aviso que ningún dispositivo aceptó se reintenta; cambiar la hora vuelve a avisar; `job_failed` incluye el tipo de error. |
| `fa6e563` fix(server) | Fechas de hábitos validadas, repositorios filtran por dueño, cotización manual en moneda base → `400`, venta de DolarApi sin redondeos, borrados concurrentes (`SRV-018`, `SRV-019`), imports duplicados y reporte en su controller. |
| `ee8e054` fix(auth) | Candado corto en el alta demo, el `503` del tope no gasta intento, purga de demos de a 100, errores del parser como `4xx`, `headersSent`, `/__echo` y el test de conexión. |
| `fa19067` fix(auth) | El registro dice "ya existe una cuenta" solo cuando choca el email. |
| `2d23c7f` fix(habits) | Los días que no le tocan al hábito quedan deshabilitados. |
| `3decb7f` feat(client) | Pantallas de Grupos e invitación. |
| `436edb2` feat(db) | Migración `0013_expense_groups`. |
| `bc150a0` feat(server) | API de Grupos. |
| `ef975a5` feat(db) | Migración `0014`: `CHECK` en las columnas tipo enum (pendiente resuelto). Es el commit "feat(db): check enum-like columns in the database". |
| Cierre de la sesión | E2E de Grupos con dos y tres usuarios, tests del server con `groups` en la lista de módulos y documentación. |

- **Select de moneda de Gastos:** en 390 y 1440 px se cortaban "ARS" y "USD" (se leía "USI"), comprobado en Chromium. La columna pasa de `6rem` a `7rem`, como en Grupos.
- **Elecciones del server en Grupos** (quedaron en el spec): sacar a quien ya salió es un `204` sin cambios y sacar al admin un `409`; los saldos incluyen a quienes salieron en `0.00`; un pedido de invitación mal formado es `400 INVALID_TOKEN`; 30 intentos cada 15 minutos por usuario; "Mis grupos" va del más viejo al más nuevo.
- **Pendientes que ya estaban resueltos:** `expirationSeconds` y `CLI-031`.
- **Aceptados, con su motivo, en la tabla de deuda de [`pendientes.md`](./pendientes.md):** `403` de `forgot-password` en la demo, purga de `rate_limits` en el tick, HSTS, `DELETE` `200`/`204`, destildar sin validar la fecha, cuenta regresiva de 60 s y empujoncito cerca de la medianoche.
- `pendientes.md` se reordenó: la primera sección es "Solo para vos".

### Verificación

Gate completo, observado **antes** del seguimiento de la review (abajo): shared 312, client 471, server 758, E2E 105 (Desktop y Mobile). El E2E de Grupos no encontró errores del producto. La verificación independiente terminó sin bloqueantes.

Review nativa de la API de Grupos `review-edf5c261de17eb37`: aprobada, con cinco hallazgos que no bloquean. Seguimiento:

1. Un cursor con año `0000` respondía `500` (Postgres lo rechaza); ahora es `400 VALIDATION_ERROR`.
2. Un test de concurrencia que fallara a mitad dejaba tomado el candado y arrastraba a los siguientes; ahora un `afterEach` lo suelta y espera los pedidos pendientes. Ninguna comprobación cambia.
3. La comprobación de saldos de quienes salieron corre una sola vez y sigue siendo la norma; solo la saltean, a propósito, las mutaciones que no pueden romperla (renombrar, eliminar, crear, cancelar y aceptar invitaciones). Los mensajes no cambian.
4. "Mis grupos" suma en SQL solo las membresías de quien pregunta, con el mismo resultado.
5. Saldos oculta una moneda en cero hasta que una página cargada la incluye. **Se deja:** mostrarla como saldada exige que la API diga qué monedas tienen movimientos (cambio de contrato). Quedó en [`pendientes.md`](./pendientes.md).

Después del seguimiento: server `groups` 34 tests, client `groups` 62, `pnpm typecheck` y `pnpm lint` sin errores.

### Publicación

Publicado el 2026-12-22. `develop` y `production` en `bef84d1`, y `main` quedó igualada. CI en verde con las versiones nuevas de las actions (corrida `51140474405`). La comprobación previa en producción para la `0014` dio 0 filas que no cumplieran en las 12 columnas. `pnpm db:migrate:prod` creó el respaldo `backup-pre-migrate-20261222-155958` y aplicó la `0013` y la `0014` (de 13 a 15 migraciones). Deploy de Vercel en *Ready*; health `ok` con la base arriba; `/groups` responde `200` y `/api/v1/groups`, sin sesión, `401`.

---

## Sesión 14 — categorías de recordatorios

### Resumen

Cada recordatorio puede tener una categoría con nombre y color, y el calendario muestra sus puntos de ese color (CU-21). Migración `0012`.

### Decisiones

- **Tuyas:** categorías en lugar de un color suelto o derivado del nombre; empiezan Salud, Trabajo, Casa, Pagos y Personal; sin filtro por categoría por ahora. La revisión en dispositivos sigue abierta: vas usando la app sin una prueba formal.
- **Del asistente:**
  - Separadas de las de Gastos, con la misma paleta de 12 colores (ya verificada en claro y oscuro).
  - Eliminar una categoría la borra de verdad y deja sus recordatorios sin categoría. En Gastos se archiva porque el historial de dinero la necesita; acá no hace falta.
  - La migración también carga las 5 iniciales a los usuarios existentes: si no, solo las tendrían las cuentas nuevas.
- **Cambio de requerimiento en el mock del client:** Recordatorios y el Resumen ahora piden `GET /reminders/categories`. `mockApi` (`client/src/test/api-mock.ts`) responde esa ruta con una lista vacía si el test no la define; los tests existentes no cambian.

### Qué se hizo

| Commit | Qué cambió |
| :--- | :--- |
| `bb3928e` fix(auth) | Dos primeros ingresos simultáneos con la misma cuenta de Google entran los dos; antes uno podía recibir `401`. Apareció al correr la suite con las categorías nuevas; la carrera ya existía. Otra cuenta de Google sigue rechazada. |
| `de3ebb3` feat(reminders) | Migración `0012`, CRUD de categorías, `categoryId` en los recordatorios y las 5 iniciales en registro, Google y demo. |
| `7a03131` feat(client) | Campo "Categoría", color y nombre en Lista, detalle y Resumen, puntos de color en el calendario y la pantalla `/reminders/categories`. |
| `eb957f6` fix(client) | En 390 px el título del alta rápida medía 63 px (desde la Sesión 12, ya publicado). Ahora el título y "Agregar" van en la primera línea y "Más opciones" abajo. |
| `57213ea` fix(reminders) | Una categoría eliminada mientras se guarda un recordatorio responde `400` y no `500`; editar sin tocar la categoría ya no la reenvía. Incluye un test que fuerza la carrera del ingreso con Google. |

Review nativa `review-c3e28619ddc02c91` (riesgo y confiabilidad, sobre la migración, la API y el arreglo de Google): aprobada, con 2 hallazgos que no bloquean, resueltos en el último commit. El client dio riesgo medio y no pidió review. Revisión visual en 1440 y 390 px, en claro y oscuro. Gate: shared 284, client 374, server 646, E2E 101. Publicado: Neon con la `0012` (respaldo `backup-pre-migrate-20261221-2145`), `production` y `main`.

---

## Sesión 13 — fase 4: calendario de recordatorios

### Resumen

Vista de calendario (mes y semana) sobre los recordatorios que ya existen (CU-20). Sin migración.

### Decisiones

- **Tuyas:** muestra solo recordatorios (sin hábitos ni gastos por ahora); va dentro de Recordatorios con un selector Lista / Calendario; tiene vista de mes y de semana. La revisión en dispositivos de las sesiones 10 a 12 queda pospuesta en [`pendientes.md`](./pendientes.md).
- **Del asistente:**
  - `GET /reminders` acepta `from` y `to` opcionales: `completions` solo cubría 60 días hacia cada lado, y un mes más viejo mostraría como pendiente algo que sí se tachó.
  - La semana es una agenda de 7 días con las horas escritas, no una grilla por horas: un recordatorio tiene hora pero no duración.
  - La vista y la fecha viven en la URL; no se guarda ninguna preferencia.
  - Sin librería de calendario: la grilla son fechas y `shared` ya tiene la recurrencia.

### Qué se hizo

| Commit | Qué cambió |
| :--- | :--- |
| `14c4851` feat(server) | `monthGrid`, `weekOf` y `groupOccurrencesByDay` en `shared`; `GET /reminders?from&to` con las marcas del rango (hasta 62 días). |
| `4298d5c` feat(client) | Selector Lista / Calendario, vistas Mes y Semana, detalle del día, estado en la URL y E2E. La fila de un recordatorio pasa a `ReminderRow`, que usan las dos vistas. |

Corregido al revisar el código, con sus tests: una recarga fallida ya no borra un alta a medio escribir, y los checks de las rutinas quedan deshabilitados mientras llega el rango nuevo (las marcas en pantalla son del anterior).

Gate: shared 277, client 347, server 610, E2E 98. Revisión visual en 1440 y 390 px, en claro y oscuro. Riesgo medio según el chequeo nativo: no pidió review. Publicado en `production` y `main`, sin migración.

---

## Sesión 12 — auditoría integral, convivencia Antigravity/Impeccable y pulido

### Resumen

Auditoría integral de seguridad, bugs, tests y revisión UI/UX **Impeccable v4.13.16** sobre `develop` (Fase 1), seguida de la ejecución aprobada de todos los bloques de Fase 2 (`A`, `B`, `C`, `D1`, `D2`, `E1`, `E2` incluyendo `UI-E2-06`, `E3` `UI-E3-01`..`05`, `F1` y `SEC-05` cleanup en logout). Se estableció convivencia multi-herramienta (Claude Code / Gentle Shell + Antigravity) preservando `.claude/skills/` y `CLAUDE.md` intactos.

### Decisiones

- **Tuyas (aprobación completa de Fase 2):**
  - **Bloque A (tooling e higiene):** crear `AGENTS.md` como puente hacia `CLAUDE.md`, ignorar `.agents/**` y `odd/**` en `eslint.config.js`, sincronizar docs menores (`CLAUDE.md`, `Documents/README.md`) y depurar el ítem ya resuelto de `Documents/pendientes.md`.
  - **Bloque B y `SEC-05`:** implementar las 7 correcciones de seguridad y bugs de prioridad alta (`SEC-01` limpieza de caché React Query en `onSessionExpired`/`start()`, `BUG-01` edición de movimientos con categoría archivada, `SEC-02` cabeceras HTTP de seguridad para SPA en Vercel, `SEC-03` eliminar auto-deadlock del pool en `forgot-password`, `SEC-04` tope de dispositivos Web Push y rate limit, `SEC-05` desuscripción Web Push best-effort en `logout()`, `SEC-06` límite de 72 bytes UTF-8 en contraseñas).
  - **Bloque C y D:** corregir los bugs de resiliencia/fechas/DST/UI (`MED-01`..`MED-22`), deuda de integridad y flakes de tests (`D1`) y batería de casos borde (`D2`).
  - **Bloque E (Impeccable UI/UX, preservando identidad Hum):** aprobar quick wins (`E1`), mejoras estructurales/responsive/a11y (`E2`, incluido `UI-E2-06`) y las 5 decisiones de producto/diseño (`E3`: `UI-E3-01` Landing Hero/Grilla, `UI-E3-02` barra compacta móvil en Recordatorios, `UI-E3-03` Perfil en `.card` + detectar zona horaria + preview de tema, `UI-E3-04` pill *"Recomendada"* y copy en Cómo pagar, `UI-E3-05` paleta propia Hum para categorías y hábitos).
  - **Bloque F1 (alineaciones de `spec.md`):**
    1. Corregir `spec.md` (CU-13 y CU-12) para reflejar el patrón seguro: guardar token primero, enviar mail por Resend fuera de la transacción, borrar tokens anteriores al éxito o borrar el nuevo si falla el envío.
    2. Precisar `spec.md` (`POST /auth/refresh`): la cookie `refresh_token` se borra solo ante sesión inválida (`401 UnauthorizedError`), no ante fallos transitorios `500` de DB (`MED-02`).
    3. Documentar tope de dispositivos Web Push (10 por cuenta normal / 2 por cuenta demo, `409 CONFLICT` al excederlo con un endpoint nuevo) y rate limit en `POST /notifications/subscriptions` (`SEC-04`), y límite de 72 bytes UTF-8 en contraseñas (`SEC-06`).
    4. Mover la purga de `rate_limits` vencidos al tick de QStash (`tickJobs`, `F1.3`) eliminando el contador en RAM, y borrar explícitamente `transactions` antes de `users` en `purgeDemoAccountsJob` (`F1.4`).
    5. Actualizar el rango documentado de migraciones (`0000 a 0011`).

### Cambios de requerimiento que autorizan ajustes en tests existentes

Registrados **antes** de modificar ningún test (regla de `CLAUDE.md`):

1. **`UI-E2-06` (A11y `<li>` sin `aria-label`):** se elimina `aria-label` sobre los elementos `<li>` en `HubPage`, `RemindersPage` y `PaymentsPage` porque ocultaba o duplicaba el contenido interno a lectores de pantalla. Autoriza actualizar los selectores de test en `client/src/features/reminders/__tests__/reminders.test.tsx`, `client/src/features/reminders/__tests__/hub-reminders.test.tsx` y `client/src/features/payments/__tests__/payments.test.tsx` que consultaban `getByRole('listitem', { name })`.
2. **`UI-E3-02` (Recordatorios — alta compacta móvil):** el formulario de alta en `RemindersPage` se presenta como barra compacta de una línea (*Título + Agregar + "Más opciones"*) que despliega Fecha, Hora, Aviso, Repetición y Notas al abrirlo para mantener visibles *Vencidos* y *Hoy* en 390px. Autoriza actualizar tests que interactúan con esos campos inicialmente colapsados (`reminders.test.tsx`, `notify-before.test.tsx`, `e2e/reminders.spec.ts`).
3. **`UI-E3-04` (Cómo pagar — copy):** el texto de ahorro cambia de `"frente a Efectivo"` a `"frente a pagar en efectivo"` (en línea con `pendientes.md`). Autoriza actualizar las aserciones correspondientes en `client/src/features/payments/__tests__/payments.test.tsx`.
4. **`UI-E3-05` (Paleta Hum para categorías y hábitos) y `UI-E2-09` (etiquetas accesibles en español):** los 12 hex por defecto de Tailwind en `CATEGORY_COLORS` (`shared/src/categories.ts`), las categorías sembradas (`default-categories.ts`) y el color por defecto de hábitos (`DEFAULT_HABIT_COLOR = '#1d786e'` en `shared/src/habits.ts`) pasan a la paleta curada Hum (ver tabla abajo), y los controles de ícono/color usan etiquetas accesibles en español (`CATEGORY_COLOR_LABELS` y nombres de ícono). Autoriza actualizar los tests de `shared`, `server`, `client` y `e2e` que esperaban los hex anteriores (`#ef4444`, `#16a34a`, `#a855f7`, `#0f766e`, etc.) o `aria-label` en inglés/hex.
5. **`MED-13` (Validación estricta de suscripciones Web Push):** `pushSubscriptionInputSchema` exige claves base64url válidas de 65 bytes (`p256dh`) y 16 bytes (`auth`) y rechaza puertos no estándar o credenciales embebidas en el endpoint. Autoriza actualizar los fixtures dummy de `p256dh`/`auth` en tests existentes de `shared` (`notifications.test.ts`), `server` (`notifications.test.ts`, `alerts.test.ts`) y `client` (`push-env.ts`).

**Revisión al commitear (asistente de Gentle Shell):** una revisión independiente encontró cambios a tests existentes que no estaban en esta lista. Se registran acá:

6. **`F1.3` (purge de `rate_limits` en el tick):** al sacar el contador en memoria desaparece `setRateLimitPurgeEvery`, así que se quitan sus tres tests en `server/src/modules/auth/__tests__/cleanup.test.ts`; el purge queda probado como tarea del tick.
7. **`PasswordField` (ver/ocultar contraseña):** los campos de contraseña cambian de rótulo accesible, y `e2e/password-reset.spec.ts` actualiza sus `getByLabel`.
8. **`MED-14` (`push-sw.js` con validación de payload):** `client/src/app/pwa/__tests__/push-sw.test.ts` divide un test en `it.each`, con las mismas aserciones.
9. **`TST-A2`/`TST-A7`:** `exchange-rates.test.ts` y `senders.test.ts` se reescriben más estrictos (errores exactos, servidor efímero en vez del puerto 9). No relajan nada.
10. **Restaurado:** `hub.test.tsx` había perdido las aserciones de que el balance no se trunca (`not.toMatch(/truncate/)`, `toMatch(/break-words|wrap-anywhere/)`); se volvieron a poner porque el componente sigue igual.

Otros ajustes de esa revisión:
- Se quitó `<meta name="referrer" content="no-referrer">` de `client/index.html`: pisaba el header `Referrer-Policy: strict-origin-when-cross-origin` de `SEC-02` y podía romper el login con Google.
- Cambio no listado arriba: si dos pedidos vinculan la misma cuenta de Google a la vez, el que pierde la carrera ahora inicia sesión en la cuenta ya vinculada en vez de responder `GOOGLE_REJECTED`. Se acepta.

| Color Hum | Anterior | Nuevo | Uso por defecto |
| :--- | :---: | :---: | :--- |
| Terracota | `#ef4444` | `#c24136` | Comida |
| Calabaza | `#f97316` | `#dc6e24` | Gas |
| Ocre | `#eab308` | `#d9a426` | Luz |
| Oliva | `#65a30d` | `#4f7a1f` | Otros ingresos |
| Bosque | `#16a34a` | `#2b7a4b` | Sueldo |
| Pino | `#0d9488` / `#0f766e` | `#1d786e` | Freelance · default de hábitos (`DEFAULT_HABIT_COLOR`) |
| Cerúleo | `#0ea5e9` | `#2576a6` | Transporte |
| Índigo | `#6366f1` | `#565cb0` | Alquiler |
| Ciruela | `#a855f7` | `#884c9e` | Suscripciones |
| Frambuesa | `#db2777` | `#b53f6b` | Paleta sugerida |
| Pizarra | `#64748b` | `#526577` | Impuestos |
| Tierra | `#78716c` | `#766558` | Otros gastos |

### Tooling y convivencia multi-herramienta

- **`AGENTS.md` (raíz):** puente ligero hacia `@[CLAUDE.md](./CLAUDE.md)` para que Antigravity comparta las mismas reglas que Claude Code / Gentle Shell sin duplicarlas.
- **Espejo de skills `.agents/skills/*`:** espejo íntegro de `.claude/skills/*` (`hallmark`, `impeccable`, `neon-postgres`, `nodejs-backend-patterns`), preservando `.claude/skills/` intacto.
- **Impeccable v4.13.16 (`pbakaus/impeccable`, commit `ba1ff6f`):** instalado en `.claude/skills/impeccable/` y `.agents/skills/impeccable/`, y registrado automáticamente en `.atl/skill-registry.md` (9 filas totales).
- **`eslint.config.js`:** se agregaron `'.agents/**'` y `'odd/**'` a `ignores` para que `pnpm lint` y `pnpm gate` pasen en verde con las skills instaladas.
- **Contexto de producto y diseño:** se crearon `Documents/PRODUCT.md` (`impeccable:product-schema 1`) y `Documents/DESIGN.md` (tokens OKLCH y sistema visual **Hum**).
- **Documentación sincronizada:** `CLAUDE.md` y `Documents/README.md` actualizados (CU-01 a CU-19, `impeccable`, `.agents/skills/`, `AGENTS.md`, `PRODUCT.md` y `DESIGN.md`).

### Qué se hizo

- **Bloque A (Tooling & Higiene — `T-01`..`T-04`):** creación de `AGENTS.md`, exclusión de `.agents/**` y `odd/**` en `eslint.config.js`, sincronización de `CLAUDE.md` y `Documents/README.md`, y depuración de `Documents/pendientes.md`.
- **Bloque B (Seguridad & Bugs Alta — `SEC-01`..`SEC-06`, `BUG-01`):**
  - `SEC-01`: `AuthProvider` ejecuta `queryClient.cancelQueries()` y `queryClient.clear()` en `start()`, `onSessionExpired` y `clearLocalSession()` para evitar fugas de caché entre cuentas.
  - `BUG-01`: edición de movimientos con categoría archivada (`TransactionForm` envía `type` solo si cambió; `transactions.service` valida categoría activa solo si cambió `categoryId` o `type`).
  - `SEC-02`: headers de seguridad para el SPA y estáticos en Vercel (`scripts/build-vercel.mjs`: `HSTS`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` y `CSP` compatible con Fontshare, GIS y Cloudinary con `frame-ancestors 'none'`).
  - `SEC-03`: eliminación del auto-deadlock del pool (`max: 5`) en `password-reset.service.ts` (transacción corta para lock, cooldown y persistencia del token; envío por Resend y limpieza en error fuera de la transacción).
  - `SEC-04`: rate limit por usuario en `POST /notifications/subscriptions` (20/10 min), tope atómico de dispositivos (10 normal / 2 demo → `409 CONFLICT`) y concurrencia acotada (`4`) en `sendToUser`.
  - `SEC-05`: desuscripción Web Push best-effort al cerrar sesión en `AuthProvider.logout()` (`deleteSubscription` + `unsubscribe()` con timeout y `try/catch`).
  - `SEC-06`: validación de máximo 72 bytes UTF-8 vía `TextEncoder` en `passwordSchema` y `loginInputSchema` (`shared/src/auth.ts`).
- **Bloque C (Bugs & Resiliencia Media — `MED-01`..`MED-22`):**
  - *Auth & DB (`MED-01`..`MED-06`):* `requireVerified` responde `401` si `!user` o demo vencida; `POST /auth/refresh` borra la cookie solo ante `UnauthorizedError`; vinculación Google atómica (`FOR UPDATE` + `google_id IS NULL`), limpieza de tokens previos, `algorithms: ['RS256']` y fallback/truncado de `name`; `ipKeyGenerator` en `/auth/demo`; persistencia previa a Resend fuera de tx en `email-verification.service.ts` y pre-chequeo de token antes de `bcrypt` en `resetPassword`; bloqueo de `E2E_HOOKS=1` bajo `VERCEL` y normalización de `/` final en `CORS_ALLOWED_ORIGINS`.
  - *Gastos, FX, Hábitos y Fechas/DST (`MED-07`..`MED-10`):* años acotados `1900–2100`, corrección de `shiftMonth`/`monthBounds` y sanitización/cota defensiva en `occurrencesFrom`/`occurrencesBetween`; `reports.service.ts` sin overflow `::numeric(14,2)`; PATCH parcial de hábitos con `targetDays: null`; ajuste *spring-forward* DST hacia adelante en `zonedDateTimeToUtc` y `to = addDays(today, 2)` en `dueReminders`.
  - *Usuarios/Media & Notificaciones/QStash (`MED-11`..`MED-13`):* `userRateLimit`, orden de validación, límites de Multer (`fields: 0, parts: 1`) y timeout de 15 s en Cloudinary; `tickJobs` ejecuta `purgeDemoAccountsJob` primero y `purgeRateLimitsJob` al final, `listAlertUsers` filtra `email_verified = true`, demos vigentes y `failure_count < 10`, poda al llegar a `>= 10`, truncado de body agrupado `< 4 KB`, concurrencia/timeouts acotados y `maxDuration: 30` en `.vc-config.json`; `isKnownPushEndpoint` rechaza puertos no estándar/credenciales y exige claves base64url de 65 B (`p256dh`) y 16 B (`auth`).
  - *Client & PWA (`MED-14`..`MED-22`):* `push-sw.js` endurecido contra payloads/URLs inválidas; `useServiceWorkerUpdate` con limpieza de listeners, soporte multi-pestaña y throttle en `visibilitychange`; `http.ts` con `tokenSent`, expiración ante `401` en retry/refresh y `.json().catch()`; consumo seguro de `state.from` en `PublicOnly`, limpieza de sesión en `ResetPasswordPage`, refresco real y `alreadyVerified` acotado en `VerifyEmailPage`, scrub de `?token=`; `RemindersPage`/`ReminderForm` con `Mode` por sección, `useId()` y toggles serializados; `TransactionForm` USD manual → automático y preview con `iibbRate` vigente; validación de horario silencioso sin prellenado en `NotificationPreferencesForm`; invalidación de caché de categorías/perfil y lock síncrono anti doble-submit (`useSubmit`, `DemoBanner`); `ThemeSync` en `App.tsx` sin FOUC y `<meta name="theme-color">` Hum dinámico.
- **Bloque D (Tests & Edge Cases — `TST-A1`..`TST-A7` + D2):**
  - Integridad y flakes (`D1`): test real contra el SDK `cloudinary` interceptando `https.request` (`TST-A1`), `createDolarApiFetcher` endurecido (`TST-A2`), `vi.useRealTimers()` en `email-verification.test.ts` (`TST-A3`), mock estricto y fixtures alineados en `client` (`TST-A4`), tests unitarios directos de `useServiceWorkerUpdate` (`TST-A5`), `e2e/global-setup.ts`, `NODE_ENV` en `playwright.config.ts` y fechas dinámicas (`TST-A6`), eliminación de aserciones por clases Tailwind/spies frágiles, reloj unificado, puerto efímero y fix del warning `act(...)` (`TST-A7`).
  - Casos borde nuevos (`D2`) en los 4 paquetes (`shared` +33, `server` +49, `client` +45, `e2e` +16; **+143 tests nuevos**).
- **Bloque E (Revisión Impeccable UI/UX — `UI-E1-01..14`, `UI-E2-01..11`, `UI-E3-01..05`):**
  - `E1`: contraste dark mode (`ReminderCheck`, `stock-primary`, `--shadow-card`, `::selection`), Hub `"N vencidos"` en `text-danger`, foco/fallback en `Avatar`/`AvatarField`, inputs de hora `min-w-40` y labels visibles en `NotificationPreferencesForm`, copy actualizado (CU-18), íconos `nav.ts` en Hub/Modules, `UpdatePrompt` estático, resaltado de *Hoy* y *Vencidos*, mejoras de Auth (`PasswordField` toggle, `aria-busy`, divisor `DemoButton`), espaciado 390px y *"Limpiar"* en Splits/Payments.
  - `E2`: resolución de colisión sticky `DemoBanner`/`Shell`, focus trap + scroll-lock + skip-link en `MobileDrawer`, filas en 2 líneas y botones `size-11` en `ExpensesPage`, `Button variant="danger"` (conservando `"Confirmar"`), `Switch` dark/44px, `<li>` sin `aria-label` (`UI-E2-06`), `GoogleButton` responsive/dark, `SegmentedControl` con flechas y grupo nombrado de días (`Lu..Do`), etiquetas accesibles en español y `size-11` en selectores de ícono/color, `QuickActions` con *"Nuevo recordatorio"* y `data-hide-fab`, primitivos `Skeleton`/`LoadingRegion`/`QueryError` con *"Reintentar"*.
  - `E3`: Hero oscuro `stock-ink` y grilla 3+2 en `LandingPage`, barra compacta de 1 línea en `RemindersPage`, secciones `.card p-6` + detectar zona horaria + preview de tema en `ProfilePage`, pill pera *"Recomendada"* + `"frente a pagar en efectivo"` en `PaymentsPage`, paleta Hum propia en categorías y hábitos.
- **Bloque F1 (`Documents/spec.md`):** alineaciones de CU-12/CU-13 (guardar antes de enviar, fuera de tx), `POST /auth/refresh` (borra cookie solo en `401`), tope/rate limit Web Push y validación `MED-13`, límite de 72 bytes UTF-8, `purgeRateLimitsJob` en `tickJobs`, borrado explícito de `transactions` antes de `users` en `purgeDemoAccountsJob`, migraciones `0000 a 0011` y nota de headers de seguridad SPA.

### Pendientes resueltos en esta sesión

Todos resueltos en el working tree de `develop` (Sesión 12, pendientes de commit manual del usuario) y retirados de [`pendientes.md`](./pendientes.md):

- Conexión de DB sostenida durante el envío de mail por Resend en `email-verification.service.ts` y `password-reset.service.ts` (`SEC-03`, `MED-05`).
- Purga de `rate_limits` dentro de la request por contador en RAM (`F1.3`, movida a `purgeRateLimitsJob` en `tickJobs`).
- Regla de `vercel.json` para `/api` sin barra final (ya resuelto en `scripts/build-vercel.mjs:62`, depurado en `T-04`).
- `webServer` de Playwright sin fijar `NODE_ENV` (`TST-A6`, `playwright.config.ts`).
- Paleta propia Hum para categorías y hábitos (`UI-E3-05`).
- _Skeletons_ de carga en lugar de `"Cargando…"` (`UI-E2-11`).
- Accesibilidad: navegación por flechas en `radiogroup` (`SegmentedControl`), grupo de días nombrado en `HabitForm` y eliminación de `aria-label` en `<li>` (`UI-E2-06`, `UI-E2-08`).
- Copy de ahorro en Cómo pagar: `"frente a Efectivo"` → `"frente a pagar en efectivo"` (`UI-E3-04`).
- Filtro de `weekdays` inválidos en `occurrencesBetween` en `shared` (`MED-07`, `TST-022`).

### Gate final

- **`pnpm gate`: 100 % en verde** — `shared` **251** (16 archivos), `server` **593** (34 archivos), `client` **320** (31 archivos), `E2E` **96** (Desktop + Mobile) — **1,260 tests** (+143 nuevos vs cierre Sesión 11).
- **`pnpm build:vercel`: PASS** (headers `SEC-02` verificados en `.vercel/output/config.json` y `maxDuration: 30` en `.vercel/output/functions/api.func/.vc-config.json`).
- **Estado del repositorio:** cambios en el working tree de `develop` listos para revisión y commit del usuario (sin `git commit` ni `git push` automáticos). Se limpió `odd/audit-session-12/` al cierre.

---

## Sesión 11 — cuenta demo

### Resumen

Nueva función: "Probar sin registrarte", una cuenta demo por visitante con datos de muestra que se borra por completo a las 24 h (CU-19). Se especificó primero (`spec.md`: CU-19, columna `users.demo_expires_at`, `POST /auth/demo`, código `DEMO_ACCOUNT`, tests y un flujo E2E) y después se implementa el server; el client va aparte. Migración `0011` (sin publicar).

### Decisiones

- **Tuyas:** una cuenta nueva por visitante que se borra a las 24 h (no una sola cuenta compartida que se resetea); datos de muestra de gastos, hábitos y recordatorios; sin conversión demo → cuenta real ("Crear cuenta" empieza de cero); las notificaciones push están permitidas (las suscripciones se borran con la cuenta).
- **Propuestas aceptadas:** botón "Probar sin registrarte" en la landing y el login; email sintético `demo-<id>@demo.invalid` sin contraseña y verificado; sesión acotada al vencimiento; banner en la app; límite por IP y tope global de cuentas demo.
- **Del asistente:** `POST /api/v1/auth/demo` público; una sola columna `demo_expires_at TIMESTAMPTZ NULL` (nulo = cuenta real); límite de 5 por hora por IP y tope de 200 cuentas demo vigentes (`503` con mensaje en castellano, conteo y alta bajo `pg_advisory_xact_lock`); una cuenta demo nunca sobrepasa su vencimiento (access y refresh con `exp` acotado, refresh vencido → `401`); `403 DEMO_ACCOUNT` para avatar, reenvío de verificación y recuperación de contraseña (cambio de email/contraseña y vínculo con Google no existen como endpoints autenticados: solo se ocultan en el client); `demoExpiresAt` se serializa solo cuando no es nulo, para no cambiar la forma de `user` en los tests existentes; el dólar de muestra usa una tasa fija guardada (nunca DolarApi); la purga es una tarea más del tick de QStash (`purgeDemoAccountsJob`), sin cron propio.
- **Borrado sin rastro:** las 12 tablas con FK a `users` tienen `ON DELETE CASCADE` (más `reminder_completions` por su recordatorio); no hay que cambiar el esquema. Los contadores de `rate_limits` por IP no son datos del usuario y vencen solos.

---


### Cierre de la cuenta demo

Commits: `8eb0876` (spec CU-19), `c841f1a` (server: `POST /auth/demo`, migración `0011`, datos de muestra, bloqueos, sesión acotada, purge en el tick), `a780c77` (client: "Probar sin registrarte", banner, Perfil sin foto), `1d653f5` (el seed de E2E limpia los contadores demo por IP; al vencer la sesión el cliente va a `/login`, como toda sesión vencida). Review nativa `review-dc17238cc530c72c`: aprobada con 6 hallazgos que no bloquean, anotados en `pendientes.md`. Gate: shared 218, client 275, server 544, E2E 80 (dos corridas seguidas). Sin publicar (migración `0011`).

## Sesión 10 (segunda parte) — publicación de la fase 3 y hallazgos de prioridad media

### Resumen

Fase 3 publicada (Neon `0009` con respaldo `backup-pre-migrate-20261215-2334`; `develop`, `production` y `main` en `247cc7a`) y se borró el respaldo viejo `backup-pre-migrate-20261215-1120`. Después se cerraron todos los hallazgos de prioridad media de las reviews de las sesiones 2, 4, 5 y 8. Sin publicar todavía (migración `0010`).

### Qué se hizo

| Commit | Qué cambió |
| :--- | :--- |
| `e6f9553` docs | Spec: orden del token de reseteo, candado de los reenvíos y nota de la vinculación con Google (auditoría de la sesión 2). |
| `acb5773` test(expenses) | Tests del modo de pago guardado al editar un USD y de la etiqueta "desactualizada" (review sesión 8, ítems 1 y 2: ya funcionaban, quedan fijados). |
| `8f2bc0c` refactor(client) | `ValidationRegion` compartido por Dividir gastos y Cómo pagar, nombres `paymentModeEdited`/`currencyEdited`, claves de calculadoras tipadas (ítem 3). |
| `2d1b4b3` fix(auth) | "30 minutos" sale de `RESET_TOKEN_TTL_MINUTES` en `shared`; la pantalla de reseteo decide por el código `INVALID_TOKEN`; comentario en `ForgotPasswordPage`; test de la falla de la espera; export con nombre `rateLimit` (sesión 5, ítems 2, 3, 4, 5 y 9). |
| `e540c17` fix(auth) | El token de reseteo se guarda antes de enviar y se borra si el envío falla: un mail enviado nunca lleva un link muerto (ítem 6). |
| `eacca23` perf(db) | Migración `0010`: índice en `rate_limits.reset_at` (ítem 7). |
| `006d4aa` fix(auth) | Reenvío de verificación bajo `pg_try_advisory_xact_lock` por usuario: dos reenvíos a la vez mandan un solo mail y dejan un solo token (verificación de email). |
| `ce58c3b` fix(auth) | El mismo candado en "olvidé mi contraseña": la review encontró que dos pedidos a la vez podían borrarse los tokens entre sí. |

Review nativa `review-14a9a0a44c23cafd` (riesgo, resiliencia, confiabilidad sobre los arreglos de auth): aprobada con 4 hallazgos que no bloquean; dos eran la carrera de "olvidé mi contraseña" (arreglada en `ce58c3b`) y los otros dos, la conexión sostenida durante el envío, quedan en `pendientes.md`. Gate: shared 218, client 267, server 518, E2E 78 (antes de `ce58c3b`; después, auth 155 en verde).

### Decisiones

- **Tuyas:** guardar el token antes y borrarlo si falla el envío; candado por usuario para los reenvíos; aceptar el `decrement` fallido (pasa a la deuda técnica); borrar el respaldo viejo de Neon.
- **Del asistente:** `pg_try_advisory_xact_lock` en vez de esperar el candado: el segundo pedido no ocupa una conexión esperando (el `statement_timeout` de 5 s lo cortaría con un 500) y responde al instante (`429` en el reenvío, el mismo `202` en el reseteo).
- Sin RED observable: la carrera de "olvidé mi contraseña" no se puede reproducir por HTTP (con el orden nuevo el segundo pedido ya ve la espera); el test de dos pedidos simultáneos queda como protección.

---

## Sesión 10 — fase 3 de notificaciones

### Resumen

Avisos push de los módulos: recordatorios a su hora (con anticipación elegible por recordatorio), empujoncitos "¿Gastaste algo hoy?" y "Te faltan N hábitos", y preferencias por usuario con horario silencioso (CU-18). Hecha en `develop`; falta publicar (migración `0009`).

### Qué se hizo

| Commit | Qué cambió |
| :--- | :--- |
| `ea92070` docs | CU-18 en el spec: tablas, endpoints de preferencias, el tick con sus tareas y los tests. |
| `c4f3bdb` feat(db) | Migración `0009`: `notification_preferences`, `notification_deliveries` y `reminders.notify_before_minutes`. |
| `e8f6265` feat(server) | El tick corre cada tarea por separado (una que falla no frena a las demás) y les pasa la hora y el envío push. |
| `4ab221c` feat(reminders) | Campo "Aviso" en cada recordatorio y conversión de fecha y hora local a instante (con horario de verano). |
| `f5bbac8` feat(server) | Tareas del tick: avisos de recordatorios (agrupados), "¿Gastaste algo hoy?", "Te faltan N hábitos" y la limpieza de registros de más de 30 días. |
| `5fe4ac2` feat(users) | Preferencias (`GET`/`PATCH /notifications/preferences`) y el formulario "Qué avisos recibir" en Perfil, con E2E. |
| `e7b7254` docs | README, `intent.md`, `pendientes.md`. |

Review nativa `review-80e741e699b1ce13` (riesgo, resiliencia y confiabilidad, desde la migración hasta los avisos): aprobada, con 4 hallazgos que no bloquean. Se arregló en esta sesión el de resiliencia: un usuario que falla dentro de una tarea ya no corta el aviso de los demás. Los otros quedaron en `pendientes.md`. Gate al cierre: shared 217, client 263, server 514, E2E 78.

Resuelto de `pendientes.md`: tu prueba de la notificación (computadora e iPhone) y la fase 3.

### Decisiones

- **Tuyas:** recordatorios prendidos y empujoncitos apagados por defecto; el horario silencioso frena solo los empujoncitos; la anticipación se elige en cada recordatorio.
- **Tu prueba de la fase 2:** la notificación de prueba llega en la computadora y en el iPhone con `1894df4`. Android sigue sin probar.
- **Del asistente:**
  - Idempotencia con `notification_deliveries`: cada aviso se registra antes de enviarse y solo se envía si la fila es nueva. Es "a lo sumo una vez": si el servicio push falla, ese aviso no se reintenta.
  - Ventana de 15 minutos: un tick demorado o perdido recupera el aviso dentro de esa ventana; más tarde no se manda.
  - Varios recordatorios del mismo tick llegan agrupados en una sola notificación.
  - Las preferencias son de la cuenta, no del dispositivo. Un usuario sin fila tiene los valores por defecto (sin migración de datos).
  - Un recordatorio sin hora no avisa.
- **Tomadas al implementar (revisables):** un `PATCH` de preferencias vacío responde "Enviá al menos un campo para actualizar."; al prender el horario silencioso no se completan horas solas; `notifyBeforeMinutes` es opcional en el esquema de respuesta (el server siempre lo manda) para no tocar los tests viejos del client; un empujoncito con hora cerca de la medianoche no se manda después de las 00:00.
- **Cambio de requerimiento en un test:** `notifications.test.ts` tenía "sin tareas registradas (fase 2) loguea jobs: 0". Con la fase 3 el tick trae sus tareas por defecto, así que ese test ahora verifica que loguea `jobs` igual a la cantidad de tareas por defecto (`tickJobs.length`).

---

## Sesión 9 — 2026-12-15

### Resumen

Fase 2 de notificaciones: la infraestructura de Web Push y el "despertador" con Upstash QStash. Todavía no hay avisos (son la fase 3): se puede activar cada dispositivo desde Perfil → Notificaciones y mandar una notificación de prueba.

### Qué se hizo

| Commit                 | Qué cambió                                                                                                                                                                                                                                                                                                                |
| :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `a4d91d8` feat(server) | Tabla `push_subscriptions` (migración 0008), endpoints para activar, desactivar y probar (con rate limit por usuario y limpieza de dispositivos que ya no existen), endpoint público del tick que solo corre con la firma de QStash para su URL exacta. Dependencias nuevas: `web-push` 4.0.0 y `@upstash/qstash` 2.13.0. |
| `5b87df5` feat(client) | Sección "Notificaciones" en Perfil (aviso para iPhone sin instalar, permiso pedido en el toque, probar y desactivar) y handlers `push`/`notificationclick` en el service worker (`push-sw.js`). README, `CLAUDE.md` (regla del despertador) e `intent.md`.                                                                |
| `0e6b4ae` fix(server)  | La review encontró que se podía guardar cualquier URL https como endpoint y el server le haría POST (SSRF a ciegas): ahora solo se aceptan los servicios de push de los navegadores.                                                                                                                                      |
| `1894df4` fix(server)  | En producción ninguna notificación de prueba salía: `web-push` 4 es ESM sin `default`, así que cada envío tiraba un `TypeError` antes de llegar al servicio de push. Los tests usaban una librería falsa con esa misma forma equivocada; ahora hay un test con la librería real.                                          |

| `cf4f616` docs | Documentación de la fase 2: spec (CU-17, tablas y endpoints de notificaciones), README (variables `VAPID_*` y `QSTASH_*`, pasos de QStash), `pendientes.md` y esta sesión. |

### Decisiones

- **Tuya:** usar Upstash QStash (sesión 7) y arrancar la fase 2 ("la infraestructura, no el módulo en sí").
- **Del asistente:** la clave pública VAPID se sirve desde un endpoint (una sola fuente); el tick valida la firma contra `APP_URL` + `/api/v1/internal/notifications/tick`; en esta fase el tick no hace trabajo; el permiso se pide solo al tocar "Activar"; un endpoint que responde 404/410 se borra.
- La regla "sin cron jobs" de `CLAUDE.md` pasa a "las tareas programadas las dispara QStash llamando a un endpoint firmado; nunca estado en memoria".

### Publicación e infraestructura

- Claves VAPID generadas y cargadas en Vercel por el asistente sin mostrarlas.
- Migración 0008 con `pnpm db:migrate:prod`; respaldo automático en la rama de Neon `backup-pre-migrate-20261215-1120` (**todavía no se borró**: se borra cuando todo esté estable).
- Publicados en `production` primero `cf4f616` y después `1894df4`.
- **Hecho por vos:** cargaste `QSTASH_CURRENT_SIGNING_KEY` y `QSTASH_NEXT_SIGNING_KEY` en Vercel y creaste el schedule `*/5 * * * *` en Upstash. Los logs de producción muestran `notifications.tick` cada 5 minutos con `jobs 0` (la firma se verifica y el tick no tiene trabajo todavía).

### Incidente: las pruebas no llegaban (`1894df4`)

Tras publicar, "Probar notificación" no entregaba nada. Los logs mostraron que cada envío fallaba con un `TypeError` antes de llegar al servicio de push: `web-push` 4 es ESM y solo exporta con nombre (sin `default`), y el server lo importaba como `default`. Los tests no lo detectaron porque simulaban la librería con esa misma forma equivocada. Se arregló la importación y se agregó un test que envía a través de la librería real.

**Lección:** un wrapper de una integración externa necesita al menos un test contra la librería real, no solo mocks (quedó como regla en `CLAUDE.md`, sección Tests). Además, en Vercel Hobby los logs de ejecución duran cerca de 1 hora: `vercel logs --deployment <url> -s 55m --json`.

### Gate final

`pnpm gate` en verde: shared 206, client 250, server 451, E2E 76. CI de GitHub Actions en verde.

### Pendientes resueltos en esta sesión

| Pendiente                                                                                                                            | Resolución                                                     |
| :----------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------- |
| Fase 2 de notificaciones (Web Push, tabla `push_subscriptions`, service worker, botón "Probar notificación", despertador con QStash) | 2026-12-15, commits `a4d91d8`, `5b87df5`, `0e6b4ae`, `1894df4` |
| Cargar las signing keys de QStash y crear el schedule                                                                                | 2026-12-15, hecho por vos; ticks confirmados en los logs       |

### Queda para la próxima

- **Tuyo:** volver a probar "Probar notificación" después de `1894df4` en la web, en el iPhone (PWA instalada) y en la app de escritorio, y confirmar que llega y que tocarla abre la app.
- Borrar la rama de Neon `backup-pre-migrate-20261215-1120` cuando todo esté estable.
- Fase 3 (avisos de recordatorios y empujoncitos) y fase 4 (calendario): ver [`pendientes.md`](./pendientes.md).

### Review y verificación

- `gentle-ai-verify`: S4–S10 cumplidos; probó el tick con el bundle real (sin firma, firma falsa, cuerpo alterado, otra URL o clave equivocada → 401; firma válida → 200).
- Review nativa `review-e36bfb3f134802b8` (commit del server) aprobada; el hallazgo de SSRF se arregló antes de publicar; el otro (un job que falla frena el tick, y cada aviso tiene que ser idempotente) queda para la fase 3.

---

## Sesión 8 — 2026-12-15

### Resumen

Confirmaste que Recordatorios, la landing y el resto andan bien en producción, así que se borró el respaldo de Neon `backup-pre-migrate-20261214-2319`. Se arreglaron todos los hallazgos de prioridad alta y media de la revisión de módulos de la sesión 7, antes de empezar las notificaciones.

### Pendientes resueltos en esta sesión

| Pendiente                                                                                 | Resolución                                                                       |
| :---------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------- |
| Borrar la rama de Neon `backup-pre-migrate-20261214-2319`                                 | 2026-12-15, borrada por el asistente con tu OK                                   |
| (Alta) Editar un movimiento con categoría archivada la reasignaba en silencio             | 2026-12-15, commit "fix(expenses): keep category and stored rate when editing"   |
| (Media) Editar un movimiento en USD mostraba el desglose de hoy                           | mismo commit: se muestra la tasa guardada y su fuente                            |
| (Media) El Resumen decía "No tenés módulos activos" con solo calculadoras o Recordatorios | commit "fix(client): hub shortcuts, calculator hints and full amounts on mobile" |
| (Media) Las calculadoras mostraban el estado vacío como error                             | mismo commit                                                                     |
| (Media) Montos cortados en mobile                                                         | mismo commit, con E2E de un monto de 9 cifras a 360 px                           |
| (Media) Frase del punto de equilibrio de Cómo pagar distinta del spec                     | 2026-12-15, decisión tuya: vale la del código; se corrigió CU-15                 |
| (Media) Tests faltantes de la revisión                                                    | junto con los arreglos                                                           |

### Decisiones que tomaste vos

1. "vas arreglando el hallazgo que quedó en prioridad alta Y también los de prioridad media [...] Y después recién ahí vamos a empezar con la otra parte".
2. Cómo pagar, frase "siempre": "La del código actual (recomendado)": "Con cualquier tasa conviene pagar en N cuotas: sale más barato que el contado."

### Decisiones que tomó el asistente

- El server ya conservaba la tasa guardada al editar monto, descripción, fecha o categoría; el arreglo fue del client. Un `paymentMode` explícito sobre un movimiento con tasa manual la reemplaza por la automática (queda fijado por test).
- Al editar, la categoría actual se ofrece aunque esté archivada ("<nombre> (archivada)") y `categoryId` solo se envía si cambió.
- El Resumen suma una tarjeta "Calculadoras" con accesos a Dividir gastos y Cómo pagar.

### Tests cambiados por cambio de requerimiento

- `splits.test.tsx` y `payments.test.tsx`: los mensajes de validación ya no se buscan como `alert` sino en la región `aria-live="polite"` del resultado.
- `hub-reminders.test.tsx`: el helper desactiva las calculadoras para que el caso "sin módulos" siga mostrando el estado vacío.

---

## Sesión 7 — 2026-12-14

### Resumen

Con producción estable, borré la rama de Neon `backup-pre-migrate-20261211-2055` (la confirmaste vos). Después me pasaste la idea de un anotador de cosas con avisos y un calendario: lo analicé en **4 fases** (recordatorios, notificaciones push, avisos y "empujoncitos", calendario) y arrancamos por la **fase 1: el módulo "Recordatorios"** (`reminders`, CU-16), que quedó construido y **publicado**. Mientras no estabas sumé una **landing pública** en `/` para quien no tiene sesión, y pasé una **revisión de solo lectura** por los módulos ya implementados (sus hallazgos están en [`pendientes.md`](./pendientes.md)). Las fases 2 a 4 quedaron descritas en `pendientes.md`.

### Decisiones que tomaste vos

1. **Un solo módulo:** "Un módulo; calendario = otra vista (recomendado)". El calendario va a ser otra vista sobre los mismos datos, no un módulo aparte.
2. **Repetición:** "Sí: diario, semanal y mensual (recomendado)".
3. **Despertador de la fase 2:** "Upstash QStash, gratis (recomendado)".
4. **Por dónde arrancar:** "Sí, arrancá con la fase 1".
5. **Landing sin registro:** "quiero que haya una página de inicio Que no sea necesario registrarse, que sea como si fuera una landing del producto, del proyecto este de acá Que muestre que hace y que cosas se hacen y describas más o menos todo eso".
6. **Publicar solo:** "hagas todos los test [...] despliega automáticamente todo".

### Decisiones que tomó el asistente

- **Cuatro fases:** (1) Recordatorios sin avisos, (2) Web Push + despertador, (3) avisos de cada recordatorio y "empujoncitos", (4) vista de calendario.
- **Un recordatorio único a futuro aparece siempre en "Próximos"** (el tope de 60 días vale solo para los que se repiten), así "médico en 2 meses" se ve desde el día uno.
- **Uno único hecho cuyo día es hoy sigue tildado en "Hoy"** (en vez de desaparecer al instante).
- **La hora exige fecha** (`CHECK` en la base).
- **La landing vive en `/` solo para el visitante anónimo** que nunca tuvo sesión en esa pestaña: el resto de las rutas privadas siguen mandando a `/login`, y **cerrar sesión sigue llevando a `/login`** (no a la landing).

### Qué se hizo

| Commit                                  | Qué cambió                                                                                                                                                                                                                           |
| :-------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `3666137` feat(server)                  | API de recordatorios (`/api/v1/reminders`), tablas `reminders` y `reminder_completions`, migración `0007` (4 `CHECK`), lógica de recurrencia en `shared` y CU-16 en `spec.md`.                                                       |
| `53eea42` feat(client)                  | Pantalla "Recordatorios" (alta rápida, secciones Vencidos / Hoy / Próximos / Sin fecha), bloque "Recordatorios de hoy" en el Resumen y E2E.                                                                                          |
| "feat(client): add public landing page" | Landing pública en `/` (qué hace cada módulo, cómo instalarla, botones de crear cuenta e iniciar sesión), cambio de `RequireAuth`, enlace "Volver al inicio" en login y registro, título y descripción de `index.html`, tests y E2E. |
| "docs: close session 7"                 | Docs: `decisiones.md`, `pendientes.md`, `spec.md`, `README.md` y `CLAUDE.md`.                                                                                                                                                        |

Gate al cerrar la fase 1 (antes de la landing): shared 200, server 404, client 202; E2E 68 (Desktop + Mobile). Gate final con la landing: shared 200, server 404, client 208; E2E 73 (Desktop + Mobile).

### Tests cambiados por cambio de requerimiento

Recordatorios (nueva clave de módulo `reminders`, registrada acá antes de tocar los tests):

- `shared/src/__tests__/api.test.ts`: `MODULE_KEYS` incluye `reminders`.
- `users.test.ts`, `register.test.ts` y `google.test.ts` del server: las listas de módulos incluyen `reminders` (una fila más).
- `email-verification.test.ts`: `privateRoutes` suma `/reminders`.
- Tests del Hub en el client: ahora mockean `GET /reminders`.

Landing (pedido tuyo: sin registro, `/` muestra el producto):

- `client/src/app/__tests__/App.test.tsx`: el caso de `/` sin sesión pasó a "sin sesión, / muestra la landing en lugar de redirigir al login".
- `e2e/smoke.spec.ts`: el chequeo de overflow en mobile ahora entra directo a `/login` (antes entraba a `/` y esperaba la redirección).

### Publicación

- Migración `0007` aplicada a Neon con `pnpm db:migrate:prod`; respaldo `backup-pre-migrate-20261214-2319`.
- Recordatorios publicado en producción.
- **Review nativa:** el rango completo excedía el presupuesto de review, así que se revisó solo el commit riesgoso del server (migración y API); aprobada, `review-3a4263491404f268`. El verificador (`gentle-ai-verify`) pasó S1 a S8.

### Revisión de módulos

Revisión de solo lectura de los módulos ya implementados (gastos, hábitos, hub, calculadoras). No se cambió código: los 11 hallazgos (1 Alta, 5 Media, 5 Baja) y los avisos del verificador y de la review quedaron en [`pendientes.md`](./pendientes.md), sección "Revisión de módulos (sesión 7)".

### Pendientes resueltos en esta sesión

| Pendiente                                                 | Resolución                                    |
| :-------------------------------------------------------- | :-------------------------------------------- |
| Borrar la rama de Neon `backup-pre-migrate-20261211-2055` | 2026-12-14, borrada tras confirmar producción |
| Anotador de cosas (de "Nuevos módulos", `intent.md` §5.2) | 2026-12-14, `3666137` y `53eea42` (fase 1)    |

---

## Sesión 6 — 2026-12-13

### Resumen

Probaste en producción la recuperación de contraseña (M7) y funciona. Se sumaron dos módulos, ambos **calculadoras instantáneas solo del client** (sin base, sin API, sin migración, sin guardar nada): **"Dividir gastos"** (`splits`, CU-14), que reparte un total en partes iguales, dice quién le paga cuánto a quién y deja copiar el mensaje para el grupo, y **"Cómo pagar"** (`payments`, CU-15), que compara contado y cuotas al valor de hoy con tu tasa anual y recomienda la opción más barata. Ambos quedaron **publicados en producción** y el CI pasó en verde. Al cierre se repasó toda la documentación (README, `CLAUDE.md` con un checklist para agregar módulos, `intent.md`, `spec.md`, `pendientes.md`) para poder retomar en otra sesión.

Gate al cierre: typecheck y lint pasan; tests unitarios shared 156, client 177, server 368; E2E 66/66 (Desktop + Mobile).

### Qué se hizo

| Commit                 | Qué cambió                                                                                                                                   |
| :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| `2707a5c` feat(shared) | Cálculo de "Dividir gastos" (`splits.ts`, centavos exactos) y la clave de módulo `splits`. Incluye `spec.md` (CU-14) y los tests de módulos. |
| `e19192a` feat(client) | Pantalla "Dividir gastos" (ruta `/splits`, sidebar, módulos) y E2E.                                                                          |
| `709d326` feat(shared) | Comparador de formas de pago por valor presente (`payments.ts`) y la clave `payments`. Incluye `spec.md` (CU-15) y los tests de módulos.     |
| `799cc27` feat(client) | Pantalla "Cómo pagar" (ruta `/payments`, sidebar, módulos) y E2E.                                                                            |
| Este cierre            | Docs: `README.md`, `CLAUDE.md`, `intent.md`, `spec.md`, `decisiones.md` y `pendientes.md`.                                                   |

### Publicación

- Los dos módulos se publicaron a producción (`develop` → `production`). No hubo migraciones: no hizo falta `pnpm db:migrate:prod`.
- Chequeos después del deploy: `/health` ok, `/splits` y `/payments` responden 200 y el bundle contiene los textos de ambos módulos.
- CI de GitHub Actions (`pnpm gate`) en verde.

### Pendientes resueltos en esta sesión

| Pendiente                                              | Resolución                  |
| :----------------------------------------------------- | :-------------------------- |
| M7: probar la recuperación de contraseña en producción | 2026-12-13, probado por vos |

### Decisiones que tomaste vos

1. **Sin guardar:** "me gustaría que sea estilo para el momento pero que te deje directamente un botoncito también para copiar [...] copias el mensaje y lo mandes y ya está". Cada visita arranca vacía; sin base, sin API y sin migración.
2. **Carga:** un total por persona (vacío cuenta como $0).
3. **Reparto:** partes iguales entre todos, incluidos los que no pusieron plata.
4. **Moneda:** una sola por cálculo, ARS por defecto.

### Decisiones que tomó el asistente

- El cálculo vive en `shared/src/splits.ts` con centavos exactos: los centavos que sobran se reparten de a uno en el orden de carga; las transferencias salen de emparejar al que más debe con el que más tiene que cobrar (como mucho N−1).
- Nombres obligatorios y sin repetir (en el mensaje no se distinguirían); una fila totalmente vacía se ignora; montos con `,` o `.` y hasta 2 decimales.
- Módulo `splits` activable como los demás: un usuario sin fila en `user_modules` lo ve activado, así que no hizo falta migración.
- El mensaje usa el formato de dinero de la app (`$ 10.000,00`).

### Módulo "Cómo pagar"

Comparador de formas de pago (efectivo, transferencia, débito y varios planes de cuotas) que lleva todo al valor de hoy con tu tasa anual y recomienda la más barata. Calculadora instantánea, sin guardar nada, como "Dividir gastos".

- **Tus decisiones:** la tasa la escribís vos (% anual); se comparan varios planes a la vez; cada plan se carga por total, valor de cuota o % de recargo; sin botón de copiar.
- **Método (propuesto por el asistente):** tasa mensual = (1 + anual)^(1/12) − 1; la primera cuota se paga al mes siguiente; el contado se paga hoy. Muestra ranking, ahorro frente a la siguiente opción, tasa anual implícita de cada plan y el punto de equilibrio. Tu ejemplo (contado $ 100.000, 6 cuotas +10 %, 50 % anual) da un valor de hoy de $ 97.893,88: conviene pagar en cuotas.
- **Decisiones del asistente:** los montos tienen que ser mayores a 0 (un precio 0 rompe el recargo y la tasa implícita); el precio de lista solo sirve de referencia para el recargo; la tasa implícita se busca hasta 100.000 % anual.
- **Tests cambiados por cambio de requerimiento:** las mismas listas de módulos que con `splits` ahora incluyen `payments` (`api.test.ts`, `users.test.ts`, `register.test.ts`, `google.test.ts`: de 3 a 4 filas).

### Tests cambiados por cambio de requerimiento

Sumar el módulo `splits` cambia la lista de módulos, así que cambiaron estas aserciones (sin relajarlas):

- `shared/src/__tests__/api.test.ts`: `MODULE_KEYS` ahora es `['expenses','habits','splits']`.
- `server/src/modules/users/__tests__/users.test.ts`: la lista de módulos de `GET /users/me` y la del toggle incluyen `{ key: 'splits', enabled: true }`.
- `server/src/modules/auth/__tests__/register.test.ts`: el registro siembra también `splits`.
- `server/src/modules/auth/__tests__/google.test.ts`: `user_modules` pasa de 2 a 3 filas.
- `e2e/shell.spec.ts` y `e2e/profile.spec.ts`: el link "Gastos" se busca con nombre exacto, porque "Dividir gastos" también lo contenía.

---

## Sesión 5 — 2026-12-11

### Resumen

Se ejecutó el plan de la sesión 5 (bloques A a D) y quedó **publicado**: robustez de la verificación de email, **recuperación de contraseña por email**, limpieza de lo que quedó de la auditoría de la sesión 2 (preview sin float, categorías archivadas editables, tablas que crecen), **CI en GitHub Actions** y el script `pnpm db:migrate:prod`. Las tareas de servicios (M1 a M5) las hiciste vos; solo queda **M7**: probar la recuperación de contraseña en producción con un mail real.

Gate final: typecheck y lint pasan; tests unitarios shared 82, client 157, server 366; E2E 58/58 (Desktop + Mobile).

### Qué se hizo

| Commit                  | Qué cambió                                                                                                                                                                                                                                                                                                                          |
| :---------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `4aad1dd` fix(auth)     | Bloque A: un reenvío fallido no borra el token anterior ni gasta cupo (el token nuevo se guarda solo si el mail salió); test del 502; timeout de Resend del registro de 10 s a 5 s; log de falla de envío unificado; botón "Ya verifiqué" (D1); `NODE_ENV` obligatorio en Vercel (D8); rate limit mixto con log de cada falla (D7). |
| `224e95b` fix(expenses) | Bloque C: la vista previa del formulario de movimientos usa aritmética exacta de `shared` (`convertAmount`) y las categorías archivadas se pueden editar (D6).                                                                                                                                                                      |
| `73384e2` ci            | Bloque D: workflow de GitHub Actions que corre `pnpm gate` con Postgres en cada push a `develop`, y script `pnpm db:migrate:prod` (respaldo en Neon + migraciones con la URL directa sin mostrarla).                                                                                                                                |
| `fc01039` ci            | Tras la review: `neonctl` fijado en 9.15.5 y el workflow con permisos `contents: read`.                                                                                                                                                                                                                                             |
| `6b81e4f` feat(auth)    | Bloque B, server: recuperación de contraseña (CU-13), tabla `password_reset_tokens` y migración `0006`, `forgot-password` y `reset-password`, y limpieza oportunista de tablas que crecen (refresh tokens vencidos y filas vencidas de `rate_limits`). Incluye `spec.md` y E2E.                                                     |
| `5755ee8` feat(client)  | Bloque B, client: pantallas "¿Olvidaste tu contraseña?" y nueva contraseña, y `catch` de red en `CheckEmailPage`.                                                                                                                                                                                                                   |
| Este cierre             | Docs: `decisiones.md`, `pendientes.md` y `spec.md` (CU-06 con categorías archivadas).                                                                                                                                                                                                                                               |

### Pendientes resueltos en esta sesión

| Pendiente                                                   | Resolución                                                                                                                                       |
| :---------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- |
| Botón "Ya verifiqué" (D1)                                   | 2026-12-11, `4aad1dd`                                                                                                                            |
| Un reenvío fallido borraba el token anterior y gastaba cupo | 2026-12-11, `4aad1dd`                                                                                                                            |
| El registro esperaba a Resend hasta 10 s (timeout)          | 2026-12-11, `4aad1dd` (5 s)                                                                                                                      |
| Log de error de envío duplicado entre registro y reenvío    | 2026-12-11, `4aad1dd`                                                                                                                            |
| `FormData` vacío en `CheckEmailPage`                        | 2026-12-11, `4aad1dd`                                                                                                                            |
| Sin test del 502 del reenvío                                | 2026-12-11, `4aad1dd`                                                                                                                            |
| Default de `NODE_ENV` (D8)                                  | 2026-12-11, `4aad1dd`                                                                                                                            |
| Rate limit con la base caída (D7)                           | 2026-12-11, `4aad1dd`                                                                                                                            |
| Preview del formulario de movimientos con float             | 2026-12-11, `224e95b`                                                                                                                            |
| Categorías archivadas no se podían editar (D6)              | 2026-12-11, `224e95b`                                                                                                                            |
| Recuperación de contraseña (D2 a D5)                        | 2026-12-11, `6b81e4f` + `5755ee8`                                                                                                                |
| Tablas que crecen (`refresh_tokens`, `rate_limits`)         | 2026-12-11, `6b81e4f`                                                                                                                            |
| Migraciones manuales antes de publicar                      | 2026-12-11, `73384e2` (script `pnpm db:migrate:prod`)                                                                                            |
| Sin CI                                                      | 2026-12-11, `73384e2` (`.github/workflows/gate.yml`)                                                                                             |
| Tareas de servicios M1 a M5 (hechas por vos)                | 2026-12-11: rotación de la contraseña de `hub_owner` y de los secretos JWT, orígenes de Google, Cloudinary y rama `backup-pre-0005` borrada (M5) |

### Publicación e infraestructura

- **Migración `0006`:** se aplicó con `pnpm db:migrate:prod`, su **primera corrida real**. Creó la rama de respaldo `backup-pre-migrate-20261211-2055` en Neon (sigue pendiente borrarla cuando producción esté estable; ver `pendientes.md`).
- **Incidente tras rotar la contraseña de `hub_owner`:** producción respondió brevemente "db down" porque el deployment en ejecución era anterior al cambio (usaba la contraseña vieja). Un redeploy lo arregló y `/health` volvió a `ok`. **Lección:** rotar en Neon → actualizar `DATABASE_URL` en Vercel → redeploy.
- **Primer run del CI:** el gate pasó en GitHub Actions al pushear a `develop` (run `48901916561`, 5 min 12 s). GitHub avisa que `actions/checkout@v4`, `actions/setup-node@v4` y `pnpm/action-setup@v4` apuntan al runtime Node.js 20, deprecado (pasó a `pendientes.md`, Baja).
- **Pruebas de humo en producción tras el deploy:** `/health` responde `ok`; `forgot-password` responde 202 y solo trae los headers `RateLimit` del limitador por IP; un token de reseteo inválido da 400; el hook de E2E (`/__e2e`) da 404; `/forgot-password` y `/reset-password` sirven la app (200).
- **Rama de respaldo `backup-pre-0005`:** borrada por el asistente después de que confirmaste que producción andaba bien (M5).

### Decisiones que tomaste vos

- **D1 a D8:** las decisiones del plan (botón "Ya verifiqué", link de recuperación de 30 min y de un solo uso, cierre de todas las sesiones, mismo mensaje siempre, cuentas de Google, categorías archivadas, rate limit mixto y `NODE_ENV` obligatorio) están en la Sesión 4, "Plan y decisiones para la sesión 5". Se ejecutaron tal cual.
- **Arranque:** pediste arrancar directamente con la sesión 5 mientras hacías tu parte en paralelo.
- **Servicios:** "Todo listo por mi lado, me falta solo el M7".

### Decisiones que tomó el asistente

- **Limpieza de tablas que crecen:** solo borra refresh tokens **vencidos**. Los rotados pero no vencidos se conservan, porque la detección de robo los necesita.
- **Diferencia de tiempo en `forgot-password`:** se acepta que una cuenta existente tarde más que una inexistente (manda un mail). Queda como tapón en `pendientes.md`.
- **Falla del limitador por cuenta en `forgot-password`:** responde el mismo 202 en silencio. Un 503 revelaría que la cuenta existe.
- **`CheckEmailPage`:** se sacó el `catch` defensivo que se había pensado agregar, porque `refreshSession` ya atrapa los errores de red.
- **Anti-enumeración (encontrado por el verificador, con test primero):** el limitador por cuenta de `forgot-password` no manda los headers `RateLimit` ni `Retry-After`; con ellos se distinguía una cuenta existente de una inexistente.
- **CI:** `neonctl` quedó fijado en 9.15.5 y el workflow con permisos `contents: read`, después de la review.

### Tests cambiados por cambio de requerimiento

- `categories.test.ts`: "una categoría archivada se puede editar (sigue archivada) pero no borrar → 404". Antes esperaba 404 al editar una archivada. Cambió por D6 (CU-06 dice "cualquier categoría"). Se agregó además un test de IDOR para el caso. Ninguna otra aserción se relajó.

### Review y verificación

- `gentle-ai-verify` en los bloques A y B. El de B encontró el problema de los headers del limitador (ver arriba).
- **Reviews nativas aprobadas:** `review-4660c75e1432ea54` (bloques A + C + D) y `review-8cc96d5e393fc5dc` (bloque B). Sus hallazgos no bloqueantes pasaron a [`pendientes.md`](./pendientes.md) ("Hallazgos de las reviews de la sesión 5").
- **Gate final:** shared 82, client 157, server 366, E2E 58/58, typecheck y lint.

---

## Sesión 4 — 2026-12-11

### Resumen

Se cerraron los pendientes de auth que venían de las sesiones 2 y 3 y se sumó la **verificación de email con Resend**: una cuenta con contraseña no puede usar la app hasta confirmar su correo. Se **reorganizó la documentación** (este archivo y `pendientes.md` reemplazan a `sesiones/`, `design/`, `plans/` y `tareas/`) y se **publicó en producción**, donde la probaste de punta a punta. Tras esa prueba hubo ajustes: límite de reenvíos por usuario, aviso de versión nueva de la PWA y confirmación de links ya usados.

Gate final: typecheck y lint pasan; tests unitarios shared 77, client 142, server 310; E2E 56/56 (Desktop + Mobile).

### Qué se hizo

| Commit                 | Qué cambió                                                                                                                                                                                                                                                             |
| :--------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `d36100c` fix(users)   | Una `CLOUDINARY_URL` inválida ya no tira abajo toda la API: `parseEnv` la cuenta como "no configurada" (con aviso, sin imprimir el valor; además tiene que parsear con `new URL`) y el SDK se carga recién en la primera subida de avatar.                             |
| `a9c0f27` fix(auth)    | Un logout y un refresh simultáneos del mismo token ya no borran todas las sesiones (el refresh responde 401 sin tocar la familia). Se loguean (sin tokens ni datos personales) el uso de la ventana de gracia y el borrado de la familia por reuso.                    |
| `b8145c6` feat(auth)   | Verificación de email para cuentas con contraseña: tabla `email_verification_tokens`, migración `0005`, endpoints `verify-email` y `resend-verification`, mailer con Resend, middleware `requireVerified` y arreglo del _pre-hijacking_ con Google. Incluye `spec.md`. |
| `3e2070a` feat(client) | Pantalla "Revisá tu correo" para usuarios sin verificar, ruta pública `/verify-email`, E2E del flujo y README.                                                                                                                                                         |
| `60f5401` docs         | Registro del resultado de la review nativa.                                                                                                                                                                                                                            |
| `52c9b80` docs         | Reorganización de la documentación (ver abajo).                                                                                                                                                                                                                        |
| `32d21bb` docs         | Sincronización de `spec.md`, `intent.md` y `README.md` con el código actual.                                                                                                                                                                                           |
| `c43862d` docs         | Formato de `decisiones.md`.                                                                                                                                                                                                                                            |
| `e8915ff` docs         | Se versiona `CLAUDE.md` y se resuelven las contradicciones spec vs código. Es el commit publicado en `production`.                                                                                                                                                     |
| `89480e2` feat(auth)   | Límite de reenvíos del mail de verificación por usuario: 60 s de espera + 5 por hora, con `requireAuth` antes del limitador.                                                                                                                                           |
| `31044ee` feat(client) | Aviso "Hay una versión nueva" de la PWA y confirmación cuando el link de verificación ya se usó con la sesión verificada.                                                                                                                                              |
| `24d73c7` docs         | Registro de la prueba en producción y de los ajustes posteriores.                                                                                                                                                                                                      |
| `f798652` docs         | Nota de que un reenvío fallido igual gasta el tope por hora. Es el último commit; `develop`, `production` y `main` quedaron iguales en él.                                                                                                                             |

### Pendientes resueltos en esta sesión

| Pendiente                                                           | Resolución                                                                                                                                                                                     |
| :------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDINARY_URL` inválida tiraba toda la API                        | 2026-12-11, `d36100c`                                                                                                                                                                          |
| R3-001: logout y refresh simultáneos borraban todas las sesiones    | 2026-12-11, `a9c0f27`                                                                                                                                                                          |
| R4-001: sin log de ventana de gracia ni de robo; sin tope de reusos | 2026-12-11, `a9c0f27` (logs agregados; el tope se decidió no hacerlo, ver abajo)                                                                                                               |
| R1-002: token vencido ya revocado no borra la familia               | 2026-12-11, `a9c0f27` (se decidió mantener el comportamiento)                                                                                                                                  |
| R3-002: falta test de token vencido reusado en la ventana de gracia | 2026-12-11, `a9c0f27`                                                                                                                                                                          |
| Mailer con Resend (verificación de email)                           | 2026-12-11, `b8145c6` + `3e2070a`                                                                                                                                                              |
| Push de `develop` y deploy (pendientes desde la sesión 2/1)         | Ya hechos en la sesión 3 (ver ahí)                                                                                                                                                             |
| Publicar la verificación de email                                   | 2026-12-11, `e8915ff` en `production` (después `f798652`): backup `backup-pre-0005` en Neon, migración 0005 aplicada, `APP_URL` y `RESEND_API_KEY` en Vercel, probado por vos de punta a punta |
| Review: el limitador de `resend` corría antes de `requireAuth`      | 2026-12-11, `89480e2`                                                                                                                                                                          |

### Publicación e infraestructura

- **Producción:** publicada en `e8915ff` y más tarde en `f798652` (fast-forward de `develop` a `production`, después `main`).
- **Neon:** antes de aplicar la migración `0005` se creó la rama de respaldo `backup-pre-0005`; la migración se aplicó a la rama `production` con la URL **directa**. Sigue pendiente borrar el respaldo (ver `pendientes.md`).
- **Vercel:** `APP_URL` la cargó el asistente, `RESEND_API_KEY` la cargaste vos y se confirmó `NODE_ENV=production`.
- **Resend:** el dominio `matuserafini.com` está verificado.
- **Operación desde la sesión:** el asistente ahora maneja Neon y Vercel con `npx neonctl` / `npx vercel` (ya iniciaste sesión en esta máquina). Las connection strings nunca se imprimen: se pasan a los comandos por variables de entorno.
- **`vercel link` ensucia `.gitignore`:** agrega `.vercel` y una regla amplia `.env*` que ignoraría `.env.example`. Hay que revertirlo después de linkear.
- **Review nativa:** necesita el archivo global de ruteo de modelos `C:\Users\mateo\.gentle-shell\gentle-ai\models.json` (creado como copia del perfil Claude-Pro). Reviews aprobadas: `review-1b3c0e70cf985771` (verificación de email) y `review-12733bb27cbb979c` (límite de reenvíos).
- **Prueba en producción (vos):** llegó el mail, el link verificó y el reenvío anduvo. La primera vista rota fue el bundle viejo de la PWA en caché, y de ahí el aviso de versión nueva.

### Decisiones que tomaste vos

1. **Delegar el punto de la `CLOUDINARY_URL` y el grupo de auth (R3-001, R4-001, R1-002, R3-002)** al asistente; los otros dos puntos (rotar secretos, orígenes de Google, limpieza de Cloudinary) los ibas a hacer vos.
2. **Commitear los cambios de auth y luego arrancar con Resend.**
3. **Verificación de email, respuestas del formulario:**
   - Acceso sin verificar: **nada**; inicia sesión pero solo ve la pantalla "Revisá tu correo" (con reenviar y cerrar sesión).
   - Cuentas existentes: **marcarlas como verificadas en la migración**.
   - Remitente: `Modular Hub <no-reply@matuserafini.com>`.
   - Vencimiento del link: **1 hora**.
   - Recuperación de contraseña: **más adelante, como trabajo aparte**.
   - La cuenta de Resend con el dominio verificado y la API key ya estaba lista.
4. **Cambio de requerimiento en los tests (S10):** "Es un cambio de requerimiento por la implementación de verificación de email con Resend. Actualizá los helpers para que los tests existentes (que prueban otras features) trabajen con usuarios ya verificados, y modificá o agregá los tests de registro/auth que hagan falta para validar el nuevo flujo (que el usuario quede bloqueado hasta verificar)." Por eso dos tests de `users.test.ts` pasaron a esperar `emailVerified: true` (con ese helper, un usuario que llega a `/users/me` está verificado por fuerza) y los fixtures del client usan `emailVerified: true` por defecto. Ninguna otra aserción se relajó.
5. **Review nativa:** primero se rechazó el consentimiento para los dos trabajos de auth; después pediste crear el `models.json` global como copia del perfil Claude-Pro para poder correrla.
6. **Reorganización de la documentación:**
   1. `tareas/` pasa a ser **temporal y fuera del repo**: el seguimiento de un trabajo en curso vive en una carpeta `odd/` ignorada por git. Al cerrar el trabajo, lo que importa va a `decisiones.md` / `pendientes.md` y el archivo se borra.
   2. Cuando un ítem de `pendientes.md` se resuelve, **se borra de ahí** y su resolución (fecha + commit) se anota en la sesión de `decisiones.md`.
   3. `decisiones.md` lista las sesiones **de la más nueva a la más vieja**.
   4. Se borran `design/` y `plans/`; las decisiones que seguían vigentes se rescataron en la Sesión 1.
   - Motivo: querías un solo archivo con todas las decisiones, otro con las cosas pendientes, y no usabas `design/` (solo sirvió para planificar la primera implementación) ni entendías `tareas/`.
7. **Contradicciones spec vs código** (2026-12-11; se corrigió `spec.md`, sin tocar el código):
   - **Seed de desarrollo:** se saca del spec. Se quitaron las menciones a `seed.ts` (§1.1 y §1.2); queda `seed-e2e.ts`.
   - **Nombres de campos de la API:** el spec se corrige a camelCase (`baseCurrency`, `cardPaymentMode`, `iibbRate`, `avatarUrl`, `groupName`, `frequencyType`, `targetDays`, `date` en el toggle de hábitos). El JSON de la API usa camelCase y la base de datos snake_case, y §3 lo aclara.
   - **Qué gana ante una diferencia código/spec:** preguntar siempre. `Documents/README.md` ahora dice que, sin decisión registrada, se pregunta; lo decidido se anota en `decisiones.md` y se corrige el que estaba mal.

### Decisiones que tomó el asistente

- **Sin tope de reusos por token (R4-001):** requeriría una columna nueva (migración). Los reusos ya están acotados por el rate limit del refresh (`AUTH_RATE_LIMIT_MAX` × 10 cada 15 min por IP) y por la ventana de 30 s; los logs nuevos dan datos para revisarlo.
- **R1-002, mantener el comportamiento:** un token vencido revocado responde 401 sin borrar la familia. El `exp` del JWT es igual al `expires_at` guardado, así que `verifyRefreshToken` lo rechaza antes de ir a la base; esa rama solo cubre desvíos de reloj o de datos, y la señal de un token de 30 días no justifica desloguear todos los dispositivos. Se fijó con el test de R3-002 (que ya pasaba en la base).
- **Contrato técnico de la verificación de email:**
  - Un usuario con contraseña sin verificar igual obtiene sesión (register, login y refresh devuelven `user.emailVerified: false`). Todos los routers privados (`/users`, `/expenses`, `/habits`, `/exchange-rates`) responden **403 `EMAIL_NOT_VERIFIED`** ("Verificá tu email para continuar.") mediante un middleware `requireVerified` después de `requireAuth`. Cuesta una consulta por request, pero no hay claim en el JWT que quede viejo. `/auth/*` no se ve afectado.
  - Tabla `email_verification_tokens` (`id`, `user_id` con borrado en cascada, `token_hash` único, `expires_at`, `created_at`). El token son 32 bytes aleatorios en base64url y solo se guarda su SHA-256. Emitir uno nuevo borra los anteriores del usuario; usarlo lo borra (un solo uso).
  - Migración `0005`: crea la tabla y marca como verificadas todas las cuentas existentes.
  - `POST /auth/verify-email` (público, con rate limit `verify`): válido → 200 `{ emailVerified: true }`; desconocido, usado o vencido → 400 `INVALID_TOKEN` sin cambiar nada. `POST /auth/resend-verification` (requiere access token, rate limit `resend`): 204; ya verificado → 204 sin enviar; sin mailer → 503.
  - Registro: el mail se envía dentro de la request, después del commit. Si falla el envío, el registro igual responde 201 y se loguea el error sin el token; si falla un reenvío se responde 502 `UPSTREAM_ERROR` (mismo patrón que la subida de avatar).
  - Mailer inyectable (`AppDeps.mailer`) con implementación real por `fetch` a la API de Resend, sin dependencia nueva. Sin `RESEND_API_KEY`: en desarrollo se loguea el link, en producción se loguea un aviso sin el link.
  - Variables: `RESEND_API_KEY`, `MAIL_FROM`, `APP_URL` (por defecto, el primer origen de `CORS_ALLOWED_ORIGINS`). El link es `${APP_URL}/verify-email?token=…` y el mail está en español.
  - Hook de E2E: con `E2E_HOOKS=1` y `NODE_ENV !== 'production'` se monta `POST /api/v1/__e2e/verify-email`; nunca existe en producción. El `webServer` de Playwright fija `RESEND_API_KEY=''` para no mandar mails reales.
  - Los esquemas de verificación se movieron a `@hub/shared`.
- **Arreglo del _pre-hijacking_ (encontrado por el verificador):** si alguien registra primero el email de la víctima con contraseña, y la víctima después entra con Google, la cuenta se vinculaba y el atacante conservaba su contraseña. Ahora vincular Google a una cuenta con contraseña sin verificar **borra esa contraseña y sus refresh tokens**. Se vio el RED ("expected 200 to be 401") y después el GREEN.

### Review y verificación

- `gentle-ai-verify`: S1 a S11 de la verificación de email pasan; se agregó el test de verificación concurrente (pasa: el consumo es atómico). `db:generate` no detecta diferencias de esquema.
- **Review nativa aprobada** (`review-1b3c0e70cf985771`, base `a9c0f27`, commits `b8145c6` + `3e2070a`, lentes risk/resilience/readability/reliability), después de crear el `models.json` global.
- Sus hallazgos no bloqueantes y los dos avisos del verificador (default de `NODE_ENV`, dos reenvíos en paralelo) pasaron a [`pendientes.md`](./pendientes.md).

### Incidentes

- La review nativa no tenía modelos configurados: se creó el `models.json` global copiando el perfil Claude-Pro, a pedido tuyo.

### Ajustes tras probar en producción

Probaste la verificación en producción: llegó el mail, el link verificó y el reenvío anduvo. La primera vista rota (Hub con "No se pudo cargar") era la PWA corriendo el bundle viejo en caché. Tus decisiones:

1. **Reenvío:** "60 s de espera + 5 por hora". El server lo exige por usuario (`requireAuth` antes de cualquier límite, 429 con `Retry-After`) y el botón muestra la cuenta regresiva.
2. **Link ya usado con sesión verificada:** "Tu email ya está verificado." con botón "Ir al Hub".
3. **Versión nueva de la PWA:** aviso "Hay una versión nueva" con "Recargar" (recarga solo al tocarlo) y "Descartar". El asistente escribió un hook propio en vez de `virtual:pwa-register`, porque este exige la dependencia `workbox-window`.
4. El link que abre la app instalada en vez del navegador se deja como está.

Tests cambiados por el cambio de requerimiento (1): los de reenvío avanzan el reloj 61 s antes de reenviar, y el E2E de registro verifica que el botón muestre la cuenta regresiva en vez de reenviar.

### Sincronización de `spec.md`, `intent.md` y `README.md`

A pedido tuyo, se actualizaron los tres documentos contra el código y estas decisiones. Solo se cambió lo que el código y una decisión registrada respaldan; las contradicciones sin decisión quedaron en [`pendientes.md`](./pendientes.md).

- **`spec.md` §1:** estado (v1 publicada), stack de despliegue (Vercel + esbuild + _Build Output API_, `server/src/vercel.ts`, sin `api/index.ts`, Node 26, región `gru1`), driver `pg` con URL _pooled_ de Neon (ya no "Neon Serverless"), regla de despliegue y estructura de carpetas real (`core/`, `modules/health`, `db/` con migraciones `0000`–`0005`, `shared/`, `e2e/`, `scripts/`, `docker/`).
- **`spec.md` §2:** tabla `rate_limits`, nota sobre `revoked_at` (ventana de gracia; logout y robo borran filas), TTL de la cotización en 60 min.
- **`spec.md` §3:** cookie del refresh, códigos de error, filtro de orígenes (`403 FORBIDDEN_ORIGIN`), rate limit en Postgres y `trust proxy`, `GET /health`, respuestas de register/google/logout, límites del avatar, overflow de `base_amount`, `otherCurrencies`, `RATE_UNAVAILABLE` y `stale`, `meta.date` de hábitos.
- **`spec.md` §4–§6:** contraseña de 8 a 72, login sin revelar emails, Google ya vinculado, monedas base soportadas, reglas de snapshot y de rachas, PWA y diseño, estrategia y conteos de tests, flujos E2E reales y gate con `shared/` y `e2e/`.
- **`intent.md`:** estado, Resend ya dentro de v1 (verificación obligatoria; queda para después la recuperación de contraseña), multimoneda con alcance real (base ARS + USD, dólar oficial con impuestos de tarjeta), hosting y roadmap (Fases 0 a 4 completas).
- **`README.md`:** solo dos líneas de la estructura del server (middleware `require-verified` y verificación de email en `auth/`); el resto ya era coherente.
- Sin commit; no se resolvió ningún pendiente.

### Plan y decisiones para la sesión 5

Pediste un plan general para lo de prioridad Alta y Media, separado entre lo que hace el asistente y lo que tenés que hacer vos, y documentar la deuda técnica de lo que queda como "tapón". El plan completo vive en [`pendientes.md`](./pendientes.md) ("Plan para la sesión 5") y los tapones en "Deuda técnica asumida". Decisiones que tomaste vos (2026-12-11):

- **D1, botón "Ya verifiqué":** sí.
- **D2, link de recuperación de contraseña:** vence a los 30 minutos y sirve una sola vez.
- **D3, cambio de contraseña:** se cierran todas las sesiones en todos lados y se entra con la contraseña nueva.
- **D4, pedir recuperación:** responde siempre el mismo mensaje ("Si existe una cuenta con ese email, te mandamos un link"), exista o no la cuenta.
- **D5, cuentas de Google sin contraseña:** pueden usar la recuperación para crear una (el link prueba que el mail es suyo).
- **D6, categorías archivadas:** se pueden editar; se corrige el código para cumplir CU-06.
- **D7, rate limit con la tabla caída ("Mixto"):** en los endpoints que mandan mails (reenviar verificación y pedir recuperación) responde 503 sin mandar nada; login, registro y refresh siguen dejando pasar como hoy; cada falla del limitador se loguea (JSON con `event`, sin datos personales).
- **D8, `NODE_ENV`:** el server no arranca si falta en un entorno desplegado (más seguro que adivinar).

---

## Sesión 3 — 2026-12-11

### Resumen

**La app quedó publicada y en uso diario** en **https://modular-hub.matuserafini.com**: Vercel para el frontend y la API, y Neon para la base de datos. Se resolvió el bloqueante de la función de Vercel, que venía desde la sesión 1. También se actualizaron todas las dependencias, Node incluido, y se probó la PWA en un iPhone real.

Las tres ramas (`develop`, `production`, `main`) quedaron iguales y pusheadas. Cada push a `production` se despliega solo.

Gate en local: typecheck y lint pasan. Tests unitarios: shared 75, client 116, server 259. E2E: 54/54 (Desktop + Mobile). `pnpm build:vercel` también pasa.

### Qué se hizo

| Commit          | Qué cambió                                                                                                                                                                                                                                                                                  |
| :-------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `8186e77` build | La API se empaqueta con **esbuild** en un solo archivo ESM y se publica con la _Build Output API_ de Vercel. Se agregaron `scripts/build-vercel.mjs` y `server/src/vercel.ts`, y se borró `api/index.ts`. Se resolvió así el problema de imports sin extensión y de `@hub/shared` en `.ts`. |
| `36ed49c` build | Vercel instala con `NODE_ENV=development`. Con `NODE_ENV=production`, pnpm salteaba las devDependencies y el build fallaba.                                                                                                                                                                 |
| `e17c079` build | **Node 26 LTS** (`engines` 26.x, runtime `nodejs26.x`), pnpm 12.29 y dependencias al día: helmet 9, express-rate-limit 8.7, react-router 8.5, jsdom 31, @types/node 26, entre otras. TypeScript queda en 6.0 a propósito, porque typescript-eslint todavía no soporta TS 7.                 |
| `6203c5c` docs  | README con "Probala online" y "Cómo se publica", spec con el dominio de producción, regla de despliegue en `CLAUDE.md` y el registro de esta sesión.                                                                                                                                        |

#### Infraestructura

- **Neon:** proyecto `utilities-modular-hub` (Postgres 17, `aws-sa-east-1`, base `hub`).
  - Rama `production`, usada por la app con la URL _pooled_.
  - Rama `preview`, para los deploys de preview.
  - Las 5 migraciones se aplicaron con la URL directa.
  - Al final de la sesión se **vació** la base de las dos ramas, a pedido, para empezar el uso real. Se conservaron las tablas y el registro de migraciones.
- **Vercel:** proyecto `utilities-modular-hub`, conectado a GitHub.
  - Región de la función: `gru1` (São Paulo).
  - _Production branch_: `production`.
  - _Ignored Build Step_: solo construye `production`.
  - _Deployment Protection_ estándar: las URLs de cada deploy piden login de Vercel, pero el dominio público no.
- **Dominio:** compraste `matuserafini.com` y apuntaste el subdominio `modular-hub.matuserafini.com` al proyecto. El dominio `utilities-modular-hub.vercel.app` ya no está asignado. `CORS_ALLOWED_ORIGINS` se actualizó al subdominio nuevo.
- **Variables cargadas por vos:** `GOOGLE_CLIENT_ID`, `VITE_GOOGLE_CLIENT_ID` y `CLOUDINARY_URL`.
- **Variables cargadas por el asistente:** las demás (base de datos, secretos JWT generados al azar, CORS, `NODE_ENV`, rate limit).

#### Pruebas en producción

- Health de la API con la base arriba.
- Registro y login con email.
- Subida de avatar a Cloudinary.
- Runtime Node 26.
- **Probado por vos en iPhone:**
  - login desde Safari;
  - instalada como app, la sesión se conserva al cerrarla y abrirla;
  - cerrar sesión y volver a entrar funciona;
  - **login con Google desde el teléfono funciona**.

### Decisiones que tomaste vos

1. Desplegar en **Vercel + Neon**, con todo lo publicado basado en la rama `production`.
2. Por ahora las tres ramas son **clones de `develop`**.
3. Actualizar **todas** las dependencias, Node 26 incluido.
4. Vaciar la base de producción para empezar el uso diario.
5. **Dominio propio:** `modular-hub.matuserafini.com`.

### Decisiones que tomó el asistente

- **Empaquetar con esbuild + Build Output API** en lugar de pasar todo el server a `NodeNext` con extensiones `.js`. Es un cambio mucho más chico y no toca el código de la app.
- **Ignored Build Step:** `develop` y `main` no despliegan, para no gastar builds ni crear previews con la base de preview sin querer.
- **TypeScript 6.0 en vez de 7:** el lint dejaría de funcionar con TS 7.
- **Rollback de emergencia:** se hizo cuando la variable pública del cliente de Google tenía cargado el _client secret_ (ver "Incidentes").

### Incidentes

- **`CLOUDINARY_URL` mal cargada:** tenía el prefijo `CLOUDINARY_URL=` o comillas. El SDK de Cloudinary lee la variable al importarse y, si es inválida, **tira abajo toda la API** (500 en todo), no solo la subida de fotos. Se corrigió el valor. _Resuelto en el código en la Sesión 4 (`d36100c`)._
- **Client secret de Google en `VITE_GOOGLE_CLIENT_ID`:** las variables `VITE_*` terminan en el JS público, así que el secreto quedó expuesto. Se hizo rollback, reseteaste el secreto en Google Cloud y se cargó el Client ID correcto. Se verificó el bundle final: no contiene `GOCSPX`.
- **"OAuth client was not found" (401 invalid_client):** el Client ID era el correcto. Se resolvió del lado de Google Cloud: tiempo de propagación y configuración de la pantalla de consentimiento. El flujo de Google (popup con ID token) **no usa redirect URIs**; solo hacen falta los orígenes JavaScript autorizados.
- **Secretos visibles en la conversación:** la contraseña de Neon y los secretos JWT aparecieron en el transcript de la sesión (ver la rotación en `pendientes.md`).

---

## Sesión 2 — 2026-12-10

### Resumen

La sesión arrancó con una **auditoría completa** del proyecto en `develop` (código contra `spec.md`, seguridad, calidad y gate). Siguió con los arreglos que salieron de ahí, un **rediseño de toda la suite de tests**, dos **bugs de sesión** que encontraron esos tests nuevos y una **reorganización de carpetas**. Cerró con dos opiniones de arquitectura: la estructura del repo y si un monorepo sirve para web más una app nativa.

Todo quedó commiteado en `develop` (10 commits; el push se hizo en la sesión 3). El gate completo pasa:

| Suite                             | Sesión 1 | Sesión 2 |
| :-------------------------------- | -------: | -------: |
| shared (Vitest)                   |       58 |       75 |
| server (Vitest)                   |      202 |      259 |
| client (Vitest)                   |       79 |      116 |
| E2E Playwright (Desktop + Mobile) |       39 |       54 |

Además pasan el typecheck de los 4 proyectos, el lint y el build del client.

### Cómo se trabajó

- **Auditoría solo de lectura**, con un subagente de exploración y archivo y línea de cada hallazgo. Resultado: ningún problema crítico ni alto, 3 medios y unos 15 bajos.
- **Test primero:** en cada arreglo se vio primero el test fallando (RED) y después pasando (GREEN).
- **Cambios de seguridad:** el filtro de orígenes y la ventana de gracia del refresh llevaron un verificador independiente y una **review nativa** (RDD), las dos aprobadas.
- **Rediseño de tests:** dos auditorías en paralelo (server + shared y client + E2E) y después dos subagentes escritores en paralelo, cada uno con sus archivos permitidos y su propia base de datos (`hub_e2e` para los E2E).
- **Entorno:** el gate se corrió en una copia temporal porque Node no podía leer los enlaces de pnpm desde la sesión del asistente.

### Qué se hizo

| Commit                   | Qué cambió                                                                                                                                                                                         |
| :----------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `d8f9b03` feat(expenses) | El reporte mensual devuelve `otherCurrencies`: un total por cada otra moneda base, sin convertir, y la pantalla los lista en "Otras monedas base". Se agregó la regla a CU-09.                     |
| `684dd26` fix(server)    | Nuevo `origin-guard`: responde 403 a orígenes fuera de `CORS_ALLOWED_ORIGINS` que tampoco son el propio dominio de la API. Antes `cors()` solo omitía los headers y la request se ejecutaba igual. |
| `15a1d32` fix(expenses)  | Un movimiento cuyo monto convertido no entra en `NUMERIC(14,2)` devolvía 500. Ahora es 400 con un mensaje claro, calculado con aritmética exacta (BigInt).                                         |
| `4b87f55` docs           | Corregido el comentario de `SUPPORTED_CURRENCIES`: EUR no admite tasa manual, porque la multimoneda es solo ARS + USD.                                                                             |
| `2a69e9c` test           | Rediseño de la suite (detalle abajo).                                                                                                                                                              |
| `f05b5dc` chore          | Tu cambio en `.gitignore` (`.claude`).                                                                                                                                                             |
| `696b4e0` fix(auth)      | Logout con un 500 del servidor: la sesión local se cierra igual y no queda un error sin manejar.                                                                                                   |
| `83424f1` fix(auth)      | Ventana de gracia de 30 s para un refresh token recién rotado, y `keepalive` en el refresh del client. El logout y la detección de robo ahora borran los tokens.                                   |
| `5f3c4a0` refactor       | `server/src/shared` y `client/src/shared` se renombraron a `core/`, para no confundirlos con el paquete `@hub/shared`.                                                                             |
| `9a4e221` docs           | Índice `Documents/README.md`, seguimiento de tareas movido a `Documents/tareas/` y `.hallmark/` ignorado.                                                                                          |

#### Hallazgos de la review nativa del reporte y el filtro de orígenes

Cinco observaciones no bloqueantes, todas atendidas en esta sesión:

- **Filtro de orígenes:** el origen propio se arma con `req.protocol` y el header `Host`, y ambos dependen de `trust proxy`. Es defensa en profundidad, sin exploit alcanzable; la dependencia quedó documentada en el middleware y se agregó el test del origen sin `X-Forwarded-Proto`.
- **Comentario de `excludedCount`:** estaba incompleto, porque los movimientos de otra moneda base también se totalizan aparte en `otherCurrencies`.
- **Test con dos monedas base distintas:** se agregaron tests de server y de client que cubren el agrupado por moneda y el orden.

#### Rediseño de tests (`2a69e9c`)

- **Mock de API estricto en el client:** un pedido sin mock ahora hace fallar el test. Antes devolvía 404 en silencio y había tests que pasaban por accidente.
- **Asserts corregidos:**
  - `toThrow()` genéricos reemplazados por el código de error esperado.
  - `toMatchObject` reemplazado por `toEqual` donde un campo filtrado tiene que hacer fallar el test.
  - Fuera los selectores por clase CSS o por posición y los inserts directos a la base.
  - Corregidos nombres que no coincidían con lo que probaba cada test.
- **Casos nuevos:**
  - 401 sin token en todos los endpoints privados.
  - Que un pedido rechazado no cambie lo guardado.
  - Límites de validación.
  - Mensajes de error en la UI.
  - Sesión que expira mientras el usuario usa la app.
  - Flujos E2E de CU-04, CU-07, CU-09 y CU-11, y la persistencia de las preferencias de tarjeta.
- **Tests quitados (2), los dos cubiertos por otro:**
  - el de cambio de moneda base en `reports.test.ts`;
  - "origen no permitido no recibe ACAO", que quedó dentro del test del 403.
- **Producción:** solo se agregó un `aria-label` en la lista de categorías, para que los E2E la encuentren.
- **Regla aplicada:** los tests nunca se relajan ni se saltean para hacerlos pasar; un test quitado tenía que ser redundante o no funcional, con su regla cubierta en otro lado.

### Decisiones que tomaste vos

1. **Auditoría completa en solo lectura** (código contra spec, seguridad, calidad y gate).
2. **Movimientos de otra moneda base:** opción A, totales por moneda sin convertir. Se descartó convertir a la moneda actual, por las cotizaciones mezcladas, y recalcular, por ser destructivo.
3. **Overflow de `base_amount`:** rechazar con 400 (`VALIDATION_ERROR` con mensaje claro, al crear y al editar, con tasa manual o automática), sin migración.
4. **Bug de logout:** cerrar la sesión local aunque el servidor falle.
5. **Bug del refresh abortado:** opción C, ventana de gracia en el server más `keepalive` en el client. **Esto cambia la regla de reuso de `spec.md`:** un token rotado hace menos de 30 s se acepta otra vez. Fuera de la ventana, el reuso sigue revocando toda la familia.
6. **Ordenamiento del repo:** ignorar `.hallmark/`, índice de `Documents/` y renombrar los `shared` internos a `core/`. Se descartó ocultar carpetas en VS Code.
7. **Commits por unidad de trabajo en `develop`**, sin push.
8. **Revisar y mejorar los tests:** rediseñar los ambiguos, agregar los que falten y quitar los no funcionales.

### Decisiones que tomó el asistente

- **Filtro de orígenes:** acepta también el propio origen de la API (protocolo + `Host`), para que producción en Vercel no dependa solo de la lista. Esa dependencia de `trust proxy` quedó documentada en el código.
- **Ventana de gracia:** el logout y el robo **borran** los tokens en vez de marcarlos revocados. Así ninguno de los dos entra nunca en la ventana.
- **Tests que cambiaron porque cambió la regla:**
  - "rota: … revoca la anterior" ahora verifica el 401 después de los 31 s;
  - "reusar un refresh ya rotado…" pasó a usar más de 30 s.

  En los dos casos cambió la regla aprobada, no se relajó el test.

- **`odd/tasks` → `Documents/tareas/`.** Esa movida quedó dentro del commit de `refactor` (`5f3c4a0`) en vez del de `docs`. El contenido es correcto. (En la Sesión 4 esta carpeta se eliminó: ver allí.)

### Incidentes

- **pnpm desde la sesión del asistente:** el ejecutable de pnpm estaba roto y Node no podía leer los enlaces de pnpm (Windows los marca como "punto de montaje no confiable"). Se resolvió con una copia temporal instalada con `--config.node-linker=hoisted --config.inject-workspace-packages=true`, sin tocar el repo. En tu terminal, `pnpm gate` funciona normal.
- **Bloqueos por tu `pnpm dev`:** con el servidor de desarrollo corriendo, Windows no dejó renombrar las carpetas (se movieron archivo por archivo) y los E2E se conectaron a ese servidor (rate limit de `hub_dev`). Al pararlo pasaron 54/54. Quedaron cuentas `@example.com` en `hub_dev`.
- **Reviews nativas:** la primera no arrancó porque faltaba asignar el modelo de `review-risk`; lo configuraste vos. Las tres reviews salieron aprobadas: `review-e8a2a9224d743cae` (reporte y filtro de orígenes), `review-c4dcc295be300134` (ventana de gracia) y `review-15424b0ad2d179fd` (reordenamiento). La de la ventana de gracia dejó cinco observaciones (R1-001 aceptada como tradeoff; R1-002, R3-002 y R4-001 sobre vencimiento y observabilidad; R3-001 sobre logout simultáneo), todas resueltas o decididas en la Sesión 4.

### Opiniones de arquitectura (resumen)

- **Estructura del repo:** no estaba desordenada, es un monorepo. Lo que confundía eran las carpetas locales de herramientas, las tres carpetas llamadas `shared` (ya corregido) y la falta de un índice de documentación (ya agregado). pnpm solo suma `pnpm-lock.yaml` y `pnpm-workspace.yaml`.
- **Monorepo para web más app nativa:** recomendado. Monorepo no es "todo en el cliente": la API REST ya existe y concentra la lógica. Una app nativa sería un paquete `mobile/` que consume la misma API y reusa `@hub/shared`. Los requisitos para ese momento están en `pendientes.md` (sección Futuro).

---

## Sesión 1 — 2026-12-09

### Resumen

Se pasó de un repo solo con documentación a la **aplicación base terminada**: M0 a M10 completos y, de M11, el Hub, la PWA y la auditoría de diseño. Todo quedó pusheado en `develop`, `production` y `main`. El gate completo pasa: typecheck + lint + **339 tests de Vitest** (58 shared, 79 client, 202 server) + **39 tests E2E** de Playwright en Desktop y Mobile. Faltaba solo el deploy (Neon + Vercel), que se hizo en la Sesión 3.

### Cómo se trabajó

1. **Planificación** (skill de brainstorming): se leyeron `CLAUDE.md`, `intent.md` y `spec.md` y se armó el plan de 12 módulos verticales (cada uno con API + UI + tests, cerrado con gate y commit).
2. **Estrategia de ramas** acordada: `develop` → `production` → `main` (ver abajo).
3. **M0** se hizo con plan detallado y revisión final de un revisor independiente. **Desde M1** se implementó directo desde el diseño, a pedido, para ahorrar consumo: TDD (test primero), gate y commit por módulo, sin revisor independiente.
4. Cada módulo se pensaba para entrar en una sesión de trabajo, por el límite de uso: debía terminar estable (gate en verde + commit) para que cortar entre módulos nunca dejara trabajo a medias. Anti-objetivos: módulos con backend sin UI probada durante muchas sesiones, tests relajados para pasar el gate y un plan gigante escrito de una vez.

### Qué se construyó, módulo por módulo

| Módulo                        | Qué quedó funcionando                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| :---------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M0 · Base**                 | Monorepo pnpm (`client`, `server`, `shared`), TypeScript estricto, ESLint, Prettier, Postgres en Docker (`hub_dev` y `hub_test`), Express con `GET /api/v1/health`, errores con formato estándar, helmet, CORS con allowlist, límite 100 kb, Vite + React + Tailwind, Vitest, Playwright Desktop/Mobile, `pnpm gate`. Revisión independiente: se corrigió el pool de Postgres (listener de errores y timeout de queries).                                                                                                                                                                                                                                  |
| **M1 · Auth API**             | Tablas `users`, `refresh_tokens`, `user_modules`, `expense_categories`. Registro con seeding atómico (11 categorías + 2 módulos en una transacción), login (mensaje y tiempo iguales exista o no el email), refresh con rotación y detección de reuso, logout, middleware `requireAuth`, rate limiting **guardado en Postgres** (tabla extra `rate_limits`, columnas `key`, `hits`, `reset_at`) para respetar el backend stateless. Límite por ruta (`register`, `login`, `refresh`) de `AUTH_RATE_LIMIT_MAX` (default 20) cada 15 min por IP. Colores de las categorías sembradas: elección propia (`server/src/modules/expenses/default-categories.ts`). |
| **M2 · Shell**                | Router, sesión en memoria con refresh automático (un solo refresh aunque fallen varias requests juntas; reintento único ante 401), login y registro (envía la zona horaria), sidebar fijo en Desktop y off-canvas en Mobile (cierra con toque afuera y `Escape`).                                                                                                                                                                                                                                                                                                                                                                                          |
| **M3 · Perfil y módulos**     | `GET/PATCH /users/me`, activar/desactivar módulos, pantalla de perfil (nombre, moneda, zona horaria, tema claro/oscuro), pantalla de módulos; el sidebar y las rutas respetan los módulos activos.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **M4 · Google y avatar**      | `POST /auth/google` (verifica el idToken contra las claves de Google, vincula cuentas por email, crea usuario nuevo con seeding), botón oficial de Google, subida de foto a Cloudinary (máx. 2 MB, tipo real detectado por bytes). Probado con servicios simulados (el E2E de Google no hace login real; el endpoint se prueba en integración con el verificador mockeado).                                                                                                                                                                                                                                                                                |
| **M5 · Categorías**           | CRUD con archivado si tienen movimientos (CU-05, CU-06, CU-07, con protección IDOR), catálogo oficial de 40 íconos de Lucide en `shared/src/categories.ts`, pantalla con pestañas Gastos/Ingresos, selector de ícono y color (paleta sugerida de 12 colores; la API acepta cualquier `#RRGGBB`, guardado en minúsculas). Se creó la tabla `transactions` acá.                                                                                                                                                                                                                                                                                              |
| **M6 · Movimientos**          | CRUD en moneda base con montos `NUMERIC` exactos (nunca float), "hoy" según la zona horaria del usuario, filtros por mes/tipo/categoría, compositor inline (`+ Nuevo movimiento`), listado mensual, descripción opcional (muestra la categoría si es `null`). Tests de precisión monetaria e IDOR.                                                                                                                                                                                                                                                                                                                                                         |
| **M7 + M7b · Multimoneda**    | Cache de cotización en DB (tabla `exchange_rates_cache`, TTL 60 min, fallback a la última si DolarApi falla, 503 `RATE_UNAVAILABLE` si no hay nada y la UI pide tasa manual). Tras tu aclaración: oficial + impuestos de tarjeta con desglose guardado en `exchange_rate_details`, preferencias `card_payment_mode` e `iibb_rate`, tasa manual opcional. Cálculo exacto (BigInt) en `shared`, reproduce tu ejemplo al centavo (USD 10 → $ 20.377,41). `GET /exchange-rates`, snapshot al crear/editar y equivalente en vivo en el composer.                                                                                                                |
| **M8 · Reporte**              | `GET /expenses/reports/monthly`: ingresos, gastos, balance y totales por categoría con porcentaje, calculados en SQL; selector de mes (por defecto el mes actual en `users.timezone`). Tarjetas de resumen y barras por categoría en la pantalla de Gastos.                                                                                                                                                                                                                                                                                                                                                                                                |
| **M9 · Hábitos API**          | Tablas `habits` y `habit_logs`, rachas como función pura testeada primero (diarios y semanales; el día en curso no corta la racha; borde de medianoche con timezone), CRUD, toggle que rechaza días futuros según la zona horaria del usuario.                                                                                                                                                                                                                                                                                                                                                                                                             |
| **M10 · Hábitos UI**          | Tarjetas con check de un toque, matriz de 7 días clickeable, rachas, alta/edición/archivado, días específicos.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **M11 · Hub**                 | Resumen con el balance del mes y los hábitos que tocan hoy (check de un toque, "X de Y hechos"); cada bloque aparece solo si su módulo está activo. Botón flotante de acción rápida en Mobile (nuevo movimiento o marcar hábitos), que se oculta mientras hay un formulario abierto. `/expenses?nuevo=1` abre el compositor directo.                                                                                                                                                                                                                                                                                                                       |
| **M11 · PWA**                 | `manifest.webmanifest`, íconos 192/512, _maskable_ y `apple-touch-icon` (generados desde `client/public/icon.svg` con `scripts/render-icons.mjs`), meta tags de iOS/Android y service worker con `vite-plugin-pwa` que cachea solo la app, nunca la API. El service worker existe solo en el build de producción.                                                                                                                                                                                                                                                                                                                                          |
| **M11 · Auditoría de diseño** | `/hallmark audit` sobre `client/` (análisis estático + capturas de todas las pantallas en Desktop, Mobile, claro y oscuro). Resultado y correcciones abajo.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

### Estrategia de ramas (acordada con vos)

- **`develop`:** toda la implementación se hace acá; cada módulo cerrado es uno o más commits.
- **`production`:** recibe `develop` cuando se decide publicar (merge fast-forward). Es la rama que despliega Vercel.
- **`main`:** clon de `production` para la cara pública del repo; puede llevar commits extra solo de documentación (README, descripción). Se actualiza mergeando `production`.
- Idealmente las tres apuntan al mismo contenido, salvo esos extras de `main`. Nunca se trabaja directo en `production` ni en `main`.

### Definición de "módulo terminado"

1. Typecheck (`tsc --noEmit`, strict) en `client/`, `server/` y `shared/`.
2. Lint.
3. Tests modulares (Vitest + Supertest contra Postgres en Docker).
4. Suite E2E completa de Playwright (Desktop 1440×900 y Mobile 390×844), la existente hasta ese momento.
5. Commit Conventional Commits en inglés, sin atribución a Claude.
6. Si un test falla tras 3 intentos de corregir el código: frenar y avisar (regla de `CLAUDE.md`).

### Auditoría de diseño (hallmark)

- **Antes:** sloplint 0 FAIL, 1 REFLEX (sin estado `:active`), 2 WARN (selección y scrollbar sin tematizar; borde bajo sombra en el menú rápido). La revisión visual de las capturas sumó: filas de gastos cortadas en Mobile, tarjetas de resumen apiladas, el botón flotante tapando campos, flechas pegadas al texto de los links (gate 63), "Utilities Hub" como línea gris sobre el título del login (gate 54), sello de hallmark ausente (gate 20) y **contraste insuficiente en modo oscuro** sobre los colores del usuario (gate 40).
- **Corregido:** todo lo anterior. Filas de dos líneas en Mobile, balance arriba con ingresos y gastos lado a lado, botón flotante oculto con formularios abiertos, marca con ícono en login y registro, estados `:active` y `disabled`, `::selection`, `caret-color` y `scrollbar-color` con tokens, tinta clara u oscura calculada según el contraste real de cada color de categoría o hábito (con test), días que no tocan marcados con borde punteado en vez de opacidad.
- **Después:** sloplint limpio (0 FAIL, 0 REFLEX, 0 WARN); se conservan los 10 links, 5 campos, 63 handlers y 2 test hooks.
- **No se corrigió (pasó a `pendientes.md`):** paleta de framework (gate 74), skeletons de carga, revisión final en contexto limpio y el modo _render_ de sloplint (necesita `puppeteer-core`; las capturas se hicieron con Playwright).

### Rediseño completo con hallmark (a pedido)

- **Pedido:** que hallmark rediseñe la app a su criterio, porque se veía hecha con IA, manteniendo toda la funcionalidad.
- **Tema elegido:** **Hum**, entre los tres que repartió hallmark (Hum, Dusk, Studio). Papel crema con grano y fibra, tinta azul-negra, tipografía Chillax, controles de "cartulina" que se hunden al presionar, pera para la acción principal, azul para los links y menta para lo positivo. El modo oscuro es una hoja de tinta con texto en papel.
- **Firma visual:** en el Resumen, el mes en una hoja pera con el borde inferior rasgado (balance a tamaño grande), al lado de los hábitos de hoy como checks de cartulina.
- **Otros cambios:** el resumen de Gastos pasa a ser una sola hoja con las tres cifras y las barras; la matriz semanal de hábitos y el check grande son de cartulina; el login y el registro van dentro de una hoja; nuevo ícono de la app (tinta con fichas pera, papel y menta).
- **Revisión final en contexto limpio:** respondió `fix`. Se corrigieron las filas de gastos en mobile, los títulos de hábitos cortados, los links en gris, los anchos distintos entre pantallas, la barra de meses en mobile y el checkbox nativo. Dos hallazgos eran artefactos de la captura de página completa.
- **Resultado:** sloplint limpio (0 FAIL, 0 REFLEX); se conservan los 10 links, 5 campos, 63 handlers y 2 test hooks. Ningún test se modificó: el `theme-color` `#0f766e` y la clase `font-medium` de los títulos de movimientos se mantuvieron porque los usan tests validados.
- **Archivos nuevos:** `client/src/styles/tokens.css` y `base.css` (scaffold de hallmark). El sello y las decisiones del diseño están al principio de `client/src/index.css`.
- **Nota:** la fuente Chillax se carga desde Fontshare (requiere internet; sin conexión cae a una fuente redondeada del sistema).

### Tests modificados (con justificación escrita antes)

La regla de `CLAUDE.md` dice que los tests no se tocan salvo cambio explícito de requerimiento documentado. Pasó en tres casos, y en cada uno la justificación se commiteó en el documento de diseño **antes** de cambiar el test:

1. **M2**: la página placeholder de M0 ("Utilities Hub" + "API: ok") dejó de existir; `/` pasó a ser el Hub protegido. Se reemplazaron `client/src/app/__tests__/App.test.tsx` y el E2E "la app carga y ve la API sana" por tests del flujo de auth. El health check sigue cubierto por `server/src/__tests__/health.test.ts`; el E2E "sin overflow horizontal" se mantuvo sin cambios.
2. **M7**: M6 rechazaba (400) cualquier moneda distinta de la base como restricción temporal; M7 la levanta, así que el test de M6 "moneda distinta de la base → 400 hasta habilitar multimoneda" (`server/src/modules/expenses/__tests__/transactions.test.ts`) se reemplazó por "moneda no soportada → 400". El comportamiento multimoneda se cubre en `transactions-fx.test.ts`.
3. **M7b**: tu aclaración sobre impuestos cambió el cálculo; se actualizaron los tests de M7 que fijaban el "dólar tarjeta", EUR con tasa manual y los montos derivados.

Además, a los datos de prueba de tests anteriores se les agregaron los campos nuevos del usuario y del movimiento. Ninguna aserción se relajó. Varios tests **recién escritos** (que nunca habían pasado) tenían errores propios y se corrigieron antes de darlos por válidos.

### Decisiones que tomaste vos

| #   | Decisión                                                                                                                                          | Contexto                                                                                                                           |
| :-- | :------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Planificar con la skill de brainstorming y dividir la implementación en **módulos chicos**, por el límite de uso.                                 | Inicio de la sesión.                                                                                                               |
| 2   | Enfoque **A: rebanadas verticales** (cada módulo con API + UI + tests).                                                                           | Entre A (vertical), B (por capas, sin E2E hasta el final) y C (una fase del roadmap por módulo, demasiado grande para una sesión). |
| 3   | **Postgres en Docker** para desarrollo y tests (ya tenías Docker y Postgres instalados).                                                          | Pregunta sobre la base de tests.                                                                                                   |
| 4   | **Refresh token en cookie httpOnly** (`Secure` en prod, `SameSite=Lax`, `path=/api/v1/auth`), con client y API bajo el mismo dominio.             | Propuesta aceptada.                                                                                                                |
| 5   | Cotización automática **solo para pesos argentinos**.                                                                                             | Propuesta aceptada (el diseño original decía USD↔ARS; se afinó en M7b).                                                            |
| 6   | Express adaptado a **una función de Vercel**, "a mi manera".                                                                                      | Propuesta aceptada (la forma final cambió en la Sesión 3).                                                                         |
| 7   | Estrategia de ramas **`develop` → `production` → `main`** (main como copia de production con más descripción).                                    | Pedido tuyo después de aprobar el diseño.                                                                                          |
| 8   | Commitear la documentación como "M0 aprobado" y **pushear las tres ramas**.                                                                       | Pedido tuyo.                                                                                                                       |
| 9   | Ejecutar M0 **nativo en esta sesión** (no con subagentes).                                                                                        | Elección entre nativo y subagentes.                                                                                                |
| 10  | **Desde M1, sin plan detallado**: implementar directo desde el diseño.                                                                            | Pedido tuyo para ahorrar espacio.                                                                                                  |
| 11  | Seguir con M4 (Google y Cloudinary) aunque no hubiera credenciales todavía.                                                                       | Pregunta sobre saltar a M5.                                                                                                        |
| 12  | **Multimoneda solo con base ARS**: cada usuario elige su moneda base y solo con pesos puede cargar además en dólares.                             | Aclaración tuya con la captura de impuestito.                                                                                      |
| 13  | **Calcular el precio en pesos como impuestito.org**: oficial + IVA 21 % + IIBB configurable + Ganancias 30 % solo si el resumen se paga en pesos. | Misma aclaración.                                                                                                                  |
| 14  | El modo de pago del resumen es **preferencia del perfil, cambiable en cada movimiento**.                                                          | Propuesta aceptada ("dale, perfecto").                                                                                             |
| 15  | **Actualizar `spec.md`** con ese cálculo antes de seguir.                                                                                         | Pedido tuyo.                                                                                                                       |
| 16  | No quitar nada de la estructura de carpetas; explicarla en un README y dejar este registro de sesión.                                             | Pedido tuyo al cierre.                                                                                                             |

### Decisiones que tomó el asistente

Cada una se puede cambiar; el motivo está al lado.

**Arquitectura y herramientas**

| Decisión                                                                                                                        | Motivo                                                                                                                                                                                                                                               |
| :------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo con **pnpm workspaces** y un paquete `shared/` (esquemas Zod y tipos de la API, catálogo de íconos, claves de módulos) | Client y server usan los mismos esquemas Zod, el mismo cálculo de dinero y los mismos catálogos; duplicarlos haría que diverjan.                                                                                                                     |
| Carpetas `e2e/`, `api/`, `docker/` en la raíz                                                                                   | E2E prueba todo junto; Vercel exige `api/` en la raíz; la base de tests necesita un script de inicio. (Detalle en el README.)                                                                                                                        |
| Postgres en el puerto **5433**                                                                                                  | Tu Postgres local probablemente ocupa el 5432.                                                                                                                                                                                                       |
| Desarrollo local también contra Docker (no Neon)                                                                                | Rápido, gratis y se puede resetear; Neon queda para producción.                                                                                                                                                                                      |
| Driver **`pg` (node-postgres)** en todos los entornos                                                                           | El registro necesita transacciones interactivas de varios pasos, que el driver HTTP de Neon no soporta. En producción se usa la URL _pooled_ de Neon; si se quisiera `@neondatabase/serverless` en modo WebSocket, se cambia solo en `config/db.ts`. |
| **TypeScript 6.0** (no 7)                                                                                                       | `typescript-eslint` todavía no soporta TypeScript 7.                                                                                                                                                                                                 |
| **helmet 8.3** (no 9.0)                                                                                                         | La 9.0 salió el mismo día; la política de antigüedad mínima de pnpm la rechaza y no quise saltearla. (Se actualizó en la Sesión 3.)                                                                                                                  |
| Autorizar el script de instalación de **esbuild**                                                                               | Sin eso `pnpm install` termina con error (rompería Vercel).                                                                                                                                                                                          |
| `.gitattributes` con finales de línea LF                                                                                        | Evita avisos de CRLF en Windows; Vercel compila en Linux.                                                                                                                                                                                            |
| **TanStack Query**, **react-router 8**, íconos **Lucide**                                                                       | Estándares del ecosistema; los nombres de íconos del spec coinciden con Lucide.                                                                                                                                                                      |
| `createApp()` con dependencias inyectables (DB, reloj, Google, Cloudinary, DolarApi)                                            | Permite testear zona horaria, servicios externos y fallos sin mocks de módulos.                                                                                                                                                                      |
| Estructura interna de cada módulo según `spec.md` §1.2 y la skill `nodejs-backend-patterns`                                     | Convención del proyecto.                                                                                                                                                                                                                             |
| `CLAUDE.md` y `skills-lock.json` quedan en `.gitignore`                                                                         | Es intencional según el propio archivo.                                                                                                                                                                                                              |

**Seguridad y sesión**

| Decisión                                                                                                                   | Motivo                                                                            |
| :------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------- |
| Access token de **15 min en memoria**; refresh de **30 días** en cookie httpOnly, `SameSite=Lax`, acotada a `/api/v1/auth` | Minimiza exposición: el JS de la página nunca ve el refresh.                      |
| El refresh es un **JWT con `jti`** y en la base se guarda **solo su SHA-256**                                              | Cumple el spec ("Refresh JWT", `token_hash`).                                     |
| Reusar un refresh ya rotado **revoca todas las sesiones** del usuario                                                      | Señal de posible robo del token. (La Sesión 2 sumó la ventana de gracia de 30 s.) |
| Login con email inexistente: **mismo mensaje y mismo tiempo** que contraseña incorrecta                                    | Evita descubrir qué emails están registrados.                                     |
| **Rate limiting guardado en Postgres** (tabla extra `rate_limits`), 20 intentos por 15 min por IP y por ruta               | El spec pide rate limiting y `CLAUDE.md` prohíbe estado en memoria.               |
| Si la tabla de rate limit falla, el login no se bloquea (`passOnStoreError`)                                               | Prioriza que puedas entrar.                                                       |
| `trust proxy` activado                                                                                                     | En Vercel la IP real llega por `X-Forwarded-For`.                                 |
| Contraseña de **8 a 72 caracteres**; bcryptjs cost 12                                                                      | bcrypt ignora lo que pasa de 72 bytes.                                            |
| Google: un email ya vinculado a **otra** cuenta de Google se rechaza                                                       | No re-vincular en silencio.                                                       |
| Cuenta creada con Google queda con `email_verified = true`                                                                 | Google ya verificó el email.                                                      |
| Foto: el tipo se detecta por los **primeros bytes**, no por lo que dice el navegador                                       | El `Content-Type` del cliente no es confiable.                                    |
| Sin credenciales de Google o Cloudinary, esos endpoints responden **503**                                                  | El resto de la app funciona igual.                                                |

**Datos y reglas de negocio**

| Decisión                                                                                                      | Motivo                                                                                                                                                                                                 |
| :------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Monedas: **ARS, USD, EUR** (EUR solo como moneda base)                                                        | El spec dice "ARS, USD, EUR, etc.".                                                                                                                                                                    |
| Colores de las 11 categorías iniciales                                                                        | El spec define nombres e íconos, no colores.                                                                                                                                                           |
| Catálogo de **40 íconos** para categorías y **16** para hábitos                                               | Suficiente variedad; el client obliga a mapear cada ícono nuevo.                                                                                                                                       |
| `DELETE` de categorías y hábitos responde `200 { id, result: 'deleted' \| 'archived' }`                       | La UI necesita saber qué avisar.                                                                                                                                                                       |
| Una categoría o hábito archivado responde 404 al editarlo                                                     | Archivado = fuera de uso.                                                                                                                                                                              |
| La tabla `transactions` se creó en M5 (no en M6)                                                              | El borrado de categorías necesita saber si tienen movimientos.                                                                                                                                         |
| Montos viajan como **texto** y se aceptan con coma o punto                                                    | Nunca pasan por float.                                                                                                                                                                                 |
| La tasa efectiva se calcula con **BigInt** en `shared`                                                        | Exactitud y el mismo desglose en client y server.                                                                                                                                                      |
| Cotización: TTL **60 min**, valor `venta` del oficial, timeout 3 s                                            | Rango del spec (30–60 min).                                                                                                                                                                            |
| Fuente del snapshot: `same_currency`, `manual`, `dolarapi:oficial`, `dolarapi:oficial:stale`                  | Saber de dónde salió cada tasa.                                                                                                                                                                        |
| Editar solo el monto **conserva** la tasa del snapshot                                                        | El histórico no cambia con la cotización.                                                                                                                                                              |
| Los movimientos viejos conservan **su** moneda base si cambiás la tuya; el reporte los deja afuera y lo avisa | No mezclar pesos con dólares en un total. (La Sesión 2 sumó `otherCurrencies`.)                                                                                                                        |
| Hábitos: desmarcar **borra** el registro del día                                                              | Más simple; la columna `completed` existe para respetar el spec.                                                                                                                                       |
| Hábitos: se pueden marcar **días pasados sin límite**                                                         | El spec pide tildar cualquier día visible.                                                                                                                                                             |
| Rachas semanales (`weekdays`): los días que no tocan **no cortan**                                            | Comportamiento esperado de "lunes, miércoles y viernes".                                                                                                                                               |
| Del diseño original (cotización `tarjeta`, USD↔ARS con `ARS→USD = 1 / rate`)                                  | **Reemplazado** por M7b: multimoneda solo ARS + USD con el dólar oficial más impuestos; se eliminó el caso ARS→USD. La tabla `exchange_rates_cache` y el fallback a la última cotización se mantienen. |

**Interfaz**

| Decisión                                                                                                                                       | Motivo                                                                                          |
| :--------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------- |
| De la skill hallmark se aplicaron solo las **reglas mínimas** (colores por tokens, foco visible, movimiento reducido, sin overflow horizontal) | El flujo completo apunta a sitios de marketing y consumiría mucho. La auditoría quedó para M11. |
| Paleta propia en tokens OKLCH, con tema oscuro                                                                                                 | Tailwind por defecto deshabilitado para forzar el uso de tokens.                                |
| Preferencias de tarjeta en un **formulario aparte** del perfil                                                                                 | El test de M3 fija exactamente qué envía el formulario principal.                               |
| Barras del reporte hechas a mano (sin la skill de visualización)                                                                               | Ahorro de consumo; son barras simples y accesibles.                                             |
| E2E de un solo viewport separados con **tags** en vez de `skip`                                                                                | Que el reporte del gate no muestre tests salteados.                                             |
| Cotización fija sembrada en `hub_test` para los E2E                                                                                            | Que los E2E no dependan de internet ni de DolarApi.                                             |

### Pequeñas modificaciones y correcciones en el camino

- **Rate limit del refresh** (encontrado durante la auditoría): el client llama a `/auth/refresh` en cada carga de página y compartía el límite del login (20 cada 15 min), así que un usuario activo quedaba deslogueado. Ahora el refresh tolera 10 veces más (200). Con test.
- **Revisión de M0** (revisor independiente): el pool de Postgres no tenía listener de errores ni timeout de queries → corregido con tests. El problema de imports en Vercel se dejó para M11 (resuelto en la Sesión 3).
- **ESLint**: se permitió el prefijo `_` en parámetros sin usar (Express necesita los 4 parámetros del manejador de errores).
- **Errores de validación**: ahora devuelven el mensaje del primer problema ("La contraseña debe tener al menos 8 caracteres.") en vez de "Datos inválidos.".
- **`.env` con variables opcionales vacías** (`GOOGLE_CLIENT_ID=`) rompía el arranque → ahora cuentan como "no configuradas".
- **Vite** lee el `.env` de la raíz (el mismo que el server).
- **Cliente HTTP** acepta `FormData` (para la foto).
- **Esquema de hábitos** no aceptaba `targetDays: null`, que envía la pantalla → con la API real daba 400; corregido.
- **Precisión ARS→USD**: con `NUMERIC(14,4)` perdía precisión; quedó resuelto por tu decisión de multimoneda solo con base ARS.
- **Lockfile**: en un commit quedó afuera y se commiteó aparte.
- **Tests recién escritos** con errores propios (premisas equivocadas, mocks que devolvían datos inválidos, cuentas mal hechas en el comentario) se corrigieron antes de darlos por válidos. Ningún test validado se relajó.
