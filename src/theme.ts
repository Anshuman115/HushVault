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
