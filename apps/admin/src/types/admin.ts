import type { OrderStatus, StaffRole } from '../../../../supabase/functions/_shared/orderWorkflow.ts';
import type {
  DeliveryAssignmentStatus,
  DeliveryAvailabilityStatus,
} from '../../../../supabase/functions/_shared/deliveryWorkflow.ts';

export type {
  DeliveryAssignmentStatus,
  DeliveryAvailabilityStatus,
  OrderStatus,
  StaffRole,
};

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
  latitude?: number | null;
  longitude?: number | null;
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

export interface DashboardRevenueSummary {
  grossSalesPaise: number;
  codPendingPaise: number;
  codCollectedPaise: number;
  onlinePaidPaise: number;
  topItems: Array<{ name: string; quantity: number; revenuePaise: number }>;
}

export interface CustomerDirectoryEntry {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  created_at: string;
  order_count: number;
  total_spent_paise: number;
  last_order_at: string | null;
  orders: AdminOrder[];
}

export interface DeliveryStaffMember {
  user_id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  role: UserRole;
  availability_status: DeliveryAvailabilityStatus;
  is_active: boolean;
  vehicle_type: string | null;
  vehicle_number: string | null;
  active_order_id: string | null;
  current_latitude: number | null;
  current_longitude: number | null;
  location_updated_at: string | null;
  last_active_at: string | null;
}

export interface DeliveryAssignmentRecord {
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

export interface DriverLocationPing {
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

export interface DeliveryStatusHistoryEntry {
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

export interface DeliveryAssignmentHistoryEntry {
  id: string;
  delivery_assignment_id: string;
  order_id: string;
  driver_id: string | null;
  previous_driver_id: string | null;
  action: 'assigned' | 'reassigned' | 'accepted' | 'rejected' | 'cancelled' | 'failed' | 'completed';
  actor_id: string | null;
  actor_role: string;
  reason: string | null;
  created_at: string;
}

export interface AdminDeliveryItemSummary {
  order: AdminOrder;
  assignment: DeliveryAssignmentRecord | null;
  computed_distance_km: number | null;
  computed_eta_minutes: number | null;
  latest_location: DriverLocationPing | null;
}

export interface DeliveryDashboardOverview {
  stats: {
    availableStaff: number;
    busyStaff: number;
    offlineStaff: number;
    awaitingAssignment: number;
    activeDeliveries: number;
    completedDeliveries: number;
    failedDeliveries: number;
  };
  staffMembers: DeliveryStaffMember[];
  awaitingOrders: AdminDeliveryItemSummary[];
  activeDeliveries: AdminDeliveryItemSummary[];
  completedDeliveries: AdminDeliveryItemSummary[];
  failedDeliveries: AdminDeliveryItemSummary[];
}
