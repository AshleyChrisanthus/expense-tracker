import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_WEATHER,
  WEATHER_CACHE_TTL_MS,
  calculateSolarTimeOfDay,
  fetchLiveWeather,
  getGeolocationErrorMessage,
  getMsUntilNextMinute,
  getSkyPolarity,
  isWeatherCacheFresh,
  loadCachedWeather,
  loadResponsiveUiConfig,
  prefersReducedMotion,
  reverseGeocodeLocation,
  saveResponsiveUiConfig,
} from './atmosphereService';
import type { ResponsiveUiConfig, SavedLocation, TimeOfDay, WeatherCondition } from './types';
import { applyResponsiveUiPalette } from '../styles/theme';

interface ResponsiveUiContextValue {
  isActive: boolean;
  isReducedMotion: boolean;
  config: ResponsiveUiConfig;
  weather: WeatherCondition;
  isRefreshingWeather: boolean;
  isDetectingLocation: boolean;
  locationError: string | null;
  autoTimeOfDay: TimeOfDay;
  timeOfDay: TimeOfDay;
  effectivePolarity: 'light' | 'dark';
  updateConfig: (patch: Partial<ResponsiveUiConfig>) => void;
  refreshWeather: () => Promise<void>;
  selectManualLocation: (loc: SavedLocation) => Promise<void>;
  enableAutoLocation: () => Promise<void>;
  enableOneTimeLocation: () => Promise<void>;
  detectOneTimeLocation: () => Promise<void>;
  enableManualLocation: () => Promise<void>;
}

const ResponsiveUiContext = createContext<ResponsiveUiContextValue | null>(null);

export function useResponsiveUi(): ResponsiveUiContextValue {
  const ctx = useContext(ResponsiveUiContext);
  if (!ctx) {
    throw new Error('useResponsiveUi must be used inside ResponsiveUiProvider');
  }
  return ctx;
}

interface ResponsiveUiProviderProps {
  isActive: boolean;
  children: React.ReactNode;
}

export const ResponsiveUiProvider: React.FC<ResponsiveUiProviderProps> = ({
  isActive,
  children,
}) => {
  const [config, setConfig] = useState<ResponsiveUiConfig>(() => loadResponsiveUiConfig());
  const [weather, setWeather] = useState<WeatherCondition>(
    () => loadCachedWeather() || DEFAULT_WEATHER
  );
  const [isRefreshingWeather, setIsRefreshingWeather] = useState(false);
  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [tickNow, setTickNow] = useState(() => new Date());
  const [isReducedMotion, setIsReducedMotion] = useState<boolean>(() => prefersReducedMotion());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (e: MediaQueryListEvent) => setIsReducedMotion(e.matches);
    setIsReducedMotion(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    // Legacy Safari fallback
    const legacyMq = mq as MediaQueryList & {
      addListener?: (cb: (e: MediaQueryListEvent) => void) => void;
      removeListener?: (cb: (e: MediaQueryListEvent) => void) => void;
    };
    if (typeof legacyMq.addListener === 'function') {
      legacyMq.addListener(handleChange);
      return () => legacyMq.removeListener?.(handleChange);
    }
  }, []);

  const configRef = useRef<ResponsiveUiConfig>(config);
  const isActiveRef = useRef<boolean>(isActive);
  isActiveRef.current = isActive;
  const isDetectingRef = useRef<boolean>(false);

  const autoTimeOfDay = useMemo(
    () => calculateSolarTimeOfDay(weather, tickNow),
    [weather, tickNow]
  );

  const timeOfDay: TimeOfDay =
    config.skyOverride === 'auto' ? autoTimeOfDay : config.skyOverride;

  const effectivePolarity = useMemo(() => getSkyPolarity(timeOfDay), [timeOfDay]);

  const commitConfig = useCallback((nextConfig: ResponsiveUiConfig): ResponsiveUiConfig => {
    configRef.current = nextConfig;
    setConfig(nextConfig);
    saveResponsiveUiConfig(nextConfig);
    return nextConfig;
  }, []);

  const refreshWeatherForConfig = useCallback(
    async (targetConfig: ResponsiveUiConfig) => {
      if (!isActiveRef.current) return;
      setIsRefreshingWeather(true);
      try {
        if (targetConfig.locationMode === 'manual') {
          const loc = targetConfig.manualLocation;
          const next = loc
            ? await fetchLiveWeather(loc.lat, loc.lon, loc.name)
            : await fetchLiveWeather();
          setWeather(next);
          return;
        }

        if (targetConfig.locationMode === 'once') {
          const loc = targetConfig.detectedLocation;
          const next = loc
            ? await fetchLiveWeather(loc.lat, loc.lon, loc.name)
            : await fetchLiveWeather();
          setWeather(next);
          return;
        }

        if (typeof navigator !== 'undefined' && navigator.geolocation) {
          await new Promise<void>((resolve) => {
            navigator.geolocation.getCurrentPosition(
              async (pos) => {
                const next = await fetchLiveWeather(pos.coords.latitude, pos.coords.longitude);
                setWeather(next);
                resolve();
              },
              async () => {
                const next = await fetchLiveWeather();
                setWeather(next);
                resolve();
              },
              { timeout: 6000 }
            );
          });
        } else {
          const next = await fetchLiveWeather();
          setWeather(next);
        }
      } finally {
        setIsRefreshingWeather(false);
      }
    },
    []
  );

  const refreshWeather = useCallback(async () => {
    await refreshWeatherForConfig(configRef.current);
  }, [refreshWeatherForConfig]);

  const updateConfig = useCallback((patch: Partial<ResponsiveUiConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      configRef.current = next;
      saveResponsiveUiConfig(next);
      return next;
    });
  }, []);

  const selectManualLocation = useCallback(
    async (loc: SavedLocation) => {
      setLocationError(null);
      const nextConfig = commitConfig({
        ...configRef.current,
        locationMode: 'manual',
        manualLocation: loc,
      });
      await refreshWeatherForConfig(nextConfig);
    },
    [commitConfig, refreshWeatherForConfig]
  );

  const enableAutoLocation = useCallback(async () => {
    setLocationError(null);
    const nextConfig = commitConfig({
      ...configRef.current,
      locationMode: 'auto',
    });
    await refreshWeatherForConfig(nextConfig);
  }, [commitConfig, refreshWeatherForConfig]);

  const enableManualLocation = useCallback(async () => {
    setLocationError(null);
    const nextConfig = commitConfig({
      ...configRef.current,
      locationMode: 'manual',
    });
    if (nextConfig.manualLocation) {
      await refreshWeatherForConfig(nextConfig);
    }
  }, [commitConfig, refreshWeatherForConfig]);

  const detectOneTimeLocation = useCallback(async () => {
    if (isDetectingRef.current) return;
    setLocationError(null);
    commitConfig({
      ...configRef.current,
      locationMode: 'once',
    });

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationError('Geolocation is not supported in this browser.');
      return;
    }

    isDetectingRef.current = true;
    setIsDetectingLocation(true);

    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000 });
      });
      const loc = await reverseGeocodeLocation(
        pos.coords.latitude,
        pos.coords.longitude,
        'Local'
      );
      const updatedConfig = commitConfig({
        ...configRef.current,
        locationMode: 'once',
        detectedLocation: loc,
      });
      setLocationError(null);
      await refreshWeatherForConfig(updatedConfig);
    } catch (err) {
      setLocationError(getGeolocationErrorMessage(err));
    } finally {
      isDetectingRef.current = false;
      setIsDetectingLocation(false);
    }
  }, [commitConfig, refreshWeatherForConfig]);

  const enableOneTimeLocation = useCallback(async () => {
    setLocationError(null);
    if (configRef.current.detectedLocation) {
      const nextConfig = commitConfig({
        ...configRef.current,
        locationMode: 'once',
      });
      await refreshWeatherForConfig(nextConfig);
      return;
    }

    await detectOneTimeLocation();
  }, [commitConfig, detectOneTimeLocation, refreshWeatherForConfig]);

  // Apply DOM attributes & glass surface tokens whenever Responsive UI mode is active
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (!isActive) {
      root.removeAttribute('data-mode');
      return;
    }
    root.setAttribute('data-mode', 'responsive-ui');
    root.setAttribute('data-theme', effectivePolarity);
    root.classList?.toggle('dark', effectivePolarity === 'dark');
    applyResponsiveUiPalette(effectivePolarity);
  }, [isActive, effectivePolarity]);

  // Visibility-aware minute-aligned solar clock ticker + TTL-gated 15-minute weather refresh
  useEffect(() => {
    if (!isActive) {
      isDetectingRef.current = false;
      setIsDetectingLocation(false);
      setLocationError(null);
      return;
    }
    setTickNow(new Date());

    const activeCfg = configRef.current;
    const cached = loadCachedWeather();
    const expectedCity =
      activeCfg.locationMode === 'manual'
        ? activeCfg.manualLocation?.name
        : activeCfg.locationMode === 'once'
          ? activeCfg.detectedLocation?.name
          : undefined;
    const matchesExpectedCity = !expectedCity || cached?.city === expectedCity;
    if (isWeatherCacheFresh(cached, Date.now(), WEATHER_CACHE_TTL_MS) && matchesExpectedCity) {
      if (cached) setWeather(cached);
    } else {
      void refreshWeatherForConfig(activeCfg);
    }

    let clockTimer: ReturnType<typeof setTimeout> | null = null;
    const clearClockTimer = () => {
      if (clockTimer !== null) {
        clearTimeout(clockTimer);
        clockTimer = null;
      }
    };
    const startClockTimer = () => {
      clearClockTimer();
      if (typeof document !== 'undefined' && document.hidden) return;
      clockTimer = setTimeout(() => {
        setTickNow(new Date());
        startClockTimer();
      }, getMsUntilNextMinute());
    };

    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        clearClockTimer();
        return;
      }
      setTickNow(new Date());
      startClockTimer();
    };

    startClockTimer();
    const weatherTimer = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        void refreshWeatherForConfig(configRef.current);
      }
    }, WEATHER_CACHE_TTL_MS);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleVisibilityOrFocus);
    }

    return () => {
      clearClockTimer();
      clearInterval(weatherTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleVisibilityOrFocus);
      }
    };
  }, [isActive, refreshWeatherForConfig]);

  const value = useMemo<ResponsiveUiContextValue>(
    () => ({
      isActive,
      isReducedMotion,
      config,
      weather,
      isRefreshingWeather,
      isDetectingLocation,
      locationError,
      autoTimeOfDay,
      timeOfDay,
      effectivePolarity,
      updateConfig,
      refreshWeather,
      selectManualLocation,
      enableAutoLocation,
      enableOneTimeLocation,
      detectOneTimeLocation,
      enableManualLocation,
    }),
    [
      isActive,
      isReducedMotion,
      config,
      weather,
      isRefreshingWeather,
      isDetectingLocation,
      locationError,
      autoTimeOfDay,
      timeOfDay,
      effectivePolarity,
      updateConfig,
      refreshWeather,
      selectManualLocation,
      enableAutoLocation,
      enableOneTimeLocation,
      detectOneTimeLocation,
      enableManualLocation,
    ]
  );

  return (
    <ResponsiveUiContext.Provider value={value}>{children}</ResponsiveUiContext.Provider>
  );
};
