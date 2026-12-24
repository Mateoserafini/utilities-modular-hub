import { describe, expect, it } from 'vitest';
import { reminderAlertMayBeMissed, upcomingReminderAlert } from '../index';

const BA = 'America/Argentina/Buenos_Aires'; // UTC-3, sin horario de verano.
// Miércoles 9/12/2026, 16:00 en Buenos Aires.
const NOW = new Date('2026-12-09T19:00:00Z');

type Schedule = Parameters<typeof upcomingReminderAlert>[0];

const schedule = (overrides: Partial<Schedule> = {}): Schedule => ({
  date: '2026-12-09',
  time: '17:00',
  recurrence: 'none',
  weekdays: null,
  notifyBeforeMinutes: 15,
  ...overrides,
});

const next = (s: ReturnType<typeof schedule>, timeZone = BA, now = NOW) => {
  const { at, passed } = upcomingReminderAlert(s, timeZone, now);
  return { at: at?.toISOString() ?? null, passed };
};

describe('upcomingReminderAlert', () => {
  it('único futuro: la hora menos la anticipación, en la zona del usuario', () => {
    expect(next(schedule())).toEqual({ at: '2026-12-09T19:45:00.000Z', passed: false });
  });

  it('el mismo recordatorio en otra zona horaria es otro instante', () => {
    expect(next(schedule({ time: '23:00' }), 'Europe/Madrid')).toEqual({
      at: '2026-12-09T21:45:00.000Z',
      passed: false,
    });
  });

  it('dentro de los últimos 15 minutos todavía sale; a los 15 justos ya no', () => {
    // Aviso 15:46: hace 14 minutos.
    expect(next(schedule({ time: '16:01' }))).toEqual({
      at: '2026-12-09T18:46:00.000Z',
      passed: false,
    });
    // Aviso 15:45: hace 15 minutos.
    expect(next(schedule({ time: '16:00' }))).toEqual({ at: null, passed: true });
  });

  it('1440 minutos: avisa el día anterior, y si ese momento pasó no avisa', () => {
    expect(next(schedule({ date: '2026-12-10', notifyBeforeMinutes: 1440 }))).toEqual({
      at: '2026-12-09T20:00:00.000Z',
      passed: false,
    });
    expect(next(schedule({ date: '2026-12-10', time: '09:00', notifyBeforeMinutes: 1440 }))).toEqual(
      { at: null, passed: true },
    );
  });

  it('cruza la medianoche: 00:05 con 15 min antes avisa a las 23:50 del día anterior', () => {
    expect(next(schedule({ date: '2026-12-10', time: '00:05' }))).toEqual({
      at: '2026-12-10T02:50:00.000Z',
      passed: false,
    });
  });

  it('recurrente con el de hoy pasado: informa el próximo', () => {
    expect(next(schedule({ date: '2026-12-01', time: '10:00', recurrence: 'daily' }))).toEqual({
      at: '2026-12-10T12:45:00.000Z',
      passed: true,
    });
  });

  it('recurrente que empieza más adelante no da nada por pasado', () => {
    expect(next(schedule({ date: '2026-12-20', time: '10:00', recurrence: 'daily' }))).toEqual({
      at: '2026-12-20T12:45:00.000Z',
      passed: false,
    });
  });

  it('una ocurrencia tachada no avisa (como en el server)', () => {
    expect(
      next(schedule({ recurrence: 'daily', completions: ['2026-12-09'] })),
    ).toEqual({ at: '2026-12-10T19:45:00.000Z', passed: false });
  });

  it('semanal sin días elegidos: no hay nada que informar', () => {
    expect(next(schedule({ recurrence: 'weekly', weekdays: [] }))).toEqual({
      at: null,
      passed: false,
    });
  });
});

describe('reminderAlertMayBeMissed', () => {
  const agedSeconds = (seconds: number) =>
    reminderAlertMayBeMissed(new Date(NOW.getTime() - seconds * 1000), NOW);

  it('un aviso futuro o de hace menos de 10 minutos sale seguro', () => {
    expect([-60, 0, 9 * 60, 10 * 60 - 1].map(agedSeconds)).toEqual([false, false, false, false]);
  });

  it('desde los 10 minutos el próximo tick puede caer fuera de la ventana', () => {
    expect([10 * 60, 15 * 60 - 1].map(agedSeconds)).toEqual([true, true]);
  });
});
