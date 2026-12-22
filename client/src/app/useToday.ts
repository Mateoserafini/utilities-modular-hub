import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { addDays, todayInTimeZone, zonedDateTimeToUtc } from '@hub/shared';
import { useMe } from '../features/profile/useMe';
import { useAuth } from './auth/useAuth';

function msUntilNextDay(timeZone: string): number {
  const tomorrow = addDays(todayInTimeZone(timeZone), 1);
  const midnight = zonedDateTimeToUtc(tomorrow, '00:00', timeZone).getTime();
  return Math.max(1000, midnight - Date.now());
}

/** "Hoy" en la zona del usuario: cambia solo a la medianoche y al volver a ver la pestaña. */
export function useToday(): string {
  const { state } = useAuth();
  const { data: me } = useMe();
  const timeZone = (me?.user ?? state.user!).timezone;
  const subscribe = useCallback(
    (onChange: () => void) => {
      let timer: ReturnType<typeof setTimeout>;
      const schedule = () => {
        timer = setTimeout(() => {
          onChange();
          schedule();
        }, msUntilNextDay(timeZone));
      };
      schedule();
      document.addEventListener('visibilitychange', onChange);
      return () => {
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', onChange);
      };
    },
    [timeZone],
  );
  return useSyncExternalStore(subscribe, () => todayInTimeZone(timeZone));
}

/** Al cambiar el día se vuelve a pedir lo que el server calcula contra "hoy". Se monta una vez. */
export function useRefreshOnNewDay(): void {
  const client = useQueryClient();
  const today = useToday();
  const previous = useRef(today);
  useEffect(() => {
    if (previous.current === today) return;
    previous.current = today;
    for (const key of ['habits', 'reminders', 'expenses']) {
      void client.invalidateQueries({ queryKey: [key] });
    }
  }, [today, client]);
}

const MINUTE_MS = 60_000;

function subscribeClock(onChange: () => void) {
  const timer = setInterval(onChange, 5_000);
  document.addEventListener('visibilitychange', onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onChange);
  };
}

/** El instante actual truncado al minuto: cambia solo, y al volver a ver la pestaña. */
export function useNowMinute(): number {
  return useSyncExternalStore(subscribeClock, () => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS);
}
