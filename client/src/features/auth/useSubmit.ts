import { useState, type FormEvent } from 'react';
import { ApiRequestError } from '../../core/api/http';

export function useSubmit(action: (form: FormData) => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function run(form: FormData) {
    setError(null);
    setErrorCode(null);
    setPending(true);
    try {
      await action(form);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Ocurrió un error inesperado.');
      setErrorCode(err instanceof ApiRequestError ? err.code : null);
    } finally {
      setPending(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(new FormData(event.currentTarget));
  }

  return { error, errorCode, pending, onSubmit, run };
}
