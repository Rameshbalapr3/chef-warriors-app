import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  fetchActiveCategories,
  fetchActiveProducts,
  fetchProductDetail,
  fetchPublicOffers,
  fetchRestaurantSettings,
} from '@/services/menuService';

export const menuQueryKeys = {
  settings: ['restaurant-settings'] as const,
  categories: ['categories'] as const,
  products: (categoryId?: string | null, search?: string, featuredOnly?: boolean) =>
    ['products', categoryId ?? 'all', search ?? '', featuredOnly ? 'featured' : 'all'] as const,
  productDetail: (id: string) => ['product-detail', id] as const,
  offers: ['public-offers'] as const,
};

/**
 * Subscribes to Supabase Realtime catalog changes so Admin updates
 * (availability, prices, variants, add-ons, categories) reflect immediately in Customer App.
 */
let menuRealtimeSeq = 0;

export function useMenuRealtimeSync() {
  const qc = useQueryClient();

  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    const invalidateCatalog = () => {
      void qc.invalidateQueries({ queryKey: ['categories'] });
      void qc.invalidateQueries({ queryKey: ['products'] });
      void qc.invalidateQueries({ queryKey: ['product-detail'] });
      void qc.invalidateQueries({ queryKey: ['public-offers'] });
    };

    const channel = supabase
      .channel(`customer-menu-sync-${++menuRealtimeSeq}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'restaurant_settings' },
        () => {
          void qc.invalidateQueries({ queryKey: ['restaurant-settings'] });
        },
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, invalidateCatalog)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, invalidateCatalog)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'product_variants' },
        invalidateCatalog,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'product_addon_groups' },
        invalidateCatalog,
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'addons' }, invalidateCatalog)
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [qc]);
}

export function useRestaurantSettingsQuery() {
  return useQuery({
    queryKey: menuQueryKeys.settings,
    queryFn: fetchRestaurantSettings,
  });
}

export function useCategoriesQuery() {
  return useQuery({
    queryKey: menuQueryKeys.categories,
    queryFn: fetchActiveCategories,
  });
}

export function useProductsQuery(params?: {
  categoryId?: string | null;
  search?: string;
  featuredOnly?: boolean;
}) {
  return useQuery({
    queryKey: menuQueryKeys.products(params?.categoryId, params?.search, params?.featuredOnly),
    queryFn: () => fetchActiveProducts(params),
  });
}

export function useFeaturedProductsQuery() {
  return useProductsQuery({ featuredOnly: true });
}

export function useProductDetailQuery(productId: string) {
  return useQuery({
    queryKey: menuQueryKeys.productDetail(productId),
    queryFn: () => fetchProductDetail(productId),
    enabled: Boolean(productId),
  });
}

export function usePublicOffersQuery() {
  return useQuery({
    queryKey: menuQueryKeys.offers,
    queryFn: fetchPublicOffers,
  });
}
