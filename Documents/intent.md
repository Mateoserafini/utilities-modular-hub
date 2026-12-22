# Intent — Hub Modular de Utilidades (Nombre por definir)

> **Estado:** v1 implementada y publicada (al cierre de la Sesión 6, 2026-12-13)  
> **Propósito de este documento:** Definir la visión, el alcance, el stack tecnológico, los principios de UX y la hoja de ruta del proyecto antes de bajar al detalle técnico (`spec.md`, casos de uso e implementación).

---

## 1. Visión y Propósito

Construir una aplicación web (con proyección a app mobile nativa) que funcione como un **hub modular de utilidades personales**. Cada usuario podrá activar y usar solo los módulos que le resulten útiles desde un mismo lugar, con una experiencia rápida, coherente y cómoda tanto en computadora como en celular.

- **Etapa inicial:** Uso personal y de un círculo cercano (amigos) para validar la experiencia real día a día. La app ya está publicada y en uso diario.
- **Proyección a futuro:** Diseñada desde la base con mentalidad **SaaS / Freemium** (multi-usuario, datos estrictamente aislados por usuario —con la única excepción de Grupos, donde se comparten por membresía—, módulos activables por cuenta y arquitectura preparada para planes o módulos premium).

---

## 2. Principios de Arquitectura

1. **Monolito modular (sin motor de plugins dinámico en v1):**  
   En lugar de construir un sistema complejo de plugins dinámicos desde el inicio, los módulos vivirán como piezas internas desacopladas dentro del mismo repositorio y se registrarán de forma estática. Cada usuario podrá habilitar o deshabilitar módulos desde su configuración.
2. **API-First para multiplataforma:**  
   El backend expondrá una API REST limpia con autenticación basada en **JWT**, de modo que la web actual (Desktop + Mobile PWA) y una futura **app mobile nativa** consuman exactamente los mismos endpoints.
3. **Desarrollo incremental:**  
   Aunque la v1 apunta a salir con dos módulos funcionales, la implementación se dividirá en fases claras para evitar desarrollar todo al mismo tiempo.

---

## 3. Stack Tecnológico (PERN + TypeScript)

| Capa | Tecnología | Notas |
| :--- | :--- | :--- |
| **Frontend** | React + TypeScript + Tailwind CSS | Responsive (mobile-first) con soporte **PWA** (instalable en iOS y Android). |
| **Backend** | Node.js + TypeScript + Express | API REST modular, ejecutada en modo **stateless** en Vercel Serverless (sin estado en memoria ni cron jobs internos; las tareas programadas, como las notificaciones, las dispara Upstash QStash llamando a un endpoint firmado). |
| **Base de Datos** | PostgreSQL en **Neon** | Relacional, aislamiento estricto por `user_id` (en Grupos, por membresía), conexión con el driver `pg` y la URL **pooled** de Neon, y precisión exacta (`NUMERIC` / centavos) para montos de dinero. |
| **Media / Archivos** | **Cloudinary** | Fotos de perfil y futuras imágenes. |
| **Hosting (inicial)** | **Vercel** | Despliegue de frontend y backend (la API como una única función serverless), en https://modular-hub.matuserafini.com. Cada push a la rama `production` publica solo. |
| **Autenticación** | Email/contraseña + Google OAuth (**JWT**) | Access + Refresh tokens. |
| **Email transaccional** | **Resend** | Mail de verificación de cuentas con contraseña (dominio propio `matuserafini.com`). También envía el mail de recuperación de contraseña. |

---

## 4. Alcance de la Versión 1 (v1)

### 4.1. Núcleo (Core / Shell Modular)
- **Autenticación y cuenta:**
  - Registro e inicio de sesión con email y contraseña, con **verificación de correo obligatoria** (link por Resend): hasta verificar, la app solo muestra "Revisá tu correo".
  - Inicio de sesión con **Google OAuth**.
  - Emisión y renovación de sesiones con **JWT**.
- **Perfil y preferencias:**
  - Nombre, foto de perfil (Cloudinary), **moneda base** del usuario (ej. ARS, USD, EUR) y **zona horaria (`timezone`)** detectada automáticamente al registrarse y editable (ej. `America/Argentina/Buenos_Aires`), para que el "hoy" de hábitos y los cortes mensuales de gastos respeten la hora local y no UTC.
  - Panel de gestión de módulos activos por usuario (activar/desactivar módulos disponibles).
- **Dashboard principal (Hub):**
  - Vista de acceso rápido y resumen de los módulos que el usuario tenga activos.

### 4.2. Módulo 1: Gestor de Gastos Personales
- **Movimientos manuales:**
  - Carga manual de **gastos** e **ingresos** (mensuales o eventuales/variables), con **fecha de movimiento editable** (distinta de `created_at`, para registrar gastos de días anteriores).
  - Edición y eliminación de movimientos.
- **Categorías atómicas por usuario:**
  - Al crearse una cuenta nueva, el sistema genera automáticamente un set de **categorías prearmadas** para ese usuario (ej. gastos: *Alquiler, Impuestos, Luz, Gas, Comida, Transporte*; ingresos: *Sueldo, Freelance, Otros*).
  - Cada usuario es dueño de sus categorías (tanto las iniciales como las nuevas): puede crear, renombrar, cambiar **ícono** y **color**, o archivar/eliminar libremente tanto en gastos como en ingresos.
- **Multimoneda con referencia automática y snapshot histórico:**
  - Permite registrar movimientos en la moneda base o en otra moneda (ej. pagar un servicio en **USD** teniendo **ARS** como moneda base).
  - Alcance de v1: la multimoneda existe solo para usuarios con moneda base **ARS**, y la única moneda extranjera es **USD**. Consulta una API externa de cotizaciones (dólar oficial) y le suma los impuestos de la tarjeta argentina (IVA, Ingresos Brutos y, si el resumen se paga en pesos, la percepción de Ganancias), **cacheada en base de datos con TTL** para evitar latencia innecesaria y rate limits, y muestra junto al monto original el equivalente aproximado en la moneda base del usuario (ej. `USD 20` → `~$XX.XXX ARS`).
  - Al guardar el movimiento, se persiste un **snapshot del tipo de cambio** aplicado para que los balances y reportes mensuales históricos no se alteren ante futuras fluctuaciones (permitiendo editarlo manualmente si luego se desea ajustar al valor real cobrado en el resumen).
- **Visualización y reportes:**
  - Balance rápido (ingresos, gastos y saldo del período).
  - Dashboard visual por categorías.
  - Reportes mensuales.

### 4.3. Módulo 2: Habit Tracker
- Creación y gestión de hábitos personales (nombre, color/ícono, frecuencia básica).
- Registro diario rápido (check-in de cumplimiento).
- Seguimiento de **racha actual**, **mejor racha** y vista de progreso semanal/mensual (calculados siempre respecto a la **zona horaria del usuario** para evitar cortes incorrectos a medianoche UTC).
- *(El alcance fino de tipos de hábitos —solo sí/no vs metas numéricas— se terminará de detallar en `spec.md`.)*

### 4.4. Módulos 3 y 4: calculadoras instantáneas (agregados tras la v1)
Además de Gastos y Hábitos, el hub tiene dos módulos que son **calculadoras sin persistencia**: viven solo en el client, no guardan nada (cada visita arranca vacía) y se activan o desactivan como los demás.
- **Dividir gastos:** reparte un total en partes iguales entre varias personas, dice quién le paga cuánto a quién y deja copiar el mensaje para mandarlo al grupo (CU-14).
- **Cómo pagar:** compara contado, transferencia, débito y planes de cuotas llevándolos al valor de hoy con la tasa anual del usuario, y recomienda la opción más barata (CU-15).

### 4.5. Módulo 5: Grupos, gastos compartidos (agregado tras la v1)
Gastos compartidos entre usuarios de la app: un grupo de dos o más personas anota quién pagó qué y entre quiénes se divide, y ve en todo momento quién le debe a quién, en pesos y en dólares por separado. Se invita con un link; quien crea el grupo lo administra (CU-22). No crea movimientos en Gestor de Gastos.

**Excepción al aislamiento por usuario:** es el único módulo con datos compartidos. Los miembros activos de un grupo ven sus gastos, pagos y saldos (y de los demás, solo nombre y foto); quien no es miembro no ve nada.

---

## 5. Visión a Futuro (Fuera de v1 / Post-MVP)

Estos elementos **no** forman parte de la v1, pero la arquitectura debe tenerlos presentes para no cerrarse puertas:

1. **Recuperación de contraseña:** ya implementada (Sesión 5) reutilizando Resend.
2. **Nuevos módulos:**
   - *Anotador relámpago* (captura inmediata de notas/ideas).
   - *Contador de rachas* ("días desde que dejé X" o "días consecutivos haciendo Y").
   - Otros módulos de utilidad personal.
3. **Asistente / Captura rápida con IA (texto y audio):** Enviar un mensaje de texto o nota de voz para que el sistema interprete la intención y cargue automáticamente el registro en el módulo correspondiente (ej. *"Gasté 15 dólares en Spotify"* → Módulo de Gastos).
4. **Capacidades SaaS / Freemium:** Planes, límites de uso, módulos premium y facturación.
5. **App Mobile nativa:** Cliente mobile (ej. React Native) conectado a la misma API REST + JWT.

---

## 6. Lineamientos Iniciales de UX (Desktop + Mobile PWA)

- **Mobile-first real:** Cargar un gasto o marcar un hábito desde el teléfono debe tomar **menos de 5–10 segundos** (1 o 2 toques).
- **Navegación unificada con sidebar:**
  - **Desktop:** Barra lateral (sidebar) fija con acceso al Hub y a los módulos activos del usuario.
  - **Mobile / PWA:** El mismo sidebar como panel lateral off-canvas (se abre desde un botón y se cierra al tocar afuera o con `Escape`), junto con un botón de acción rápida para registrar movimientos o hábitos sin fricción.
- **Identidad visual personalizable pero consistente:** Los colores e íconos que el usuario elige para sus categorías y hábitos dan personalidad, sobre una interfaz limpia, moderna y legible en ambos tamaños de pantalla.

---

## 7. Hoja de Ruta (Roadmap por Fases)

| Fase | Objetivo | Entregables principales |
| :--- | :--- | :--- |
| **Fase 0: Definición y Base** | Cerrar diseño funcional y técnico antes de codear en grande. | `intent.md`, exploración UX (wireframes/flujos), `spec.md`, casos de uso, setup de `client/` y `server/`, conexión a Neon. |
| **Fase 1: Core & Auth** | Tener el esqueleto funcional del Hub y usuarios reales. | Registro/Login (Email + Google OAuth + JWT), seeding de categorías iniciales, perfil (Cloudinary), layout modular responsive + PWA. |
| **Fase 2: Gestor de Gastos** | Primer módulo completo y usable en el día a día. | CRUD de categorías (ícono + color), CRUD de ingresos y gastos, multimoneda + API de cotización, dashboard y reporte mensual. |
| **Fase 3: Habit Tracker** | Segundo módulo integrado al Hub modular. | CRUD de hábitos, check-in diario, cálculo de rachas, vista semanal/mensual e integración al dashboard del Hub. |
| **Fase 4: Pulido v1 y Deploy** | Dejar la v1 estable para uso diario y compartir con amigos. | Testing de flujos críticos, optimización mobile/PWA en iOS y Android, despliegue estable en Vercel. |
| **Fase 5+: Evolución** | Crecimiento del producto. | Nuevos módulos (ya se sumaron "Dividir gastos" y "Cómo pagar"), captura por texto/audio con IA, monetización SaaS, app mobile nativa. |

**Estado:** las Fases 0 a 4 están completas y la v1 está publicada, con verificación de email (Resend) incluida. De la Fase 5+ ya están hechas la recuperación de contraseña y los módulos "Dividir gastos" y "Cómo pagar", Recordatorios y la infraestructura de notificaciones push y sus avisos (fase 3: recordatorios a su hora y empujoncitos de gastos y hábitos, con preferencias por usuario) y la vista de calendario de los recordatorios (fase 4). El módulo Grupos (gastos compartidos entre usuarios) también está publicado. Lo que sigue abierto vive en [`pendientes.md`](./pendientes.md).
