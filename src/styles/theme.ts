import type { ThemeTokens, ThemePreset, ThemeMode, ResolvedThemePolarity, RgbColor } from '../types/theme';
import {
  SKY_PALETTES,
  calculateSolarTimeOfDay,
  getResponsiveSurfaceTokens,
  getSkyPolarity,
  loadCachedWeather,
  loadResponsiveUiConfig,
} from '../responsive-ui/atmosphereService';

export const THEME_KEY = 'app_theme';
export const ACTIVE_PRESET_KEY = 'app_active_preset';
export const CUSTOM_THEME_KEY = 'app_custom_colors';
export const TAG_COLORS_KEY = 'app_tag_colors';

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'default',
    name: 'Modern Apple',
    desc: 'Clean porcelain slate & sleek dark glassmorphism',
    dark: {
      '--bg-primary': '#0d0d0f',
      '--bg-secondary': '#1c1c1e',
      '--bg-tertiary': '#2c2c2e',
      '--card-bg': '#1c1c1e',
      '--card-border': '#2c2c2e',
      '--bg-hover': '#3a3a3c',
      '--text-primary': '#f5f5f7',
      '--text-secondary': '#a1a1a6',
      '--text-tertiary': '#8e8e93',
      '--border': '#7a7a80',
      '--border-light': '#2c2c2e',
      '--input-border': '#76767a',
      '--accent': '#0a84ff',
      '--accent-hover': '#409cff',
      '--accent-fg': '#09090b',
      '--accent-text': '#409cff',
      '--accent-bg': 'rgba(10,132,255,0.12)',
      '--focus-ring': '#60a5fa',
      '--focus-ring-offset': '#0d0d0f',
      '--tag-bg': 'rgba(10,132,255,0.15)',
      '--tag-text': '#409cff'
    },
    light: {
      '--bg-primary': '#f5f5f7',
      '--bg-secondary': '#ffffff',
      '--bg-tertiary': '#f0f0f2',
      '--card-bg': '#ffffff',
      '--card-border': '#e5e5ea',
      '--bg-hover': '#e8e8ec',
      '--text-primary': '#1d1d1f',
      '--text-secondary': '#6e6e73',
      '--text-tertiary': '#636366',
      '--border': '#76767c',
      '--border-light': '#e5e5ea',
      '--input-border': '#76767a',
      '--accent': '#0071e3',
      '--accent-hover': '#0077ed',
      '--accent-fg': '#ffffff',
      '--accent-text': '#0066cc',
      '--accent-bg': 'rgba(0,113,227,0.08)',
      '--focus-ring': '#005fcc',
      '--focus-ring-offset': '#f5f5f7',
      '--tag-bg': 'rgba(0,113,227,0.1)',
      '--tag-text': '#0066cc'
    },
    swatches: {
      dark: ['#0d0d0f', '#1c1c1e', '#0a84ff', '#f5f5f7'],
      light: ['#f5f5f7', '#ffffff', '#0071e3', '#1d1d1f']
    }
  },
  {
    id: 'midnight-sapphire',
    name: 'Ocean Sapphire',
    desc: 'Deep navy obsidian & crisp polar azure',
    dark: {
      '--bg-primary': '#0b1329',
      '--bg-secondary': '#111c44',
      '--bg-tertiary': '#152259',
      '--card-bg': '#152259',
      '--card-border': '#1e2f75',
      '--bg-hover': '#1e2f75',
      '--text-primary': '#f0f9ff',
      '--text-secondary': '#94a3b8',
      '--text-tertiary': '#94a3b8',
      '--border': '#7b8ca8',
      '--border-light': '#1e293b',
      '--input-border': '#7b8ca8',
      '--accent': '#38bdf8',
      '--accent-hover': '#7dd3fc',
      '--accent-fg': '#09090b',
      '--accent-text': '#38bdf8',
      '--accent-bg': 'rgba(56,189,248,0.12)',
      '--focus-ring': '#7dd3fc',
      '--focus-ring-offset': '#0b1329',
      '--tag-bg': 'rgba(56,189,248,0.15)',
      '--tag-text': '#38bdf8'
    },
    light: {
      '--bg-primary': '#f0f7ff',
      '--bg-secondary': '#ffffff',
      '--bg-tertiary': '#e0f0fe',
      '--card-bg': '#ffffff',
      '--card-border': '#d0e5f9',
      '--bg-hover': '#e0f0fe',
      '--text-primary': '#0c2744',
      '--text-secondary': '#486581',
      '--text-tertiary': '#486581',
      '--border': '#5b7694',
      '--border-light': '#d0e5f9',
      '--input-border': '#5b7694',
      '--accent': '#0369a1',
      '--accent-hover': '#075985',
      '--accent-fg': '#ffffff',
      '--accent-text': '#0369a1',
      '--accent-bg': 'rgba(3,105,161,0.08)',
      '--focus-ring': '#0369a1',
      '--focus-ring-offset': '#f0f7ff',
      '--tag-bg': 'rgba(3,105,161,0.12)',
      '--tag-text': '#0369a1'
    },
    swatches: {
      dark: ['#0b1329', '#152259', '#38bdf8', '#f0f9ff'],
      light: ['#f0f7ff', '#ffffff', '#0369a1', '#0c2744']
    }
  },
  {
    id: 'cyberpunk-neon',
    name: 'Cyberpunk Neon',
    desc: 'Onyx night & vivid fuchsia / magenta',
    dark: {
      '--bg-primary': '#09090b',
      '--bg-secondary': '#18181b',
      '--bg-tertiary': '#27272a',
      '--card-bg': '#18181b',
      '--card-border': '#27272a',
      '--bg-hover': '#27272a',
      '--text-primary': '#fafafa',
      '--text-secondary': '#a1a1aa',
      '--text-tertiary': '#a1a1aa',
      '--border': '#7c7c84',
      '--border-light': '#27272a',
      '--input-border': '#7c7c84',
      '--accent': '#ec4899',
      '--accent-hover': '#f472b6',
      '--accent-fg': '#09090b',
      '--accent-text': '#f472b6',
      '--accent-bg': 'rgba(236,72,153,0.12)',
      '--focus-ring': '#f472b6',
      '--focus-ring-offset': '#09090b',
      '--tag-bg': 'rgba(236,72,153,0.18)',
      '--tag-text': '#f472b6'
    },
    light: {
      '--bg-primary': '#fdf4f8',
      '--bg-secondary': '#ffffff',
      '--bg-tertiary': '#fce7f3',
      '--card-bg': '#ffffff',
      '--card-border': '#fbcfe8',
      '--bg-hover': '#fce7f3',
      '--text-primary': '#3f0c2c',
      '--text-secondary': '#831843',
      '--text-tertiary': '#831843',
      '--border': '#8b5e75',
      '--border-light': '#fbcfe8',
      '--input-border': '#8b5e75',
      '--accent': '#db2777',
      '--accent-hover': '#be185d',
      '--accent-fg': '#ffffff',
      '--accent-text': '#be185d',
      '--accent-bg': 'rgba(219,39,119,0.08)',
      '--focus-ring': '#be185d',
      '--focus-ring-offset': '#fdf4f8',
      '--tag-bg': 'rgba(219,39,119,0.12)',
      '--tag-text': '#be185d'
    },
    swatches: {
      dark: ['#09090b', '#18181b', '#ec4899', '#fafafa'],
      light: ['#fdf4f8', '#ffffff', '#db2777', '#3f0c2c']
    }
  },
  {
    id: 'emerald-forest',
    name: 'Emerald Forest',
    desc: 'Deep pine woods & fresh botanical sage',
    dark: {
      '--bg-primary': '#041c14',
      '--bg-secondary': '#062c20',
      '--bg-tertiary': '#0b3b2c',
      '--card-bg': '#0b3b2c',
      '--card-border': '#124e3c',
      '--bg-hover': '#124e3c',
      '--text-primary': '#ecfdf5',
      '--text-secondary': '#a7f3d0',
      '--text-tertiary': '#86efac',
      '--border': '#689e89',
      '--border-light': '#064e3b',
      '--input-border': '#689e89',
      '--accent': '#10b981',
      '--accent-hover': '#34d399',
      '--accent-fg': '#09090b',
      '--accent-text': '#34d399',
      '--accent-bg': 'rgba(16,185,129,0.12)',
      '--focus-ring': '#34d399',
      '--focus-ring-offset': '#041c14',
      '--tag-bg': 'rgba(16,185,129,0.18)',
      '--tag-text': '#34d399'
    },
    light: {
      '--bg-primary': '#f0fdf4',
      '--bg-secondary': '#ffffff',
      '--bg-tertiary': '#dcfce7',
      '--card-bg': '#ffffff',
      '--card-border': '#bbf7d0',
      '--bg-hover': '#dcfce7',
      '--text-primary': '#064e3b',
      '--text-secondary': '#047857',
      '--text-tertiary': '#047857',
      '--border': '#4d7c68',
      '--border-light': '#bbf7d0',
      '--input-border': '#4d7c68',
      '--accent': '#047857',
      '--accent-hover': '#065f46',
      '--accent-fg': '#ffffff',
      '--accent-text': '#047857',
      '--accent-bg': 'rgba(4,120,87,0.08)',
      '--focus-ring': '#047857',
      '--focus-ring-offset': '#f0fdf4',
      '--tag-bg': 'rgba(4,120,87,0.12)',
      '--tag-text': '#047857'
    },
    swatches: {
      dark: ['#041c14', '#0b3b2c', '#10b981', '#ecfdf5'],
      light: ['#f0fdf4', '#ffffff', '#047857', '#064e3b']
    }
  },
  {
    id: 'sunset-amber',
    name: 'Sunset Amber',
    desc: 'Volcanic charcoal & warm coral sand',
    dark: {
      '--bg-primary': '#1c1917',
      '--bg-secondary': '#292524',
      '--bg-tertiary': '#44403c',
      '--card-bg': '#292524',
      '--card-border': '#44403c',
      '--bg-hover': '#44403c',
      '--text-primary': '#fafaf9',
      '--text-secondary': '#a8a29e',
      '--text-tertiary': '#a8a29e',
      '--border': '#8f8780',
      '--border-light': '#44403c',
      '--input-border': '#8f8780',
      '--accent': '#f97316',
      '--accent-hover': '#fb923c',
      '--accent-fg': '#09090b',
      '--accent-text': '#fb923c',
      '--accent-bg': 'rgba(249,115,22,0.12)',
      '--focus-ring': '#fb923c',
      '--focus-ring-offset': '#1c1917',
      '--tag-bg': 'rgba(249,115,22,0.18)',
      '--tag-text': '#fb923c'
    },
    light: {
      '--bg-primary': '#fff7ed',
      '--bg-secondary': '#ffffff',
      '--bg-tertiary': '#ffedd5',
      '--card-bg': '#ffffff',
      '--card-border': '#fed7aa',
      '--bg-hover': '#ffedd5',
      '--text-primary': '#431407',
      '--text-secondary': '#9a3412',
      '--text-tertiary': '#9a3412',
      '--border': '#8c6d56',
      '--border-light': '#fed7aa',
      '--input-border': '#8c6d56',
      '--accent': '#c2410c',
      '--accent-hover': '#9a3412',
      '--accent-fg': '#ffffff',
      '--accent-text': '#c2410c',
      '--accent-bg': 'rgba(194,65,12,0.08)',
      '--focus-ring': '#c2410c',
      '--focus-ring-offset': '#fff7ed',
      '--tag-bg': 'rgba(194,65,12,0.12)',
      '--tag-text': '#c2410c'
    },
    swatches: {
      dark: ['#1c1917', '#292524', '#f97316', '#fafaf9'],
      light: ['#fff7ed', '#ffffff', '#c2410c', '#431407']
    }
  },
  {
    id: 'rose-velvet',
    name: 'Rose Velvet',
    desc: 'Plum midnight & delicate blush rosé',
    dark: {
      '--bg-primary': '#1a101f',
      '--bg-secondary': '#291830',
      '--bg-tertiary': '#3d2348',
      '--card-bg': '#291830',
      '--card-border': '#4c1d35',
      '--bg-hover': '#3d2348',
      '--text-primary': '#fff1f2',
      '--text-secondary': '#fda4af',
      '--text-tertiary': '#fda4af',
      '--border': '#9c7082',
      '--border-light': '#4c1d35',
      '--input-border': '#9c7082',
      '--accent': '#f43f5e',
      '--accent-hover': '#fb7185',
      '--accent-fg': '#09090b',
      '--accent-text': '#fb7185',
      '--accent-bg': 'rgba(244,63,94,0.12)',
      '--focus-ring': '#fb7185',
      '--focus-ring-offset': '#1a101f',
      '--tag-bg': 'rgba(244,63,94,0.18)',
      '--tag-text': '#fb7185'
    },
    light: {
      '--bg-primary': '#fff1f2',
      '--bg-secondary': '#ffffff',
      '--bg-tertiary': '#ffe4e6',
      '--card-bg': '#ffffff',
      '--card-border': '#fecdd3',
      '--bg-hover': '#ffe4e6',
      '--text-primary': '#4c0519',
      '--text-secondary': '#9f1239',
      '--text-tertiary': '#9f1239',
      '--border': '#916270',
      '--border-light': '#fecdd3',
      '--input-border': '#916270',
      '--accent': '#e11d48',
      '--accent-hover': '#be123c',
      '--accent-fg': '#ffffff',
      '--accent-text': '#be123c',
      '--accent-bg': 'rgba(225,29,72,0.08)',
      '--focus-ring': '#be123c',
      '--focus-ring-offset': '#fff1f2',
      '--tag-bg': 'rgba(225,29,72,0.12)',
      '--tag-text': '#be123c'
    },
    swatches: {
      dark: ['#1a101f', '#291830', '#f43f5e', '#fff1f2'],
      light: ['#fff1f2', '#ffffff', '#e11d48', '#4c0519']
    }
  },
  {
    id: 'nordic-frost',
    name: 'Nordic Frost',
    desc: 'Polar slate & icy Scandinavian breeze',
    dark: {
      '--bg-primary': '#242933',
      '--bg-secondary': '#2e3440',
      '--bg-tertiary': '#3b4252',
      '--card-bg': '#2e3440',
      '--card-border': '#3b4252',
      '--bg-hover': '#3b4252',
      '--text-primary': '#eceff4',
      '--text-secondary': '#d8dee9',
      '--text-tertiary': '#cbd5e1',
      '--border': '#8591a6',
      '--border-light': '#3b4252',
      '--input-border': '#8591a6',
      '--accent': '#88c0d0',
      '--accent-hover': '#81a1c1',
      '--accent-fg': '#09090b',
      '--accent-text': '#88c0d0',
      '--accent-bg': 'rgba(136,192,208,0.12)',
      '--focus-ring': '#88c0d0',
      '--focus-ring-offset': '#242933',
      '--tag-bg': 'rgba(136,192,208,0.18)',
      '--tag-text': '#88c0d0'
    },
    light: {
      '--bg-primary': '#f4f6f9',
      '--bg-secondary': '#ffffff',
      '--bg-tertiary': '#e5e9f0',
      '--card-bg': '#ffffff',
      '--card-border': '#d8dee9',
      '--bg-hover': '#e5e9f0',
      '--text-primary': '#2e3440',
      '--text-secondary': '#4c566a',
      '--text-tertiary': '#4c566a',
      '--border': '#64748b',
      '--border-light': '#d8dee9',
      '--input-border': '#64748b',
      '--accent': '#43638a',
      '--accent-hover': '#365173',
      '--accent-fg': '#ffffff',
      '--accent-text': '#43638a',
      '--accent-bg': 'rgba(67,99,138,0.08)',
      '--focus-ring': '#43638a',
      '--focus-ring-offset': '#f4f6f9',
      '--tag-bg': 'rgba(67,99,138,0.12)',
      '--tag-text': '#43638a'
    },
    swatches: {
      dark: ['#242933', '#2e3440', '#88c0d0', '#eceff4'],
      light: ['#f4f6f9', '#ffffff', '#43638a', '#2e3440']
    }
  }
];

export function hexToRgb(hex?: string | null): RgbColor | null {
  if (!hex) return null;
  let clean = hex.replace('#', '');
  if (clean.length === 3) clean = clean.split('').map(c => c + c).join('');
  if (clean.length !== 6) return null;
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return null;
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

export function rgbToHex(r: number, g: number, b: number): string {
  return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
}

function channelToLinear(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function getRelativeLuminance(rgb: RgbColor): number {
  return 0.2126 * channelToLinear(rgb.r) + 0.7152 * channelToLinear(rgb.g) + 0.0722 * channelToLinear(rgb.b);
}

function getContrastRatioFromLum(l1: number, l2: number): number {
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** Picks the higher-contrast foreground ink (#09090b or #ffffff) for any accent hex. */
export function getAccessibleAccentForeground(hex: string): '#09090b' | '#ffffff' {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#ffffff';
  const bgLum = getRelativeLuminance(rgb);
  const darkLum = getRelativeLuminance({ r: 9, g: 9, b: 11 });
  const lightLum = 1;
  return getContrastRatioFromLum(darkLum, bgLum) >= getContrastRatioFromLum(lightLum, bgLum)
    ? '#09090b'
    : '#ffffff';
}

export function getStoredThemeMode(): ThemeMode {
  try {
    if (typeof localStorage === 'undefined') return 'dark';
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'responsive-ui') {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

export function resolveThemePolarity(mode: ThemeMode): ResolvedThemePolarity {
  if (mode === 'light' || mode === 'dark') return mode;
  const cfg = loadResponsiveUiConfig();
  if (cfg.skyOverride !== 'auto') {
    return getSkyPolarity(cfg.skyOverride);
  }
  const cached = loadCachedWeather();
  const phase = calculateSolarTimeOfDay(cached);
  return getSkyPolarity(phase);
}

export function getActivePreset(): ThemePreset {
  const id = localStorage.getItem(ACTIVE_PRESET_KEY) || 'default';
  return THEME_PRESETS.find(p => p.id === id) || THEME_PRESETS[0];
}

export function applyCustomThemeProperties(colorsObj?: Partial<ThemeTokens> | Record<string, string | undefined> | null): void {
  if (!colorsObj) return;
  const root = document.documentElement;
  const cardBg = (colorsObj as Record<string, string | undefined>)['--card-bg'] || root.style.getPropertyValue('--card-bg').trim();
  const bgPrimary = (colorsObj as Record<string, string | undefined>)['--bg-primary'] || root.style.getPropertyValue('--bg-primary').trim();
  const cardBgRgb = hexToRgb(cardBg);
  const bgPrimaryRgb = hexToRgb(bgPrimary);

  Object.entries(colorsObj).forEach(([prop, val]) => {
    if (!val) return;

    if ((prop === '--accent-text' || prop === '--tag-text') && cardBgRgb) {
      const fgRgb = hexToRgb(val);
      if (fgRgb && getContrastRatioFromLum(getRelativeLuminance(fgRgb), getRelativeLuminance(cardBgRgb)) < 4.5) {
        return;
      }
    }

    if (prop === '--focus-ring' && bgPrimaryRgb) {
      const ringRgb = hexToRgb(val);
      if (ringRgb && getContrastRatioFromLum(getRelativeLuminance(ringRgb), getRelativeLuminance(bgPrimaryRgb)) < 3.0) {
        return;
      }
    }

    root.style.setProperty(prop, val);
  });

  const customAccent = (colorsObj as Record<string, string | undefined>)['--accent'];
  const customAccentRgb = hexToRgb(customAccent);
  if (customAccent && customAccentRgb) {
    const providedFg = (colorsObj as Record<string, string | undefined>)['--accent-fg'];
    const providedFgRgb = hexToRgb(providedFg);
    const hasAccessibleFg =
      providedFg &&
      providedFgRgb &&
      getContrastRatioFromLum(
        getRelativeLuminance(providedFgRgb),
        getRelativeLuminance(customAccentRgb)
      ) >= 4.5;

    if (!hasAccessibleFg) {
      root.style.setProperty('--accent-fg', getAccessibleAccentForeground(customAccent));
    }
  }
}

export function applyResponsiveUiPalette(polarity: ResolvedThemePolarity): void {
  const root = document.documentElement;
  const tokens = getResponsiveSurfaceTokens(polarity);
  Object.entries(tokens).forEach(([prop, val]) => {
    if (val) root.style.setProperty(prop, val);
  });

  try {
    const custom = localStorage.getItem(CUSTOM_THEME_KEY);
    if (custom) applyCustomThemeProperties(JSON.parse(custom));
  } catch {}
}

export function applyPresetPaletteForMode(mode: ThemeMode = 'dark'): void {
  if (mode === 'responsive-ui') {
    applyResponsiveUiPalette(resolveThemePolarity('responsive-ui'));
    return;
  }
  const preset = getActivePreset();
  const colors = preset[mode] || preset.dark;
  const root = document.documentElement;
  Object.entries(colors).forEach(([prop, val]) => {
    if (val) root.style.setProperty(prop, val);
  });

  // Apply saved custom overrides if any
  try {
    const custom = localStorage.getItem(CUSTOM_THEME_KEY);
    if (custom) applyCustomThemeProperties(JSON.parse(custom));
  } catch {}
}

export function setThemeMode(mode: ThemeMode): ThemeMode {
  const root = document.documentElement;
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {}

  if (mode === 'responsive-ui') {
    const polarity = resolveThemePolarity('responsive-ui');
    root.setAttribute('data-mode', 'responsive-ui');
    root.setAttribute('data-theme', polarity);
    root.classList?.toggle('dark', polarity === 'dark');
    applyResponsiveUiPalette(polarity);
  } else {
    root.removeAttribute('data-mode');
    root.setAttribute('data-theme', mode);
    root.classList?.toggle('dark', mode === 'dark');
    applyPresetPaletteForMode(mode);
  }
  return mode;
}

export function initTheme(): ThemeMode {
  const savedMode = getStoredThemeMode();
  return setThemeMode(savedMode);
}

export function toggleThemeMode(): ThemeMode {
  const current = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  const next: ResolvedThemePolarity = current === 'dark' ? 'light' : 'dark';
  return setThemeMode(next) as ResolvedThemePolarity;
}

export function cycleThemeMode(): ThemeMode {
  const current = getStoredThemeMode();
  const next: ThemeMode =
    current === 'dark' ? 'light' : current === 'light' ? 'responsive-ui' : 'dark';
  return setThemeMode(next);
}

export { SKY_PALETTES };
