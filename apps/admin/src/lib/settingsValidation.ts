export interface DayHoursRule {
  open: string;
  close: string;
  closed?: boolean;
}

export interface HolidayClosureRule {
  date: string;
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

export interface AdminRestaurantSettings {
  id: string;
  singleton_key: boolean;
  name: string;
  tagline: string | null;
  logo_url: string | null;
  banner_url: string | null;
  branch_name: string;
  address_line: string;
  locality: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  latitude: number | null;
  longitude: number | null;
  gst_number: string | null;
  is_active: boolean;
  timezone: string;
  currency: string;
  is_open_override: boolean | null;
  accepting_orders: boolean;
  opening_hours: Record<string, DayHoursRule>;
  holiday_closures: HolidayClosureRule[];
  delivery_enabled: boolean;
  min_order_paise: number;
  base_delivery_fee_paise: number;
  free_delivery_above_paise: number | null;
  packaging_fee_paise: number;
  delivery_radius_km: number;
  estimated_prep_minutes: number;
  estimated_delivery_minutes: number;
  serviceable_postal_codes: string[];
  delivery_zones: DeliveryZoneRule[];
  tax_rate_bps: number;
  tax_inclusive: boolean;
  cod_enabled: boolean;
  cod_max_order_paise: number | null;
  online_payment_enabled: boolean;
  support_phone: string | null;
  support_whatsapp: string | null;
  support_email: string | null;
  privacy_policy_url?: string | null;
  terms_url?: string | null;
  refund_policy_text?: string | null;
  created_at?: string;
  updated_at?: string;
}

export const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export const WEEKDAY_LABELS: Record<(typeof WEEKDAY_KEYS)[number], string> = {
  mon: 'Monday',
  tue: 'Tuesday',
  wed: 'Wednesday',
  thu: 'Thursday',
  fri: 'Friday',
  sat: 'Saturday',
  sun: 'Sunday',
};

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const PIN_REGEX = /^\d{6}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+]?[0-9\s()-]{7,20}$/;

export function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isValidSupportNumber(value: string): boolean {
  const trimmed = value.trim();
  if (!PHONE_REGEX.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function isValidPostalCode(pin: string): boolean {
  return PIN_REGEX.test(pin.trim());
}

export function isValidGstNumber(gst: string): boolean {
  return GSTIN_REGEX.test(gst.trim().toUpperCase());
}

export function validateRestaurantSettingsUpdate(raw: Record<string, unknown>):
  | { ok: true; data: Partial<AdminRestaurantSettings> }
  | { ok: false; message: string } {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (name.length < 2 || name.length > 100) {
    return { ok: false, message: 'Restaurant name must be between 2 and 100 characters.' };
  }

  const branchName = typeof raw.branch_name === 'string' ? raw.branch_name.trim() : '';
  if (branchName.length < 2 || branchName.length > 100) {
    return { ok: false, message: 'Branch name must be between 2 and 100 characters.' };
  }

  const supportPhone =
    typeof raw.support_phone === 'string' && raw.support_phone.trim().length > 0
      ? raw.support_phone.trim()
      : null;
  if (supportPhone && !isValidSupportNumber(supportPhone)) {
    return { ok: false, message: 'Contact phone number is invalid (7–15 digits).' };
  }

  const supportWhatsapp =
    typeof raw.support_whatsapp === 'string' && raw.support_whatsapp.trim().length > 0
      ? raw.support_whatsapp.trim()
      : null;
  if (supportWhatsapp && !isValidSupportNumber(supportWhatsapp)) {
    return { ok: false, message: 'WhatsApp support number is invalid (7–15 digits).' };
  }

  const supportEmail =
    typeof raw.support_email === 'string' && raw.support_email.trim().length > 0
      ? raw.support_email.trim()
      : null;
  if (supportEmail && !EMAIL_REGEX.test(supportEmail)) {
    return { ok: false, message: 'Contact email address is invalid.' };
  }

  const privacyPolicyUrl =
    typeof raw.privacy_policy_url === 'string' && raw.privacy_policy_url.trim().length > 0
      ? raw.privacy_policy_url.trim()
      : null;
  if (privacyPolicyUrl && !isValidHttpUrl(privacyPolicyUrl)) {
    return { ok: false, message: 'Privacy Policy URL must start with http:// or https://.' };
  }

  const termsUrl =
    typeof raw.terms_url === 'string' && raw.terms_url.trim().length > 0
      ? raw.terms_url.trim()
      : null;
  if (termsUrl && !isValidHttpUrl(termsUrl)) {
    return { ok: false, message: 'Terms & Conditions URL must start with http:// or https://.' };
  }

  const refundPolicyText =
    typeof raw.refund_policy_text === 'string' && raw.refund_policy_text.trim().length > 0
      ? raw.refund_policy_text.trim().slice(0, 2000)
      : null;

  const gstNumber =
    typeof raw.gst_number === 'string' && raw.gst_number.trim().length > 0
      ? raw.gst_number.trim().toUpperCase()
      : null;
  if (gstNumber && !isValidGstNumber(gstNumber)) {
    return {
      ok: false,
      message: 'GST number must be a valid 15-character Indian GSTIN (e.g. 27ABCDE1234F1Z5).',
    };
  }

  let latitude: number | null = null;
  if (raw.latitude !== null && raw.latitude !== undefined && raw.latitude !== '') {
    latitude = Number(raw.latitude);
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
      return { ok: false, message: 'Latitude must be between -90 and 90.' };
    }
  }

  let longitude: number | null = null;
  if (raw.longitude !== null && raw.longitude !== undefined && raw.longitude !== '') {
    longitude = Number(raw.longitude);
    if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      return { ok: false, message: 'Longitude must be between -180 and 180.' };
    }
  }

  // Opening Hours validation
  const rawHours = (raw.opening_hours ?? {}) as Record<string, DayHoursRule>;
  const openingHours: Record<string, DayHoursRule> = {};
  for (const day of WEEKDAY_KEYS) {
    const entry = rawHours[day];
    if (!entry) {
      openingHours[day] = { open: '11:00', close: '23:00', closed: false };
      continue;
    }
    const closed = Boolean(entry.closed);
    const open = String(entry.open ?? '11:00').trim();
    const close = String(entry.close ?? '23:00').trim();
    if (!closed) {
      if (!HHMM_REGEX.test(open) || !HHMM_REGEX.test(close)) {
        return {
          ok: false,
          message: `Invalid opening or closing time for ${WEEKDAY_LABELS[day]}. Use HH:MM (24h).`,
        };
      }
      if (open >= close) {
        return {
          ok: false,
          message: `Closing time must be later than opening time for ${WEEKDAY_LABELS[day]}.`,
        };
      }
    }
    openingHours[day] = { open, close, closed };
  }

  // Holiday closures / special hours validation
  const rawHolidays = Array.isArray(raw.holiday_closures)
    ? (raw.holiday_closures as HolidayClosureRule[])
    : [];
  const holidayClosures: HolidayClosureRule[] = [];
  for (const h of rawHolidays) {
    const date = String(h.date ?? '').trim();
    const label = String(h.label ?? '').trim();
    const closed = h.closed !== false;
    if (!DATE_REGEX.test(date)) {
      return { ok: false, message: 'Holiday date must follow YYYY-MM-DD format.' };
    }
    if (label.length < 2) {
      return { ok: false, message: `Provide a reason/label for holiday on ${date}.` };
    }
    if (!closed) {
      const open = String(h.open ?? '').trim();
      const close = String(h.close ?? '').trim();
      if (!HHMM_REGEX.test(open) || !HHMM_REGEX.test(close) || open >= close) {
        return {
          ok: false,
          message: `Special opening hours on ${date} must have valid HH:MM times with close > open.`,
        };
      }
      holidayClosures.push({ date, label, closed: false, open, close });
    } else {
      holidayClosures.push({ date, label, closed: true });
    }
  }

  // Delivery & Pricing validations (integer paise only)
  const minOrderPaise = Number(raw.min_order_paise ?? 0);
  const baseDeliveryFeePaise = Number(raw.base_delivery_fee_paise ?? 0);
  const packagingFeePaise = Number(raw.packaging_fee_paise ?? 0);
  if (
    !Number.isInteger(minOrderPaise) ||
    minOrderPaise < 0 ||
    !Number.isInteger(baseDeliveryFeePaise) ||
    baseDeliveryFeePaise < 0 ||
    !Number.isInteger(packagingFeePaise) ||
    packagingFeePaise < 0
  ) {
    return {
      ok: false,
      message: 'Minimum order, delivery fee, and packaging charges must be non-negative integers in paise.',
    };
  }

  let freeDeliveryAbovePaise: number | null = null;
  if (
    raw.free_delivery_above_paise !== null &&
    raw.free_delivery_above_paise !== undefined &&
    raw.free_delivery_above_paise !== ''
  ) {
    freeDeliveryAbovePaise = Number(raw.free_delivery_above_paise);
    if (!Number.isInteger(freeDeliveryAbovePaise) || freeDeliveryAbovePaise < 0) {
      return { ok: false, message: 'Free delivery threshold must be 0 or greater in paise.' };
    }
  }

  const deliveryRadiusKm = Number(raw.delivery_radius_km ?? 5);
  if (!Number.isFinite(deliveryRadiusKm) || deliveryRadiusKm < 0 || deliveryRadiusKm > 200) {
    return { ok: false, message: 'Delivery radius must be between 0 and 200 km.' };
  }

  const estimatedPrepMinutes = Number(raw.estimated_prep_minutes ?? 20);
  const estimatedDeliveryMinutes = Number(raw.estimated_delivery_minutes ?? 35);
  if (
    !Number.isInteger(estimatedPrepMinutes) ||
    estimatedPrepMinutes < 1 ||
    estimatedPrepMinutes > 180 ||
    !Number.isInteger(estimatedDeliveryMinutes) ||
    estimatedDeliveryMinutes < 1 ||
    estimatedDeliveryMinutes > 240
  ) {
    return {
      ok: false,
      message: 'Preparation (1–180m) and delivery estimates (1–240m) must be valid integers.',
    };
  }

  // Delivery Zones validation
  const rawZones = Array.isArray(raw.delivery_zones)
    ? (raw.delivery_zones as DeliveryZoneRule[])
    : [];
  const deliveryZones: DeliveryZoneRule[] = [];
  for (const zone of rawZones) {
    const zName = String(zone.name ?? '').trim();
    if (zName.length < 2) {
      return { ok: false, message: 'Each delivery zone must have a name (at least 2 characters).' };
    }
    const pins = Array.isArray(zone.postal_codes)
      ? Array.from(new Set(zone.postal_codes.map((p) => String(p).trim()).filter(Boolean)))
      : [];
    if (pins.length === 0 || pins.some((pin) => !isValidPostalCode(pin))) {
      return {
        ok: false,
        message: `Delivery zone "${zName}" must contain valid 6-digit PIN codes.`,
      };
    }
    let zoneFee: number | null = null;
    if (zone.fee_paise !== null && zone.fee_paise !== undefined) {
      zoneFee = Number(zone.fee_paise);
      if (!Number.isInteger(zoneFee) || zoneFee < 0) {
        return {
          ok: false,
          message: `Delivery fee for zone "${zName}" must be 0 or higher in paise.`,
        };
      }
    }
    deliveryZones.push({
      id: String(zone.id || `zone-${deliveryZones.length + 1}`),
      name: zName,
      postal_codes: pins,
      fee_paise: zoneFee,
      is_active: zone.is_active !== false,
    });
  }

  // Derive serviceable_postal_codes cleanly from active delivery zones if zones are configured
  const explicitPins = Array.isArray(raw.serviceable_postal_codes)
    ? Array.from(
      new Set(
        (raw.serviceable_postal_codes as string[])
          .map((p) => String(p).trim())
          .filter(Boolean),
      ),
    )
    : [];

  for (const pin of explicitPins) {
    if (!isValidPostalCode(pin)) {
      return { ok: false, message: `Invalid 6-digit postal code: ${pin}` };
    }
  }

  const serviceablePostalCodes =
    deliveryZones.length > 0
      ? Array.from(
        new Set(
          deliveryZones
            .filter((z) => z.is_active)
            .flatMap((z) => z.postal_codes),
        ),
      )
      : explicitPins;

  // Tax (GST bps: 0..5000 = 0%..50%)
  const taxRateBps = Number(raw.tax_rate_bps ?? 500);
  if (!Number.isInteger(taxRateBps) || taxRateBps < 0 || taxRateBps > 5000) {
    return { ok: false, message: 'GST rate must be between 0% and 50% (0–5000 bps).' };
  }

  // COD Payment Settings (Razorpay remains deferred until next milestone)
  let codMaxOrderPaise: number | null = null;
  if (
    raw.cod_max_order_paise !== null &&
    raw.cod_max_order_paise !== undefined &&
    raw.cod_max_order_paise !== ''
  ) {
    codMaxOrderPaise = Number(raw.cod_max_order_paise);
    if (!Number.isInteger(codMaxOrderPaise) || codMaxOrderPaise <= 0) {
      return { ok: false, message: 'COD maximum order limit must be greater than 0.' };
    }
  }

  const openOverride =
    raw.is_open_override === true ? true : raw.is_open_override === false ? false : null;

  return {
    ok: true,
    data: {
      name,
      tagline:
        typeof raw.tagline === 'string' && raw.tagline.trim() ? raw.tagline.trim().slice(0, 240) : null,
      logo_url:
        typeof raw.logo_url === 'string' && raw.logo_url.trim() ? raw.logo_url.trim() : null,
      branch_name: branchName,
      address_line: typeof raw.address_line === 'string' ? raw.address_line.trim() : '',
      locality:
        typeof raw.locality === 'string' && raw.locality.trim() ? raw.locality.trim() : null,
      city: typeof raw.city === 'string' ? raw.city.trim() : '',
      state: typeof raw.state === 'string' ? raw.state.trim() : '',
      postal_code: typeof raw.postal_code === 'string' ? raw.postal_code.trim() : '',
      latitude,
      longitude,
      gst_number: gstNumber,
      is_active: raw.is_active !== false,
      timezone: typeof raw.timezone === 'string' && raw.timezone.trim() ? raw.timezone.trim() : 'Asia/Kolkata',
      accepting_orders: raw.accepting_orders !== false,
      is_open_override: openOverride,
      opening_hours: openingHours,
      holiday_closures: holidayClosures,
      delivery_enabled: raw.delivery_enabled !== false,
      min_order_paise: minOrderPaise,
      base_delivery_fee_paise: baseDeliveryFeePaise,
      free_delivery_above_paise: freeDeliveryAbovePaise,
      packaging_fee_paise: packagingFeePaise,
      delivery_radius_km: deliveryRadiusKm,
      estimated_prep_minutes: estimatedPrepMinutes,
      estimated_delivery_minutes: estimatedDeliveryMinutes,
      serviceable_postal_codes: serviceablePostalCodes,
      delivery_zones: deliveryZones,
      tax_rate_bps: taxRateBps,
      tax_inclusive: Boolean(raw.tax_inclusive),
      cod_enabled: raw.cod_enabled !== false,
      cod_max_order_paise: codMaxOrderPaise,
      online_payment_enabled: false,
      support_phone: supportPhone,
      support_whatsapp: supportWhatsapp,
      support_email: supportEmail,
      privacy_policy_url: privacyPolicyUrl,
      terms_url: termsUrl,
      refund_policy_text: refundPolicyText,
    },
  };
}
