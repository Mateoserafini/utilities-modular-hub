import { describe, expect, it } from 'vitest';
import {
  CALENDAR_MAX_RANGE_DAYS,
  groupOccurrencesByDay,
  monthGrid,
  reminderRangeQuerySchema,
  weekOf,
  type ReminderLike,
} from '../index';

const RANGE_MESSAGE = 'Indicá un rango de fechas válido de hasta 62 días.';

type Item = ReminderLike & { title: string };
function reminder(overrides: Partial<Item> = {}): Item {
  return {
    id: 'r',
    title: 'T',
    doneAt: null,
    completions: [],
    date: null,
    time: null,
    recurrence: 'none',
    weekdays: null,
    ...overrides,
  };
}

describe('monthGrid', () => {
  it('semanas completas de lunes a domingo con días de los meses vecinos', () => {
    const grid = monthGrid('2026-12'); // 1/12 es martes; 31/12 es jueves
    expect(grid).toHaveLength(5);
    expect(grid[0]).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(grid[4]!.at(-1)).toBe('2027-01-03');
    for (const week of grid) expect(week).toHaveLength(7);
  });

  it('un mes que empieza en lunes no suma días del mes anterior', () => {
    const grid = monthGrid('2026-06'); // 1/6/2026 es lunes
    expect(grid[0]![0]).toBe('2026-06-01');
    expect(grid.at(-1)!.at(-1)).toBe('2026-07-05');
  });

  it('un mes que empieza en domingo arranca el lunes anterior (6 días del mes previo)', () => {
    const grid = monthGrid('2026-02'); // 1/2/2026 es domingo
    expect(grid[0]).toEqual([
      '2026-01-26',
      '2026-01-27',
      '2026-01-28',
      '2026-01-29',
      '2026-01-30',
      '2026-01-31',
      '2026-02-01',
    ]);
    expect(grid).toHaveLength(5);
    expect(grid[4]!.at(-1)).toBe('2026-03-01');
  });

  it('febrero de 28 días que empieza en lunes ocupa exactamente 4 semanas', () => {
    const grid = monthGrid('2027-02'); // 1/2/2027 es lunes
    expect(grid).toHaveLength(4);
    expect(grid[3]!.at(-1)).toBe('2027-02-28');
  });

  it('febrero bisiesto incluye el 29', () => {
    const days = monthGrid('2024-02').flat();
    expect(days).toContain('2024-02-29');
    expect(days.filter((d) => d.startsWith('2024-02'))).toHaveLength(29);
  });

  it('un mes puede ocupar 6 semanas', () => {
    expect(monthGrid('2026-08')).toHaveLength(6); // 1/8/2026 sábado
  });

  it('en los bordes 1900 y 2100 no falla y se extiende a días fuera del rango válido', () => {
    const first = monthGrid('1900-01'); // 1/1/1900 es lunes
    expect(first[0]![0]).toBe('1900-01-01');
    const last = monthGrid('2100-12');
    expect(last[0]![0]).toBe('2100-11-29');
    expect(last.at(-1)!.at(-1)).toBe('2101-01-02');
    const before = monthGrid('1900-02');
    expect(before[0]![0]).toBe('1900-01-29');
  });
});

describe('weekOf', () => {
  it('devuelve de lunes a domingo la semana que contiene la fecha', () => {
    const week = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'];
    expect(weekOf('2026-12-09')).toEqual([...week, '2026-12-12', '2026-12-13']);
  });

  it('el lunes abre su semana y el domingo la cierra', () => {
    expect(weekOf('2026-12-07')[0]).toBe('2026-12-07');
    expect(weekOf('2026-12-13')[0]).toBe('2026-12-07');
    expect(weekOf('2026-12-13')[6]).toBe('2026-12-13');
  });

  it('cruza el cambio de mes y de año', () => {
    expect(weekOf('2026-12-31')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
  });
});

describe('groupOccurrencesByDay', () => {
  it('agrupa por día, excluye los sin fecha e incluye los hechos', () => {
    const grouped = groupOccurrencesByDay(
      [
        reminder({ id: 'a', title: 'Único', date: '2026-12-09' }),
        reminder({ id: 'b', title: 'Hecho', date: '2026-12-10', doneAt: '2026-12-10T10:00:00Z' }),
        reminder({ id: 'c', title: 'Sin fecha' }),
        reminder({ id: 'd', title: 'Fuera', date: '2027-02-01' }),
      ],
      '2026-12-09',
      '2026-12-11',
    );
    expect(Object.keys(grouped)).toEqual(['2026-12-09', '2026-12-10']);
    expect(grouped['2026-12-09']).toEqual([
      { reminder: expect.objectContaining({ id: 'a' }), date: '2026-12-09', done: false },
    ]);
    expect(grouped['2026-12-10']![0]).toMatchObject({ date: '2026-12-10', done: true });
  });

  it('un recordatorio que se repite aparece en cada ocurrencia con done según sus marcas', () => {
    const grouped = groupOccurrencesByDay(
      [
        reminder({
          id: 'w',
          date: '2026-12-01',
          recurrence: 'weekly',
          weekdays: [1, 3],
          completions: ['2026-12-07'],
        }),
      ],
      '2026-12-07',
      '2026-12-13',
    );
    expect(Object.keys(grouped)).toEqual(['2026-12-07', '2026-12-09']);
    expect(grouped['2026-12-07']![0]!.done).toBe(true);
    expect(grouped['2026-12-09']![0]!.done).toBe(false);
  });

  it('un único con doneAt no afecta a una ocurrencia recurrente de otra fecha (usa completions)', () => {
    const grouped = groupOccurrencesByDay(
      [reminder({ date: '2026-12-01', recurrence: 'daily', doneAt: '2026-12-02T00:00:00Z' })],
      '2026-12-02',
      '2026-12-02',
    );
    expect(grouped['2026-12-02']![0]!.done).toBe(false);
  });

  it('ordena dentro del día: sin hora primero, luego hora, luego título', () => {
    const day = '2026-12-09';
    const grouped = groupOccurrencesByDay(
      [
        reminder({ id: '1', title: 'B', date: day, time: '09:00' }),
        reminder({ id: '2', title: 'Z', date: day }),
        reminder({ id: '3', title: 'A', date: day, time: '09:00' }),
        reminder({ id: '4', title: 'M', date: day, time: '08:30' }),
        reminder({ id: '5', title: 'C', date: day }),
      ],
      day,
      day,
    );
    expect(grouped[day]!.map((i) => i.reminder.id)).toEqual(['5', '2', '4', '3', '1']);
  });

  it('sin recordatorios devuelve un objeto vacío', () => {
    expect(groupOccurrencesByDay([], '2026-12-01', '2026-12-31')).toEqual({});
  });
});

describe('reminderRangeQuerySchema', () => {
  it('sin from ni to es válido y no trae rango', () => {
    expect(reminderRangeQuerySchema.parse({})).toEqual({});
  });

  it('acepta un rango válido, con los bordes inclusivos', () => {
    expect(reminderRangeQuerySchema.parse({ from: '2026-12-01', to: '2026-12-01' })).toEqual({
      from: '2026-12-01',
      to: '2026-12-01',
    });
    expect(CALENDAR_MAX_RANGE_DAYS).toBe(62);
    expect(
      reminderRangeQuerySchema.safeParse({ from: '2026-12-01', to: '2027-01-31' }).success,
    ).toBe(true); // 62 días
    expect(
      reminderRangeQuerySchema.safeParse({ from: '2026-12-01', to: '2027-02-01' }).success,
    ).toBe(false); // 63 días
  });

  it.each([
    ['solo from', { from: '2026-12-01' }],
    ['solo to', { to: '2026-12-01' }],
    ['fecha inexistente', { from: '2026-02-30', to: '2026-03-02' }],
    ['formato inválido', { from: 'hoy', to: '2026-03-02' }],
    ['año fuera de 1900-2100', { from: '2100-12-01', to: '2101-01-02' }],
    ['from posterior a to', { from: '2026-12-02', to: '2026-12-01' }],
    ['más de 62 días', { from: '2026-01-01', to: '2026-12-31' }],
    ['valor repetido', { from: ['2026-12-01', '2026-12-02'], to: '2026-12-03' }],
    ['vacíos', { from: '', to: '' }],
  ])('%s → un solo mensaje', (_name, query) => {
    const result = reminderRangeQuerySchema.safeParse(query);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map((i) => i.message)).toEqual([RANGE_MESSAGE]);
  });
});
