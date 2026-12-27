import React, { useEffect, useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react';
import { Transaction } from '../types/expense';
import { ModalDialog } from './ui/ModalDialog';
import { IconButton } from './ui/IconButton';

interface RepeatDateModalProps {
  isOpen: boolean;
  transaction: Transaction | null;
  todayStr: string;
  onClose: () => void;
  onConfirm: (tx: Transaction, targetDate: string, amount: number, description: string) => void;
}

/** Shifts a YYYY-MM-DD date string by `deltaDays` using UTC to avoid DST drift. */
function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export const RepeatDateModal: React.FC<RepeatDateModalProps> = ({
  isOpen,
  transaction,
  todayStr,
  onClose,
  onConfirm
}) => {
  const yesterdayStr = shiftDateStr(todayStr, -1);
  const twoDaysAgoStr = shiftDateStr(todayStr, -2);

  const [selectedDate, setSelectedDate] = useState<string>(yesterdayStr);
  const [amountInput, setAmountInput] = useState<string>('');
  const [descriptionInput, setDescriptionInput] = useState<string>('');

  useEffect(() => {
    if (isOpen && transaction) {
      setSelectedDate(shiftDateStr(todayStr, -1));
      setAmountInput(transaction.amount.toFixed(2));
      setDescriptionInput(transaction.description);
    }
  }, [isOpen, transaction, todayStr]);

  if (!isOpen || !transaction) return null;

  const quickDates = [
    { label: '2 days ago', value: twoDaysAgoStr },
    { label: 'Yesterday', value: yesterdayStr },
    { label: 'Today', value: todayStr }
  ];

  const parsedAmount = parseFloat(amountInput);
  const isAmountValid = amountInput.trim() !== '' && Number.isFinite(parsedAmount) && parsedAmount >= 0;
  const trimmedDescription = descriptionInput.trim();
  const isFormValid = Boolean(selectedDate) && isAmountValid && trimmedDescription.length > 0;

  const handleStepDate = (deltaDays: number) => {
    const base = selectedDate || todayStr;
    setSelectedDate(shiftDateStr(base, deltaDays));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid) return;
    onConfirm(transaction, selectedDate, parsedAmount, trimmedDescription);
    onClose();
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Repeat on Date"
      subtitle="Choose the date to log this transaction"
      titleId="repeat-date-modal-title"
      variant="apple-card"
      maxWidthClass="max-w-md"
      closeLabel="Close modal"
      icon={
        <div className="p-2 rounded-xl bg-[var(--status-accent-bg)] text-[var(--status-accent-text)]">
          <CalendarPlus className="w-5 h-5" aria-hidden="true" />
        </div>
      }
      bodyClassName="p-4 sm:p-5"
      footer={
        <div className="flex items-center justify-end gap-2 flex-wrap">
          <button
            type="button"
            onClick={onClose}
            className="apple-btn apple-btn-secondary text-xs"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="repeat-date-modal-form"
            disabled={!isFormValid}
            className="apple-btn apple-btn-primary text-xs font-semibold disabled:opacity-50"
          >
            Repeat for {selectedDate || '...'}
          </button>
        </div>
      }
    >
      <form id="repeat-date-modal-form" onSubmit={handleSubmit} className="space-y-4">
        {/* Transaction Preview */}
        <div className="p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)] flex items-center justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <div className="text-sm font-medium text-[var(--text-primary)] break-words">
              {transaction.description}
            </div>
            <div className="text-xs text-[var(--text-secondary)]">
              {transaction.category} &middot; Originally {transaction.date}
            </div>
          </div>
          <div className="text-sm font-semibold text-[var(--text-primary)] font-mono shrink-0">
            ${transaction.amount.toFixed(2)}
          </div>
        </div>

        {/* Quick-Pick Date Pills */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-[var(--text-secondary)] block">
            Quick Select
          </span>
          <div className="grid grid-cols-3 gap-2">
            {quickDates.map((item) => {
              const isActive = selectedDate === item.value;
              return (
                <button
                  key={item.label}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setSelectedDate(item.value)}
                  className={`px-2.5 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[var(--status-accent-bg)] border-[var(--status-accent-border)] text-[var(--status-accent-text)] font-semibold'
                      : 'bg-[var(--bg-secondary)] border-[var(--border-light)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Description Input */}
        <div className="space-y-1.5">
          <label
            htmlFor="repeat-target-description"
            className="text-xs font-medium text-[var(--text-secondary)] block"
          >
            Description
          </label>
          <input
            id="repeat-target-description"
            type="text"
            value={descriptionInput}
            onChange={(e) => setDescriptionInput(e.target.value)}
            required
            className="apple-input text-sm"
          />
        </div>

        {/* Target Date Input */}
        <div className="space-y-1.5">
          <label
            htmlFor="repeat-target-date"
            className="text-xs font-medium text-[var(--text-secondary)] block"
          >
            Target Date
          </label>
          <div className="flex items-center gap-2">
            <IconButton
              ariaLabel="Previous day"
              onClick={() => handleStepDate(-1)}
              className="p-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--input-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
              icon={<ChevronLeft className="w-4 h-4" />}
            />
            <input
              id="repeat-target-date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              required
              className="apple-input flex-1 min-w-0 text-sm"
            />
            <IconButton
              ariaLabel="Next day"
              onClick={() => handleStepDate(1)}
              className="p-2.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--input-border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer shrink-0"
              icon={<ChevronRight className="w-4 h-4" />}
            />
          </div>
        </div>

        {/* Amount Input */}
        <div className="space-y-1.5">
          <label
            htmlFor="repeat-target-amount"
            className="text-xs font-medium text-[var(--text-secondary)] block"
          >
            Amount
          </label>
          <div className="flex items-center gap-2 rounded-xl bg-[var(--input-bg)] border border-[var(--input-border)] px-3 focus-ring-within">
            <span className="text-sm text-[var(--text-secondary)] select-none" aria-hidden="true">
              $
            </span>
            <input
              id="repeat-target-amount"
              type="number"
              step="0.01"
              min="0"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              required
              className="w-full py-2.5 bg-transparent text-sm text-[var(--text-primary)]"
            />
          </div>
        </div>
      </form>
    </ModalDialog>
  );
};
