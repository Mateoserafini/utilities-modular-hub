import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../../app/App';
import { setAccessToken } from '../../../../core/api/http';
import { authOk, meOk, mockApi } from '../../../../test/api-mock';

const scroll = vi.fn();
let media: Record<string, boolean>;

beforeEach(() => {
  setAccessToken(null);
  scroll.mockReset();
  media = {};
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: media[query] ?? false, media: query })),
  );
  Element.prototype.scrollIntoView = scroll;
  mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [200, meOk()],
    '/reminders': () => [200, { data: [], meta: { today: '2026-12-09' } }],
  });
});

afterEach(() => {
  delete (Element.prototype as Partial<Element>).scrollIntoView;
});

async function open(view: 'semana' | 'mes') {
  window.history.pushState({}, '', `/reminders?vista=${view}&fecha=2026-12-09`);
  render(<App retry={false} />);
  await screen.findByRole('region', { name: 'Miércoles 9 de diciembre de 2026' });
  return userEvent.setup();
}

const tap = (user: ReturnType<typeof userEvent.setup>, label: string) =>
  user.click(screen.getByRole('button', { name: new RegExp(`^${label}`, 'i') }));

describe('Semana en el celular: el detalle del día tocado queda a la vista', () => {
  it('no mueve la pantalla al entrar; al tocar un día lleva a su detalle', async () => {
    const user = await open('semana');
    expect(scroll).not.toHaveBeenCalled();
    await tap(user, 'viernes 11 de diciembre');
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
    expect(scroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(scroll.mock.contexts[0]).toContainElement(
      screen.getByRole('region', { name: 'Viernes 11 de diciembre de 2026' }),
    );
    // Tocar de nuevo el día elegido también lo trae a la vista.
    await tap(user, 'viernes 11 de diciembre');
    await waitFor(() => expect(scroll).toHaveBeenCalledTimes(2));
  });

  it('con movimiento reducido va sin animación', async () => {
    media['(prefers-reduced-motion: reduce)'] = true;
    const user = await open('semana');
    await tap(user, 'viernes 11 de diciembre');
    await waitFor(() =>
      expect(scroll).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' }),
    );
  });

  it.each([
    ['en Desktop', 'semana', { '(min-width: 64rem)': true }],
    ['en la vista Mes', 'mes', {}],
  ] as const)('%s no mueve la pantalla', async (_name, view, queries) => {
    Object.assign(media, queries);
    const user = await open(view);
    await tap(user, 'viernes 11 de diciembre');
    await screen.findByRole('region', { name: 'Viernes 11 de diciembre de 2026' });
    expect(scroll).not.toHaveBeenCalled();
  });
});
