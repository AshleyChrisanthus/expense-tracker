import { useEffect, useRef } from 'react';

interface DialogStackEntry {
  id: symbol;
  containerEl: HTMLElement;
  triggerEl: HTMLElement | null;
  onClose?: () => void;
  closeOnEscape: boolean;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const APP_SHELL_ROOT_ID = 'app-shell-root';

const modalStack: DialogStackEntry[] = [];
let globalModalListenerBound = false;

function isElementVisible(el: HTMLElement): boolean {
  if (el.hasAttribute('hidden') || el.closest('[hidden]') || el.closest('[inert]')) return false;
  if (el.style && el.style.display === 'none') return false;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const cs = window.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  }
  return true;
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('tabindex') !== '-1' && isElementVisible(el)
  );
}

function setElementInert(el: HTMLElement | null, inert: boolean): void {
  if (!el) return;
  try {
    (el as HTMLElement & { inert: boolean }).inert = inert;
  } catch {
    // Fallback attribute for older engines
  }
  if (inert) {
    el.setAttribute('inert', '');
    el.setAttribute('aria-hidden', 'true');
  } else {
    el.removeAttribute('inert');
    el.removeAttribute('aria-hidden');
  }
}

function handleGlobalModalKeyDown(e: KeyboardEvent): void {
  if (modalStack.length === 0) return;
  const top = modalStack[modalStack.length - 1];

  if (e.key === 'Escape') {
    // Let nested inputs/popovers (e.g. inline edit cancel) handle Escape first
    if (e.defaultPrevented) return;
    if (top.closeOnEscape && top.onClose) {
      e.preventDefault();
      e.stopPropagation();
      top.onClose();
    }
    return;
  }

  if (e.key === 'Tab') {
    const focusable = getFocusableElements(top.containerEl);
    if (focusable.length === 0) {
      e.preventDefault();
      if (!top.containerEl.hasAttribute('tabindex')) {
        top.containerEl.setAttribute('tabindex', '-1');
      }
      top.containerEl.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement as HTMLElement | null;
    const isInside = active ? top.containerEl.contains(active) : false;

    if (e.shiftKey) {
      if (!isInside || active === first) {
        e.preventDefault();
        last.focus();
      }
    } else {
      if (!isInside || active === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }
}

function ensureGlobalListener(): void {
  if (globalModalListenerBound || typeof document === 'undefined') return;
  globalModalListenerBound = true;
  document.addEventListener('keydown', handleGlobalModalKeyDown, false);
}

export interface UseFocusTrapOptions {
  isOpen: boolean;
  onClose?: () => void;
  mode?: 'modal' | 'popover';
  initialFocusRef?: React.RefObject<HTMLElement>;
  closeOnEscape?: boolean;
  outsideClickRootRef?: React.RefObject<HTMLElement>;
}

/**
 * Shared focus management hook (WCAG 2.2 SC 2.1.1, 2.1.2, 2.4.3).
 * - mode="modal": LIFO nested dialog stack, background inertness, Tab/Shift+Tab trap,
 *   Escape dismissal, scroll lock, and trigger focus restoration.
 * - mode="popover": non-modal Escape + outside-click dismissal with trigger focus restoration.
 */
export function useFocusTrap<T extends HTMLElement = HTMLDivElement>({
  isOpen,
  onClose,
  mode = 'modal',
  initialFocusRef,
  closeOnEscape = true,
  outsideClickRootRef,
}: UseFocusTrapOptions): React.RefObject<T> {
  const containerRef = useRef<T>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const containerEl = containerRef.current;
    if (!containerEl) return;

    const capturedTrigger =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (mode === 'popover') {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && closeOnEscape && !e.defaultPrevented) {
          e.preventDefault();
          e.stopPropagation();
          onCloseRef.current?.();
        }
      };

      const handleOutsideMouseDown = (e: MouseEvent) => {
        const boundary = outsideClickRootRef?.current || containerEl;
        if (!boundary.contains(e.target as Node)) {
          onCloseRef.current?.();
        }
      };

      const rafId = window.requestAnimationFrame(() => {
        const target = initialFocusRef?.current || getFocusableElements(containerEl)[0] || containerEl;
        if (target === containerEl && !containerEl.hasAttribute('tabindex')) {
          containerEl.setAttribute('tabindex', '-1');
        }
        target?.focus();
      });

      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('mousedown', handleOutsideMouseDown);

      return () => {
        window.cancelAnimationFrame(rafId);
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('mousedown', handleOutsideMouseDown);
        if (capturedTrigger && capturedTrigger.isConnected && isElementVisible(capturedTrigger)) {
          capturedTrigger.focus();
        }
      };
    }

    // Modal mode with LIFO stacking
    ensureGlobalListener();
    const id = Symbol('modal-dialog');
    const shellRoot = document.getElementById(APP_SHELL_ROOT_ID);

    if (modalStack.length > 0) {
      const previousTop = modalStack[modalStack.length - 1];
      if (!previousTop.containerEl.contains(containerEl)) {
        setElementInert(previousTop.containerEl, true);
      }
    } else {
      if (shellRoot && !shellRoot.contains(containerEl)) {
        setElementInert(shellRoot, true);
      }
      if (document.body) {
        document.body.style.overflow = 'hidden';
      }
    }

    setElementInert(containerEl, false);
    const entry: DialogStackEntry = {
      id,
      containerEl,
      triggerEl: capturedTrigger,
      onClose: () => onCloseRef.current?.(),
      closeOnEscape,
    };
    modalStack.push(entry);

    const rafId = window.requestAnimationFrame(() => {
      if (modalStack[modalStack.length - 1]?.id !== id) return;
      const target = initialFocusRef?.current || containerEl;
      if (target === containerEl && !containerEl.hasAttribute('tabindex')) {
        containerEl.setAttribute('tabindex', '-1');
      }
      if (!containerEl.contains(document.activeElement)) {
        target?.focus();
      }
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      const idx = modalStack.findIndex((item) => item.id === id);
      if (idx === -1) return;
      const wasTop = idx === modalStack.length - 1;
      modalStack.splice(idx, 1);

      if (modalStack.length > 0) {
        setElementInert(modalStack[modalStack.length - 1].containerEl, false);
      } else {
        setElementInert(shellRoot, false);
        if (document.body) {
          document.body.style.overflow = '';
        }
      }

      if (wasTop) {
        if (capturedTrigger && capturedTrigger.isConnected && isElementVisible(capturedTrigger)) {
          capturedTrigger.focus();
        } else {
          const fallback = document.getElementById('main-content');
          fallback?.focus();
        }
      }
    };
  }, [isOpen, mode, closeOnEscape, initialFocusRef, outsideClickRootRef]);

  return containerRef;
}
