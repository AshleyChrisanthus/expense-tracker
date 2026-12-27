import React, { useId, useRef, useState } from 'react';
import {
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  LocateFixed,
  MapPin,
  Moon,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  Wind,
} from 'lucide-react';
import { getTimeOfDayLabel } from './atmosphereService';
import { useResponsiveUi } from './ResponsiveUiContext';
import type { TimeOfDay } from './types';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { IconButton } from '../components/ui/IconButton';

const SKY_OPTIONS: Array<{ value: 'auto' | TimeOfDay; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'dawn', label: 'Dawn' },
  { value: 'day', label: 'Day' },
  { value: 'goldenHour', label: 'Golden' },
  { value: 'dusk', label: 'Dusk' },
  { value: 'night', label: 'Night' },
];

export function renderWeatherGlyph(code: number, isDay: boolean, size: number = 16) {
  if (code === 0) {
    return isDay ? (
      <Sun size={size} style={{ color: '#f59e0b' }} aria-hidden="true" />
    ) : (
      <Moon size={size} style={{ color: '#c7d2fe' }} aria-hidden="true" />
    );
  }
  if (code >= 1 && code <= 2) {
    return isDay ? (
      <CloudSun size={size} style={{ color: '#fbbf24' }} aria-hidden="true" />
    ) : (
      <Cloud size={size} style={{ color: '#cbd5e1' }} aria-hidden="true" />
    );
  }
  if (code === 3 || code === 45 || code === 48) {
    return <Cloud size={size} style={{ color: '#94a3b8' }} aria-hidden="true" />;
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return <CloudRain size={size} style={{ color: '#38bdf8' }} aria-hidden="true" />;
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return <CloudSnow size={size} style={{ color: '#bfdbfe' }} aria-hidden="true" />;
  }
  if (code >= 95) {
    return <CloudLightning size={size} style={{ color: '#fbbf24' }} aria-hidden="true" />;
  }
  return <CloudSun size={size} style={{ color: '#fbbf24' }} aria-hidden="true" />;
}

interface ResponsiveWeatherPillProps {
  onOpenSettings?: () => void;
}

export const ResponsiveWeatherPill: React.FC<ResponsiveWeatherPillProps> = ({
  onOpenSettings,
}) => {
  const {
    isActive,
    config,
    weather,
    isRefreshingWeather,
    isDetectingLocation,
    locationError,
    timeOfDay,
    updateConfig,
    refreshWeather,
    detectOneTimeLocation,
  } = useResponsiveUi();
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const popoverId = useId();
  const popoverRef = useFocusTrap<HTMLDivElement>({
    isOpen,
    mode: 'popover',
    onClose: () => setIsOpen(false),
    outsideClickRootRef: rootRef,
  });

  if (!isActive || !config.showWeatherPill) return null;

  const locBadgeLabel =
    config.locationMode === 'manual'
      ? 'Manual'
      : config.locationMode === 'once'
        ? 'Saved GPS'
        : 'GPS';

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-controls={isOpen ? popoverId : undefined}
        aria-label={`Weather in ${weather.city}: ${weather.temperature} degrees, ${weather.conditionText}`}
        className="rui-pill inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-transform hover:scale-[1.02] active:scale-[0.98]"
        style={{ color: 'var(--text-primary)' }}
        title={`${weather.city}: ${weather.temperature}° · ${weather.conditionText} (${getTimeOfDayLabel(timeOfDay)})`}
      >
        {renderWeatherGlyph(weather.conditionCode, weather.isDay, 15)}
        <span className="tabular-nums">{weather.temperature}°</span>
        <span
          className="hidden lg:inline max-w-[100px] truncate opacity-80 font-medium"
          style={{ color: 'var(--text-secondary)' }}
        >
          {weather.city}
        </span>
      </button>

      {isOpen && (
        <div
          id={popoverId}
          ref={popoverRef}
          role="dialog"
          aria-label={`Live weather and sky atmosphere for ${weather.city}`}
          tabIndex={-1}
          className="rui-sheet absolute right-0 mt-2.5 w-80 max-w-[calc(100vw-2rem)] p-5 z-50 rui-animate-fade-in"
        >
          {/* Header: Location & Refresh */}
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1.5 min-w-0">
              <MapPin size={13} style={{ color: 'var(--accent)' }} className="shrink-0" aria-hidden="true" />
              <span
                className="text-xs font-semibold uppercase tracking-wide truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {weather.city}
              </span>
              <span
                className="text-[10px] px-1.5 py-0.5 rounded-full font-medium shrink-0"
                style={{
                  backgroundColor: 'var(--accent-bg)',
                  color: 'var(--accent-text, var(--accent))',
                }}
              >
                {locBadgeLabel}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {config.locationMode === 'once' && (
                <IconButton
                  ariaLabel="Reload device location"
                  disabled={isDetectingLocation}
                  onClick={() => void detectOneTimeLocation()}
                  className="p-1.5 rounded-full transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{ color: 'var(--text-secondary)' }}
                  title="Reload device location (One-Time GPS)"
                  icon={<LocateFixed size={13} />}
                />
              )}
              <IconButton
                ariaLabel="Refresh live weather"
                onClick={() => void refreshWeather()}
                className="p-1.5 rounded-full transition-colors cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
                icon={<RefreshCw size={13} className={isRefreshingWeather ? 'animate-spin' : ''} />}
              />
            </div>
          </div>

          {config.locationMode === 'once' && locationError && (
            <div
              role="alert"
              className="mb-3 px-2.5 py-1.5 rounded-xl border text-[11px] leading-snug"
              style={{
                borderColor: 'var(--status-expense-border)',
                backgroundColor: 'var(--status-expense-bg)',
                color: 'var(--status-expense-text)',
              }}
            >
              {locationError}
            </div>
          )}

          {/* Primary Temp & Glyph */}
          <div className="flex items-center justify-between">
            <div>
              <div
                className="text-4xl font-light tracking-tight leading-none tabular-nums"
                style={{ color: 'var(--text-primary)' }}
              >
                {weather.temperature}°
              </div>
              <p className="text-xs font-medium mt-1.5" style={{ color: 'var(--text-primary)' }}>
                {weather.conditionText}
              </p>
              <div
                className="flex items-center gap-2 text-[11px] mt-0.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span>H: {weather.high}°</span>
                <span aria-hidden="true">·</span>
                <span>L: {weather.low}°</span>
              </div>
            </div>

            <div
              className="p-3 rounded-2xl border"
              style={{
                backgroundColor: 'var(--bg-hover)',
                borderColor: 'var(--border-light)',
              }}
            >
              {renderWeatherGlyph(weather.conditionCode, weather.isDay, 36)}
            </div>
          </div>

          {/* Humidity & Wind */}
          <div
            className="grid grid-cols-2 gap-2 mt-3.5 pt-3 border-t text-[11px]"
            style={{ borderColor: 'var(--border-light)', color: 'var(--text-secondary)' }}
          >
            <div className="flex items-center gap-1.5">
              <Droplets size={12} style={{ color: '#0ea5e9' }} aria-hidden="true" />
              <span>Humidity {weather.humidity}%</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Wind size={12} style={{ color: '#14b8a6' }} aria-hidden="true" />
              <span>Wind {weather.windSpeed} km/h</span>
            </div>
          </div>

          {/* Hourly Forecast Strip */}
          <div
            className="mt-3 pt-3 border-t"
            style={{ borderColor: 'var(--border-light)' }}
          >
            <div className="flex items-center gap-1.5 overflow-x-auto rui-no-scrollbar py-0.5">
              {weather.hourly.map((hour, idx) => (
                <div
                  key={idx}
                  className="shrink-0 flex flex-col items-center gap-1 px-2 py-1.5 rounded-2xl min-w-[46px] text-center"
                  style={{ backgroundColor: 'var(--bg-hover)' }}
                >
                  <span className="text-[10px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {hour.time}
                  </span>
                  {renderWeatherGlyph(hour.code, hour.isDay, 15)}
                  <span
                    className="text-[11px] font-semibold tabular-nums"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {hour.temp}°
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Quick Sky Phase Switcher */}
          <div
            className="mt-3 pt-3 border-t"
            style={{ borderColor: 'var(--border-light)' }}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span
                className="text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-secondary)' }}
              >
                Sky Atmosphere ({getTimeOfDayLabel(timeOfDay)})
              </span>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenSettings();
                  }}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold cursor-pointer"
                  style={{ color: 'var(--accent-text, var(--accent))' }}
                >
                  <SlidersHorizontal size={11} aria-hidden="true" />
                  <span>Location & FX</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1" role="group" aria-label="Sky atmosphere phase">
              {SKY_OPTIONS.map((opt) => {
                const active = config.skyOverride === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateConfig({ skyOverride: opt.value })}
                    className="px-2 py-1 rounded-xl text-[11px] font-medium transition-all cursor-pointer"
                    style={
                      active
                        ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }
                        : { backgroundColor: 'var(--bg-hover)', color: 'var(--text-secondary)' }
                    }
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
