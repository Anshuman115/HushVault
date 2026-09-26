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
  text: '#17221e',
  muted: '#65716b',
  faint: '#8c9891',
  border: '#d9e0da',
  borderStrong: '#bccbc0',
  success: '#4c9b68',
  danger: '#b64940',
  dangerDeep: '#8c332c',
  warning: '#b57925',
  black: '#07110e',
  white: '#ffffff',

  // Compatibility aliases for existing domain screens during the migration.
  ground: '#f6f3ed',
  surface: '#ffffff',
  surfaceRaised: '#ffffff',
  surfaceSunken: '#efede6',
  folder: '#e1eae2',
  folderDeep: '#b7ccb9',
  register: '#e1eae2',
  ink: '#17221e',
  inkSoft: '#65716b',
  brass: '#426f5b',
  brassDeep: '#2d4d3f',
  brassHighlight: '#b7ccb9',
  accent: '#426f5b',
  accentSoft: '#e1eae2',
};

export const spacing = { xs: 6, sm: 10, md: 16, lg: 24, xl: 36 };

export const fonts = {
  sans: 'sans-serif',
  display: 'sans-serif',
  displayMedium: 'sans-serif',
  mono: 'sans-serif',
  monoBold: 'sans-serif',
};

export const type = {
  display: { fontFamily: fonts.sans, fontSize: 32, lineHeight: 38 },
  headline: { fontFamily: fonts.sans, fontSize: 24, lineHeight: 30 },
  title: { fontFamily: fonts.sans, fontSize: 17, lineHeight: 24 },
  body: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 22 },
  bodyBold: {
    fontFamily: fonts.displayMedium,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600' as const,
  },
  data: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 19 },
  dataBold: {
    fontFamily: fonts.displayMedium,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600' as const,
  },
  label: {
    fontFamily: fonts.displayMedium,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 1.4,
    fontWeight: '600' as const,
  },
  button: {
    fontFamily: fonts.displayMedium,
    fontSize: 14,
    lineHeight: 18,
    letterSpacing: 0.2,
    fontWeight: '700' as const,
  },
};

export const radius = { sm: 10, md: 14, lg: 18, card: 18, pill: 999 };

export const elevation = {
  folder: {
    boxShadow: '0px 8px 18px rgba(23, 49, 38, 0.12)',
    elevation: 4,
  },
  plate: {
    boxShadow: '0px 4px 12px rgba(23, 49, 38, 0.10)',
    elevation: 2,
  },
};
