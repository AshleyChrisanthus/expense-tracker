import React, { useState, useEffect } from 'react';
import {
  Sun,
  Moon,
  CloudSun,
  Palette,
  RotateCcw,
  Check,
  Sparkles,
  Globe,
  Clock
} from 'lucide-react';
import type { ThemeMode, ThemePreset } from '../types/theme';
import {
  THEME_PRESETS,
  ACTIVE_PRESET_KEY,
  CUSTOM_THEME_KEY,
  getActivePreset,
  applyPresetPaletteForMode,
  applyCustomThemeProperties,
  getAccessibleAccentForeground,
  resolveThemePolarity,
  setThemeMode
} from '../styles/theme';
import { ResponsiveSettingsPanel } from '../responsive-ui/ResponsiveSettingsPanel';
import {
  COMMON_TIMEZONES,
  getUserTimeZone,
  setUserTimeZone,
  getSystemTimeZone,
  getCachedUserTimeZone,
  formatLocalizedDateTime
} from '../utils/timezone';
import { ModalDialog } from './ui/ModalDialog';
import { FormField } from './ui/FormField';
import { SelectField } from './ui/SelectField';
import { StatusBanner } from './ui/StatusBanner';
import {
  ACCENT_COLOR_OPTIONS,
  ColorDot,
  ColorSwatchPicker
} from './ui/ColorSwatchPicker';

interface ThemeModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentMode: ThemeMode;
  onToggleMode: () => void;
  onSelectMode?: (mode: ThemeMode) => void;
}

export const ThemeModal: React.FC<ThemeModalProps> = ({
  isOpen,
  onClose,
  currentMode,
  onToggleMode,
  onSelectMode
}) => {
  const [activePresetId, setActivePresetId] = useState<string>('default');
  const [customAccent, setCustomAccent] = useState<string>('');
  const [userTimezone, setUserTimezone] = useState<string>(() => getCachedUserTimeZone());
  const [timezoneNotice, setTimezoneNotice] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      const active = getActivePreset();
      setActivePresetId(active.id);
      getUserTimeZone().then(tz => setUserTimezone(tz));

      const customColorsStr = localStorage.getItem(CUSTOM_THEME_KEY);
      if (customColorsStr) {
        try {
          const parsed = JSON.parse(customColorsStr);
          if (parsed['--accent']) {
            setCustomAccent(parsed['--accent']);
          }
        } catch {}
      }
    } else {
      setTimezoneNotice(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTimezoneChange = async (tz: string) => {
    setUserTimezone(tz);
    await setUserTimeZone(tz);
    setTimezoneNotice({
      success: true,
      message: `Timezone updated to ${tz}. Recalculation updated instantly.`
    });
    setTimeout(() => setTimezoneNotice(null), 3500);
  };

  const handleUseSystemTimezone = async () => {
    const sysTz = getSystemTimeZone();
    setUserTimezone(sysTz);
    await setUserTimeZone(sysTz);
    setTimezoneNotice({
      success: true,
      message: `Reset to system browser timezone (${sysTz}).`
    });
    setTimeout(() => setTimezoneNotice(null), 3500);
  };

  const handleSelectPreset = (preset: ThemePreset) => {
    setActivePresetId(preset.id);
    localStorage.setItem(ACTIVE_PRESET_KEY, preset.id);
    localStorage.removeItem(CUSTOM_THEME_KEY);
    setCustomAccent('');
    applyPresetPaletteForMode(currentMode);
  };

  const handleCustomAccentChange = (color: string) => {
    setCustomAccent(color);
    const accentFg = getAccessibleAccentForeground(color);
    const overrides = {
      '--accent': color,
      '--accent-hover': color,
      '--accent-fg': accentFg,
      '--accent-text': color,
      '--accent-bg': `${color}20`,
      '--focus-ring': color,
      '--tag-text': color,
      '--tag-bg': `${color}25`
    };
    localStorage.setItem(CUSTOM_THEME_KEY, JSON.stringify(overrides));
    applyCustomThemeProperties(overrides);
  };

  const handleReset = () => {
    localStorage.removeItem(CUSTOM_THEME_KEY);
    localStorage.setItem(ACTIVE_PRESET_KEY, 'default');
    setActivePresetId('default');
    setCustomAccent('');
    applyPresetPaletteForMode(currentMode);
  };

  const effectivePolarity = resolveThemePolarity(currentMode);

  const handleModeSelect = (mode: ThemeMode) => {
    if (onSelectMode) {
      onSelectMode(mode);
    } else {
      setThemeMode(mode);
      if (mode !== currentMode) onToggleMode();
    }
  };

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      title="Theme & Localization"
      subtitle="Personalize your appearance mode, living atmosphere & timezone"
      maxWidthClass="max-w-lg"
      closeLabel="Close theme settings"
      icon={
        <div className="p-2 rounded-xl bg-[var(--accent-bg)] text-[var(--accent-text,var(--accent))]">
          <Palette className="w-5 h-5" aria-hidden="true" />
        </div>
      }
      bodyClassName="p-5 sm:p-6 space-y-5"
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="apple-btn apple-btn-primary"
          >
            Done
          </button>
        </div>
      }
    >
      {/* 3-Way Appearance Mode Selector */}
      <div className="p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)]">
        <div className="flex items-center justify-between mb-2.5">
          <div>
            <p className="text-sm font-medium text-[var(--text-primary)]">Appearance Mode</p>
            <p className="text-xs text-[var(--text-secondary)]">
              {currentMode === 'responsive-ui'
                ? 'Sky-synced frosted glass & live weather atmosphere'
                : currentMode === 'dark'
                ? 'Deep dark glass and crisp contrast'
                : 'Soft porcelain glass and light shadows'}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Appearance mode">
          {(
            [
              { id: 'light', label: 'Light', Icon: Sun },
              { id: 'dark', label: 'Dark', Icon: Moon },
              { id: 'responsive-ui', label: 'Responsive UI', Icon: CloudSun },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = currentMode === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => handleModeSelect(id)}
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                  active
                    ? 'bg-[var(--accent)] border-[var(--accent)] text-[var(--accent-fg)] shadow-sm'
                    : 'bg-[var(--bg-primary)]/70 border-[var(--border-light)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="break-words">{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Responsive UI Settings Panel (when active) */}
      {currentMode === 'responsive-ui' && <ResponsiveSettingsPanel />}

      {/* Presets Grid (when Light/Dark active) */}
      {currentMode !== 'responsive-ui' && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Presets ({THEME_PRESETS.length})
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="text-xs text-[var(--text-secondary)] hover:text-[var(--accent-text,var(--accent))] flex items-center gap-1 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" /> Reset
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="group" aria-label="Theme presets">
            {THEME_PRESETS.map((preset) => {
              const isSelected = activePresetId === preset.id;
              const swatches = preset.swatches[effectivePolarity] || preset.swatches.dark;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectPreset(preset)}
                  className={`p-3 rounded-xl border text-left transition-all relative flex flex-col justify-between cursor-pointer ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-bg)] shadow-sm'
                      : 'border-[var(--border-light)] bg-[var(--bg-secondary)] hover:border-[var(--text-secondary)]/30'
                  }`}
                >
                  <div className="flex items-start justify-between mb-2">
                    <span className="text-sm font-medium text-[var(--text-primary)]">
                      {preset.name}
                    </span>
                    {isSelected && (
                      <Check className="w-4 h-4 text-[var(--accent-text,var(--accent))]" aria-hidden="true" />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    {swatches.map((color, idx) => (
                      <ColorDot key={idx} color={color} className="w-4 h-4" />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Custom Accent Color Picker */}
      <div className="p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)]">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--accent-text,var(--accent))]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[var(--text-primary)]">Custom Accent Tint</span>
          </div>
          {customAccent && (
            <span className="text-xs text-[var(--accent-text,var(--accent))] font-mono">{customAccent}</span>
          )}
        </div>
        <p className="text-xs text-[var(--text-secondary)] mb-3">
          Tweak the highlight colors to match your taste
        </p>
        <div className="flex items-center gap-3 flex-wrap">
          <FormField label="Custom Accent Color" hideLabel className="inline-flex">
            <input
              type="color"
              value={customAccent || '#0a84ff'}
              onChange={(e) => handleCustomAccentChange(e.target.value)}
              className="fc-swatch w-10 h-10 rounded-lg cursor-pointer border border-[var(--input-border)] bg-transparent p-0"
            />
          </FormField>
          <ColorSwatchPicker
            colors={ACCENT_COLOR_OPTIONS}
            selectedHex={customAccent}
            onSelect={handleCustomAccentChange}
            sizeClassName="w-6 h-6"
            labelPrefix="Preset accent colors"
          />
        </div>
      </div>

      {/* Timezone & Localization Section (Issue #25) */}
      <div className="p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-light)]">
        <div className="flex items-center justify-between mb-1.5 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-[var(--accent-text,var(--accent))]" aria-hidden="true" />
            <span className="text-xs font-semibold text-[var(--text-primary)]">Timezone &amp; Schedule Clock</span>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[var(--accent-bg)] text-[var(--accent-text,var(--accent))] border border-[var(--accent)]/30 font-medium">
            Live Local Time
          </span>
        </div>

        <p className="text-xs text-[var(--text-secondary)] mb-3 leading-relaxed">
          Recurring bills, due date countdowns, and Keep note parsers align with this schedule.
        </p>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 mb-2">
          <SelectField
            label="Timezone"
            hideLabel
            wrapperClassName="flex-1 min-w-0"
            value={userTimezone}
            onChange={(e) => handleTimezoneChange(e.target.value)}
            className="w-full px-3 py-2 bg-[var(--bg-primary)] border border-[var(--input-border)] rounded-xl text-xs text-[var(--text-primary)] font-medium cursor-pointer"
          >
            <option value={getSystemTimeZone()}>Auto-Detect (System: {getSystemTimeZone()})</option>
            {COMMON_TIMEZONES.map(tz => (
              <option key={tz.value} value={tz.value}>
                {tz.label}
              </option>
            ))}
          </SelectField>

          <button
            type="button"
            onClick={handleUseSystemTimezone}
            className="apple-btn apple-btn-secondary text-xs px-3 py-2 shrink-0 font-medium cursor-pointer"
            title="Reset to system browser timezone"
          >
            Use System
          </button>
        </div>

        {/* Current Local Date/Time Preview */}
        <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-[var(--text-secondary)] px-2.5 py-1.5 rounded-lg bg-[var(--bg-primary)]/80 border border-[var(--border-light)]">
          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[var(--accent-text,var(--accent))]" aria-hidden="true" />
            <span>Current Time:</span>
          </div>
          <span className="font-mono text-[var(--text-primary)] font-medium">
            {formatLocalizedDateTime(Date.now(), userTimezone)}
          </span>
        </div>

        {timezoneNotice && (
          <StatusBanner
            variant="success"
            message={timezoneNotice.message}
            className="mt-2.5"
          />
        )}
      </div>
    </ModalDialog>
  );
};
