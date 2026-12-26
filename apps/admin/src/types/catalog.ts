import type { DietaryLabel, DiscountType } from '@/lib/catalogValidation';

export interface AdminCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AdminProductVariant {
  id: string;
  product_id: string;
  name: string;
  price_paise: number | null;
  price_delta_paise: number;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface AdminAddon {
  id: string;
  addon_group_id: string;
  name: string;
  price_paise: number;
  dietary_label: DietaryLabel | null;
  is_available: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface AdminAddonGroup {
  id: string;
  product_id: string;
  name: string;
  description: string | null;
  min_select: number;
  max_select: number;
  is_required: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  addons?: AdminAddon[];
}

export interface AdminProduct {
  id: string;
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
  created_at: string;
  updated_at: string;
  product_variants?: AdminProductVariant[];
  product_addon_groups?: AdminAddonGroup[];
}

export interface AdminCoupon {
  id: string;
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
  current_uses: number;
  is_public: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
