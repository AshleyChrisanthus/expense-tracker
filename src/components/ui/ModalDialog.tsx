import React, { useId } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';

export type ModalVariant = 'glass-modal' | 'apple-card' | 'sheet';

export interface ModalDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  maxWidthClass?: string;
  variant?: ModalVariant;
  closeLabel?: string;
  headerExtra?: React.ReactNode;
  footer?: React.ReactNode;
  bodyClassName?: string;
  backdropClassName?: string;
  panelClassName?: string;
  initialFocusRef?: React.RefObject<HTMLElement>;
  closeOnBackdropClick?: boolean;
  /** When true, renders children directly inside the card (for custom form/header/footer layouts like TransactionModal). */
  rawChildren?: boolean;
  titleId?: string;
  children: React.ReactNode;
}

/**
 * Shared Accessible Dialog & Responsive Viewport-Bounded Modal Shell.
 * Covers WCAG 2.2 SC 2.1.1, 2.1.2, 2.4.3, 4.1.2, 1.4.10 Reflow (C31/C38/C34), and 1.3.4 Orientation.
 */
export const ModalDialog: React.FC<ModalDialogProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-lg',
  variant = 'glass-modal',
  closeLabel = 'Close modal',
  headerExtra,
  footer,
  bodyClassName = '',
  backdropClassName = '',
  panelClassName = '',
  initialFocusRef,
  closeOnBackdropClick = true,
  rawChildren = false,
  titleId: customTitleId,
  children,
}) => {
  const generatedId = useId();
  const titleId = customTitleId || `${generatedId}-title`;
  const panelRef = useFocusTrap<HTMLDivElement>({
    isOpen,
    onClose,
    mode: 'modal',
    initialFocusRef,
  });

  if (!isOpen) return null;

  const isSheet = variant === 'sheet';

  const defaultBackdropLayout = isSheet
    ? 'items-end sm:items-center p-0 sm:p-4 bg-black/75'
    : 'items-center p-3 sm:p-4 bg-black/60';

  const defaultPanelSurface =
    variant === 'glass-modal'
      ? 'glass-modal rounded-2xl'
      : variant === 'apple-card'
      ? 'apple-card rounded-2xl border border-[var(--border-light)]'
      : 'rounded-t-[28px] sm:rounded-2xl bg-[var(--modal-bg)] border-t sm:border border-[var(--border-light)]';

  const modalNode = (
    <div
      className={`fixed inset-0 z-50 flex justify-center backdrop-blur-sm overflow-y-auto modal-shell-backdrop animate-fade-in ${defaultBackdropLayout} ${backdropClassName}`}
      onClick={closeOnBackdropClick ? onClose : undefined}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`w-full ${maxWidthClass} max-h-[90vh] max-h-[90dvh] flex flex-col relative overflow-hidden my-auto shadow-2xl text-left modal-shell-card ${defaultPanelSurface} ${panelClassName}`}
        onClick={(e) => e.stopPropagation()}
      >
        {rawChildren ? (
          children
        ) : (
          <>
            {/* Pinned Header */}
            <div className="flex items-center justify-between gap-3 p-4 sm:p-5 border-b border-[var(--border-light)] shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                {icon && <div className="shrink-0">{icon}</div>}
                <div className="min-w-0">
                  <h2
                    id={titleId}
                    className="text-base sm:text-lg font-semibold text-[var(--text-primary)] leading-snug"
                  >
                    {title}
                  </h2>
                  {subtitle && (
                    <p className="text-xs text-[var(--text-secondary)] leading-snug">{subtitle}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={closeLabel}
                title={closeLabel}
                className="p-2 rounded-full hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {headerExtra && <div className="shrink-0">{headerExtra}</div>}

            {/* Independently Scrollable Body */}
            <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain ${bodyClassName}`}>
              {children}
            </div>

            {/* Optional Pinned Footer */}
            {footer && (
              <div className="p-4 sm:px-5 border-t border-[var(--border-light)] bg-[var(--bg-secondary)]/60 shrink-0">
                {footer}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' && document.body
    ? createPortal(modalNode, document.body)
    : modalNode;
};
