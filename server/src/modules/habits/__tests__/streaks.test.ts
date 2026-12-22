import { describe, expect, it } from 'vitest';
import { addDays, computeStreaks, isoWeekday, weekMatrix } from '../streaks';

const daily = { frequencyType: 'daily' as const, targetDays: null };
// Lunes, miércoles y viernes.
const lmv = { frequencyType: 'weekdays' as const, targetDays: [1, 3, 5] };

// 2026-12-07 es lunes.
describe('utilidades de fecha', () => {
  it('isoWeekday: 1 = lunes … 7 = domingo', () => {
    expect(isoWeekday('2026-12-07')).toBe(1);
    expect(isoWeekday('2026-12-13')).toBe(7);
  });

  it('addDays cruza meses y años', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('hábito diario', () => {
  it('cuenta días seguidos hasta hoy', () => {
    const done = ['2026-12-07', '2026-12-08', '2026-12-09'];
    expect(computeStreaks(daily, done, '2026-12-09')).toEqual({ currentStreak: 3, bestStreak: 3 });
  });

  it('si hoy todavía no se marcó, cuenta desde ayer (no muestra 0 con el día en curso)', () => {
    const done = ['2026-12-07', '2026-12-08'];
    expect(computeStreaks(daily, done, '2026-12-09').currentStreak).toBe(2);
  });

  it('un día salteado antes de ayer corta la racha actual', () => {
    const done = ['2026-12-05', '2026-12-06', '2026-12-08'];
    expect(computeStreaks(daily, done, '2026-12-10')).toEqual({ currentStreak: 0, bestStreak: 2 });
  });

  it('la mejor racha es la máxima histórica', () => {
    const done = [
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
      '2026-11-04',
      '2026-12-08',
      '2026-12-09',
    ];
    expect(computeStreaks(daily, done, '2026-12-09')).toEqual({ currentStreak: 2, bestStreak: 4 });
  });

  it('sin registros todo es 0', () => {
    expect(computeStreaks(daily, [], '2026-12-09')).toEqual({ currentStreak: 0, bestStreak: 0 });
  });

  it('ignora registros futuros respecto de la fecha de referencia', () => {
    expect(computeStreaks(daily, ['2026-12-09', '2026-12-10'], '2026-12-09').currentStreak).toBe(1);
  });

  it('cruza fin de año y año bisiesto sin perder racha', () => {
    expect(
      computeStreaks(daily, ['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01'),
    ).toEqual({ currentStreak: 3, bestStreak: 3 });
    expect(
      computeStreaks(daily, ['2028-02-28', '2028-02-29', '2028-03-01'], '2028-03-01'),
    ).toEqual({ currentStreak: 3, bestStreak: 3 });
    // Semanal (lun/mié/vie) cruzando fin de año: lun 28/12, mié 30/12, vie 1/1.
    expect(computeStreaks(lmv, ['2026-12-28', '2026-12-30', '2027-01-01'], '2027-01-01')).toEqual({
      currentStreak: 3,
      bestStreak: 3,
    });
  });
});

describe('hábito semanal (lun/mié/vie)', () => {
  it('los días que no tocan no cortan la racha', () => {
    // lun 7, mié 9, vie 11 cumplidos; consulta sábado 12.
    const done = ['2026-12-07', '2026-12-09', '2026-12-11'];
    expect(computeStreaks(lmv, done, '2026-12-12')).toEqual({ currentStreak: 3, bestStreak: 3 });
  });

  it('un día objetivo salteado corta la racha', () => {
    // lun 7 y vie 11 cumplidos, mié 9 no.
    const done = ['2026-12-07', '2026-12-11'];
    expect(computeStreaks(lmv, done, '2026-12-12')).toEqual({ currentStreak: 1, bestStreak: 1 });
  });

  it('si hoy toca y no se marcó, cuenta desde el día objetivo anterior', () => {
    // mié 9 consulta; lun 7 y vie 4 cumplidos.
    const done = ['2026-12-04', '2026-12-07'];
    expect(computeStreaks(lmv, done, '2026-12-09').currentStreak).toBe(2);
  });

  it('un registro en un día que no toca no suma ni corta', () => {
    const done = ['2026-12-07', '2026-12-08', '2026-12-09'];
    expect(computeStreaks(lmv, done, '2026-12-09')).toEqual({ currentStreak: 2, bestStreak: 2 });
  });

  it('cruza semanas: vie → lun siguiente es consecutivo', () => {
    const done = ['2026-12-04', '2026-12-07'];
    expect(computeStreaks(lmv, done, '2026-12-07').bestStreak).toBe(2);
  });
});

describe('weekMatrix', () => {
  it('devuelve 7 días del más viejo al más nuevo, con cumplido y si tocaba', () => {
    const week = weekMatrix(lmv, ['2026-12-07', '2026-12-09'], '2026-12-13');
    expect(week).toEqual([
      { date: '2026-12-07', done: true, target: true },
      { date: '2026-12-08', done: false, target: false },
      { date: '2026-12-09', done: true, target: true },
      { date: '2026-12-10', done: false, target: false },
      { date: '2026-12-11', done: false, target: true },
      { date: '2026-12-12', done: false, target: false },
      { date: '2026-12-13', done: false, target: false },
    ]);
  });
});

describe('datos corruptos en la base', () => {
  it('días objetivo que no existen en la semana no cuelgan el cálculo: rachas en 0', () => {
    for (const targetDays of [[0], [8, 9]]) {
      expect(
        computeStreaks({ frequencyType: 'weekdays', targetDays }, ['2026-12-07'], '2026-12-09'),
      ).toEqual({ currentStreak: 0, bestStreak: 0 });
    }
  });
});
