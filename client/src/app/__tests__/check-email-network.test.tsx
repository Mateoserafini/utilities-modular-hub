import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { setAccessToken } from '../../core/api/http';
import { mockApi, user } from '../../test/api-mock';
import { App } from '../App';

const unverifiedOk = { data: { user: { ...user, emailVerified: false }, accessToken: 'token-1' } };

beforeEach(() => setAccessToken(null));

describe('"Ya verifiqué" con la red caída', () => {
  it('si el pedido de sesión falla a nivel de red, muestra el error y la pantalla sigue usable', async () => {
    let calls = 0;
    mockApi({
      '/auth/refresh': () => {
        if (++calls === 1) return [200, unverifiedOk];
        throw new TypeError('Failed to fetch');
      },
    });
    window.history.pushState({}, '', '/');
    render(<App />);
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Ya verifiqué' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo comprobar tu sesión. Probá de nuevo.',
    );
    expect(screen.getByRole('heading', { name: 'Revisá tu correo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ya verifiqué' })).toBeEnabled();
  });
});
