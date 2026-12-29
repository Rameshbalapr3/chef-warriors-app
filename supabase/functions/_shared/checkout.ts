import {
  calculateCouponDiscountPaise,
  calculateOrderTotalsPaise,
  isRestaurantCurrentlyOpen,
  resolveDeliveryZoneEligibility,
  type CouponRow,
  type RestaurantSettingsRow,
} from './pricing.ts';

export interface CheckoutItemInput {
  product_id: string;
  variant_id?: string | null;
  addon_ids?: string[];
  quantity: number;
  special_instructions?: string | null;
}

export interface CheckoutValidationInput {
  userId: string;
  items: CheckoutItemInput[];
  address_id?: string | null;
  coupon_code?: string | null;
  payment_method?: 'cod' | 'razorpay';
}

export interface ValidatedOrderItem {
  product_id: string;
  variant_id: string | null;
  product_name: string;
  variant_name: string | null;
  dietary_label: string | null;
  unit_price_paise: number;
  addons_unit_total_paise: number;
  quantity: number;
  line_total_paise: number;
  addons_snapshot: Array<{
    addon_id: string;
    group_name: string;
    name: string;
    price_paise: number;
  }>;
  special_instructions: string | null;
}

export class CheckoutValidationError extends Error {
  code: string;
  status: number;
  details?: unknown;

  constructor(code: string, message: string, status = 400, details?: unknown) {
    super(message);
    this.name = 'CheckoutValidationError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Minimal structural Supabase client contract so checkout logic is testable across Deno & Jest
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ServiceDbClient = {
  from: (table: string) => any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc?: (fn: string, args?: Record<string, unknown>) => any;
};

interface ProductDbRow {
  id: string;
  name: string;
  price_paise: number;
  offer_price_paise: number | null;
  dietary_label: string | null;
  is_available: boolean;
  is_active: boolean;
  categories: { id: string; is_active: boolean } | Array<{ id: string; is_active: boolean }>;
  product_variants?: Array<{
    id: string;
    name: string;
    price_paise: number | null;
    price_delta_paise: number;
    is_active: boolean;
  }>;
  product_addon_groups?: Array<{
    id: string;
    name: string;
    min_select: number;
    max_select: number;
    is_required: boolean;
    is_active: boolean;
    addons?: Array<{
      id: string;
      name: string;
      price_paise: number;
      is_available: boolean;
      is_active: boolean;
    }>;
  }>;
}

export async function validateCheckoutServerSide(
  serviceClient: ServiceDbClient,
  input: CheckoutValidationInput,
) {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new CheckoutValidationError('EMPTY_CART', 'Your cart is empty.');
  }

  for (const item of input.items) {
    if (!item || typeof item.product_id !== 'string' || !UUID_REGEX.test(item.product_id)) {
      throw new CheckoutValidationError('INVALID_PRODUCT', 'One or more product IDs are invalid.');
    }
    if (item.variant_id && !UUID_REGEX.test(item.variant_id)) {
      throw new CheckoutValidationError('INVALID_VARIANT', 'One or more variant IDs are invalid.');
    }
    if (item.addon_ids && !item.addon_ids.every((id) => typeof id === 'string' && UUID_REGEX.test(id))) {
      throw new CheckoutValidationError('INVALID_ADDON', 'One or more add-on IDs are invalid.');
    }
  }

  if (input.address_id && !UUID_REGEX.test(input.address_id)) {
    throw new CheckoutValidationError('INVALID_ADDRESS', 'Invalid delivery address identifier.');
  }

  // 1. Load single-branch restaurant settings
  const { data: settings, error: settingsErr } = (await serviceClient
    .from('restaurant_settings')
    .select('*')
    .eq('singleton_key', true)
    .single()) as { data: RestaurantSettingsRow | null; error: unknown };

  if (settingsErr || !settings) {
    throw new CheckoutValidationError(
      'SETTINGS_UNAVAILABLE',
      'Restaurant configuration is unavailable.',
      500,
    );
  }

  const openCheck = isRestaurantCurrentlyOpen(settings);
  if (!openCheck.open) {
    throw new CheckoutValidationError(
      'RESTAURANT_CLOSED',
      openCheck.reason || 'Restaurant is currently closed.',
      400,
    );
  }

  // 2. Load requested products with category, variants, addon groups & addons
  const productIds = Array.from(new Set(input.items.map((i) => i.product_id)));
  const { data: products, error: productsErr } = (await serviceClient
    .from('products')
    .select(
      `
      id, name, price_paise, offer_price_paise, dietary_label, is_available, is_active,
      categories!inner(id, is_active),
      product_variants(id, name, price_paise, price_delta_paise, is_active),
      product_addon_groups(
        id, name, min_select, max_select, is_required, is_active,
        addons(id, name, price_paise, is_available, is_active)
      )
    `,
    )
    .in('id', productIds)) as { data: ProductDbRow[] | null; error: unknown };

  if (productsErr || !products) {
    throw new CheckoutValidationError('MENU_LOAD_FAILED', 'Unable to validate menu items.', 500);
  }

  const productMap = new Map<string, ProductDbRow>();
  for (const p of products) {
    productMap.set(p.id, p);
  }

  const validatedItems: ValidatedOrderItem[] = [];
  let subtotalPaise = 0;

  for (const item of input.items) {
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 50) {
      throw new CheckoutValidationError(
        'INVALID_QUANTITY',
        'Item quantity must be between 1 and 50.',
      );
    }

    const product = productMap.get(item.product_id);
    const category = Array.isArray(product?.categories)
      ? product?.categories[0]
      : product?.categories;

    if (!product || !product.is_active || !category?.is_active) {
      throw new CheckoutValidationError(
        'PRODUCT_UNAVAILABLE',
        'One or more items in your cart are no longer on the menu.',
      );
    }

    if (!product.is_available) {
      throw new CheckoutValidationError(
        'PRODUCT_OUT_OF_STOCK',
        `${product.name} is currently unavailable.`,
      );
    }

    const activeVariants = (product.product_variants || []).filter((v) => v.is_active);
    let selectedVariant: (typeof activeVariants)[number] | null = null;

    if (item.variant_id) {
      selectedVariant = activeVariants.find((v) => v.id === item.variant_id) || null;
      if (!selectedVariant) {
        throw new CheckoutValidationError(
          'INVALID_VARIANT',
          `Selected option for ${product.name} is no longer available.`,
        );
      }
    } else if (activeVariants.length > 0) {
      throw new CheckoutValidationError(
        'VARIANT_REQUIRED',
        `Please select a size/variant for ${product.name}.`,
      );
    }

    const baseEffectivePrice = product.offer_price_paise ?? product.price_paise;
    const unitPricePaise = selectedVariant
      ? selectedVariant.price_paise !== null
        ? selectedVariant.price_paise
        : Math.max(0, baseEffectivePrice + selectedVariant.price_delta_paise)
      : baseEffectivePrice;

    // Validate add-ons ownership and group selection rules
    const requestedAddonIds = Array.from(new Set(item.addon_ids || []));
    const activeGroups = (product.product_addon_groups || []).filter((g) => g.is_active);
    const addonLookup = new Map<
      string,
      { groupId: string; groupName: string; name: string; price_paise: number }
    >();

    for (const group of activeGroups) {
      for (const addon of group.addons || []) {
        if (addon.is_active && addon.is_available) {
          addonLookup.set(addon.id, {
            groupId: group.id,
            groupName: group.name,
            name: addon.name,
            price_paise: addon.price_paise,
          });
        }
      }
    }

    const selectedPerGroup = new Map<string, number>();
    const addonsSnapshot: ValidatedOrderItem['addons_snapshot'] = [];
    let addonsUnitTotalPaise = 0;

    for (const addonId of requestedAddonIds) {
      const addon = addonLookup.get(addonId);
      if (!addon) {
        throw new CheckoutValidationError(
          'INVALID_ADDON',
          `One or more add-ons for ${product.name} are unavailable.`,
        );
      }
      selectedPerGroup.set(addon.groupId, (selectedPerGroup.get(addon.groupId) || 0) + 1);
      addonsUnitTotalPaise += addon.price_paise;
      addonsSnapshot.push({
        addon_id: addonId,
        group_name: addon.groupName,
        name: addon.name,
        price_paise: addon.price_paise,
      });
    }

    for (const group of activeGroups) {
      const count = selectedPerGroup.get(group.id) || 0;
      const minRequired = group.is_required ? Math.max(1, group.min_select) : group.min_select;
      if (count < minRequired) {
        throw new CheckoutValidationError(
          'ADDON_MIN_REQUIRED',
          `Please select at least ${minRequired} option(s) in ${group.name} for ${product.name}.`,
        );
      }
      if (count > group.max_select) {
        throw new CheckoutValidationError(
          'ADDON_MAX_EXCEEDED',
          `You can select at most ${group.max_select} option(s) in ${group.name} for ${product.name}.`,
        );
      }
    }

    const lineTotalPaise = (unitPricePaise + addonsUnitTotalPaise) * item.quantity;
    subtotalPaise += lineTotalPaise;

    validatedItems.push({
      product_id: product.id,
      variant_id: selectedVariant ? selectedVariant.id : null,
      product_name: product.name,
      variant_name: selectedVariant ? selectedVariant.name : null,
      dietary_label: product.dietary_label,
      unit_price_paise: unitPricePaise,
      addons_unit_total_paise: addonsUnitTotalPaise,
      quantity: item.quantity,
      line_total_paise: lineTotalPaise,
      addons_snapshot: addonsSnapshot,
      special_instructions: item.special_instructions?.trim().slice(0, 240) || null,
    });
  }

  // 3. Minimum order check
  if (subtotalPaise < settings.min_order_paise) {
    throw new CheckoutValidationError(
      'MIN_ORDER_NOT_MET',
      `Minimum order amount is INR ${Math.trunc(settings.min_order_paise / 100)}.`,
    );
  }

  // 4. Address & delivery eligibility validation (strictly customer-owned)
  let addressSnapshot: Record<string, unknown> | null = null;
  let deliveryFeeOverridePaise: number | null = null;
  let deliveryZoneName: string | null = null;
  if (input.address_id) {
    const { data: address, error: addrErr } = await serviceClient
      .from('addresses')
      .select('*')
      .eq('id', input.address_id)
      .eq('user_id', input.userId)
      .single();

    if (addrErr || !address) {
      throw new CheckoutValidationError(
        'INVALID_ADDRESS',
        'Selected delivery address was not found for your account.',
        403,
      );
    }

    const deliveryCheck = resolveDeliveryZoneEligibility({
      settings,
      postalCode: String(address.postal_code || ''),
    });
    if (!deliveryCheck.eligible) {
      throw new CheckoutValidationError(deliveryCheck.code, deliveryCheck.message);
    }
    deliveryFeeOverridePaise = deliveryCheck.deliveryFeePaise;
    deliveryZoneName = deliveryCheck.zoneName;

    addressSnapshot = {
      id: address.id,
      label: address.label,
      recipient_name: address.recipient_name,
      phone: address.phone,
      address_line: address.address_line,
      landmark: address.landmark,
      locality: address.locality,
      city: address.city,
      state: address.state,
      postal_code: address.postal_code,
      delivery_instructions: address.delivery_instructions,
      latitude: address.latitude,
      longitude: address.longitude,
    };
  }

  // 5. Optional coupon validation (exact normalized uppercase code)
  let appliedCoupon: CouponRow | null = null;
  let discountPaise = 0;
  let couponMessage: string | null = null;

  if (input.coupon_code && input.coupon_code.trim().length > 0) {
    const normalizedCode = input.coupon_code.trim().toUpperCase();
    const { data: coupon, error: couponErr } = (await serviceClient
      .from('coupons')
      .select('*')
      .eq('code', normalizedCode)
      .maybeSingle()) as { data: CouponRow | null; error: unknown };

    if (couponErr || !coupon) {
      throw new CheckoutValidationError('INVALID_COUPON', 'Invalid promo code.');
    }

    const { count: userUsageCount } = await serviceClient
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', input.userId)
      .eq('coupon_id', coupon.id)
      .not('status', 'in', '("cancelled","rejected","payment_failed")');

    const couponResult = calculateCouponDiscountPaise(
      coupon,
      subtotalPaise,
      userUsageCount || 0,
    );

    if (!couponResult.valid) {
      throw new CheckoutValidationError(
        'COUPON_NOT_APPLICABLE',
        couponResult.reason || 'Promo code cannot be applied.',
      );
    }

    appliedCoupon = coupon;
    discountPaise = couponResult.discountPaise;
    couponMessage = `${coupon.code} applied`;
  }

  // 6. Authoritative totals calculation
  const totals = calculateOrderTotalsPaise({
    subtotalPaise,
    discountPaise,
    settings,
    deliveryFeeOverridePaise,
  });

  // 7. Payment method eligibility
  if (input.payment_method === 'cod') {
    if (!settings.cod_enabled) {
      throw new CheckoutValidationError('COD_DISABLED', 'Cash on Delivery is currently unavailable.');
    }
    if (settings.cod_max_order_paise !== null && totals.total_paise > settings.cod_max_order_paise) {
      throw new CheckoutValidationError(
        'COD_LIMIT_EXCEEDED',
        `Cash on Delivery is available up to INR ${Math.trunc(settings.cod_max_order_paise / 100)}.`,
      );
    }
  } else if (input.payment_method === 'razorpay') {
    if (!settings.online_payment_enabled) {
      throw new CheckoutValidationError(
        'ONLINE_PAYMENT_DISABLED',
        'Online payment is currently unavailable.',
      );
    }
  }

  return {
    settings,
    items: validatedItems,
    addressSnapshot,
    deliveryZoneName,
    appliedCoupon,
    couponMessage,
    totals,
  };
}
