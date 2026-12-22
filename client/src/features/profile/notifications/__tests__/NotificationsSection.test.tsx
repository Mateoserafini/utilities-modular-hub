import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { setAccessToken } from '../../../../core/api/http';
import { mockApi } from '../../../../test/api-mock';
import { NotificationsSection } from '../NotificationsSection';
import { AUTH, device, ENDPOINT, P256DH, restorePushEnv, stubPushEnv } from './push-env';

const PUBLIC_KEY = Buffer.alloc(65, 3).toString('base64url');
const KEY_PATH = '/notifications/vapid-public-key';
const SUBS_PATH = '/notifications/subscriptions';
const TEST_PATH = '/notifications/test';

const keyOk = () => [200, { data: { publicKey: PUBLIC_KEY } }] as [number, unknown];
const apiError = (status: number, code: string, message: string) =>
  [status, { error: { code, message, details: [] } }] as [number, unknown];

afterEach(() => {
  restorePushEnv();
  setAccessToken(null);
});

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <NotificationsSection />
    </QueryClientProvider>,
  );
}

const activate = () => screen.findByRole('button', { name: 'Activar en este dispositivo' });
const noActivate = () =>
  expect(
    screen.queryByRole('button', { name: 'Activar en este dispositivo' }),
  ).not.toBeInTheDocument();

describe('NotificationsSection: estados sin servidor', () => {
  it('navegador sin soporte: lo explica, sin botón y sin pedidos a la API', async () => {
    stubPushEnv({ noPushManager: true });
    mockApi({});
    renderSection();
    expect(screen.getByRole('heading', { name: 'Notificaciones' })).toBeInTheDocument();
    expect(screen.getByText('Este navegador no permite notificaciones.')).toBeInTheDocument();
    noActivate();
  });

  it('iPhone sin instalar: explica cómo instalar la app, sin botón ni pedidos', () => {
    stubPushEnv({ ios: true, standalone: false, noPushManager: true });
    mockApi({});
    renderSection();
    expect(
      screen.getByText(
        'En iPhone, primero instalá la app (Compartir → Agregar a pantalla de inicio) y abrila desde el ícono.',
      ),
    ).toBeInTheDocument();
    noActivate();
  });

  it('permiso rechazado: explica cómo volver a habilitarlo, sin botón ni pedidos', async () => {
    stubPushEnv({ permission: 'denied' });
    mockApi({});
    renderSection();
    expect(screen.getByText(/Bloqueaste las notificaciones de este sitio/)).toBeInTheDocument();
    expect(screen.getByText(/configuración del navegador/)).toBeInTheDocument();
    noActivate();
    // Deja resolver el efecto inicial de currentSubscription() dentro del test (evita warning act).
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('servidor sin VAPID (503): lo avisa y el botón queda deshabilitado', async () => {
    stubPushEnv();
    mockApi({
      [KEY_PATH]: () =>
        apiError(
          503,
          'SERVICE_UNAVAILABLE',
          'Las notificaciones todavía no están configuradas en el servidor.',
        ),
    });
    renderSection();
    expect(
      await screen.findByText('Las notificaciones todavía no están configuradas en el servidor.'),
    ).toBeInTheDocument();
    expect(await activate()).toBeDisabled();
  });

  it('fallo de red al cargar clave VAPID muestra alerta y botón Reintentar (TST-061)', async () => {
    let fail = true;
    stubPushEnv();
    mockApi({
      [KEY_PATH]: () => {
        if (fail) throw new TypeError('Failed to fetch');
        return keyOk();
      },
    });
    renderSection();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo conectar con el servidor.',
    );
    expect(await activate()).toBeDisabled();
    fail = false;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Activar en este dispositivo' })).toBeEnabled());
  });
});

describe('NotificationsSection: activar', () => {
  it('iPhone con la app instalada puede activar', async () => {
    stubPushEnv({ ios: true, standalone: true });
    mockApi({ [KEY_PATH]: keyOk });
    renderSection();
    expect(await activate()).toBeEnabled();
  });

  it('pide el permiso en el toque, se suscribe con la clave del server y guarda la suscripción', async () => {
    const push = stubPushEnv();
    const posts: unknown[] = [];
    const api = mockApi({
      [KEY_PATH]: keyOk,
      [SUBS_PATH]: (body, method) => {
        if (method === 'GET') return [200, { data: [device()] }];
        posts.push(body);
        return [201, { data: { id: 'sub-1' } }];
      },
    });
    renderSection();
    const button = await activate();
    await waitFor(() => expect(button).toBeEnabled());
    // Nunca se pide el permiso al abrir.
    expect(push.requestPermission).not.toHaveBeenCalled();

    await userEvent.setup().click(button);

    expect(await screen.findByRole('button', { name: 'Probar notificación' })).toBeInTheDocument();
    expect(push.requestPermission).toHaveBeenCalledTimes(1);
    expect(push.subscribe).toHaveBeenCalledTimes(1);
    const subscribeOptions = push.subscribe.mock.calls[0]![0];
    expect(subscribeOptions.userVisibleOnly).toBe(true);
    expect(Array.from(subscribeOptions.applicationServerKey as Uint8Array)).toEqual(
      Array.from(Buffer.alloc(65, 3)),
    );
    expect(posts).toEqual([
      {
        endpoint: ENDPOINT,
        expirationTime: null,
        keys: { p256dh: P256DH, auth: AUTH },
      },
    ]);
    expect(
      screen.getByRole('button', { name: 'Desactivar en este dispositivo' }),
    ).toBeInTheDocument();
    noActivate();
    const methods = api.mock.calls.map(([, init]) => (init as RequestInit | undefined)?.method);
    expect(methods).toContain('POST');
  });

  it('si ya hay una suscripción en el navegador, la muestra activa sin volver a guardarla', async () => {
    const push = stubPushEnv({ permission: 'granted', subscribed: true });
    mockApi({ [KEY_PATH]: keyOk, [SUBS_PATH]: () => [200, { data: [device()] }] });
    renderSection();
    expect(await screen.findByRole('button', { name: 'Probar notificación' })).toBeInTheDocument();
    expect(push.subscribe).not.toHaveBeenCalled();
    noActivate();
  });

  it('si no da el permiso (cierra el aviso), no se suscribe ni guarda nada', async () => {
    const push = stubPushEnv({ requestResult: 'default' });
    mockApi({ [KEY_PATH]: keyOk });
    renderSection();
    const button = await activate();
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.setup().click(button);
    expect(await screen.findByText(/No diste el permiso/)).toBeInTheDocument();
    expect(push.subscribe).not.toHaveBeenCalled();
    expect(await activate()).toBeInTheDocument();
  });

  it('si rechaza el permiso, muestra la explicación de cómo volver a habilitarlo', async () => {
    const push = stubPushEnv({ requestResult: 'denied' });
    mockApi({ [KEY_PATH]: keyOk });
    renderSection();
    const button = await activate();
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.setup().click(button);
    expect(
      await screen.findByText(/Bloqueaste las notificaciones de este sitio/),
    ).toBeInTheDocument();
    expect(push.subscribe).not.toHaveBeenCalled();
    noActivate();
  });

  it('si el server falla al guardar, muestra el error y deshace la suscripción del navegador', async () => {
    const push = stubPushEnv();
    mockApi({
      [KEY_PATH]: keyOk,
      [SUBS_PATH]: () => apiError(500, 'INTERNAL_ERROR', 'Error interno.'),
    });
    renderSection();
    const button = await activate();
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.setup().click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno.');
    expect(push.subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(await activate()).toBeInTheDocument();
  });

  it('sin service worker registrado, pide recargar', async () => {
    stubPushEnv({ noRegistration: true });
    mockApi({ [KEY_PATH]: keyOk });
    renderSection();
    const button = await activate();
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.setup().click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Recargá la app/);
  });
});

describe('NotificationsSection: dispositivo activo', () => {
  async function renderActive(testRoute?: () => [number, unknown]) {
    const push = stubPushEnv({ permission: 'granted', subscribed: true });
    const deletes: unknown[] = [];
    mockApi({
      [KEY_PATH]: keyOk,
      [TEST_PATH]: testRoute ?? (() => [200, { data: { sent: 2, failed: 0 } }]),
      [SUBS_PATH]: (body, method) => {
        if (method === 'GET') return [200, { data: [device()] }];
        if (method === 'DELETE') deletes.push(body);
        return [204];
      },
    });
    renderSection();
    await screen.findByRole('button', { name: 'Probar notificación' });
    return { push, deletes };
  }

  it('"Probar notificación" muestra a cuántos dispositivos se envió', async () => {
    await renderActive();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Probar notificación' }));
    expect(await screen.findByText('Enviada a 2 dispositivos.')).toBeInTheDocument();
  });

  it('con un solo dispositivo, en singular', async () => {
    await renderActive(() => [200, { data: { sent: 1, failed: 0 } }]);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Probar notificación' }));
    expect(await screen.findByText('Enviada a 1 dispositivo.')).toBeInTheDocument();
  });

  it('si no llegó a ninguno, lo dice', async () => {
    await renderActive(() => [200, { data: { sent: 0, failed: 1 } }]);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Probar notificación' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/No se pudo enviar/);
  });

  it('el error de la API (por ejemplo el límite de pruebas) se muestra', async () => {
    await renderActive(() =>
      apiError(
        429,
        'RATE_LIMITED',
        'Hiciste muchas pruebas seguidas. Probá de nuevo en unos minutos.',
      ),
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Probar notificación' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Hiciste muchas pruebas seguidas.');
  });

  it('con resultado parcial { sent: 1, failed: 1 } informa enviados y fallidos (TST-061)', async () => {
    await renderActive(() => [200, { data: { sent: 1, failed: 1 } }]);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Probar notificación' }));
    expect(
      await screen.findByText('Enviada a 1 dispositivo. No llegó a 1 dispositivo.'),
    ).toBeInTheDocument();
  });

  it('si falla desactivar en el servidor muestra alerta y mantiene la suscripción local (TST-061)', async () => {
    const push = stubPushEnv({ permission: 'granted', subscribed: true });
    mockApi({
      [KEY_PATH]: keyOk,
      [SUBS_PATH]: (_body, method) =>
        method === 'GET'
          ? [200, { data: [device()] }]
          : apiError(500, 'INTERNAL_ERROR', 'Error interno.'),
    });
    renderSection();
    await screen.findByRole('button', { name: 'Probar notificación' });
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Desactivar en este dispositivo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Error interno.');
    expect(push.subscription.unsubscribe).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Probar notificación' })).toBeInTheDocument();
  });

  it('"Desactivar en este dispositivo" borra la suscripción en el server y en el navegador', async () => {
    const { push, deletes } = await renderActive();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Desactivar en este dispositivo' }));
    expect(await activate()).toBeInTheDocument();
    expect(deletes).toEqual([{ endpoint: ENDPOINT }]);
    expect(push.subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Probar notificación' })).not.toBeInTheDocument();
  });
});
