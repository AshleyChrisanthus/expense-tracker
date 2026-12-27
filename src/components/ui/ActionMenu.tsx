import React, { useEffect, useId, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';

export interface ActionMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onSelect: () => void;
}

interface ActionMenuProps {
  items: ReadonlyArray<ActionMenuItem>;
  triggerLabel?: string;
  ariaLabel?: string;
  className?: string;
}

/**
 * Keyboard-accessible header overflow menu matching movie-tv-tracker / App Directory ActionMenu.
 * Keeps desktop headers compact & overflow-free at 768px-1280px and 200% text resize.
 */
export const ActionMenu: React.FC<ActionMenuProps> = ({
  items,
  triggerLabel = 'More',
  ariaLabel = 'More workspace tools',
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();

  useEffect(() => {
    if (!isOpen) return;

    const handleOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen]);

  const handleToggle = () => {
    setIsOpen((prev) => {
      const next = !prev;
      if (next) {
        requestAnimationFrame(() => itemRefs.current[0]?.focus());
      }
      return next;
    });
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      itemRefs.current[(idx + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      itemRefs.current[(idx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      itemRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      itemRefs.current[items.length - 1]?.focus();
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-controls={isOpen ? menuId : undefined}
        onClick={handleToggle}
        className="apple-btn apple-btn-secondary text-xs sm:text-sm font-medium shrink-0"
        title={ariaLabel}
      >
        <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
        <span className="hidden lg:inline">{triggerLabel}</span>
      </button>

      {isOpen && (
        <div
          id={menuId}
          role="menu"
          aria-label={ariaLabel}
          className="glass-modal absolute right-0 mt-2 w-56 p-1.5 rounded-2xl border border-[var(--border-light)] shadow-2xl z-50 space-y-0.5"
        >
          {items.map((item, idx) => (
            <button
              key={item.id}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              role="menuitem"
              onClick={() => {
                setIsOpen(false);
                triggerRef.current?.focus();
                item.onSelect();
              }}
              onKeyDown={(e) => handleMenuKeyDown(e, idx)}
              className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] flex items-center gap-2.5 transition-colors cursor-pointer"
            >
              {item.icon && (
                <span aria-hidden="true" className="shrink-0 inline-flex items-center">
                  {item.icon}
                </span>
              )}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
