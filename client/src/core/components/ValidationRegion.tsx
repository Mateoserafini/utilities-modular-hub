/** Región viva persistente: la validación se anuncia sin interrumpir (no es un alert). */
export function ValidationRegion({ error }: { error: string | null }) {
  return (
    <div aria-live="polite" className="empty:hidden">
      {error && (
        <p className="rounded-stock bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>
      )}
    </div>
  );
}
