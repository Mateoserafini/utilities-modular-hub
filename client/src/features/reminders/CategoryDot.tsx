interface Props {
  /** Color de la categoría; sin él, el punto es neutro. */
  color?: string | undefined;
  /** Hecho: hueco, conserva el color. */
  done?: boolean;
  /** Sobre el día elegido del calendario (fondo `ink`): el aro pasa a `canvas`. */
  onInk?: boolean;
  size?: 'sm' | 'md';
  /** `cell`: punto de Mobile en el mes; `title`: antes del título en la celda; `tag`: junto al nombre de la categoría. */
  kind: 'cell' | 'title' | 'tag';
}

const DATA_ATTRIBUTE = {
  cell: 'data-dot',
  title: 'data-label-dot',
  tag: 'data-category-dot',
} as const;

/**
 * Punto de color de una categoría. El color es dinámico (hex del usuario), así que va inline; el aro
 * (`canvas` sobre `ink`, `ink-muted` sobre las demás superficies) lo separa del fondo sin cambiarlo.
 */
export function CategoryDot({ color, done = false, onInk = false, size = 'md', kind }: Props) {
  const fill = done ? '' : color ? '' : 'bg-ink-muted';
  const border = done ? `border-2 ${color ? '' : 'border-ink-muted'}` : '';
  return (
    <span
      aria-hidden
      {...{ [DATA_ATTRIBUTE[kind]]: '' }}
      className={`inline-block shrink-0 rounded-full ring-1 ${onInk ? 'ring-canvas' : 'ring-ink-muted'} ${
        size === 'sm' ? 'size-2.5' : 'size-3'
      } ${fill} ${border}`}
      style={
        color
          ? done
            ? { backgroundColor: 'transparent', borderColor: color }
            : { backgroundColor: color }
          : undefined
      }
    />
  );
}
