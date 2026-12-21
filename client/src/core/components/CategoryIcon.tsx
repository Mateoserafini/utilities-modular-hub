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

/** Etiquetas accesibles en español para el selector de íconos de categoría. */
export const CATEGORY_ICON_LABELS: Record<IconKey, string> = {
  home: 'Casa',
  receipt: 'Recibo',
  zap: 'Energía',
  flame: 'Gas',
  utensils: 'Comida',
  car: 'Auto',
  headphones: 'Auriculares',
  tag: 'Etiqueta',
  briefcase: 'Trabajo',
  laptop: 'Computadora',
  wallet: 'Billetera',
  'shopping-cart': 'Supermercado',
  'shopping-bag': 'Compras',
  coffee: 'Café',
  'heart-pulse': 'Salud',
  pill: 'Farmacia',
  dumbbell: 'Gimnasio',
  'graduation-cap': 'Educación',
  'book-open': 'Libros',
  plane: 'Viajes',
  bus: 'Colectivo',
  fuel: 'Nafta',
  wifi: 'Internet',
  smartphone: 'Celular',
  tv: 'Televisión',
  'gamepad-2': 'Juegos',
  film: 'Cine',
  music: 'Música',
  gift: 'Regalo',
  baby: 'Bebé',
  'paw-print': 'Mascotas',
  shirt: 'Ropa',
  scissors: 'Peluquería',
  wrench: 'Herramientas',
  landmark: 'Banco',
  'piggy-bank': 'Ahorro',
  banknote: 'Billete',
  coins: 'Monedas',
  'trending-up': 'Inversiones',
  droplet: 'Agua',
};

export function CategoryIcon({ icon, size = 18 }: { icon: IconKey; size?: number }) {
  const Icon = ICONS[icon] ?? Tag;
  return <Icon aria-hidden size={size} />;
}

/** Chip redondo con el color del usuario y tinta calculada por contraste WCAG. */
export function CategoryBadge({
  icon,
  color,
  size = 'md',
}: {
  icon: IconKey;
  color: string;
  size?: 'sm' | 'md';
}) {
  const box = size === 'sm' ? 'size-7' : 'size-10';
  const iconSize = size === 'sm' ? 14 : 18;
  return (
    <span
      className={`grid ${box} shrink-0 place-items-center rounded-full ${inkClass(color)}`}
      style={{ backgroundColor: color }}
    >
      <CategoryIcon icon={icon} size={iconSize} />
    </span>
  );
}
