# DESIGN.md — Sistema Visual y de Interacción (v1)

> **Modo de superficie:** Operate (app de productividad y finanzas de uso diario).  
> **Principio rector:** Precisión, calma visual y familiaridad inmediata. La herramienta desaparece en la tarea; la personalidad vive en los detalles (tipografía calibrada, colores de categorías del usuario, micro-interacciones táctiles).  
> **Implementación CSS:** **Tailwind CSS** conectado a variables semánticas (`:root` y `html[data-theme="dark"]`).

---

## 1. Paleta de Colores (Temas Claro y Oscuro)

El diseño usa una paleta **sobria (Restrained)** con una segunda capa neutra para el sidebar y el color de acento reservado estrictamente para acciones primarias, selección activa y señales semánticas.

### Modo Claro (`data-theme="light"`, default)
| Token CSS | Valor | Uso |
| :--- | :--- | :--- |
| `--bg-canvas` | `#ffffff` | Superficie principal de contenido y paneles. |
| `--bg-sidebar` | `#f5f5f3` | Capa neutra secundaria (sidebar Desktop y Drawer Mobile). |
| `--bg-subtle` | `#f7f7f5` | Hover de filas, compositor inline, pills informativos. |
| `--bg-hover` | `#eeeeea` | Hover de ítems de navegación. |
| `--bg-active` | `#e7e7e2` | Ítem activo de navegación y fondo de controles segmentados. |
| `--border` | `rgba(22, 22, 20, 0.09)` | Bordes de paneles, separadores y franja financiera. |
| `--border-strong` | `rgba(22, 22, 20, 0.16)` | Inputs, botones secundarios y controles interactivos. |
| `--ink` | `#161614` | Texto principal (contraste > 15:1). |
| `--ink-secondary` | `#5c5c57` | Etiquetas, navegación inactiva y subtítulos. |
| `--ink-muted` | `#7a7a74` | Metadatos, fechas, equivalencias secundarias. |
| `--accent` | `#0f766e` | Botón primario, check activo, estado seleccionado. |
| `--accent-hover` | `#115e59` | Hover del botón primario. |
| `--accent-soft` | `rgba(15, 118, 110, 0.10)` | Fondos suaves de selección y celdas cumplidas. |
| `--positive` | `#15803d` | Ingresos y estados completados. |
| `--negative` | `#b91c1c` | Gastos y acciones destructivas. |
| `--amber` | `#b45309` | Rachas destacadas (>= 7 días) y avisos. |

### Modo Oscuro (`data-theme="dark"`)
| Token CSS | Valor | Uso |
| :--- | :--- | :--- |
| `--bg-canvas` | `#121211` | Superficie principal de contenido. |
| `--bg-sidebar` | `#0d0d0c` | Capa neutra secundaria (sidebar). |
| `--bg-subtle` | `#191918` | Hover de filas y compositor inline. |
| `--bg-hover` | `#21211f` | Hover de navegación. |
| `--bg-active` | `#272724` | Ítem activo de navegación. |
| `--border` | `rgba(245, 245, 240, 0.09)` | Bordes estructurales. |
| `--border-strong` | `rgba(245, 245, 240, 0.17)` | Inputs y botones secundarios. |
| `--ink` | `#ededeb` | Texto principal. |
| `--ink-secondary` | `#a1a19a` | Texto secundario. |
| `--ink-muted` | `#787872` | Metadatos. |
| `--accent` | `#2dd4bf` | Acento primario (texto del botón primario en `#091312`). |
| `--accent-hover` | `#14b8a6` | Hover del botón primario. |
| `--positive` | `#4ade80` | Ingresos. |
| `--negative` | `#f87171` | Gastos. |
| `--amber` | `#fbbf24` | Rachas. |

> **Integración con Tailwind CSS:** Declarar estos tokens como variables CSS en `index.css` y mapearlos en el tema de Tailwind (`bg-canvas`, `bg-sidebar`, `bg-subtle`, `text-ink`, `border-subtle`, `bg-accent`, etc.) para mantener ambos temas sin duplicar clases `dark:` en cada componente.

---

## 2. Tipografía

- **Familia única:** `Plus Jakarta Sans` con fallback `-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`.
- **Escala fija (no fluida):**
  - Título de topbar / sección: `15px` (`0.9375rem`), peso `600`, tracking `-0.015em`.
  - Valor financiero principal: `24px` (`1.5rem`), peso `700`, tracking `-0.025em`.
  - Cuerpo y filas: `14px` / `13.5px`, peso `400`–`600`.
  - Metadatos y etiquetas: `12px` / `11.5px`, peso `500`–`600`.
- **Regla obligatoria para datos numéricos:** Aplicar `tabular-nums` (`font-variant-numeric: tabular-nums`) en **todos** los montos, equivalentes ARS/USD, fechas, contadores y rachas para que las columnas se alineen sin saltos.
- **Sin kickers ni eyebrows** por encima de títulos principales.

---

## 3. Layout y Navegación (Desktop + Mobile PWA)

### Estructura unificada con Sidebar
El usuario usa **el mismo modelo mental de navegación** en PC y celular:

- **Desktop (`> 860px`):**
  - Sidebar izquierdo fijo de **`248px`** (`position: sticky; height: 100vh`) en `--bg-sidebar` con borde derecho `1px solid var(--border)`.
  - Secciones: `General` (Resumen), `Módulos activos` (Gastos, Hábitos con contadores discretos), `Espacio` (Gestionar módulos) y pie con perfil del usuario + toggle de tema Claro/Oscuro.
  - Topbar sticky de `56px` con título contextual, indicador discreto de cotización cacheada (`USD Tarjeta`) y acción primaria (`+ Nuevo movimiento`).
  - Contenedor principal centrado (`max-width: 1040px`, padding `28px`).
- **Mobile (`<= 860px` y PWA iPhone/Android):**
  - El sidebar pasa a **Off-Canvas Drawer lateral izquierdo (`276px`)**, oculto por defecto (`translateX(-100%)`), que entra con curva iOS y sombra real sobre un backdrop semitransparente (`rgba(10, 10, 9, 0.42)`).
  - Cierre por botón `×`, toque en el backdrop, selección de una ruta o tecla `Escape`.
  - Topbar compacta (`padding: 0 16px`) con botón hamburguesa a la izquierda, título visible completo sin truncarse y botón primario acortado (`+ Nuevo`).
  - **Cero overflow horizontal** garantizado en `390px`.

---

## 4. Componentes y Patrones de Interacción

1. **Elevación declarada una sola vez:**
   - Superficies en plano (paneles, franja financiera): **`1px solid var(--border)` sin sombra** (prohibidas las "ghost cards" de borde + sombra difusa a la vez).
   - Overlays reales (sidebar mobile abierto, popovers): sombra con offset y blur real (`--shadow-drawer`, `--shadow-popover`).
   - Radios consistentes: `8px` para controles/botones/inputs, `12px` para paneles, `999px` únicamente para pills pequeños y switches.
2. **Franja de resumen financiero (sin KPI cards repetitivas):**
   - Un solo contenedor con divisores internos `1px` (3 columnas en Desktop; en Mobile, Balance arriba a ancho completo y debajo Ingresos | Gastos en 2 columnas).
3. **Carga rápida inline antes que modales:**
   - `+ Nuevo movimiento` despliega un **compositor inline** sobre el listado (Gasto/Ingreso, monto, moneda con referencia ARS/USD en vivo, categoría, fecha editable y descripción opcional/nullable). Reservar modales únicamente para confirmaciones destructivas o flujos que requieran foco protegido.
4. **Sistema de íconos 100% SVG:**
   - Prohibido usar emojis Unicode como íconos de interfaz.
   - Usar una sola familia consistente (**Lucide React**, trazo `1.7`–`1.8px`, extremos redondeados) tanto para la navegación como para el catálogo de íconos elegibles en categorías y hábitos.
5. **Superficies del navegador tematizadas:**
   - `::selection`, `caret-color`, y `:focus-visible` con anillo de foco accesible (`--focus-ring`) alineados a `--accent`.

---

## 5. Motion y Micro-interacciones (Emil Kowalski)

- **Curvas custom obligatorias (nunca `ease-in` ni `transition: all`):**
  - `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` — entradas, salidas y feedback de UI (`150–200ms`).
  - `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)` — apertura/cierre del Sidebar Mobile (`300ms`, transición CSS interrumpible).
- **Feedback táctil:** Todo botón y elemento presionable aplica `:active { transform: scale(0.97); }` (`150ms var(--ease-out)`).
- **Entradas naturales:** Nunca animar desde `scale(0)`; usar `scale(0.96–0.98)` + `opacity: 0`.
- **Sin coreografías de carga:** El dashboard carga directo a la tarea; cero animaciones decorativas en acciones frecuentes.
- **Accesibilidad:** Respetar siempre `@media (prefers-reduced-motion: reduce)`.

---

## 6. Anti-Patrones Prohibidos

- Gradientes violeta-azul genéricos o texto con gradiente.
- Tarjetas anidadas dentro de tarjetas.
- Emojis usados como sistema de íconos de UI.
- Barras de color laterales pegadas a un solo borde de una tarjeta redondeada.
- Modales para tareas rápidas que funcionan mejor inline.
- `transition: all` o animaciones mayores a `300ms` en controles cotidianos.
