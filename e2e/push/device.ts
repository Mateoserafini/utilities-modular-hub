import { randomBytes } from 'node:crypto';
import { expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { PASSWORD, registerViaUi, uniqueEmail } from '../helpers';

/**
 * Un dispositivo suscripto a Web Push sobre el build de producción. Lo único simulado es el
 * servicio push: `PushManager.subscribe` (el Chromium de Playwright no llega a FCM) y la entrega,
 * que se hace por CDP al service worker real con lo que el server capturó en el tick.
 */

export interface Payload {
  title: string;
  body: string;
  url: string;
}

const ORIGIN = 'http://localhost:4173';

/**
 * Fecha local (Buenos Aires, UTC-3 sin horario de verano) `offset` días después de hace tres días.
 * Los ticks de estos tests son siempre pasados: uno futuro borraría las cuentas demo que otros
 * tests están usando.
 */
const START = Date.now() - 3 * 86_400_000;
export function day(offset = 0): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(
    new Date(START + offset * 86_400_000),
  );
}

async function stubPushService(context: BrowserContext, endpoint: string): Promise<void> {
  const subscription = {
    endpoint,
    expirationTime: null,
    keys: {
      p256dh: randomBytes(65).toString('base64url'),
      auth: randomBytes(16).toString('base64url'),
    },
  };
  await context.addInitScript((json) => {
    const STORE = 'e2e-push-subscription';
    const current = () => {
      const stored = localStorage.getItem(STORE);
      if (!stored) return null;
      const applicationServerKey = new Uint8Array(JSON.parse(stored) as number[]).buffer;
      return {
        endpoint: json.endpoint,
        expirationTime: null,
        options: { userVisibleOnly: true, applicationServerKey },
        toJSON: () => json,
        unsubscribe: async () => {
          localStorage.removeItem(STORE);
          return true;
        },
      } as unknown as PushSubscription;
    };
    PushManager.prototype.subscribe = async (options) => {
      const key = options?.applicationServerKey as Uint8Array;
      localStorage.setItem(STORE, JSON.stringify(Array.from(key)));
      return current()!;
    };
    PushManager.prototype.getSubscription = async () => current();
  }, subscription);
}

export class Device {
  /** Lo que mandó cada tick tal cual (con `tag` y demás), para entregárselo al service worker. */
  private readonly captured: Payload[] = [];

  private constructor(
    readonly page: Page,
    readonly endpoint: string,
    private readonly token: string,
    private readonly deliver: (data: string) => Promise<void>,
  ) {}

  /** Registra un usuario, activa las notificaciones desde Perfil y deja la página controlada. */
  static async activate(page: Page, context: BrowserContext): Promise<Device> {
    const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${randomBytes(12).toString('hex')}`;
    await context.grantPermissions(['notifications'], { origin: ORIGIN });
    await stubPushService(context, endpoint);
    const email = uniqueEmail('push');
    await registerViaUi(page, 'Nati', email);

    await page.goto('/profile');
    await page.evaluate(() => navigator.serviceWorker.ready);
    const saved = page.waitForResponse(
      (res) =>
        res.url().endsWith('/api/v1/notifications/subscriptions') &&
        res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Activar en este dispositivo' }).click();
    expect((await saved).status()).toBe(201);

    // El service worker no toma la página que lo registró: hace falta recargar.
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

    const login = await page.request.post('/api/v1/auth/login', {
      data: { email, password: PASSWORD },
    });
    expect(login.status()).toBe(200);
    const { data } = (await login.json()) as { data: { accessToken: string } };

    const cdp = await context.newCDPSession(page);
    let registrationId: string | undefined;
    cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      registrationId =
        registrations.find((r) => r.scopeURL === `${ORIGIN}/` && !r.isDeleted)?.registrationId ??
        registrationId;
    });
    await cdp.send('ServiceWorker.enable');
    await expect.poll(() => registrationId).toBeDefined();

    return new Device(page, endpoint, data.accessToken, async (payload) => {
      await cdp.send('ServiceWorker.deliverPushMessage', {
        origin: ORIGIN,
        registrationId: registrationId!,
        data: payload,
      });
    });
  }

  /** Pedido a la API como el usuario del dispositivo; falla si no responde 2xx. */
  async api<T = unknown>(method: string, path: string, data?: object): Promise<T> {
    const res = await this.page.request.fetch(`/api/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.token}` },
      ...(data ? { data } : {}),
    });
    expect(res.ok(), `${method} ${path} → ${res.status()}`).toBe(true);
    return res.status() === 204 ? (undefined as T) : ((await res.json()) as { data: T }).data;
  }

  /** Corre el tick real en esa fecha y hora locales; devuelve lo que se ve de lo enviado acá. */
  async tick(date: string, time: string): Promise<Payload[]> {
    const res = await this.page.request.post('/api/v1/__e2e/tick', {
      data: { now: new Date(`${date}T${time}:00-03:00`).toISOString() },
    });
    expect(res.status()).toBe(200);
    const { data } = (await res.json()) as {
      data: { sent: { endpoint: string; payload: Payload }[] };
    };
    const mine = data.sent.filter((s) => s.endpoint === this.endpoint).map((s) => s.payload);
    this.captured.push(...mine);
    return mine.map(({ title, body, url }) => ({ title, body, url }));
  }

  /** Las notificaciones que el service worker tiene a la vista. */
  private shown(): Promise<Payload[]> {
    return this.page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return (await registration.getNotifications()).map((n) => ({
        title: n.title,
        body: n.body,
        url: (n.data as { url: string }).url,
      }));
    });
  }

  /**
   * Entrega el aviso al service worker, comprueba que se muestra y lo toca: la app tiene que
   * quedar en la página del aviso.
   */
  async expectShownAndOpens(payload: Payload): Promise<void> {
    const sent = this.captured.find((p) => p.title === payload.title && p.body === payload.body);
    expect(sent, 'ningún tick mandó ese aviso').toBeDefined();
    await this.page.goto('/profile');
    // Tras cambiar de página, el Chromium sin cabeza a veces descarta lo que llega por push aunque
    // `showNotification` se cumpla: se vuelve a entregar. El `tag` del aviso evita duplicados y un
    // service worker roto falla en todos los intentos.
    await expect(async () => {
      await this.deliver(JSON.stringify(sent));
      await expect.poll(() => this.shown(), { timeout: 1_000 }).toEqual([payload]);
    }).toPass({ timeout: 10_000 });

    // CDP no sabe tocar una notificación: se dispara `notificationclick` dentro del worker. Al no
    // ser un evento del navegador, `waitUntil` y `focus()` fallan, pero la navegación ocurre.
    const context = this.page.context();
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    await worker.evaluate(async () => {
      const scope = self as unknown as {
        registration: ServiceWorkerRegistration;
        NotificationEvent: new (type: string, init: { notification: Notification }) => Event;
        dispatchEvent(event: Event): boolean;
      };
      const [notification] = await scope.registration.getNotifications();
      scope.dispatchEvent(
        new scope.NotificationEvent('notificationclick', { notification: notification! }),
      );
    });
    await expect(this.page).toHaveURL(`${ORIGIN}${payload.url}`);
    await expect.poll(() => this.shown()).toEqual([]);
  }
}

export const test = base.extend<{ device: Device }>({
  device: async ({ page, context }, use) => {
    const device = await Device.activate(page, context);
    await use(device);
    // Sin esto, cada corrida dejaría un usuario más que todos los ticks siguientes recorren.
    await device.api('DELETE', '/notifications/subscriptions', { endpoint: device.endpoint });
  },
});

export { expect };
