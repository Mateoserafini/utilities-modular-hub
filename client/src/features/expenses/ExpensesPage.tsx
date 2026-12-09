import { Tags } from 'lucide-react';
import { Link } from 'react-router';
import { PageHeader } from '../../shared/components/PageHeader';

export function ExpensesPage() {
  return (
    <>
      <PageHeader title="Gastos">Los movimientos llegan en el próximo módulo.</PageHeader>
      <Link
        to="/expenses/categories"
        className="inline-flex h-11 items-center gap-2 rounded-lg border border-line bg-surface px-4 text-sm font-medium hover:bg-sunken"
      >
        <Tags aria-hidden size={18} />
        Categorías
      </Link>
    </>
  );
}
