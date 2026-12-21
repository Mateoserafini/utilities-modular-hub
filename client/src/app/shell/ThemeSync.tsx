import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import type { Me } from '@hub/shared';
import { fetchMe } from '../../features/profile/api';
import { ME_KEY } from '../../features/profile/useMe';
import { useAuth } from '../auth/useAuth';

export const THEME_COLORS = {
  light: '#f6f2e4',
  dark: '#13161e',
} as const;

export function applyTheme(theme: 'light' | 'dark'): void {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = THEME_COLORS[theme];
}

export function ThemeSync() {
  const { state } = useAuth();
  // Lee la caché de ['me'] sin disparar pedidos propios (evita llamadas en rutas públicas/auth).
  const { data } = useQuery<Me>({ queryKey: ME_KEY, queryFn: fetchMe, enabled: false });
  const theme = data?.user.theme ?? state.user?.theme ?? 'light';
  useEffect(() => {
    // Mientras la sesión está cargando, no pisamos el tema actual para evitar FOUC.
    if (state.status === 'loading') return;
    applyTheme(theme);
  }, [theme, state.status]);
  return null;
}
