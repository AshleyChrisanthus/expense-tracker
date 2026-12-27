import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import { useLiveAnnouncer } from './LiveAnnouncer';

export type StatusBannerVariant = 'info' | 'success' | 'warning' | 'error';

interface StatusBannerProps {
  variant?: StatusBannerVariant;
  message: React.ReactNode;
  announcementText?: string;
  id?: string;
  announce?: boolean;
  className?: string;
  onDismiss?: () => void;
}

const VARIANT_CLASSES: Record<StatusBannerVariant, string> = {
  info: 'bg-[var(--status-info-bg)] border-[var(--status-info-border)] text-[var(--status-info-text)]',
  success: 'bg-[var(--status-income-bg)] border-[var(--status-income-border)] text-[var(--status-income-text)]',
  warning: 'bg-[var(--status-warning-bg)] border-[var(--status-warning-border)] text-[var(--status-warning-text)]',
  error: 'bg-[var(--status-expense-bg)] border-[var(--status-expense-border)] text-[var(--status-expense-text)]',
};

const VARIANT_ICONS: Record<StatusBannerVariant, React.ComponentType<{ className?: string }>> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
};

/**
 * Shared inline feedback banner. Routes announcements through LiveAnnouncerProvider
 * without adding duplicate role="alert" / aria-live on its own root (prevents double speech).
 */
export const StatusBanner: React.FC<StatusBannerProps> = ({
  variant = 'info',
  message,
  announcementText,
  id,
  announce = true,
  className = '',
  onDismiss,
}) => {
  const { announcePolite, announceAssertive } = useLiveAnnouncer();
  const textToSpeak = announcementText ?? (typeof message === 'string' ? message : '');

  useEffect(() => {
    if (!announce || !textToSpeak) return;
    if (variant === 'error') {
      announceAssertive(textToSpeak);
    } else {
      announcePolite(textToSpeak);
    }
  }, [announce, textToSpeak, variant, announcePolite, announceAssertive]);

  const Icon = VARIANT_ICONS[variant];

  return (
    <div
      id={id}
      className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${VARIANT_CLASSES[variant]} ${className}`}
    >
      <Icon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1 min-w-0 leading-snug">{message}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="p-0.5 rounded-lg hover:bg-black/10 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
