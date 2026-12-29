import { Platform, type ViewStyle } from 'react-native';

export const Palette = {
  light: {
    background: '#FAF7F2',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFDF9',
    surfaceMuted: '#F3EEE7',
    surfaceTint: '#FBF5EE',
    text: '#1A1614',
    textSecondary: '#59514A',
    textMuted: '#8B8279',
    border: '#ECE5DC',
    borderStrong: '#DDD4C8',
    primary: '#E85D04',
    primaryPressed: '#C84B00',
    primarySoft: '#FFF2E8',
    primaryBorder: '#FFD8BF',
    primaryText: '#FFFFFF',
    darkSurface: '#1F1A17',
    darkSurfaceText: '#FAF7F2',
    success: '#16794C',
    successSoft: '#E8F7EF',
    warning: '#C26B06',
    warningSoft: '#FFF6E5',
    danger: '#C82829',
    dangerSoft: '#FDECEC',
    veg: '#16794C',
    nonVeg: '#C82829',
    egg: '#C26B06',
    vegan: '#0D7A5F',
    skeleton: '#EAE3DA',
    skeletonHighlight: '#F5F0E9',
    overlay: 'rgba(26, 22, 20, 0.45)',
  },
  dark: {
    background: '#11100F',
    surface: '#1A1816',
    surfaceElevated: '#24211E',
    surfaceMuted: '#282420',
    surfaceTint: '#221D19',
    text: '#FAF7F2',
    textSecondary: '#D5CFC8',
    textMuted: '#9C948C',
    border: '#2E2A26',
    borderStrong: '#3D3732',
    primary: '#F97316',
    primaryPressed: '#EA580C',
    primarySoft: '#3A1907',
    primaryBorder: '#6B2C0B',
    primaryText: '#FFFFFF',
    darkSurface: '#2B2622',
    darkSurfaceText: '#FAF7F2',
    success: '#22C55E',
    successSoft: '#0D2B1D',
    warning: '#F59E0B',
    warningSoft: '#382206',
    danger: '#EF4444',
    dangerSoft: '#3B1112',
    veg: '#22C55E',
    nonVeg: '#EF4444',
    egg: '#F59E0B',
    vegan: '#10B981',
    skeleton: '#2A2623',
    skeletonHighlight: '#36312D',
    overlay: 'rgba(0, 0, 0, 0.65)',
  },
} as const;

export type AppColorPalette = (typeof Palette)['light'] | (typeof Palette)['dark'];

export const AppSpacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  section: 28,
} as const;

export const AppRadius = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  xxl: 28,
  pill: 999,
} as const;

export const AppTypography = {
  fontSans: Platform.select({
    ios: 'System',
    android: 'sans-serif',
    default: 'Spline Sans, Inter, system-ui, -apple-system, sans-serif',
  }),
  display: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800' as const,
    letterSpacing: -0.6,
  },
  h1: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800' as const,
    letterSpacing: -0.4,
  },
  h2: {
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '700' as const,
    letterSpacing: -0.3,
  },
  h3: {
    fontSize: 17,
    lineHeight: 23,
    fontWeight: '700' as const,
    letterSpacing: -0.2,
  },
  title: {
    fontSize: 15.5,
    lineHeight: 21,
    fontWeight: '700' as const,
    letterSpacing: -0.1,
  },
  body: {
    fontSize: 14.5,
    lineHeight: 21,
    fontWeight: '400' as const,
  },
  bodyMedium: {
    fontSize: 14.5,
    lineHeight: 21,
    fontWeight: '500' as const,
  },
  bodySmall: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400' as const,
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600' as const,
  },
  overline: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700' as const,
    letterSpacing: 0.8,
  },
  button: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700' as const,
    letterSpacing: 0.1,
  },
} as const;

export const AppShadows: Record<'none' | 'xs' | 'sm' | 'md' | 'floating', ViewStyle> = {
  none: {},
  xs: Platform.select({
    ios: {
      shadowColor: '#1A1614',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.04,
      shadowRadius: 4,
    },
    android: { elevation: 1 },
    default: {
      boxShadow: '0px 1px 4px rgba(26, 22, 20, 0.05)',
    } as ViewStyle,
  }) as ViewStyle,
  sm: Platform.select({
    ios: {
      shadowColor: '#1A1614',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.06,
      shadowRadius: 10,
    },
    android: { elevation: 2 },
    default: {
      boxShadow: '0px 3px 12px rgba(26, 22, 20, 0.06)',
    } as ViewStyle,
  }) as ViewStyle,
  md: Platform.select({
    ios: {
      shadowColor: '#1A1614',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.09,
      shadowRadius: 16,
    },
    android: { elevation: 4 },
    default: {
      boxShadow: '0px 6px 20px rgba(26, 22, 20, 0.09)',
    } as ViewStyle,
  }) as ViewStyle,
  floating: Platform.select({
    ios: {
      shadowColor: '#1A1614',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.16,
      shadowRadius: 20,
    },
    android: { elevation: 8 },
    default: {
      boxShadow: '0px 10px 26px rgba(26, 22, 20, 0.18)',
    } as ViewStyle,
  }) as ViewStyle,
};

export const AppMotion = {
  fast: 150,
  normal: 260,
  slow: 420,
  stagger: 50,
  spring: {
    tension: 220,
    friction: 18,
  },
} as const;
