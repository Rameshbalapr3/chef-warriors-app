import type { Product, ProductVariant } from '@/types/database';

/**
 * Formats integer paise to human-readable currency string using pure integer arithmetic.
 */
export function formatPaise(paise: number, currency = 'INR'): string {
  const safePaise = Number.isFinite(paise) ? Math.trunc(paise) : 0;
  const sign = safePaise < 0 ? '-' : '';
  const absPaise = Math.abs(safePaise);
  const whole = Math.trunc(absPaise / 100);
  const remainder = absPaise % 100;
  const symbol = currency === 'INR' ? '₹' : `${currency} `;

  if (remainder === 0) {
    return `${sign}${symbol}${whole}`;
  }
  const padded = String(remainder).padStart(2, '0');
  return `${sign}${symbol}${whole}.${padded}`;
}

export function getEffectiveProductPricePaise(
  product: Pick<Product, 'price_paise' | 'offer_price_paise'>,
): number {
  return product.offer_price_paise ?? product.price_paise;
}

export function getVariantUnitPricePaise(
  product: Pick<Product, 'price_paise' | 'offer_price_paise'>,
  variant?: Pick<ProductVariant, 'price_paise' | 'price_delta_paise'> | null,
): number {
  const base = getEffectiveProductPricePaise(product);
  if (!variant) return base;
  if (variant.price_paise !== null && variant.price_paise !== undefined) {
    return variant.price_paise;
  }
  return Math.max(0, base + variant.price_delta_paise);
}

export function calculateCartItemLineTotalPaise(
  unitPricePaise: number,
  addonsUnitTotalPaise: number,
  quantity: number,
): number {
  const safeQty = Math.max(1, Math.floor(quantity));
  return (Math.max(0, unitPricePaise) + Math.max(0, addonsUnitTotalPaise)) * safeQty;
}
