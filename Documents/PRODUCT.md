# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Usuario principal (uso diario personal y círculo cercano):** Personas en Argentina (y usuarios hispanohablantes con necesidades similares) que gestionan sus finanzas personales en pesos y dólares con tarjeta, sostienen rutinas diarias/semanales y anotan pendientes desde la computadora y el celular.
- **Visitante evaluador (cuenta demo):** Personas que llegan a la landing pública (`/`) o al login (`/login`) y prueban la app sin registrarse mediante una cuenta demo temporal de 24 horas con datos realistas precargados (CU-19).
- **Proyección futura (post-v1):** Audiencia SaaS / Freemium multi-usuario con planes, límites o módulos adicionales y eventual cliente mobile nativo sobre la misma API REST.

## Product Purpose

Utilities Hub es un **hub modular de utilidades personales** pensado para resolver tareas cotidianas concretas desde un único lugar rápido, coherente y sin fricción, donde cada persona activa únicamente los módulos que usa.

El éxito del producto se mide por:
- **Captura sin fricción:** registrar un gasto, tildar un hábito o tachar un recordatorio desde el celular en **5 a 10 segundos** (1 a 2 toques).
- **Exactitud financiera local:** reflejar el costo real en pesos de consumos en dólares con tarjeta argentina (cotización oficial + IVA + IIBB provincial + percepción de Ganancias según modo de pago), preservando snapshots históricos inmutables.
- **Respeto por la hora local del usuario:** que "hoy", las rachas de hábitos, los vencimientos de recordatorios, los avisos push y los cortes mensuales respondan siempre a la zona horaria del usuario y nunca a UTC.
- **Calma operativa:** mostrar solo lo activo; ocultar módulos desactivados sin perder sus datos.

## Positioning

A diferencia de apps fragmentadas (una para gastos, otra para hábitos, otra para notas y planillas sueltas para cuotas o gastos grupales) o suites pesadas llenas de dashboards genéricos y suscripciones forzadas, Utilities Hub unifica **utilidades personales pequeñas, precisas y activables a elección** bajo una sola experiencia web + PWA instalable, con soporte nativo para la realidad financiera argentina (ARS/USD con impuestos de tarjeta y comparador de cuotas contra rendimiento/inflación) y aislamiento estricto de datos por usuario.

## Operating Context

- **Dispositivos y distribución:** Web responsive mobile-first (Desktop ~1440px con sidebar fijo; Mobile ~390px con drawer off-canvas y botón flotante de acción rápida) e instalable como **PWA** en iOS (Safari → Agregar a pantalla de inicio) y Android (Chrome → Instalar app).
- **Idioma y tono:** Castellano rioplatense (`es-AR`, voseo natural: *"anotá"*, *"mirá"*, *"tildá"*, *"ahorrás"*).
- **Entorno de uso:** Uso rápido en movimiento (una mano en el teléfono al salir de un comercio o al terminar un hábito) y revisión más tranquila en escritorio (cierre del mes, categorías, comparador de pagos, configuración).
- **Conectividad:** Sin internet la app PWA abre el cascarón cacheado, pero nunca cachea ni muta datos de la API (las calculadoras sí operan 100 % en el cliente).
- **Avisos asincrónicos:** Notificaciones Web Push por dispositivo disparadas cada pocos minutos por Upstash QStash (recordatorios a su hora o con anticipación, y empujoncitos opcionales diarios de gastos y hábitos con horario silencioso).

## Capabilities and Constraints

### Capacidades confirmadas (v1 + Fase 5 implementada en `develop`)

1. **Núcleo, Auth y Demo:** Registro/login con email y contraseña (verificación obligatoria por Resend, recuperación de contraseña con link de 30 min), Google OAuth, sesiones JWT con refresh rotado en cookie `HttpOnly`, y cuenta demo efímera de 24 h (`POST /api/v1/auth/demo`, CU-19) sin conversión directa a cuenta real.
2. **Resumen (Hub, `/` con sesión):** Primero el mes en Gastos, con "Nuevo movimiento" a mano; después lo de hoy, en una sola lista (vencidos, recordatorios y hábitos, con check en 1 toque), "Primeros pasos" (en la demo, sugerencias para probar), lo que te deben y debés en Grupos y las calculadoras. Solo los módulos activos.
   - **Landing pública (`/` sin sesión):** muestra la app con capturas reales: la demo como acción principal, "Así se usa" en 5 pasos, "Cómo empezar" y "Quién ve tus datos".
3. **Gestor de Gastos (`/expenses`, `/expenses/categories`):** Ingresos y gastos manuales con fecha editable y marca de recurrencia mensual; categorías 100 % editables por usuario (sembradas al registrarse, con 40 íconos y color libre, soft-archive si tienen movimientos); multimoneda ARS/USD con cotización oficial cacheada (DolarApi) + impuestos configurables o tasa manual + snapshot histórico; resumen mensual y desglose por categoría.
4. **Habit Tracker (`/habits`):** Hábitos diarios o en días específicos de la semana, con grupo opcional, 16 íconos y color; check-in táctil para hoy o los últimos 7 días; cálculo de racha actual y mejor racha en zona horaria local.
5. **Recordatorios (`/reminders`):** Anotador con o sin fecha/hora, notas, recurrencia (único, diario, semanal por días, mensual) y anticipación de aviso push; secciones automáticas *Vencidos*, *Hoy*, *Próximos* y *Sin fecha*; check por ocurrencia.
6. **Dividir gastos (`/splits`):** Calculadora instantánea 100 % client-side (sin API ni persistencia) que minimiza la cantidad de transferencias y genera texto listo para copiar y mandar al grupo (CU-14).
7. **Cómo pagar (`/payments`):** Comparador instantáneo 100 % client-side (sin API ni persistencia) entre contado (efectivo, transferencia, débito) y múltiples planes de cuotas descontados a valor presente según tasa anual esperada, con tasa implícita y punto de indiferencia (CU-15).
8. **Grupos (`/groups`):** Gastos compartidos entre usuarios de la app: invitación por link, reparto en partes iguales, saldos en ARS y USD por separado, quién le paga a quién y pagos para saldar; quien crea el grupo lo administra. No disponible en la cuenta demo (CU-22).
9. **Módulos (`/modules`) y Perfil (`/profile`):** Activación/desactivación por módulo (oculta en UI conservando datos), nombre, foto de perfil en Cloudinary (máx. 2 MB, PNG/JPEG/WebP; bloqueada en demo), moneda base (`ARS`/`USD`/`EUR`), zona horaria IANA, tema (`light`/`dark`), preferencias de tarjeta (pago en pesos vs dólares, % IIBB), suscripción Web Push por dispositivo y preferencias de avisos por cuenta.

### Restricciones técnicas y de producto

- **Stack:** Monorepo pnpm (`client/` React 19 + TypeScript + Tailwind CSS v4 + Vite 8 + PWA, `server/` Node 26 + Express 5 + Drizzle ORM + PostgreSQL 17 en Neon, `shared/` `@hub/shared` TypeScript puro con Zod).
- **Backend stateless:** Desplegado en Vercel Serverless (sin estado en memoria ni cron jobs internos; planificación externa solo vía QStash firmado).
- **Dinero exacto:** Siempre `NUMERIC(14,2)` en DB y aritmética exacta en centavos/`BigInt` en `shared/`; nunca `float` para cálculos de dinero.
- **Calculadoras sin persistencia:** `splits` y `payments` nunca envían datos a la API ni escriben en `localStorage`.
- **Aislamiento multi-usuario:** Todos los recursos de usuario están estrictamente filtrados por `user_id` del JWT verificado; los de Grupos, por la membresía de ese usuario.
- **Pendiente / fuera de alcance actual:** app mobile nativa, captura rápida con IA por texto/audio y monetización SaaS.

## Brand Commitments

- **Nombre actual:** Utilities Hub *(nombre comercial definitivo todavía abierto según `intent.md`, pero `Utilities Hub` / `Hub` es el nombre oficial en uso en toda la app y PWA)*.
- **Voz y copy:** Cercana, clara, directa y en castellano rioplatense. Verbos concretos (*"Anotá"*, *"Compará"*, *"Guardá"*), números honestos y explicaciones breves sin jerga técnica ni tono corporativo inflado.
- **Identidad visual comprometida (Tema Hum):** Papel crema cálido con grano y fibra sutil, acento amarillo pera reservado para la acción primaria y la hoja rasgada del mes, tinta azul-negra (y modo oscuro en tinta profunda con texto papel), tipografía redondeada `Chillax` y controles táctiles estilo cartulina. Las mejoras futuras deben **refinar y elevar** esta identidad, nunca reemplazarla.
- **Activos existentes:** Ícono SVG propio en `client/public/icon.svg` (cuadrícula 2×2 en tinta, pera, papel y menta) e íconos PWA en `client/public/icons/`.

## Evidence on Hand

- **Aplicación en producción:** `https://modular-hub.matuserafini.com`
- **Especificación funcional y técnica:** `Documents/spec.md` (CU-01 a CU-22) y `Documents/intent.md`
- **Cuenta demo instantánea:** Datos de muestra reales sembrados por el backend para gastos (ARS y USD), hábitos y recordatorios (CU-19).
- **Ausencias que no deben fabricarse:** No inventar testimonios de clientes, métricas de usuarios activos, logos de prensa ni tablas de precios SaaS inexistentes.

## Product Principles

1. **Velocidad en tareas diarias:** Las acciones más frecuentes (anotar un gasto, marcar un hábito, tachar un recordatorio) deben resolverse en segundos y con mínima fricción en móvil.
2. **Modularidad real y reversible:** Cada herramienta se enciende o apaga según la necesidad de la persona, manteniendo intactos sus datos.
3. **Honestidad numérica y contextual:** Sin redondeos silenciosos engañosos, con desglose transparente de impuestos/tasas y fechas ancladas a la zona horaria real.
4. **Privacidad y claridad por defecto:** Cada cuenta solo ve sus datos (en Grupos, los miembros comparten los del grupo); las calculadoras no guardan nada; la cuenta demo avisa con transparencia su borrado a las 24 h.
5. **Calidez táctil sin ruido visual:** Una interfaz amable y con personalidad propia donde cada elemento cumple una función clara.

## Accessibility & Inclusion

- **Estándar objetivo:** WCAG 2.1 AA en desktop y móvil (contraste mínimo 4.5:1 en texto normal y 3:1 en texto grande/componentes UI; objetivos táctiles ≥ 44×44 px en móvil).
- **Contraste sobre colores del usuario:** Categorías y hábitos permiten color libre `#RRGGBB`; el texto/ícono sobre esos fondos se calcula dinámicamente por luminancia WCAG (`client/src/core/utils/color.ts`).
- **Teclado y lectores de pantalla:** Foco visible de alto contraste (`:focus-visible`), landmarks semánticos, regiones vivas (`role="status"`, `role="alert"`, `aria-live="polite"`) y respeto por `prefers-reduced-motion`.
