import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAccessToken } from '../../shared/api/http';
import { authOk, meOk, mockApi, unauthorized } from '../../test/api-mock';
import { App } from '../App';

function renderAt(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

type Callback = (response: { credential: string }) => void;

function installFakeGoogle() {
  let callback: Callback | undefined;
  const initialize = vi.fn((config: { callback: Callback }) => {
    callback = config.callback;
  });
  const renderButton = vi.fn((el: HTMLElement) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Continuar con Google';
    button.onclick = () => callback?.({ credential: 'id-token-1' });
    el.appendChild(button);
  });
  Object.assign(window, { google: { accounts: { id: { initialize, renderButton } } } });
  return { initialize };
}

beforeEach(() => setAccessToken(null));
afterEach(() => {
  vi.unstubAllEnvs();
  Reflect.deleteProperty(window, 'google');
});

describe('login con Google', () => {
  it('sin VITE_GOOGLE_CLIENT_ID no muestra el botón', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
    const { initialize } = installFakeGoogle();
    mockApi({ '/auth/refresh': () => [401, unauthorized()] });
    renderAt('/login');
    await screen.findByRole('heading', { name: 'Iniciar sesión' });
    expect(screen.queryByText('Continuar con Google')).not.toBeInTheDocument();
    expect(initialize).not.toHaveBeenCalled();
  });

  it('con client id, el botón envía el idToken y la zona horaria, y entra al Hub', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'app.apps.googleusercontent.com');
    const { initialize } = installFakeGoogle();
    const api = mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/google': () => [200, authOk],
    });
    renderAt('/login');
    const u = userEvent.setup();
    await u.click(await screen.findByText('Continuar con Google'));
    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument();
    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({ client_id: 'app.apps.googleusercontent.com' }),
    );
    const call = api.mock.calls.find(([url]) => String(url).endsWith('/auth/google'))!;
    expect(JSON.parse(String(call[1]!.body))).toEqual({
      idToken: 'id-token-1',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  });

  it('si el servidor rechaza el token muestra el error', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'app.apps.googleusercontent.com');
    installFakeGoogle();
    mockApi({
      '/auth/refresh': () => [401, unauthorized()],
      '/auth/google': () => [401, unauthorized('No se pudo iniciar sesión con Google.')],
    });
    renderAt('/register');
    const u = userEvent.setup();
    await u.click(await screen.findByText('Continuar con Google'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo iniciar sesión con Google.',
    );
  });
});

describe('foto de perfil', () => {
  const url = 'https://res.cloudinary.com/demo/image/upload/avatars/u.webp';

  it('sin foto muestra la inicial; al subir una imagen la muestra', async () => {
    const api = mockApi({
      '/auth/refresh': () => [200, authOk],
      '/users/me': () => [200, meOk()],
      '/users/me/avatar': () => [200, meOk({ user: { avatarUrl: url as never } })],
    });
    renderAt('/profile');
    const u = userEvent.setup();
    const input = await screen.findByLabelText('Cambiar foto');
    expect(screen.getAllByTestId('avatar-initial')[0]).toHaveTextContent('A');

    await u.upload(input, new File(['png'], 'yo.png', { type: 'image/png' }));

    await waitFor(() =>
      expect(screen.getAllByRole('img', { name: 'Foto de perfil' })[0]).toHaveAttribute('src', url),
    );
    const call = api.mock.calls.find(([u2]) => String(u2).endsWith('/users/me/avatar'))!;
    expect(call[1]!.method).toBe('POST');
    expect((call[1]!.body as FormData).get('avatar')).toBeInstanceOf(File);
  });

  it('rechaza archivos de más de 2 MB sin llamar a la API', async () => {
    const api = mockApi({ '/auth/refresh': () => [200, authOk], '/users/me': () => [200, meOk()] });
    renderAt('/profile');
    const u = userEvent.setup();
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
    await u.upload(await screen.findByLabelText('Cambiar foto'), big);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La foto no puede superar los 2 MB.',
    );
    expect(api.mock.calls.some(([u2]) => String(u2).endsWith('/avatar'))).toBe(false);
  });
});
