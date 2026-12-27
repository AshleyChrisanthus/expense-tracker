import React, { useRef } from 'react';

export interface TabOption<T extends string> {
  id: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  activeClassName?: string;
  inactiveClassName?: string;
}

interface TabGroupProps<T extends string> {
  tabs: ReadonlyArray<TabOption<T>>;
  activeTab: T;
  onSelect: (id: T) => void;
  ariaLabel: string;
  idPrefix: string;
  className?: string;
}

/**
 * Accessible tablist with roving tabindex and Arrow/Home/End navigation (WCAG 2.2 SC 4.1.2, G108).
 */
export function TabGroup<T extends string>({
  tabs,
  activeTab,
  onSelect,
  ariaLabel,
  idPrefix,
  className = 'flex items-center gap-2 flex-wrap',
}: TabGroupProps<T>) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = tabs.length;
    if (count === 0) return;

    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % count;
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + count) % count;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = count - 1;

    if (nextIndex !== null) {
      e.preventDefault();
      const targetTab = tabs[nextIndex];
      onSelect(targetTab.id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div role="tablist" aria-label={ariaLabel} className={className}>
      {tabs.map((tab, idx) => {
        const isActive = tab.id === activeTab;
        const activeCls =
          tab.activeClassName ||
          'bg-[var(--accent-bg)] text-[var(--accent-text,var(--accent))] border border-[var(--accent)]/40 shadow-sm';
        const inactiveCls =
          tab.inactiveClassName ||
          'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] border border-transparent';

        return (
          <button
            key={tab.id}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            id={`${idPrefix}-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls={`${idPrefix}-panel-${tab.id}`}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
              isActive ? activeCls : inactiveCls
            }`}
          >
            {tab.icon && (
              <span aria-hidden="true" className="inline-flex items-center shrink-0">
                {tab.icon}
              </span>
            )}
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}
