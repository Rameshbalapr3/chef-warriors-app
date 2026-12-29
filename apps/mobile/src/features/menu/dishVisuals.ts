import { Ionicons } from '@expo/vector-icons';

import type { Product } from '@/types/database';

export interface DishVisualTheme {
  bgLight: string;
  bgDark: string;
  ringColor: string;
  accent: string;
  icon: keyof typeof Ionicons.glyphMap;
}

/**
 * Deterministic culinary color & icon theme for dish cards when no photo URL is uploaded yet.
 * Never replaces real `product.images[0]` when present.
 */
export function getDishVisualTheme(
  product: Pick<Product, 'name' | 'dietary_label'>,
): DishVisualTheme {
  const lower = product.name.toLowerCase();

  if (/(cooler|mint|juice|shake|drink|tea|coffee|soda|mojito|lassi|beverage)/.test(lower)) {
    return {
      bgLight: '#E7F8F3',
      bgDark: '#122B25',
      ringColor: 'rgba(13, 148, 136, 0.16)',
      accent: '#0D9488',
      icon: 'cafe',
    };
  }

  if (/(chicken|mutton|fish|prawn|egg|tikka|tandoori|pepper|spicy)/.test(lower)) {
    return {
      bgLight: '#FFF0EC',
      bgDark: '#361914',
      ringColor: 'rgba(220, 38, 38, 0.14)',
      accent: '#D9381E',
      icon: 'flame',
    };
  }

  if (/(corn|crispy|fries|bite|starter|nugget|pakora|samosa|roll)/.test(lower)) {
    return {
      bgLight: '#FEF6E2',
      bgDark: '#30240D',
      ringColor: 'rgba(217, 119, 6, 0.16)',
      accent: '#D97706',
      icon: 'sparkles',
    };
  }

  if (/(bowl|rice|biryani|pulao|noodle|pasta|thali|curry|paneer)/.test(lower)) {
    return {
      bgLight: '#FFF2E6',
      bgDark: '#331D0F',
      ringColor: 'rgba(232, 93, 4, 0.15)',
      accent: '#E85D04',
      icon: 'restaurant',
    };
  }

  return product.dietary_label === 'veg' || product.dietary_label === 'vegan'
    ? {
        bgLight: '#EAF7F0',
        bgDark: '#12291E',
        ringColor: 'rgba(22, 121, 76, 0.15)',
        accent: '#16794C',
        icon: 'leaf',
      }
    : {
        bgLight: '#FFF2E8',
        bgDark: '#321B0D',
        ringColor: 'rgba(232, 93, 4, 0.15)',
        accent: '#E85D04',
        icon: 'restaurant',
      };
}
