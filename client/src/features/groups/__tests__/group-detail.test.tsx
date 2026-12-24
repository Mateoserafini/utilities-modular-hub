import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '../../../core/api/http';
import { formatDay } from '../../../core/utils/money';
import {
  ANA,
  BETO,
  CARO,
  DANI,
  E1,
  E2,
  G,
  P1,
  TOKEN,
  apiError,
  bodyOf,
  calls,
  detail,
  expense,
  groupApi,
  payment,
  region,
  renderAt,
  summary,
  today,
  type GroupStore,
} from './fixtures';

let store: GroupStore;

beforeEach(() => {
  setAccessToken(null);
  window.localStorage.clear();
  store = { detail: detail(), entries: [expense()] };
});

const open = async () => {
  const view = renderAt(`/groups/${G}`);
  await screen.findByRole('heading', { level: 1, name: 'Viaje a la costa' });
  return view;
};

const zeroBalances = () => {
  const ids = [ANA, BETO, DANI, CARO];
  const zero = ids.map((memberId) => ({ memberId, net: '0.00' }));
  return { balances: { ARS: zero, USD: zero }, transfers: { ARS: [], USD: [] } };
};

/** Como lo ve Beto, un miembro que no administra. */
const asBeto = () => {
  store.detail = detail({ isAdmin: false, myMemberId: BETO });
  store.entries = [
    expense({ canEdit: false, canDelete: false }),
    payment({ canEdit: true, canDelete: false }),
  ];
};

describe('Grupo: saldos', () => {
  it('muestra quién le paga a quién y el saldo de cada uno, solo en las monedas con movimiento', async () => {
    groupApi(store);
    await open();
    const balances = await region('Saldos');
    const ars = within(balances).getByRole('group', { name: 'Pesos' });
    expect(within(ars).getByText('Beto te paga $ 500,00')).toBeInTheDocument();
    expect(within(ars).getByText('Dani te paga $ 500,00')).toBeInTheDocument();
    const nets = within(ars).getByRole('list', { name: 'Saldo de cada uno en pesos' });
    expect(
      within(nets)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      expect.stringMatching(/Vos.*Te deben\s\$\s1\.000,00/),
      expect.stringMatching(/Beto.*Debe\s\$\s500,00/),
      expect.stringMatching(/Dani.*Debe\s\$\s500,00/),
    ]);
    expect(within(balances).queryByRole('group', { name: 'Dólares' })).not.toBeInTheDocument();
  });

  it('separa pesos y dólares, y dice cuándo una moneda con movimientos quedó saldada', async () => {
    const usd = [
      { memberId: ANA, net: '-5.00' },
      { memberId: BETO, net: '5.00' },
    ];
    store.detail = detail({
      balances: { ARS: zeroBalances().balances.ARS, USD: usd },
      transfers: { ARS: [], USD: [{ fromMemberId: ANA, toMemberId: BETO, amount: '5.00' }] },
    });
    store.entries = [expense(), expense({ id: E2, currency: 'USD', amount: '10.00' })];
    groupApi(store);
    await open();
    const balances = await region('Saldos');
    const dollars = within(balances).getByRole('group', { name: 'Dólares' });
    expect(within(dollars).getByText('Le pagás US$ 5,00 a Beto')).toBeInTheDocument();
    const pesos = await within(balances).findByRole('group', { name: 'Pesos' });
    expect(within(pesos).getByText('Están al día.')).toBeInTheDocument();
    expect(within(pesos).queryByRole('button')).not.toBeInTheDocument();
  });

  it('muestra una moneda saldada que ningún movimiento cargado incluye', async () => {
    store.detail = detail({ ...zeroBalances(), currenciesWithEntries: ['USD'] });
    store.entries = [];
    groupApi(store);
    await open();
    const balances = await region('Saldos');
    const dollars = within(balances).getByRole('group', { name: 'Dólares' });
    expect(within(dollars).getByText('Están al día.')).toBeInTheDocument();
    expect(within(balances).queryByRole('group', { name: 'Pesos' })).not.toBeInTheDocument();
    expect(within(balances).queryByText(/Todavía no hay movimientos/)).not.toBeInTheDocument();
  });

  it('sin movimientos no muestra monedas', async () => {
    store.detail = detail(zeroBalances());
    store.entries = [];
    groupApi(store);
    await open();
    const balances = await region('Saldos');
    expect(await within(balances).findByText(/Todavía no hay movimientos/)).toBeInTheDocument();
    expect(within(balances).queryByRole('group')).not.toBeInTheDocument();
  });

  it('"Registrar pago" de una transferencia carga el pago completo y lo guarda', async () => {
    const api = groupApi(store, {
      [`/groups/${G}/payments`]: () => [201, { data: payment({ amount: '500.00' }) }],
    });
    const { u } = await open();
    await u.click(screen.getByRole('button', { name: /^Registrar pago: Beto a Ana, \$\s500,00$/ }));
    const form = screen.getByRole('form', { name: 'Registrar pago' });
    expect(form).toHaveFocus();
    expect(within(form).getByLabelText('Monto')).toHaveValue('500,00');
    expect(within(form).getByLabelText('Moneda')).toHaveValue('ARS');
    expect(within(form).getByLabelText('Quién pagó')).toHaveValue(BETO);
    expect(within(form).getByLabelText('Quién recibió')).toHaveValue(ANA);
    expect(within(form).getByLabelText('Fecha')).toHaveValue(today);
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(form).not.toBeInTheDocument());
    expect(bodyOf(calls(api, 'POST', '/payments')[0]!)).toEqual({
      amount: '500.00',
      currency: 'ARS',
      date: today,
      fromMemberId: BETO,
      toMemberId: ANA,
    });
  });
});

describe('Grupo: movimientos', () => {
  it('lista gastos y pagos, y "Ver más" trae la página siguiente', async () => {
    const api = groupApi(store, {
      [`/groups/${G}/entries`]: (_b, _m, url) =>
        url.searchParams.get('cursor') === 'c 2'
          ? [200, { data: [payment()], meta: { nextCursor: null } }]
          : [200, { data: [expense()], meta: { nextCursor: 'c 2' } }],
    });
    const { u } = await open();
    const entries = await region('Movimientos');
    expect(await within(entries).findByText('Cena')).toBeInTheDocument();
    expect(
      within(entries).getByText(`Pagaste vos · ${formatDay('2026-03-07')}`),
    ).toBeInTheDocument();
    expect(within(entries).getByText('Entre vos, Beto, Dani')).toBeInTheDocument();
    expect(within(entries).getByText('$ 1.500,00')).toBeInTheDocument();
    await u.click(within(entries).getByRole('button', { name: 'Ver más' }));
    expect(await within(entries).findByText('Beto te pagó')).toBeInTheDocument();
    expect(within(entries).getByText('Cena')).toBeInTheDocument();
    expect(within(entries).queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument();
    expect(calls(api, 'GET', '/entries')).toHaveLength(2);
  });

  it('agregar gasto: pago yo, entre todos los activos, hoy, con la parte de cada uno', async () => {
    const api = groupApi(store, {
      [`/groups/${G}/expenses`]: () => [201, { data: expense({ id: E2 }) }],
    });
    const { u } = await open();
    await u.click(screen.getByRole('button', { name: 'Agregar gasto' }));
    const form = screen.getByRole('form', { name: 'Nuevo gasto' });
    expect(within(form).getByLabelText('Pagó')).toHaveValue(ANA);
    expect(within(form).getByLabelText('Fecha')).toHaveValue(today);
    const split = within(form).getByRole('group', { name: 'Se divide entre' });
    expect(within(split).getAllByRole('checkbox')).toHaveLength(3);
    for (const box of within(split).getAllByRole('checkbox')) expect(box).toBeChecked();
    expect(within(form).queryByText(/Caro/)).not.toBeInTheDocument();

    await u.type(within(form).getByLabelText('Descripción'), 'Nafta');
    await u.type(within(form).getByLabelText('Monto'), '100');
    expect(within(split).getByRole('checkbox', { name: /^Vos\s\$\s33,34$/ })).toBeChecked();
    expect(within(split).getByRole('checkbox', { name: /^Beto\s\$\s33,33$/ })).toBeChecked();
    expect(within(split).getByRole('checkbox', { name: /^Dani\s\$\s33,33$/ })).toBeChecked();
    await u.click(within(split).getByRole('checkbox', { name: /^Dani/ }));
    expect(within(split).getByRole('checkbox', { name: /^Vos\s\$\s50,00$/ })).toBeChecked();
    expect(within(split).getByRole('checkbox', { name: 'Dani' })).not.toBeChecked();
    await u.selectOptions(within(form).getByLabelText('Pagó'), BETO);
    await u.selectOptions(within(form).getByLabelText('Moneda'), 'USD');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(form).not.toBeInTheDocument());
    expect(bodyOf(calls(api, 'POST', '/expenses')[0]!)).toEqual({
      description: 'Nafta',
      amount: '100.00',
      currency: 'USD',
      date: today,
      paidByMemberId: BETO,
      participantIds: [ANA, BETO],
    });
    // Una modificación vuelve a pedir el detalle y los movimientos.
    expect(calls(api, 'GET', `/groups/${G}`)).toHaveLength(2);
    expect(calls(api, 'GET', '/entries')).toHaveLength(2);
  });

  it('un gasto sin monto o sin participantes no se envía', async () => {
    const api = groupApi(store);
    const { u } = await open();
    await u.click(screen.getByRole('button', { name: 'Agregar gasto' }));
    const form = screen.getByRole('form', { name: 'Nuevo gasto' });
    await u.type(within(form).getByLabelText('Descripción'), 'Nafta');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(within(form).getByRole('alert')).toHaveTextContent(
      'El monto debe ser mayor a cero, con hasta 2 decimales.',
    );
    await u.type(within(form).getByLabelText('Monto'), '10');
    for (const box of within(form).getAllByRole('checkbox')) await u.click(box);
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(within(form).getByRole('alert')).toHaveTextContent('Elegí al menos una persona.');
    expect(calls(api, 'POST', '/expenses')).toHaveLength(0);
  });

  it('registrar un pago a mano: sale de mí y no puede ir a la misma persona', async () => {
    const api = groupApi(store, {
      [`/groups/${G}/payments`]: () => [201, { data: payment() }],
    });
    const { u } = await open();
    await u.click(screen.getByRole('button', { name: 'Registrar pago' }));
    const form = screen.getByRole('form', { name: 'Registrar pago' });
    const from = within(form).getByLabelText('Quién pagó');
    const to = within(form).getByLabelText('Quién recibió');
    expect(from).toHaveValue(ANA);
    expect(within(to).queryByRole('option', { name: 'Vos' })).not.toBeInTheDocument();
    expect(within(form).queryByRole('option', { name: /Caro/ })).not.toBeInTheDocument();
    await u.selectOptions(from, BETO);
    await u.selectOptions(to, DANI);
    await u.type(within(form).getByLabelText('Monto'), '25,5');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(form).not.toBeInTheDocument());
    expect(bodyOf(calls(api, 'POST', '/payments')[0]!)).toEqual({
      amount: '25.50',
      currency: 'ARS',
      date: today,
      fromMemberId: BETO,
      toMemberId: DANI,
    });
  });

  it('al editar, quien ya salió sigue elegible en ese movimiento y se marca', async () => {
    store.entries = [
      expense({
        paidByMemberId: CARO,
        shares: [
          { memberId: ANA, amount: '750.00' },
          { memberId: CARO, amount: '750.00' },
        ],
      }),
    ];
    const api = groupApi(store, {
      [`/groups/${G}/expenses/${E1}`]: () => [200, { data: expense() }],
    });
    const { u } = await open();
    await u.click(await screen.findByRole('button', { name: 'Editar Cena' }));
    const form = screen.getByRole('form', { name: 'Editar Cena' });
    expect(within(form).getByLabelText('Pagó')).toHaveValue(CARO);
    expect(
      within(form).getByRole('option', { name: 'Caro (salió del grupo)' }),
    ).toBeInTheDocument();
    expect(within(form).getByRole('checkbox', { name: /^Caro \(salió del grupo\)/ })).toBeChecked();
    expect(within(form).getByRole('checkbox', { name: /^Beto/ })).not.toBeChecked();
    expect(within(form).getByLabelText('Monto')).toHaveValue('1500,00');
    await u.clear(within(form).getByLabelText('Descripción'));
    await u.type(within(form).getByLabelText('Descripción'), 'Cena final');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(form).not.toBeInTheDocument());
    expect(bodyOf(calls(api, 'PATCH', `/expenses/${E1}`)[0]!)).toEqual({
      description: 'Cena final',
      amount: '1500.00',
      currency: 'ARS',
      date: '2026-03-07',
      paidByMemberId: CARO,
      participantIds: [ANA, CARO],
    });
  });

  it('edita un pago con el body completo', async () => {
    store.entries = [payment()];
    const api = groupApi(store, {
      [`/groups/${G}/payments/${P1}`]: () => [200, { data: payment() }],
    });
    const { u } = await open();
    await u.click(await screen.findByRole('button', { name: 'Editar pago de Beto a Ana' }));
    const form = screen.getByRole('form', { name: 'Editar pago' });
    await u.clear(within(form).getByLabelText('Monto'));
    await u.type(within(form).getByLabelText('Monto'), '300');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(form).not.toBeInTheDocument());
    expect(bodyOf(calls(api, 'PATCH', `/payments/${P1}`)[0]!)).toEqual({
      amount: '300.00',
      currency: 'ARS',
      date: '2026-03-08',
      fromMemberId: BETO,
      toMemberId: ANA,
    });
  });

  it('al editar un pago, quien ya salió sigue elegible y se marca', async () => {
    store.entries = [payment({ fromMemberId: CARO })];
    groupApi(store);
    const { u } = await open();
    await u.click(await screen.findByRole('button', { name: 'Editar pago de Caro a Ana' }));
    const form = screen.getByRole('form', { name: 'Editar pago' });
    expect(within(form).getByLabelText('Quién pagó')).toHaveValue(CARO);
    expect(
      within(within(form).getByLabelText('Quién pagó')).getByRole('option', {
        name: 'Caro (salió del grupo)',
      }),
    ).toBeInTheDocument();
  });

  it.each([
    ['gasto', 'Eliminar Cena', `/expenses/${E1}`],
    ['pago', 'Eliminar pago de Beto a Ana', `/payments/${P1}`],
  ])('elimina un %s solo tras confirmar', async (_kind, name, path) => {
    store.entries = [expense(), payment()];
    const api = groupApi(store, { [`/groups/${G}${path}`]: () => [204] });
    const { u } = await open();
    await u.click(await screen.findByRole('button', { name }));
    await u.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(calls(api, 'DELETE', path)).toHaveLength(0);
    await u.click(screen.getByRole('button', { name }));
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(calls(api, 'DELETE', path)).toHaveLength(1));
  });

  it('403 al editar muestra el mensaje y deja el formulario abierto', async () => {
    groupApi(store, {
      [`/groups/${G}/expenses/${E1}`]: () => [
        403,
        apiError('FORBIDDEN', 'No tenés permiso para editar este gasto.'),
      ],
    });
    const { u } = await open();
    await u.click(await screen.findByRole('button', { name: 'Editar Cena' }));
    const form = screen.getByRole('form', { name: 'Editar Cena' });
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'No tenés permiso para editar este gasto.',
    );
  });

  it.each([
    [404, 'NOT_FOUND', 'Ese gasto ya no existe.'],
    [409, 'CONFLICT', 'Alguien que salió quedaría con saldo.'],
  ])('%i al eliminar muestra el mensaje y actualiza la lista', async (status, code, message) => {
    const api = groupApi(store, {
      [`/groups/${G}/expenses/${E1}`]: () => {
        if (status === 404) store.entries = [];
        return [status, apiError(code, message)];
      },
    });
    const { u } = await open();
    await u.click(await screen.findByRole('button', { name: 'Eliminar Cena' }));
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    await waitFor(() => expect(calls(api, 'GET', '/entries')).toHaveLength(2));
  });

  it('si al editar el gasto ya no existe (404), el mensaje sigue visible', async () => {
    groupApi(store, {
      [`/groups/${G}/expenses/${E1}`]: () => {
        store.entries = [];
        return [404, apiError('NOT_FOUND', 'Ese gasto ya no existe.')];
      },
    });
    const { u } = await open();
    await u.click(await screen.findByRole('button', { name: 'Editar Cena' }));
    await u.click(
      within(screen.getByRole('form', { name: 'Editar Cena' })).getByRole('button', {
        name: 'Guardar',
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('form', { name: 'Editar Cena' })).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Ese gasto ya no existe.')).toBeInTheDocument();
  });
});

describe('Grupo: permisos de un miembro', () => {
  it('edita solo lo que puede, no elimina y no ve la administración', async () => {
    asBeto();
    groupApi(store);
    await open();
    await screen.findByText('Cena');
    expect(screen.queryByRole('button', { name: 'Editar Cena' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar pago de Beto a Ana' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Eliminar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Sacar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generar link' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cambiar nombre' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salir del grupo' })).toBeInTheDocument();
  });

  it('solo registra pagos en los que participa', async () => {
    asBeto();
    groupApi(store);
    const { u } = await open();
    const balances = await region('Saldos');
    expect(
      within(balances).getByRole('button', { name: /^Registrar pago: Beto a Ana/ }),
    ).toBeInTheDocument();
    expect(
      within(balances).queryByRole('button', { name: /^Registrar pago: Dani/ }),
    ).not.toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Registrar pago' }));
    const form = screen.getByRole('form', { name: 'Registrar pago' });
    const from = within(form).getByLabelText('Quién pagó');
    const to = within(form).getByLabelText('Quién recibió');
    expect(from).toHaveValue(BETO);
    await u.selectOptions(from, DANI);
    expect(
      within(to)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Vos']);
    expect(to).toHaveValue(BETO);
  });

  it('el admin no puede salir', async () => {
    groupApi(store);
    await open();
    expect(screen.queryByRole('button', { name: 'Salir del grupo' })).not.toBeInTheDocument();
  });

  it('salir pide confirmación; con saldo (409) lo explica', async () => {
    asBeto();
    const api = groupApi(store, {
      [`/groups/${G}/leave`]: () => [
        409,
        apiError('CONFLICT', 'Para salir tu saldo tiene que ser cero.'),
      ],
    });
    const { u } = await open();
    await u.click(screen.getByRole('button', { name: 'Salir del grupo' }));
    expect(calls(api, 'POST', '/leave')).toHaveLength(0);
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Para salir tu saldo tiene que ser cero.',
    );
    expect(window.location.pathname).toBe(`/groups/${G}`);
  });

  it('salir vuelve a la lista de grupos sin pedir de nuevo el grupo', async () => {
    asBeto();
    const api = groupApi(store, {
      [`/groups/${G}/leave`]: () => [204],
      '/groups': () => [200, { data: [] }],
    });
    const { u } = await open();
    await u.click(screen.getByRole('button', { name: 'Salir del grupo' }));
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText(/Todavía no tenés grupos/)).toBeInTheDocument();
    expect(window.location.pathname).toBe('/groups');
    expect(calls(api, 'GET', `/groups/${G}`)).toHaveLength(1);
  });
});

describe('Grupo: administración', () => {
  it('lista los miembros activos y sacar a uno pide confirmación; 409 lo explica', async () => {
    const api = groupApi(store, {
      [`/groups/${G}/members/${BETO}`]: () => [
        409,
        apiError('CONFLICT', 'Beto todavía tiene saldo.'),
      ],
    });
    const { u } = await open();
    const members = await region('Miembros');
    expect(within(members).getAllByRole('listitem')).toHaveLength(3);
    expect(within(members).queryByRole('button', { name: 'Sacar a Ana' })).not.toBeInTheDocument();
    await u.click(within(members).getByRole('button', { name: 'Sacar a Beto' }));
    expect(calls(api, 'DELETE', `/members/${BETO}`)).toHaveLength(0);
    await u.click(within(members).getByRole('button', { name: 'Confirmar' }));
    expect(await within(members).findByRole('alert')).toHaveTextContent(
      'Beto todavía tiene saldo.',
    );
  });

  it('genera el link, lo copia y lo comparte, mostrando cuándo vence', async () => {
    const share = vi.fn(async () => {});
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    const expiresAt = '2026-12-16T15:00:00.000Z';
    groupApi(store, {
      [`/groups/${G}/invitation`]: () => {
        store.detail = detail({ inviteExpiresAt: expiresAt });
        return [201, { data: { token: TOKEN, expiresAt } }];
      },
    });
    const { u } = await open();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    const url = `${window.location.origin}/groups/join#${TOKEN}`;
    await u.click(screen.getByRole('button', { name: 'Generar link' }));
    expect(await screen.findByLabelText('Link de invitación')).toHaveValue(url);
    expect(screen.getByText(`Vence el ${formatDay('2026-12-16')}.`)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Copiar link' }));
    expect(writeText).toHaveBeenCalledWith(url);
    expect(await screen.findByRole('status')).toHaveTextContent('Link copiado.');
    await u.click(screen.getByRole('button', { name: 'Compartir' }));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url }));
    Reflect.deleteProperty(navigator, 'share');
  });

  it('sin navigator.share no ofrece compartir, y si no puede copiar lo avisa', async () => {
    groupApi(store, {
      [`/groups/${G}/invitation`]: () => [
        201,
        { data: { token: TOKEN, expiresAt: '2026-12-16T15:00:00.000Z' } },
      ],
    });
    const { u } = await open();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    await u.click(screen.getByRole('button', { name: 'Generar link' }));
    await screen.findByLabelText('Link de invitación');
    expect(screen.queryByRole('button', { name: 'Compartir' })).not.toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Copiar link' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Copialo a mano');
  });

  it('cancela el link vigente', async () => {
    store.detail = detail({ inviteExpiresAt: '2026-12-16T15:00:00.000Z' });
    const api = groupApi(store, {
      [`/groups/${G}/invitation`]: () => {
        store.detail = detail();
        return [204];
      },
    });
    const { u } = await open();
    expect(screen.getByText(/Hay un link vigente/)).toHaveTextContent(formatDay('2026-12-16'));
    await u.click(screen.getByRole('button', { name: 'Cancelar link' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Cancelar link' })).not.toBeInTheDocument(),
    );
    expect(calls(api, 'DELETE', '/invitation')).toHaveLength(1);
  });

  it('cambia el nombre', async () => {
    const api = groupApi(store, {
      [`/groups/${G}`]: (body, method) => {
        if (method === 'PATCH') store.detail = detail(body as { name: string });
        return [200, { data: store.detail }];
      },
    });
    const { u } = await open();
    await u.click(screen.getByRole('button', { name: 'Cambiar nombre' }));
    const form = screen.getByRole('form', { name: 'Cambiar nombre' });
    const input = within(form).getByLabelText('Nombre del grupo');
    expect(input).toHaveValue('Viaje a la costa');
    await u.clear(input);
    await u.type(input, 'Cabaña');
    await u.click(within(form).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Cabaña' })).toBeInTheDocument();
    expect(bodyOf(calls(api, 'PATCH', `/groups/${G}`)[0]!)).toEqual({ name: 'Cabaña' });
  });

  it.each([
    ['con saldos pendientes avisa', true],
    ['sin saldos pendientes no avisa', false],
  ])('eliminar el grupo %s', async (_label, unbalanced) => {
    if (!unbalanced) store.detail = detail(zeroBalances());
    const api = groupApi(store, {
      [`/groups/${G}`]: (_b, method) =>
        method === 'DELETE' ? [204] : [200, { data: store.detail }],
      '/groups': () => [200, { data: [] }],
    });
    const { u } = await open();
    await u.click(screen.getByRole('button', { name: 'Eliminar grupo' }));
    expect(screen.queryByText(/todavía hay saldos sin saldar/) !== null).toBe(unbalanced);
    expect(calls(api, 'DELETE', `/groups/${G}`)).toHaveLength(0);
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText(/Todavía no tenés grupos/)).toBeInTheDocument();
    expect(calls(api, 'DELETE', `/groups/${G}`)).toHaveLength(1);
    expect(calls(api, 'GET', `/groups/${G}`)).toHaveLength(1);
  });

  it('un grupo que no existe o del que ya no formo parte (404) lo dice', async () => {
    groupApi(store, {
      [`/groups/${G}`]: () => [404, apiError('NOT_FOUND', 'No encontrado.')],
      [`/groups/${G}/entries`]: () => [404, apiError('NOT_FOUND', 'No encontrado.')],
    });
    renderAt(`/groups/${G}`);
    expect(await screen.findByText(/No encontramos este grupo/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a mis grupos' })).toHaveAttribute(
      'href',
      '/groups',
    );
  });

  it('volver a la lista después de un cambio la pide de nuevo', async () => {
    const api = groupApi(store, {
      '/groups': () => [200, { data: [summary()] }],
      [`/groups/${G}/expenses/${E1}`]: () => [204],
    });
    const { u } = renderAt('/groups');
    await u.click(await screen.findByRole('link', { name: /Viaje a la costa/ }));
    await u.click(await screen.findByRole('button', { name: 'Eliminar Cena' }));
    await u.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(calls(api, 'GET', '/entries')).toHaveLength(2));
    await u.click(screen.getByRole('link', { name: 'Volver a Grupos' }));
    await waitFor(() => expect(calls(api, 'GET', '/groups')).toHaveLength(2));
  });
});
