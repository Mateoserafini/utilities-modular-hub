import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../app/App';
import { authOk, meOk, mockApi } from '../../../test/api-mock';
import { setAccessToken } from '../../api/http';

afterEach(() => {
  vi.restoreAllMocks();
  setAccessToken(null);
});

describe('ErrorBoundary global (CLI-026)', () => {
  it('ante un error al dibujar muestra un mensaje claro y permite recargar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // Una zona horaria que este navegador no conoce hace fallar el cálculo de "hoy".
    const timezone = 'Marte/Olympus';
    mockApi({
      '/auth/refresh': () => [
        200,
        { data: { ...authOk.data, user: { ...authOk.data.user, timezone } } },
      ],
      '/users/me': () => [200, meOk({ user: { timezone } })],
    });
    window.history.pushState({}, '', '/');
    render(<App retry={false} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Algo salió mal. Recargá la página para seguir.',
    );
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Recargar' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
