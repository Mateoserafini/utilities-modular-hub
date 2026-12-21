import { describe, expect, it } from 'vitest';
import {
  buildBreakEvenSentence,
  buildPaymentExplanation,
  comparePayments,
  derivePlan,
  impliedAnnualRate,
  paymentInputSchema,
  presentValue,
} from '../index';

type RawPlan = { installments: string; mode: 'total' | 'installment' | 'surcharge'; value: string };
type Raw = {
  listPrice?: string;
  cash?: string;
  transfer?: string;
  debit?: string;
  annualRate?: string;
  plans?: RawPlan[];
};

const parse = (raw: Raw) =>
  paymentInputSchema.parse({
    listPrice: '',
    cash: '',
    transfer: '',
    debit: '',
    annualRate: '',
    plans: [],
    ...raw,
  });
const issues = (raw: Raw) => {
  const result = paymentInputSchema.safeParse({
    listPrice: '',
    cash: '',
    transfer: '',
    debit: '',
    annualRate: '',
    plans: [],
    ...raw,
  });
  return result.success ? [] : result.error.issues.map((i) => i.message);
};
const plan = (installments: string, mode: RawPlan['mode'], value: string): RawPlan => ({
  installments,
  mode,
  value,
});
const fmt = (amount: string) => `$ ${amount}`;

describe('paymentInputSchema', () => {
  it('normaliza montos a 2 decimales (coma o punto), vacíos a null y la tasa', () => {
    expect(
      parse({
        listPrice: ' 120000,5 ',
        cash: '100000',
        transfer: '',
        debit: '99999.99',
        annualRate: '50,5',
        plans: [plan('6', 'total', '110000')],
      }),
    ).toEqual({
      listPrice: '120000.50',
      cash: '100000.00',
      transfer: null,
      debit: '99999.99',
      annualRate: '50.50',
      plans: [{ installments: 6, mode: 'total', value: '110000.00' }],
    });
  });

  it('tasa vacía → null; recargo se normaliza como porcentaje', () => {
    const parsed = parse({ cash: '100', plans: [plan('3', 'surcharge', '10,5')] });
    expect(parsed.annualRate).toBeNull();
    expect(parsed.plans).toEqual([{ installments: 3, mode: 'surcharge', value: '10.50' }]);
  });

  it.each(['0', '0,00', '-5', 'abc', 'NaN', '100,', '10.123', '1234567890123', '1e5'])(
    'monto inválido %j → mensaje exacto',
    (amount) => {
      expect(issues({ cash: amount })).toEqual([
        'El monto debe ser un número mayor a 0, con hasta 2 decimales.',
      ]);
    },
  );

  it('acepta ceros a la izquierda y 12 dígitos enteros', () => {
    expect(parse({ cash: '000100' }).cash).toBe('100.00');
    expect(parse({ cash: '999999999999.99' }).cash).toBe('999999999999.99');
  });

  it.each(['0', '61', '2.5', 'x', '-1', ''])('cuotas inválidas %j', (n) => {
    expect(issues({ plans: [plan(n, 'total', '100')] })).toEqual(
      n === ''
        ? ['Completá la cantidad de cuotas y el valor de cada plan.']
        : ['Las cuotas deben ser un número entero entre 1 y 60.'],
    );
  });

  it('cuotas 1 y 60 son válidas', () => {
    expect(
      parse({ plans: [plan('1', 'total', '1'), plan('60', 'total', '1')] }).plans,
    ).toHaveLength(2);
  });

  it.each(['-1', '1000.01', 'abc', '5.123'])('tasa inválida %j', (rate) => {
    expect(issues({ cash: '100', annualRate: rate })).toEqual([
      'La tasa anual debe ser un número entre 0 y 1000, con hasta 2 decimales.',
    ]);
  });

  it('tasa 0 y 1000 son válidas (0 explícito no es "vacía")', () => {
    expect(parse({ cash: '1', annualRate: '0' }).annualRate).toBe('0.00');
    expect(parse({ cash: '1', annualRate: '1000' }).annualRate).toBe('1000.00');
  });

  it('plan sin valor o sin cuotas → incompleto (también junto a otro plan completo)', () => {
    expect(issues({ plans: [plan('6', 'total', '')] })).toEqual([
      'Completá la cantidad de cuotas y el valor de cada plan.',
    ]);
    expect(issues({ plans: [plan('', 'total', '100')] })).toEqual([
      'Completá la cantidad de cuotas y el valor de cada plan.',
    ]);
    expect(issues({ plans: [plan('', 'total', ''), plan('3', 'total', '100')] })).toEqual([
      'Completá la cantidad de cuotas y el valor de cada plan.',
    ]);
  });

  it('recargo: 0 es válido; fuera de 0–1000 o con 3 decimales no', () => {
    expect(parse({ cash: '100', plans: [plan('3', 'surcharge', '0')] }).plans[0]!.value).toBe(
      '0.00',
    );
    for (const bad of ['-1', '1001', '1.234', 'x']) {
      expect(issues({ cash: '100', plans: [plan('3', 'surcharge', bad)] })).toEqual([
        'El recargo debe ser un número entre 0 y 1000, con hasta 2 decimales.',
      ]);
    }
  });

  it('recargo sin precio de lista ni efectivo → error; con transferencia sola también', () => {
    const message = 'Para calcular el recargo cargá el precio de lista o el de efectivo.';
    expect(issues({ plans: [plan('3', 'surcharge', '10')] })).toEqual([message]);
    expect(issues({ transfer: '100', plans: [plan('3', 'surcharge', '10')] })).toEqual([message]);
    expect(issues({ listPrice: '100', plans: [plan('3', 'surcharge', '10')] })).toEqual([]);
    expect(issues({ cash: '100', plans: [plan('3', 'surcharge', '10')] })).toEqual([]);
  });

  it('nada cargado → error; solo precio de lista tampoco alcanza', () => {
    const message = 'Cargá al menos un precio o un plan en cuotas.';
    expect(issues({})).toEqual([message]);
    expect(issues({ listPrice: '100' })).toEqual([message]);
    expect(issues({ annualRate: '50' })).toEqual([message]);
    expect(issues({ debit: '100' })).toEqual([]);
    expect(issues({ plans: [plan('2', 'total', '100')] })).toEqual([]);
  });
});

describe('derivePlan', () => {
  const ref = '100000.00';

  it('desde el recargo: 6 cuotas +10 % sobre 100.000', () => {
    expect(derivePlan({ installments: 6, mode: 'surcharge', value: '10.00' }, ref)).toEqual({
      installments: 6,
      total: '110000.00',
      installment: '18333.33',
      surchargePercent: '10.00',
    });
  });

  it('desde el total', () => {
    expect(derivePlan({ installments: 6, mode: 'total', value: '110000.00' }, ref)).toEqual({
      installments: 6,
      total: '110000.00',
      installment: '18333.33',
      surchargePercent: '10.00',
    });
  });

  it('desde el valor de cuota: total = cuotas × cuota exacto', () => {
    expect(derivePlan({ installments: 6, mode: 'installment', value: '18333.33' }, ref)).toEqual({
      installments: 6,
      total: '109999.98',
      installment: '18333.33',
      surchargePercent: '10.00',
    });
  });

  it('sin referencia: recargo null (total y cuota igual se derivan)', () => {
    expect(derivePlan({ installments: 4, mode: 'total', value: '1000.00' }, null)).toEqual({
      installments: 4,
      total: '1000.00',
      installment: '250.00',
      surchargePercent: null,
    });
  });

  it('redondea half-up a centavos: cuota 0,10/4 = 0,025 → 0,03; recargo 0,005 → 0,01', () => {
    expect(derivePlan({ installments: 4, mode: 'total', value: '0.10' }, null).installment).toBe(
      '0.03',
    );
    expect(
      derivePlan({ installments: 1, mode: 'total', value: '200.01' }, '200.00').surchargePercent,
    ).toBe('0.01');
    expect(derivePlan({ installments: 1, mode: 'surcharge', value: '0.01' }, '150.00').total).toBe(
      '150.02',
    );
  });

  it('plan más barato que la referencia: recargo negativo', () => {
    expect(
      derivePlan({ installments: 2, mode: 'total', value: '90000.00' }, ref).surchargePercent,
    ).toBe('-10.00');
  });

  it('sin interés (recargo 0): total = referencia', () => {
    expect(derivePlan({ installments: 3, mode: 'surcharge', value: '0.00' }, ref)).toEqual({
      installments: 3,
      total: '100000.00',
      installment: '33333.33',
      surchargePercent: '0.00',
    });
  });

  it('modo cuota con totales > 12 dígitos enteros y recargo negativo', () => {
    const big = derivePlan(
      { installments: 60, mode: 'installment', value: '999999999999.99' },
      null,
    );
    expect(big.total).toBe('59999999999999.40');
    const discount = derivePlan(
      { installments: 3, mode: 'installment', value: '30000.00' },
      '100000.00',
    );
    expect(discount).toEqual({
      installments: 3,
      total: '90000.00',
      installment: '30000.00',
      surchargePercent: '-10.00',
    });
  });
});

describe('presentValue', () => {
  it('110.000 en 6 cuotas a 50 % anual → 97.893,88', () => {
    expect(presentValue('110000.00', 6, 50)).toBe('97893.88');
  });

  it('otros planes a 50 %: 12 cuotas de 120.000 y 3 de 105.000', () => {
    expect(presentValue('120000.00', 12, 50)).toBe('96994.86');
    expect(presentValue('105000.00', 3, 50)).toBe('98176.15');
  });

  it('otras tasas: 20 % y 100 % anual', () => {
    expect(presentValue('110000.00', 6, 20)).toBe('104338.44');
    expect(presentValue('110000.00', 6, 100)).toBe('90303.22');
  });

  it('con 0 % es el total exacto (también con total que no divide en centavos)', () => {
    expect(presentValue('110000.00', 6, 0)).toBe('110000.00');
    expect(presentValue('100.01', 3, 0)).toBe('100.01');
  });

  it('extremos: 60 cuotas a 0 % y a 1000 % anual', () => {
    expect(presentValue('600000.00', 60, 0)).toBe('600000.00');
    const pv = Number(presentValue('600000.00', 60, 1000));
    expect(pv).toBeGreaterThan(0);
    expect(pv).toBeLessThan(600000);
  });
});

describe('impliedAnnualRate', () => {
  const upfront = '100000.00';

  it('6 cuotas de 110.000 vs 100.000 → 39,18 % anual', () => {
    expect(impliedAnnualRate('110000.00', 6, upfront)).toEqual({ kind: 'rate', percent: '39.18' });
  });

  it('1 cuota de 110.000 vs 100.000 → 1,1^12 − 1 = 213,84 %', () => {
    expect(impliedAnnualRate('110000.00', 1, upfront)).toEqual({ kind: 'rate', percent: '213.84' });
  });

  it('12 cuotas de 120.000 vs 100.000 → 41,30 %', () => {
    expect(impliedAnnualRate('120000.00', 12, upfront)).toEqual({ kind: 'rate', percent: '41.30' });
  });

  it('sin interés (total = contado) → 0,00 %', () => {
    expect(impliedAnnualRate('100000.00', 6, upfront)).toEqual({ kind: 'rate', percent: '0.00' });
  });

  it('plan más barato que el contado → sin tasa ("cheaper")', () => {
    expect(impliedAnnualRate('90000.00', 6, upfront)).toEqual({ kind: 'cheaper' });
  });

  it('por encima del tope de 100.000 % anual → "huge", y bordes mínimos/cercanos al tope', () => {
    expect(impliedAnnualRate('200000.00', 1, upfront)).toEqual({ kind: 'huge' });
    expect(impliedAnnualRate('0.02', 1, '0.01')).toEqual({ kind: 'huge' });
    const belowCap = impliedAnnualRate('1778.00', 1, '1000.00');
    expect(belowCap.kind).toBe('rate');
    expect(belowCap.kind === 'rate' && Number(belowCap.percent)).toBeLessThan(100000);
    expect(impliedAnnualRate('1779.00', 1, '1000.00')).toEqual({ kind: 'huge' });
  });
});

describe('comparePayments', () => {
  it('el ejemplo del usuario: contado 100.000, 6 cuotas +10 %, 50 % anual → cuotas', () => {
    const analysis = comparePayments(
      parse({
        cash: '100000',
        annualRate: '50',
        plans: [plan('6', 'surcharge', '10')],
      }),
    );
    expect(analysis.annualRate).toBe('50.00');
    expect(analysis.rateAssumed).toBe(false);
    expect(analysis.reference).toEqual({ source: 'cash', amount: '100000.00' });
    expect(analysis.options.map((o) => [o.kind, o.label, o.presentValue])).toEqual([
      ['plan', '6 cuotas', '97893.88'],
      ['cash', 'Efectivo', '100000.00'],
    ]);
    expect(analysis.options[0]).toMatchObject({
      planIndex: 0,
      total: '110000.00',
      installments: 6,
      installment: '18333.33',
      surchargePercent: '10.00',
      impliedRate: { kind: 'rate', percent: '39.18' },
    });
    expect(analysis.options[1]).toMatchObject({
      planIndex: null,
      total: '100000.00',
      installments: null,
      installment: null,
      surchargePercent: null,
      impliedRate: null,
    });
    expect(analysis.saving).toBe('2106.12');
    expect(analysis.breakEven).toEqual({ kind: 'rate', percent: '39.18' });
    expect(buildPaymentExplanation(analysis, fmt)).toBe(
      'Con 50 % anual, conviene pagar en 6 cuotas: vale hoy $ 97893.88, $ 2106.12 menos que pagar en efectivo.',
    );
    expect(buildBreakEvenSentence(analysis)).toBe(
      'Con una tasa menor a 39,18 % anual conviene pagar de contado.',
    );
  });

  it('el precio de lista es la referencia del recargo y no compite', () => {
    const analysis = comparePayments(
      parse({
        listPrice: '120000',
        cash: '100000',
        annualRate: '50',
        plans: [plan('6', 'surcharge', '10')],
      }),
    );
    expect(analysis.reference).toEqual({ source: 'list', amount: '120000.00' });
    expect(analysis.options).toHaveLength(2);
    expect(analysis.options.find((o) => o.kind === 'plan')).toMatchObject({
      total: '132000.00',
      surchargePercent: '10.00',
    });
  });

  it('tasa vacía se asume 0 %: gana el contado; con tasa 0 explícita no es "asumida"', () => {
    const raw = { cash: '100000', plans: [plan('6', 'total', '110000')] };
    const assumed = comparePayments(parse(raw));
    expect(assumed.annualRate).toBe('0.00');
    expect(assumed.rateAssumed).toBe(true);
    expect(assumed.options.map((o) => [o.label, o.presentValue])).toEqual([
      ['Efectivo', '100000.00'],
      ['6 cuotas', '110000.00'],
    ]);
    expect(assumed.saving).toBe('10000.00');
    expect(comparePayments(parse({ ...raw, annualRate: '0' })).rateAssumed).toBe(false);
  });

  it('con 0 % un plan de total ≤ contado no pierde: más barato gana, igual empata con contado primero', () => {
    const cheaper = comparePayments(
      parse({ cash: '100000', annualRate: '0', plans: [plan('6', 'total', '95000')] }),
    );
    expect(cheaper.options.map((o) => o.label)).toEqual(['6 cuotas', 'Efectivo']);
    expect(cheaper.saving).toBe('5000.00');
    expect(cheaper.breakEven).toEqual({ kind: 'always', installments: 6 });
    expect(buildBreakEvenSentence(cheaper)).toBe(
      'Con cualquier tasa conviene pagar en 6 cuotas: sale más barato que el contado.',
    );

    const tie = comparePayments(
      parse({ cash: '100000', annualRate: '0', plans: [plan('6', 'total', '100000')] }),
    );
    expect(tie.options.map((o) => o.label)).toEqual(['Efectivo', '6 cuotas']);
    expect(tie.saving).toBe('0.00');
    expect(tie.options[1]!.impliedRate).toEqual({ kind: 'rate', percent: '0.00' });
    expect(tie.breakEven).toEqual({ kind: 'free' });
    expect(buildBreakEvenSentence(tie)).toBe(
      'Sin interés: con cualquier tasa mayor a 0 % conviene pagar en cuotas.',
    );
    expect(buildPaymentExplanation(tie, fmt)).toBe(
      'Con 0 % anual, pagar en efectivo o en 6 cuotas sale lo mismo hoy ($ 100000.00).',
    );
  });

  it('varios planes: ordena por valor presente y el equilibrio es la menor tasa implícita', () => {
    const analysis = comparePayments(
      parse({
        cash: '100000',
        annualRate: '50',
        plans: [
          plan('3', 'total', '105000'),
          plan('12', 'total', '120000'),
          plan('6', 'total', '110000'),
        ],
      }),
    );
    expect(analysis.options.map((o) => [o.label, o.presentValue, o.planIndex])).toEqual([
      ['12 cuotas', '96994.86', 1],
      ['6 cuotas', '97893.88', 2],
      ['3 cuotas', '98176.15', 0],
      ['Efectivo', '100000.00', null],
    ]);
    expect(analysis.saving).toBe('899.02');
    expect(analysis.breakEven).toEqual({ kind: 'rate', percent: '34.17' });
  });

  it('empates: contado antes que planes (efectivo, transferencia, débito) y luego orden de carga', () => {
    const analysis = comparePayments(
      parse({
        cash: '100000',
        transfer: '100000',
        debit: '100000',
        annualRate: '0',
        plans: [plan('2', 'total', '100000'), plan('4', 'total', '100000')],
      }),
    );
    expect(analysis.options.map((o) => o.label)).toEqual([
      'Efectivo',
      'Transferencia',
      'Débito',
      '2 cuotas',
      '4 cuotas',
    ]);
  });

  it('mezcla de medios contado: el equilibrio y la tasa implícita usan el contado más barato', () => {
    const analysis = comparePayments(
      parse({
        cash: '100000',
        transfer: '95000',
        debit: '98000',
        annualRate: '50',
        plans: [plan('6', 'total', '110000')],
      }),
    );
    expect(analysis.options.map((o) => o.label)).toEqual([
      'Transferencia',
      '6 cuotas',
      'Débito',
      'Efectivo',
    ]);
    const planOption = analysis.options.find((o) => o.kind === 'plan')!;
    expect(planOption.impliedRate).toEqual({ kind: 'rate', percent: '66.82' });
  });

  it('solo contado (sin planes): ranking por precio, sin equilibrio', () => {
    const analysis = comparePayments(parse({ cash: '100', debit: '90', transfer: '95' }));
    expect(analysis.options.map((o) => o.label)).toEqual(['Débito', 'Transferencia', 'Efectivo']);
    expect(analysis.saving).toBe('5.00');
    expect(analysis.breakEven).toEqual({ kind: 'none' });
    expect(buildBreakEvenSentence(analysis)).toBeNull();
  });

  it('solo un plan (sin contado): sin ahorro, sin tasa implícita ni equilibrio', () => {
    const analysis = comparePayments(
      parse({ annualRate: '50', plans: [plan('6', 'total', '110000')] }),
    );
    expect(analysis.options).toHaveLength(1);
    expect(analysis.saving).toBeNull();
    expect(analysis.options[0]!.impliedRate).toBeNull();
    expect(analysis.breakEven).toEqual({ kind: 'none' });
    expect(analysis.reference).toBeNull();
    expect(buildPaymentExplanation(analysis, fmt)).toBe(
      'Con 50 % anual, pagar en 6 cuotas vale hoy $ 97893.88.',
    );
  });

  it('1 cuota se rotula en singular; transferencia y débito tienen su frase', () => {
    const analysis = comparePayments(
      parse({ transfer: '100', debit: '200', plans: [plan('1', 'total', '300')] }),
    );
    expect(analysis.options.map((o) => o.label)).toEqual(['Transferencia', 'Débito', '1 cuota']);
    expect(buildPaymentExplanation(analysis, fmt)).toBe(
      'Con 0 % anual, conviene pagar por transferencia: vale hoy $ 100.00, $ 100.00 menos que pagar con débito.',
    );
  });

  it('plan muy caro: el equilibrio avisa el tope', () => {
    const analysis = comparePayments(
      parse({ cash: '100000', annualRate: '10', plans: [plan('1', 'total', '200000')] }),
    );
    expect(analysis.breakEven).toEqual({ kind: 'huge' });
    expect(buildBreakEvenSentence(analysis)).toBe(
      'Conviene pagar de contado salvo que tu tasa supere 100.000 % anual.',
    );
  });
});
