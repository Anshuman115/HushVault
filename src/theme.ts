export const colors = {
  forest: '#10251f',
  forestDeep: '#0b1915',
  forestSoft: '#1d3a30',
  ivory: '#f6f3ed',
  paper: '#ffffff',
  paperWarm: '#efede6',
  brand: '#426f5b',
  brandDark: '#2d4d3f',
  sage: '#b7ccb9',
  sageSoft: '#e1eae2',
  textDark: '#17221e',
  muted: '#65716b',
  faint: '#8c9891',
  border: '#d9e0da',
  borderStrong: '#bccbc0',
  success: '#4c9b68',
  danger: '#b64940',
  dangerDeep: '#8c332c',
  black: '#07110e',
  white: '#ffffff',
};

export const spacing = { sm: 10, md: 16, lg: 24, xl: 36 };

const sans = 'sans-serif';

export const type = {
  display: { fontFamily: sans, fontSize: 32, lineHeight: 38 },
  headline: { fontFamily: sans, fontSize: 24, lineHeight: 30 },
  title: { fontFamily: sans, fontSize: 17, lineHeight: 24 },
  body: { fontFamily: sans, fontSize: 15, lineHeight: 22 },
  bodyBold: {
    fontFamily: sans,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600' as const,
  },
  data: { fontFamily: sans, fontSize: 13, lineHeight: 19 },
  dataBold: {
    fontFamily: sans,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600' as const,
  },
  label: {
    fontFamily: sans,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 1.4,
    fontWeight: '600' as const,
  },
  button: {
    fontFamily: sans,
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0.2,
    fontWeight: '700' as const,
  },
};

export const radius = { sm: 10, md: 14, card: 18, pill: 999 };

export const elevation = {
  plate: {
    boxShadow: '0px 4px 12px rgba(23, 49, 38, 0.10)',
    elevation: 2,
  },
};

export type Colors = {
  background: string;
  surface: string;
  surfaceRaised: string;
  text: string;
  textMuted: string;
  textFaint: string;
  separator: string;
  outline: string;
  accent: string;
  onAccent: string;
  accentSoft: string;
  danger: string;
  dangerSoft: string;
  success: string;
  scrim: string;
  ripple: string;
};

export const themes: Record<'light' | 'dark', Colors> = {
  light: {
    background: '#f6f3ed',
    surface: '#ece9e1',
    surfaceRaised: '#ffffff',
    text: '#17221e',
    textMuted: '#5f6b65',
    textFaint: '#85918a',
    separator: '#dcd9d0',
    outline: '#b9c1ba',
    accent: '#2d4d3f',
    onAccent: '#ffffff',
    accentSoft: '#dde8de',
    danger: '#b3382f',
    dangerSoft: '#f4dedb',
    success: '#3f8a5b',
    scrim: 'rgba(10, 20, 16, 0.45)',
    ripple: 'rgba(23, 34, 30, 0.12)',
  },
  dark: {
    background: '#0e1512',
    surface: '#161f1b',
    surfaceRaised: '#1d2823',
    text: '#e6ece8',
    textMuted: '#a1ada6',
    textFaint: '#6f7c75',
    separator: '#26312c',
    outline: '#3f4d46',
    accent: '#8fc4a6',
    onAccent: '#0b1a13',
    accentSoft: '#233b2f',
    danger: '#f2887c',
    dangerSoft: '#3b201d',
    success: '#6bc48a',
    scrim: 'rgba(0, 0, 0, 0.6)',
    ripple: 'rgba(230, 236, 232, 0.12)',
  },
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const typography = {
  title: { fontSize: 20, lineHeight: 28, fontWeight: '500' as const },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' as const },
  bodySmall: { fontSize: 14, lineHeight: 20, fontWeight: '400' as const },
  labelLarge: { fontSize: 14, lineHeight: 20, fontWeight: '500' as const },
  label: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' as const },
};

export const radii = { small: 8, medium: 12, sheet: 16 };

export const size = {
  touchTarget: 48,
  appBar: 56,
  rowOneLine: 56,
  rowTwoLine: 72,
  button: 44,
  icon: 24,
};

export const overlayShadow = {
  boxShadow: '0px -2px 16px rgba(0, 0, 0, 0.18)',
  elevation: 8,
};

/** Marks drawn over photos and videos look the same in both themes. */
export const media = {
  background: '#000000',
  foreground: '#ffffff',
  shade: 'rgba(0, 0, 0, 0.45)',
};
