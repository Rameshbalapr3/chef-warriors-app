import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { Category, Coupon, Product, RestaurantSettings } from '@/types/database';

export async function fetchRestaurantSettings(): Promise<RestaurantSettings | null> {
  if (!isSupabaseConfigured()) return null;
  const { data, error } = await supabase
    .from('restaurant_settings')
    .select('*')
    .eq('singleton_key', true)
    .maybeSingle<RestaurantSettings>();
  if (error) throw error;
  return data;
}

export async function fetchActiveCategories(): Promise<Category[]> {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await supabase
    .from('categories')
    .select('id, name, slug, description, image_url, sort_order, is_active')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Category[];
}

export async function fetchActiveProducts(params?: {
  categoryId?: string | null;
  search?: string;
  featuredOnly?: boolean;
}): Promise<Product[]> {
  if (!isSupabaseConfigured()) return [];

  let query = supabase
    .from('products')
    .select(
      `
      id, category_id, name, slug, description, images, price_paise, offer_price_paise,
      dietary_label, is_featured, is_available, is_active, prep_time_minutes, sort_order,
      product_variants(id, product_id, name, price_paise, price_delta_paise, is_default, is_active, sort_order),
      product_addon_groups(id, product_id, name, description, min_select, max_select, is_required, is_active, sort_order)
    `,
    )
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (params?.categoryId) {
    query = query.eq('category_id', params.categoryId);
  }
  if (params?.featuredOnly) {
    query = query.eq('is_featured', true);
  }
  if (params?.search && params.search.trim().length > 0) {
    const sanitized = params.search.replace(/[(),]/g, ' ').trim();
    if (sanitized.length > 0) {
      query = query.or(`name.ilike.%${sanitized}%,description.ilike.%${sanitized}%`);
    }
  }

  const { data, error } = await query;
  if (error) throw error;

  return ((data ?? []) as Product[]).map((product) => ({
    ...product,
    product_variants: (product.product_variants ?? [])
      .filter((v) => v.is_active)
      .sort((a, b) => a.sort_order - b.sort_order),
    product_addon_groups: (product.product_addon_groups ?? [])
      .filter((g) => g.is_active)
      .sort((a, b) => a.sort_order - b.sort_order),
  }));
}

export function productHasRequiredAddons(
  product: Pick<Product, 'product_addon_groups'>,
): boolean {
  return (product.product_addon_groups ?? []).some(
    (group) =>
      group.is_active !== false && (Boolean(group.is_required) || group.min_select >= 1),
  );
}

export function productRequiresCustomization(
  product: Pick<Product, 'product_variants' | 'product_addon_groups'>,
): boolean {
  const hasActiveVariants =
    (product.product_variants?.filter((v) => v.is_active !== false).length ?? 0) > 0;
  return hasActiveVariants || productHasRequiredAddons(product);
}

export async function fetchProductDetail(productId: string): Promise<Product | null> {
  if (!isSupabaseConfigured()) return null;
  const { data, error } = await supabase
    .from('products')
    .select(
      `
      id, category_id, name, slug, description, images, price_paise, offer_price_paise,
      dietary_label, is_featured, is_available, is_active, prep_time_minutes, sort_order,
      product_variants(id, product_id, name, price_paise, price_delta_paise, is_default, is_active, sort_order),
      product_addon_groups(
        id, product_id, name, description, min_select, max_select, is_required, is_active, sort_order,
        addons(id, addon_group_id, name, price_paise, dietary_label, is_available, is_active, sort_order)
      )
    `,
    )
    .eq('id', productId)
    .eq('is_active', true)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const product = data as Product;
  product.product_variants = (product.product_variants ?? [])
    .filter((v) => v.is_active)
    .sort((a, b) => a.sort_order - b.sort_order);

  product.product_addon_groups = (product.product_addon_groups ?? [])
    .filter((g) => g.is_active)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((group) => ({
      ...group,
      addons: (group.addons ?? [])
        .filter((a) => a.is_active)
        .sort((a, b) => a.sort_order - b.sort_order),
    }));

  return product;
}

export async function fetchPublicOffers(): Promise<Coupon[]> {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await supabase
    .from('coupons')
    .select(
      'id, code, title, description, discount_type, discount_value, max_discount_paise, min_order_paise, valid_from, valid_until, is_public, is_active',
    )
    .eq('is_active', true)
    .eq('is_public', true)
    .order('valid_until', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Coupon[];
}

function getClockParts(timezone: string, now: Date) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone || 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  const weekday = (parts.find((p) => p.type === 'weekday')?.value ?? '').toLowerCase().slice(0, 3);
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return { dateStr: `${year}-${month}-${day}`, weekday, current: `${hour}:${minute}` };
}

export function getTodayHoursSummary(settings: RestaurantSettings | null, now = new Date()): string | null {
  if (!settings) return null;
  try {
    const clock = getClockParts(settings.timezone, now);
    const holiday = Array.isArray(settings.holiday_closures)
      ? settings.holiday_closures.find((h) => h.date === clock.dateStr)
      : undefined;
    if (holiday) {
      if (holiday.closed) return `Closed today (${holiday.label})`;
      if (holiday.open && holiday.close) {
        return `Special hours (${holiday.label}): ${holiday.open} – ${holiday.close}`;
      }
    }
    const schedule = settings.opening_hours?.[clock.weekday];
    if (!schedule || schedule.closed) return 'Closed today';
    return `Today: ${schedule.open} – ${schedule.close}`;
  } catch {
    return null;
  }
}

export function getRestaurantOpenStatus(
  settings: RestaurantSettings | null,
  now = new Date(),
): {
  isOpen: boolean;
  label: string;
} {
  if (!settings) {
    return { isOpen: false, label: 'Checking store status' };
  }
  if (settings.is_active === false) {
    return { isOpen: false, label: 'Temporarily closed' };
  }
  if (!settings.accepting_orders) {
    return { isOpen: false, label: 'Currently not accepting orders' };
  }

  try {
    const clock = getClockParts(settings.timezone, now);
    const holiday = Array.isArray(settings.holiday_closures)
      ? settings.holiday_closures.find((h) => h.date === clock.dateStr)
      : undefined;
    if (holiday) {
      if (holiday.closed) {
        return { isOpen: false, label: `Closed today (${holiday.label})` };
      }
      if (holiday.open && holiday.close) {
        return clock.current >= holiday.open && clock.current <= holiday.close
          ? { isOpen: true, label: `Open until ${holiday.close}` }
          : { isOpen: false, label: `Closed right now (${holiday.open} – ${holiday.close})` };
      }
    }

    if (settings.is_open_override === true) {
      return { isOpen: true, label: 'Open now' };
    }
    if (settings.is_open_override === false) {
      return { isOpen: false, label: 'Closed right now' };
    }

    const schedule = settings.opening_hours?.[clock.weekday];
    if (!schedule || schedule.closed) {
      return { isOpen: false, label: 'Closed today' };
    }
    if (clock.current >= schedule.open && clock.current <= schedule.close) {
      return { isOpen: true, label: `Open until ${schedule.close}` };
    }
    return { isOpen: false, label: `Opens at ${schedule.open}` };
  } catch {
    return { isOpen: settings.accepting_orders, label: settings.accepting_orders ? 'Open' : 'Closed' };
  }
}
