import { Eye, EyeOff } from 'lucide-react';
import { useId, useState, type InputHTMLAttributes } from 'react';

interface PasswordFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  hint?: string;
}

export function PasswordField({
  label,
  hint,
  className = '',
  id: customId,
  'aria-describedby': describedBy,
  ...input
}: PasswordFieldProps) {
  const autoId = useId();
  const id = customId ?? autoId;
  const hintId = hint ? `${id}-hint` : undefined;
  const mergedDescribedBy = [hintId, describedBy].filter(Boolean).join(' ') || undefined;
  const [visible, setVisible] = useState(false);

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative flex items-center">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          aria-describedby={mergedDescribedBy}
          className={`field w-full pr-12 placeholder:text-ink-muted ${className}`.trim()}
          {...input}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-pressed={visible}
          className="absolute right-1 grid size-11 cursor-pointer place-items-center rounded-input text-ink-muted hover:text-ink"
        >
          {visible ? <EyeOff aria-hidden size={18} /> : <Eye aria-hidden size={18} />}
        </button>
      </div>
      {hint && (
        <p id={hintId} className="text-sm text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
