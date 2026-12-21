import type { HabitIcon as HabitIconKey } from '@hub/shared';
import {
  Apple,
  Bike,
  BookOpen,
  Brain,
  CircleCheck,
  Code,
  Droplet,
  Dumbbell,
  Footprints,
  HeartPulse,
  Leaf,
  Moon,
  Music,
  Pencil,
  Pill,
  Sun,
  type LucideIcon,
} from 'lucide-react';

// Record tipado: si se agrega una clave al catálogo de shared, TypeScript exige su ícono.
const ICONS: Record<HabitIconKey, LucideIcon> = {
  'check-circle': CircleCheck,
  'book-open': BookOpen,
  dumbbell: Dumbbell,
  footprints: Footprints,
  bike: Bike,
  droplet: Droplet,
  apple: Apple,
  moon: Moon,
  sun: Sun,
  brain: Brain,
  'heart-pulse': HeartPulse,
  pill: Pill,
  music: Music,
  pencil: Pencil,
  code: Code,
  leaf: Leaf,
};

/** Etiquetas accesibles en español para el selector de íconos de hábitos. */
export const HABIT_ICON_LABELS: Record<HabitIconKey, string> = {
  'check-circle': 'Tilde',
  'book-open': 'Lectura',
  dumbbell: 'Ejercicio',
  footprints: 'Caminata',
  bike: 'Bicicleta',
  droplet: 'Agua',
  apple: 'Alimentación',
  moon: 'Descanso',
  sun: 'Mañana',
  brain: 'Estudio',
  'heart-pulse': 'Salud',
  pill: 'Medicación',
  music: 'Música',
  pencil: 'Escritura',
  code: 'Programación',
  leaf: 'Naturaleza',
};

export function HabitIcon({ icon, size = 18 }: { icon: HabitIconKey; size?: number }) {
  const Icon = ICONS[icon] ?? CircleCheck;
  return <Icon aria-hidden size={size} />;
}
