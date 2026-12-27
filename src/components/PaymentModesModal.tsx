import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Edit2,
  CreditCard,
  Landmark,
  Banknote,
  Wallet,
  Coins,
  Smartphone,
  ShieldCheck
} from 'lucide-react';
import { PaymentMode } from '../types/expense';
import { ModalDialog } from './ui/ModalDialog';
import { IconButton } from './ui/IconButton';
import { FormField } from './ui/FormField';
import { ColorSwatchPicker, PAYMENT_MODE_COLOR_OPTIONS } from './ui/ColorSwatchPicker';

interface PaymentModesModalProps {
  isOpen: boolean;
  onClose: () => void;
  modes: PaymentMode[];
  onSaveModes: (modes: PaymentMode[]) => void;
}

const AVAILABLE_ICONS = [
  { id: 'landmark', label: 'Bank', icon: Landmark },
  { id: 'credit-card', label: 'Card', icon: CreditCard },
  { id: 'banknote', label: 'Cash', icon: Banknote },
  { id: 'wallet', label: 'Wallet', icon: Wallet },
  { id: 'coins', label: 'Coins', icon: Coins },
  { id: 'smartphone', label: 'Digital', icon: Smartphone },
];

export const PaymentModesModal: React.FC<PaymentModesModalProps> = ({
  isOpen,
  onClose,
  modes,
  onSaveModes
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [modeName, setModeName] = useState('');
  const [modeColor, setModeColor] = useState(PAYMENT_MODE_COLOR_OPTIONS[0].hex);
  const [modeIcon, setModeIcon] = useState('credit-card');
  const [isAddingNew, setIsAddingNew] = useState(false);

  if (!isOpen) return null;

  const startEdit = (mode: PaymentMode) => {
    setEditingId(mode.id);
    setModeName(mode.name);
    setModeColor(mode.color);
    setModeIcon(mode.icon);
    setIsAddingNew(false);
  };

  const startCreate = () => {
    setEditingId(null);
    setModeName('');
    setModeColor(PAYMENT_MODE_COLOR_OPTIONS[Math.floor(Math.random() * PAYMENT_MODE_COLOR_OPTIONS.length)].hex);
    setModeIcon('credit-card');
    setIsAddingNew(true);
  };

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modeName.trim()) return;

    if (isAddingNew) {
      const newMode: PaymentMode = {
        id: 'mode-' + Date.now(),
        name: modeName.trim(),
        color: modeColor,
        icon: modeIcon,
        isSystem: false
      };
      onSaveModes([...modes, newMode]);
      setIsAddingNew(false);
    } else if (editingId) {
      onSaveModes(
        modes.map(m => m.id === editingId ? { ...m, name: modeName.trim(), color: modeColor, icon: modeIcon } : m)
      );
      setEditingId(null);
    }
  };

  const handleDelete = (id: string) => {
    if (confirm('Are you sure you want to delete this payment mode? Existing transactions with this mode will remain preserved.')) {
      onSaveModes(modes.filter(m => m.id !== id));
      if (editingId === id) setEditingId(null);
    }
  };

  const getIconComponent = (iconId: string) => {
    const found = AVAILABLE_ICONS.find(i => i.id === iconId);
    const IconComp = found ? found.icon : CreditCard;
    return <IconComp className="w-4 h-4" aria-hidden="true" />;
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Manage Payment Modes"
      subtitle="Customize cards, bank accounts, and wallets"
      maxWidthClass="max-w-lg"
      closeLabel="Close payment modes modal"
      icon={
        <div className="p-2 rounded-xl bg-[var(--accent-bg)] text-[var(--accent-text,var(--accent))]">
          <CreditCard className="w-5 h-5" aria-hidden="true" />
        </div>
      }
      bodyClassName="p-4 sm:p-5 space-y-4"
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="apple-btn apple-btn-secondary"
          >
            Done
          </button>
        </div>
      }
    >
      {/* Existing Modes List (shares single modal body scroll container for reflow compliance) */}
      <div className="space-y-2">
        {modes.map((mode) => (
          <div
            key={mode.id}
            className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="fc-swatch w-8 h-8 rounded-lg flex items-center justify-center text-white shadow-sm shrink-0 border border-black/20"
                style={{ backgroundColor: mode.color }}
                aria-hidden="true"
              >
                {getIconComponent(mode.icon)}
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-medium text-[var(--text-primary)] break-words">{mode.name}</span>
                  {mode.isSystem && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-bg)] text-[var(--accent-text,var(--accent))] flex items-center gap-1 font-mono">
                      <ShieldCheck className="w-3 h-3" aria-hidden="true" /> default
                    </span>
                  )}
                </div>
                <span className="text-xs text-[var(--text-secondary)] font-mono">ID: {mode.id}</span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <IconButton
                ariaLabel={`Edit ${mode.name}`}
                onClick={() => startEdit(mode)}
                className="p-1.5 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                icon={<Edit2 className="w-4 h-4" />}
              />
              {!mode.isSystem && (
                <IconButton
                  ariaLabel={`Delete ${mode.name}`}
                  onClick={() => handleDelete(mode.id)}
                  className="p-1.5 rounded-lg hover:bg-[var(--status-expense-bg)] text-[var(--status-expense-text)] transition-colors cursor-pointer"
                  icon={<Trash2 className="w-4 h-4" />}
                />
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Add/Edit Form */}
      {(isAddingNew || editingId) ? (
        <form onSubmit={handleSaveItem} className="p-4 rounded-xl bg-[var(--bg-secondary)] border border-[var(--accent)] animate-fade-in">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
            {isAddingNew ? 'Add New Payment Mode' : 'Edit Payment Mode'}
          </h3>

          <div className="space-y-3.5">
            <FormField label="Mode Name (e.g. Travel Forex, CommBank, Cash Wallet)">
              <input
                type="text"
                required
                value={modeName}
                onChange={(e) => setModeName(e.target.value)}
                placeholder="e.g. Up Bank, Wise Forex, Cash"
                className="apple-input"
              />
            </FormField>

            <div>
              <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Select Icon
              </span>
              <div className="flex items-center gap-2 flex-wrap" role="group" aria-label="Payment mode icon">
                {AVAILABLE_ICONS.map((iconItem) => {
                  const IconComp = iconItem.icon;
                  const isSelected = modeIcon === iconItem.id;
                  return (
                    <button
                      key={iconItem.id}
                      type="button"
                      aria-label={iconItem.label}
                      aria-pressed={isSelected}
                      onClick={() => setModeIcon(iconItem.id)}
                      className={`p-2 rounded-lg border flex items-center justify-center transition-all cursor-pointer ${
                        isSelected
                          ? 'border-[var(--accent)] bg-[var(--accent-bg)] text-[var(--accent-text,var(--accent))]'
                          : 'border-[var(--border-light)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                      title={iconItem.label}
                    >
                      <IconComp className="w-4 h-4" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-[var(--text-secondary)]">
                Badge Color
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <ColorSwatchPicker
                  colors={PAYMENT_MODE_COLOR_OPTIONS}
                  selectedHex={modeColor}
                  onSelect={setModeColor}
                  labelPrefix="Payment mode badge color"
                />
                <FormField label="Custom badge color" hideLabel className="inline-flex">
                  <input
                    type="color"
                    value={modeColor}
                    onChange={(e) => setModeColor(e.target.value)}
                    className="fc-swatch w-7 h-7 rounded-full cursor-pointer bg-transparent border border-[var(--input-border)] p-0"
                    title="Custom Color"
                  />
                </FormField>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-[var(--border-light)] flex-wrap">
            <button
              type="button"
              onClick={() => { setIsAddingNew(false); setEditingId(null); }}
              className="apple-btn apple-btn-secondary text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="apple-btn apple-btn-primary text-xs"
            >
              Save Mode
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={startCreate}
          className="w-full py-2.5 rounded-xl border border-dashed border-[var(--input-border)] text-[var(--accent-text,var(--accent))] hover:bg-[var(--accent-bg)] flex items-center justify-center gap-2 text-sm font-medium transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> Add New Payment Mode
        </button>
      )}
    </ModalDialog>
  );
};
