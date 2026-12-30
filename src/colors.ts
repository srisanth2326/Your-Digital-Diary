import type { CoverChoice, CoverTheme, PresetCoverId } from './types';

export const PRESET_COVER_IDS: PresetCoverId[] = ['black', 'navy', 'green', 'red', 'tan'];

export const PRESET_COVERS: Record<PresetCoverId, CoverTheme> = {
  black: {
    id: 'black',
    label: 'Black',
    hex: '#1e1f22',
    base: '#232428',
    baseDark: '#16171a',
    spine: '#121316',
    highlight: 'rgba(255, 248, 232, 0.08)',
    band: '#0f1012',
    bandEdge: '#35373d',
    ribbon: '#b54a42',
    ribbonShadow: '#7f2d27',
    foil: '#f1e2c2',
    foilMuted: 'rgba(241, 226, 194, 0.68)',
    borderLine: 'rgba(241, 226, 194, 0.25)',
    isLight: false,
  },
  navy: {
    id: 'navy',
    label: 'Navy',
    hex: '#1c2d4a',
    base: '#223657',
    baseDark: '#16243d',
    spine: '#111d33',
    highlight: 'rgba(255, 248, 232, 0.09)',
    band: '#0f192b',
    bandEdge: '#354f7a',
    ribbon: '#c9a15d',
    ribbonShadow: '#8c6b31',
    foil: '#f2e3c2',
    foilMuted: 'rgba(242, 227, 194, 0.72)',
    borderLine: 'rgba(242, 227, 194, 0.28)',
    isLight: false,
  },
  green: {
    id: 'green',
    label: 'Green',
    hex: '#274435',
    base: '#2e4f3e',
    baseDark: '#1f372b',
    spine: '#182b22',
    highlight: 'rgba(255, 248, 232, 0.09)',
    band: '#16241d',
    bandEdge: '#436954',
    ribbon: '#c78c52',
    ribbonShadow: '#8b5d30',
    foil: '#f2e5c6',
    foilMuted: 'rgba(242, 229, 198, 0.72)',
    borderLine: 'rgba(242, 229, 198, 0.26)',
    isLight: false,
  },
  red: {
    id: 'red',
    label: 'Red',
    hex: '#6b232a',
    base: '#792931',
    baseDark: '#571a20',
    spine: '#441217',
    highlight: 'rgba(255, 244, 224, 0.1)',
    band: '#2b1013',
    bandEdge: '#963b44',
    ribbon: '#d2ae6d',
    ribbonShadow: '#93743b',
    foil: '#f6e7c8',
    foilMuted: 'rgba(246, 231, 200, 0.74)',
    borderLine: 'rgba(246, 231, 200, 0.28)',
    isLight: false,
  },
  tan: {
    id: 'tan',
    label: 'Tan',
    hex: '#c19a6b',
    base: '#c9a374',
    baseDark: '#a98153',
    spine: '#8d683f',
    highlight: 'rgba(255, 250, 238, 0.22)',
    band: '#4a3322',
    bandEdge: '#6e4e36',
    ribbon: '#8f3932',
    ribbonShadow: '#61221d',
    foil: '#332013',
    foilMuted: 'rgba(51, 32, 19, 0.7)',
    borderLine: 'rgba(51, 32, 19, 0.24)',
    isLight: true,
  },
};

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface HSL {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

export function normalizeHex(hex: string): string {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = cleaned[0] + cleaned[0];
    const g = cleaned[1] + cleaned[1];
    const b = cleaned[2] + cleaned[2];
    return `#${r}${g}${b}`.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned}`.toLowerCase();
  }
  return '#4b6178';
}

export function isValidHex(hex: string): boolean {
  return /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex.trim());
}

export function hexToRgb(hex: string): RGB {
  const norm = normalizeHex(hex).slice(1);
  return {
    r: parseInt(norm.slice(0, 2), 16),
    g: parseInt(norm.slice(2, 4), 16),
    b: parseInt(norm.slice(4, 6), 16),
  };
}

export function rgbToHex({ r, g, b }: RGB): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function rgbToHsl({ r, g, b }: RGB): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToRgb({ h, s, l }: HSL): RGB {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let rn = 0;
  let gn = 0;
  let bn = 0;

  if (hn < 60) {
    rn = c; gn = x; bn = 0;
  } else if (hn < 120) {
    rn = x; gn = c; bn = 0;
  } else if (hn < 180) {
    rn = 0; gn = c; bn = x;
  } else if (hn < 240) {
    rn = 0; gn = x; bn = c;
  } else if (hn < 300) {
    rn = x; gn = 0; bn = c;
  } else {
    rn = c; gn = 0; bn = x;
  }

  return {
    r: Math.round((rn + m) * 255),
    g: Math.round((gn + m) * 255),
    b: Math.round((bn + m) * 255),
  };
}

export function hslToHex(hsl: HSL): string {
  return rgbToHex(hslToRgb(hsl));
}

function relativeLuminance({ r, g, b }: RGB): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function buildCustomCoverTheme(rawHex: string): CoverTheme {
  const hex = normalizeHex(rawHex);
  const rgb = hexToRgb(hex);
  const hsl = rgbToHsl(rgb);
  const lum = relativeLuminance(rgb);
  const isLight = lum > 0.34;

  const baseDark = hslToHex({ h: hsl.h, s: Math.min(100, hsl.s + 4), l: Math.max(4, hsl.l - 9) });
  const spine = hslToHex({ h: hsl.h, s: Math.min(100, hsl.s + 6), l: Math.max(3, hsl.l - 15) });
  const band = isLight
    ? hslToHex({ h: hsl.h, s: Math.min(60, Math.max(18, hsl.s)), l: Math.max(14, hsl.l - 42) })
    : hslToHex({ h: hsl.h, s: Math.min(70, Math.max(12, hsl.s)), l: Math.max(5, hsl.l - 22) });
  const bandEdge = hslToHex({ h: hsl.h, s: Math.min(65, Math.max(10, hsl.s)), l: Math.min(82, isLight ? hsl.l - 28 : hsl.l + 10) });

  // Complementary warm-shifted ribbon bookmark color
  const ribbonHue = (hsl.h + 150) % 360;
  const ribbonSat = Math.max(38, Math.min(68, hsl.s > 15 ? 54 : 46));
  const ribbonLight = isLight ? 38 : 54;
  const ribbon = hslToHex({ h: ribbonHue, s: ribbonSat, l: ribbonLight });
  const ribbonShadow = hslToHex({ h: ribbonHue, s: ribbonSat, l: Math.max(18, ribbonLight - 18) });

  return {
    id: 'custom',
    label: 'Custom',
    hex,
    base: hex,
    baseDark,
    spine,
    highlight: isLight ? 'rgba(255, 252, 245, 0.24)' : 'rgba(255, 248, 232, 0.11)',
    band,
    bandEdge,
    ribbon,
    ribbonShadow,
    foil: isLight ? '#2a1d14' : '#f7ead0',
    foilMuted: isLight ? 'rgba(42, 29, 20, 0.7)' : 'rgba(247, 234, 208, 0.74)',
    borderLine: isLight ? 'rgba(42, 29, 20, 0.24)' : 'rgba(247, 234, 208, 0.28)',
    isLight,
  };
}

export function resolveCoverTheme(coverColor: CoverChoice, customHex?: string): CoverTheme {
  if (coverColor === 'custom') {
    return buildCustomCoverTheme(customHex ?? '#4a6274');
  }
  return PRESET_COVERS[coverColor] ?? PRESET_COVERS.red;
}

export function coverCssVars(theme: CoverTheme): Record<string, string> {
  return {
    '--cover-base': theme.base,
    '--cover-base-dark': theme.baseDark,
    '--cover-spine': theme.spine,
    '--cover-highlight': theme.highlight,
    '--cover-band': theme.band,
    '--cover-band-edge': theme.bandEdge,
    '--cover-ribbon': theme.ribbon,
    '--cover-ribbon-shadow': theme.ribbonShadow,
    '--cover-foil': theme.foil,
    '--cover-foil-muted': theme.foilMuted,
    '--cover-border-line': theme.borderLine,
  };
}
