export interface CategorySeed {
  name: string;
  type: 'expense' | 'income';
  icon: string;
  color: string;
}

// Spec §2.2: nombres e íconos. Colores armonizados con la paleta Hum (UI-E3-05).
export const DEFAULT_CATEGORIES: readonly CategorySeed[] = [
  { name: 'Alquiler', type: 'expense', icon: 'home', color: '#565cb0' },
  { name: 'Impuestos', type: 'expense', icon: 'receipt', color: '#526577' },
  { name: 'Luz', type: 'expense', icon: 'zap', color: '#d9a426' },
  { name: 'Gas', type: 'expense', icon: 'flame', color: '#dc6e24' },
  { name: 'Comida', type: 'expense', icon: 'utensils', color: '#c24136' },
  { name: 'Transporte', type: 'expense', icon: 'car', color: '#2576a6' },
  { name: 'Suscripciones', type: 'expense', icon: 'headphones', color: '#884c9e' },
  { name: 'Otros gastos', type: 'expense', icon: 'tag', color: '#766558' },
  { name: 'Sueldo', type: 'income', icon: 'briefcase', color: '#2b7a4b' },
  { name: 'Freelance', type: 'income', icon: 'laptop', color: '#1d786e' },
  { name: 'Otros ingresos', type: 'income', icon: 'wallet', color: '#4f7a1f' },
];
