import { describe, expect, it } from 'vitest';
import {
  createReminderInputSchema,
  localDateTimeInTimeZone,
  reminderSchema,
  updateReminderInputSchema,
  zonedDateTimeToUtc,
} from '../index';

describe('zonedDateTimeToUtc', () => {
  it('convierte con el desfase fijo de Buenos Aires (UTC-3)', () => {
    expect(zonedDateTimeToUtc('2026-12-09', '22:30', 'America/Argentina/Buenos_Aires')).toEqual(
      new Date('2026-12-10T01:30:00Z'),
    );
  });

  it('respeta el cambio de hora de Nueva York (adelanto del 8/3/2026)', () => {
    // Antes del cambio: EST (UTC-5). Después: EDT (UTC-4).
    expect(zonedDateTimeToUtc('2026-03-08', '01:30', 'America/New_York')).toEqual(
      new Date('2026-03-08T06:30:00Z'),
    );
    expect(zonedDateTimeToUtc('2026-03-08', '03:30', 'America/New_York')).toEqual(
      new Date('2026-03-08T07:30:00Z'),
    );
    expect(zonedDateTimeToUtc('2026-03-09', '09:00', 'America/New_York')).toEqual(
      new Date('2026-03-09T13:00:00Z'),
    );
  });

  it('respeta el fin del horario de verano (1/11/2026)', () => {
    expect(zonedDateTimeToUtc('2026-11-01', '12:00', 'America/New_York')).toEqual(
      new Date('2026-11-01T17:00:00Z'),
    );
  });

  it('UTC no cambia nada', () => {
    expect(zonedDateTimeToUtc('2026-06-01', '00:00', 'UTC')).toEqual(
      new Date('2026-06-01T00:00:00Z'),
    );
  });
});

describe('localDateTimeInTimeZone', () => {
  it('devuelve fecha y hora locales', () => {
    expect(
      localDateTimeInTimeZone('America/Argentina/Buenos_Aires', new Date('2026-12-10T01:30:00Z')),
    ).toEqual({ date: '2026-12-09', time: '22:30' });
  });

  it('medianoche se expresa como 00:00', () => {
    expect(localDateTimeInTimeZone('UTC', new Date('2026-12-10T00:05:00Z'))).toEqual({
      date: '2026-12-10',
      time: '00:05',
    });
  });
});

describe('notifyBeforeMinutes', () => {
  it('al crear es opcional (el default 0 lo aplica la base)', () => {
    expect(createReminderInputSchema.parse({ title: 'x' }).notifyBeforeMinutes).toBeUndefined();
  });

  it('acepta null y los extremos 0 y 1440', () => {
    for (const value of [null, 0, 1440]) {
      expect(
        createReminderInputSchema.parse({ title: 'x', notifyBeforeMinutes: value })
          .notifyBeforeMinutes,
      ).toBe(value);
    }
  });

  it('rechaza negativos, más de 1440 y no enteros', () => {
    for (const value of [-1, 1441, 1.5]) {
      expect(
        createReminderInputSchema.safeParse({ title: 'x', notifyBeforeMinutes: value }).success,
      ).toBe(false);
      expect(updateReminderInputSchema.safeParse({ notifyBeforeMinutes: value }).success).toBe(
        false,
      );
    }
  });

  it('en la edición es parcial: sin el campo no aparece', () => {
    expect(updateReminderInputSchema.parse({ title: 'x' })).toEqual({ title: 'x' });
    expect(updateReminderInputSchema.parse({ notifyBeforeMinutes: 15 })).toEqual({
      notifyBeforeMinutes: 15,
    });
  });

  it('forma parte de reminderSchema', () => {
    const base = {
      id: '00000000-0000-4000-8000-000000000001',
      title: 'x',
      notes: null,
      date: null,
      time: null,
      recurrence: 'none',
      weekdays: null,
      doneAt: null,
      completions: [],
    };
    expect(reminderSchema.safeParse({ ...base, notifyBeforeMinutes: null }).success).toBe(true);
    expect(reminderSchema.safeParse({ ...base, notifyBeforeMinutes: 1.5 }).success).toBe(false);
  });
});
