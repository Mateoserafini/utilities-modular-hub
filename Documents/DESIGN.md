---
name: Utilities Hub (Hum)
description: Warm paper-craft personal workbench with pear-yellow primary actions, card-stock press physics, blue-black ink, and Chillax rounded typography.
colors:
  canvas-light: "oklch(97% 0.012 95)"
  surface-light: "oklch(98.8% 0.007 95)"
  sunken-light: "oklch(94.5% 0.018 95)"
  paper-3-light: "oklch(91% 0.022 95)"
  ink-light: "oklch(20% 0.014 255)"
  ink-muted-light: "oklch(47% 0.014 255)"
  line-light: "oklch(87% 0.016 95)"
  edge-light: "oklch(83% 0.04 88)"
  canvas-dark: "oklch(19% 0.016 255)"
  surface-dark: "oklch(23.5% 0.016 255)"
  sunken-dark: "oklch(16% 0.014 255)"
  paper-3-dark: "oklch(28% 0.016 255)"
  ink-dark: "oklch(95% 0.012 95)"
  ink-muted-dark: "oklch(76% 0.014 95)"
  line-dark: "oklch(32% 0.016 255)"
  edge-dark: "oklch(11% 0.012 255)"
  pear-accent: "oklch(87% 0.175 96)"
  pear-accent-strong: "oklch(72% 0.16 92)"
  pear-accent-strong-dark: "oklch(66% 0.15 92)"
  on-accent: "oklch(20% 0.014 255)"
  positive-light: "oklch(48% 0.12 155)"
  positive-dark: "oklch(80% 0.14 152)"
  mint: "oklch(82% 0.15 152)"
  link-light: "oklch(50% 0.17 250)"
  link-dark: "oklch(76% 0.11 250)"
  coral: "oklch(70% 0.2 22)"
  danger-light: "oklch(52% 0.19 27)"
  danger-dark: "oklch(74% 0.15 27)"
  danger-soft-light: "oklch(94% 0.035 27)"
  danger-soft-dark: "oklch(30% 0.06 27)"
  ink-on-color: "oklch(99% 0.006 95)"
  ink-on-light: "oklch(20% 0.014 255)"
typography:
  display:
    fontFamily: "'Chillax', ui-rounded, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1.04
    letterSpacing: "-0.03em"
  section:
    fontFamily: "'Chillax', ui-rounded, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.2rem"
    fontWeight: 600
    lineHeight: 1.05
    letterSpacing: "-0.03em"
  title:
    fontFamily: "'Chillax', ui-rounded, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.03em"
  body:
    fontFamily: "'Chillax', ui-rounded, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 500
    lineHeight: 1.55
    letterSpacing: "0em"
  label:
    fontFamily: "'Chillax', ui-rounded, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
  outlier-mono:
    fontFamily: "'Geist Mono', ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.45
    letterSpacing: "0em"
rounded:
  input: "14px"
  stock: "16px"
  card: "24px"
  pill: "999px"
spacing:
  3xs: "2px"
  2xs: "4px"
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "40px"
  2xl: "64px"
  3xl: "96px"
components:
  button-primary:
    backgroundColor: "{colors.pear-accent}"
    textColor: "{colors.on-accent}"
    rounded: "{rounded.stock}"
    padding: "0 20px"
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.stock}"
    padding: "0 20px"
    height: "48px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink-muted-light}"
    rounded: "{rounded.stock}"
    padding: "0 16px"
    height: "48px"
  card:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.card}"
    padding: "24px"
  pear-sheet:
    backgroundColor: "{colors.pear-accent}"
    textColor: "{colors.on-accent}"
    rounded: "24px 24px 0 0"
    padding: "24px 24px 28px"
  input:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.input}"
    padding: "0 14px"
    height: "48px"
  nav-item-active:
    backgroundColor: "{colors.ink-light}"
    textColor: "{colors.canvas-light}"
    rounded: "{rounded.stock}"
    padding: "0 14px"
    height: "48px"
---

# Design System: Utilities Hub (Hum)

> **Fuente técnica:** `client/src/index.css` (`@theme`, `:root`, `:root[data-theme='dark']`, `@utility`), `client/src/styles/tokens.css`, `client/src/styles/base.css` y `client/src/core/components/*`.
> Este documento registra fielmente el sistema visual **Hum** ya implementado en Utilities Hub para guiar futuras mejoras de consistencia, accesibilidad y oficio sin perder su identidad.

## Overview

**Creative North Star: "La mesa de papel táctil (Hum)"**

Utilities Hub está diseñado con la identidad visual **Hum**: papel crema artesanal con grano y fibra generados por SVG, hojas rasgadas en su borde inferior (`pear-sheet`), controles de cartulina gruesa que se elevan al pasar el cursor y se hunden al presionar (`stock` / `stock-primary`), tinta azul-negra profunda y una sola voz tipográfica redondeada (`Chillax`) de principio a fin.

En **modo claro**, la interfaz se lee como una libreta cotidiana sobre papel cálido (`oklch(97% 0.012 95)`), amable y viva sin volverse infantil ni pastel genérico. En **modo oscuro** (`data-theme="dark"`), la metáfora se invierte a una hoja de tinta azul-negra (`oklch(19% 0.016 255)`) con texto color papel (`oklch(95% 0.012 95)`), manteniendo el amarillo pera únicamente en la acción primaria y la hoja del mes, y eliminando la textura `--fibre` para evitar rayas visuales sobre fondos oscuros.

**Key Characteristics:**
- Papel cálido texturizado con `feTurbulence` sutil (`--grain`, `--fibre`), nunca blanco puro (`#ffffff`).
- Un único momento protagonista por pantalla: la hoja rasgada amarilla pera (`pear-sheet`) en la landing y en el resumen mensual del Hub.
- Física táctil de cartulina: borde inferior sólido (`--edge`) que cambia de espesor y traslación en `hover` y `active`.
- Cada acento tiene un trabajo único y no se mezcla con los demás (pera = acción primaria/hoja del mes, azul = links y foco, menta = valores positivos/crecimiento, rojo = peligro/error).
- Personalización controlada: las monedas/badges de categorías y hábitos llevan el color elegido por el usuario con tinta calculada dinámicamente por contraste WCAG.

## Colors

La paleta se define en espacio **OKLCH** en `client/src/index.css` (mapeada a tokens semánticos de Tailwind CSS v4 `@theme` con `--color-*: initial` para bloquear la paleta default de Tailwind en clases utilitarias).

### Primary (Acción y firma)
- **Pear Accent (`--color-accent`):** `oklch(87% 0.175 96)` — Relleno exclusivo de botones primarios (`stock-primary`), el botón flotante móvil (`QuickActions`), el avatar por inicial y la hoja rasgada (`pear-sheet`). Nunca se usa como color de texto sobre papel claro.
- **Pear Strong (`--color-accent-strong`):** `oklch(72% 0.16 92)` en claro / `oklch(66% 0.15 92)` en oscuro — Borde inferior extruido de `stock-primary` y divisor punteado interno sobre `pear-sheet`.
- **Ink on Accent (`--color-on-accent` / `--color-accent-ink`):** `oklch(20% 0.014 255)` — Siempre tinta azul-negra sobre amarillo pera (en ambos temas).

### Secondary & Semantic
- **Link & Focus Blue (`--color-link`, `--color-focus`):** `oklch(50% 0.17 250)` en claro / `oklch(76% 0.11 250)` en oscuro — Enlaces de texto, `caret-color` y anillo `:focus-visible`.
- **Positive / Growth (`--color-positive`):** `oklch(48% 0.12 155)` en claro / `oklch(80% 0.14 152)` en oscuro — Ingresos en Gastos, confirmaciones de guardado y mensajes de estado exitosos (`role="status"`).
- **Mint (`--color-mint`):** `oklch(82% 0.15 152)` — Token de crecimiento (presente en el ícono de marca `#7fd6a0`).
- **Coral (`--color-coral`):** `oklch(70% 0.2 22)` — Reservado para un momento enfático puntual (actualmente definido en `@theme` sin uso activo).
- **Danger (`--color-danger` / `--color-danger-soft`):** `oklch(52% 0.19 27)` sobre `oklch(94% 0.035 27)` en claro; `oklch(74% 0.15 27)` sobre `oklch(30% 0.06 27)` en oscuro — Errores (`FormError`, `ValidationRegion`), balances negativos, vencidos y hover destructivo.

### Neutral (Papel y tinta)
| Rol | Token | Modo claro | Modo oscuro | Uso |
| :--- | :--- | :--- | :--- | :--- |
| Fondo principal | `--color-canvas` | `oklch(97% 0.012 95)` | `oklch(19% 0.016 255)` | Fondo del `body` con grano (y fibra en claro). |
| Superficie elevada | `--color-surface` | `oklch(98.8% 0.007 95)` | `oklch(23.5% 0.016 255)` | Tarjetas (`.card`), botones secundarios (`.stock`), campos (`.field`). |
| Superficie hundida | `--color-sunken` | `oklch(94.5% 0.018 95)` | `oklch(16% 0.014 255)` | Sidebar, drawer móvil, `DemoBanner`, controles segmentados, tracks de barras. |
| Superficie de apoyo | `--color-paper-3` | `oklch(91% 0.022 95)` | `oklch(28% 0.016 255)` | Hover/active en navegación lateral y botones ghost. |
| Tinta principal | `--color-ink` | `oklch(20% 0.014 255)` | `oklch(95% 0.012 95)` | Títulos, texto principal, estado activo en sidebar y pills elegidas. |
| Tinta secundaria | `--color-ink-muted` | `oklch(47% 0.014 255)` | `oklch(76% 0.014 95)` | Subtítulos, metadatos, placeholders, íconos en reposo. |
| Divisor | `--color-line` | `oklch(87% 0.016 95)` | `oklch(32% 0.016 255)` | Bordes internos de listas, tarjetas secundarias y líneas divisorias. |
| Canto de cartulina | `--color-edge` | `oklch(83% 0.04 88)` | `oklch(11% 0.012 255)` | Borde extruido inferior de `.stock` y líneas punteadas del Shell. |
| Velo modal | `--color-scrim` | `oklch(20% 0.014 255 / 0.45)` | `oklch(8% 0.01 255 / 0.6)` | Backdrop del drawer móvil. |

### Colores elegidos por el usuario (Categorías y Hábitos)
- Paleta sugerida en `shared/src/categories.ts` (`CATEGORY_COLORS`, 12 hex) más default `#0f766e` en hábitos (y selector libre `<input type="color">` en categorías).
- Sobre fondos de color del usuario se aplican `--color-ink-on-color` (`oklch(99% 0.006 95)`) o `--color-ink-on-light` (`oklch(20% 0.014 255)`), elegidos automáticamente por `inkClass(hex)` según mayor contraste WCAG.

### Named Rules
- **The Pear-Fill-Only Rule.** El amarillo pera (`--color-accent`) es exclusivamente relleno de superficie (CTA primario, FAB, `pear-sheet`, avatar inicial) y siempre lleva tinta oscura (`--color-on-accent`). Nunca se usa como color de texto ni como anillo de foco sobre papel claro.
- **The Single-Job Accent Rule.** Cada color cromático cumple un único rol semántico y nunca se mezcla en gradientes: pera acciona, azul navega/enfoca, verde confirma/crece, rojo alerta/elimina.
- **The Computed-Ink Rule.** Todo ícono o texto que viva sobre un color libre de categoría o hábito debe pasar por `inkClass(hex)`; nunca aplicar un color arbitrario del usuario como tinta directa sobre `--color-surface` sin verificar contraste.

## Typography

**Display & Body Font:** `'Chillax', ui-rounded, ui-sans-serif, system-ui, sans-serif` (cargada desde Fontshare en pesos `500` y `600`). Su carácter geométrico-redondeado con `a` y `g` de un solo trazo aporta calidez editorial sin perder legibilidad en pantallas utilitarias.

**Outlier / Mono Font:** `'Geist Mono', ui-monospace, monospace` declarada en `tokens.css` (`--font-outlier`), reservada exclusivamente para código cuando aplique (no para simular estética técnica en la UI cotidiana).

### Hierarchy
- **Hero Display (Landing y Balance del Hub):** `600`, `clamp(2.1rem, 8vw, 3.4rem)` (`3.2rem` desde `lg`) / `clamp(1.75rem, 7vw, 3.6rem)` (desde `lg`, `clamp(1.75rem, 13cqi, 3.6rem)`: según el ancho de la hoja), `line-height: 1` a `1.02`, `letter-spacing: -0.03em` (`-0.035em` en balance).
- **Page Headline (`h1` / `PageHeader`):** `600`, `1.875rem` móvil / `2.25rem` desktop (`text-3xl sm:text-4xl`), `line-height: 1.04`, `letter-spacing: -0.03em`, `text-wrap: balance`.
- **Section Heading (`h2`):** `600`, `1.125rem` a `1.25rem` (`text-lg` / `text-xl`), `line-height: 1.05`, `letter-spacing: -0.03em`.
- **Body (`body` / `p`):** `500`, `1rem` (`16px`), `line-height: 1.55`, `text-wrap: pretty`, medida máxima `65ch` en párrafos sin clase.
- **Labels, Controls & Metadata:** `500` o `600`, `0.875rem` (`14px`) para labels, botones, subtítulos y fechas; `0.75rem` (`12px`) solo para datos secundarios compactos (equivalente ARS debajo de USD, inicial de día en hábitos).
- **Tabular Numerals:** Todos los montos, porcentajes, tasas, rachas y horarios usan `tabular-nums` (`font-variant-numeric: tabular-nums`) y formato regional `es-AR` (`.` miles, `,` decimales, signo menos tipográfico `−`).

## Layout

- **Shell de aplicación (`Shell.tsx`):**
  - **Desktop (`lg` ≥ 1024px):** Grid de dos columnas `16rem` (sidebar fijo `sticky top-0 h-dvh`, borde derecho punteado `border-dashed border-edge`) + `minmax(0, 1fr)` (contenido principal centrado `max-w-5xl`, padding `px-10 py-14`).
  - **Mobile (< 1024px):** Barra superior fija de `64px` (`h-16`) con botón hamburguesa (`44×44px`) y marca; menú en drawer lateral off-canvas (`w-72 max-w-[85%]`); contenido con `px-4 pt-8 pb-28` (espacio inferior para el FAB `QuickActions`).
- **Grillas de contenido:**
  - **Hub (`/`) y Calculadoras (`/splits`, `/payments`):** Contenedor `max-w-4xl`, columna única en móvil, 2 columnas asimétricas en desktop (`7fr / 5fr` en Hub; `6fr / 7fr` en Calculadoras) con `gap-8` (`32px`).
    - **Reglas del Hub:** primero la hoja del mes (la app se diseñó para los gastos), después una sola lista "Hoy" (vencidos en un recuadro `danger-soft` arriba), "Primeros pasos", Grupos y las calculadoras en una fila de botones `stock`. El orden del DOM es el de lectura. En desktop, el mes y Grupos van en la columna ancha y Hoy con "Primeros pasos" al lado; con Gastos apagado, Hoy pasa a la columna ancha. Con una sola columna, el contenedor baja a `max-w-2xl`. Los errores de cada bloque van en un recuadro `danger-soft` con "Reintentar" secundario. En el celular, los controles de ancho completo que caen cerca de la esquina dejan libre la columna del FAB (`max-lg:pr-12`).
  - **Listados y gestión (`/expenses`, `/habits`, `/reminders`):** Columna centrada `max-w-4xl` con `gap-4` (`16px`).
  - **Configuración (`/modules`, `/profile`):** Columna acotada `max-w-xl` (`576px`).
  - **Landing pública (`/`):** Contenedor `max-w-5xl`, secciones separadas por `gap-16` (`64px`): hero, "Así se usa", "Cómo empezar", "Quién ve tus datos" y llamado final.
    - **Hero:** desde `lg`, dos columnas `7fr / 5fr` (hoja pera y captura del inicio); antes, apiladas. La demo es el botón grande en tinta (`stock-ink`) y las cuentas van con borde de tinta.
    - **Así se usa:** filas numeradas de texto e imagen; desde `md`, dos columnas que alternan de lado.
    - **Cómo empezar:** tres tarjetas en fila desde `md`. **Quién ve tus datos:** lista de dos columnas con divisores punteados. **Llamado final:** tarjeta centrada con la demo en `stock-primary`.
  - **Auth (`/login`, `/register`, etc.):** Tarjeta única centrada verticalmente `max-w-md` (`448px`).
- **Breakpoints activos:** Estándar Tailwind (`sm: 640px`, `lg: 1024px`). En `base.css` existen media queries de tokens en `60rem` y `40rem`.

## Elevation & Depth

- **Iluminación y textura:** Luz desde arriba a la izquierda. Las superficies combinan un fondo OKLCH con micro-texturas SVG inline (`--grain` en todo; `--fibre` en canvas claro y `pear-sheet`/`stock-primary`, desactivado en oscuro).
- **Shadow Vocabulary:**
  - **Card ambient (`--shadow-card`):** `0 1px 2px oklch(20% 0.014 255 / 0.06), 0 12px 28px -14px oklch(20% 0.014 255 / 0.22)` — Elevación suave para tarjetas (`.card`) y drawer móvil. *(Nota de auditoría: en modo oscuro requiere ajuste porque la sombra basada en `oklch(20%)` se funde con el canvas `19%`.)*
  - **Card-stock edge (`.stock`):** `inset 0 0 0 1px var(--color-line), 0 var(--edge) 0 0 var(--color-edge)` con `--edge: 4px` en reposo, `6px` + `translate: 0 -2px` en hover (`120ms --ease-snap`), `1px` + `translate: 0 3px` en active.
  - **Primary card-stock (`.stock-primary`):** `0 var(--edge) 0 0 var(--color-accent-strong)` + sombra proyectada inferior, con `--edge: 5px` → `7px` (hover) → `1px` (active) usando `160ms --ease-spring` (`cubic-bezier(0.34, 1.56, 0.64, 1)`). *(Nota de auditoría: la sombra proyectada usa `var(--color-ink)`, que al invertirse a crema en modo oscuro genera un halo claro; debe usar tinta oscura fija.)*
- **Capas z-index:** Header móvil y `DemoBanner` (`z-30`), `QuickActions` (`z-30`), `MobileDrawer` (`z-40`), `UpdatePrompt` (`z-50`).

## Shapes

- **Redondeo consistente en toda la app (sin esquinas rectas):**
  - Tarjetas (`.card`) y drawer móvil: `24px` (`--radius-card`).
  - Controles táctiles (`.stock`, `.stock-primary`, items de sidebar, contenedores segmentados, alertas): `16px` (`--radius-stock`).
  - Campos de texto, selects y botones dentro de segmentados: `14px` (`--radius-input`).
  - Badges de categoría, botones de check-in de hábitos/recordatorios, FAB, switches, swatches de color y avatares: `999px` (`rounded-full`).
- **Borde rasgado (`--torn-bottom`):** `clip-path: polygon(...)` de 51 puntos aplicado al borde inferior de `.pear-sheet` con `padding-bottom: 28px` para que el recorte nunca invada el contenido.
- **Divisores:** `border-dashed` (`1px`) para separadores estructurales (Shell, divisores internos de Hub/Recordatorios/Resumen); `border-solid` (`1px`, `--color-line`) para listas densas de movimientos y categorías.

## Components

- **Buttons (`client/src/core/components/Button.tsx`):** Tres variantes (`primary` = `stock-primary`, `secondary` = `stock`, `ghost` = texto `ink-muted` con hover `sunken`). Altura mínima `48px` (`min-h-12`), texto `14px` semibold, `disabled:opacity-55 disabled:cursor-not-allowed`.
- **Cards (`.card`) & Pear Sheet (`.pear-sheet`):** Superficies de papel con `24px` de radio. `pear-sheet` concentra el balance mensual en el Hub y el hero de la Landing. Dentro de la hoja el anillo de foco va en `--color-accent-ink` (el azul casi no se ve sobre el amarillo), salvo dentro de un aviso con fondo propio.
- **Captura (`Shot`, `features/landing/`):** imagen real de la app en el tema actual (sigue `data-theme`, no la preferencia del sistema), 1x y 2x, con `width`/`height` fijos, `alt` descriptivo y carga diferida salvo la del hero. En los pasos mide hasta `374px`, con radio `24px` y `shadow-card`; la del hero va en un marco de teléfono (`max-w-72`, borde `8px` de `--color-edge`, radio `2.5rem`) con epígrafe.
- **Inputs & Selects (`.field`, `TextField.tsx`):** Altura mínima `48px`, radio `14px`, borde `1px` al 70 % de `--color-ink-muted`, padding horizontal `14px`, texto `16px` (evita auto-zoom en iOS Safari), foco mediante `outline: 2px solid var(--color-focus); outline-offset: 2px`.
- **Switch (`Switch.tsx`):** Fila con etiqueta + descripción opcional y control `role="switch"` (`48×28px`, pulgar `20×20px` con transición `translate-x`). Usado en Módulos y Preferencias de notificaciones.
- **Segmented & Tabs (`TransactionForm`, `HabitForm`, `CategoriesPage`):** Pista `bg-sunken rounded-stock p-1`; opción activa en píldora invertida `bg-ink text-canvas`.
- **Badges & Checks (`CategoryBadge`, `HabitCard`, `ReminderCheck`):** Monedas circulares con íconos Lucide (`strokeWidth` 2 en reposo, 3 en `Check` completado). Los hábitos completados se muestran "hundidos" (`--edge: 1px`) en el color elegido por el usuario.
- **Feedback (`FormError`, `ValidationRegion`, `UpdatePrompt`, `DemoBanner`):** Errores con `bg-danger-soft text-danger rounded-stock px-3 py-2`; `FormError` usa `role="alert"` y `ValidationRegion` usa `aria-live="polite"`. `UpdatePrompt` flota arriba centrado (`z-50`).
- **Navigation (`Shell`, `SidebarContent`, `QuickActions`):** Sidebar con estado activo en píldora `bg-ink text-canvas`; FAB circular `56×56px` en `stock-primary` visible en móvil.
  - **Regla del "+":** flota pero no tapa. Se esconde (opacidad 0, sin recibir toques) mientras un control de `<main>` queda debajo, salvo que tenga el foco de teclado o el menú abierto. No se muestra en las pantallas marcadas con `data-hide-fab` (formularios abiertos, Módulos y Perfil). En el Resumen tiene que verse al entrar en el celular: ningún control de la primera pantalla puede caer en su esquina.

## Do's and Don'ts

### Do:
- **Do** preservar el papel crema cálido (`oklch(97% 0.012 95)`), la tinta azul-negra (`oklch(20% 0.014 255)`) y el acento amarillo pera (`oklch(87% 0.175 96)`) como identidad central en todas las pantallas.
- **Do** usar `tabular-nums` y `formatMoney` (`es-AR`) en cada cifra monetaria, porcentaje, tasa, horario o racha.
- **Do** calcular la tinta sobre colores elegidos por el usuario con `inkClass(hex)` en lugar de asumir blanco o negro fijo.
- **Do** mantener un solo momento `pear-sheet` por pantalla y reservar `stock-primary` únicamente para la acción principal (nunca sobre otra superficie amarilla pera ni para acciones destructivas).
- **Do** garantizar altura mínima de `44px` (`min-h-11` / `min-h-12`) en todo objetivo interactivo móvil y `16px` en inputs para evitar zoom en iOS.

### Don't:
- **Don't** usar blanco puro (`#ffffff`), negro puro (`#000000`), tipografías serif ni esquinas cuadradas (`0px`) en tarjetas o controles.
- **Don't** colocar un botón `stock-primary` (amarillo pera) encima de un fondo `pear-sheet` (amarillo pera) ni usar `--color-accent` como color de texto o anillo de foco sobre papel claro.
- **Don't** aplicar `.stock` (con física de hover/active) sobre contenedores no interactivos como toasts (`UpdatePrompt`) o barras compuestas con múltiples botones internos.
- **Don't** usar emojis como reemplazo de íconos Lucide ni mezclar gradientes entre acentos cromáticos.
- **Don't** usar la variante primaria (amarillo pera) para confirmar eliminaciones destructivas.
