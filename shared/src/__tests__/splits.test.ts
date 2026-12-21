import { describe, expect, it } from 'vitest';
import { buildSplitMessage, splitExpenses, splitInputSchema, type SplitInput } from '../index';

const input = (rows: [string, string][], currency: SplitInput['currency'] = 'ARS'): SplitInput =>
  splitInputSchema.parse({
    currency,
    participants: rows.map(([name, amount]) => ({ name, amount })),
  });

const fmt = (amount: string) => `$ ${amount}`;

describe('splitExpenses', () => {
  it('reparte en partes iguales y arma los pagos (Mateo, Tomás, sin gasto, otro)', () => {
    const result = splitExpenses(
      input([
        ['Mateo', '30000'],
        ['Tomás', '3000'],
        ['Juan', '0'],
        ['Ana', '7000'],
      ]),
    );
    expect(result.total).toBe('40000.00');
    expect(result.each).toBe('10000.00');
    expect(result.exact).toBe(true);
    expect(result.participants).toEqual([
      { name: 'Mateo', paid: '30000.00', share: '10000.00', balance: '20000.00' },
      { name: 'Tomás', paid: '3000.00', share: '10000.00', balance: '-7000.00' },
      { name: 'Juan', paid: '0.00', share: '10000.00', balance: '-10000.00' },
      { name: 'Ana', paid: '7000.00', share: '10000.00', balance: '-3000.00' },
    ]);
    expect(result.transfers).toEqual([
      { from: 'Juan', to: 'Mateo', amount: '10000.00' },
      { from: 'Tomás', to: 'Mateo', amount: '7000.00' },
      { from: 'Ana', to: 'Mateo', amount: '3000.00' },
    ]);
  });

  it('reparte los centavos sobrantes de a uno, en el orden de las filas (100 entre 3)', () => {
    const result = splitExpenses(
      input([
        ['A', '100'],
        ['B', '0'],
        ['C', '0'],
      ]),
    );
    expect(result.each).toBe('33.33');
    expect(result.exact).toBe(false);
    expect(result.participants.map((p) => p.share)).toEqual(['33.34', '33.33', '33.33']);
    expect(result.participants.map((p) => p.balance)).toEqual(['66.66', '-33.33', '-33.33']);
    expect(result.transfers).toEqual([
      { from: 'B', to: 'A', amount: '33.33' },
      { from: 'C', to: 'A', amount: '33.33' },
    ]);
  });

  it('con todos iguales no hay pagos', () => {
    const result = splitExpenses(
      input([
        ['A', '500'],
        ['B', '500,00'],
      ]),
    );
    expect(result.transfers).toEqual([]);
    expect(result.total).toBe('1000.00');
  });

  it('con total 0 no hay pagos', () => {
    const result = splitExpenses(
      input([
        ['A', ''],
        ['B', '0'],
      ]),
    );
    expect(result.total).toBe('0.00');
    expect(result.transfers).toEqual([]);
  });

  it('con un solo pagador, todos los demás le pagan a él', () => {
    const result = splitExpenses(
      input([
        ['A', '90'],
        ['B', ''],
        ['C', ''],
        ['D', ''],
      ]),
    );
    expect(result.each).toBe('22.50');
    expect(result.transfers).toEqual([
      { from: 'B', to: 'A', amount: '22.50' },
      { from: 'C', to: 'A', amount: '22.50' },
      { from: 'D', to: 'A', amount: '22.50' },
    ]);
  });

  it('cruza deudores y acreedores con el voraz y no pasa de n − 1 pagos', () => {
    const result = splitExpenses(
      input([
        ['A', '100'],
        ['B', '60'],
        ['C', '20'],
        ['D', '0'],
        ['E', '0'],
      ]),
    );
    // parte 36; saldos A +64, B +24, C −16, D −36, E −36
    expect(result.transfers).toEqual([
      { from: 'D', to: 'A', amount: '36.00' },
      { from: 'E', to: 'A', amount: '28.00' },
      { from: 'C', to: 'B', amount: '16.00' },
      { from: 'E', to: 'B', amount: '8.00' },
    ]);
    expect(result.transfers.length).toBeLessThanOrEqual(4);
  });

  it('los pagos dejan a todos en cero y los saldos suman 0 (sin float)', () => {
    const rows: [string, string][] = [
      ['A', '0,10'],
      ['B', '0,20'],
      ['C', '0.01'],
      ['D', '12345678901,99'],
    ];
    const result = splitExpenses(input(rows));
    const cents = (v: string) => BigInt(v.replace('.', ''));
    const sum = result.participants.reduce((acc, p) => acc + cents(p.balance), 0n);
    expect(sum).toBe(0n);
    const net = new Map(result.participants.map((p) => [p.name, cents(p.balance)]));
    for (const t of result.transfers) {
      net.set(t.from, net.get(t.from)! + cents(t.amount));
      net.set(t.to, net.get(t.to)! - cents(t.amount));
    }
    expect([...net.values()].every((v) => v === 0n)).toBe(true);
    expect(result.transfers.length).toBeLessThanOrEqual(3);
  });

  it('100 entre 3 pagando el 2.º o 3.º mantiene el centavo sobrante en el 1.º y suma 0', () => {
    for (const rows of [
      [
        ['A', '0'],
        ['B', '100'],
        ['C', '0'],
      ] as [string, string][],
      [
        ['A', '0'],
        ['B', '0'],
        ['C', '100'],
      ] as [string, string][],
    ]) {
      const result = splitExpenses(input(rows));
      expect(result.participants.map((p) => p.share)).toEqual(['33.34', '33.33', '33.33']);
      const cents = (v: string) => BigInt(v.replace('.', ''));
      expect(result.participants.reduce((acc, p) => acc + cents(p.balance), 0n)).toBe(0n);
      const net = new Map(result.participants.map((p) => [p.name, cents(p.balance)]));
      for (const t of result.transfers) {
        net.set(t.from, net.get(t.from)! + cents(t.amount));
        net.set(t.to, net.get(t.to)! - cents(t.amount));
      }
      expect([...net.values()].every((v) => v === 0n)).toBe(true);
    }
  });

  it('reparte 0,01 entre 3 y 100 entre 7 personas con a lo sumo 6 transferencias', () => {
    const penny = splitExpenses(
      input([
        ['A', '0.01'],
        ['B', '0'],
        ['C', '0'],
      ]),
    );
    expect(penny.participants.map((p) => p.share)).toEqual(['0.01', '0.00', '0.00']);
    expect(penny.transfers).toEqual([]);

    const seven = splitExpenses(
      input([
        ['P1', '40'],
        ['P2', '35'],
        ['P3', '25'],
        ['P4', '0'],
        ['P5', '0'],
        ['P6', '0'],
        ['P7', '0'],
      ]),
    );
    expect(seven.transfers.length).toBeLessThanOrEqual(6);
    const cents = (v: string) => BigInt(v.replace('.', ''));
    const net = new Map(seven.participants.map((p) => [p.name, cents(p.balance)]));
    for (const t of seven.transfers) {
      net.set(t.from, net.get(t.from)! + cents(t.amount));
      net.set(t.to, net.get(t.to)! - cents(t.amount));
    }
    expect([...net.values()].every((v) => v === 0n)).toBe(true);
  });
});

describe('buildSplitMessage', () => {
  it('arma el mensaje con el total, cada uno y un pago por línea', () => {
    const result = splitExpenses(
      input([
        ['Mateo', '30000'],
        ['Tomás', '0'],
        ['Juan', '0'],
      ]),
    );
    expect(buildSplitMessage(result, fmt)).toBe(
      [
        'Total: $ 30000.00 · cada uno: $ 10000.00',
        '• Tomás le paga $ 10000.00 a Mateo',
        '• Juan le paga $ 10000.00 a Mateo',
      ].join('\n'),
    );
  });

  it('avisa que "cada uno" es aproximado cuando sobran centavos', () => {
    const result = splitExpenses(
      input([
        ['A', '100'],
        ['B', '0'],
        ['C', '0'],
      ]),
    );
    expect(buildSplitMessage(result, fmt).split('\n')[0]).toBe(
      'Total: $ 100.00 · cada uno: aprox. $ 33.33',
    );
  });

  it('sin deudas lo dice', () => {
    const result = splitExpenses(
      input([
        ['A', '5'],
        ['B', '5'],
      ]),
    );
    expect(buildSplitMessage(result, fmt)).toBe(
      'Total: $ 10.00 · cada uno: $ 5.00\nNo hay deudas: están todos a mano.',
    );
  });
});

describe('splitInputSchema', () => {
  const parse = (participants: { name: string; amount: string }[], currency = 'ARS') =>
    splitInputSchema.safeParse({ currency, participants });
  const messages = (r: ReturnType<typeof parse>) =>
    r.success ? [] : r.error.issues.map((i) => i.message);

  it('recorta nombres, normaliza montos (coma o punto, vacío = 0)', () => {
    const r = parse([
      { name: '  Mateo ', amount: '1500,5' },
      { name: 'Ana', amount: '' },
    ]);
    expect(r.success && r.data.participants).toEqual([
      { name: 'Mateo', amount: '1500.50' },
      { name: 'Ana', amount: '0.00' },
    ]);
  });

  it('exige al menos 2 personas', () => {
    expect(messages(parse([{ name: 'Solo', amount: '10' }]))).toEqual([
      'Agregá al menos 2 personas para dividir.',
    ]);
  });

  it('exige nombre en cada persona', () => {
    expect(
      messages(
        parse([
          { name: '   ', amount: '10' },
          { name: 'Ana', amount: '0' },
        ]),
      ),
    ).toEqual(['Poné un nombre a cada persona.']);
  });

  it('rechaza nombres repetidos sin distinguir mayúsculas', () => {
    expect(
      messages(
        parse([
          { name: 'Ana', amount: '10' },
          { name: ' ANA ', amount: '0' },
        ]),
      ),
    ).toEqual(['Hay nombres repetidos: cada persona necesita un nombre distinto.']);
  });

  it.each(['-1', '1,234', 'abc', '1.2.3', '1000000000000', '1e3', 'NaN', 'Infinity'])(
    'rechaza el monto %s',
    (amount) => {
      expect(
        messages(
          parse([
            { name: 'A', amount },
            { name: 'B', amount: '0' },
          ]),
        ),
      ).toEqual(['El monto debe ser un número mayor o igual a 0, con hasta 2 decimales.']);
    },
  );

  it('normaliza ceros a la izquierda, espacios, acentos duplicados y nombres con emojis', () => {
    const ok = parse([
      { name: '🍕', amount: '0010,5' },
      { name: 'Ana', amount: ' 100 ' },
    ]);
    expect(ok.success && ok.data.participants).toEqual([
      { name: '🍕', amount: '10.50' },
      { name: 'Ana', amount: '100.00' },
    ]);
    expect(
      messages(
        parse([
          { name: 'José', amount: '10' },
          { name: 'josé', amount: '20' },
        ]),
      ),
    ).toEqual(['Hay nombres repetidos: cada persona necesita un nombre distinto.']);
  });

  it('acepta el máximo de 12 dígitos enteros y rechaza una moneda desconocida', () => {
    expect(
      parse([
        { name: 'A', amount: '999999999999.99' },
        { name: 'B', amount: '0' },
      ]).success,
    ).toBe(true);
    expect(
      parse(
        [
          { name: 'A', amount: '1' },
          { name: 'B', amount: '1' },
        ],
        'BRL',
      ).success,
    ).toBe(false);
  });
});
