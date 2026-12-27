import React from 'react';

interface AnalyticsLegendButtonProps {
  isHighlighted?: boolean;
  isSelected?: boolean;
  disabled?: boolean;
  onHighlight?: (active: boolean) => void;
  onClick?: () => void;
  className?: string;
  children: React.ReactNode;
  ariaLabel?: string;
}

/**
 * Native keyboard-operable legend/breakdown button for accessible charts (WCAG 2.2 SC 2.1.1, 4.1.2, 1.4.1).
 * Synchronizes visual chart highlight on both hover and keyboard focus.
 */
export const AnalyticsLegendButton: React.FC<AnalyticsLegendButtonProps> = ({
  isHighlighted = false,
  isSelected = false,
  disabled = false,
  onHighlight,
  onClick,
  className = '',
  children,
  ariaLabel,
}) => (
  <button
    type="button"
    disabled={disabled}
    aria-pressed={disabled ? undefined : isSelected}
    aria-label={ariaLabel}
    onMouseEnter={() => onHighlight?.(true)}
    onMouseLeave={() => onHighlight?.(false)}
    onFocus={() => onHighlight?.(true)}
    onBlur={() => onHighlight?.(false)}
    onClick={onClick}
    className={`w-full text-left rounded-xl border transition-all ${
      disabled ? 'opacity-75 cursor-default' : 'cursor-pointer'
    } ${
      isSelected || isHighlighted
        ? 'bg-[var(--bg-tertiary)] border-[var(--accent)] shadow-sm'
        : 'bg-[var(--bg-secondary)] border-[var(--border-light)] hover:border-[var(--text-secondary)]/40'
    } ${className}`}
  >
    {children}
  </button>
);
