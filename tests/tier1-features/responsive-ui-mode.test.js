import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getThemeModule, resetDatabase } from '../helpers/setup.js';
import {
  calculateSolarTimeOfDay,
  getGeolocationErrorMessage,
  getLocationLocalTimeLabel,
  getMsUntilNextMinute,
  getSkyPolarity,
  isWeatherCacheFresh,
  loadResponsiveUiConfig,
  resolveCityName,
  reverseGeocodeLocation,
  saveResponsiveUiConfig,
  DEFAULT_RESPONSIVE_UI_CONFIG,
  RESPONSIVE_UI_CONFIG_KEY,
  WEATHER_CACHE_TTL_MS,
} from '../../src/responsive-ui/atmosphereService.ts';

describe('Tier 1: Responsive UI Mode & Solar Atmosphere', () => {
  beforeEach(async () => {
    await resetDatabase();
    localStorage.clear();
  });

  it('computes accurate solar phases from sunrise/sunset and UTC offset', () => {
    // Sunrise 06:00, Sunset 18:00, UTC+0
    const baseWeather = {
      temperature: 22,
      conditionCode: 0,
      conditionText: 'Clear sky',
      isDay: true,
      high: 25,
      low: 15,
      humidity: 55,
      windSpeed: 10,
      city: 'London',
      hourly: [],
      sunriseIso: '2026-12-03T06:00',
      sunsetIso: '2026-12-03T18:00',
      utcOffsetSeconds: 0,
    };

    assert.equal(calculateSolarTimeOfDay(baseWeather, new Date('2026-12-03T05:30:00Z')), 'dawn');
    assert.equal(calculateSolarTimeOfDay(baseWeather, new Date('2026-12-03T12:00:00Z')), 'day');
    assert.equal(calculateSolarTimeOfDay(baseWeather, new Date('2026-12-03T17:00:00Z')), 'goldenHour');
    assert.equal(calculateSolarTimeOfDay(baseWeather, new Date('2026-12-03T18:30:00Z')), 'dusk');
    assert.equal(calculateSolarTimeOfDay(baseWeather, new Date('2026-12-03T22:00:00Z')), 'night');
  });

  it('maps sky phases to surface polarity with night as the only dark polarity', () => {
    assert.equal(getSkyPolarity('dawn'), 'light');
    assert.equal(getSkyPolarity('day'), 'light');
    assert.equal(getSkyPolarity('goldenHour'), 'light');
    assert.equal(getSkyPolarity('dusk'), 'light');
    assert.equal(getSkyPolarity('night'), 'dark');
  });

  it('persists and merges Responsive UI configuration safely', () => {
    const initial = loadResponsiveUiConfig();
    assert.deepEqual(initial, DEFAULT_RESPONSIVE_UI_CONFIG);

    saveResponsiveUiConfig({
      ...initial,
      locationMode: 'manual',
      manualLocation: {
        name: 'Tokyo',
        country: 'Japan',
        lat: 35.6762,
        lon: 139.6503,
        timezone: 'Asia/Tokyo',
      },
      skyOverride: 'goldenHour',
      showAmbientHeader: true,
    });

    const reloaded = loadResponsiveUiConfig();
    assert.equal(reloaded.locationMode, 'manual');
    assert.equal(reloaded.manualLocation?.name, 'Tokyo');
    assert.equal(reloaded.skyOverride, 'goldenHour');
    assert.equal(reloaded.showAmbientHeader, true);
  });

  it('activates and deactivates data-mode="responsive-ui" via setThemeMode', async () => {
    const { setThemeMode, getStoredThemeMode } = await getThemeModule();

    saveResponsiveUiConfig({
      ...DEFAULT_RESPONSIVE_UI_CONFIG,
      skyOverride: 'dusk',
    });

    setThemeMode('responsive-ui');
    assert.equal(getStoredThemeMode(), 'responsive-ui');
    assert.equal(document.documentElement.getAttribute('data-mode'), 'responsive-ui');
    assert.equal(document.documentElement.getAttribute('data-theme'), 'light');

    saveResponsiveUiConfig({
      ...DEFAULT_RESPONSIVE_UI_CONFIG,
      skyOverride: 'night',
    });
    setThemeMode('responsive-ui');
    assert.equal(document.documentElement.getAttribute('data-theme'), 'dark');

    setThemeMode('dark');
    assert.equal(document.documentElement.getAttribute('data-mode'), null);
    assert.equal(document.documentElement.getAttribute('data-theme'), 'dark');
  });

  it('defaults detectedLocation to null and validates One-Time GPS config independently', () => {
    assert.equal(DEFAULT_RESPONSIVE_UI_CONFIG.detectedLocation, null);

    saveResponsiveUiConfig({
      ...DEFAULT_RESPONSIVE_UI_CONFIG,
      locationMode: 'once',
      manualLocation: {
        name: 'Tokyo',
        country: 'Japan',
        lat: 35.6762,
        lon: 139.6503,
      },
      detectedLocation: {
        name: 'Melbourne',
        region: 'Victoria',
        country: 'Australia',
        lat: -37.8136,
        lon: 144.9631,
      },
    });

    const reloaded = loadResponsiveUiConfig();
    assert.equal(reloaded.locationMode, 'once');
    assert.equal(reloaded.manualLocation?.name, 'Tokyo');
    assert.equal(reloaded.detectedLocation?.name, 'Melbourne');
    assert.equal(reloaded.detectedLocation?.region, 'Victoria');

    localStorage.setItem(
      RESPONSIVE_UI_CONFIG_KEY,
      JSON.stringify({
        locationMode: 'invalid-mode',
        manualLocation: { name: '', lat: 10, lon: 20 },
        detectedLocation: { name: 'Sydney', lat: 'NaN', lon: 151.2093 },
      })
    );

    const sanitized = loadResponsiveUiConfig();
    assert.equal(sanitized.locationMode, 'auto');
    assert.equal(sanitized.manualLocation, null);
    assert.equal(sanitized.detectedLocation, null);
  });

  it('reverse-geocodes coordinates and resolves city name with safe fallbacks', async () => {
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = async () => ({
        ok: true,
        json: async () => ({
          city: 'Melbourne',
          principalSubdivision: 'Victoria',
          countryName: 'Australia',
        }),
      });

      const loc = await reverseGeocodeLocation(-37.8136, 144.9631, 'Local');
      assert.deepEqual(loc, {
        name: 'Melbourne',
        region: 'Victoria',
        country: 'Australia',
        lat: -37.8136,
        lon: 144.9631,
      });

      const city = await resolveCityName(-37.8136, 144.9631, 'Local');
      assert.equal(city, 'Melbourne');

      globalThis.fetch = async () => ({
        ok: true,
        json: async () => ({
          city: 'Singapore',
          principalSubdivision: 'Singapore',
          countryName: 'Singapore',
        }),
      });

      const sameRegionLoc = await reverseGeocodeLocation(1.3521, 103.8198, 'Local');
      assert.equal(sameRegionLoc.region, undefined);
      assert.equal(sameRegionLoc.name, 'Singapore');

      globalThis.fetch = async () => ({ ok: false });
      const httpFallback = await reverseGeocodeLocation(10, 20, 'Fallback City');
      assert.deepEqual(httpFallback, { name: 'Fallback City', lat: 10, lon: 20 });

      globalThis.fetch = async () => {
        throw new Error('Network error');
      };
      const errorFallback = await reverseGeocodeLocation(10, 20, 'Offline City');
      assert.deepEqual(errorFallback, { name: 'Offline City', lat: 10, lon: 20 });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('maps geolocation error codes to user-friendly messages', () => {
    assert.equal(
      getGeolocationErrorMessage({ code: 1 }),
      'Location permission denied. Allow access and try again.'
    );
    assert.equal(
      getGeolocationErrorMessage({ code: 2 }),
      'Location unavailable. Please check device location settings.'
    );
    assert.equal(
      getGeolocationErrorMessage({ code: 3 }),
      'Location request timed out. Please try again.'
    );
    assert.equal(
      getGeolocationErrorMessage(new Error('unknown')),
      'Unable to detect your location.'
    );
  });

  it('caches weather TTL checks, aligns minute ticks, formats cached local time, caches reverse geocoding only on ok, and pauses hidden-tab atmosphere (#11A)', async () => {
    const nowMs = 1_700_000_000_000;
    assert.equal(isWeatherCacheFresh({ fetchedAt: nowMs - 1000 }, nowMs, WEATHER_CACHE_TTL_MS), true);
    assert.equal(isWeatherCacheFresh({ fetchedAt: nowMs - WEATHER_CACHE_TTL_MS - 1 }, nowMs, WEATHER_CACHE_TTL_MS), false);
    assert.equal(isWeatherCacheFresh({ fetchedAt: nowMs + 1000 }, nowMs, WEATHER_CACHE_TTL_MS), false);
    assert.equal(isWeatherCacheFresh(null, nowMs), false);

    assert.equal(getMsUntilNextMinute(60_000), 60_000);
    assert.equal(getMsUntilNextMinute(60_000 + 15_000), 45_000);

    const utcLabel = getLocationLocalTimeLabel(0, new Date('2026-12-03T14:05:00Z'));
    assert.ok(utcLabel.day.length > 0);
    assert.equal(utcLabel.monthDay, 'Dec 3');
    assert.equal(utcLabel.time, '2:05 PM');

    const localLabel = getLocationLocalTimeLabel(undefined, new Date('2026-12-03T14:05:00Z'));
    assert.ok(localLabel.day.length > 0 && localLabel.monthDay.length > 0 && localLabel.time.length > 0);

    // Verify reverseGeocodeLocation caches ok responses and never caches failures
    const originalFetch = globalThis.fetch;
    let fetchCount = 0;
    try {
      globalThis.fetch = async () => {
        fetchCount++;
        return {
          ok: true,
          json: async () => ({ city: 'Hobart', principalSubdivision: 'Tasmania', countryName: 'Australia' }),
        };
      };
      const first = await reverseGeocodeLocation(-42.8821, 147.3272, 'Local');
      const second = await reverseGeocodeLocation(-42.8821, 147.3272, 'Local');
      assert.equal(first.name, 'Hobart');
      assert.equal(second.name, 'Hobart');
      assert.equal(fetchCount, 1, 'Successful reverse geocode should be served from cache on second call');

      globalThis.fetch = async () => {
        fetchCount++;
        return { ok: false };
      };
      const fail1 = await reverseGeocodeLocation(12.34, 56.78, 'Fallback');
      const fail2 = await reverseGeocodeLocation(12.34, 56.78, 'Fallback');
      assert.equal(fail1.name, 'Fallback');
      assert.equal(fail2.name, 'Fallback');
      assert.equal(fetchCount, 3, 'Failed reverse geocode responses must not be cached');
    } finally {
      globalThis.fetch = originalFetch;
    }

    const ruiCss = fs.readFileSync(path.resolve(process.cwd(), 'src/responsive-ui/responsive-ui.css'), 'utf8');
    assert.ok(ruiCss.includes('.rui-atmosphere[data-paused="true"] *'), 'CSS must pause atmosphere animations when hidden');
    assert.ok(ruiCss.includes('animation-play-state: paused'), 'CSS pause rule must set animation-play-state: paused');

    const bannerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/responsive-ui/ResponsiveAmbientBanner.tsx'), 'utf8');
    assert.equal(bannerSrc.includes('setInterval('), false, 'ResponsiveAmbientBanner must not use 1-second setInterval');
    assert.ok(bannerSrc.includes('getMsUntilNextMinute'), 'ResponsiveAmbientBanner must align to minute boundary');

    const atmoSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/responsive-ui/ResponsiveAtmosphere.tsx'), 'utf8');
    assert.ok(atmoSrc.includes('React.memo'), 'ResponsiveAtmosphere must be wrapped in React.memo');
    assert.ok(atmoSrc.includes('data-paused='), 'ResponsiveAtmosphere must toggle data-paused on hidden tabs');
  });
});
