import { useQueryClient } from '@tanstack/react-query';
import { flushSync } from 'react-dom';
import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { LoginInput, PublicUser, RegisterInput } from '@hub/shared';
import * as authApi from '../../features/auth/api';
import { deleteSubscription } from '../../features/profile/notifications/api';
import {
  onEmailNotVerified,
  onSessionExpired,
  refreshSession,
  setAccessToken,
} from '../../core/api/http';

type AuthState =
  | { status: 'loading'; user: null }
  | { status: 'anonymous'; user: null }
  | { status: 'authenticated'; user: PublicUser };

export interface AuthContextValue {
  state: AuthState;
  login: (input: LoginInput) => Promise<void>;
  register: (input: Omit<RegisterInput, 'timezone'>) => Promise<void>;
  loginWithGoogle: (idToken: string) => Promise<void>;
  startDemo: () => Promise<void>;
  logout: () => Promise<void>;
  clearLocalSession: () => void;
  updateUser: (user: PublicUser) => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

function browserTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

async function unsubscribeLocalPush(): Promise<void> {
  try {
    if (
      typeof navigator === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !navigator.serviceWorker ||
      typeof navigator.serviceWorker.getRegistration !== 'function'
    ) {
      return;
    }
    const registration = await Promise.race([
      navigator.serviceWorker.getRegistration(),
      new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 1000)),
    ]);
    const sub = await registration?.pushManager?.getSubscription?.();
    if (!sub) return;
    await Promise.race([
      Promise.allSettled([deleteSubscription(sub.endpoint), sub.unsubscribe()]),
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]);
  } catch {
    // Best-effort: cerrar sesión nunca se bloquea si falla Web Push o no hay red.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null });
  const queryClient = useQueryClient();

  const start = useCallback(
    (session: authApi.SessionData) => {
      void queryClient.cancelQueries();
      queryClient.clear();
      setAccessToken(session.accessToken);
      setState({ status: 'authenticated', user: session.user });
    },
    [queryClient],
  );

  const clearLocalSession = useCallback(() => {
    setAccessToken(null);
    void queryClient.cancelQueries();
    queryClient.clear();
    flushSync(() => setState({ status: 'anonymous', user: null }));
  }, [queryClient]);

  useEffect(() => {
    let active = true;
    void refreshSession().then((session) => {
      if (!active) return;
      setState(
        session
          ? { status: 'authenticated', user: session.user }
          : { status: 'anonymous', user: null },
      );
    });
    const off = onSessionExpired(() => {
      void queryClient.cancelQueries();
      queryClient.clear();
      setState({ status: 'anonymous', user: null });
    });
    // El servidor es la fuente de verdad: si dice que falta verificar, se muestra "Revisá tu correo".
    const offNotVerified = onEmailNotVerified(() =>
      setState((prev) =>
        prev.status === 'authenticated' && prev.user.emailVerified
          ? { status: 'authenticated', user: { ...prev.user, emailVerified: false } }
          : prev,
      ),
    );
    return () => {
      active = false;
      off();
      offNotVerified();
    };
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      login: async (input) => start(await authApi.login(input)),
      register: async (input) => {
        const timezone = browserTimeZone();
        start(await authApi.register({ ...input, ...(timezone ? { timezone } : {}) }));
      },
      loginWithGoogle: async (idToken) => {
        const timezone = browserTimeZone();
        start(await authApi.loginWithGoogle({ idToken, ...(timezone ? { timezone } : {}) }));
      },
      startDemo: async () => {
        const timezone = browserTimeZone();
        start(await authApi.startDemo(timezone ? { timezone } : {}));
      },
      logout: async () => {
        await unsubscribeLocalPush();
        try {
          await authApi.logout();
        } catch {
          // Si el servidor falla, la sesión local se cierra igual: el usuario pidió salir.
        } finally {
          clearLocalSession();
        }
      },
      clearLocalSession,
      updateUser: (user) => setState({ status: 'authenticated', user }),
    }),
    [state, start, clearLocalSession],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}
