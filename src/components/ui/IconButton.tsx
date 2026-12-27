import React from 'react';

export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  ariaLabel: string;
  icon: React.ReactNode;
}

/**
 * Accessible icon-only button primitive requiring an explicit ariaLabel (WCAG 2.2 SC 4.1.2, ARIA14).
 */
export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ ariaLabel, icon, title, type = 'button', className = '', ...rest }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-label={ariaLabel}
      title={title ?? ariaLabel}
      className={className}
      {...rest}
    >
      <span aria-hidden="true" className="inline-flex items-center justify-center">
        {icon}
      </span>
    </button>
  )
);

IconButton.displayName = 'IconButton';
