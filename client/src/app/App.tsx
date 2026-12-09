import { useEffect, useState } from 'react';
import { healthResponseSchema } from '@hub/shared';

type ApiStatus = 'checking' | 'ok' | 'degraded' | 'unreachable';

async function fetchApiStatus(): Promise<ApiStatus> {
  try {
    const res = await fetch('/api/v1/health');
    const parsed = healthResponseSchema.safeParse(await res.json());
    return parsed.success ? parsed.data.data.status : 'unreachable';
  } catch {
    return 'unreachable';
  }
}

export function App() {
  const [status, setStatus] = useState<ApiStatus>('checking');

  useEffect(() => {
    let active = true;
    void fetchApiStatus().then((next) => {
      if (active) setStatus(next);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-3 px-4">
      <h1 className="text-3xl font-semibold tracking-tight">Utilities Hub</h1>
      <p data-testid="api-status" className="text-sm text-neutral-600">
        API: {status}
      </p>
    </main>
  );
}
