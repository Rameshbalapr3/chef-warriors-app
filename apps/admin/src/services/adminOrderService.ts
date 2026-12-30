import { isAdminSupabaseConfigured } from '@/lib/env';
import { computeDashboardStats, isStaffRole } from '@/lib/orderWorkflow';
import { getSupabaseBrowserClient } from '@/lib/supabaseClient';
import type {
  AdminOrder,
  DashboardStats,
  OrderStatus,
  OrderStatusHistoryEntry,
  StaffProfile,
} from '@/types/admin';

export const ADMIN_ORDERS_PAGE_SIZE = 20;

export type DateRangeFilter = 'today' | '7d' | 'all';

export async function verifyServerStaffRole(accessToken: string): Promise<StaffProfile> {
  const res = await fetch('/api/admin/me', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const payload = (await res.json().catch(() => ({}))) as {
    profile?: StaffProfile;
    error?: { message?: string };
  };

  if (!res.ok || !payload.profile || !isStaffRole(payload.profile.role)) {
    throw new Error(
      payload.error?.message ||
        'Access denied. Only restaurant admin and kitchen staff may access this dashboard.',
    );
  }

  return payload.profile;
}

export async function signInAdminStaff(params: {
  email: string;
  password: string;
}): Promise<StaffProfile> {
  if (!isAdminSupabaseConfigured()) {
    throw new Error('Supabase configuration is missing in apps/admin/.env.local.');
  }

  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: params.email.trim(),
    password: params.password,
  });

  if (error || !data.session?.access_token) {
    throw new Error(error?.message || 'Invalid login credentials.');
  }

  try {
    return await verifyServerStaffRole(data.session.access_token);
  } catch (err) {
    await supabase.auth.signOut();
    throw err;
  }
}

export async function signOutAdminStaff(): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function fetchDashboardSummary(): Promise<{
  stats: DashboardStats;
  recentOrders: AdminOrder[];
  orders?: AdminOrder[];
}> {
  if (!isAdminSupabaseConfigured()) {
    return { stats: computeDashboardStats([]), recentOrders: [], orders: [] };
  }

  const supabase = getSupabaseBrowserClient();
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) throw error;
  const orders = (data ?? []) as AdminOrder[];
  return {
    stats: computeDashboardStats(orders),
    recentOrders: orders.slice(0, 8),
    orders,
  };
}

export async function fetchAdminOrdersPage(params: {
  statusFilter?: 'all' | OrderStatus;
  dateFilter?: DateRangeFilter;
  searchQuery?: string;
  offset?: number;
  limit?: number;
}): Promise<{ orders: AdminOrder[]; hasMore: boolean }> {
  const {
    statusFilter = 'all',
    dateFilter = 'all',
    searchQuery = '',
    offset = 0,
    limit = ADMIN_ORDERS_PAGE_SIZE,
  } = params;

  if (!isAdminSupabaseConfigured()) {
    return { orders: [], hasMore: false };
  }

  const supabase = getSupabaseBrowserClient();
  let query = supabase
    .from('orders')
    .select('*, order_items(*)')
    .order('created_at', { ascending: false });

  if (statusFilter !== 'all') {
    query = query.eq('status', statusFilter);
  }

  if (dateFilter === 'today') {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    query = query.gte('placed_at', startOfDay.toISOString());
  } else if (dateFilter === '7d') {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    query = query.gte('placed_at', sevenDaysAgo.toISOString());
  }

  const trimmedSearch = searchQuery.trim().replace(/[,%()]/g, '');
  if (trimmedSearch.length > 0) {
    query = query.or(
      `order_number.ilike.%${trimmedSearch}%,customer_name.ilike.%${trimmedSearch}%,customer_phone.ilike.%${trimmedSearch}%`,
    );
  }

  const { data, error } = await query.range(offset, offset + limit);
  if (error) throw error;

  const rows = (data ?? []) as AdminOrder[];
  const hasMore = rows.length > limit;
  return {
    orders: hasMore ? rows.slice(0, limit) : rows,
    hasMore,
  };
}

export async function fetchOrderWithHistory(orderId: string): Promise<{
  order: AdminOrder | null;
  history: OrderStatusHistoryEntry[];
  customerOrders: AdminOrder[];
}> {
  if (!isAdminSupabaseConfigured() || !orderId) {
    return { order: null, history: [], customerOrders: [] };
  }

  const supabase = getSupabaseBrowserClient();
  const [orderRes, historyRes] = await Promise.all([
    supabase
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', orderId)
      .maybeSingle<AdminOrder>(),
    supabase
      .from('order_status_history')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true }),
  ]);

  if (orderRes.error) throw orderRes.error;
  if (historyRes.error) throw historyRes.error;

  const order = orderRes.data;
  if (!order) {
    return { order: null, history: [], customerOrders: [] };
  }

  const { data: customerHistoryData, error: customerHistoryErr } = await supabase
    .from('orders')
    .select('*, order_items(*)')
    .eq('user_id', order.user_id)
    .order('created_at', { ascending: false })
    .limit(20);

  if (customerHistoryErr) throw customerHistoryErr;

  return {
    order,
    history: (historyRes.data ?? []) as OrderStatusHistoryEntry[],
    customerOrders: (customerHistoryData ?? []) as AdminOrder[],
  };
}

export async function updateOrderStatusServerSide(params: {
  orderId: string;
  newStatus: OrderStatus;
  reason?: string | null;
  note?: string | null;
}): Promise<{
  order: AdminOrder;
  previous_status: OrderStatus;
  new_status: OrderStatus;
}> {
  const supabase = getSupabaseBrowserClient();
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;

  if (!accessToken) {
    throw new Error('Your staff session has expired. Please sign in again.');
  }

  const res = await fetch('/api/orders/update-status', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      order_id: params.orderId,
      new_status: params.newStatus,
      reason: params.reason ?? null,
      note: params.note ?? null,
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    order?: AdminOrder;
    previous_status?: OrderStatus;
    new_status?: OrderStatus;
    error?: { message?: string };
  };

  if (!res.ok || !payload.order) {
    throw new Error(payload.error?.message || 'Unable to update order status.');
  }

  return {
    order: payload.order,
    previous_status: payload.previous_status ?? payload.order.status,
    new_status: payload.new_status ?? payload.order.status,
  };
}
