import { Blocks, CircleCheck, LayoutDashboard, Wallet, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

// En M3 la lista se filtra según los módulos activos del usuario.
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Resumen', icon: LayoutDashboard },
  { to: '/expenses', label: 'Gastos', icon: Wallet },
  { to: '/habits', label: 'Hábitos', icon: CircleCheck },
  { to: '/modules', label: 'Módulos', icon: Blocks },
];
