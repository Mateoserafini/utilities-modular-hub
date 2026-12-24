import { useQuery } from '@tanstack/react-query';
import { useContext } from 'react';
import { Link } from 'react-router';
import {
  addDays,
  isoDateSchema,
  localDateTimeInTimeZone,
  reminderAlertMayBeMissed,
  upcomingReminderAlert,
  type Recurrence,
} from '@hub/shared';
import { AuthContext } from '../../app/auth/AuthProvider';
import { useNowMinute } from '../../app/useToday';
import { fetchNotificationPreferences, PREFERENCES_KEY } from '../profile/notifications/api';
import { useDevices } from '../profile/notifications/device-status';
import { useMe } from '../profile/useMe';
import { absoluteDate } from './labels';

interface Props {
  date: string;
  time: string;
  recurrence: Recurrence;
  weekdays: number[];
  notifyBeforeMinutes: number;
  doneAt?: string | null | undefined;
  completions?: string[] | undefined;
}

/** "hoy a las 16:45", "mañana a las 09:00" o con la fecha completa. */
function whenText(at: Date, timeZone: string, now: Date): string {
  const today = localDateTimeInTimeZone(timeZone, now).date;
  const { date, time } = localDateTimeInTimeZone(timeZone, at);
  const day =
    date === today ? 'hoy' : date === addDays(today, 1) ? 'mañana' : `el ${absoluteDate(date)}`;
  return `${day} a las ${time}`;
}

function ProfileLink() {
  return (
    <Link to="/profile" className="font-semibold text-link underline">
      Perfil
    </Link>
  );
}

function Preview({
  date,
  time,
  recurrence,
  weekdays,
  notifyBeforeMinutes,
  doneAt,
  completions,
  fallbackTimeZone,
}: Props & { fallbackTimeZone: string }) {
  const { data: me } = useMe();
  const timeZone = me?.user.timezone ?? fallbackTimeZone;
  const now = new Date(useNowMinute());
  const devices = useDevices();
  const prefs = useQuery({
    queryKey: PREFERENCES_KEY,
    queryFn: fetchNotificationPreferences,
    retry: false,
    networkMode: 'always',
  });

  const recurring = recurrence !== 'none';
  // Mientras se tipea la fecha el campo puede traer años a medio escribir.
  if (!isoDateSchema.safeParse(date).success || (!recurring && doneAt)) return null;
  const { at, passed } = upcomingReminderAlert(
    {
      date,
      time,
      recurrence,
      weekdays,
      notifyBeforeMinutes,
      ...(completions ? { completions } : {}),
    },
    timeZone,
    now,
  );
  if (!at && !passed) return null;

  const off = prefs.data && !(prefs.data.enabled && prefs.data.remindersEnabled);
  const noDevices = devices.data?.length === 0;
  const reachable = at && !off && !noDevices;
  const mayMiss = reachable && reminderAlertMayBeMissed(at, now);
  let next: string | null = null;
  if (reachable && !mayMiss) {
    const when = at <= now ? 'en los próximos minutos' : whenText(at, timeZone, now);
    if (prefs.data && devices.data) {
      const count = devices.data.length;
      const where = `en ${count} ${count === 1 ? 'dispositivo' : 'dispositivos'}`;
      next = `${passed ? 'El próximo:' : 'Te avisamos'} ${when}, ${where}.`;
    } else if (prefs.isError || devices.isError) {
      next = `El aviso sale ${when}; no pudimos comprobar si te va a llegar.`;
    }
  }

  return (
    <div aria-live="polite" className="flex flex-col gap-1 text-sm text-ink-muted">
      {passed && (
        <p className="text-danger">
          {recurring
            ? 'El de hoy ya pasó; te avisamos desde el próximo.'
            : 'Ese momento ya pasó: no te va a llegar. Elegí otro aviso.'}
        </p>
      )}
      {next && <p className="tabular-nums">{next}</p>}
      {mayMiss && (
        <p className="text-danger">
          Ese momento pasó hace rato: puede que no te llegue. Elegí otro aviso u otra hora.
        </p>
      )}
      {off && (
        <p className="text-danger">
          Tenés apagados los avisos de recordatorios: no te va a llegar. Prendelos en{' '}
          <ProfileLink />.
        </p>
      )}
      {noDevices && (
        <p className="text-danger">
          Ningún dispositivo de tu cuenta tiene los avisos activados: no te va a llegar. Activalos en{' '}
          <ProfileLink />.
        </p>
      )}
    </div>
  );
}

/** Cuándo y dónde va a llegar el aviso (CU-16). Informa; nunca impide guardar. */
export function AlertPreview(props: Props) {
  const auth = useContext(AuthContext);
  // Sin sesión no hay cuenta sobre la que informar.
  if (auth?.state.status !== 'authenticated') return null;
  return <Preview {...props} fallbackTimeZone={auth.state.user.timezone} />;
}
