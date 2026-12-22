import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_REMINDER_CATEGORIES } from '@hub/shared';
import { closeDb, getDb } from '../../../config/db';
import { reminderCategories, reminders, users } from '../../../db/schema';
import { resetDb } from '../../../test/db';

beforeEach(resetDb);
afterAll(closeDb);

const migration = readFileSync(
  fileURLToPath(new URL('../../../db/migrations/0012_reminder_categories.sql', import.meta.url)),
  'utf8',
);
const backfill = migration
  .split('--> statement-breakpoint')
  .map((s) => s.trim())
  .find((s) => /^insert into "reminder_categories"/i.test(s));

class Rollback extends Error {}

describe('migración 0012: carga de las 5 categorías a usuarios existentes', () => {
  it('trae el statement de carga', () => {
    expect(backfill).toBeTruthy();
  });

  it('carga las 5 a un usuario previo sin tocar sus recordatorios (transacción revertida)', async () => {
    const db = getDb();
    const [user] = await db
      .insert(users)
      .values({ name: 'Previo', email: 'previo@example.com', passwordHash: null })
      .returning();
    await db.insert(reminders).values([
      { userId: user!.id, title: 'Sin fecha' },
      { userId: user!.id, title: 'Diario', date: '2026-12-01', recurrence: 'daily' },
    ]);
    const before = await db.select().from(reminders).where(eq(reminders.userId, user!.id));

    let checked = false;
    await db
      .transaction(async (tx) => {
        await tx.execute(sql.raw(backfill!));
        const cats = await tx
          .select()
          .from(reminderCategories)
          .where(eq(reminderCategories.userId, user!.id));
        expect(cats.map(({ name, color }) => ({ name, color }))).toEqual(
          expect.arrayContaining([...DEFAULT_REMINDER_CATEGORIES]),
        );
        expect(cats).toHaveLength(5);
        const after = await tx.select().from(reminders).where(eq(reminders.userId, user!.id));
        expect(after).toEqual(before);
        expect(after.every((r) => r.categoryId === null)).toBe(true);
        checked = true;
        throw new Rollback();
      })
      .catch((err) => {
        if (!(err instanceof Rollback)) throw err;
      });

    expect(checked).toBe(true);
    expect(await db.select().from(reminderCategories)).toHaveLength(0);
  });
});
