import React from 'react';
import { Check } from 'lucide-react';

export interface NamedColorOption {
  hex: string;
  name: string;
}

export const BANNER_COLOR_OPTIONS: ReadonlyArray<NamedColorOption> = [
  { hex: '#8b5cf6', name: 'Violet' },
  { hex: '#0ea5e9', name: 'Sky blue' },
  { hex: '#f59e0b', name: 'Amber' },
  { hex: '#10b981', name: 'Emerald' },
  { hex: '#ec4899', name: 'Pink' },
  { hex: '#f43f5e', name: 'Rose' },
  { hex: '#06b6d4', name: 'Cyan' },
  { hex: '#a855f7', name: 'Purple' },
  { hex: '#3b82f6', name: 'Blue' },
  { hex: '#64748b', name: 'Slate' },
];

export const PAYMENT_MODE_COLOR_OPTIONS: ReadonlyArray<NamedColorOption> = [
  { hex: '#0a84ff', name: 'Blue' },
  { hex: '#8b5cf6', name: 'Violet' },
  { hex: '#10b981', name: 'Emerald' },
  { hex: '#f59e0b', name: 'Amber' },
  { hex: '#ec4899', name: 'Pink' },
  { hex: '#06b6d4', name: 'Cyan' },
  { hex: '#f43f5e', name: 'Rose' },
  { hex: '#64748b', name: 'Slate' },
];

export const ACCENT_COLOR_OPTIONS: ReadonlyArray<NamedColorOption> = [
  { hex: '#0a84ff', name: 'Apple Blue' },
  { hex: '#10b981', name: 'Emerald' },
  { hex: '#f59e0b', name: 'Amber' },
  { hex: '#ec4899', name: 'Pink' },
  { hex: '#8b5cf6', name: 'Violet' },
  { hex: '#06b6d4', name: 'Cyan' },
  { hex: '#f43f5e', name: 'Rose' },
];

interface ColorDotProps {
  color: string;
  className?: string;
}

/** Read-only color preview dot preserving hue in forced-colors mode. */
export const ColorDot: React.FC<ColorDotProps> = ({ color, className = 'w-2.5 h-2.5' }) => (
  <span
    aria-hidden="true"
    className={`fc-swatch inline-block rounded-full border border-black/15 shrink-0 ${className}`}
    style={{ backgroundColor: color }}
  />
);

interface ColorSwatchPickerProps {
  colors: ReadonlyArray<NamedColorOption>;
  selectedHex: string;
  onSelect: (hex: string) => void;
  sizeClassName?: string;
  labelPrefix?: string;
}

/**
 * Accessible color swatch picker with human-readable names, aria-pressed,
 * non-color checkmark cue, and scoped forced-color-adjust (WCAG 2.2 SC 1.4.1, 1.4.11, G14).
 */
export const ColorSwatchPicker: React.FC<ColorSwatchPickerProps> = ({
  colors,
  selectedHex,
  onSelect,
  sizeClassName = 'w-7 h-7',
  labelPrefix = 'Color',
}) => (
  <div className="flex items-center gap-2 flex-wrap" role="group" aria-label={labelPrefix}>
    {colors.map(({ hex, name }) => {
      const isSelected = selectedHex.toLowerCase() === hex.toLowerCase();
      return (
        <button
          key={hex}
          type="button"
          onClick={() => onSelect(hex)}
          aria-label={`${name} (${hex})`}
          aria-pressed={isSelected}
          title={`${name} (${hex})`}
          className={`fc-swatch ${sizeClassName} rounded-full flex items-center justify-center transition-transform cursor-pointer border border-black/20 ${
            isSelected
              ? 'scale-110 ring-2 ring-[var(--focus-ring)] ring-offset-2 ring-offset-[var(--bg-secondary)]'
              : 'hover:scale-105'
          }`}
          style={{ backgroundColor: hex }}
        >
          {isSelected && (
            <Check
              className="w-3.5 h-3.5 text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.85)]"
              aria-hidden="true"
            />
          )}
        </button>
      );
    })}
  </div>
);
