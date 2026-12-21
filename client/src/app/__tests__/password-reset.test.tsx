import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { setAccessToken } from '../../core/api/http';
import { authOk, mockApi, unauthorized } from '../../test/api-mock';
import { App } from '../App';

const GENERIC_MESSAGE =
  'Si existe una cuenta con ese email, te mandamos un link para restablecer la contraseña.';
const RESET_DONE = 'Tu contraseña se actualizó. Iniciá sesión con la nueva.';
const INVALID_TOKEN =
  'El link para restablecer la contraseña no es válido o venció. Pedí uno nuevo.';
const apiError = (code: string, message: string) => ({ error: { code, message, details: [] } });

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

const callsTo = (api: ReturnType<typeof mockApi>, path: string) =>
  api.mock.calls.filter(([url]) => String(url).endsWith(path));

beforeEach(() => setAccessToken(null));

describe('login → ¿Olvidaste tu contraseña?', () => {
  it('el login ofrece el link a /forgot-password y lleva a la pantalla de recuperación', async () => {
    mockApi({ '/auth/refresh': () => [401, unauthorized()] });
    renderAt('/login');
    const link = await screen.findByRole('link', { name: '¿Olvidaste tu contraseña?' });
    expect(link).toHaveAttribute('href', '/forgot-password');
    await userEvent.click(link);
    expect(
      await screen.findByRole('heading', { name: 'Recuperar contraseña' }),
    ).toBeInTheDocument();
  });
});

describe('página /forgot-password', () => {
  const api = () =>
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/forgot-password': () => [202, { data: { message: GENERIC_MESSAGE } }],
    });

  it('envía el email y muestra el mensaje como estado, dejando el formulario usable', async () => {
    const mock = api();
    renderAt('/forgot-password');
    await userEvent.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar link' }));

    expect(await screen.findByRole('status')).toHaveTextContent(GENERIC_MESSAGE);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const [, init] = callsTo(mock, '/auth/forgot-password')[0]!;
    expect(JSON.parse(String(init!.body))).toEqual({ email: 'ana@example.com' });
    expect(init!.method).toBe('POST');
    // Sigue usable: se puede pedir de nuevo.
    expect(screen.getByLabelText('Email')).toHaveValue('ana@example.com');
    expect(screen.getByRole('button', { name: 'Enviar link' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Volver a iniciar sesión' })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it.each([
    [429, 'RATE_LIMITED', 'Demasiados intentos. Probá de nuevo en unos minutos.'],
    [503, 'SERVICE_UNAVAILABLE', 'No se pudo procesar el pedido. Probá de nuevo en unos minutos.'],
  ])('un %i del server se muestra como error y no como éxito', async (status, code, message) => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/forgot-password': () => [status, apiError(code, message)],
    });
    renderAt('/forgot-password');
    await userEvent.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar link' })).toBeEnabled();
  });

  it('un pedido nuevo después de un error limpia el error', async () => {
    let calls = 0;
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/forgot-password': () =>
        ++calls === 1
          ? [429, apiError('RATE_LIMITED', 'Demasiados intentos. Probá de nuevo en unos minutos.')]
          : [202, { data: { message: GENERIC_MESSAGE } }],
    });
    renderAt('/forgot-password');
    await userEvent.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar link' }));
    await screen.findByRole('alert');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar link' }));
    expect(await screen.findByRole('status')).toHaveTextContent(GENERIC_MESSAGE);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('con la sesión abierta la pantalla igual funciona', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/auth/forgot-password': () => [202, { data: { message: GENERIC_MESSAGE } }],
    });
    renderAt('/forgot-password');
    expect(
      await screen.findByRole('heading', { name: 'Recuperar contraseña' }),
    ).toBeInTheDocument();
    expect(await screen.findByLabelText('Email')).toBeInTheDocument();
  });
});

describe('página /reset-password', () => {
  const fill = async (password: string, confirm = password) => {
    await userEvent.type(await screen.findByLabelText('Contraseña nueva'), password);
    await userEvent.type(screen.getByLabelText('Repetir contraseña'), confirm);
    await userEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
  };

  it('envía token y contraseña, muestra el mensaje y ofrece iniciar sesión', async () => {
    const mock = mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/reset-password': () => [200, { data: { message: RESET_DONE } }],
    });
    renderAt('/reset-password?token=abc123');
    await fill('nueva-clave-456');
    expect(await screen.findByRole('status')).toHaveTextContent(RESET_DONE);
    const [, init] = callsTo(mock, '/auth/reset-password')[0]!;
    expect(JSON.parse(String(init!.body))).toEqual({
      token: 'abc123',
      password: 'nueva-clave-456',
    });
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute('href', '/login');
    expect(screen.queryByLabelText('Contraseña nueva')).not.toBeInTheDocument();
  });

  it('si las contraseñas no coinciden o son cortas, avisa sin enviar nada', async () => {
    const mock = mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/reset-password': () => [200, { data: { message: RESET_DONE } }],
    });
    renderAt('/reset-password?token=abc123');
    await fill('nueva-clave-456', 'otra-clave-789');
    expect(await screen.findByRole('alert')).toHaveTextContent('Las contraseñas no coinciden.');

    await userEvent.clear(screen.getByLabelText('Contraseña nueva'));
    await userEvent.clear(screen.getByLabelText('Repetir contraseña'));
    await userEvent.type(screen.getByLabelText('Contraseña nueva'), 'corta');
    await userEvent.type(screen.getByLabelText('Repetir contraseña'), 'corta');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'La contraseña debe tener al menos 8 caracteres.',
      ),
    );
    expect(callsTo(mock, '/auth/reset-password')).toHaveLength(0);
  });

  it('con un link inválido muestra el error y ofrece pedir uno nuevo', async () => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/reset-password': () => [400, apiError('INVALID_TOKEN', INVALID_TOKEN)],
    });
    renderAt('/reset-password?token=usado');
    await fill('nueva-clave-456');
    expect(await screen.findByRole('alert')).toHaveTextContent(INVALID_TOKEN);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pedir un link nuevo' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });

  it('sin token en la URL muestra el error del link sin pedir nada al server', async () => {
    const mock = mockApi({ '/auth/refresh': () => [401, unauthorized()] });
    renderAt('/reset-password');
    expect(await screen.findByRole('alert')).toHaveTextContent(INVALID_TOKEN);
    expect(screen.getByRole('link', { name: 'Pedir un link nuevo' })).toBeInTheDocument();
    expect(callsTo(mock, '/auth/reset-password')).toHaveLength(0);
  });

  it('con la sesión abierta la pantalla limpia la sesión local y deja entrar a /login', async () => {
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/auth/reset-password': () => [200, { data: { message: RESET_DONE } }],
    });
    renderAt('/reset-password?token=abc123');
    expect(window.location.search).toBe('');
    await fill('nueva-clave-456');
    expect(await screen.findByRole('status')).toHaveTextContent(RESET_DONE);
    await userEvent.click(screen.getByRole('link', { name: 'Iniciar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });
});
