import React, { useId } from 'react';

interface FileUploadButtonProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Keyboard-accessible file input primitive (WCAG 2.2 SC 2.1.1, G202).
 * Uses sr-only instead of display:none (hidden) so Tab reaches the native file input
 * and focus-ring-within highlights the wrapping label.
 */
export const FileUploadButton: React.FC<FileUploadButtonProps> = ({
  label,
  children,
  className = '',
  id,
  ...rest
}) => {
  const generatedId = useId();
  const inputId = id || generatedId;

  return (
    <label
      htmlFor={inputId}
      className={`focus-ring-within cursor-pointer ${className}`}
    >
      <input
        id={inputId}
        type="file"
        aria-label={label}
        className="sr-only"
        {...rest}
      />
      {children}
    </label>
  );
};
