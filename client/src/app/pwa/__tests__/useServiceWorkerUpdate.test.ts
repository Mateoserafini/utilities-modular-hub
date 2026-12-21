import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useServiceWorkerUpdate } from '../useServiceWorkerUpdate';

type Listener = () => void;

function fakeWorker(initialState: ServiceWorkerState = 'installing') {
  const listeners = new Set<Listener>();
  const worker = {
    state: initialState,
    postMessage: vi.fn(),
    addEventListener: vi.fn((type: string, cb: Listener) => {
      if (type === 'statechange') listeners.add(cb);
    }),
    removeEventListener: vi.fn((type: string, cb: Listener) => {
      if (type === 'statechange') listeners.delete(cb);
    }),
    setState(next: ServiceWorkerState) {
      worker.state = next;
      listeners.forEach((cb) => cb());
    },
  };
  return worker;
}

function installServiceWorker(options: {
  controller?: boolean;
  waiting?: ReturnType<typeof fakeWorker> | null;
  installing?: ReturnType<typeof fakeWorker> | null;
  rejectRegister?: boolean;
} = {}) {
  const regListeners = new Map<string, Set<Listener>>();
  const swListeners = new Map<string, Set<Listener>>();
  const registration = {
    waiting: options.waiting ?? null,
    installing: options.installing ?? null,
    update: vi.fn(async () => {}),
    addEventListener: vi.fn((type: string, cb: Listener) => {
      if (!regListeners.has(type)) regListeners.set(type, new Set());
      regListeners.get(type)!.add(cb);
    }),
    removeEventListener: vi.fn((type: string, cb: Listener) => {
      regListeners.get(type)?.delete(cb);
    }),
  };
  const swContainer = {
    controller: options.controller ? {} : null,
    register: vi.fn(async () => {
      if (options.rejectRegister) throw new Error('sw failed');
      return registration;
    }),
    addEventListener: vi.fn((type: string, cb: Listener) => {
      if (!swListeners.has(type)) swListeners.set(type, new Set());
      swListeners.get(type)!.add(cb);
    }),
    removeEventListener: vi.fn((type: string, cb: Listener) => {
      swListeners.get(type)?.delete(cb);
    }),
  };

  Object.defineProperty(navigator, 'serviceWorker', {
    value: swContainer,
    configurable: true,
  });

  return {
    registration,
    swContainer,
    emitUpdateFound() {
      regListeners.get('updatefound')?.forEach((cb) => cb());
    },
    emitControllerChange() {
      swListeners.get('controllerchange')?.forEach((cb) => cb());
    },
  };
}

let originalSwDescriptor: PropertyDescriptor | undefined;

beforeEach(() => {
  originalSwDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');
  vi.stubEnv('PROD', true);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  if (originalSwDescriptor) {
    Object.defineProperty(navigator, 'serviceWorker', originalSwDescriptor);
  } else {
    delete (navigator as unknown as Record<string, unknown>).serviceWorker;
  }
});

describe('useServiceWorkerUpdate', () => {
  it('si ya hay un registration.waiting con controller activo, expone needRefresh', async () => {
    const waiting = fakeWorker('installed');
    installServiceWorker({ controller: true, waiting });

    const { result } = renderHook(() => useServiceWorkerUpdate());
    await waitFor(() => expect(result.current.needRefresh).toBe(true));
  });

  it('detecta una versión nueva vía updatefound → installed cuando ya hay controller', async () => {
    const installing = fakeWorker('installing');
    const env = installServiceWorker({ controller: true, installing });

    const { result } = renderHook(() => useServiceWorkerUpdate());
    await waitFor(() => expect(env.swContainer.register).toHaveBeenCalledWith('/sw.js'));
    expect(result.current.needRefresh).toBe(false);

    act(() => {
      env.emitUpdateFound();
      installing.setState('installed');
    });
    expect(result.current.needRefresh).toBe(true);
  });

  it('en la primera instalación (sin controller) no muestra aviso de actualización', async () => {
    const installing = fakeWorker('installing');
    const env = installServiceWorker({ controller: false, installing });

    const { result } = renderHook(() => useServiceWorkerUpdate());
    await waitFor(() => expect(env.swContainer.register).toHaveBeenCalled());

    act(() => {
      env.emitUpdateFound();
      installing.setState('installed');
    });
    expect(result.current.needRefresh).toBe(false);
  });

  it('update() envía SKIP_WAITING una sola vez (bloquea doble clic) y registra controllerchange', async () => {
    const waiting = fakeWorker('installed');
    const env = installServiceWorker({ controller: true, waiting });

    const { result } = renderHook(() => useServiceWorkerUpdate());
    await waitFor(() => expect(result.current.needRefresh).toBe(true));

    act(() => {
      result.current.update();
      result.current.update();
    });

    expect(result.current.updating).toBe(true);
    expect(waiting.postMessage).toHaveBeenCalledTimes(1);
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(env.swContainer.addEventListener).toHaveBeenCalledWith(
      'controllerchange',
      expect.any(Function),
      { once: true },
    );
  });

  it('multi-pestaña: si el SW en espera pasa a activated o redundant, oculta el aviso', async () => {
    const waiting = fakeWorker('installed');
    installServiceWorker({ controller: true, waiting });

    const { result } = renderHook(() => useServiceWorkerUpdate());
    await waitFor(() => expect(result.current.needRefresh).toBe(true));

    act(() => waiting.setState('activated'));
    expect(result.current.needRefresh).toBe(false);
  });

  it('si register("/sw.js") falla, la app no se rompe y needRefresh queda en false', async () => {
    const env = installServiceWorker({ controller: true, rejectRegister: true });
    const { result } = renderHook(() => useServiceWorkerUpdate());
    await waitFor(() => expect(env.swContainer.register).toHaveBeenCalled());
    expect(result.current.needRefresh).toBe(false);
  });

  it('al desmontar limpia listeners y cancela actualizaciones tardías', async () => {
    const waiting = fakeWorker('installed');
    const env = installServiceWorker({ controller: true, waiting });

    const { unmount } = renderHook(() => useServiceWorkerUpdate());
    await waitFor(() => expect(env.registration.addEventListener).toHaveBeenCalled());

    unmount();
    expect(env.registration.removeEventListener).toHaveBeenCalledWith(
      'updatefound',
      expect.any(Function),
    );
  });

  it('al volver la pestaña a primer plano después del throttle pide registration.update()', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const env = installServiceWorker({ controller: true });

    renderHook(() => useServiceWorkerUpdate());
    await waitFor(() => expect(env.registration.addEventListener).toHaveBeenCalled());

    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    // Antes de cumplir el throttle no pide update.
    document.dispatchEvent(new Event('visibilitychange'));
    expect(env.registration.update).not.toHaveBeenCalled();

    vi.advanceTimersByTime(61_000);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(env.registration.update).toHaveBeenCalledTimes(1);
  });
});
