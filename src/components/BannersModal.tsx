import React, { useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Edit2,
  Check,
  Bookmark
} from 'lucide-react';
import { Banner, Transaction } from '../types/expense';
import { ModalDialog } from './ui/ModalDialog';
import { IconButton } from './ui/IconButton';
import { FormField, getFieldErrorProps } from './ui/FormField';
import { StatusBanner } from './ui/StatusBanner';
import {
  BANNER_COLOR_OPTIONS,
  ColorDot,
  ColorSwatchPicker
} from './ui/ColorSwatchPicker';

interface BannersModalProps {
  isOpen: boolean;
  onClose: () => void;
  banners: Banner[];
  transactions: Transaction[];
  onSaveBanners: (banners: Banner[]) => void;
  onDeleteBanner: (bannerId: string) => void;
}

export const BannersModal: React.FC<BannersModalProps> = ({
  isOpen,
  onClose,
  banners,
  transactions,
  onSaveBanners,
  onDeleteBanner
}) => {
  const [newBannerName, setNewBannerName] = useState('');
  const [newBannerColor, setNewBannerColor] = useState(BANNER_COLOR_OPTIONS[0].hex);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editingColor, setEditingColor] = useState(BANNER_COLOR_OPTIONS[0].hex);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const errorId = 'banners-modal-error';

  const handleAddBanner = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newBannerName.trim();
    if (!trimmed) return;

    if (banners.some(b => b.name.toLowerCase() === trimmed.toLowerCase())) {
      setErrorMessage(`Banner "${trimmed}" already exists.`);
      return;
    }

    setErrorMessage(null);
    const newBanner: Banner = {
      id: 'banner-' + Date.now(),
      name: trimmed,
      color: newBannerColor,
      createdAt: Date.now()
    };
    onSaveBanners([...banners, newBanner]);
    setNewBannerName('');
  };

  const startEdit = (banner: Banner) => {
    setEditingId(banner.id);
    setEditingName(banner.name);
    setEditingColor(banner.color);
    setErrorMessage(null);
  };

  const handleSaveEdit = (bannerId: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setErrorMessage('Banner name cannot be empty.');
      return;
    }

    if (banners.some(b => b.id !== bannerId && b.name.toLowerCase() === trimmed.toLowerCase())) {
      setErrorMessage(`Another banner named "${trimmed}" already exists.`);
      return;
    }

    setErrorMessage(null);
    const updated = banners.map(b => b.id === bannerId ? { ...b, name: trimmed, color: editingColor } : b);
    onSaveBanners(updated);
    setEditingId(null);
  };

  const handleDelete = (banner: Banner) => {
    const count = transactions.filter(t => t.bannerIds?.includes(banner.id)).length;
    const confirmText = count > 0
      ? `Delete banner "${banner.name}"? It is linked to ${count} transaction(s). They will be unlinked from this banner.`
      : `Delete banner "${banner.name}"?`;

    if (confirm(confirmText)) {
      onDeleteBanner(banner.id);
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Manage Banners / Groups"
      subtitle="Group transactions under custom banners (e.g. Room Rent, Locations)"
      variant="apple-card"
      maxWidthClass="max-w-lg"
      closeLabel="Close banners modal"
      icon={
        <div className="p-2 rounded-xl bg-[var(--status-accent-bg)] text-[var(--status-accent-text)]">
          <Bookmark className="w-5 h-5" aria-hidden="true" />
        </div>
      }
      bodyClassName="p-4 sm:p-5 space-y-5"
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="apple-btn apple-btn-secondary text-xs"
          >
            Close
          </button>
        </div>
      }
    >
      {/* Error Banner */}
      {errorMessage && (
        <StatusBanner
          id={errorId}
          variant="error"
          message={errorMessage}
          onDismiss={() => setErrorMessage(null)}
        />
      )}

      {/* Add New Banner Form */}
      <form onSubmit={handleAddBanner} className="space-y-3 p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)]">
        <span className="text-xs font-semibold text-[var(--text-primary)] block">
          Create New Banner
        </span>
        <div className="flex gap-2 flex-wrap">
          <FormField label="Banner name" hideLabel className="flex-1 min-w-[10rem]">
            <input
              type="text"
              placeholder="e.g. Vacation Trip, Apartment Rent, Project X..."
              value={newBannerName}
              onChange={(e) => {
                setNewBannerName(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              className="apple-input text-xs"
              maxLength={40}
              {...getFieldErrorProps(Boolean(errorMessage) && editingId === null, errorId)}
            />
          </FormField>
          <button
            type="submit"
            disabled={!newBannerName.trim()}
            className="apple-btn apple-btn-primary text-xs shrink-0 flex items-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add
          </button>
        </div>

        {/* Color Selector */}
        <div className="space-y-1.5 pt-1">
          <span className="text-[11px] text-[var(--text-secondary)] block">Banner color:</span>
          <ColorSwatchPicker
            colors={BANNER_COLOR_OPTIONS}
            selectedHex={newBannerColor}
            onSelect={setNewBannerColor}
            sizeClassName="w-6 h-6"
            labelPrefix="New banner color"
          />
        </div>
      </form>

      {/* Existing Banners List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] px-1">
          <span className="font-semibold uppercase tracking-wider text-[11px]">Active Banners ({banners.length})</span>
          <span>Linked Items</span>
        </div>

        {banners.length === 0 ? (
          <div className="text-center py-6 text-xs text-[var(--text-secondary)]">
            No banners yet. Create your first banner above!
          </div>
        ) : (
          <div className="space-y-2">
            {banners.map((banner) => {
              const usageCount = transactions.filter(t => t.bannerIds?.includes(banner.id)).length;
              const isEditing = editingId === banner.id;

              if (isEditing) {
                return (
                  <div
                    key={banner.id}
                    className="p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--accent)] space-y-2.5 animate-fade-in"
                  >
                    <div className="flex items-center gap-2">
                      <FormField label={`Edit banner name for ${banner.name}`} hideLabel className="flex-1 min-w-0">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          className="apple-input text-xs"
                          maxLength={40}
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveEdit(banner.id);
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              setEditingId(null);
                            }
                          }}
                          {...getFieldErrorProps(Boolean(errorMessage), errorId)}
                        />
                      </FormField>
                      <IconButton
                        ariaLabel="Save banner"
                        onClick={() => handleSaveEdit(banner.id)}
                        className="p-1.5 rounded-lg bg-[var(--status-income-bg)] text-[var(--status-income-text)] transition-colors cursor-pointer"
                        icon={<Check className="w-4 h-4" />}
                      />
                      <IconButton
                        ariaLabel="Cancel editing banner"
                        onClick={() => setEditingId(null)}
                        className="p-1.5 rounded-lg hover:bg-[var(--bg-primary)] text-[var(--text-secondary)] transition-colors cursor-pointer"
                        icon={<X className="w-4 h-4" />}
                      />
                    </div>
                    {/* Edit Color Palette */}
                    <div className="space-y-1.5 pt-0.5">
                      <span className="text-[11px] text-[var(--text-secondary)] block">Color:</span>
                      <ColorSwatchPicker
                        colors={BANNER_COLOR_OPTIONS}
                        selectedHex={editingColor}
                        onSelect={setEditingColor}
                        sizeClassName="w-6 h-6"
                        labelPrefix={`Color for ${banner.name}`}
                      />
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={banner.id}
                  className="flex items-center justify-between gap-2 p-2.5 px-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)] hover:border-[var(--text-secondary)]/30 transition-all group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <ColorDot color={banner.color} className="w-3 h-3 shadow-sm" />
                    <span className="text-xs font-medium text-[var(--text-primary)] break-words">
                      {banner.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--bg-primary)] border border-[var(--border-light)] text-[var(--text-secondary)] font-mono font-medium">
                      {usageCount} {usageCount === 1 ? 'item' : 'items'}
                    </span>

                    <div className="flex items-center gap-1">
                      <IconButton
                        ariaLabel={`Edit banner ${banner.name}`}
                        onClick={() => startEdit(banner)}
                        className="p-1.5 rounded-md hover:bg-[var(--bg-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                        icon={<Edit2 className="w-3.5 h-3.5" />}
                      />
                      <IconButton
                        ariaLabel={`Delete banner ${banner.name}`}
                        onClick={() => handleDelete(banner)}
                        className="p-1.5 rounded-md hover:bg-[var(--status-expense-bg)] text-[var(--status-expense-text)] transition-colors cursor-pointer"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalDialog>
  );
};
