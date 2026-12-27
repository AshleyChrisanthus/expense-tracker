import React, { useId } from 'react';

export interface SelectFieldProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  hideLabel?: boolean;
  wrapperClassName?: string;
  labelClassName?: string;
}

/**
 * Shared accessible <select> primitive with required label prop (WCAG 2.2 SC 4.1.2, H44).
 */
export const SelectField: React.FC<SelectFieldProps> = ({
  label,
  hideLabel = false,
  wrapperClassName = '',
  labelClassName = '',
  className = 'apple-input text-xs',
  id,
  children,
  ...rest
}) => {
  const generatedId = useId();
  const selectId = id || generatedId;

  return (
    <div className={wrapperClassName}>
      <label
        htmlFor={selectId}
        className={
          hideLabel
            ? 'sr-only'
            : labelClassName || 'block text-xs font-medium text-[var(--text-secondary)] mb-1'
        }
      >
        {label}
      </label>
      <select id={selectId} className={className} {...rest}>
        {children}
      </select>
    </div>
  );
};
