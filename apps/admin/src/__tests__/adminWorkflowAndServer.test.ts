/**
 * @jest-environment node
 */

import type { ServiceDbClient } from '../../../../supabase/functions/_shared/checkout.ts';
import { handleUpdateOrderStatusRequest } from '../../../../supabase/functions/update-order-status/handler.ts';
import { computeDashboardStats } from '@/lib/orderWorkflow';
import type { AdminOrder } from '@/types/admin';

const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const KITCHEN_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CUSTOMER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ORDER_ID = '11111111-1111-4111-8111-111111111111';

interface MockDb {
  profiles: Record<string, unknown>[];
  restaurant_settings: Record<string, unknown>[];
  orders: Record<string, unknown>[];
  order_items: Record<string, unknown>[];
  order_status_history: Record<string, unknown>[];
  payments: Record<string, unknown>[];
  customer_push_tokens: Record<string, unknown>[];
}

function createInitialDb(orderStatus = 'placed'): MockDb {
  return {
    profiles: [
      { id: ADMIN_ID, role: 'admin', full_name: 'Restaurant Admin' },
      { id: KITCHEN_ID, role: 'kitchen_staff', full_name: 'Chef Ravi' },
      { id: CUSTOMER_ID, role: 'customer', full_name: 'Customer Aarav' },
    ],
    restaurant_settings: [{ singleton_key: true, name: 'Chef Warriors Kitchen' }],
    orders: [
      {
        id: ORDER_ID,
        order_number: 'CW-20261226-KITCH1',
        user_id: CUSTOMER_ID,
        status: orderStatus,
        payment_method: 'cod',
        payment_status: 'cod_pending',
        total_paise: 52836,
      },
    ],
    order_items: [
      {
        id: 'oi-1',
        order_id: ORDER_ID,
        product_name: 'Herb Grilled Paneer Bowl',
        quantity: 2,
      },
    ],
    order_status_history: [
      {
        id: 'hist-initial',
        order_id: ORDER_ID,
        old_status: null,
        new_status: orderStatus,
        actor_id: CUSTOMER_ID,
        actor_role: 'customer',
      },
    ],
    payments: [
      {
        id: 'pay-1',
        order_id: ORDER_ID,
        provider: 'cod',
        status: 'cod_pending',
      },
    ],
    customer_push_tokens: [
      {
        id: 'tok-1',
        user_id: CUSTOMER_ID,
        expo_push_token: 'ExponentPushToken[customer-device-1]',
        is_active: true,
      },
    ],
  };
}

function createMockDbClient(db: MockDb): ServiceDbClient {
  let idSeq = 1;
  return {
    from(tableName: string) {
      const table = tableName as keyof MockDb;
      const filters: ((row: Record<string, unknown>) => boolean)[] = [];
      let action: 'select' | 'insert' | 'update' = 'select';
      let payload: unknown = null;
      let selectCols = '*';

      const applyFilters = (rows: Record<string, unknown>[]) =>
        rows.filter((row) => filters.every((fn) => fn(row)));

      const execute = () => {
        const rows = db[table] ?? [];
        if (action === 'insert') {
          const items = Array.isArray(payload) ? payload : [payload];
          const inserted = (items as Record<string, unknown>[]).map((item) => ({
            id: item.id ?? `rec-${table}-${idSeq++}`,
            created_at: new Date().toISOString(),
            ...item,
          }));
          rows.push(...inserted);
          return { data: Array.isArray(payload) ? inserted : inserted[0], error: null };
        }
        if (action === 'update') {
          const matched = applyFilters(rows);
          for (const row of matched) {
            Object.assign(row, payload as Record<string, unknown>);
          }
          const enriched =
            table === 'orders' && selectCols.includes('order_items(*)')
              ? matched.map((o) => ({
                  ...o,
                  order_items: db.order_items.filter((oi) => oi.order_id === o.id),
                }))
              : matched;
          return { data: enriched, error: null };
        }
        return { data: applyFilters(rows), error: null };
      };

      const builder = {
        select(cols = '*') {
          selectCols = cols;
          return builder;
        },
        insert(data: unknown) {
          action = 'insert';
          payload = data;
          return builder;
        },
        update(data: Record<string, unknown>) {
          action = 'update';
          payload = data;
          return builder;
        },
        eq(col: string, val: unknown) {
          filters.push((row) => row[col] === val);
          return builder;
        },
        in(col: string, vals: unknown[]) {
          filters.push((row) => vals.includes(row[col]));
          return builder;
        },
        async maybeSingle() {
          const res = execute();
          const list = Array.isArray(res.data) ? res.data : res.data ? [res.data] : [];
          return { data: list[0] ? { ...list[0] } : null, error: null };
        },
        then<TResult1 = unknown>(
          onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
        ) {
          return Promise.resolve(execute()).then(onfulfilled);
        },
      };

      return builder;
    },
  };
}

class MockAuthError extends Error {}

function makeRequest(body: unknown) {
  return new Request('https://example.supabase.co/functions/v1/update-order-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('Admin & Kitchen update-order-status workflow and KPI aggregation', () => {
  it('blocks unauthenticated and customer/non-staff callers', async () => {
    const db = createInitialDb('placed');

    const unauthRes = await handleUpdateOrderStatusRequest(
      makeRequest({ order_id: ORDER_ID, new_status: 'accepted' }),
      {
        requireAuthenticatedUser: async () => {
          throw new MockAuthError('Unauthorized');
        },
        createServiceClient: () => createMockDbClient(db),
        isAuthError: (err) => err instanceof MockAuthError,
      },
    );
    expect(unauthRes.status).toBe(401);

    const customerRes = await handleUpdateOrderStatusRequest(
      makeRequest({ order_id: ORDER_ID, new_status: 'accepted' }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: CUSTOMER_ID } }),
        createServiceClient: () => createMockDbClient(db),
        isAuthError: (err) => err instanceof MockAuthError,
      },
    );
    expect(customerRes.status).toBe(403);
    expect((await customerRes.json()).error.code).toBe('FORBIDDEN');
    expect(db.orders[0].status).toBe('placed');
  });

  it('enforces role-based permissions, invalid transitions, rejection reason, audit history, and notifications', async () => {
    const db = createInitialDb('placed');
    const sentEventKeys = new Set<string>();
    const sendToExpo = jest.fn(async ({ messages }) =>
      messages.map(() => ({ status: 'ok' as const, id: 'ticket-1' })),
    );

    const callAs = (callerId: string, body: unknown) =>
      handleUpdateOrderStatusRequest(makeRequest(body), {
        requireAuthenticatedUser: async () => ({ user: { id: callerId } }),
        createServiceClient: () => createMockDbClient(db),
        isAuthError: (err) => err instanceof MockAuthError,
        getExpoAccessToken: () => 'server-expo-token',
        sendToExpo,
        sentEventKeys,
      });

    // Reject invalid skip (placed -> preparing directly)
    const skipRes = await callAs(KITCHEN_ID, { order_id: ORDER_ID, new_status: 'preparing' });
    expect(skipRes.status).toBe(409);
    expect((await skipRes.json()).error.code).toBe('INVALID_STATUS_TRANSITION');

    // Kitchen staff accepts -> prepares -> marks ready_for_pickup
    const acceptRes = await callAs(KITCHEN_ID, { order_id: ORDER_ID, new_status: 'accepted' });
    expect(acceptRes.status).toBe(200);

    const prepRes = await callAs(KITCHEN_ID, { order_id: ORDER_ID, new_status: 'preparing' });
    expect(prepRes.status).toBe(200);

    const readyRes = await callAs(KITCHEN_ID, {
      order_id: ORDER_ID,
      new_status: 'ready_for_pickup',
    });
    expect(readyRes.status).toBe(200);

    // Kitchen staff cannot mark out_for_delivery (admin only)
    const kitchenOutRes = await callAs(KITCHEN_ID, {
      order_id: ORDER_ID,
      new_status: 'out_for_delivery',
    });
    expect(kitchenOutRes.status).toBe(403);
    expect((await kitchenOutRes.json()).error.code).toBe('ROLE_PERMISSION_DENIED');

    // Admin dispatches out_for_delivery & marks delivered -> collects COD payment
    const adminOutRes = await callAs(ADMIN_ID, {
      order_id: ORDER_ID,
      new_status: 'out_for_delivery',
    });
    expect(adminOutRes.status).toBe(200);

    const deliveredRes = await callAs(ADMIN_ID, { order_id: ORDER_ID, new_status: 'delivered' });
    expect(deliveredRes.status).toBe(200);

    expect(db.orders[0].status).toBe('delivered');
    expect(db.orders[0].payment_status).toBe('cod_collected');
    expect(db.payments[0].status).toBe('cod_collected');
    expect(db.order_status_history).toHaveLength(6);
    expect(db.order_status_history[1]).toMatchObject({
      old_status: 'placed',
      new_status: 'accepted',
      actor_id: KITCHEN_ID,
      actor_role: 'kitchen_staff',
    });
    expect(db.order_status_history[5]).toMatchObject({
      old_status: 'out_for_delivery',
      new_status: 'delivered',
      actor_id: ADMIN_ID,
      actor_role: 'admin',
    });

    // Server sent 5 push notifications cleanly without exposing token to browser
    expect(sendToExpo).toHaveBeenCalledTimes(5);
    expect(sendToExpo.mock.calls[0]?.[0]?.expoAccessToken).toBe('server-expo-token');

    // Rejecting requires a non-empty reason
    const db2 = createInitialDb('placed');
    const missingReasonRes = await handleUpdateOrderStatusRequest(
      makeRequest({ order_id: ORDER_ID, new_status: 'rejected', reason: ' ' }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: ADMIN_ID } }),
        createServiceClient: () => createMockDbClient(db2),
        isAuthError: (err) => err instanceof MockAuthError,
      },
    );
    expect(missingReasonRes.status).toBe(400);
    expect((await missingReasonRes.json()).error.code).toBe('REASON_REQUIRED');
  });

  it('computes accurate dashboard KPI counts from real order records', () => {
    const now = new Date('2026-12-26T12:00:00.000Z');
    const todayIso = '2026-12-26T09:00:00.000Z';
    const yesterdayIso = '2026-12-25T09:00:00.000Z';

    const makeOrder = (
      status: AdminOrder['status'],
      paymentMethod: AdminOrder['payment_method'],
      placedAt: string,
    ) => ({
      status,
      payment_method: paymentMethod,
      placed_at: placedAt,
      created_at: placedAt,
    });

    const stats = computeDashboardStats(
      [
        makeOrder('placed', 'cod', todayIso),
        makeOrder('accepted', 'cod', todayIso),
        makeOrder('preparing', 'razorpay', todayIso),
        makeOrder('ready_for_pickup', 'cod', todayIso),
        makeOrder('out_for_delivery', 'cod', todayIso),
        makeOrder('delivered', 'cod', yesterdayIso),
        makeOrder('cancelled', 'razorpay', yesterdayIso),
      ],
      now,
    );

    expect(stats).toEqual({
      totalOrdersToday: 5,
      newOrders: 1,
      acceptedOrders: 1,
      preparingOrders: 1,
      readyForPickupOrders: 1,
      outForDeliveryOrders: 1,
      deliveredOrders: 1,
      cancelledOrders: 1,
      totalCodOrders: 5,
    });
  });
});
