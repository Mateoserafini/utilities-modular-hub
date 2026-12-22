import { addDays, todayInTimeZone } from '@hub/shared';
import type { Executor } from '../../config/db';
import {
  expenseCategories,
  habitLogs,
  habits,
  reminderCategories,
  reminders,
  transactions,
} from '../../db/schema';
import { eq } from 'drizzle-orm';

/** Tasa fija guardada del dólar de muestra: la demo nunca consulta DolarApi. */
const DEMO_USD_RATE = '1450.0000';

/**
 * Datos de muestra de una cuenta demo (CU-19), con fechas relativas a "hoy" en la zona del usuario.
 * Va dentro de la misma transacción que el alta, después de sembrar las categorías.
 */
export async function seedDemoData(
  db: Executor,
  user: { id: string; timezone: string },
  now: Date,
): Promise<void> {
  const userId = user.id;
  const today = todayInTimeZone(user.timezone, now);
  const ago = (days: number) => addDays(today, -days);

  const categories = await db
    .select({ id: expenseCategories.id, name: expenseCategories.name })
    .from(expenseCategories)
    .where(eq(expenseCategories.userId, userId));
  const category = (name: string) => categories.find((c) => c.name === name)!.id;

  const ars = (
    type: 'expense' | 'income',
    categoryName: string,
    description: string,
    amount: string,
    occurredAt: string,
  ) => ({
    userId,
    categoryId: category(categoryName),
    type,
    description,
    amount,
    currency: 'ARS',
    baseCurrency: 'ARS',
    exchangeRate: '1.0000',
    exchangeRateSource: 'same_currency',
    baseAmount: amount,
    occurredAt,
  });
  await db.insert(transactions).values([
    ars('expense', 'Comida', 'Supermercado', '12500.00', today),
    ars('expense', 'Suscripciones', 'Streaming', '5990.00', ago(2)),
    ars('expense', 'Transporte', 'Carga de SUBE', '3200.00', ago(3)),
    ars('income', 'Sueldo', 'Sueldo', '850000.00', `${today.slice(0, 7)}-01`),
    {
      userId,
      categoryId: category('Suscripciones'),
      type: 'expense',
      description: 'Suscripción en dólares',
      amount: '20.00',
      currency: 'USD',
      baseCurrency: 'ARS',
      exchangeRate: DEMO_USD_RATE,
      exchangeRateSource: 'manual',
      baseAmount: '29000.00',
      occurredAt: ago(1),
    },
  ]);

  const [water, reading] = await db
    .insert(habits)
    .values([
      { userId, name: 'Tomar agua', groupName: 'Salud', icon: 'droplet', color: '#0ea5e9' },
      {
        userId,
        name: 'Leer 20 minutos',
        groupName: 'Estudio',
        icon: 'book-open',
        color: '#6366f1',
      },
      { userId, name: 'Caminar', groupName: 'Salud', icon: 'footprints', color: '#16a34a' },
    ])
    .returning({ id: habits.id });
  await db
    .insert(habitLogs)
    .values([
      ...[0, 1, 2, 3, 4].map((days) => ({ userId, habitId: water!.id, logDate: ago(days) })),
      ...[1, 2, 3].map((days) => ({ userId, habitId: reading!.id, logDate: ago(days) })),
    ]);

  const reminderCats = await db
    .select({ id: reminderCategories.id, name: reminderCategories.name })
    .from(reminderCategories)
    .where(eq(reminderCategories.userId, userId));
  const reminderCategory = (name: string) => reminderCats.find((c) => c.name === name)!.id;

  await db.insert(reminders).values([
    { userId, title: 'Llamar al médico', date: today, categoryId: reminderCategory('Salud') },
    {
      userId,
      title: 'Reunión con el equipo',
      date: addDays(today, 1),
      time: '10:00',
      notifyBeforeMinutes: 15,
      categoryId: reminderCategory('Trabajo'),
    },
    {
      userId,
      title: 'Pagar la luz',
      date: addDays(today, 3),
      categoryId: reminderCategory('Pagos'),
    },
    { userId, title: 'Comprar yerba', categoryId: reminderCategory('Casa') },
  ]);
}
