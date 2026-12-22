import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GROUP_INVITE_INVALID_MESSAGE } from '@hub/shared';
import { setAccessToken } from '../../../core/api/http';
import { authOk, meOk, mockApi, unauthorized, user } from '../../../test/api-mock';
import {
  G,
  TOKEN,
  apiError,
  bodyOf,
  calls,
  detail,
  groupCalls,
  hubData,
  renderAt,
  session,
  type Api,
  type Route,
} from './fixtures';

const preview = {
  groupId: G,
  name: 'Viaje a la costa',
  adminName: 'Beto',
  memberCount: 3,
  alreadyMember: false,
};

const groupRoutes: Record<string, Route> = {
  '/groups/invitations/preview': () => [200, { data: preview }],
  '/groups/invitations/accept': () => [200, { data: { groupId: G } }],
  [`/groups/${G}`]: () => [200, { data: detail({ isAdmin: false }) }],
  [`/groups/${G}/entries`]: () => [200, { data: [], meta: { nextCursor: null } }],
  '/groups': () => [200, { data: [] }],
};

const signedIn = (extra: Record<string, Route> = {}) =>
  mockApi({ ...session, ...hubData, ...groupRoutes, ...extra });

const signedOut = (extra: Record<string, Route> = {}) =>
  mockApi({
    '/auth/refresh': () => [401, unauthorized()],
    '/auth/login': () => [200, authOk],
    '/users/me': () => [200, meOk()],
    ...hubData,
    ...groupRoutes,
    ...extra,
  });

const unverified = {
  data: { user: { ...user, emailVerified: false }, accessToken: 'token-1' },
};

const link = `/groups/join#${TOKEN}`;
const joinButton = () => screen.findByRole('button', { name: 'Unirme' });
const resumen = () => screen.findByRole('heading', { name: 'Resumen' });
const nothingPending = () => screen.findByText(/No hay ninguna invitación pendiente/);

/** Cierra la pestaña actual y abre otra, con el mismo almacenamiento. */
function newTab(path: string) {
  cleanup();
  setAccessToken(null);
  return renderAt(path);
}

/** Ninguna URL pedida al servidor lleva el token. */
function expectTokenOnlyInBodies(api: Api) {
  for (const [url] of api.mock.calls) expect(String(url)).not.toContain(TOKEN);
}

async function logIn(u: ReturnType<typeof renderAt>['u']) {
  await u.type(screen.getByLabelText('Email'), 'ana@example.com');
  await u.type(screen.getByLabelText('Contraseña'), 'secreta123');
  await u.click(screen.getByRole('button', { name: 'Entrar' }));
}

beforeEach(() => {
  setAccessToken(null);
  window.localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  Reflect.deleteProperty(window, 'google');
});

describe('invitación: vista previa y confirmación', () => {
  it('muestra grupo, admin y cantidad, y al unirse abre el grupo', async () => {
    const api = signedIn();
    const { u } = renderAt(link);
    expect(await screen.findByRole('heading', { name: 'Viaje a la costa' })).toBeInTheDocument();
    expect(screen.getByText('Te invita Beto · 3 personas')).toBeInTheDocument();
    expect(calls(api, 'POST', '/accept')).toHaveLength(0);
    await u.click(await joinButton());
    await waitFor(() => expect(window.location.pathname).toBe(`/groups/${G}`));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Viaje a la costa' }),
    ).toBeInTheDocument();
    expect(bodyOf(calls(api, 'POST', '/preview')[0]!)).toEqual({ token: TOKEN });
    expect(bodyOf(calls(api, 'POST', '/accept')[0]!)).toEqual({ token: TOKEN });
    expectTokenOnlyInBodies(api);
    // Aceptada: no vuelve a ofrecerse.
    newTab('/groups/join');
    expect(await nothingPending()).toBeInTheDocument();
  });

  it('quien ya es miembro va directo al grupo', async () => {
    signedIn({
      '/groups/invitations/preview': () => [200, { data: { ...preview, alreadyMember: true } }],
    });
    renderAt(link);
    await waitFor(() => expect(window.location.pathname).toBe(`/groups/${G}`));
    expect(screen.queryByRole('button', { name: 'Unirme' })).not.toBeInTheDocument();
  });

  it('un link inválido o vencido muestra un error claro y se descarta', async () => {
    signedIn({
      '/groups/invitations/preview': () => [
        400,
        apiError('INVALID_TOKEN', GROUP_INVITE_INVALID_MESSAGE),
      ],
    });
    renderAt(link);
    expect(await screen.findByRole('alert')).toHaveTextContent(GROUP_INVITE_INVALID_MESSAGE);
    expect(screen.queryByRole('button', { name: 'Unirme' })).not.toBeInTheDocument();
    newTab('/groups/join');
    expect(await nothingPending()).toBeInTheDocument();
  });

  it('"Ahora no" la descarta y va a mis grupos', async () => {
    const api = signedIn();
    const { u } = renderAt(link);
    await u.click(await screen.findByRole('button', { name: 'Ahora no' }));
    await waitFor(() => expect(window.location.pathname).toBe('/groups'));
    expect(calls(api, 'POST', '/accept')).toHaveLength(0);
    newTab('/groups/join');
    expect(await nothingPending()).toBeInTheDocument();
  });

  it('si la deja sin responder puede seguir usando la app (sin bucle)', async () => {
    signedIn();
    renderAt(link);
    await joinButton();
    newTab('/');
    expect(await resumen()).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });

  it('si el grupo está lleno (409) lo explica y no se mueve', async () => {
    signedIn({
      '/groups/invitations/accept': () => [409, apiError('CONFLICT', 'El grupo está completo.')],
    });
    const { u } = renderAt(link);
    await u.click(await joinButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('El grupo está completo.');
    expect(window.location.pathname).toBe('/groups/join');
  });

  it('si venció entre la vista previa y la confirmación, lo dice y la descarta', async () => {
    signedIn({
      '/groups/invitations/accept': () => [
        400,
        apiError('INVALID_TOKEN', GROUP_INVITE_INVALID_MESSAGE),
      ],
    });
    const { u } = renderAt(link);
    await u.click(await joinButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(GROUP_INVITE_INVALID_MESSAGE);
    expect(screen.queryByRole('button', { name: 'Unirme' })).not.toBeInTheDocument();
    newTab('/groups/join');
    expect(await nothingPending()).toBeInTheDocument();
  });

  it('ante demasiados intentos (429) deja reintentar', async () => {
    let limited = true;
    signedIn({
      '/groups/invitations/preview': () =>
        limited
          ? [429, apiError('RATE_LIMITED', 'Demasiados intentos.')]
          : [200, { data: preview }],
    });
    const { u } = renderAt(link);
    expect(await screen.findByRole('alert')).toHaveTextContent('Demasiados intentos.');
    limited = false;
    await u.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await joinButton()).toBeInTheDocument();
  });

  it('con el módulo apagado pide activarlo y no consulta la invitación', async () => {
    const api = signedIn({ '/users/me': () => [200, meOk({ groups: false })] });
    renderAt(link);
    expect(await screen.findByText(/Activá Grupos en Módulos/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a Módulos' })).toHaveAttribute('href', '/modules');
    expect(groupCalls(api)).toHaveLength(0);
  });

  it('en la cuenta demo avisa que no está disponible y no pide nada de grupos', async () => {
    const demo = { ...user, demoExpiresAt: new Date(Date.now() + 3_600_000).toISOString() };
    const api = mockApi({
      '/auth/refresh': () => [200, { data: { user: demo, accessToken: 'demo' } }],
      '/users/me': () => [200, meOk({ user: demo })],
      ...hubData,
    });
    renderAt(link);
    expect(await screen.findByText('No disponible en la cuenta demo')).toBeInTheDocument();
    expect(
      within(screen.getByRole('main')).getByRole('button', { name: 'Crear cuenta' }),
    ).toBeInTheDocument();
    expect(groupCalls(api)).toHaveLength(0);
    // La demo no es empujada a la invitación desde el Resumen.
    newTab('/');
    expect(await resumen()).toBeInTheDocument();
  });
});

describe('invitación: sobrevive el ingreso', () => {
  it('login: después de entrar muestra la invitación', async () => {
    const api = signedOut();
    const { u } = renderAt(link);
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(screen.getByText(/para ver la invitación/)).toBeInTheDocument();
    await logIn(u);
    expect(await joinButton()).toBeInTheDocument();
    expect(calls(api, 'POST', '/accept')).toHaveLength(0);
    expectTokenOnlyInBodies(api);
  });

  it('cambiar entre login y registro conserva el destino (sin almacenamiento)', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('sin almacenamiento');
    });
    signedOut();
    const { u } = renderAt(link);
    await u.click(await screen.findByRole('link', { name: 'Creá una' }));
    await u.click(await screen.findByRole('link', { name: 'Iniciá sesión' }));
    await screen.findByRole('heading', { name: 'Iniciar sesión' });
    await logIn(u);
    expect(await joinButton()).toBeInTheDocument();
  });

  it('Google: entra y muestra la invitación', async () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'app.apps.googleusercontent.com');
    let callback: ((r: { credential: string }) => void) | undefined;
    Object.assign(window, {
      google: {
        accounts: {
          id: {
            initialize: (config: { callback: typeof callback }) => (callback = config.callback),
            renderButton: (el: HTMLElement) => {
              const button = document.createElement('button');
              button.type = 'button';
              button.textContent = 'Continuar con Google';
              button.onclick = () => callback?.({ credential: 'id-token' });
              el.appendChild(button);
            },
          },
        },
      },
    });
    signedOut({ '/auth/google': () => [200, authOk] });
    const { u } = renderAt(link);
    await u.click(await screen.findByText('Continuar con Google'));
    expect(await joinButton()).toBeInTheDocument();
  });

  it('registro y verificación en otra pestaña: "Ir al Hub" vuelve a la invitación', async () => {
    signedOut({ '/auth/register': () => [201, unverified] });
    const { u } = renderAt(link);
    await u.click(await screen.findByRole('link', { name: 'Creá una' }));
    await u.type(await screen.findByLabelText('Nombre'), 'Ana');
    await u.type(screen.getByLabelText('Email'), 'ana@example.com');
    await u.type(screen.getByLabelText('Contraseña'), 'secreta123');
    await u.click(screen.getByRole('button', { name: 'Crear cuenta' }));
    expect(await screen.findByRole('heading', { name: 'Revisá tu correo' })).toBeInTheDocument();

    const api = signedIn({ '/auth/verify-email': () => [200, { data: { emailVerified: true } }] });
    const tab = newTab('/verify-email?token=mail-token');
    await tab.u.click(await screen.findByRole('link', { name: 'Ir al Hub' }));
    expect(await joinButton()).toBeInTheDocument();
    expect(window.location.pathname).toBe('/groups/join');
    expect(bodyOf(calls(api, 'POST', '/preview')[0]!)).toEqual({ token: TOKEN });
    expectTokenOnlyInBodies(api);
  });

  it('otra cuenta del mismo navegador solo ve la vista previa y tiene que confirmar', async () => {
    signedOut();
    renderAt(link);
    await screen.findByRole('heading', { name: 'Iniciar sesión' });
    const api = signedIn();
    newTab('/');
    expect(await joinButton()).toBeInTheDocument();
    expect(calls(api, 'POST', '/accept')).toHaveLength(0);
  });

  it('a los 7 días la invitación guardada ya no se ofrece', async () => {
    signedOut();
    renderAt(link);
    await screen.findByRole('heading', { name: 'Iniciar sesión' });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 7 * 86_400_000 + 1000);
    signedIn();
    newTab('/');
    expect(await resumen()).toBeInTheDocument();
    expect(window.location.pathname).toBe('/');
  });

  it.each(['basura', '{"token":7}', 'null'])(
    'un valor guardado con otra forma (%s) se ignora y se borra',
    async (value) => {
      signedOut();
      renderAt(link);
      await screen.findByRole('heading', { name: 'Iniciar sesión' });
      const stored = Object.keys(window.localStorage);
      expect(stored).toHaveLength(1);
      window.localStorage.setItem(stored[0]!, value);
      signedIn();
      newTab('/');
      expect(await resumen()).toBeInTheDocument();
      expect(window.localStorage.length).toBe(0);
    },
  );
});
