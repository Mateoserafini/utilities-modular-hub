# Sistema de diseño: Utilities Hub (Hum)

Sincronizado desde el código. Fuentes: `client/src/index.css`, `client/src/styles/tokens.css`, `client/src/styles/base.css`, `client/src/core/components/`, `client/src/app/shell/`, `client/public/icon.svg`, `shared/src/reminder-categories.ts`. Contexto de uso: `Documents/DESIGN.md`.

## Colores

| Token | Claro | Oscuro | Uso | Fuente |
| --- | --- | --- | --- | --- |
| `--color-canvas` | `oklch(97% 0.012 95)` | `oklch(19% 0.016 255)` | Fondo de la página, con grano y fibra | `client/src/index.css` |
| `--color-surface` | `oklch(98.8% 0.007 95)` | `oklch(23.5% 0.016 255)` | Tarjetas, botones secundarios, campos | `client/src/index.css` |
| `--color-sunken` | `oklch(94.5% 0.018 95)` | `oklch(16% 0.014 255)` | Sidebar, menú, pistas de controles segmentados, esqueletos | `client/src/index.css` |
| `--color-paper-3` | `oklch(91% 0.022 95)` | `oklch(28% 0.016 255)` | Hover en navegación | `client/src/index.css` |
| `--color-ink` | `oklch(20% 0.014 255)` | `oklch(95% 0.012 95)` | Texto principal, estado activo | `client/src/index.css` |
| `--color-ink-muted` | `oklch(47% 0.014 255)` | `oklch(76% 0.014 95)` | Texto secundario | `client/src/index.css` |
| `--color-line` | `oklch(87% 0.016 95)` | `oklch(32% 0.016 255)` | Divisores | `client/src/index.css` |
| `--color-edge` | `oklch(83% 0.04 88)` | `oklch(11% 0.012 255)` | Canto de cartulina y bordes punteados | `client/src/index.css` |
| `--color-accent` | `oklch(87% 0.175 96)` | igual | Pera: solo relleno (acción primaria, hoja del mes, avatar) | `client/src/index.css` |
| `--color-accent-strong` | `oklch(72% 0.16 92)` | `oklch(66% 0.15 92)` | Canto del botón primario | `client/src/index.css` |
| `--color-on-accent` | `oklch(20% 0.014 255)` | igual | Tinta sobre pera | `client/src/index.css` |
| `--color-accent-ink` | `oklch(20% 0.014 255)` | igual | Tinta sobre pera | `client/src/index.css` |
| `--color-positive` | `oklch(48% 0.12 155)` | `oklch(80% 0.14 152)` | Positivo: ingresos, te deben | `client/src/index.css` |
| `--color-mint` | `oklch(82% 0.15 152)` | igual | Crecimiento | `client/src/index.css` |
| `--color-link` | `oklch(50% 0.17 250)` | `oklch(76% 0.11 250)` | Enlaces | `client/src/index.css` |
| `--color-focus` | `oklch(50% 0.17 250)` | `oklch(76% 0.11 250)` | Anillo de foco | `client/src/index.css` |
| `--color-coral` | `oklch(70% 0.2 22)` | igual | Reservado (sin uso) | `client/src/index.css` |
| `--color-danger` | `oklch(52% 0.19 27)` | `oklch(74% 0.15 27)` | Error, vencidos, debés | `client/src/index.css` |
| `--color-danger-soft` | `oklch(94% 0.035 27)` | `oklch(30% 0.06 27)` | Fondo de error | `client/src/index.css` |
| `--color-scrim` | `oklch(20% 0.014 255 / 0.45)` | `oklch(8% 0.01 255 / 0.6)` | Velo del menú móvil | `client/src/index.css` |
| `--color-ink-on-color` | `oklch(99% 0.006 95)` | igual | Tinta sobre color elegido por el usuario (oscuro) | `client/src/index.css` |
| `--color-ink-on-light` | `oklch(20% 0.014 255)` | igual | Tinta sobre color elegido por el usuario (claro) y botón en tinta | `client/src/index.css` |

## Colores de tokens.css

| Token | Claro | Oscuro | Uso | Fuente |
| --- | --- | --- | --- | --- |
| `--color-paper` | `oklch(97% 0.012 95)` | `oklch(19% 0.016 255)` | Alias usados por base.css | `client/src/styles/tokens.css` |
| `--color-paper-2` | `oklch(94.5% 0.018 95)` | igual | Alias usados por base.css | `client/src/styles/tokens.css` |
| `--color-muted` | `oklch(47% 0.014 255)` | `oklch(76% 0.014 95)` | Alias usados por base.css | `client/src/styles/tokens.css` |
| `--color-accent-2` | `oklch(50% 0.17 250)` | `oklch(76% 0.11 250)` | Alias usados por base.css | `client/src/styles/tokens.css` |

## Tipografía

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `--font-sans` | `'Chillax', ui-rounded, ui-sans-serif, system-ui, sans-serif` | Voz única de la app (Chillax, pesos 500 y 600, desde Fontshare) | `client/src/index.css` |
| `--font-display` | `'Chillax', ui-rounded, ui-sans-serif, sans-serif` |  | `client/src/styles/tokens.css` |
| `--font-body` | `var(--font-display)` |  | `client/src/styles/tokens.css` |
| `--text-md` | `1rem` |  | `client/src/styles/tokens.css` |
| `--text-display` | `1.728rem` |  | `client/src/styles/tokens.css` |
| `--text-section` | `1.2rem` |  | `client/src/styles/tokens.css` |
| `--text-title` | `1rem` |  | `client/src/styles/tokens.css` |
| `--text-lead` | `1rem` |  | `client/src/styles/tokens.css` |
| `--tracking-display` | `-0.03em` |  | `client/src/styles/tokens.css` |
| `--display-weight` | `600` |  | `client/src/styles/tokens.css` |

## Espaciado

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `--space-3xl` | `96px` | Margen de scroll | `client/src/styles/tokens.css` |
| `--container` | `1440px` | Ancho máximo de .container | `client/src/styles/tokens.css` |
| `--gutter` | `64px` | Margen lateral; 24px hasta 60rem y 16px hasta 40rem (base.css) | `client/src/styles/tokens.css` |

## Radios

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `--radius-card` | `24px` | Tarjetas y menú | `client/src/index.css` |
| `--radius-stock` | `16px` | Botones y controles | `client/src/index.css` |
| `--radius-input` | `14px` | Campos | `client/src/index.css` |

## Sombras

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `--shadow-card` | `0 1px 2px oklch(20% 0.014 255 / 0.06), 0 12px 28px -14px oklch(20% 0.014 255 / 0.22)` | Tema claro | `client/src/index.css` |

## Sombras en tema oscuro

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `--shadow-card` | `0 1px 2px oklch(6% 0.014 255 / 0.45), 0 14px 32px -12px oklch(6% 0.014 255 / 0.65), inset 0 0 0 1px oklch(34% 0.016 255 / 0.65)` | Redefine la sombra de tarjeta | `client/src/index.css` |

## Movimiento

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `--ease-snap` | `cubic-bezier(0.22, 1, 0.36, 1)` | 120ms: cartulina secundaria, hundida y destructiva | `client/src/index.css` |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | 160ms: botón primario y en tinta | `client/src/index.css` |

## Texturas y borde rasgado

| Token | Valor | Uso | Fuente |
| --- | --- | --- | --- |
| `--grain` | `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.12 0 0 0 0 0.13 0 0 0 0 0.16 0 0 0 0.07 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23g)'/%3E%3C/svg%3E")` | Grano en todas las superficies | `client/src/index.css` |
| `--fibre` | `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='420' height='420'%3E%3Cfilter id='f'%3E%3CfeTurbulence type='turbulence' baseFrequency='0.012 0.09' numOctaves='2' seed='7'/%3E%3CfeColorMatrix values='0 0 0 0 0.55 0 0 0 0 0.5 0 0 0 0 0.38 0 0 0 0.05 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23f)'/%3E%3C/svg%3E")` | Fibra en fondo claro y en superficies pera (apagada en oscuro) | `client/src/index.css` |
| `--torn-bottom` | `polygon(0 0, 100% 0, 100% calc(100% - 4.9px), 97.92% calc(100% - 9.2px), 95.83% calc(100% - 7.4px), 93.75% calc(100% - 3.5px), 91.67% calc(100% - 7.6px), 89.58% calc(100% - 8.3px), 87.5% calc(100% - 8.1px), 85.42% calc(100% - 9.9px), 83.33% calc(100% - 4.7px), 81.25% calc(100% - 5.6px), 79.17% calc(100% - 9.9px), 77.08% calc(100% - 8.3px), 75% calc(100% - 7.4px), 72.92% calc(100% - 5.3px), 70.83% calc(100% - 8.2px), 68.75% calc(100% - 3.3px), 66.67% calc(100% - 4.8px), 64.58% calc(100% - 8.3px), 62.5% calc(100% - 9.4px), 60.42% calc(100% - 7.9px), 58.33% calc(100% - 5.9px), 56.25% calc(100% - 7.6px), 54.17% calc(100% - 3.6px), 52.08% calc(100% - 6.7px), 50% calc(100% - 8.9px), 47.92% calc(100% - 9.5px), 45.83% calc(100% - 7.1px), 43.75% calc(100% - 7.8px), 41.67% calc(100% - 5.9px), 39.58% calc(100% - 3.5px), 37.5% calc(100% - 5.7px), 35.42% calc(100% - 3.1px), 33.33% calc(100% - 7.7px), 31.25% calc(100% - 6.7px), 29.17% calc(100% - 3.4px), 27.08% calc(100% - 3.2px), 25% calc(100% - 8.8px), 22.92% calc(100% - 6.6px), 20.83% calc(100% - 5.7px), 18.75% calc(100% - 9.5px), 16.67% calc(100% - 7.8px), 14.58% calc(100% - 7.8px), 12.5% calc(100% - 3.3px), 10.42% calc(100% - 4.5px), 8.33% calc(100% - 6.7px), 6.25% calc(100% - 6.2px), 4.17% calc(100% - 8.3px), 2.08% calc(100% - 3.9px), 0% calc(100% - 3px))` | Borde inferior de la hoja pera | `client/src/index.css` |

## Escala tipográfica en componentes

- Título de página: 1.875rem, 2.25rem desde 640px; peso 600, interlineado 1.04, tracking -0.03em. (`client/src/core/components/PageHeader.tsx`)
- Balance del mes: clamp(1.75rem, 7vw, 3.6rem), y desde `lg` clamp(1.75rem, 13cqi, 3.6rem) según el ancho de la hoja; peso 600, interlineado 1, tracking -0.035em, cifras tabulares. (`client/src/features/hub/MonthSheet.tsx`)
- Cuerpo 1rem peso 500, interlineado 1.55; etiquetas y botones 0.875rem peso 600. (`client/src/index.css`, `client/src/core/components/Button.tsx`)

## Escala de espaciado en componentes

- No hay tokens propios: se usa la escala por defecto de Tailwind v4 (pasos de 0.25rem). Frecuentes: 8, 12, 16, 20, 24, 32px; landing separa secciones con 64px. (`client/src/features/`)
- Entre secciones (base.css): 80/96/120px hasta 60rem y 56/72/96px hasta 40rem. (`client/src/styles/base.css`)

## Reglas de sombra y relieve

- Cartulina (`stock`): borde interior 1px de línea y canto inferior de 4px; 6px al pasar el mouse, 1px al presionar.
- Primaria (`stock-primary`) y en tinta (`stock-ink`): canto 5px, 7px al pasar, 1px al presionar. Hundida (`stock-pressed`): 1px y bajada 3px. Todas en `client/src/index.css`.

## Reglas de movimiento

- Solo `translate` y `box-shadow` en la cartulina; no hay escalonado (stagger).
- Con `prefers-reduced-motion: reduce` se quitan transiciones, desplazamientos y el pulso de los esqueletos. (`client/src/styles/base.css`)

## Componentes

- **Botón** (`core/components/Button.tsx`): primary, secondary, ghost, danger; alto mínimo 48px, texto 0.875rem 600; deshabilitado al 55%.
- **Tarjeta** (`card`) y **hoja pera** (`pear-sheet`): una sola hoja pera por pantalla; nunca un botón pera encima.
- **Campo** (`field`, `TextField.tsx`): 48px, radio 14px, borde 1px, texto 1rem.
- **Interruptor** (`Switch.tsx`): 48x28px dentro de un objetivo de 44px. **Control segmentado** (`SegmentedControl.tsx`): pista hundida, opción activa en tinta, 44px.
- **Carga y error** (`Skeleton.tsx`): esqueletos con pulso y `role="status"`; error con `role="alert"` y botón "Reintentar".
- **Checks** (`ReminderCheck.tsx`, `TodayCard.tsx`): redondos de 48px; recordatorio hecho en pera, hábito hecho hundido en su color.
- **Shell** (`app/shell/`): sidebar de 16rem desde 1024px; barra de 64px y menú lateral debajo; banner de demo fijo arriba; botón flotante de 56px en móvil.
- Objetivos táctiles de 44px como mínimo; foco con contorno de 2px en `--color-focus`.

## Colores fuera de los tokens

- Ícono de marca: #1b2330, #f1cf2b, #f6f2e4, #7fd6a0. (`client/public/icon.svg`)
- Categorías de recordatorios: #c24136, #2576a6, #d9a426, #2b7a4b, #884c9e. (`shared/src/reminder-categories.ts`)
- Hábitos y categorías de gastos: color libre elegido por el usuario; la tinta encima se calcula por contraste. (`client/src/core/utils/color.ts`)
