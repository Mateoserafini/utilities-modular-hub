import { CategoryDot } from './CategoryDot';
import { useReminderCategories } from './categories/useReminderCategories';

/**
 * Color y nombre de la categoría de un recordatorio (Lista, detalle del día y Resumen). Sin categoría, o
 * si las categorías no cargaron, no muestra nada: el recordatorio se ve igual.
 */
export function ReminderCategoryTag({ categoryId }: { categoryId: string | null | undefined }) {
  const { data } = useReminderCategories();
  const category = categoryId ? data?.find((c) => c.id === categoryId) : undefined;
  if (!category) return null;
  return (
    <span
      data-category-tag=""
      className="mt-0.5 flex w-fit max-w-full items-center gap-1.5 text-sm text-ink-muted"
    >
      <CategoryDot kind="tag" color={category.color} />
      <span className="truncate">{category.name}</span>
    </span>
  );
}
