import React from 'react';

export interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  labelledBy?: string;
  checkedClassName?: string;
  uncheckedClassName?: string;
  className?: string;
  disabled?: boolean;
  id?: string;
}

/**
 * Accessible native switch control with forced-colors support (WCAG 2.2 SC 4.1.2, 1.4.11).
 */
export const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  label,
  labelledBy,
  checkedClassName = 'bg-[var(--accent)]',
  uncheckedClassName = 'bg-[var(--border)]',
  className = '',
  disabled = false,
  id,
}) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={labelledBy ? undefined : label}
    aria-labelledby={labelledBy}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out disabled:opacity-50 disabled:cursor-not-allowed ${
      checked ? checkedClassName : uncheckedClassName
    } ${className}`}
  >
    <span
      data-switch-thumb=""
      aria-hidden="true"
      className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ease-in-out ${
        checked ? 'translate-x-4' : 'translate-x-0'
      }`}
    />
  </button>
);
