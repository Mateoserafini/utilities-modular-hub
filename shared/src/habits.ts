import { z } from 'zod';
import { isoDateSchema } from './dates';

/** Íconos de hábitos (nombres de Lucide). El client mapea cada clave a su componente. */
export const HABIT_ICONS = [
  'check-circle',
  'book-open',
  'dumbbell',
  'footprints',
  'bike',
  'droplet',
  'apple',
  'moon',
  'sun',
  'brain',
  'heart-pulse',
  'pill',
  'music',
  'pencil',
  'code',
  'leaf',
] as const;
export type HabitIcon = (typeof HABIT_ICONS)[number];

export const FREQUENCY_TYPES = ['daily', 'weekdays'] as const;
export type FrequencyType = (typeof FREQUENCY_TYPES)[number];

const colorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'El color debe tener formato #RRGGBB.')
  .transform((value) => value.toLowerCase());

/** 1 = lunes … 7 = domingo (ISO). */
const targetDaysSchema = z
  .array(z.number().int().min(1).max(7))
  .min(1, 'Elegí al menos un día.')
  .refine((days) => new Set(days).size === days.length, 'Los días no pueden repetirse.')
  .transform((days) => [...days].sort((a, b) => a - b));

const groupSchema = z
  .string()
  .trim()
  .max(40, 'Máximo 40 caracteres.')
  .nullable()
  .transform((value) => (value ? value : null));

const fields = {
  name: z.string().trim().min(1, 'El nombre es obligatorio.').max(80, 'Máximo 80 caracteres.'),
  groupName: groupSchema,
  icon: z.enum(HABIT_ICONS, { message: 'Ícono no disponible.' }),
  color: colorSchema,
  frequencyType: z.enum(FREQUENCY_TYPES),
  targetDays: targetDaysSchema.nullable(),
};

type FrequencyFields = { frequencyType?: FrequencyType; targetDays?: number[] | null };

function checkFrequency(value: FrequencyFields, ctx: z.RefinementCtx): void {
  if (value.frequencyType === 'weekdays' && !value.targetDays?.length) {
    ctx.addIssue({ code: 'custom', path: ['targetDays'], message: 'Elegí al menos un día.' });
  }
}

/** Color por defecto de hábitos en la paleta Hum (Pino). */
export const DEFAULT_HABIT_COLOR = '#1d786e';

export const createHabitInputSchema = z
  .object({
    name: fields.name,
    groupName: fields.groupName.default(null),
    icon: fields.icon.default('check-circle'),
    color: colorSchema.default(DEFAULT_HABIT_COLOR),
    frequencyType: fields.frequencyType.default('daily'),
    targetDays: targetDaysSchema.nullable().optional(),
  })
  .superRefine(checkFrequency)
  .transform((value) => ({
    ...value,
    targetDays: value.frequencyType === 'weekdays' ? (value.targetDays ?? null) : null,
  }));
export type CreateHabitInput = z.input<typeof createHabitInputSchema>;

export const updateHabitInputSchema = z
  .object(fields)
  .partial()
  .superRefine((value, ctx) => {
    if (Object.keys(value).length === 0) {
      ctx.addIssue({ code: 'custom', message: 'No hay cambios para guardar.' });
    }
    if (value.frequencyType === 'weekdays' && value.targetDays === null) {
      ctx.addIssue({ code: 'custom', path: ['targetDays'], message: 'Elegí al menos un día.' });
    }
  });
export type UpdateHabitInput = z.input<typeof updateHabitInputSchema>;

export const habitToggleInputSchema = z.object({ date: isoDateSchema.optional() });
export const habitListQuerySchema = z.object({ date: isoDateSchema.optional() });

export const habitDaySchema = z.object({
  date: z.string(),
  done: z.boolean(),
  /** Si ese día el hábito tocaba (siempre true en diarios). */
  target: z.boolean(),
});

export const habitSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  groupName: z.string().nullable(),
  icon: z.enum(HABIT_ICONS),
  color: z.string(),
  frequencyType: z.enum(FREQUENCY_TYPES),
  targetDays: z.array(z.number()).nullable(),
  doneToday: z.boolean(),
  /** Últimos 7 días terminando en la fecha consultada, del más viejo al más nuevo. */
  week: z.array(habitDaySchema),
  currentStreak: z.number().int(),
  bestStreak: z.number().int(),
});
export type Habit = z.infer<typeof habitSchema>;

export const habitResponseSchema = z.object({ data: habitSchema });
export const habitListResponseSchema = z.object({
  data: z.array(habitSchema),
  meta: z.object({ date: z.string() }),
});
export const habitDeleteResponseSchema = z.object({
  data: z.object({ id: z.uuid(), result: z.enum(['deleted', 'archived']) }),
});
