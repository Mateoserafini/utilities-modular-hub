import type { ModuleKey } from '@hub/shared';
import {
  Blocks,
  CircleCheck,
  HandCoins,
  LayoutDashboard,
  NotebookPen,
  Scale,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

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
  { to: '/reminders', label: 'Recordatorios', icon: NotebookPen, module: 'reminders' },
  { to: '/groups', label: 'Grupos', icon: HandCoins, module: 'groups' },
  { to: '/splits', label: 'Dividir gastos', icon: Users, module: 'splits' },
  { to: '/payments', label: 'Cómo pagar', icon: Scale, module: 'payments' },
  { to: '/modules', label: 'Módulos', icon: Blocks },
];
