import { useEffect } from 'react';
import { useMe } from '../../features/profile/useMe';
import { useAuth } from '../auth/useAuth';

export function ThemeSync() {
  const { state } = useAuth();
  const { data } = useMe();
  const theme = data?.user.theme ?? state.user?.theme ?? 'light';
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    return () => {
      document.documentElement.dataset.theme = 'light';
    };
  }, [theme]);
  return null;
}
