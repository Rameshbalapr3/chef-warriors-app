import { getSupabaseBrowserClient } from '@/lib/supabaseClient';
import type {
  AdminAddon,
  AdminAddonGroup,
  AdminCategory,
  AdminCoupon,
  AdminProduct,
  AdminProductVariant,
} from '@/types/catalog';

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const supabase = getSupabaseBrowserClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Admin session expired. Please sign in again.');
  }
  return {
    Authorization: `Bearer ${token}`,
  };
}

async function apiJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const authHeaders = await getAdminAuthHeaders();
  const headers: Record<string, string> = {
    ...authHeaders,
    ...(init.headers as Record<string, string> | undefined),
  };
  if (init.body && !(init.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, { ...init, headers });
  const payload = (await res.json().catch(() => ({}))) as T & {
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(payload?.error?.message || `Request failed (${res.status}).`);
  }
  return payload;
}

export async function fetchAdminCatalog(): Promise<{
  categories: AdminCategory[];
  products: AdminProduct[];
}> {
  return apiJson('/api/menu', { method: 'GET' });
}

export async function uploadMenuImage(params: {
  file: File;
  folder: 'products' | 'categories';
  previousUrl?: string | null;
}): Promise<{ url: string; path: string }> {
  const formData = new FormData();
  formData.append('file', params.file);
  formData.append('folder', params.folder);
  if (params.previousUrl) {
    formData.append('previousUrl', params.previousUrl);
  }
  return apiJson('/api/storage/menu-image', { method: 'POST', body: formData });
}

export async function createAdminProduct(
  payload: Record<string, unknown>,
): Promise<AdminProduct> {
  const res = await apiJson<{ product: AdminProduct }>('/api/menu', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.product;
}

export async function updateAdminProduct(
  productId: string,
  payload: Record<string, unknown>,
): Promise<AdminProduct> {
  const res = await apiJson<{ product: AdminProduct }>(`/api/menu/${productId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.product;
}

export async function deleteAdminProduct(productId: string): Promise<void> {
  await apiJson(`/api/menu/${productId}`, { method: 'DELETE' });
}

export async function createAdminCategory(
  payload: Record<string, unknown>,
): Promise<AdminCategory> {
  const res = await apiJson<{ category: AdminCategory }>('/api/menu/categories', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.category;
}

export async function updateAdminCategory(
  payload: Record<string, unknown>,
): Promise<AdminCategory> {
  const res = await apiJson<{ category: AdminCategory }>('/api/menu/categories', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.category;
}

export async function deleteAdminCategory(categoryId: string): Promise<void> {
  await apiJson(`/api/menu/categories?id=${encodeURIComponent(categoryId)}`, {
    method: 'DELETE',
  });
}

export async function createProductVariant(
  payload: Record<string, unknown>,
): Promise<AdminProductVariant> {
  const res = await apiJson<{ variant: AdminProductVariant }>('/api/menu/variants', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.variant;
}

export async function updateProductVariant(
  payload: Record<string, unknown>,
): Promise<AdminProductVariant> {
  const res = await apiJson<{ variant: AdminProductVariant }>('/api/menu/variants', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.variant;
}

export async function deleteProductVariant(variantId: string): Promise<void> {
  await apiJson(`/api/menu/variants?id=${encodeURIComponent(variantId)}`, {
    method: 'DELETE',
  });
}

export async function createAddonGroup(
  payload: Record<string, unknown>,
): Promise<AdminAddonGroup> {
  const res = await apiJson<{ group: AdminAddonGroup }>('/api/menu/addons', {
    method: 'POST',
    body: JSON.stringify({ ...payload, entity: 'group' }),
  });
  return res.group;
}

export async function updateAddonGroup(
  payload: Record<string, unknown>,
): Promise<AdminAddonGroup> {
  const res = await apiJson<{ group: AdminAddonGroup }>('/api/menu/addons', {
    method: 'PATCH',
    body: JSON.stringify({ ...payload, entity: 'group' }),
  });
  return res.group;
}

export async function deleteAddonGroup(groupId: string): Promise<void> {
  await apiJson(`/api/menu/addons?id=${encodeURIComponent(groupId)}&entity=group`, {
    method: 'DELETE',
  });
}

export async function createAddon(payload: Record<string, unknown>): Promise<AdminAddon> {
  const res = await apiJson<{ addon: AdminAddon }>('/api/menu/addons', {
    method: 'POST',
    body: JSON.stringify({ ...payload, entity: 'addon' }),
  });
  return res.addon;
}

export async function updateAddon(payload: Record<string, unknown>): Promise<AdminAddon> {
  const res = await apiJson<{ addon: AdminAddon }>('/api/menu/addons', {
    method: 'PATCH',
    body: JSON.stringify({ ...payload, entity: 'addon' }),
  });
  return res.addon;
}

export async function deleteAddon(addonId: string): Promise<void> {
  await apiJson(`/api/menu/addons?id=${encodeURIComponent(addonId)}&entity=addon`, {
    method: 'DELETE',
  });
}

export async function fetchAdminCoupons(): Promise<AdminCoupon[]> {
  const res = await apiJson<{ coupons: AdminCoupon[] }>('/api/coupons', { method: 'GET' });
  return res.coupons;
}

export async function createAdminCoupon(
  payload: Record<string, unknown>,
): Promise<AdminCoupon> {
  const res = await apiJson<{ coupon: AdminCoupon }>('/api/coupons', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.coupon;
}

export async function updateAdminCoupon(
  payload: Record<string, unknown>,
): Promise<AdminCoupon> {
  const res = await apiJson<{ coupon: AdminCoupon }>('/api/coupons', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.coupon;
}

export async function deleteAdminCoupon(couponId: string): Promise<void> {
  await apiJson(`/api/coupons?id=${encodeURIComponent(couponId)}`, {
    method: 'DELETE',
  });
}

export interface KitchenStockProduct {
  id: string;
  name: string;
  category_id: string;
  dietary_label: 'veg' | 'non_veg' | 'egg';
  is_available: boolean;
  price_paise: number;
  sort_order: number;
}

export interface KitchenStockCategory {
  id: string;
  name: string;
  sort_order: number;
}

export async function fetchKitchenStock(): Promise<{
  categories: KitchenStockCategory[];
  products: KitchenStockProduct[];
}> {
  return apiJson('/api/menu/stock', { method: 'GET' });
}

export async function toggleKitchenDishStock(
  id: string,
  isAvailable: boolean,
): Promise<KitchenStockProduct> {
  const res = await apiJson<{ product: KitchenStockProduct }>('/api/menu/stock', {
    method: 'PATCH',
    body: JSON.stringify({ id, is_available: isAvailable }),
  });
  return res.product;
}
