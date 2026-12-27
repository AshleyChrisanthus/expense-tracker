import React, { useEffect, useState } from 'react';
import {
  CloudSun,
  Compass,
  LocateFixed,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  formatLocationLabel,
  getTimeOfDayLabel,
  searchLocations,
} from './atmosphereService';
import { useResponsiveUi } from './ResponsiveUiContext';
import type { SavedLocation, TimeOfDay } from './types';
import { FormField } from '../components/ui/FormField';
import { useLiveAnnouncer } from '../components/ui/LiveAnnouncer';

const SKY_OPTIONS: Array<{ value: 'auto' | TimeOfDay; label: string }> = [
  { value: 'auto', label: 'Auto (Solar)' },
  { value: 'dawn', label: 'Dawn' },
  { value: 'day', label: 'Day' },
  { value: 'goldenHour', label: 'Golden' },
  { value: 'dusk', label: 'Dusk' },
  { value: 'night', label: 'Night' },
];

export const ResponsiveSettingsPanel: React.FC = () => {
  const {
    config,
    weather,
    isRefreshingWeather,
    isDetectingLocation,
    locationError,
    autoTimeOfDay,
    timeOfDay,
    updateConfig,
    refreshWeather,
    selectManualLocation,
    enableAutoLocation,
    enableOneTimeLocation,
    detectOneTimeLocation,
    enableManualLocation,
  } = useResponsiveUi();
  const { announceDebounced } = useLiveAnnouncer();

  const [cityQuery, setCityQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SavedLocation[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    const trimmed = cityQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    announceDebounced('city-search', 'Searching cities...', 300);
    const timer = setTimeout(async () => {
      const results = await searchLocations(trimmed);
      if (!cancelled) {
        setSearchResults(results);
        setIsSearching(false);
        announceDebounced(
          'city-search',
          results.length === 0
            ? 'No matching cities found.'
            : `Found ${results.length} matching ${results.length === 1 ? 'city' : 'cities'}.`,
          300
        );
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cityQuery, announceDebounced]);

  const handlePickLocation = async (loc: SavedLocation) => {
    setCityQuery('');
    setSearchResults([]);
    await selectManualLocation(loc);
  };

  const activeSavedLoc =
    config.locationMode === 'manual'
      ? config.manualLocation
      : config.locationMode === 'once'
        ? config.detectedLocation
        : null;

  return (
    <div
      className="p-4 rounded-2xl border space-y-4 mb-5"
      style={{
        backgroundColor: 'var(--bg-secondary)',
        borderColor: 'var(--border-light)',
      }}
    >
      {/* Section Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <CloudSun className="w-4 h-4" style={{ color: 'var(--accent-text, var(--accent))' }} aria-hidden="true" />
          <div>
            <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              Responsive UI Atmosphere
            </p>
            <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {weather.city} · {weather.temperature}° {weather.conditionText} ·{' '}
              {getTimeOfDayLabel(timeOfDay)}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refreshWeather()}
          className="px-2.5 py-1 rounded-full text-[11px] font-medium border flex items-center gap-1 cursor-pointer transition-colors"
          style={{
            backgroundColor: 'var(--bg-hover)',
            borderColor: 'var(--border-light)',
            color: 'var(--text-primary)',
          }}
          title="Refresh live weather"
        >
          <RefreshCw className={`w-3 h-3 ${isRefreshingWeather ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Location Source: Auto GPS vs One-Time GPS vs Manual City */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span
            className="text-[11px] font-semibold uppercase tracking-wider shrink-0"
            style={{ color: 'var(--text-secondary)' }}
          >
            Location Source
          </span>
          {activeSavedLoc && (
            <span
              className="text-[11px] font-medium truncate max-w-[60%] text-right"
              style={{ color: 'var(--accent-text, var(--accent))' }}
            >
              {formatLocationLabel(activeSavedLoc)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Location source">
          <button
            type="button"
            aria-pressed={config.locationMode === 'auto'}
            onClick={() => void enableAutoLocation()}
            className="px-2 py-2 rounded-xl text-[11px] sm:text-xs font-medium border flex items-center justify-center gap-1 cursor-pointer transition-all"
            style={
              config.locationMode === 'auto'
                ? {
                    backgroundColor: 'var(--accent)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent-fg)',
                  }
                : {
                    backgroundColor: 'var(--bg-hover)',
                    borderColor: 'var(--border-light)',
                    color: 'var(--text-primary)',
                  }
            }
          >
            <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Auto GPS</span>
          </button>

          <button
            type="button"
            aria-pressed={config.locationMode === 'once'}
            onClick={() => void enableOneTimeLocation()}
            className="px-2 py-2 rounded-xl text-[11px] sm:text-xs font-medium border flex items-center justify-center gap-1 cursor-pointer transition-all"
            style={
              config.locationMode === 'once'
                ? {
                    backgroundColor: 'var(--accent)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent-fg)',
                  }
                : {
                    backgroundColor: 'var(--bg-hover)',
                    borderColor: 'var(--border-light)',
                    color: 'var(--text-primary)',
                  }
            }
          >
            <LocateFixed className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>One-Time GPS</span>
          </button>

          <button
            type="button"
            aria-pressed={config.locationMode === 'manual'}
            onClick={() => void enableManualLocation()}
            className="px-2 py-2 rounded-xl text-[11px] sm:text-xs font-medium border flex items-center justify-center gap-1 cursor-pointer transition-all"
            style={
              config.locationMode === 'manual'
                ? {
                    backgroundColor: 'var(--accent)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent-fg)',
                  }
                : {
                    backgroundColor: 'var(--bg-hover)',
                    borderColor: 'var(--border-light)',
                    color: 'var(--text-primary)',
                  }
            }
          >
            <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Manual City</span>
          </button>
        </div>

        {config.locationMode === 'once' && (
          <div className="space-y-1.5 pt-0.5">
            <div
              className="flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border flex-wrap"
              style={{
                backgroundColor: 'var(--bg-primary)',
                borderColor: 'var(--border-light)',
              }}
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold break-words" style={{ color: 'var(--text-primary)' }}>
                  {config.detectedLocation
                    ? formatLocationLabel(config.detectedLocation)
                    : 'No GPS location saved yet.'}
                </p>
                <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {config.detectedLocation
                    ? 'Reused until you manually reload it'
                    : 'Prompts device GPS once and saves your location'}
                </p>
              </div>
              <button
                type="button"
                disabled={isDetectingLocation}
                onClick={() => void detectOneTimeLocation()}
                className="shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-55 disabled:cursor-not-allowed"
                style={{
                  backgroundColor: 'var(--bg-hover)',
                  borderColor: 'var(--border-light)',
                  color: 'var(--accent-text, var(--accent))',
                }}
              >
                {isDetectingLocation ? (
                  <>
                    <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
                    <span>Detecting…</span>
                  </>
                ) : config.detectedLocation ? (
                  <>
                    <RefreshCw className="w-3 h-3" aria-hidden="true" />
                    <span>Reload Location</span>
                  </>
                ) : (
                  <>
                    <LocateFixed className="w-3 h-3" aria-hidden="true" />
                    <span>Detect Location</span>
                  </>
                )}
              </button>
            </div>

            {locationError && (
              <div
                role="alert"
                className="px-3 py-2 rounded-xl border text-[11px] leading-snug"
                style={{
                  borderColor: 'var(--status-expense-border)',
                  backgroundColor: 'var(--status-expense-bg)',
                  color: 'var(--status-expense-text)',
                }}
              >
                {locationError}
              </div>
            )}
          </div>
        )}

        {config.locationMode === 'manual' && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center gap-2 px-3 rounded-lg bg-[var(--input-bg)] border border-[var(--input-border)] focus-ring-within">
              <Search
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: 'var(--text-secondary)' }}
                aria-hidden="true"
              />
              <FormField label="Search city" hideLabel className="flex-1 min-w-0">
                <input
                  type="text"
                  value={cityQuery}
                  onChange={(e) => setCityQuery(e.target.value)}
                  placeholder="Search any city (e.g. Tokyo, London, Sydney)..."
                  className="w-full py-2 bg-transparent text-xs text-[var(--text-primary)]"
                />
              </FormField>
            </div>

            {isSearching && (
              <p className="text-[11px] px-1" style={{ color: 'var(--text-secondary)' }}>
                Searching cities...
              </p>
            )}

            {!isSearching && searchResults.length > 0 && (
              <div
                className="rounded-xl border divide-y max-h-40 overflow-y-auto"
                style={{
                  backgroundColor: 'var(--bg-primary)',
                  borderColor: 'var(--border-light)',
                }}
              >
                {searchResults.map((loc, idx) => (
                  <button
                    key={`${loc.lat}-${loc.lon}-${idx}`}
                    type="button"
                    onClick={() => void handlePickLocation(loc)}
                    className="w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    style={{
                      color: 'var(--text-primary)',
                      borderColor: 'var(--border-light)',
                    }}
                  >
                    <span className="truncate font-medium">{formatLocationLabel(loc)}</span>
                    <span
                      className="text-[10px] shrink-0"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {loc.timezone || `${loc.lat.toFixed(1)}, ${loc.lon.toFixed(1)}`}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {!isSearching && cityQuery.trim().length >= 2 && searchResults.length === 0 && (
              <p className="text-[11px] px-1" style={{ color: 'var(--text-secondary)' }}>
                No matching cities found.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Sky Phase Override */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span
            className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Sun className="w-3 h-3" aria-hidden="true" /> Sky Phase
          </span>
          {config.skyOverride === 'auto' && (
            <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              Live: {getTimeOfDayLabel(autoTimeOfDay)}
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Sky phase override">
          {SKY_OPTIONS.map((opt) => {
            const active = config.skyOverride === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => updateConfig({ skyOverride: opt.value })}
                className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium border cursor-pointer transition-all"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--accent)',
                        borderColor: 'var(--accent)',
                        color: 'var(--accent-fg)',
                      }
                    : {
                        backgroundColor: 'var(--bg-hover)',
                        borderColor: 'var(--border-light)',
                        color: 'var(--text-primary)',
                      }
                }
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Experience Toggles */}
      <div className="space-y-2 pt-1 border-t" style={{ borderColor: 'var(--border-light)' }}>
        <div
          className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1 pt-1"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Sparkles className="w-3 h-3" aria-hidden="true" /> Surface & Effects
        </div>

        {(
          [
            {
              key: 'weatherEffects',
              label: 'Weather Particles & Stars',
              desc: 'Drifting clouds, rain streaks, snow & twinkling night stars',
            },
            {
              key: 'showWeatherPill',
              label: 'Header Weather & Sky Pill',
              desc: 'Compact live forecast popover in the top bar',
            },
            {
              key: 'showAmbientHeader',
              label: 'Ambient Clock & Sky Banner',
              desc: 'Location-synced date/time & weather strip above content',
            },
          ] as const
        ).map((item) => {
          const checked = config[item.key];
          return (
            <label
              key={item.key}
              className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-primary)',
                borderColor: 'var(--border-light)',
              }}
            >
              <div className="min-w-0">
                <p className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                  {item.label}
                </p>
                <p className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                  {item.desc}
                </p>
              </div>
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => updateConfig({ [item.key]: e.target.checked })}
                className="w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
              />
            </label>
          );
        })}
      </div>
    </div>
  );
};
