import { useAuth } from '../../app/auth/useAuth';
import { Button } from '../../core/components/Button';
import { FormError } from './FormError';
import { useSubmit } from './useSubmit';

/** CU-19: crea una cuenta demo nueva y abre el Hub; la sesión queda iniciada como en el login. */
export function DemoButton({ variant = 'secondary' }: { variant?: 'primary' | 'secondary' }) {
  const { startDemo } = useAuth();
  const { error, pending, run } = useSubmit(() => startDemo());
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant={variant}
        disabled={pending}
        aria-busy={pending}
        onClick={() => void run(new FormData())}
      >
        Probar sin registrarte
      </Button>
      <FormError message={error} />
    </div>
  );
}
