import { useColorScheme } from 'react-native';

import { Palette, type AppColorPalette } from './tokens';

export function useAppTheme(): {
  colors: AppColorPalette;
  isDark: boolean;
} {
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  return {
    colors: isDark ? Palette.dark : Palette.light,
    isDark,
  };
}
