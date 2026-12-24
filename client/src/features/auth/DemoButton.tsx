import { useAuth } from '../../app/auth/useAuth';
import { Button } from '../../core/components/Button';
import { FormError } from './FormError';
import { useSubmit } from './useSubmit';

/**
 * CU-19: crea una cuenta demo nueva y abre el Hub; la sesión queda iniciada como en el login.
 * Con `className` (la landing, donde es la acción principal) se ve como diga; sin él, secundario.
 */
export function DemoButton({ className }: { className?: string }) {
  const { startDemo } = useAuth();
  const { error, pending, run } = useSubmit(() => startDemo());
  const props = {
    type: 'button',
    disabled: pending,
    'aria-busy': pending,
    onClick: () => void run(new FormData()),
    children: 'Probar sin registrarte',
  } as const;
  return (
    <div className="flex flex-col gap-2">
      {className ? (
        <button
          {...props}
          className={`inline-flex cursor-pointer items-center justify-center font-semibold disabled:cursor-not-allowed disabled:opacity-55 ${className}`}
        />
      ) : (
        <Button {...props} variant="secondary" />
      )}
      <FormError message={error} />
    </div>
  );
}
