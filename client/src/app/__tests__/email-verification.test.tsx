import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { todayInTimeZone } from '@hub/shared';
import { setAccessToken } from '../../core/api/http';
import { authOk, emptyReport, meOk, mockApi, unauthorized, user } from '../../test/api-mock';
import { App } from '../App';

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

const month = todayInTimeZone('America/Argentina/Buenos_Aires').slice(0, 7);

const unverifiedOk = { data: { user: { ...user, emailVerified: false }, accessToken: 'token-1' } };
const apiError = (code: string, message: string) => ({ error: { code, message, details: [] } });
const INVALID_TOKEN = 'El link de verificación no es válido o venció. Pedí uno nuevo.';

const hubData = {
  '/users/me': () => [200, meOk()] as [number, unknown],
  '/expenses/reports/monthly': () => [200, emptyReport(month)] as [number, unknown],
  '/expenses/categories': () => [200, { data: [] }] as [number, unknown],
  '/expenses/transactions': () => [200, { data: [], meta: { month } }] as [number, unknown],
  '/habits': () => [200, { data: [], meta: { date: `${month}-01` } }] as [number, unknown],
};

const callsTo = (api: ReturnType<typeof mockApi>, path: string) =>
  api.mock.calls.filter(([url]) => String(url).endsWith(path));

beforeEach(() => setAccessToken(null));

describe('pantalla "Revisá tu correo"', () => {
  it('un usuario sin verificar ve solo la pantalla con su email, sin el Hub ni pedidos privados', async () => {
    mockApi({ '/auth/refresh': () => [200, unverifiedOk] });
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Revisá tu correo' })).toBeInTheDocument();
    expect(screen.getByText('ana@example.com')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reenviar email' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Resumen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir menú' })).not.toBeInTheDocument();
  });

  it('también reemplaza cualquier ruta privada', async () => {
    mockApi({ '/auth/refresh': () => [200, unverifiedOk] });
    renderAt('/habits');
    expect(await screen.findByRole('heading', { name: 'Revisá tu correo' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Hábitos' })).not.toBeInTheDocument();
  });

  it('al registrarse con email queda en la pantalla "Revisá tu correo"', async () => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/register': () => [201, unverifiedOk],
    });
    renderAt('/register');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Nombre'), 'Ana');
    await u.type(screen.getByLabelText('Email'), 'ana@example.com');
    await u.type(screen.getByLabelText('Contraseña'), 'secreta123');
    await u.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('heading', { name: 'Revisá tu correo' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Resumen' })).not.toBeInTheDocument();
  });

  it('"Reenviar email" pide otro mail con el access token y confirma el envío', async () => {
    const api = mockApi({
      '/auth/refresh': () => [200, unverifiedOk],
      '/auth/resend-verification': () => [204],
    });
    renderAt('/');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'Reenviar email' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Listo, te enviamos un email nuevo.',
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const resend = callsTo(api, '/auth/resend-verification');
    expect(resend).toHaveLength(1);
    expect(resend[0]![1]!.method).toBe('POST');
    expect(new Headers(resend[0]![1]!.headers).get('Authorization')).toBe('Bearer token-1');
  });

  it.each([
    [429, 'RATE_LIMITED', 'Demasiados intentos. Probá de nuevo en unos minutos.'],
    [503, 'SERVICE_UNAVAILABLE', 'El envío de emails no está configurado.'],
    [502, 'UPSTREAM_ERROR', 'No se pudo enviar el email. Probá de nuevo.'],
  ])('si el reenvío responde %i muestra el mensaje del servidor', async (status, code, message) => {
    mockApi({
      '/auth/refresh': () => [200, unverifiedOk],
      '/auth/resend-verification': () => [status, apiError(code, message)],
    });
    renderAt('/');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Reenviar email' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByText('Listo, te enviamos un email nuevo.')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Revisá tu correo' })).toBeInTheDocument();
  });

  it('"Cerrar sesión" vuelve al login', async () => {
    const api = mockApi({
      '/auth/refresh': () => [200, unverifiedOk],
      '/auth/logout': () => [204],
    });
    renderAt('/');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
    expect(callsTo(api, '/auth/logout')).toHaveLength(1);
  });

  it('un 403 EMAIL_NOT_VERIFIED de cualquier pedido lleva a la pantalla "Revisá tu correo"', async () => {
    const forbidden = () =>
      [403, apiError('EMAIL_NOT_VERIFIED', 'Verificá tu email para continuar.')] as [
        number,
        unknown,
      ];
    mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': forbidden,
      '/expenses/reports/monthly': forbidden,
      '/expenses/categories': forbidden,
      '/expenses/transactions': forbidden,
      '/habits': forbidden,
    });
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Revisá tu correo' })).toBeInTheDocument();
    expect(screen.getByText('ana@example.com')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });
});

describe('página /verify-email', () => {
  it('sin sesión: verifica el token una sola vez y ofrece iniciar sesión', async () => {
    const api = mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/verify-email': () => [200, { data: { emailVerified: true } }],
    });
    renderAt('/verify-email?token=abc123');
    expect(await screen.findByRole('status')).toHaveTextContent(
      '¡Listo! Tu email quedó verificado.',
    );
    const verify = callsTo(api, '/auth/verify-email');
    expect(verify).toHaveLength(1);
    expect(verify[0]![1]!.method).toBe('POST');
    expect(JSON.parse(String(verify[0]![1]!.body))).toEqual({ token: 'abc123' });
    await userEvent.setup().click(await screen.findByRole('link', { name: 'Iniciar sesión' }));
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });

  it('con sesión sin verificar: verifica, actualiza el usuario y entra al Hub', async () => {
    const api = mockApi({
      '/auth/refresh': () => [200, unverifiedOk],
      '/auth/verify-email': () => [200, { data: { emailVerified: true } }],
      ...hubData,
    });
    renderAt('/verify-email?token=abc123');
    expect(await screen.findByRole('status')).toHaveTextContent(
      '¡Listo! Tu email quedó verificado.',
    );
    await userEvent.setup().click(await screen.findByRole('link', { name: 'Ir al Hub' }));
    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Revisá tu correo' })).not.toBeInTheDocument();
    expect(callsTo(api, '/auth/verify-email')).toHaveLength(1);
  });

  it('un token inválido muestra el mensaje del servidor', async () => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/verify-email': () => [400, apiError('INVALID_TOKEN', INVALID_TOKEN)],
    });
    renderAt('/verify-email?token=usado');
    expect(await screen.findByRole('alert')).toHaveTextContent(INVALID_TOKEN);
    expect(screen.queryByText('¡Listo! Tu email quedó verificado.')).not.toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Iniciar sesión' })).toHaveAttribute(
      'href',
      '/login',
    );
  });

  it('con sesión sin verificar, un token inválido ofrece pedir un link nuevo', async () => {
    mockApi({
      '/auth/refresh': () => [200, unverifiedOk],
      '/auth/verify-email': () => [400, apiError('INVALID_TOKEN', INVALID_TOKEN)],
    });
    renderAt('/verify-email?token=vencido');
    expect(await screen.findByRole('alert')).toHaveTextContent(INVALID_TOKEN);
    await userEvent.setup().click(await screen.findByRole('link', { name: 'Pedir un link nuevo' }));
    expect(await screen.findByRole('heading', { name: 'Revisá tu correo' })).toBeInTheDocument();
  });

  it('sin token muestra el mensaje de link inválido sin llamar al servidor', async () => {
    const api = mockApi({ '/auth/refresh': () => [401, unauthorized()] });
    renderAt('/verify-email');
    expect(await screen.findByRole('alert')).toHaveTextContent(INVALID_TOKEN);
    expect(callsTo(api, '/auth/verify-email')).toHaveLength(0);
  });
});
