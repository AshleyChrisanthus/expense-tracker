import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, FileText, RotateCcw } from 'lucide-react';
import type { PaymentMode, Transaction } from '../types/expense';
import { formatTransactionsForKeep } from '../utils/keepExport';
import { ModalDialog } from './ui/ModalDialog';
import { useLiveAnnouncer } from './ui/LiveAnnouncer';

interface KeepExportModalProps {
  isOpen: boolean;
  transactions: Transaction[];
  paymentModes: PaymentMode[];
  onClose: () => void;
  onCopied?: (count: number) => void;
}

export const KeepExportModal: React.FC<KeepExportModalProps> = ({
  isOpen,
  transactions,
  paymentModes,
  onClose,
  onCopied,
}) => {
  const generatedText = useMemo(
    () => formatTransactionsForKeep(transactions, paymentModes),
    [transactions, paymentModes]
  );

  const [previewText, setPreviewText] = useState<string>(generatedText);
  const [copied, setCopied] = useState<boolean>(false);
  const { announcePolite } = useLiveAnnouncer();

  useEffect(() => {
    if (isOpen) {
      setPreviewText(generatedText);
      setCopied(false);
    }
  }, [isOpen, generatedText]);

  if (!isOpen) return null;

  const isModified = previewText !== generatedText;
  const uniqueDayCount = new Set(transactions.map(t => t.date)).size;

  const handleCopy = async () => {
    if (!previewText) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(previewText);
      } else {
        const el = document.createElement('textarea');
        el.value = previewText;
        el.setAttribute('readonly', '');
        el.style.position = 'absolute';
        el.style.left = '-9999px';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopied(true);
      announcePolite(`Copied ${transactions.length} ${transactions.length === 1 ? 'transaction' : 'transactions'} to clipboard`);
      onCopied?.(transactions.length);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: ignore if clipboard permission denied
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Google Keep Export Preview"
      subtitle={`${transactions.length} ${transactions.length === 1 ? 'transaction' : 'transactions'} across ${uniqueDayCount} ${uniqueDayCount === 1 ? 'day' : 'days'} — edit freely before copying`}
      icon={
        <div className="w-9 h-9 rounded-xl bg-[var(--status-warning-bg)] text-[var(--status-warning-text)] flex items-center justify-center">
          <FileText className="w-4 h-4" aria-hidden="true" />
        </div>
      }
      maxWidthClass="max-w-2xl"
      closeLabel="Close Keep export preview"
      panelClassName="rounded-3xl bg-[var(--bg-secondary)]"
      bodyClassName="p-5 space-y-2.5"
      footer={
        <div className="flex items-center justify-end gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onClose}
            className="apple-btn apple-btn-secondary text-xs"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!previewText.trim()}
            onClick={handleCopy}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm disabled:opacity-40 cursor-pointer ${
              copied
                ? 'bg-[var(--success)] text-[#09090b]'
                : 'bg-[var(--accent)] text-[var(--accent-fg)] hover:opacity-90'
            }`}
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy to Clipboard
              </>
            )}
          </button>
        </div>
      }
    >
      <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
        <label htmlFor="keep-export-preview-textarea">Preview (Editable)</label>
        {isModified && (
          <button
            type="button"
            onClick={() => setPreviewText(generatedText)}
            className="flex items-center gap-1 text-[var(--accent-text,var(--accent))] hover:underline font-medium cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            Reset to generated
          </button>
        )}
      </div>
      <textarea
        id="keep-export-preview-textarea"
        value={previewText}
        onChange={e => {
          setPreviewText(e.target.value);
          if (copied) setCopied(false);
        }}
        rows={14}
        spellCheck={false}
        className="w-full rounded-2xl border border-[var(--input-border)] bg-[var(--bg-primary)] text-[var(--text-primary)] p-4 text-xs sm:text-sm font-mono leading-relaxed resize-y"
        placeholder="No transactions selected."
      />
    </ModalDialog>
  );
};
