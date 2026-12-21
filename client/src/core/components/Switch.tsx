import { useId } from 'react';

interface SwitchProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export function Switch({ label, description, checked, disabled, onChange }: SwitchProps) {
  const descId = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {description && (
          <p id={descId} className="text-sm text-ink-muted">
            {description}
          </p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        aria-describedby={description ? descId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="inline-flex min-h-11 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span
          aria-hidden
          className={`relative block h-7 w-12 rounded-full transition-colors ${
            checked ? 'bg-ink' : 'bg-paper-3 ring-1 ring-line'
          }`}
        >
          <span
            className={`absolute top-1 left-1 size-5 rounded-full shadow transition-transform ${
              checked ? 'translate-x-5 bg-canvas' : 'translate-x-0 bg-ink-muted'
            }`}
          />
        </span>
      </button>
    </div>
  );
}
