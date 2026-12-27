import { useColorScheme } from 'react-native';

import { AppShadows, Palette, type AppColorPalette } from './tokens';

export function useAppTheme(): {
  colors: AppColorPalette;
  isDark: boolean;
  shadows: typeof AppShadows;
} {
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  return {
    colors: isDark ? Palette.dark : Palette.light,
    isDark,
    shadows: AppShadows,
  };
}
