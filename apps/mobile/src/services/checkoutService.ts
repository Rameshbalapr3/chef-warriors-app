import { getRestaurantOpenStatus } from '@/services/menuService';
import type { Address, Coupon, RestaurantSettings } from '@/types/database';

export interface CheckoutEligibility {
  restaurantOpen: boolean;
  restaurantStatusLabel: string;
  deliveryEligible: boolean;
  deliveryEligibilityMessage: string;
  meetsMinimumOrder: boolean;
  minimumOrderMessage: string | null;
}

/**
 * Pure integer half-up rounding for percentage (0..100) on integer paise.
 */
export function calculateIntegerPercentagePaise(amountPaise: number, percent: number): number {
  const safeAmount = Math.max(0, Math.trunc(amountPaise));
  const safePercent = Math.max(0, Math.trunc(percent));
  return Math.trunc((safeAmount * safePercent + 50) / 100);
}

/**
 * Pure integer half-up rounding for basis points (e.g. 500 bps = 5.00%) on integer paise.
 */
export function calculateIntegerBpsPaise(amountPaise: number, bps: number): number {
  const safeAmount = Math.max(0, Math.trunc(amountPaise));
  const safeBps = Math.max(0, Math.trunc(bps));
  return Math.trunc((safeAmount * safeBps + 5000) / 10000);
}

export function evaluateCouponPreview(
  coupon: Coupon,
  subtotalPaise: number,
  now = new Date(),
): { valid: boolean; discountPaise: number; message: string } {
  if (!coupon.is_active) {
    return { valid: false, discountPaise: 0, message: 'This promo code is no longer active.' };
  }
  const validFrom = new Date(coupon.valid_from);
  const validUntil = new Date(coupon.valid_until);
  if (now < validFrom || now > validUntil) {
    return { valid: false, discountPaise: 0, message: 'This promo code has expired.' };
  }
  if (subtotalPaise < coupon.min_order_paise) {
    const minRupees = Math.trunc(coupon.min_order_paise / 100);
    return {
      valid: false,
      discountPaise: 0,
      message: `Minimum order of ₹${minRupees} required for ${coupon.code}.`,
    };
  }

  let discountPaise =
    coupon.discount_type === 'percentage'
      ? calculateIntegerPercentagePaise(subtotalPaise, coupon.discount_value)
      : coupon.discount_value;

  if (coupon.discount_type === 'percentage' && coupon.max_discount_paise !== null) {
    discountPaise = Math.min(discountPaise, coupon.max_discount_paise);
  }

  discountPaise = Math.max(0, Math.min(discountPaise, subtotalPaise));
  return { valid: true, discountPaise, message: `${coupon.code} applied` };
}

export function computeCheckoutTotalsPaise(params: {
  subtotalPaise: number;
  discountPaise: number;
  deliveryFeeOverridePaise?: number | null;
  settings: Pick<
    RestaurantSettings,
    | 'base_delivery_fee_paise'
    | 'free_delivery_above_paise'
    | 'packaging_fee_paise'
    | 'tax_rate_bps'
    | 'tax_inclusive'
  >;
}) {
  const subtotalPaise = Math.max(0, Math.trunc(params.subtotalPaise));
  const discountPaise = Math.max(0, Math.min(subtotalPaise, Math.trunc(params.discountPaise)));
  const discountedSubtotal = subtotalPaise - discountPaise;

  const qualifiesFreeDelivery =
    params.settings.free_delivery_above_paise !== null &&
    discountedSubtotal >= params.settings.free_delivery_above_paise;

  const applicableBaseFee =
    params.deliveryFeeOverridePaise !== null && params.deliveryFeeOverridePaise !== undefined
      ? params.deliveryFeeOverridePaise
      : params.settings.base_delivery_fee_paise;

  const deliveryFeePaise = qualifiesFreeDelivery ? 0 : applicableBaseFee;
  const packagingFeePaise = params.settings.packaging_fee_paise;
  const taxableAmount = discountedSubtotal + packagingFeePaise;
  const taxPaise = params.settings.tax_inclusive
    ? 0
    : calculateIntegerBpsPaise(taxableAmount, params.settings.tax_rate_bps);

  const totalPaise = discountedSubtotal + deliveryFeePaise + packagingFeePaise + taxPaise;

  return {
    subtotal_paise: subtotalPaise,
    discount_paise: discountPaise,
    delivery_fee_paise: deliveryFeePaise,
    packaging_fee_paise: packagingFeePaise,
    tax_paise: taxPaise,
    total_paise: totalPaise,
  };
}

export function resolveDeliveryEligibilityAndZoneFee(params: {
  settings: RestaurantSettings;
  address: Address | null;
}): {
  deliveryEligible: boolean;
  deliveryEligibilityMessage: string;
  zoneDeliveryFeePaise: number | null;
} {
  if (!params.address) {
    return {
      deliveryEligible: false,
      deliveryEligibilityMessage: 'Select a delivery address to check serviceability.',
      zoneDeliveryFeePaise: null,
    };
  }

  if (params.settings.delivery_enabled === false) {
    return {
      deliveryEligible: false,
      deliveryEligibilityMessage: 'Delivery is currently paused by the restaurant.',
      zoneDeliveryFeePaise: null,
    };
  }

  const pin = params.address.postal_code.trim();
  const zones = Array.isArray(params.settings.delivery_zones)
    ? params.settings.delivery_zones
    : [];

  if (zones.length > 0) {
    const activeZones = zones.filter((z) => z.is_active);
    const matching = activeZones.find((z) =>
      Array.isArray(z.postal_codes) && z.postal_codes.map((p) => p.trim()).includes(pin),
    );
    if (!matching) {
      return {
        deliveryEligible: false,
        deliveryEligibilityMessage: `Sorry, PIN ${pin} is outside our active delivery zones.`,
        zoneDeliveryFeePaise: null,
      };
    }
    return {
      deliveryEligible: true,
      deliveryEligibilityMessage: `Delivery available to ${matching.name} (PIN ${pin}).`,
      zoneDeliveryFeePaise: matching.fee_paise,
    };
  }

  if (
    Array.isArray(params.settings.serviceable_postal_codes) &&
    params.settings.serviceable_postal_codes.length > 0
  ) {
    if (params.settings.serviceable_postal_codes.map((p) => p.trim()).includes(pin)) {
      return {
        deliveryEligible: true,
        deliveryEligibilityMessage: `Delivery available to PIN ${pin}.`,
        zoneDeliveryFeePaise: null,
      };
    }
    return {
      deliveryEligible: false,
      deliveryEligibilityMessage: `Sorry, PIN ${pin} is outside our current delivery area.`,
      zoneDeliveryFeePaise: null,
    };
  }

  return {
    deliveryEligible: true,
    deliveryEligibilityMessage: `Delivering to ${params.address.locality}, ${params.address.city}.`,
    zoneDeliveryFeePaise: null,
  };
}

export function evaluateCheckoutEligibility(params: {
  settings: RestaurantSettings;
  address: Address | null;
  subtotalPaise: number;
}): CheckoutEligibility {
  const openStatus = getRestaurantOpenStatus(params.settings);
  const minPaise = params.settings.min_order_paise;
  const meetsMinimumOrder = params.subtotalPaise >= minPaise;
  const shortfallPaise = Math.max(0, minPaise - params.subtotalPaise);

  const deliveryCheck = resolveDeliveryEligibilityAndZoneFee({
    settings: params.settings,
    address: params.address,
  });

  return {
    restaurantOpen: openStatus.isOpen,
    restaurantStatusLabel: openStatus.label,
    deliveryEligible: deliveryCheck.deliveryEligible,
    deliveryEligibilityMessage: deliveryCheck.deliveryEligibilityMessage,
    meetsMinimumOrder,
    minimumOrderMessage: meetsMinimumOrder
      ? null
      : `Add ₹${Math.trunc((shortfallPaise + 99) / 100)} more to meet the minimum order of ₹${Math.trunc(minPaise / 100)}.`,
  };
}
