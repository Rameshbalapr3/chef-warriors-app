import { Platform } from 'react-native';

export const Palette = {
  light: {
    background: '#FAF8F5',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFDF9',
    surfaceMuted: '#F3EFE9',
    text: '#1C1917',
    textSecondary: '#57534E',
    textMuted: '#78716C',
    border: '#E7E0D8',
    primary: '#C2410C',
    primarySoft: '#FFF1E6',
    primaryText: '#FFFFFF',
    success: '#15803D',
    successSoft: '#DCFCE7',
    warning: '#B45309',
    warningSoft: '#FEF3C7',
    danger: '#B91C1C',
    dangerSoft: '#FEE2E2',
    veg: '#15803D',
    nonVeg: '#B91C1C',
    egg: '#B45309',
    vegan: '#047857',
  },
  dark: {
    background: '#121110',
    surface: '#1C1917',
    surfaceElevated: '#26221F',
    surfaceMuted: '#292524',
    text: '#FAFAF9',
    textSecondary: '#D6D3D1',
    textMuted: '#A8A29E',
    border: '#342F2C',
    primary: '#EA580C',
    primarySoft: '#431407',
    primaryText: '#FFFFFF',
    success: '#22C55E',
    successSoft: '#052E16',
    warning: '#F59E0B',
    warningSoft: '#451A03',
    danger: '#EF4444',
    dangerSoft: '#450A0A',
    veg: '#22C55E',
    nonVeg: '#EF4444',
    egg: '#F59E0B',
    vegan: '#10B981',
  },
} as const;

export type AppColorPalette = (typeof Palette)['light'] | (typeof Palette)['dark'];

export const AppSpacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const AppRadius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const AppTypography = {
  fontSans: Platform.select({
    ios: 'System',
    android: 'sans-serif',
    default: 'system-ui, -apple-system, sans-serif',
  }),
  h1: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const },
  h2: { fontSize: 22, lineHeight: 28, fontWeight: '700' as const },
  h3: { fontSize: 18, lineHeight: 24, fontWeight: '600' as const },
  title: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 21, fontWeight: '400' as const },
  bodySmall: { fontSize: 13, lineHeight: 18, fontWeight: '400' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const },
  button: { fontSize: 15, lineHeight: 20, fontWeight: '600' as const },
} as const;
