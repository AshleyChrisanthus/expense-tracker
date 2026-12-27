import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getThemeModule, resetDatabase } from '../helpers/setup.js';
import {
  DEFAULT_RESPONSIVE_UI_CONFIG,
  getResponsiveSurfaceTokens,
  loadResponsiveUiConfig,
  prefersReducedMotion,
  saveResponsiveUiConfig,
} from '../../src/responsive-ui/atmosphereService.ts';
import { generateQrSvg } from '../../src/services/sync/qr.ts';

const rootDir = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(rootDir, rel), 'utf8');
}

function hexToRgbTuple(hex) {
  assert.ok(typeof hex === 'string' && hex.trim().length > 0, `Expected hex string, got "${hex}"`);
  const clean = hex.trim().replace(/^#/, '');
  const normalized = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  assert.match(normalized, /^[0-9a-fA-F]{6}$/, `Expected 6-digit hex color, got "${hex}"`);
  const intVal = parseInt(normalized, 16);
  return [(intVal >> 16) & 255, (intVal >> 8) & 255, intVal & 255];
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgbTuple(hex).map(v => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function parseCssVars(cssBlock) {
  const vars = {};
  const re = /(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;
  let m;
  while ((m = re.exec(cssBlock))) {
    vars[m[1]] = m[2].trim();
  }
  return vars;
}

const MODAL_FILES = [
  'src/components/TransactionModal.tsx',
  'src/components/ThemeModal.tsx',
  'src/components/SyncModal.tsx',
  'src/components/PaymentModesModal.tsx',
  'src/components/KeepExportModal.tsx',
  'src/components/BannersModal.tsx',
  'src/components/ImportExportModal.tsx',
  'src/components/CategoriesModal.tsx',
  'src/components/RepeatDateModal.tsx',
  'src/components/mobile/FilterSheetModal.tsx',
];

describe('Tier 1: WCAG 2.2 Accessibility & Contrast Regression Suite', () => {
  beforeEach(async () => {
    await resetDatabase();
    localStorage.clear();
  });

  it('base dark (:root) and light ([data-theme="light"]) CSS tokens meet WCAG 2.2 AA contrast', () => {
    const css = read('src/index.css');
    const rootMatch = css.match(/:root\s*\{([^}]+)\}/);
    const lightMatch = css.match(/\[data-theme="light"\]\s*\{([^}]+)\}/);
    assert.ok(rootMatch, 'Missing :root token block in src/index.css');
    assert.ok(lightMatch, 'Missing [data-theme="light"] token block in src/index.css');

    const blocks = [
      { label: 'dark', vars: parseCssVars(rootMatch[1]) },
      { label: 'light', vars: parseCssVars(lightMatch[1]) },
    ];

    for (const { label, vars } of blocks) {
      const textTokens = [
        '--text-primary',
        '--text-secondary',
        '--text-tertiary',
        '--accent-text',
        '--tag-text',
        '--status-income-text',
        '--status-expense-text',
        '--status-warning-text',
        '--status-info-text',
        '--status-accent-text',
      ];
      for (const token of textTokens) {
        const ratio = contrastRatio(vars[token], vars['--card-bg']);
        assert.ok(ratio >= 4.5, `${label} ${token} (${vars[token]}) on --card-bg (${vars['--card-bg']}) = ${ratio.toFixed(2)} < 4.5`);
      }

      const tertOnBg = contrastRatio(vars['--text-tertiary'], vars['--bg-primary']);
      assert.ok(tertOnBg >= 4.5, `${label} --text-tertiary on --bg-primary = ${tertOnBg.toFixed(2)} < 4.5`);

      const accentFgRatio = contrastRatio(vars['--accent-fg'], vars['--accent']);
      assert.ok(accentFgRatio >= 4.5, `${label} --accent-fg on --accent = ${accentFgRatio.toFixed(2)} < 4.5`);

      for (const borderToken of ['--input-border', '--border']) {
        const onCard = contrastRatio(vars[borderToken], vars['--card-bg']);
        const onBg = contrastRatio(vars[borderToken], vars['--bg-primary']);
        assert.ok(onCard >= 3.0, `${label} ${borderToken} on --card-bg = ${onCard.toFixed(2)} < 3.0`);
        assert.ok(onBg >= 3.0, `${label} ${borderToken} on --bg-primary = ${onBg.toFixed(2)} < 3.0`);
      }

      const focusRatio = contrastRatio(vars['--focus-ring'], vars['--bg-primary']);
      assert.ok(focusRatio >= 3.0, `${label} --focus-ring on --bg-primary = ${focusRatio.toFixed(2)} < 3.0`);
    }
  });

  it('all 7 THEME_PRESETS, getAccessibleAccentForeground(), and Responsive UI polarities pass WCAG 2.2 AA contrast', async () => {
    const { THEME_PRESETS, getAccessibleAccentForeground } = await getThemeModule();
    assert.equal(THEME_PRESETS.length, 7);

    for (const preset of THEME_PRESETS) {
      for (const polarity of ['dark', 'light']) {
        const vars = preset[polarity];
        const label = `${preset.id}.${polarity}`;
        assert.ok(contrastRatio(vars['--accent-fg'], vars['--accent']) >= 4.5, `${label} --accent-fg on --accent`);
        assert.ok(contrastRatio(vars['--accent-text'], vars['--card-bg']) >= 4.5, `${label} --accent-text on --card-bg`);
        assert.ok(contrastRatio(vars['--tag-text'], vars['--card-bg']) >= 4.5, `${label} --tag-text on --card-bg`);
        assert.ok(contrastRatio(vars['--text-tertiary'], vars['--card-bg']) >= 4.5, `${label} --text-tertiary on --card-bg`);
        assert.ok(contrastRatio(vars['--input-border'], vars['--card-bg']) >= 3.0, `${label} --input-border on --card-bg`);
        assert.ok(contrastRatio(vars['--border'], vars['--card-bg']) >= 3.0, `${label} --border on --card-bg`);
        assert.ok(contrastRatio(vars['--focus-ring'], vars['--bg-primary']) >= 3.0, `${label} --focus-ring on --bg-primary`);
      }
    }

    const edgeAccents = ['#ffff00', '#88c0d0', '#38bdf8', '#000000', '#0071e3', '#be185d'];
    for (const hex of edgeAccents) {
      const fg = getAccessibleAccentForeground(hex);
      const ratio = contrastRatio(fg, hex);
      assert.ok(ratio >= 4.5, `getAccessibleAccentForeground(${hex}) returned ${fg} with contrast ${ratio.toFixed(2)} < 4.5`);
    }

    for (const polarity of ['dark', 'light']) {
      const vars = getResponsiveSurfaceTokens(polarity);
      const label = `responsive-ui.${polarity}`;
      assert.ok(contrastRatio(vars['--accent-fg'], vars['--accent']) >= 4.5, `${label} --accent-fg on --accent`);
      assert.ok(contrastRatio(vars['--accent-text'], vars['--card-bg']) >= 4.5, `${label} --accent-text on --card-bg`);
      assert.ok(contrastRatio(vars['--text-tertiary'], vars['--card-bg']) >= 4.5, `${label} --text-tertiary on --card-bg`);
      assert.ok(contrastRatio(vars['--input-border'], vars['--card-bg']) >= 3.0, `${label} --input-border on --card-bg`);
      assert.ok(contrastRatio(vars['--border'], vars['--card-bg']) >= 3.0, `${label} --border on --card-bg`);
    }

    assert.equal(prefersReducedMotion(), false);
    assert.deepEqual(loadResponsiveUiConfig(), DEFAULT_RESPONSIVE_UI_CONFIG);
  });

  it('src/index.css and src/responsive-ui/responsive-ui.css preserve accessibility CSS invariants', () => {
    const css = read('src/index.css');
    const requiredInIndex = [
      ':focus-visible',
      '.focus-ring-within:has(:focus-visible)',
      '@media (forced-colors: active)',
      '@media (prefers-reduced-motion: reduce)',
      '@media (max-height: 420px)',
      'scroll-padding-top:',
      'scroll-padding-bottom:',
      '.fc-swatch',
      '.modal-shell-card',
      '--input-icon-start',
    ];
    for (const snippet of requiredInIndex) {
      assert.ok(css.includes(snippet), `src/index.css missing required snippet: ${snippet}`);
    }
    assert.equal(css.includes('38px !important'), false, 'src/index.css must not hardcode 38px !important input padding');

    const lines = css.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/outline:\s*none/.test(line)) {
        const ctx = lines.slice(Math.max(0, idx - 6), idx + 1).join('\n');
        const ok = /:focus:not\(:focus-visible\)/.test(ctx) || /\.focus-ring-within/.test(ctx);
        assert.ok(ok, `Bare outline: none at src/index.css:${idx + 1}`);
      }
    });

    const ruiCss = read('src/responsive-ui/responsive-ui.css');
    assert.ok(ruiCss.includes('@media (forced-colors: active)'), 'responsive-ui.css missing forced-colors media query');
    assert.ok(ruiCss.includes('@media (prefers-reduced-motion: reduce)'), 'responsive-ui.css missing prefers-reduced-motion media query');
  });

  it('all 10 modals use ModalDialog, ImportExportModal uses FileUploadButton, and focus outlines are not stripped', () => {
    for (const file of MODAL_FILES) {
      const src = read(file);
      assert.ok(src.includes('ModalDialog'), `${file} must import and render ModalDialog`);
    }

    const importExportSrc = read('src/components/ImportExportModal.tsx');
    assert.ok(importExportSrc.includes('FileUploadButton'), 'ImportExportModal.tsx must use FileUploadButton');
    assert.equal(
      /<input[^>]*type=["']file["'][^>]*className=["'][^"']*\bhidden\b[^"']*["']/s.test(importExportSrc),
      false,
      'ImportExportModal.tsx must not hide <input type="file"> with className="hidden"'
    );

    const auditedFiles = [
      'src/App.tsx',
      'src/components/VisualAnalytics.tsx',
      ...MODAL_FILES,
      'src/responsive-ui/ResponsiveWeatherPill.tsx',
      'src/responsive-ui/ResponsiveSettingsPanel.tsx',
      'src/components/mobile/BottomNavBar.tsx',
      'src/components/mobile/MobileHeader.tsx',
      'src/components/mobile/BannerFilterChips.tsx',
      'src/components/mobile/FinancialBreakdownCard.tsx',
      'src/components/mobile/AccountsView.tsx',
      'src/components/mobile/MobileRecurringView.tsx',
      'src/components/mobile/MobileAnalyticsView.tsx',
    ];

    for (const file of auditedFiles) {
      const lines = read(file).split(/\r?\n/);
      lines.forEach((line, idx) => {
        if (/\b(?:focus:)?outline-none\b/.test(line)) {
          const ctx = lines.slice(Math.max(0, idx - 6), idx + 1).join('\n');
          assert.ok(
            ctx.includes('focus-ring-within'),
            `Bare focus:outline-none / outline-none at ${file}:${idx + 1}: ${line.trim()}`
          );
        }
      });
    }
  });

  it('enforces landmarks, decorative charts, native selection, QR SVG labeling, and static status indicators', () => {
    const appSrc = read('src/App.tsx');
    for (const token of ['SkipLink', 'LiveAnnouncerProvider', 'id="app-shell-root"', 'id="main-content"', 'ActionMenu', 'useMediaQuery']) {
      assert.ok(appSrc.includes(token), `src/App.tsx missing ${token}`);
    }
    assert.match(appSrc, /<input[^>]*type="checkbox"/s, 'src/App.tsx must use native <input type="checkbox"> for Select Mode');

    const bottomNavSrc = read('src/components/mobile/BottomNavBar.tsx');
    assert.ok(bottomNavSrc.includes('.inert'), 'BottomNavBar.tsx must set .inert when hidden');
    assert.ok(bottomNavSrc.includes('aria-current'), 'BottomNavBar.tsx must set aria-current');

    for (const chartFile of ['src/components/VisualAnalytics.tsx', 'src/components/mobile/MobileAnalyticsView.tsx']) {
      const src = read(chartFile);
      assert.ok(src.includes('aria-hidden="true"'), `${chartFile} must mark decorative chart SVGs aria-hidden="true"`);
      assert.ok(src.includes('focusable="false"'), `${chartFile} must mark decorative chart SVGs focusable="false"`);
      assert.ok(src.includes('AnalyticsLegendButton'), `${chartFile} must use AnalyticsLegendButton`);
    }

    const qrSvg = generateQrSvg('https://example.com/pair', { label: 'Vault pairing "QR" <link>' });
    assert.ok(qrSvg.includes('role="img"'), 'generateQrSvg must include role="img"');
    assert.ok(
      qrSvg.includes('aria-label="Vault pairing &quot;QR&quot; &lt;link&gt;"'),
      'generateQrSvg must escape aria-label'
    );
    assert.ok(
      qrSvg.includes('<title>Vault pairing &quot;QR&quot; &lt;link&gt;</title>'),
      'generateQrSvg must include escaped <title>'
    );

    const noPulseFiles = [
      'src/components/mobile/MobileHeader.tsx',
      'src/components/mobile/VaultFlowSummary.tsx',
      'src/components/mobile/MobileAnalyticsView.tsx',
      'src/components/SyncModal.tsx',
      'src/App.tsx',
    ];
    for (const file of noPulseFiles) {
      const src = read(file);
      assert.equal(src.includes('animate-ping'), false, `${file} must not contain decorative animate-ping`);
      assert.equal(src.includes('animate-pulse'), false, `${file} must not contain decorative animate-pulse`);
    }
  });

  it('auto-derives accessible --accent-fg and guards unreadable --tag-text for legacy custom accents', async () => {
    const { setThemeMode, CUSTOM_THEME_KEY, applyCustomThemeProperties } = await getThemeModule();
    localStorage.setItem(
      CUSTOM_THEME_KEY,
      JSON.stringify({
        '--accent': '#000000',
        '--accent-hover': '#000000',
        '--tag-text': '#000000',
      })
    );

    setThemeMode('dark');
    assert.equal(document.documentElement.style.getPropertyValue('--accent-fg'), '#ffffff');
    const darkCardBg = document.documentElement.style.getPropertyValue('--card-bg');
    const darkTagText = document.documentElement.style.getPropertyValue('--tag-text');
    assert.ok(
      contrastRatio(darkTagText, darkCardBg) >= 4.5,
      `dark --tag-text (${darkTagText}) on --card-bg (${darkCardBg}) must stay >= 4.5`
    );

    saveResponsiveUiConfig({
      ...DEFAULT_RESPONSIVE_UI_CONFIG,
      skyOverride: 'night',
    });
    setThemeMode('responsive-ui');
    assert.equal(document.documentElement.style.getPropertyValue('--accent-fg'), '#ffffff');
    const ruiCardBg = document.documentElement.style.getPropertyValue('--card-bg');
    const ruiTagText = document.documentElement.style.getPropertyValue('--tag-text');
    assert.ok(
      contrastRatio(ruiTagText, ruiCardBg) >= 4.5,
      `responsive-ui dark --tag-text (${ruiTagText}) on --card-bg (${ruiCardBg}) must stay >= 4.5`
    );

    applyCustomThemeProperties({ '--accent': '#38bdf8' });
    assert.equal(document.documentElement.style.getPropertyValue('--accent-fg'), '#09090b');
    assert.ok(contrastRatio('#09090b', '#38bdf8') >= 4.5);
  });

  it('portals ModalDialog outside inert #app-shell-root and guards ancestor inertness', () => {
    const modalSrc = read('src/components/ui/ModalDialog.tsx');
    assert.ok(
      modalSrc.includes('createPortal(modalNode, document.body)'),
      'ModalDialog.tsx must portal modalNode into document.body'
    );

    const trapSrc = read('src/hooks/useFocusTrap.ts');
    assert.ok(
      trapSrc.includes('!shellRoot.contains(containerEl)'),
      'useFocusTrap.ts must guard against marking an ancestor of containerEl inert'
    );
    assert.ok(
      trapSrc.includes('!previousTop.containerEl.contains(containerEl)'),
      'useFocusTrap.ts must guard against marking a nested modal parent inert'
    );

    const appSrc = read('src/App.tsx');
    const bottomNavIdx = appSrc.indexOf('<BottomNavBar');
    const filterSheetIdx = appSrc.indexOf('<FilterSheetModal');
    const repeatModalIdx = appSrc.indexOf('<RepeatDateModal');
    assert.ok(bottomNavIdx > 0 && filterSheetIdx > bottomNavIdx && repeatModalIdx > filterSheetIdx);
    const between = appSrc.slice(bottomNavIdx, filterSheetIdx);
    assert.ok(
      between.includes('</div>'),
      '#app-shell-root must close before <FilterSheetModal and other modals in src/App.tsx'
    );
  });
});
