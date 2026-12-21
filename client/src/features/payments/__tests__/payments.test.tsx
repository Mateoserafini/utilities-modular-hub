import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { formatMoney } from '../../../core/utils/money';
import { authOk, meOk, mockApi } from '../../../test/api-mock';

const text = (value: string) => value.replace(/\s/g, ' ');
const ars = (v: string) => text(formatMoney(v, 'ARS'));

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

function api(payments = true) {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk({ payments })],
  });
}

const result = () => screen.getByRole('region', { name: 'Resultado' });
const optionCards = () =>
  within(within(result()).getByRole('list', { name: 'Opciones ordenadas' })).getAllByRole(
    'listitem',
  );
const validation = () => result().querySelector('[aria-live="polite"]');
const resultText = () => text(result().textContent ?? '');

async function open() {
  api();
  renderAt('/payments');
  await screen.findByRole('heading', { name: 'Cómo pagar' });
  return userEvent.setup();
}

beforeEach(() => {
  setAccessToken(null);
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('Cómo pagar', () => {
  it('está en el sidebar y arranca vacío con un plan vacío', async () => {
    await open();
    const nav = await screen.findByRole('navigation', { name: 'Principal' });
    expect(within(nav).getByRole('link', { name: 'Cómo pagar' })).toBeInTheDocument();
    for (const label of ['Precio de lista', 'Efectivo', 'Transferencia', 'Débito']) {
      expect(screen.getByLabelText(label)).toHaveValue('');
    }
    expect(
      screen.getByLabelText('¿Cuánto rinde tu plata o cuánta inflación esperás? (% anual)'),
    ).toHaveValue('');
    expect(screen.getAllByLabelText(/^Cuotas del plan/)).toHaveLength(1);
    expect(screen.getByLabelText('Cómo cargás el plan 1')).toHaveValue('total');
    expect(result()).toHaveTextContent('Cargá al menos un precio o un plan en cuotas.');
  });

  it('sin datos el aviso es neutro y atenuado, no un error', async () => {
    await open();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      within(result()).getByText('Cargá al menos un precio o un plan en cuotas.'),
    ).toBeInTheDocument();
    expect(validation()).toBeEmptyDOMElement();
  });

  it('el ejemplo: contado 100.000, 6 cuotas +10 % y 50 % anual → recomienda las cuotas', async () => {
    const u = await open();
    await u.type(screen.getByLabelText('Efectivo'), '100000');
    await u.type(
      screen.getByLabelText('¿Cuánto rinde tu plata o cuánta inflación esperás? (% anual)'),
      '50',
    );
    await u.type(screen.getByLabelText('Cuotas del plan 1'), '6');
    await u.selectOptions(screen.getByLabelText('Cómo cargás el plan 1'), 'surcharge');
    await u.type(screen.getByLabelText('Valor del plan 1'), '10');

    const cards = optionCards();
    expect(cards).toHaveLength(2);
    expect(text(cards[0]!.textContent ?? '')).toContain('6 cuotas');
    expect(text(cards[0]!.textContent ?? '')).toContain('Recomendada');
    expect(text(cards[0]!.textContent ?? '')).toContain(`Vale hoy ${ars('97893.88')}`);
    expect(text(cards[0]!.textContent ?? '')).toContain(
      `Ahorrás ${ars('2106.12')} frente a pagar en efectivo`,
    );
    expect(text(cards[0]!.textContent ?? '')).toContain(`Total ${ars('110000')}`);
    expect(text(cards[0]!.textContent ?? '')).toContain(`Cuota ${ars('18333.33')}`);
    expect(text(cards[0]!.textContent ?? '')).toContain('Recargo 10 % sobre el precio de efectivo');
    expect(text(cards[0]!.textContent ?? '')).toContain('Tasa anual implícita 39,18 %');
    expect(text(cards[1]!.textContent ?? '')).toContain('Efectivo');
    expect(text(cards[1]!.textContent ?? '')).not.toContain('Recomendada');
    expect(resultText()).toContain(
      `Con 50 % anual, conviene pagar en 6 cuotas: vale hoy ${ars('97893.88')}, ${ars('2106.12')} menos que pagar en efectivo.`,
    );
    expect(resultText()).toContain('Con una tasa menor a 39,18 % anual conviene pagar de contado.');
    expect(resultText()).toContain('La primera cuota se paga un mes después de la compra.');
    expect(resultText()).toContain('No se consideran impuestos ni comisiones extra.');
  });

  it('con la tasa vacía asume 0 % y lo avisa; gana el contado', async () => {
    const u = await open();
    await u.type(screen.getByLabelText('Efectivo'), '100000');
    await u.type(screen.getByLabelText('Cuotas del plan 1'), '6');
    await u.type(screen.getByLabelText('Valor del plan 1'), '110000');
    expect(resultText()).toContain('No cargaste la tasa: se asume 0 % anual.');
    const cards = optionCards();
    expect(text(cards[0]!.textContent ?? '')).toContain('Efectivo');
    expect(text(cards[0]!.textContent ?? '')).toContain('Recomendada');
  });

  it('carga por valor de cuota y muestra el total derivado; el precio de lista es la referencia', async () => {
    const u = await open();
    await u.type(screen.getByLabelText('Precio de lista'), '120000');
    await u.type(screen.getByLabelText('Transferencia'), '100000');
    await u.type(screen.getByLabelText('Cuotas del plan 1'), '4');
    await u.selectOptions(screen.getByLabelText('Cómo cargás el plan 1'), 'installment');
    await u.type(screen.getByLabelText('Valor del plan 1'), '30000');
    expect(resultText()).toContain(`Total ${ars('120000')}`);
    expect(resultText()).toContain('Recargo 0 % sobre el precio de lista');
  });

  it('agrega y quita planes y compara varios a la vez', async () => {
    const u = await open();
    await u.type(screen.getByLabelText('Efectivo'), '100000');
    await u.type(
      screen.getByLabelText('¿Cuánto rinde tu plata o cuánta inflación esperás? (% anual)'),
      '50',
    );
    await u.type(screen.getByLabelText('Cuotas del plan 1'), '3');
    await u.type(screen.getByLabelText('Valor del plan 1'), '105000');
    await u.click(screen.getByRole('button', { name: 'Agregar plan' }));
    expect(screen.getAllByLabelText(/^Cuotas del plan/)).toHaveLength(2);
    await u.type(screen.getByLabelText('Cuotas del plan 2'), '12');
    await u.type(screen.getByLabelText('Valor del plan 2'), '120000');
    const labels = () => optionCards().map((li) => li.querySelector('span')?.textContent);
    expect(labels()).toEqual(['12 cuotas', '3 cuotas', 'Efectivo']);
    await u.click(screen.getByRole('button', { name: 'Quitar plan 1' }));
    expect(screen.getAllByLabelText(/^Cuotas del plan/)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Quitar plan 1' })).toBeDisabled();
    expect(labels()).toEqual(['12 cuotas', 'Efectivo']);
  });

  it('desempate exacto con tasa 0 % gana contado y "Limpiar" vacía los campos (TST-066)', async () => {
    const u = await open();
    await u.type(screen.getByLabelText('Efectivo'), '100000');
    await u.type(screen.getByLabelText('Cuotas del plan 1'), '3');
    await u.type(screen.getByLabelText('Valor del plan 1'), '100000');
    const cards = optionCards();
    expect(text(cards[0]!.textContent ?? '')).toContain('Efectivo');
    expect(text(cards[0]!.textContent ?? '')).toContain('Empata con 3 cuotas');
    expect(resultText()).toContain('Sin interés');

    await u.click(screen.getByRole('button', { name: 'Limpiar' }));
    expect(screen.getByLabelText('Efectivo')).toHaveValue('');
    expect(result()).toHaveTextContent('Cargá al menos un precio o un plan en cuotas.');
  });

  it('un plan más barato que contado lo indica explícitamente (TST-066)', async () => {
    const u = await open();
    await u.type(screen.getByLabelText('Efectivo'), '100000');
    await u.type(screen.getByLabelText('Cuotas del plan 1'), '3');
    await u.type(screen.getByLabelText('Valor del plan 1'), '90000');
    expect(resultText()).toContain('Sale más barato que el contado');
  });

  it('muestra los mensajes de validación', async () => {
    const u = await open();
    await u.type(screen.getByLabelText('Efectivo'), '1,234');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(validation()).toHaveTextContent(
      'El monto debe ser un número mayor a 0, con hasta 2 decimales.',
    );
    await u.clear(screen.getByLabelText('Efectivo'));
    await u.type(screen.getByLabelText('Efectivo'), '100');
    await u.type(screen.getByLabelText('Cuotas del plan 1'), '99');
    await u.type(screen.getByLabelText('Valor del plan 1'), '100');
    expect(validation()).toHaveTextContent('Las cuotas deben ser un número entero entre 1 y 60.');
    await u.clear(screen.getByLabelText('Cuotas del plan 1'));
    await u.type(screen.getByLabelText('Cuotas del plan 1'), '3');
    await u.type(
      screen.getByLabelText('¿Cuánto rinde tu plata o cuánta inflación esperás? (% anual)'),
      '2000',
    );
    expect(validation()).toHaveTextContent(
      'La tasa anual debe ser un número entre 0 y 1000, con hasta 2 decimales.',
    );
    await u.clear(screen.getByLabelText('Valor del plan 1'));
    await u.clear(
      screen.getByLabelText('¿Cuánto rinde tu plata o cuánta inflación esperás? (% anual)'),
    );
    expect(validation()).toHaveTextContent(
      'Completá la cantidad de cuotas y el valor de cada plan.',
    );
  });

  it('recargo sin precio de lista ni efectivo pide la referencia', async () => {
    const u = await open();
    await u.type(screen.getByLabelText('Débito'), '100');
    await u.type(screen.getByLabelText('Cuotas del plan 1'), '3');
    await u.selectOptions(screen.getByLabelText('Cómo cargás el plan 1'), 'surcharge');
    await u.type(screen.getByLabelText('Valor del plan 1'), '10');
    expect(validation()).toHaveTextContent(
      'Para calcular el recargo cargá el precio de lista o el de efectivo.',
    );
  });

  it('no pide nada a la API ni guarda en el navegador', async () => {
    const fetchMock = api();
    renderAt('/payments');
    await screen.findByRole('heading', { name: 'Cómo pagar' });
    const u = userEvent.setup();
    await u.type(screen.getByLabelText('Efectivo'), '100');
    await waitFor(() => expect(result()).toHaveTextContent('Recomendada'));
    const paths = fetchMock.mock.calls.map(([url]) => new URL(String(url), 'http://x').pathname);
    expect(paths.every((p) => p.endsWith('/auth/refresh') || p.endsWith('/users/me'))).toBe(true);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('con el módulo desactivado no se puede entrar', async () => {
    api(false);
    renderAt('/payments');
    await waitFor(() => expect(window.location.pathname).toBe('/modules'));
    expect(screen.queryByRole('heading', { name: 'Cómo pagar' })).not.toBeInTheDocument();
  });
});
