import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { setAccessToken } from '../../../core/api/http';
import { mockApi, unauthorized } from '../../../test/api-mock';
import { App } from '../../../app/App';

const SAME_TEXT = 'El link para restablecer la contraseña no es válido o venció. Pedí uno nuevo.';
const apiError = (code: string, message: string) => ({ error: { code, message, details: [] } });

async function submitNewPassword() {
  window.history.pushState({}, '', '/reset-password?token=abc');
  render(<App />);
  await userEvent.type(await screen.findByLabelText('Contraseña nueva'), 'nueva-clave-456');
  await userEvent.type(screen.getByLabelText('Repetir contraseña'), 'nueva-clave-456');
  await userEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
}

beforeEach(() => setAccessToken(null));

describe('ResetPasswordPage: link rechazado', () => {
  it('se decide por el código INVALID_TOKEN, no por el texto del error', async () => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/reset-password': () => [400, apiError('SOMETHING_ELSE', SAME_TEXT)],
    });
    await submitNewPassword();
    expect(await screen.findByRole('alert')).toHaveTextContent(SAME_TEXT);
    expect(screen.queryByRole('link', { name: 'Pedir un link nuevo' })).not.toBeInTheDocument();
  });

  it('con el código INVALID_TOKEN ofrece pedir un link nuevo', async () => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/reset-password': () => [400, apiError('INVALID_TOKEN', 'Otro texto distinto.')],
    });
    await submitNewPassword();
    expect(await screen.findByRole('alert')).toHaveTextContent('Otro texto distinto.');
    expect(screen.getByRole('link', { name: 'Pedir un link nuevo' })).toBeInTheDocument();
  });
});
