export interface CategorySeed {
  name: string;
  type: 'expense' | 'income';
  icon: string;
  color: string;
}

// Spec §2.2: nombres e íconos. Los colores son una elección propia (todo editable por el usuario).
export const DEFAULT_CATEGORIES: readonly CategorySeed[] = [
  { name: 'Alquiler', type: 'expense', icon: 'home', color: '#6366f1' },
  { name: 'Impuestos', type: 'expense', icon: 'receipt', color: '#64748b' },
  { name: 'Luz', type: 'expense', icon: 'zap', color: '#eab308' },
  { name: 'Gas', type: 'expense', icon: 'flame', color: '#f97316' },
  { name: 'Comida', type: 'expense', icon: 'utensils', color: '#ef4444' },
  { name: 'Transporte', type: 'expense', icon: 'car', color: '#0ea5e9' },
  { name: 'Suscripciones', type: 'expense', icon: 'headphones', color: '#a855f7' },
  { name: 'Otros gastos', type: 'expense', icon: 'tag', color: '#78716c' },
  { name: 'Sueldo', type: 'income', icon: 'briefcase', color: '#16a34a' },
  { name: 'Freelance', type: 'income', icon: 'laptop', color: '#0d9488' },
  { name: 'Otros ingresos', type: 'income', icon: 'wallet', color: '#65a30d' },
];
