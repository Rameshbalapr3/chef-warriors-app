export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_MENU_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB matching menu-images bucket limit
export const MENU_IMAGES_BUCKET = 'menu-images';

export type DietaryLabel = 'veg' | 'non_veg' | 'egg' | 'vegan';
export type DiscountType = 'percentage' | 'flat_paise';

const VALID_DIETARY_LABELS = new Set<string>(['veg', 'non_veg', 'egg', 'vegan']);

/**
 * Converts a decimal rupee string (e.g. "249.50") to integer paise cleanly
 * without IEEE-754 floating-point drift. Returns null if invalid or negative.
 */
export function parseRupeesToPaise(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  const [wholePart, fracPart = ''] = trimmed.split('.');
  const rupees = Number.parseInt(wholePart, 10);
  const paise = Number.parseInt(fracPart.padEnd(2, '0'), 10);
  if (!Number.isSafeInteger(rupees) || !Number.isSafeInteger(paise)) {
    return null;
  }
  return rupees * 100 + paise;
}

export function formatPaiseForInput(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise)) return '';
  const safe = Math.max(0, Math.trunc(paise));
  const whole = Math.trunc(safe / 100);
  const frac = safe % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, '0')}`;
}

export function slugifyName(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'item';
}

export function validateMenuImageFile(file: {
  type: string;
  size: number;
}): { ok: true } | { ok: false; message: string } {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return {
      ok: false,
      message: 'Unsupported image format. Upload JPEG, PNG, or WebP images only.',
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, message: 'Selected image file is empty.' };
  }
  if (file.size > MAX_MENU_IMAGE_BYTES) {
    return {
      ok: false,
      message: 'Image exceeds the 5 MB size limit.',
    };
  }
  return { ok: true };
}

export function extractMenuImageStoragePath(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const marker = `/storage/v1/object/public/${MENU_IMAGES_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = url.slice(idx + marker.length).split('?')[0]?.trim() ?? '';
  if (!rawPath || rawPath.includes('..')) return null;
  return decodeURIComponent(rawPath);
}

export interface CategoryPayload {
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  sort_order: number;
  is_active: boolean;
}

export function validateCategoryInput(raw: Record<string, unknown>):
  | { ok: true; data: CategoryPayload }
  | { ok: false; message: string } {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (name.length < 2 || name.length > 80) {
    return { ok: false, message: 'Category name must be between 2 and 80 characters.' };
  }
  const slug =
    typeof raw.slug === 'string' && raw.slug.trim().length > 0
      ? slugifyName(raw.slug)
      : slugifyName(name);

  const sortOrder =
    raw.sort_order === undefined ? 0 : Math.trunc(Number(raw.sort_order));
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 9999) {
    return { ok: false, message: 'Display order must be a non-negative integer.' };
  }

  const description =
    typeof raw.description === 'string' && raw.description.trim().length > 0
      ? raw.description.trim().slice(0, 300)
      : null;

  const imageUrl =
    typeof raw.image_url === 'string' && raw.image_url.trim().length > 0
      ? raw.image_url.trim()
      : null;

  return {
    ok: true,
    data: {
      name,
      slug,
      description,
      image_url: imageUrl,
      sort_order: sortOrder,
      is_active: raw.is_active !== false,
    },
  };
}

export interface ProductPayload {
  category_id: string;
  name: string;
  slug: string;
  description: string | null;
  images: string[];
  price_paise: number;
  offer_price_paise: number | null;
  dietary_label: DietaryLabel | null;
  is_featured: boolean;
  is_available: boolean;
  is_active: boolean;
  prep_time_minutes: number | null;
  sort_order: number;
}

export function validateProductInput(raw: Record<string, unknown>):
  | { ok: true; data: ProductPayload }
  | { ok: false; message: string } {
  const categoryId = typeof raw.category_id === 'string' ? raw.category_id.trim() : '';
  if (!UUID_REGEX.test(categoryId)) {
    return { ok: false, message: 'Please select a valid category.' };
  }

  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (name.length < 2 || name.length > 120) {
    return { ok: false, message: 'Product name must be between 2 and 120 characters.' };
  }

  const slug =
    typeof raw.slug === 'string' && raw.slug.trim().length > 0
      ? slugifyName(raw.slug)
      : slugifyName(name);

  const pricePaise = Number(raw.price_paise);
  if (!Number.isInteger(pricePaise) || pricePaise < 0) {
    return { ok: false, message: 'Base price must be a non-negative integer in paise.' };
  }

  let offerPricePaise: number | null = null;
  if (raw.offer_price_paise !== null && raw.offer_price_paise !== undefined) {
    offerPricePaise = Number(raw.offer_price_paise);
    if (
      !Number.isInteger(offerPricePaise) ||
      offerPricePaise < 0 ||
      offerPricePaise >= pricePaise
    ) {
      return {
        ok: false,
        message: 'Offer price must be at least 0 and strictly less than the base price.',
      };
    }
  }

  let dietaryLabel: DietaryLabel | null = null;
  if (raw.dietary_label !== null && raw.dietary_label !== undefined && raw.dietary_label !== '') {
    if (typeof raw.dietary_label !== 'string' || !VALID_DIETARY_LABELS.has(raw.dietary_label)) {
      return { ok: false, message: 'Invalid dietary label.' };
    }
    dietaryLabel = raw.dietary_label as DietaryLabel;
  }

  let prepTime: number | null = null;
  if (raw.prep_time_minutes !== null && raw.prep_time_minutes !== undefined && raw.prep_time_minutes !== '') {
    prepTime = Number(raw.prep_time_minutes);
    if (!Number.isInteger(prepTime) || prepTime <= 0 || prepTime > 240) {
      return { ok: false, message: 'Preparation time must be between 1 and 240 minutes.' };
    }
  }

  const sortOrder =
    raw.sort_order === undefined ? 0 : Math.trunc(Number(raw.sort_order));
  if (!Number.isInteger(sortOrder) || sortOrder < 0) {
    return { ok: false, message: 'Sort order must be a non-negative integer.' };
  }

  const images = Array.isArray(raw.images)
    ? raw.images.filter((u): u is string => typeof u === 'string' && u.trim().length > 0).map((u) => u.trim())
    : [];

  const description =
    typeof raw.description === 'string' && raw.description.trim().length > 0
      ? raw.description.trim().slice(0, 600)
      : null;

  return {
    ok: true,
    data: {
      category_id: categoryId,
      name,
      slug,
      description,
      images,
      price_paise: pricePaise,
      offer_price_paise: offerPricePaise,
      dietary_label: dietaryLabel,
      is_featured: Boolean(raw.is_featured),
      is_available: raw.is_available !== false,
      is_active: raw.is_active !== false,
      prep_time_minutes: prepTime,
      sort_order: sortOrder,
    },
  };
}

export interface VariantPayload {
  product_id: string;
  name: string;
  price_paise: number | null;
  price_delta_paise: number;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
}

export function validateVariantInput(raw: Record<string, unknown>):
  | { ok: true; data: VariantPayload }
  | { ok: false; message: string } {
  const productId = typeof raw.product_id === 'string' ? raw.product_id.trim() : '';
  if (!UUID_REGEX.test(productId)) {
    return { ok: false, message: 'Valid product_id is required.' };
  }
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (name.length < 1 || name.length > 80) {
    return { ok: false, message: 'Variant name must be between 1 and 80 characters.' };
  }

  let pricePaise: number | null = null;
  if (raw.price_paise !== null && raw.price_paise !== undefined) {
    pricePaise = Number(raw.price_paise);
    if (!Number.isInteger(pricePaise) || pricePaise < 0) {
      return { ok: false, message: 'Variant price must be a non-negative integer in paise.' };
    }
  }

  const priceDeltaPaise =
    raw.price_delta_paise === undefined ? 0 : Number(raw.price_delta_paise);
  if (!Number.isInteger(priceDeltaPaise)) {
    return { ok: false, message: 'Variant price delta must be an integer in paise.' };
  }

  if (pricePaise === null && raw.price_delta_paise === undefined) {
    return { ok: false, message: 'Provide either a variant price or a price adjustment.' };
  }

  const sortOrder =
    raw.sort_order === undefined ? 0 : Math.trunc(Number(raw.sort_order));

  return {
    ok: true,
    data: {
      product_id: productId,
      name,
      price_paise: pricePaise,
      price_delta_paise: priceDeltaPaise,
      is_default: Boolean(raw.is_default),
      is_active: raw.is_active !== false,
      sort_order: Number.isInteger(sortOrder) && sortOrder >= 0 ? sortOrder : 0,
    },
  };
}

export interface AddonGroupPayload {
  product_id: string;
  name: string;
  description: string | null;
  min_select: number;
  max_select: number;
  is_required: boolean;
  is_active: boolean;
  sort_order: number;
}

export function validateAddonGroupInput(raw: Record<string, unknown>):
  | { ok: true; data: AddonGroupPayload }
  | { ok: false; message: string } {
  const productId = typeof raw.product_id === 'string' ? raw.product_id.trim() : '';
  if (!UUID_REGEX.test(productId)) {
    return { ok: false, message: 'Valid product_id is required.' };
  }
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (name.length < 1 || name.length > 80) {
    return { ok: false, message: 'Add-on group name must be between 1 and 80 characters.' };
  }

  const minSelect = raw.min_select === undefined ? 0 : Number(raw.min_select);
  const maxSelect = raw.max_select === undefined ? 1 : Number(raw.max_select);
  if (!Number.isInteger(minSelect) || minSelect < 0) {
    return { ok: false, message: 'Minimum selection must be 0 or higher.' };
  }
  if (!Number.isInteger(maxSelect) || maxSelect < 1 || maxSelect < minSelect) {
    return {
      ok: false,
      message: 'Maximum selection must be at least 1 and greater than or equal to minimum.',
    };
  }

  const sortOrder =
    raw.sort_order === undefined ? 0 : Math.trunc(Number(raw.sort_order));

  return {
    ok: true,
    data: {
      product_id: productId,
      name,
      description:
        typeof raw.description === 'string' && raw.description.trim()
          ? raw.description.trim().slice(0, 200)
          : null,
      min_select: minSelect,
      max_select: maxSelect,
      is_required: Boolean(raw.is_required) || minSelect > 0,
      is_active: raw.is_active !== false,
      sort_order: Number.isInteger(sortOrder) && sortOrder >= 0 ? sortOrder : 0,
    },
  };
}

export interface AddonPayload {
  addon_group_id: string;
  name: string;
  price_paise: number;
  dietary_label: DietaryLabel | null;
  is_available: boolean;
  is_active: boolean;
  sort_order: number;
}

export function validateAddonInput(raw: Record<string, unknown>):
  | { ok: true; data: AddonPayload }
  | { ok: false; message: string } {
  const groupId = typeof raw.addon_group_id === 'string' ? raw.addon_group_id.trim() : '';
  if (!UUID_REGEX.test(groupId)) {
    return { ok: false, message: 'Valid addon_group_id is required.' };
  }
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (name.length < 1 || name.length > 80) {
    return { ok: false, message: 'Add-on name must be between 1 and 80 characters.' };
  }
  const pricePaise = Number(raw.price_paise);
  if (!Number.isInteger(pricePaise) || pricePaise < 0) {
    return { ok: false, message: 'Add-on price must be a non-negative integer in paise.' };
  }

  let dietaryLabel: DietaryLabel | null = null;
  if (raw.dietary_label !== null && raw.dietary_label !== undefined && raw.dietary_label !== '') {
    if (typeof raw.dietary_label !== 'string' || !VALID_DIETARY_LABELS.has(raw.dietary_label)) {
      return { ok: false, message: 'Invalid dietary label.' };
    }
    dietaryLabel = raw.dietary_label as DietaryLabel;
  }

  const sortOrder =
    raw.sort_order === undefined ? 0 : Math.trunc(Number(raw.sort_order));

  return {
    ok: true,
    data: {
      addon_group_id: groupId,
      name,
      price_paise: pricePaise,
      dietary_label: dietaryLabel,
      is_available: raw.is_available !== false,
      is_active: raw.is_active !== false,
      sort_order: Number.isInteger(sortOrder) && sortOrder >= 0 ? sortOrder : 0,
    },
  };
}

export interface CouponPayload {
  code: string;
  title: string;
  description: string | null;
  discount_type: DiscountType;
  discount_value: number;
  max_discount_paise: number | null;
  min_order_paise: number;
  valid_from: string;
  valid_until: string;
  max_total_uses: number | null;
  max_uses_per_user: number;
  is_public: boolean;
  is_active: boolean;
}

export function validateCouponInput(raw: Record<string, unknown>):
  | { ok: true; data: CouponPayload }
  | { ok: false; message: string } {
  const code = typeof raw.code === 'string' ? raw.code.trim().toUpperCase() : '';
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
    return {
      ok: false,
      message: 'Coupon code must be 3–32 uppercase alphanumeric characters, hyphens, or underscores.',
    };
  }

  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (title.length < 2 || title.length > 100) {
    return { ok: false, message: 'Coupon title must be between 2 and 100 characters.' };
  }

  const discountType = raw.discount_type;
  if (discountType !== 'percentage' && discountType !== 'flat_paise') {
    return { ok: false, message: 'Discount type must be percentage or flat INR.' };
  }

  const discountValue = Number(raw.discount_value);
  if (!Number.isInteger(discountValue) || discountValue <= 0) {
    return { ok: false, message: 'Discount value must be a positive integer.' };
  }
  if (discountType === 'percentage' && discountValue > 100) {
    return { ok: false, message: 'Percentage discount cannot exceed 100%.' };
  }

  let maxDiscountPaise: number | null = null;
  if (raw.max_discount_paise !== null && raw.max_discount_paise !== undefined) {
    maxDiscountPaise = Number(raw.max_discount_paise);
    if (!Number.isInteger(maxDiscountPaise) || maxDiscountPaise <= 0) {
      return { ok: false, message: 'Max discount must be greater than 0.' };
    }
  }

  const minOrderPaise = raw.min_order_paise === undefined ? 0 : Number(raw.min_order_paise);
  if (!Number.isInteger(minOrderPaise) || minOrderPaise < 0) {
    return { ok: false, message: 'Minimum order amount must be 0 or higher.' };
  }

  const validFrom = new Date(String(raw.valid_from ?? ''));
  const validUntil = new Date(String(raw.valid_until ?? ''));
  if (Number.isNaN(validFrom.getTime()) || Number.isNaN(validUntil.getTime())) {
    return { ok: false, message: 'Provide valid start and end dates.' };
  }
  if (validUntil <= validFrom) {
    return { ok: false, message: 'Expiry date must be later than start date.' };
  }

  let maxTotalUses: number | null = null;
  if (raw.max_total_uses !== null && raw.max_total_uses !== undefined) {
    maxTotalUses = Number(raw.max_total_uses);
    if (!Number.isInteger(maxTotalUses) || maxTotalUses <= 0) {
      return { ok: false, message: 'Max total uses must be a positive integer.' };
    }
  }

  const maxUsesPerUser =
    raw.max_uses_per_user === undefined ? 1 : Number(raw.max_uses_per_user);
  if (!Number.isInteger(maxUsesPerUser) || maxUsesPerUser <= 0) {
    return { ok: false, message: 'Max uses per user must be at least 1.' };
  }

  return {
    ok: true,
    data: {
      code,
      title,
      description:
        typeof raw.description === 'string' && raw.description.trim()
          ? raw.description.trim().slice(0, 300)
          : null,
      discount_type: discountType,
      discount_value: discountValue,
      max_discount_paise: maxDiscountPaise,
      min_order_paise: minOrderPaise,
      valid_from: validFrom.toISOString(),
      valid_until: validUntil.toISOString(),
      max_total_uses: maxTotalUses,
      max_uses_per_user: maxUsesPerUser,
      is_public: raw.is_public !== false,
      is_active: raw.is_active !== false,
    },
  };
}
