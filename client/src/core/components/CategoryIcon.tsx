import type { CategoryIcon as IconKey } from '@hub/shared';
import { inkClass } from '../utils/color';
import {
  Baby,
  Banknote,
  BookOpen,
  Briefcase,
  Bus,
  Car,
  Coffee,
  Coins,
  Droplet,
  Dumbbell,
  Film,
  Flame,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  Headphones,
  HeartPulse,
  House,
  Landmark,
  Laptop,
  Music,
  PawPrint,
  PiggyBank,
  Pill,
  Plane,
  Receipt,
  Scissors,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Tag,
  TrendingUp,
  Tv,
  Utensils,
  Wallet,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';

// Record tipado: si se agrega una clave al catálogo de shared, TypeScript exige su ícono.
const ICONS: Record<IconKey, LucideIcon> = {
  home: House,
  receipt: Receipt,
  zap: Zap,
  flame: Flame,
  utensils: Utensils,
  car: Car,
  headphones: Headphones,
  tag: Tag,
  briefcase: Briefcase,
  laptop: Laptop,
  wallet: Wallet,
  'shopping-cart': ShoppingCart,
  'shopping-bag': ShoppingBag,
  coffee: Coffee,
  'heart-pulse': HeartPulse,
  pill: Pill,
  dumbbell: Dumbbell,
  'graduation-cap': GraduationCap,
  'book-open': BookOpen,
  plane: Plane,
  bus: Bus,
  fuel: Fuel,
  wifi: Wifi,
  smartphone: Smartphone,
  tv: Tv,
  'gamepad-2': Gamepad2,
  film: Film,
  music: Music,
  gift: Gift,
  baby: Baby,
  'paw-print': PawPrint,
  shirt: Shirt,
  scissors: Scissors,
  wrench: Wrench,
  landmark: Landmark,
  'piggy-bank': PiggyBank,
  banknote: Banknote,
  coins: Coins,
  'trending-up': TrendingUp,
  droplet: Droplet,
};

export function CategoryIcon({ icon, size = 18 }: { icon: IconKey; size?: number }) {
  const Icon = ICONS[icon] ?? Tag;
  return <Icon aria-hidden size={size} />;
}

/** Chip redondo con el color del usuario y el ícono en blanco. */
export function CategoryBadge({ icon, color }: { icon: IconKey; color: string }) {
  return (
    <span
      className={`grid size-10 shrink-0 place-items-center rounded-full ${inkClass(color)}`}
      style={{ backgroundColor: color }}
    >
      <CategoryIcon icon={icon} />
    </span>
  );
}
