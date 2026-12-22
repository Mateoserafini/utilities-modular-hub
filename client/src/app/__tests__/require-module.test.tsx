import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { setAccessToken } from '../../core/api/http';
import { authOk, internalError, meOk, mockApi } from '../../test/api-mock';

beforeEach(() => setAccessToken(null));

/** `/users/me` queda en vuelo hasta que el test lo libera. */
function apiWithSlowMe(status: number, body: unknown) {
  const habitRequests: string[] = [];
  const fetchMock = mockApi({
    '/auth/refresh': () => [200, authOk],
    '/users/me': () => [status, body],
    '/habits': () => {
      habitRequests.push('habits');
      return [200, { data: [], meta: { date: '2026-12-09' } }];
    },
  });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const respond = fetchMock.getMockImplementation()!;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/users/me')) await gate;
      return respond(input, init);
    }),
  );
  return { habitRequests, release: () => act(async () => release()) };
}

function renderHabits() {
  window.history.pushState({}, '', '/habits');
  render(<App retry={false} />);
}

const heading = () => screen.queryByRole('heading', { name: 'Hábitos' });
/** El shell ya está: la sesión cargó y solo falta /me. */
const shell = () => screen.findByRole('link', { name: 'Saltar al contenido' });

describe('RequireModule mientras carga /me', () => {
  it('un módulo desactivado no llega a mostrarse', async () => {
    const { habitRequests, release } = apiWithSlowMe(200, meOk({ habits: false }));
    renderHabits();
    await shell();
    expect(heading()).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando…');
    await release();
    expect(await screen.findByRole('heading', { name: 'Módulos' })).toBeInTheDocument();
    expect(habitRequests).toEqual([]);
  });

  it('un módulo activo se muestra cuando llega /me', async () => {
    const { release } = apiWithSlowMe(200, meOk());
    renderHabits();
    await shell();
    await release();
    expect(await screen.findByRole('heading', { name: 'Hábitos' })).toBeInTheDocument();
  });

  it('si /me falla, la página se muestra igual', async () => {
    const { release } = apiWithSlowMe(500, internalError());
    renderHabits();
    await shell();
    await release();
    expect(await screen.findByRole('heading', { name: 'Hábitos' })).toBeInTheDocument();
  });
});
