import type { ModuleKey } from '@hub/shared';
import { Blocks, CircleCheck, LayoutDashboard, Wallet, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  module?: ModuleKey;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Resumen', icon: LayoutDashboard },
  { to: '/expenses', label: 'Gastos', icon: Wallet, module: 'expenses' },
  { to: '/habits', label: 'Hábitos', icon: CircleCheck, module: 'habits' },
  { to: '/modules', label: 'Módulos', icon: Blocks },
];
