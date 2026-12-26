import type { OrderStatus, StaffRole } from '../../../../supabase/functions/_shared/orderWorkflow.ts';

export type { OrderStatus, StaffRole };

export type UserRole = 'customer' | 'driver' | 'admin' | 'kitchen_staff';
export type PaymentMethod = 'cod' | 'razorpay';
export type PaymentStatus =
  | 'pending'
  | 'authorized'
  | 'captured'
  | 'failed'
  | 'refund_pending'
  | 'refunded'
  | 'cod_pending'
  | 'cod_collected';

export interface StaffProfile {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface OrderAddonSnapshot {
  addon_id: string;
  group_name: string;
  name: string;
  price_paise: number;
}

export interface AdminOrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name: string;
  variant_name: string | null;
  dietary_label: string | null;
  unit_price_paise: number;
  addons_unit_total_paise: number;
  quantity: number;
  line_total_paise: number;
  addons_snapshot: OrderAddonSnapshot[];
  special_instructions: string | null;
  created_at: string;
}

export interface OrderAddressSnapshot {
  id?: string;
  label?: string;
  recipient_name: string;
  phone: string;
  address_line: string;
  landmark?: string | null;
  locality?: string | null;
  city: string;
  state: string;
  postal_code: string;
  delivery_instructions?: string | null;
}

export interface AdminOrder {
  id: string;
  order_number: string;
  user_id: string;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  address_snapshot: OrderAddressSnapshot;
  customer_name: string;
  customer_phone: string;
  notes: string | null;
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
  order_items?: AdminOrderItem[];
}

export interface OrderStatusHistoryEntry {
  id: string;
  order_id: string;
  old_status: OrderStatus | null;
  new_status: OrderStatus;
  actor_id: string | null;
  actor_role: string;
  note: string | null;
  created_at: string;
}

export interface DashboardStats {
  totalOrdersToday: number;
  newOrders: number;
  acceptedOrders: number;
  preparingOrders: number;
  readyForPickupOrders: number;
  outForDeliveryOrders: number;
  deliveredOrders: number;
  cancelledOrders: number;
  totalCodOrders: number;
}
