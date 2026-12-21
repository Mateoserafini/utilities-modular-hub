import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

function api(splits = true) {
  return mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk({ splits })],
  });
}

async function fill(u: ReturnType<typeof userEvent.setup>, rows: [string, string][]) {
  for (const [i, [name, amount]] of rows.entries()) {
    if (i >= screen.getAllByLabelText(/^Nombre de la persona/).length) {
      await u.click(screen.getByRole('button', { name: 'Agregar persona' }));
    }
    await u.type(screen.getByLabelText(`Nombre de la persona ${i + 1}`), name);
    if (amount) await u.type(screen.getByLabelText(`Monto de la persona ${i + 1}`), amount);
  }
}

const validation = () => result().querySelector('[aria-live="polite"]');

const result = () => screen.getByRole('region', { name: 'Resultado' });

beforeEach(() => {
  setAccessToken(null);
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('Dividir gastos', () => {
  it('está en el sidebar y arranca con 3 filas vacías y ARS', async () => {
    api();
    renderAt('/splits');
    expect(await screen.findByRole('heading', { name: 'Dividir gastos' })).toBeInTheDocument();
    const nav = await screen.findByRole('navigation', { name: 'Principal' });
    expect(within(nav).getByRole('link', { name: 'Dividir gastos' })).toBeInTheDocument();
    expect(screen.getAllByLabelText(/^Nombre de la persona/)).toHaveLength(3);
    expect(screen.getAllByLabelText(/^Monto de la persona/)).toHaveLength(3);
    expect(screen.getByLabelText('Moneda')).toHaveValue('ARS');
    expect(result()).toHaveTextContent('Agregá al menos 2 personas para dividir.');
  });

  it('sin datos el aviso es neutro y atenuado, no un error', async () => {
    api();
    renderAt('/splits');
    await screen.findByRole('heading', { name: 'Dividir gastos' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      within(result()).getByText('Agregá al menos 2 personas para dividir.'),
    ).toBeInTheDocument();
    expect(validation()).toBeEmptyDOMElement();
  });

  it('muestra al instante el total, cada uno y quién le paga a quién', async () => {
    api();
    renderAt('/splits');
    await screen.findByRole('heading', { name: 'Dividir gastos' });
    const u = userEvent.setup();
    await fill(u, [
      ['Mateo', '30000'],
      ['Tomás', ''],
      ['Juan', '0'],
    ]);
    const r = text(result().textContent ?? '');
    expect(r).toContain(`Total${ars('30000')}`);
    expect(r).toContain(`Cada uno${ars('10000')}`);
    expect(r).toContain(`Tomás le paga ${ars('10000')} a Mateo`);
    expect(r).toContain(`Juan le paga ${ars('10000')} a Mateo`);
  });

  it('con todos iguales dice que no hay deudas', async () => {
    api();
    renderAt('/splits');
    await screen.findByRole('heading', { name: 'Dividir gastos' });
    const u = userEvent.setup();
    await fill(u, [
      ['Ana', '500'],
      ['Beto', '500'],
    ]);
    expect(result()).toHaveTextContent('No hay deudas: están todos a mano.');
  });

  it('agrega y quita personas', async () => {
    api();
    renderAt('/splits');
    await screen.findByRole('heading', { name: 'Dividir gastos' });
    const u = userEvent.setup();
    await u.click(screen.getByRole('button', { name: 'Agregar persona' }));
    expect(screen.getAllByLabelText(/^Nombre de la persona/)).toHaveLength(4);
    await u.click(screen.getByRole('button', { name: 'Quitar persona 4' }));
    await u.click(screen.getByRole('button', { name: 'Quitar persona 3' }));
    expect(screen.getAllByLabelText(/^Nombre de la persona/)).toHaveLength(2);
    // Con 2 filas no se puede quitar más.
    expect(screen.getByRole('button', { name: 'Quitar persona 2' })).toBeDisabled();
  });

  it('valida nombres repetidos, monto inválido y fila con monto sin nombre', async () => {
    api();
    renderAt('/splits');
    await screen.findByRole('heading', { name: 'Dividir gastos' });
    const u = userEvent.setup();
    await fill(u, [
      ['Ana', '10'],
      ['ana', ''],
    ]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(validation()).toHaveTextContent(
      'Hay nombres repetidos: cada persona necesita un nombre distinto.',
    );
    expect(screen.queryByRole('button', { name: 'Copiar mensaje' })).not.toBeInTheDocument();

    await u.clear(screen.getByLabelText('Nombre de la persona 2'));
    await u.type(screen.getByLabelText('Nombre de la persona 2'), 'Beto');
    await u.type(screen.getByLabelText('Monto de la persona 2'), '1,234');
    expect(validation()).toHaveTextContent(
      'El monto debe ser un número mayor o igual a 0, con hasta 2 decimales.',
    );

    await u.clear(screen.getByLabelText('Monto de la persona 2'));
    await u.type(screen.getByLabelText('Monto de la persona 3'), '5');
    expect(validation()).toHaveTextContent('Poné un nombre a cada persona.');
  });

  it('cambia el formato con la moneda elegida', async () => {
    api();
    renderAt('/splits');
    await screen.findByRole('heading', { name: 'Dividir gastos' });
    const u = userEvent.setup();
    await u.selectOptions(screen.getByLabelText('Moneda'), 'USD');
    await fill(u, [
      ['Ana', '20'],
      ['Beto', ''],
    ]);
    expect(text(result().textContent ?? '')).toContain(
      `Beto le paga ${text(formatMoney('10', 'USD'))} a Ana`,
    );
  });

  it('"Copiar mensaje" copia el texto exacto y confirma con "Copiado"', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    api();
    renderAt('/splits');
    await screen.findByRole('heading', { name: 'Dividir gastos' });
    const u = userEvent.setup();
    // userEvent.setup() instala su propio portapapeles: se pisa después.
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await fill(u, [
      ['Mateo', '30000'],
      ['Tomás', ''],
    ]);
    await u.click(screen.getByRole('button', { name: 'Copiar mensaje' }));
    expect(writeText).toHaveBeenCalledWith(
      [
        `Total: ${formatMoney('30000', 'ARS')} · cada uno: ${formatMoney('15000', 'ARS')}`,
        `• Tomás le paga ${formatMoney('15000', 'ARS')} a Mateo`,
      ].join('\n'),
    );
    expect(await screen.findByRole('button', { name: 'Copiado' })).toBeInTheDocument();
  });

  it('con centavos sobrantes copia "aprox." y "Limpiar" vacía todas las filas (TST-066)', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    api();
    renderAt('/splits');
    await screen.findByRole('heading', { name: 'Dividir gastos' });
    const u = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await fill(u, [
      ['Ana', '100'],
      ['Beto', ''],
      ['Caro', ''],
    ]);
    await u.click(screen.getByRole('button', { name: 'Copiar mensaje' }));
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining(`cada uno: aprox. ${formatMoney('33.33', 'ARS')}`),
    );
    await u.click(screen.getByRole('button', { name: 'Limpiar' }));
    expect(screen.getByLabelText('Nombre de la persona 1')).toHaveValue('');
    expect(result()).toHaveTextContent('Agregá al menos 2 personas para dividir.');
  });

  it('sin portapapeles deja el mensaje para copiar a mano', async () => {
    api();
    renderAt('/splits');
    await screen.findByRole('heading', { name: 'Dividir gastos' });
    const u = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      configurable: true,
    });
    await fill(u, [
      ['Mateo', '100'],
      ['Tomás', ''],
    ]);
    await u.click(screen.getByRole('button', { name: 'Copiar mensaje' }));
    expect(await screen.findByText('No se pudo copiar. Copialo a mano.')).toBeInTheDocument();
    expect(screen.getByLabelText('Mensaje para copiar')).toHaveValue(
      [
        `Total: ${formatMoney('100', 'ARS')} · cada uno: ${formatMoney('50', 'ARS')}`,
        `• Tomás le paga ${formatMoney('50', 'ARS')} a Mateo`,
      ].join('\n'),
    );
    expect(screen.queryByRole('button', { name: 'Copiado' })).not.toBeInTheDocument();
  });

  it('no pide nada a la API ni guarda en el navegador', async () => {
    const fetchMock = api();
    renderAt('/splits');
    await screen.findByRole('heading', { name: 'Dividir gastos' });
    const u = userEvent.setup();
    await fill(u, [
      ['Mateo', '30000'],
      ['Tomás', ''],
    ]);
    await waitFor(() => expect(result()).toHaveTextContent('Tomás le paga'));
    const paths = fetchMock.mock.calls.map(([url]) => new URL(String(url), 'http://x').pathname);
    expect(paths.every((p) => p.endsWith('/auth/refresh') || p.endsWith('/users/me'))).toBe(true);
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('con el módulo desactivado redirige a Módulos', async () => {
    api(false);
    renderAt('/splits');
    expect(await screen.findByRole('heading', { name: 'Módulos' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Principal' });
    expect(within(nav).queryByRole('link', { name: 'Dividir gastos' })).not.toBeInTheDocument();
  });

  it('se activa y desactiva desde Módulos y llama al PATCH de splits', async () => {
    let splits = true;
    const fetchMock = mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk({ splits })],
      '/users/me/modules/splits': (body) => {
        splits = (body as { enabled: boolean }).enabled;
        return [200, meOk({ splits })];
      },
    });
    renderAt('/modules');
    const u = userEvent.setup();
    const sw = await screen.findByRole('switch', { name: 'Dividir gastos' });
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'));
    await u.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'false'));
    const call = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/users/me/modules/splits'),
    )!;
    expect(call[1]!.method).toBe('PATCH');
    expect(JSON.parse(String(call[1]!.body))).toEqual({ enabled: false });
  });
});
