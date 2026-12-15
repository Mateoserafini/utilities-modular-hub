import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

// public/push-sw.js lo carga el service worker generado con importScripts: acá se ejecuta con un `self` simulado.
const source = readFileSync(resolve(import.meta.dirname, '../../../../public/push-sw.js'), 'utf8');

type Handler = (event: unknown) => void;

interface FakeClient {
  url: string;
  focus: ReturnType<typeof vi.fn>;
  navigate?: ReturnType<typeof vi.fn>;
}

function load(clients: FakeClient[] = []) {
  const handlers = new Map<string, Handler>();
  const showNotification = vi.fn(async () => {});
  const openWindow = vi.fn(async () => null);
  const scope = {
    addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
    registration: { showNotification },
    location: { origin: 'https://hub.example.com' },
    clients: { matchAll: vi.fn(async () => clients), openWindow },
  };
  new Function('self', source)(scope);
  return { handlers, showNotification, openWindow, scope };
}

function pushEvent(data: { json?: () => unknown; text?: () => string } | null) {
  const waits: Promise<unknown>[] = [];
  return {
    event: { data, waitUntil: (p: Promise<unknown>) => waits.push(p) },
    done: () => Promise.all(waits),
  };
}

function clickEvent(url?: string) {
  const waits: Promise<unknown>[] = [];
  const close = vi.fn();
  return {
    event: {
      notification: { close, data: url === undefined ? undefined : { url } },
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    },
    close,
    done: () => Promise.all(waits),
  };
}

describe('push-sw.js: push', () => {
  it('muestra la notificación con título, cuerpo, íconos y la url en data', async () => {
    const { handlers, showNotification } = load();
    const { event, done } = pushEvent({
      json: () => ({ title: 'Utilities Hub', body: 'Hola', url: '/reminders' }),
    });
    handlers.get('push')!(event);
    await done();
    expect(showNotification).toHaveBeenCalledWith('Utilities Hub', {
      body: 'Hola',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: '/reminders' },
    });
  });

  it('sin datos o con texto que no es JSON igual muestra algo', async () => {
    const empty = load();
    const a = pushEvent(null);
    empty.handlers.get('push')!(a.event);
    await a.done();
    expect(empty.showNotification).toHaveBeenCalledWith(
      'Utilities Hub',
      expect.objectContaining({ body: '', data: { url: '/' } }),
    );

    const text = load();
    const b = pushEvent({
      json: () => {
        throw new SyntaxError('no es json');
      },
      text: () => 'texto suelto',
    });
    text.handlers.get('push')!(b.event);
    await b.done();
    expect(text.showNotification).toHaveBeenCalledWith(
      'Utilities Hub',
      expect.objectContaining({ body: 'texto suelto', data: { url: '/' } }),
    );
  });
});

describe('push-sw.js: notificationclick', () => {
  it('cierra la notificación y enfoca la ventana abierta de la app, llevándola a la url', async () => {
    const other = { url: 'https://otro.example.com/', focus: vi.fn() };
    const mine = {
      url: 'https://hub.example.com/habits',
      focus: vi.fn(async () => {}),
      navigate: vi.fn(async () => {}),
    };
    const { handlers, openWindow } = load([other, mine]);
    const { event, close, done } = clickEvent('/reminders');
    handlers.get('notificationclick')!(event);
    await done();
    expect(close).toHaveBeenCalled();
    expect(mine.navigate).toHaveBeenCalledWith('https://hub.example.com/reminders');
    expect(mine.focus).toHaveBeenCalled();
    expect(other.focus).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it('sin ventanas abiertas abre la url (por defecto "/")', async () => {
    const withUrl = load();
    const a = clickEvent('/profile');
    withUrl.handlers.get('notificationclick')!(a.event);
    await a.done();
    expect(withUrl.openWindow).toHaveBeenCalledWith('https://hub.example.com/profile');

    const noData = load();
    const b = clickEvent();
    noData.handlers.get('notificationclick')!(b.event);
    await b.done();
    expect(noData.openWindow).toHaveBeenCalledWith('https://hub.example.com/');
  });

  it('una url de otro origen se ignora y abre "/"', async () => {
    const { handlers, openWindow } = load();
    const { event, done } = clickEvent('https://evil.example.com/phish');
    handlers.get('notificationclick')!(event);
    await done();
    expect(openWindow).toHaveBeenCalledWith('https://hub.example.com/');
  });
});
