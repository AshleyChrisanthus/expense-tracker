import React, { useId } from 'react';

export function getFieldErrorProps(
  hasError: boolean,
  errorId?: string
): { 'aria-invalid'?: true; 'aria-describedby'?: string } {
  if (!hasError) return {};
  return {
    'aria-invalid': true,
    ...(errorId ? { 'aria-describedby': errorId } : {}),
  };
}

interface FormFieldProps {
  label: string;
  hideLabel?: boolean;
  htmlFor?: string;
  className?: string;
  labelClassName?: string;
  children: React.ReactElement | ((id: string) => React.ReactNode);
}

/**
 * Shared accessible form field primitive (WCAG 2.2 SC 1.3.1, 3.3.2, H44).
 * Generates a unique React useId and associates <label htmlFor> with its control.
 */
export const FormField: React.FC<FormFieldProps> = ({
  label,
  hideLabel = false,
  htmlFor,
  className = '',
  labelClassName = '',
  children,
}) => {
  const generatedId = useId();
  const fieldId = htmlFor || generatedId;

  const content =
    typeof children === 'function'
      ? children(fieldId)
      : React.isValidElement<{ id?: string }>(children)
      ? React.cloneElement(children, { id: children.props.id || fieldId })
      : children;

  return (
    <div className={className}>
      <label
        htmlFor={fieldId}
        className={
          hideLabel
            ? 'sr-only'
            : labelClassName || 'block text-xs font-medium text-[var(--text-secondary)] mb-1'
        }
      >
        {label}
      </label>
      {content}
    </div>
  );
};
