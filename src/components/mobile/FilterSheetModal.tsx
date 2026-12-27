import React from 'react';
import { SlidersHorizontal, RotateCcw, Check } from 'lucide-react';
import type { PaymentMode } from '../../types/expense';
import { ModalDialog } from '../ui/ModalDialog';
import { SelectField } from '../ui/SelectField';
import { ColorDot } from '../ui/ColorSwatchPicker';

interface FilterSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  availableMonths: string[];
  categories: string[];
  paymentModes: PaymentMode[];
  selectedMonthFilter: string;
  onSelectMonth: (month: string) => void;
  selectedCategoryFilter: string;
  onSelectCategory: (category: string) => void;
  selectedTypeFilter: string;
  onSelectType: (type: string) => void;
  selectedModeFilter: string;
  onSelectMode: (modeId: string) => void;
  onResetFilters: () => void;
}

export const FilterSheetModal: React.FC<FilterSheetModalProps> = ({
  isOpen,
  onClose,
  availableMonths,
  categories,
  paymentModes,
  selectedMonthFilter,
  onSelectMonth,
  selectedCategoryFilter,
  onSelectCategory,
  selectedTypeFilter,
  onSelectType,
  selectedModeFilter,
  onSelectMode,
  onResetFilters
}) => {
  if (!isOpen) return null;

  const hasActiveFilters =
    selectedMonthFilter !== 'all' ||
    selectedCategoryFilter !== 'all' ||
    selectedTypeFilter !== 'all' ||
    selectedModeFilter !== 'all';

  const typeOptions = [
    { id: 'all', label: 'All Types' },
    { id: 'expense', label: 'Expenses Only' },
    { id: 'transfer', label: 'Transfers Only' },
    { id: 'income', label: 'Income Only' },
    { id: 'recurring', label: 'Recurring Only' }
  ];

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Filter Transactions"
      variant="sheet"
      maxWidthClass="sm:max-w-md"
      closeLabel="Close filter drawer"
      icon={
        <div className="p-1.5 rounded-lg bg-[var(--accent-bg)] text-[var(--accent-text,var(--accent))]">
          <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
        </div>
      }
      bodyClassName="p-5 space-y-4"
      footer={
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onResetFilters}
            disabled={!hasActiveFilters}
            className={`apple-btn apple-btn-secondary text-xs flex items-center gap-1.5 ${
              !hasActiveFilters ? 'opacity-40 cursor-not-allowed' : 'text-[var(--status-expense-text)]'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="apple-btn apple-btn-primary text-xs flex items-center gap-1.5 flex-1 justify-center"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Apply Filters</span>
          </button>
        </div>
      }
    >
      {/* Sheet Grab Handle on mobile */}
      <div className="w-12 h-1.5 rounded-full bg-[var(--text-tertiary)]/40 mx-auto -mt-1 sm:hidden" aria-hidden="true" />

      {/* 1. Transaction Type */}
      <div>
        <span className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-2">
          Transaction Type
        </span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Transaction Type">
          {typeOptions.map((opt) => {
            const isSelected = selectedTypeFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-filter-pill="true"
                aria-pressed={isSelected}
                onClick={() => onSelectType(opt.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm font-semibold'
                    : 'bg-[var(--bg-secondary)] border border-[var(--border-light)] text-[var(--text-secondary)] hover:border-[var(--text-secondary)]/30'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Payment Account */}
      <div>
        <span className="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-2">
          Payment Account
        </span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Payment Account">
          <button
            type="button"
            data-filter-pill="true"
            aria-pressed={selectedModeFilter === 'all'}
            onClick={() => onSelectMode('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
              selectedModeFilter === 'all'
                ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-sm font-semibold'
                : 'bg-[var(--bg-secondary)] border border-[var(--border-light)] text-[var(--text-secondary)] hover:border-[var(--text-secondary)]/30'
            }`}
          >
            All Accounts
          </button>
          {paymentModes.map((mode) => {
            const isSelected = selectedModeFilter === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                data-filter-pill="true"
                aria-pressed={isSelected}
                onClick={() => onSelectMode(isSelected ? 'all' : mode.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                  isSelected
                    ? 'shadow-sm ring-2 ring-[var(--focus-ring)] text-white font-semibold'
                    : 'bg-[var(--bg-secondary)] border border-[var(--border-light)] text-[var(--text-secondary)] hover:border-[var(--text-secondary)]/30'
                }`}
                style={isSelected ? { backgroundColor: mode.color } : {}}
              >
                <ColorDot color={isSelected ? '#ffffff' : mode.color} className="w-2 h-2" />
                <span>{mode.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Category */}
      <SelectField
        label="Category"
        labelClassName="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-2"
        value={selectedCategoryFilter}
        onChange={(e) => onSelectCategory(e.target.value)}
        className="apple-input text-xs w-full"
      >
        <option value="all">All Categories ({categories.length})</option>
        {categories.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </SelectField>

      {/* 4. Month */}
      <SelectField
        label="Month / Date Period"
        labelClassName="block text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider mb-2"
        value={selectedMonthFilter}
        onChange={(e) => onSelectMonth(e.target.value)}
        className="apple-input text-xs w-full"
      >
        <option value="all">All Months</option>
        {availableMonths.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </SelectField>
    </ModalDialog>
  );
};
