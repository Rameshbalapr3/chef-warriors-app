export interface HolidayClosureRule {
  date: string; // YYYY-MM-DD in restaurant timezone
  label: string;
  closed: boolean;
  open?: string;
  close?: string;
}

export interface DeliveryZoneRule {
  id: string;
  name: string;
  postal_codes: string[];
  fee_paise: number | null;
  is_active: boolean;
}

export interface RestaurantSettingsRow {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  is_active?: boolean;
  is_open_override: boolean | null;
  accepting_orders: boolean;
  opening_hours: Record<string, { open: string; close: string; closed?: boolean }>;
  holiday_closures?: HolidayClosureRule[];
  delivery_enabled?: boolean;
  min_order_paise: number;
  base_delivery_fee_paise: number;
  free_delivery_above_paise: number | null;
  packaging_fee_paise: number;
  serviceable_postal_codes: string[];
  delivery_zones?: DeliveryZoneRule[];
  estimated_prep_minutes?: number;
  estimated_delivery_minutes?: number;
  tax_rate_bps: number;
  tax_inclusive: boolean;
  cod_enabled: boolean;
  cod_max_order_paise: number | null;
  online_payment_enabled: boolean;
}

export interface CouponRow {
  id: string;
  code: string;
  title: string;
  discount_type: 'percentage' | 'flat_paise';
  discount_value: number;
  max_discount_paise: number | null;
  min_order_paise: number;
  valid_from: string;
  valid_until: string;
  max_total_uses: number | null;
  max_uses_per_user: number;
  current_uses: number;
  is_active: boolean;
}

export function integerPercentagePaise(amountPaise: number, percent: number): number {
  const safeAmount = Math.max(0, Math.trunc(amountPaise));
  const safePercent = Math.max(0, Math.trunc(percent));
  return Math.trunc((safeAmount * safePercent + 50) / 100);
}

export function integerBpsPaise(amountPaise: number, bps: number): number {
  const safeAmount = Math.max(0, Math.trunc(amountPaise));
  const safeBps = Math.max(0, Math.trunc(bps));
  return Math.trunc((safeAmount * safeBps + 5000) / 10000);
}

function getLocalClockInfo(timezone: string, now: Date) {
  const tz = timezone || 'Asia/Kolkata';
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value || '1970';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  const weekday = (parts.find((p) => p.type === 'weekday')?.value || '').toLowerCase().slice(0, 3);
  const hour = parts.find((p) => p.type === 'hour')?.value || '00';
  const minute = parts.find((p) => p.type === 'minute')?.value || '00';

  return {
    dateStr: `${year}-${month}-${day}`,
    weekday,
    hhmm: `${hour}:${minute}`,
  };
}

export function isRestaurantCurrentlyOpen(
  settings: Pick<
    RestaurantSettingsRow,
    'is_open_override' | 'accepting_orders' | 'opening_hours' | 'timezone'
  > & {
    is_active?: boolean;
    holiday_closures?: HolidayClosureRule[];
  },
  now = new Date(),
): { open: boolean; reason?: string } {
  if (settings.is_active === false) {
    return { open: false, reason: 'Restaurant profile is currently inactive.' };
  }
  if (!settings.accepting_orders) {
    return { open: false, reason: 'Restaurant is currently not accepting online orders.' };
  }

  const clock = getLocalClockInfo(settings.timezone, now);
  const holiday = Array.isArray(settings.holiday_closures)
    ? settings.holiday_closures.find((h) => h.date === clock.dateStr)
    : undefined;

  if (holiday) {
    if (holiday.closed) {
      return {
        open: false,
        reason: holiday.label
          ? `Closed today for ${holiday.label}.`
          : 'Closed today for a temporary holiday.',
      };
    }
    if (holiday.open && holiday.close) {
      if (clock.hhmm < holiday.open || clock.hhmm > holiday.close) {
        return {
          open: false,
          reason: `Closed right now. Special hours today (${holiday.label || 'Holiday'}): ${holiday.open} - ${holiday.close}.`,
        };
      }
      return { open: true };
    }
  }

  if (settings.is_open_override === true) {
    return { open: true };
  }
  if (settings.is_open_override === false) {
    return { open: false, reason: 'Restaurant is currently closed.' };
  }

  const daySchedule = settings.opening_hours?.[clock.weekday];
  if (!daySchedule || daySchedule.closed) {
    return { open: false, reason: 'Restaurant is closed today.' };
  }

  if (clock.hhmm < daySchedule.open || clock.hhmm > daySchedule.close) {
    return {
      open: false,
      reason: `Restaurant is currently closed. Hours today: ${daySchedule.open} - ${daySchedule.close}.`,
    };
  }

  return { open: true };
}

export function resolveDeliveryZoneEligibility(params: {
  settings: Pick<
    RestaurantSettingsRow,
    'delivery_enabled' | 'serviceable_postal_codes' | 'delivery_zones' | 'base_delivery_fee_paise'
  >;
  postalCode: string;
}):
  | { eligible: true; deliveryFeePaise: number; zoneName: string | null }
  | { eligible: false; code: 'DELIVERY_DISABLED' | 'OUT_OF_DELIVERY_AREA'; message: string } {
  if (params.settings.delivery_enabled === false) {
    return {
      eligible: false,
      code: 'DELIVERY_DISABLED',
      message: 'Delivery is currently paused by the restaurant.',
    };
  }

  const normalizedPin = params.postalCode.trim();
  const zones = Array.isArray(params.settings.delivery_zones)
    ? params.settings.delivery_zones
    : [];

  if (zones.length > 0) {
    const activeZones = zones.filter((z) => z.is_active);
    const matchingZone = activeZones.find((z) =>
      Array.isArray(z.postal_codes) && z.postal_codes.map((p) => p.trim()).includes(normalizedPin),
    );
    if (!matchingZone) {
      return {
        eligible: false,
        code: 'OUT_OF_DELIVERY_AREA',
        message: `Sorry, PIN ${normalizedPin} is outside our active delivery zones.`,
      };
    }
    return {
      eligible: true,
      deliveryFeePaise:
        matchingZone.fee_paise !== null && matchingZone.fee_paise !== undefined
          ? matchingZone.fee_paise
          : params.settings.base_delivery_fee_paise,
      zoneName: matchingZone.name,
    };
  }

  if (
    Array.isArray(params.settings.serviceable_postal_codes) &&
    params.settings.serviceable_postal_codes.length > 0 &&
    !params.settings.serviceable_postal_codes.map((p) => p.trim()).includes(normalizedPin)
  ) {
    return {
      eligible: false,
      code: 'OUT_OF_DELIVERY_AREA',
      message: `Sorry, we do not currently deliver to postal code ${normalizedPin}.`,
    };
  }

  return {
    eligible: true,
    deliveryFeePaise: params.settings.base_delivery_fee_paise,
    zoneName: null,
  };
}

export function calculateCouponDiscountPaise(
  coupon: CouponRow,
  subtotalPaise: number,
  userUsageCount: number,
  now = new Date(),
): { valid: boolean; discountPaise: number; reason?: string } {
  if (!coupon.is_active) {
    return { valid: false, discountPaise: 0, reason: 'This promo code is no longer active.' };
  }
  const validFrom = new Date(coupon.valid_from);
  const validUntil = new Date(coupon.valid_until);
  if (now < validFrom || now > validUntil) {
    return { valid: false, discountPaise: 0, reason: 'This promo code has expired.' };
  }
  if (coupon.max_total_uses !== null && coupon.current_uses >= coupon.max_total_uses) {
    return { valid: false, discountPaise: 0, reason: 'This promo code has reached its usage limit.' };
  }
  if (userUsageCount >= coupon.max_uses_per_user) {
    return {
      valid: false,
      discountPaise: 0,
      reason: 'You have already used this promo code the maximum allowed times.',
    };
  }
  if (subtotalPaise < coupon.min_order_paise) {
    const minInr = Math.trunc(coupon.min_order_paise / 100);
    return {
      valid: false,
      discountPaise: 0,
      reason: `Minimum order of INR ${minInr} required for this promo code.`,
    };
  }

  let discountPaise = 0;
  if (coupon.discount_type === 'percentage') {
    discountPaise = integerPercentagePaise(subtotalPaise, coupon.discount_value);
    if (coupon.max_discount_paise !== null) {
      discountPaise = Math.min(discountPaise, coupon.max_discount_paise);
    }
  } else {
    discountPaise = coupon.discount_value;
  }

  discountPaise = Math.max(0, Math.min(discountPaise, subtotalPaise));
  return { valid: true, discountPaise };
}

export function calculateOrderTotalsPaise(params: {
  subtotalPaise: number;
  discountPaise: number;
  settings: RestaurantSettingsRow;
  deliveryFeeOverridePaise?: number | null;
}) {
  const subtotalPaise = Math.max(0, Math.trunc(params.subtotalPaise));
  const discountPaise = Math.max(0, Math.min(subtotalPaise, Math.trunc(params.discountPaise)));
  const discountedSubtotal = subtotalPaise - discountPaise;

  const qualifiesFreeDelivery =
    params.settings.free_delivery_above_paise !== null &&
    discountedSubtotal >= params.settings.free_delivery_above_paise;

  const applicableDeliveryBase =
    params.deliveryFeeOverridePaise !== null && params.deliveryFeeOverridePaise !== undefined
      ? params.deliveryFeeOverridePaise
      : params.settings.base_delivery_fee_paise;

  const deliveryFeePaise = qualifiesFreeDelivery ? 0 : applicableDeliveryBase;
  const packagingFeePaise = params.settings.packaging_fee_paise;

  const taxableAmount = discountedSubtotal + packagingFeePaise;
  const taxPaise = params.settings.tax_inclusive
    ? 0
    : integerBpsPaise(taxableAmount, params.settings.tax_rate_bps);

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
