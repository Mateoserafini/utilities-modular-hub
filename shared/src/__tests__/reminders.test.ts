import { describe, expect, it } from 'vitest';
import {
  classifyReminders,
  createReminderInputSchema,
  completeReminderInputSchema,
  nextOccurrence,
  occurrencesBetween,
  updateReminderInputSchema,
  type ReminderLike,
} from '../index';

const base = { date: null, time: null, recurrence: 'none', weekdays: null } as const;

function reminder(overrides: Partial<ReminderLike> & { id?: string } = {}): ReminderLike {
  return { id: 'r', doneAt: null, completions: [], ...base, ...overrides };
}

describe('createReminderInputSchema', () => {
  it('aplica defaults: sin fecha, sin hora, no se repite, sin notas', () => {
    expect(createReminderInputSchema.parse({ title: '  Comprar pan ' })).toEqual({
      title: 'Comprar pan',
      notes: null,
      date: null,
      time: null,
      recurrence: 'none',
      weekdays: null,
    });
  });

  it('acepta fecha, hora y notas; las notas vacías pasan a null', () => {
    expect(
      createReminderInputSchema.parse({
        title: 'Médico',
        date: '2026-12-10',
        time: '09:30',
        notes: '  ',
      }),
    ).toMatchObject({ date: '2026-12-10', time: '09:30', notes: null });
  });

  it('ordena los días de la semana y los descarta si no es semanal', () => {
    expect(
      createReminderInputSchema.parse({
        title: 'Gym',
        date: '2026-12-09',
        recurrence: 'weekly',
        weekdays: [5, 1, 3],
      }).weekdays,
    ).toEqual([1, 3, 5]);
    expect(
      createReminderInputSchema.parse({
        title: 'Gym',
        date: '2026-12-09',
        recurrence: 'daily',
        weekdays: [1],
      }).weekdays,
    ).toBeNull();
  });

  it.each([
    [{ title: '   ' }, 'El título es obligatorio.'],
    [{ title: 'x'.repeat(121) }, 'Máximo 120 caracteres.'],
    [{ title: 'x', notes: 'n'.repeat(1001) }, 'Máximo 1000 caracteres.'],
    [{ title: 'x', date: '2026-02-30' }, 'Fecha inválida.'],
    [{ title: 'x', date: '2026-12-10', time: '25:00' }, 'Hora inválida (HH:MM).'],
    [{ title: 'x', date: '2026-12-10', time: '9:30' }, 'Hora inválida (HH:MM).'],
    [{ title: 'x', recurrence: 'yearly' }, 'Repetición inválida.'],
    [
      { title: 'x', recurrence: 'daily' },
      'Un recordatorio que se repite necesita fecha de inicio.',
    ],
    [{ title: 'x', date: '2026-12-10', recurrence: 'weekly' }, 'Elegí al menos un día.'],
    [
      { title: 'x', date: '2026-12-10', recurrence: 'weekly', weekdays: [] },
      'Elegí al menos un día.',
    ],
    [{ title: 'x', date: '2026-12-10', recurrence: 'weekly', weekdays: [7] }, 'Día inválido.'],
    [
      { title: 'x', date: '2026-12-10', recurrence: 'weekly', weekdays: [1, 1] },
      'Los días no pueden repetirse.',
    ],
    [{ title: 'x', time: '09:30' }, 'Para elegir una hora, elegí también la fecha.'],
  ])('rechaza %j con "%s"', (input, message) => {
    const result = createReminderInputSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.message)).toContain(message);
  });
});

describe('updateReminderInputSchema', () => {
  it('acepta cambios parciales', () => {
    expect(updateReminderInputSchema.parse({ title: ' Nuevo ' })).toEqual({ title: 'Nuevo' });
    expect(updateReminderInputSchema.parse({ date: null, time: null })).toEqual({
      date: null,
      time: null,
    });
  });

  it('rechaza un cuerpo vacío', () => {
    const result = updateReminderInputSchema.safeParse({});
    expect(result.error?.issues[0]?.message).toBe('No hay cambios para guardar.');
  });

  it('valida cada campo con los mismos mensajes', () => {
    expect(updateReminderInputSchema.safeParse({ title: '' }).error?.issues[0]?.message).toBe(
      'El título es obligatorio.',
    );
    expect(updateReminderInputSchema.safeParse({ weekdays: [9] }).error?.issues[0]?.message).toBe(
      'Día inválido.',
    );
  });
});

describe('completeReminderInputSchema', () => {
  it('la fecha es opcional pero debe ser real', () => {
    expect(completeReminderInputSchema.parse({})).toEqual({});
    expect(completeReminderInputSchema.parse({ date: '2026-12-09' })).toEqual({
      date: '2026-12-09',
    });
    expect(completeReminderInputSchema.safeParse({ date: '2026-13-01' }).success).toBe(false);
  });
});

describe('occurrencesBetween', () => {
  it('none: solo la fecha, con límites inclusivos', () => {
    const r = reminder({ date: '2026-12-10' });
    expect(occurrencesBetween(r, '2026-12-10', '2026-12-10')).toEqual(['2026-12-10']);
    expect(occurrencesBetween(r, '2026-12-01', '2026-12-31')).toEqual(['2026-12-10']);
    expect(occurrencesBetween(r, '2026-12-11', '2026-12-31')).toEqual([]);
    expect(occurrencesBetween(r, '2026-12-01', '2026-12-09')).toEqual([]);
  });

  it('sin fecha no hay ocurrencias; desde > hasta tampoco', () => {
    expect(occurrencesBetween(reminder(), '2026-12-01', '2026-12-31')).toEqual([]);
    const daily = reminder({ date: '2026-12-01', recurrence: 'daily' });
    expect(occurrencesBetween(daily, '2026-12-05', '2026-12-04')).toEqual([]);
  });

  it('daily: todos los días desde el inicio, no antes', () => {
    const r = reminder({ date: '2026-12-03', recurrence: 'daily' });
    expect(occurrencesBetween(r, '2026-12-01', '2026-12-05')).toEqual([
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
    ]);
    expect(occurrencesBetween(r, '2026-11-01', '2026-12-02')).toEqual([]);
    expect(occurrencesBetween(r, '2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('weekly con varios días: lunes y miércoles; el inicio que no coincide no cuenta', () => {
    // 2026-12-01 es martes.
    const r = reminder({ date: '2026-12-01', recurrence: 'weekly', weekdays: [1, 3] });
    expect(occurrencesBetween(r, '2026-12-01', '2026-12-14')).toEqual([
      '2026-12-02',
      '2026-12-07',
      '2026-12-09',
      '2026-12-14',
    ]);
  });

  it('weekly: el domingo es 0 y el sábado 6; el inicio que coincide cuenta', () => {
    // 2026-12-06 es domingo.
    const r = reminder({ date: '2026-12-06', recurrence: 'weekly', weekdays: [0, 6] });
    expect(occurrencesBetween(r, '2026-12-01', '2026-12-13')).toEqual([
      '2026-12-06',
      '2026-12-12',
      '2026-12-13',
    ]);
  });

  it('weekly sin días no tiene ocurrencias (y no se cuelga)', () => {
    const r = reminder({ date: '2026-12-01', recurrence: 'weekly', weekdays: [] });
    expect(occurrencesBetween(r, '2026-12-01', '2026-12-31')).toEqual([]);
    expect(nextOccurrence(r, '2026-12-01')).toBeNull();
  });

  it('weekly con weekdays corruptos fuera de 0..6 o duplicados no se cuelga', () => {
    for (const bad of [[7], [-1], [99], [-1, 7, 99]]) {
      const r = reminder({ date: '2026-12-01', recurrence: 'weekly', weekdays: bad });
      expect(occurrencesBetween(r, '2026-12-01', '2026-12-31')).toEqual([]);
      expect(nextOccurrence(r, '2026-12-01')).toBeNull();
    }

    const dup = reminder({ date: '2026-12-01', recurrence: 'weekly', weekdays: [1, 1] });
    expect(occurrencesBetween(dup, '2026-12-01', '2026-12-14')).toEqual([
      '2026-12-07',
      '2026-12-14',
    ]);

    const mixed = reminder({ date: '2026-12-01', recurrence: 'weekly', weekdays: [-1, 1, 8] });
    expect(occurrencesBetween(mixed, '2026-12-01', '2026-12-14')).toEqual([
      '2026-12-07',
      '2026-12-14',
    ]);
    expect(nextOccurrence(mixed, '2026-12-01')).toBe('2026-12-07');
  });

  it('fechas extremas (9999-12-31) cortan de forma segura sin colgar ni lanzar RangeError', () => {
    const daily = reminder({ date: '9999-12-31', recurrence: 'daily' });
    expect(occurrencesBetween(daily, '9999-12-31', '9999-12-31')).toEqual(['9999-12-31']);
    const weekly = reminder({ date: '9999-12-31', recurrence: 'weekly', weekdays: [0] });
    expect(nextOccurrence(weekly, '9999-12-31')).toBeNull();
    const monthly = reminder({ date: '9999-12-31', recurrence: 'monthly' });
    expect(occurrencesBetween(monthly, '9999-12-31', '9999-12-31')).toEqual(['9999-12-31']);
  });

  it('monthly día 31: cae en el último día del mes y vuelve al 31', () => {
    const r = reminder({ date: '2026-01-31', recurrence: 'monthly' });
    expect(occurrencesBetween(r, '2026-01-01', '2026-05-31')).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
      '2026-05-31',
    ]);
  });

  it('monthly: febrero bisiesto (29) y no bisiesto (28)', () => {
    const r = reminder({ date: '2028-01-31', recurrence: 'monthly' });
    expect(occurrencesBetween(r, '2028-02-01', '2028-02-29')).toEqual(['2028-02-29']);
    const s = reminder({ date: '2028-02-29', recurrence: 'monthly' });
    expect(occurrencesBetween(s, '2028-02-01', '2029-03-31')).toContain('2029-02-28');
    expect(occurrencesBetween(s, '2028-03-01', '2028-03-31')).toEqual(['2028-03-29']);
    const t = reminder({ date: '2026-01-30', recurrence: 'monthly' });
    expect(occurrencesBetween(t, '2026-02-01', '2026-02-28')).toEqual(['2026-02-28']);
  });

  it('monthly: respeta el inicio y cruza el año', () => {
    const r = reminder({ date: '2026-11-15', recurrence: 'monthly' });
    expect(occurrencesBetween(r, '2026-01-01', '2026-11-14')).toEqual([]);
    expect(occurrencesBetween(r, '2026-12-01', '2027-02-28')).toEqual([
      '2026-12-15',
      '2027-01-15',
      '2027-02-15',
    ]);
    expect(occurrencesBetween(r, '2026-11-16', '2026-12-14')).toEqual([]);
  });
});

describe('nextOccurrence', () => {
  it('none: la fecha si no pasó (inclusive), si no null', () => {
    const r = reminder({ date: '2026-12-10' });
    expect(nextOccurrence(r, '2026-12-10')).toBe('2026-12-10');
    expect(nextOccurrence(r, '2026-12-09')).toBe('2026-12-10');
    expect(nextOccurrence(r, '2026-12-11')).toBeNull();
    expect(nextOccurrence(reminder(), '2026-12-11')).toBeNull();
  });

  it('daily: hoy, o el inicio si todavía no llegó', () => {
    const r = reminder({ date: '2026-12-20', recurrence: 'daily' });
    expect(nextOccurrence(r, '2026-12-09')).toBe('2026-12-20');
    expect(nextOccurrence(r, '2026-12-25')).toBe('2026-12-25');
  });

  it('weekly: el próximo día elegido', () => {
    const r = reminder({ date: '2026-12-01', recurrence: 'weekly', weekdays: [1, 3] });
    expect(nextOccurrence(r, '2026-12-09')).toBe('2026-12-09');
    expect(nextOccurrence(r, '2026-12-10')).toBe('2026-12-14');
  });

  it('monthly día 31: febrero → 28, después marzo → 31', () => {
    const r = reminder({ date: '2026-01-31', recurrence: 'monthly' });
    expect(nextOccurrence(r, '2026-02-01')).toBe('2026-02-28');
    expect(nextOccurrence(r, '2026-02-28')).toBe('2026-02-28');
    expect(nextOccurrence(r, '2026-03-01')).toBe('2026-03-31');
    expect(nextOccurrence(r, '2026-04-01')).toBe('2026-04-30');
  });
});

const TODAY = '2026-12-09'; // miércoles

describe('classifyReminders', () => {
  const ids = (list: { reminder: { id: string } }[]) => list.map((o) => o.reminder.id);

  it('único: pasado sin hacer → Vencidos; hoy → Hoy; futuro → Próximos; sin fecha → Sin fecha', () => {
    const result = classifyReminders(
      [
        reminder({ id: 'old', date: '2026-12-01' }),
        reminder({ id: 'now', date: TODAY }),
        reminder({ id: 'soon', date: '2026-12-10' }),
        reminder({ id: 'note' }),
      ],
      TODAY,
    );
    expect(ids(result.overdue)).toEqual(['old']);
    expect(ids(result.today)).toEqual(['now']);
    expect(ids(result.upcoming)).toEqual(['soon']);
    expect(ids(result.undated)).toEqual(['note']);
    expect(result.overdue[0]).toMatchObject({ date: '2026-12-01', done: false });
  });

  it('único hecho: se oculta, salvo el de hoy que queda tachado', () => {
    const doneAt = '2026-12-09T12:00:00.000Z';
    const result = classifyReminders(
      [
        reminder({ id: 'old', date: '2026-12-01', doneAt }),
        reminder({ id: 'now', date: TODAY, doneAt }),
        reminder({ id: 'soon', date: '2026-12-20', doneAt }),
        reminder({ id: 'note', doneAt }),
      ],
      TODAY,
    );
    expect(ids(result.overdue)).toEqual([]);
    expect(ids(result.upcoming)).toEqual([]);
    expect(ids(result.undated)).toEqual([]);
    expect(result.today).toEqual([
      expect.objectContaining({
        date: TODAY,
        done: true,
        reminder: expect.objectContaining({ id: 'now' }),
      }),
    ]);
  });

  it('único con fecha lejana: siempre en Próximos (sin tope de 60 días)', () => {
    const result = classifyReminders([reminder({ id: 'far', date: '2027-06-01' })], TODAY);
    expect(ids(result.upcoming)).toEqual(['far']);
  });

  it('diario: aparece hoy (hecho o no) y mañana en Próximos', () => {
    const r = reminder({ id: 'd', date: '2026-12-01', recurrence: 'daily', completions: [TODAY] });
    const result = classifyReminders([r], TODAY);
    expect(result.today).toEqual([expect.objectContaining({ date: TODAY, done: true })]);
    expect(result.upcoming).toEqual([expect.objectContaining({ date: '2026-12-10', done: false })]);
  });

  it('recurrente: vence la ocurrencia pasada más reciente sin tachar, solo una y dentro de 7 días', () => {
    const r = reminder({
      id: 'd',
      date: '2026-11-01',
      recurrence: 'daily',
      completions: ['2026-12-08'],
    });
    // Ayer está tachada; antes de ayer (12-07) es la más reciente pendiente.
    const result = classifyReminders([r], TODAY);
    expect(result.overdue).toEqual([expect.objectContaining({ date: '2026-12-07', done: false })]);
  });

  it('recurrente: nada vence si las últimas 7 ocurrencias están tachadas o son más viejas', () => {
    const week = [
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
    ];
    const daily = reminder({ id: 'd', date: '2026-11-01', recurrence: 'daily', completions: week });
    expect(classifyReminders([daily], TODAY).overdue).toEqual([]);
    // Mensual del 1/11: la ocurrencia pasada más cercana (12/01) hace 8 días queda fuera.
    const monthly = reminder({ id: 'm', date: '2026-11-01', recurrence: 'monthly' });
    expect(classifyReminders([monthly], TODAY).overdue).toEqual([]);
    // Con 7 días justos (12/02) sí vence.
    const edge = reminder({ id: 'e', date: '2026-11-02', recurrence: 'monthly' });
    expect(classifyReminders([edge], TODAY).overdue).toEqual([
      expect.objectContaining({ date: '2026-12-02' }),
    ]);
  });

  it('recurrente que empieza en el futuro: solo Próximos con la fecha de inicio', () => {
    const r = reminder({
      id: 'f',
      date: '2026-12-20',
      recurrence: 'weekly',
      weekdays: [0, 1, 2, 3, 4, 5, 6],
    });
    const result = classifyReminders([r], TODAY);
    expect(result.overdue).toEqual([]);
    expect(result.today).toEqual([]);
    expect(result.upcoming).toEqual([expect.objectContaining({ date: '2026-12-20' })]);
  });

  it('recurrente: la próxima ocurrencia más allá de 60 días no se lista', () => {
    const near = reminder({ id: 'near', date: '2026-02-09', recurrence: 'monthly' });
    // 2027-02-09 está a 62 días de hoy; la anterior (2027-01-09) a 31.
    const far = reminder({ id: 'far', date: '2027-02-09', recurrence: 'monthly' });
    const result = classifyReminders([near, far], TODAY);
    expect(ids(result.upcoming)).toEqual(['near']);
    // Borde: 60 días exactos (2027-02-07) sí entra.
    const edge = reminder({ id: 'edge', date: '2027-02-07', recurrence: 'none' });
    const edgeRec = reminder({ id: 'edge2', date: '2027-02-07', recurrence: 'daily' });
    expect(ids(classifyReminders([edge, edgeRec], TODAY).upcoming)).toEqual(['edge', 'edge2']);
    const over = reminder({ id: 'over', date: '2027-02-08', recurrence: 'daily' });
    expect(classifyReminders([over], TODAY).upcoming).toEqual([]);
  });

  it('Próximos se ordena por fecha y luego por hora (sin hora primero)', () => {
    const result = classifyReminders(
      [
        reminder({ id: 'c', date: '2026-12-11', time: '08:00' }),
        reminder({ id: 'b', date: '2026-12-10', time: '18:00' }),
        reminder({ id: 'a2', date: '2026-12-10', time: '07:30' }),
        reminder({ id: 'a1', date: '2026-12-10' }),
      ],
      TODAY,
    );
    expect(ids(result.upcoming)).toEqual(['a1', 'a2', 'b', 'c']);
  });

  it('Hoy y Vencidos también se ordenan por hora y fecha', () => {
    const result = classifyReminders(
      [
        reminder({ id: 't2', date: TODAY, time: '20:00' }),
        reminder({ id: 't1', date: TODAY, time: '08:00' }),
        reminder({ id: 'o2', date: '2026-12-05' }),
        reminder({ id: 'o1', date: '2026-12-01' }),
      ],
      TODAY,
    );
    expect(ids(result.today)).toEqual(['t1', 't2']);
    expect(ids(result.overdue)).toEqual(['o1', 'o2']);
  });

  it('Sin fecha conserva el orden recibido', () => {
    const result = classifyReminders([reminder({ id: 'x' }), reminder({ id: 'a' })], TODAY);
    expect(ids(result.undated)).toEqual(['x', 'a']);
  });

  it('cruza fin de año (31/12 y 01/01) y año bisiesto (29/02) respetando ventanas de 7 y 60 días', () => {
    const nye = classifyReminders(
      [
        reminder({ id: 'daily', date: '2026-12-01', recurrence: 'daily' }),
        reminder({ id: 'far', date: '2027-03-01', recurrence: 'daily' }),
        reminder({ id: 'too-far', date: '2027-03-02', recurrence: 'daily' }),
      ],
      '2026-12-31',
    );
    expect(nye.today).toEqual([expect.objectContaining({ date: '2026-12-31' })]);
    expect(nye.overdue).toEqual([expect.objectContaining({ date: '2026-12-30' })]);
    expect(ids(nye.upcoming)).toEqual(['daily', 'far']);
    expect(nye.upcoming[0]?.date).toBe('2027-01-01');

    const newYear = classifyReminders(
      [
        reminder({ id: 'edge-overdue', date: '2026-12-25', recurrence: 'none' }),
        reminder({ id: 'rec-overdue', date: '2026-11-25', recurrence: 'monthly' }),
        reminder({ id: 'rec-old', date: '2026-11-24', recurrence: 'monthly' }),
      ],
      '2027-01-01',
    );
    // 2026-12-25 está exactamente a 7 días de 2027-01-01; 2026-12-24 está a 8 días.
    expect(ids(newYear.overdue)).toEqual(['edge-overdue', 'rec-overdue']);

    const leap = classifyReminders(
      [
        reminder({ id: 'leap-day', date: '2028-01-31', recurrence: 'monthly' }),
        reminder({ id: 'within-60', date: '2028-04-29', recurrence: 'daily' }),
        reminder({ id: 'over-60', date: '2028-04-30', recurrence: 'daily' }),
      ],
      '2028-02-29',
    );
    expect(leap.today).toEqual([expect.objectContaining({ date: '2028-02-29' })]);
    expect(ids(leap.upcoming)).toEqual(['leap-day', 'within-60']);
    expect(leap.upcoming[0]?.date).toBe('2028-03-31');
  });
});
