import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';

export const MobileBreakpoints = {
  compactMax: 359,
  tabletMin: 600,
  desktopMin: 900,
} as const;

export interface ResponsiveMetrics {
  width: number;
  height: number;
  isCompactPhone: boolean;
  isStandardPhone: boolean;
  isLargePhone: boolean;
  isTablet: boolean;
  isLandscape: boolean;
  horizontalPadding: number;
  contentMaxWidth: number;
  gridColumns: 1 | 2;
  featuredCardWidth: number;
  offerCardWidth: number;
  productMediaWidth: number;
  productMediaHeight: number;
  categoryItemWidth: number;
  heroBannerHeight: number;
  productHeroHeight: number;
  galleryImageWidth: number;
}

/**
 * Reactive responsive metrics powered by `useWindowDimensions()`, updating automatically
 * on screen rotation, split-screen, foldables, and tablet viewports.
 */
export function useResponsive(): ResponsiveMetrics {
  const { width, height } = useWindowDimensions();

  return useMemo(() => {
    const safeWidth = Math.max(width || 390, 280);
    const safeHeight = Math.max(height || 844, 280);
    const isLandscape = safeWidth > safeHeight;
    const isCompactPhone = safeWidth < 360;
    const isTablet = safeWidth >= MobileBreakpoints.tabletMin;
    const isLargePhone = safeWidth >= 412 && !isTablet;
    const isStandardPhone = !isCompactPhone && !isLargePhone && !isTablet;

    const horizontalPadding = isCompactPhone ? 12 : isTablet ? 24 : 16;
    const contentMaxWidth = isTablet ? 860 : 680;
    const usableWidth = Math.min(safeWidth, contentMaxWidth) - horizontalPadding * 2;

    const gridColumns: 1 | 2 = isTablet ? 2 : 1;
    const featuredCardWidth = isCompactPhone
      ? Math.max(148, Math.floor(usableWidth * 0.48))
      : isTablet
        ? 210
        : 184;
    const offerCardWidth = isCompactPhone
      ? Math.max(210, usableWidth - 20)
      : isTablet
        ? 276
        : Math.min(252, Math.max(220, usableWidth - 28));

    const productMediaWidth = isCompactPhone ? 94 : isTablet ? 122 : 112;
    const productMediaHeight = isCompactPhone ? 88 : isTablet ? 110 : 102;
    const categoryItemWidth = isCompactPhone ? 68 : isTablet ? 86 : 76;

    const heroBannerHeight = isLandscape ? 112 : isTablet ? 168 : 128;
    const productHeroHeight = isLandscape ? 170 : isTablet ? 290 : isCompactPhone ? 200 : 240;
    const galleryImageWidth = Math.max(240, Math.min(usableWidth - 24, 420));

    return {
      width: safeWidth,
      height: safeHeight,
      isCompactPhone,
      isStandardPhone,
      isLargePhone,
      isTablet,
      isLandscape,
      horizontalPadding,
      contentMaxWidth,
      gridColumns,
      featuredCardWidth,
      offerCardWidth,
      productMediaWidth,
      productMediaHeight,
      categoryItemWidth,
      heroBannerHeight,
      productHeroHeight,
      galleryImageWidth,
    };
  }, [width, height]);
}
