export type UserRole = 'customer' | 'driver' | 'admin' | 'kitchen_staff';

export function isStaffUserRole(role: UserRole | null | undefined): role is 'admin' | 'kitchen_staff' {
  return role === 'admin' || role === 'kitchen_staff';
}

export function isDeliveryUserRole(role: UserRole | null | undefined): role is 'driver' {
  return role === 'driver';
}

export type DeliveryAvailabilityStatus = 'offline' | 'available' | 'busy';

export type DeliveryAssignmentStatus =
  | 'pending_assignment'
  | 'assigned'
  | 'accepted'
  | 'rejected'
  | 'reached_restaurant'
  | 'picked_up'
  | 'out_for_delivery'
  | 'reached_customer'
  | 'delivered'
  | 'failed'
  | 'cancelled';
export type DietaryLabel = 'veg' | 'non_veg' | 'egg' | 'vegan';
export type DiscountType = 'percentage' | 'flat_paise';
export type PaymentMethod = 'cod' | 'razorpay';

export type OrderStatus =
  | 'placed'
  | 'accepted'
  | 'preparing'
  | 'ready_for_pickup'
  | 'out_for_delivery'
  | 'delivered'
  | 'rejected'
  | 'cancelled'
  | 'payment_failed'
  | 'refund_pending'
  | 'refunded';

export type PaymentStatus =
  | 'pending'
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'refund_pending'
  | 'refunded'
  | 'cod_pending'
  | 'cod_collected';

export interface Profile {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  avatar_url: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface DayHours {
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

export interface RestaurantSettings {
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
  gst_number?: string | null;
  is_active?: boolean;
  timezone: string;
  currency: string;
  is_open_override: boolean | null;
  accepting_orders: boolean;
  opening_hours: Record<string, DayHours>;
  holiday_closures?: HolidayClosureRule[];
  delivery_enabled?: boolean;
  min_order_paise: number;
  base_delivery_fee_paise: number;
  free_delivery_above_paise: number | null;
  packaging_fee_paise: number;
  delivery_radius_km: number;
  estimated_prep_minutes?: number;
  estimated_delivery_minutes?: number;
  serviceable_postal_codes: string[];
  delivery_zones?: DeliveryZoneRule[];
  tax_rate_bps: number;
  tax_inclusive: boolean;
  cod_enabled: boolean;
  cod_max_order_paise: number | null;
  online_payment_enabled: boolean;
  support_phone: string | null;
  support_whatsapp: string | null;
  support_email: string | null;
  privacy_policy_url: string | null;
  terms_url: string | null;
  refund_policy_text: string | null;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  name: string;
  price_paise: number | null;
  price_delta_paise: number;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface Addon {
  id: string;
  addon_group_id: string;
  name: string;
  price_paise: number;
  dietary_label: DietaryLabel | null;
  is_available: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface ProductAddonGroup {
  id: string;
  product_id: string;
  name: string;
  description: string | null;
  min_select: number;
  max_select: number;
  is_required: boolean;
  is_active: boolean;
  sort_order: number;
  addons?: Addon[];
}

export interface Product {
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
  product_variants?: ProductVariant[];
  product_addon_groups?: ProductAddonGroup[];
}

export interface Address {
  id: string;
  user_id: string;
  label: string;
  recipient_name: string;
  phone: string;
  address_line: string;
  landmark: string | null;
  locality: string;
  city: string;
  state: string;
  postal_code: string;
  delivery_instructions: string | null;
  latitude: number | null;
  longitude: number | null;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface Coupon {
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
  is_public: boolean;
  is_active: boolean;
}

export interface OrderAddonSnapshot {
  addon_id: string;
  group_name: string;
  name: string;
  price_paise: number;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name: string;
  variant_name: string | null;
  dietary_label: DietaryLabel | null;
  unit_price_paise: number;
  addons_unit_total_paise: number;
  quantity: number;
  line_total_paise: number;
  addons_snapshot: OrderAddonSnapshot[];
  special_instructions: string | null;
  created_at: string;
}

export interface Order {
  id: string;
  order_number: string;
  user_id: string;
  idempotency_key: string;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  address_snapshot: Omit<Address, 'user_id' | 'is_default' | 'created_at' | 'updated_at'>;
  customer_name: string;
  customer_phone: string;
  notes: string | null;
  coupon_id: string | null;
  coupon_code: string | null;
  subtotal_paise: number;
  discount_paise: number;
  delivery_fee_paise: number;
  packaging_fee_paise: number;
  tax_paise: number;
  total_paise: number;
  currency: string;
  cancellation_reason: string | null;
  rejection_reason: string | null;
  placed_at: string;
  accepted_at: string | null;
  preparing_at: string | null;
  ready_at: string | null;
  out_for_delivery_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  order_items?: OrderItem[];
}

export interface OrderStatusHistory {
  id: string;
  order_id: string;
  old_status: OrderStatus | null;
  new_status: OrderStatus;
  actor_id: string | null;
  actor_role: string;
  note: string | null;
  created_at: string;
}

export interface DriverLocation {
  id: string;
  order_id: string;
  driver_id: string;
  latitude: number;
  longitude: number;
  heading: number | null;
  speed_mps: number | null;
  accuracy_meters: number | null;
  recorded_at: string;
  expires_at: string;
}

export interface CustomerPushToken {
  id: string;
  user_id: string;
  expo_push_token: string;
  platform: 'ios' | 'android' | 'web';
  device_name: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface DeliveryStaffProfile {
  user_id: string;
  availability_status: DeliveryAvailabilityStatus;
  is_active: boolean;
  vehicle_type: string | null;
  vehicle_number: string | null;
  active_order_id: string | null;
  current_latitude: number | null;
  current_longitude: number | null;
  location_updated_at: string | null;
  last_active_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeliveryAssignment {
  id: string;
  order_id: string;
  driver_id: string | null;
  driver_name_snapshot: string | null;
  assigned_by: string | null;
  status: DeliveryAssignmentStatus;
  assigned_at: string | null;
  accepted_at: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  reached_restaurant_at: string | null;
  picked_up_at: string | null;
  out_for_delivery_at: string | null;
  reached_customer_at: string | null;
  delivered_at: string | null;
  failed_at: string | null;
  failure_reason: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  attempt_count: number;
  estimated_distance_km: number | null;
  estimated_eta_minutes: number | null;
  otp_required: boolean;
  otp_expires_at: string | null;
  otp_verified_at: string | null;
  delivery_proof_note: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeliveryStatusHistory {
  id: string;
  delivery_assignment_id: string;
  order_id: string;
  old_status: string | null;
  new_status: string;
  actor_id: string | null;
  actor_role: string;
  note: string | null;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
}
