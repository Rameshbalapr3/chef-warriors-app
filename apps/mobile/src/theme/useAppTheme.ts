import { useColorScheme } from 'react-native';

import { useUiStore } from '@/store/uiStore';

import { AppShadows, Palette, type AppColorPalette } from './tokens';

export function useAppTheme(): {
  colors: AppColorPalette;
  isDark: boolean;
  shadows: typeof AppShadows;
} {
  const scheme = useColorScheme();
  const themePreference = useUiStore((s) => s.themePreference);
  const isDark =
    themePreference === 'dark' ? true : themePreference === 'light' ? false : scheme === 'dark';
  return {
    colors: isDark ? Palette.dark : Palette.light,
    isDark,
    shadows: AppShadows,
  };
}
