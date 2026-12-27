import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

export type AnnouncementPoliteness = 'polite' | 'assertive';

interface LiveAnnouncerContextValue {
  announce: (message: string, politeness?: AnnouncementPoliteness) => void;
  announcePolite: (message: string) => void;
  announceAssertive: (message: string) => void;
  announceDebounced: (
    key: string,
    message: string,
    delayMs?: number,
    politeness?: AnnouncementPoliteness
  ) => void;
}

const noop = () => {};
const fallbackContext: LiveAnnouncerContextValue = {
  announce: noop,
  announcePolite: noop,
  announceAssertive: noop,
  announceDebounced: noop,
};

const LiveAnnouncerContext = createContext<LiveAnnouncerContextValue>(fallbackContext);

export function useLiveAnnouncer(): LiveAnnouncerContextValue {
  return useContext(LiveAnnouncerContext);
}

/**
 * Root pre-mounted ARIA live region provider (WCAG 2.2 SC 4.1.3 / ARIA19 / ARIA22).
 * Uses clear-and-reinsert via requestAnimationFrame so repeated identical messages announce reliably.
 */
export const LiveAnnouncerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [politeText, setPoliteText] = useState('');
  const [assertiveText, setAssertiveText] = useState('');
  const debounceTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const rafIdsRef = useRef<{ polite: number | null; assertive: number | null }>({
    polite: null,
    assertive: null,
  });

  const pushMessage = useCallback((message: string, politeness: AnnouncementPoliteness) => {
    const trimmed = message.trim();
    if (!trimmed) return;
    const setter = politeness === 'assertive' ? setAssertiveText : setPoliteText;

    if (rafIdsRef.current[politeness] !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafIdsRef.current[politeness]!);
    }

    setter('');
    const schedule =
      typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame.bind(window)
        : (cb: () => void) => setTimeout(cb, 16) as unknown as number;

    rafIdsRef.current[politeness] = schedule(() => {
      setter(trimmed);
      rafIdsRef.current[politeness] = null;
    });
  }, []);

  const announce = useCallback(
    (message: string, politeness: AnnouncementPoliteness = 'polite') =>
      pushMessage(message, politeness),
    [pushMessage]
  );

  const announcePolite = useCallback(
    (message: string) => pushMessage(message, 'polite'),
    [pushMessage]
  );

  const announceAssertive = useCallback(
    (message: string) => pushMessage(message, 'assertive'),
    [pushMessage]
  );

  const announceDebounced = useCallback(
    (key: string, message: string, delayMs = 350, politeness: AnnouncementPoliteness = 'polite') => {
      const existing = debounceTimersRef.current.get(key);
      if (existing !== undefined) clearTimeout(existing);
      const timer = setTimeout(() => {
        debounceTimersRef.current.delete(key);
        pushMessage(message, politeness);
      }, delayMs);
      debounceTimersRef.current.set(key, timer);
    },
    [pushMessage]
  );

  useEffect(() => {
    const timers = debounceTimersRef.current;
    const rafs = rafIdsRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
      if (typeof window !== 'undefined') {
        if (rafs.polite !== null) window.cancelAnimationFrame(rafs.polite);
        if (rafs.assertive !== null) window.cancelAnimationFrame(rafs.assertive);
      }
    };
  }, []);

  const value = useMemo<LiveAnnouncerContextValue>(
    () => ({
      announce,
      announcePolite,
      announceAssertive,
      announceDebounced,
    }),
    [announce, announcePolite, announceAssertive, announceDebounced]
  );

  return (
    <LiveAnnouncerContext.Provider value={value}>
      {children}
      <div
        id="a11y-live-polite"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {politeText}
      </div>
      <div
        id="a11y-live-assertive"
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        className="sr-only"
      >
        {assertiveText}
      </div>
    </LiveAnnouncerContext.Provider>
  );
};
