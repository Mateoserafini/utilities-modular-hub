import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { setAccessToken } from '../../shared/api/http';
import { authOk, mockApi, unauthorized } from '../../test/api-mock';
import { App } from '../App';

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

beforeEach(() => setAccessToken(null));

describe('rutas y sesión', () => {
  it('sin sesión, / redirige al login', async () => {
    mockApi({ '/auth/refresh': () => [401, unauthorized()] });
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });

  it('con cookie de refresh válida, / muestra el Hub', async () => {
    mockApi({ '/auth/refresh': () => [200, authOk] });
    renderAt('/');
    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
    expect(screen.getByText('Hola, Ana')).toBeInTheDocument();
  });

  it('con sesión, /login redirige al Hub', async () => {
    mockApi({ '/auth/refresh': () => [200, authOk] });
    renderAt('/login');
    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
  });
});

describe('login', () => {
  it('credenciales válidas entran al Hub', async () => {
    const api = mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/login': () => [200, authOk],
    });
    renderAt('/login');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await u.type(screen.getByLabelText('Contraseña'), 'secreta123');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
    const loginCall = api.mock.calls.find(([url]) => String(url).endsWith('/auth/login'))!;
    expect(JSON.parse(String(loginCall[1]!.body))).toEqual({
      email: 'ana@example.com',
      password: 'secreta123',
    });
  });

  it('credenciales inválidas muestran el mensaje del servidor', async () => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/login': () => [401, unauthorized('Email o contraseña incorrectos.')],
    });
    renderAt('/login');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Email'), 'ana@example.com');
    await u.type(screen.getByLabelText('Contraseña'), 'mala12345');
    await u.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email o contraseña incorrectos.');
  });
});

describe('registro', () => {
  it('envía la zona horaria del navegador y entra al Hub', async () => {
    const api = mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/register': () => [201, authOk],
    });
    renderAt('/register');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Nombre'), 'Ana');
    await u.type(screen.getByLabelText('Email'), 'ana@example.com');
    await u.type(screen.getByLabelText('Contraseña'), 'secreta123');
    await u.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
    const call = api.mock.calls.find(([url]) => String(url).endsWith('/auth/register'))!;
    expect(JSON.parse(String(call[1]!.body))).toMatchObject({
      name: 'Ana',
      email: 'ana@example.com',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });

  it('email duplicado muestra el error', async () => {
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/register': () => [
        409,
        {
          error: { code: 'CONFLICT', message: 'Ya existe una cuenta con ese email.', details: [] },
        },
      ],
    });
    renderAt('/register');
    const u = userEvent.setup();
    await u.type(await screen.findByLabelText('Nombre'), 'Ana');
    await u.type(screen.getByLabelText('Email'), 'ana@example.com');
    await u.type(screen.getByLabelText('Contraseña'), 'secreta123');
    await u.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya existe una cuenta con ese email.',
    );
  });
});

describe('shell', () => {
  async function renderShell() {
    mockApi({ '/auth/refresh': () => [200, authOk], '/auth/logout': () => [204] });
    renderAt('/');
    await screen.findByRole('heading', { name: 'Resumen' });
    return userEvent.setup();
  }

  it('el menú mobile se abre y se cierra con Escape', async () => {
    const u = await renderShell();
    await u.click(screen.getByRole('button', { name: 'Abrir menú' }));
    expect(screen.getByRole('dialog', { name: 'Menú' })).toBeInTheDocument();
    await u.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();
  });

  it('el menú mobile se cierra al tocar afuera', async () => {
    const u = await renderShell();
    await u.click(screen.getByRole('button', { name: 'Abrir menú' }));
    await u.click(screen.getByTestId('drawer-backdrop'));
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();
  });

  it('navegar desde el menú mobile cierra el menú y cambia de sección', async () => {
    const u = await renderShell();
    await u.click(screen.getByRole('button', { name: 'Abrir menú' }));
    await u.click(
      within(screen.getByRole('dialog', { name: 'Menú' })).getByRole('link', { name: 'Gastos' }),
    );
    expect(await screen.findByRole('heading', { name: 'Gastos' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Menú' })).not.toBeInTheDocument();
  });

  it('cerrar sesión vuelve al login', async () => {
    const u = await renderShell();
    await u.click(screen.getAllByRole('button', { name: 'Cerrar sesión' })[0]!);
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
  });
});
