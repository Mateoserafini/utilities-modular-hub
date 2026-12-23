import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../../app/App';
import { setAccessToken } from '../../../core/api/http';
import { authOk, meOk, mockApi } from '../../../test/api-mock';

beforeEach(() => setAccessToken(null));

describe('perfil: zona horaria', () => {
  it('muestra el nombre completo de la zona elegida y guarda el valor IANA sin cambios', async () => {
    let saved: unknown;
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': (body, method) => {
        if (method !== 'GET') saved = body;
        return [200, meOk()];
      },
    });
    window.history.pushState({}, '', '/profile');
    render(<App />);
    const select = await screen.findByRole('combobox', { name: 'Zona horaria' });
    expect(select).toHaveValue('America/Argentina/Buenos_Aires');
    expect(
      screen.getByText('America/Argentina/Buenos_Aires', { selector: 'p' }),
    ).toBeInTheDocument();

    const u = userEvent.setup();
    await u.selectOptions(select, 'America/Argentina/Rio_Gallegos');
    expect(
      screen.getByText('America/Argentina/Rio_Gallegos', { selector: 'p' }),
    ).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(saved).toMatchObject({ timezone: 'America/Argentina/Rio_Gallegos' });
  });
});
