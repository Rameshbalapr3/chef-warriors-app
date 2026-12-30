import type { AdminServerDeps, HandlerResult } from './catalogHandlers';
import type { AdminOrder, CustomerDirectoryEntry } from '@/types/admin';

function errRes(code: string, message: string, status = 400): HandlerResult {
  return { status, body: { error: { code, message } } };
}

const EXCLUDED_SPEND_STATUSES = new Set(['cancelled', 'rejected', 'payment_failed', 'refunded']);

export async function handleListCustomers(
  req: Request,
  deps: AdminServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) return errRes(auth.code, auth.message, auth.status);

  const db = auth.serviceClient ?? auth.userClient;

  const [profilesRes, ordersRes] = await Promise.all([
    db
      .from('profiles')
      .select('id, full_name, phone, email, created_at')
      .eq('role', 'customer')
      .order('created_at', { ascending: false })
      .limit(500),
    db
      .from('orders')
      .select('*, order_items(*)')
      .order('created_at', { ascending: false })
      .limit(1000),
  ]);

  if (profilesRes.error) {
    console.error('Customer profiles load failed:', profilesRes.error);
    return errRes('CUSTOMERS_LOAD_FAILED', 'Unable to load customers.', 500);
  }
  if (ordersRes.error) {
    console.error('Customer orders load failed:', ordersRes.error);
    return errRes('CUSTOMERS_LOAD_FAILED', 'Unable to load customer orders.', 500);
  }

  const ordersByUser = new Map<string, AdminOrder[]>();
  for (const order of (ordersRes.data ?? []) as AdminOrder[]) {
    const list = ordersByUser.get(order.user_id) ?? [];
    list.push(order);
    ordersByUser.set(order.user_id, list);
  }

  const customers: CustomerDirectoryEntry[] = (
    (profilesRes.data ?? []) as Array<{
      id: string;
      full_name: string | null;
      phone: string | null;
      email: string | null;
      created_at: string;
    }>
  ).map((profile) => {
    const orders = ordersByUser.get(profile.id) ?? [];
    let totalSpent = 0;
    for (const o of orders) {
      if (!EXCLUDED_SPEND_STATUSES.has(o.status)) {
        totalSpent += o.total_paise;
      }
    }
    return {
      id: profile.id,
      full_name: profile.full_name?.trim() || 'Customer',
      phone: profile.phone,
      email: profile.email,
      created_at: profile.created_at,
      order_count: orders.length,
      total_spent_paise: totalSpent,
      last_order_at: orders[0]?.placed_at ?? orders[0]?.created_at ?? null,
      orders: orders.slice(0, 20),
    };
  });

  customers.sort(
    (a, b) =>
      b.total_spent_paise - a.total_spent_paise ||
      b.order_count - a.order_count ||
      a.full_name.localeCompare(b.full_name),
  );

  return { status: 200, body: { customers } };
}
