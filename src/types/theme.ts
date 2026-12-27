export type ResolvedThemePolarity = 'light' | 'dark';
export type ThemeMode = 'light' | 'dark' | 'responsive-ui';

export interface ThemeTokens {
  '--bg-primary': string;
  '--bg-secondary': string;
  '--bg-tertiary'?: string;
  '--bg-hover': string;
  '--card-bg': string;
  '--card-border'?: string;
  '--modal-bg'?: string;
  '--modal-backdrop'?: string;
  '--input-bg'?: string;
  '--input-border'?: string;
  '--input-focus'?: string;
  '--text-primary': string;
  '--text-secondary': string;
  '--text-tertiary'?: string;
  '--border'?: string;
  '--border-light': string;
  '--accent': string;
  '--accent-hover': string;
  '--accent-fg'?: string;
  '--accent-text'?: string;
  '--accent-bg'?: string;
  '--focus-ring'?: string;
  '--focus-ring-offset'?: string;
  '--status-income-text'?: string;
  '--status-income-bg'?: string;
  '--status-expense-text'?: string;
  '--status-expense-bg'?: string;
  '--status-warning-text'?: string;
  '--status-info-text'?: string;
  '--status-accent-text'?: string;
  '--tag-bg': string;
  '--tag-text': string;
  '--danger'?: string;
  '--danger-hover'?: string;
  '--success'?: string;
  '--warning'?: string;
  '--scrollbar-thumb'?: string;
  '--toast-bg'?: string;
  '--toast-text'?: string;
  [key: `--${string}`]: string | undefined;
}

export interface ThemePreset {
  id: string;
  name: string;
  desc: string;
  dark: ThemeTokens;
  light: ThemeTokens;
  swatches: {
    dark: string[];
    light: string[];
  };
}

export type CategoryColors = Record<string, string>;

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface TagStyle {
  color: string;
  backgroundColor: string;
  borderColor: string;
}
