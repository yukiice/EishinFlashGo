import {
  argbFromHex,
  hexFromArgb,
  themeFromSourceColor,
} from '@material/material-color-utilities';

export const PRESET_SEED_COLORS = [
  { name: 'Kazumi 紫', hex: '#6750A4' },
  { name: '海蓝', hex: '#0061A4' },
  { name: '樱花粉', hex: '#B32671' },
  { name: '翠竹绿', hex: '#1B6D38' },
  { name: '琥珀橙', hex: '#984800' },
  { name: '青黛', hex: '#006874' },
];

export function applyM3Theme(seedHex: string, mode: 'system' | 'light' | 'dark'): void {
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = mode === 'dark' || (mode === 'system' && prefersDark);

  let argb = argbFromHex('#6750A4');
  try {
    argb = argbFromHex(seedHex || '#6750A4');
  } catch {
    // fallback
  }

  const theme = themeFromSourceColor(argb);
  const scheme = isDark ? theme.schemes.dark : theme.schemes.light;
  const neutral = theme.palettes.neutral;

  const surface = hexFromArgb(neutral.tone(isDark ? 6 : 98));
  const surfaceContainerLow = hexFromArgb(neutral.tone(isDark ? 10 : 96));
  const surfaceContainer = hexFromArgb(neutral.tone(isDark ? 12 : 94));
  const surfaceContainerHigh = hexFromArgb(neutral.tone(isDark ? 17 : 92));

  const root = document.documentElement;
  root.classList.toggle('dark', isDark);

  const tokens: Record<string, string> = {
    '--md-sys-color-primary': hexFromArgb(scheme.primary),
    '--md-sys-color-on-primary': hexFromArgb(scheme.onPrimary),
    '--md-sys-color-primary-container': hexFromArgb(scheme.primaryContainer),
    '--md-sys-color-on-primary-container': hexFromArgb(scheme.onPrimaryContainer),
    '--md-sys-color-secondary': hexFromArgb(scheme.secondary),
    '--md-sys-color-on-secondary': hexFromArgb(scheme.onSecondary),
    '--md-sys-color-secondary-container': hexFromArgb(scheme.secondaryContainer),
    '--md-sys-color-on-secondary-container': hexFromArgb(scheme.onSecondaryContainer),
    '--md-sys-color-tertiary': hexFromArgb(scheme.tertiary),
    '--md-sys-color-surface': surface,
    '--md-sys-color-surface-container-low': surfaceContainerLow,
    '--md-sys-color-surface-container': surfaceContainer,
    '--md-sys-color-surface-container-high': surfaceContainerHigh,
    '--md-sys-color-on-surface': hexFromArgb(scheme.onSurface),
    '--md-sys-color-on-surface-variant': hexFromArgb(scheme.onSurfaceVariant),
    '--md-sys-color-outline': hexFromArgb(scheme.outline),
    '--md-sys-color-outline-variant': hexFromArgb(scheme.outlineVariant),
    '--md-sys-color-error': hexFromArgb(scheme.error),
    '--md-sys-color-on-error': hexFromArgb(scheme.onError),
  };

  for (const [k, v] of Object.entries(tokens)) {
    root.style.setProperty(k, v);
  }

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', surfaceContainer);
  }
}
