import type { ServiceDbClient } from '../../../../supabase/functions/_shared/checkout.ts';
import {
  SUPPORTED_NOTIFICATION_ORDER_STATUSES,
  buildOrderNotificationContent,
} from '../../../../supabase/functions/_shared/notifications.ts';
import { handleSendOrderNotificationRequest } from '../../../../supabase/functions/send-order-notification/handler.ts';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const ORDER_ID = '33333333-3333-4333-8333-333333333333';
const SERVER_SECRET = 'test-internal-webhook-secret-value';

interface MockDbState {
  restaurant_settings: Record<string, unknown>[];
  orders: Record<string, unknown>[];
  order_status_history: Record<string, unknown>[];
  customer_push_tokens: Record<string, unknown>[];
}

function createMockDb(status = 'accepted'): MockDbState {
  return {
    restaurant_settings: [{ singleton_key: true, name: 'Chef Warriors Kitchen' }],
    orders: [
      {
        id: ORDER_ID,
        user_id: USER_ID,
        order_number: 'CW-20261226-NTF001',
        status,
        cancellation_reason: null,
        rejection_reason: null,
      },
    ],
    order_status_history: [
      {
        id: 'hist-1',
        order_id: ORDER_ID,
        new_status: status,
      },
    ],
    customer_push_tokens: [
      {
        id: 'tok-active-1',
        user_id: USER_ID,
        expo_push_token: 'ExponentPushToken[user1_active]',
        is_active: true,
      },
      {
        id: 'tok-inactive-1',
        user_id: USER_ID,
        expo_push_token: 'ExponentPushToken[user1_disabled]',
        is_active: false,
      },
      {
        id: 'tok-other-user',
        user_id: OTHER_USER_ID,
        expo_push_token: 'ExponentPushToken[other_user]',
        is_active: true,
      },
    ],
  };
}

function createDbClient(db: MockDbState): ServiceDbClient {
  return {
    from(tableName: string) {
      const table = tableName as keyof MockDbState;
      const filters: ((row: Record<string, unknown>) => boolean)[] = [];
      let action: 'select' | 'update' = 'select';
      let updatePayload: Record<string, unknown> | null = null;

      const execute = () => {
        const rows = db[table] ?? [];
        const matched = rows.filter((r) => filters.every((fn) => fn(r)));
        if (action === 'update') {
          for (const row of matched) {
            Object.assign(row, updatePayload);
          }
          return { data: matched, error: null };
        }
        return { data: matched, error: null };
      };

      const builder = {
        select() {
          return builder;
        },
        update(payload: Record<string, unknown>) {
          action = 'update';
          updatePayload = payload;
          return builder;
        },
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return builder;
        },
        in(col: string, vals: unknown[]) {
          filters.push((r) => vals.includes(r[col]));
          return builder;
        },
        async maybeSingle() {
          const res = execute();
          return { data: res.data[0] ?? null, error: null };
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

describe('send-order-notification Edge Function & message templates', () => {
  it('builds customer-friendly payloads for all 8 required order status events', () => {
    expect(SUPPORTED_NOTIFICATION_ORDER_STATUSES).toHaveLength(8);
    for (const status of SUPPORTED_NOTIFICATION_ORDER_STATUSES) {
      const built = buildOrderNotificationContent({
        restaurantName: 'Chef Warriors Kitchen',
        orderId: ORDER_ID,
        orderNumber: 'CW-20261226-NTF001',
        status,
        reason: status === 'rejected' ? 'Out of stock' : null,
      });
      expect(built.title).toContain('Chef Warriors Kitchen');
      expect(built.body).toContain('CW-20261226-NTF001');
      expect(built.data.orderId).toBe(ORDER_ID);
      expect(built.data.status).toBe(status);
    }
  });

  it('rejects client/unauthorized callers without server credentials', async () => {
    const db = createMockDb('accepted');
    const res = await handleSendOrderNotificationRequest(
      new Request('https://example.supabase.co/functions/v1/send-order-notification', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer customer-user-jwt-token',
        },
        body: JSON.stringify({ order_id: ORDER_ID, new_status: 'accepted' }),
      }),
      {
        getServerSecrets: () => ({
          serviceRoleKey: 'sb_secret_server_only',
          internalWebhookSecret: SERVER_SECRET,
          expoAccessToken: 'expo_server_secret',
        }),
        createServiceClient: () => createDbClient(db),
        sentEventKeys: new Set<string>(),
      },
    );

    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe('UNAUTHORIZED_NOTIFICATION_CALLER');
  });

  it('delivers only to order owner active tokens, prevents duplicates, and deactivates unregistered tokens', async () => {
    const db = createMockDb('out_for_delivery');
    const sentEventKeys = new Set<string>();
    const sendToExpo = jest.fn(async ({ messages }) =>
      messages.map(() => ({
        status: 'error' as const,
        details: { error: 'DeviceNotRegistered' },
      })),
    );

    const makeReq = () =>
      new Request('https://example.supabase.co/functions/v1/send-order-notification', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-secret': SERVER_SECRET,
        },
        body: JSON.stringify({
          order_id: ORDER_ID,
          new_status: 'out_for_delivery',
          old_status: 'ready_for_pickup',
          history_id: 'hist-1',
        }),
      });

    const deps = {
      getServerSecrets: () => ({
        serviceRoleKey: 'sb_secret_server_only',
        internalWebhookSecret: SERVER_SECRET,
        expoAccessToken: 'expo_server_secret',
      }),
      createServiceClient: () => createDbClient(db),
      sendToExpo,
      sentEventKeys,
    };

    const firstRes = await handleSendOrderNotificationRequest(makeReq(), deps);
    expect(firstRes.status).toBe(200);

    // Must send ONLY to user1's active token — never inactive or other user's token
    expect(sendToExpo).toHaveBeenCalledTimes(1);
    expect(sendToExpo.mock.calls[0]?.[0]?.messages).toHaveLength(1);
    expect(sendToExpo.mock.calls[0]?.[0]?.messages[0]?.to).toBe(
      'ExponentPushToken[user1_active]',
    );
    expect(sendToExpo.mock.calls[0]?.[0]?.expoAccessToken).toBe('expo_server_secret');

    // DeviceNotRegistered token marked inactive automatically
    expect(db.customer_push_tokens[0].is_active).toBe(false);
    expect(db.customer_push_tokens[2].is_active).toBe(true);

    // Duplicate event for same (order_id, new_status) is deduplicated
    const dupRes = await handleSendOrderNotificationRequest(makeReq(), deps);
    expect(dupRes.status).toBe(200);
    const dupJson = await dupRes.json();
    expect(dupJson.deduplicated).toBe(true);
    expect(sendToExpo).toHaveBeenCalledTimes(1);
  });

  it('rejects spoofed status that mismatches persisted order status', async () => {
    const db = createMockDb('placed');
    const res = await handleSendOrderNotificationRequest(
      new Request('https://example.supabase.co/functions/v1/send-order-notification', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-secret': SERVER_SECRET,
        },
        body: JSON.stringify({ order_id: ORDER_ID, new_status: 'delivered' }),
      }),
      {
        getServerSecrets: () => ({
          serviceRoleKey: null,
          internalWebhookSecret: SERVER_SECRET,
          expoAccessToken: null,
        }),
        createServiceClient: () => createDbClient(db),
        sentEventKeys: new Set<string>(),
      },
    );

    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('STATUS_MISMATCH');
  });
});
