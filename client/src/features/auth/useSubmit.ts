import { useRef, useState, type FormEvent } from 'react';
import { ApiRequestError } from '../../core/api/http';

export function useSubmit(action: (form: FormData) => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const lockRef = useRef(false);

  async function run(form: FormData) {
    if (lockRef.current) return;
    lockRef.current = true;
    setError(null);
    setErrorCode(null);
    setPending(true);
    try {
      await action(form);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Ocurrió un error inesperado.');
      setErrorCode(err instanceof ApiRequestError ? err.code : null);
    } finally {
      lockRef.current = false;
      setPending(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lockRef.current) return;
    void run(new FormData(event.currentTarget));
  }

  return { error, errorCode, pending, onSubmit, run };
}
