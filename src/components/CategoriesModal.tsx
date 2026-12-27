import React, { useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Edit2,
  Check,
  Tag,
  RotateCcw
} from 'lucide-react';
import { Transaction } from '../types/expense';
import { DEFAULT_CATEGORIES } from '../utils/storage';
import { ModalDialog } from './ui/ModalDialog';
import { IconButton } from './ui/IconButton';
import { FormField, getFieldErrorProps } from './ui/FormField';
import { StatusBanner } from './ui/StatusBanner';

interface CategoriesModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: string[];
  transactions: Transaction[];
  onSaveCategories: (categories: string[]) => void;
  onRenameCategory: (oldName: string, newName: string) => void;
}

export const CategoriesModal: React.FC<CategoriesModalProps> = ({
  isOpen,
  onClose,
  categories,
  transactions,
  onSaveCategories,
  onRenameCategory
}) => {
  const [newCategoryName, setNewCategoryName] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingName, setEditingName] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const errorId = 'categories-modal-error';

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;

    if (categories.some(c => c.toLowerCase() === trimmed.toLowerCase())) {
      setErrorMessage(`Category "${trimmed}" already exists.`);
      return;
    }

    setErrorMessage(null);
    onSaveCategories([...categories, trimmed]);
    setNewCategoryName('');
  };

  const startEdit = (index: number, name: string) => {
    setEditingIndex(index);
    setEditingName(name);
    setErrorMessage(null);
  };

  const handleSaveEdit = (index: number) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;

    const oldName = categories[index];
    if (oldName === trimmed) {
      setEditingIndex(null);
      return;
    }

    if (categories.some((c, i) => i !== index && c.toLowerCase() === trimmed.toLowerCase())) {
      setErrorMessage(`Category "${trimmed}" already exists.`);
      return;
    }

    setErrorMessage(null);
    onRenameCategory(oldName, trimmed);
    setEditingIndex(null);
  };

  const handleDelete = (categoryName: string) => {
    if (categories.length <= 1) {
      setErrorMessage('You must have at least one category.');
      return;
    }

    const usageCount = transactions.filter(t => t.category === categoryName).length;
    const confirmMessage = usageCount > 0
      ? `"${categoryName}" is currently used in ${usageCount} transaction${usageCount === 1 ? '' : 's'}. Are you sure you want to remove it from the list? (Existing transactions will retain their record)`
      : `Are you sure you want to delete "${categoryName}"?`;

    if (confirm(confirmMessage)) {
      setErrorMessage(null);
      onSaveCategories(categories.filter(c => c !== categoryName));
      if (editingIndex !== null) setEditingIndex(null);
    }
  };

  const handleRestoreDefaults = () => {
    if (confirm('Restore the default categories list? Custom categories you created will be merged.')) {
      const merged = Array.from(new Set([...DEFAULT_CATEGORIES, ...categories]));
      onSaveCategories(merged);
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Manage Categories"
      subtitle="Add, edit, and remove transaction categories"
      maxWidthClass="max-w-lg"
      closeLabel="Close categories modal"
      icon={
        <div className="p-2 rounded-xl bg-[var(--status-accent-bg)] text-[var(--status-accent-text)]">
          <Tag className="w-5 h-5" aria-hidden="true" />
        </div>
      }
      bodyClassName="p-5 space-y-4"
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="apple-btn apple-btn-secondary text-xs"
          >
            Done
          </button>
        </div>
      }
    >
      {errorMessage && (
        <StatusBanner
          id={errorId}
          variant="error"
          message={errorMessage}
          onDismiss={() => setErrorMessage(null)}
        />
      )}

      {/* Add Category Form */}
      <form onSubmit={handleAddCategory} className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-1 min-w-[10rem] px-3 rounded-lg bg-[var(--input-bg)] border border-[var(--input-border)] focus-ring-within">
          <Tag className="w-4 h-4 text-[var(--text-secondary)] shrink-0" aria-hidden="true" />
          <FormField label="New category name" hideLabel className="flex-1 min-w-0">
            <input
              type="text"
              required
              value={newCategoryName}
              onChange={(e) => {
                setNewCategoryName(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="New category name (e.g. Gym, Subscriptions)"
              className="w-full py-2 bg-transparent text-xs text-[var(--text-primary)]"
              {...getFieldErrorProps(Boolean(errorMessage) && editingIndex === null, errorId)}
            />
          </FormField>
        </div>
        <button
          type="submit"
          className="apple-btn apple-btn-primary text-xs py-2 px-3 shrink-0 flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Add</span>
        </button>
      </form>

      {/* Categories List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] px-1 flex-wrap gap-2">
          <span className="font-medium uppercase tracking-wider text-[11px]">Active Categories ({categories.length})</span>
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="text-[11px] text-[var(--accent-text,var(--accent))] hover:underline flex items-center gap-1 cursor-pointer"
            title="Restore default category presets"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" /> Reset Defaults
          </button>
        </div>

        <div className="space-y-1.5">
          {categories.map((cat, index) => {
            const count = transactions.filter(t => t.category === cat).length;
            const isEditing = editingIndex === index;

            return (
              <div
                key={cat + '-' + index}
                className="flex items-center justify-between gap-2 p-2.5 px-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)] hover:border-[var(--text-secondary)]/30 transition-all"
              >
                {isEditing ? (
                  <div className="flex items-center gap-2 flex-1">
                    <FormField label={`Rename category ${cat}`} hideLabel className="flex-1 min-w-0">
                      <input
                        type="text"
                        autoFocus
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveEdit(index);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            e.stopPropagation();
                            setEditingIndex(null);
                          }
                        }}
                        className="apple-input text-xs py-1"
                        {...getFieldErrorProps(Boolean(errorMessage), errorId)}
                      />
                    </FormField>
                    <IconButton
                      ariaLabel="Save category name"
                      onClick={() => handleSaveEdit(index)}
                      className="p-1.5 rounded-lg bg-[var(--status-income-bg)] text-[var(--status-income-text)] transition-colors cursor-pointer"
                      icon={<Check className="w-3.5 h-3.5" />}
                    />
                    <IconButton
                      ariaLabel="Cancel editing category"
                      onClick={() => setEditingIndex(null)}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] transition-colors cursor-pointer"
                      icon={<X className="w-3.5 h-3.5" />}
                    />
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0" aria-hidden="true" />
                      <span className="text-xs font-semibold text-[var(--text-primary)] break-words">
                        {cat}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--bg-primary)] border border-[var(--border-light)] text-[var(--text-secondary)] font-mono shrink-0">
                        {count} tx{count === 1 ? '' : 's'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <IconButton
                        ariaLabel={`Rename ${cat}`}
                        onClick={() => startEdit(index, cat)}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                        icon={<Edit2 className="w-3.5 h-3.5" />}
                      />
                      <IconButton
                        ariaLabel={`Delete ${cat}`}
                        onClick={() => handleDelete(cat)}
                        className="p-1.5 rounded-lg hover:bg-[var(--status-expense-bg)] text-[var(--status-expense-text)] transition-colors cursor-pointer"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                      />
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </ModalDialog>
  );
};
