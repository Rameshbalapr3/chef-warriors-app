/**
 * @jest-environment node
 */

import {
  handleCategoriesMutation,
  handleCouponsMutation,
  handleCreateProduct,
  type AdminDbClient,
  type AdminServerDeps,
} from '@/server/catalogHandlers';
import { handleUpdateRestaurantSettings } from '@/server/settingsHandlers';
import { dispatchOrderStatusNotification, type ExpoSendFn } from '../../../../supabase/functions/_shared/notifications.ts';
import type { ServiceDbClient } from '../../../../supabase/functions/_shared/checkout.ts';
import { handleCreateOrderRequest } from '../../../../supabase/functions/create-order/handler.ts';
import { handleUpdateOrderStatusRequest } from '../../../../supabase/functions/update-order-status/handler.ts';
import { handleValidateCheckoutRequest } from '../../../../supabase/functions/validate-checkout/handler.ts';

const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const KITCHEN_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CUSTOMER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ZONE_A_ADDR_ID = '11111111-1111-4111-8111-111111111111';
const ZONE_B_ADDR_ID = '22222222-2222-4222-8222-222222222222';

interface IntegrationDb {
  profiles: Record<string, unknown>[];
  restaurant_settings: Record<string, unknown>[];
  categories: Record<string, unknown>[];
  products: Record<string, unknown>[];
  product_variants: Record<string, unknown>[];
  product_addon_groups: Record<string, unknown>[];
  addons: Record<string, unknown>[];
  addresses: Record<string, unknown>[];
  coupons: Record<string, unknown>[];
  coupon_redemptions: Record<string, unknown>[];
  orders: Record<string, unknown>[];
  order_items: Record<string, unknown>[];
  order_status_history: Record<string, unknown>[];
  payments: Record<string, unknown>[];
  customer_push_tokens: Record<string, unknown>[];
}

function createDb(): IntegrationDb {
  return {
    profiles: [
      { id: ADMIN_ID, role: 'admin', full_name: 'Admin User' },
      { id: KITCHEN_ID, role: 'kitchen_staff', full_name: 'Chef Ravi' },
      { id: CUSTOMER_ID, role: 'customer', full_name: 'Aarav Customer' },
    ],
    restaurant_settings: [
      {
        id: 'rest-1',
        singleton_key: true,
        name: 'Chef Warriors Kitchen',
        tagline: 'Fresh bowls',
        logo_url: null,
        branch_name: 'Main Branch',
        address_line: '100 Main St',
        city: 'Mumbai',
        state: 'Maharashtra',
        postal_code: '400001',
        gst_number: '27ABCDE1234F1Z5',
        is_active: true,
        timezone: 'Asia/Kolkata',
        currency: 'INR',
        accepting_orders: true,
        is_open_override: true,
        opening_hours: {
          mon: { open: '09:00', close: '23:00', closed: false },
          tue: { open: '09:00', close: '23:00', closed: false },
          wed: { open: '09:00', close: '23:00', closed: false },
          thu: { open: '09:00', close: '23:00', closed: false },
          fri: { open: '09:00', close: '23:00', closed: false },
          sat: { open: '09:00', close: '23:00', closed: false },
          sun: { open: '09:00', close: '23:00', closed: false },
        },
        holiday_closures: [],
        delivery_enabled: true,
        min_order_paise: 15000,
        base_delivery_fee_paise: 3000,
        free_delivery_above_paise: 100000,
        packaging_fee_paise: 1000,
        delivery_radius_km: 8,
        estimated_prep_minutes: 20,
        estimated_delivery_minutes: 35,
        serviceable_postal_codes: ['400001', '400002'],
        delivery_zones: [
          { id: 'z1', name: 'Zone A', postal_codes: ['400001'], fee_paise: 2000, is_active: true },
          { id: 'z2', name: 'Zone B', postal_codes: ['400002'], fee_paise: 4500, is_active: true },
        ],
        tax_rate_bps: 500,
        tax_inclusive: false,
        cod_enabled: true,
        cod_max_order_paise: 200000,
        online_payment_enabled: false,
      },
    ],
    categories: [],
    products: [],
    product_variants: [],
    product_addon_groups: [],
    addons: [],
    addresses: [
      {
        id: ZONE_A_ADDR_ID,
        user_id: CUSTOMER_ID,
        label: 'Home',
        recipient_name: 'Aarav',
        phone: '+919876543210',
        address_line: 'Flat 101',
        landmark: null,
        locality: 'Fort',
        city: 'Mumbai',
        state: 'Maharashtra',
        postal_code: '400001',
        delivery_instructions: null,
        latitude: null,
        longitude: null,
      },
      {
        id: ZONE_B_ADDR_ID,
        user_id: CUSTOMER_ID,
        label: 'Work',
        recipient_name: 'Aarav',
        phone: '+919876543210',
        address_line: 'Office 202',
        landmark: null,
        locality: 'Colaba',
        city: 'Mumbai',
        state: 'Maharashtra',
        postal_code: '400002',
        delivery_instructions: null,
        latitude: null,
        longitude: null,
      },
    ],
    coupons: [],
    coupon_redemptions: [],
    orders: [],
    order_items: [],
    order_status_history: [],
    payments: [],
    customer_push_tokens: [
      {
        id: 'tok-1',
        user_id: CUSTOMER_ID,
        expo_push_token: 'ExponentPushToken[b0-integration-device]',
        is_active: true,
      },
    ],
  };
}

function hydrate(
  db: IntegrationDb,
  table: keyof IntegrationDb,
  row: Record<string, unknown>,
  selectStr: string,
) {
  const copy: Record<string, unknown> = { ...row };
  if (table === 'products') {
    if (selectStr.includes('categories')) {
      const cat = db.categories.find((c) => c.id === row.category_id);
      copy.categories = cat ? { id: cat.id, is_active: cat.is_active } : null;
    }
    if (selectStr.includes('product_variants')) {
      copy.product_variants = db.product_variants.filter((v) => v.product_id === row.id);
    }
    if (selectStr.includes('product_addon_groups')) {
      copy.product_addon_groups = db.product_addon_groups
        .filter((g) => g.product_id === row.id)
        .map((g) => ({ ...g, addons: db.addons.filter((a) => a.addon_group_id === g.id) }));
    }
  }
  if (table === 'orders' && selectStr.includes('order_items')) {
    copy.order_items = db.order_items.filter((oi) => oi.order_id === row.id);
  }
  return copy;
}

function createClient(db: IntegrationDb): AdminDbClient & ServiceDbClient {
  let seq = 1;
  return {
    from(tableName: string) {
      const table = tableName as keyof IntegrationDb;
      const filters: ((r: Record<string, unknown>) => boolean)[] = [];
      let action: 'select' | 'insert' | 'update' | 'delete' = 'select';
      let payload: unknown = null;
      let selectStr = '*';
      let isHead = false;

      const execute = () => {
        const rows = db[table] ?? [];
        const matched = rows.filter((r) => filters.every((f) => f(r)));

        if (action === 'insert') {
          const items = Array.isArray(payload) ? payload : [payload];
          const created = items.map((item) => {
            const rec = item as Record<string, unknown>;
            const id =
              typeof rec.id === 'string'
                ? rec.id
                : `99999999-9999-4999-8999-${String(seq++).padStart(12, '0')}`;
            const row = {
              id,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              placed_at: new Date().toISOString(),
              ...rec,
            };
            rows.push(row);
            return hydrate(db, table, row, selectStr);
          });
          return { data: Array.isArray(payload) ? created : created[0], error: null };
        }

        if (action === 'update') {
          const updated = matched.map((row) => {
            Object.assign(row, payload as Record<string, unknown>);
            return hydrate(db, table, row, selectStr);
          });
          return { data: updated, error: null };
        }

        if (action === 'delete') {
          db[table] = rows.filter((r) => !filters.every((f) => f(r))) as never;
          return { data: matched, error: null };
        }

        if (isHead) {
          return { count: matched.length, data: null, error: null };
        }
        return { data: matched.map((r) => hydrate(db, table, r, selectStr)), error: null };
      };

      const builder = {
        select(cols = '*', opts?: { head?: boolean }) {
          if (action === 'select') {
            selectStr = cols;
            isHead = Boolean(opts?.head);
          }
          return builder;
        },
        insert(data: unknown) {
          action = 'insert';
          payload = data;
          return builder;
        },
        update(data: unknown) {
          action = 'update';
          payload = data;
          return builder;
        },
        delete() {
          action = 'delete';
          return builder;
        },
        eq(c: string, v: unknown) {
          filters.push((r) => r[c] === v);
          return builder;
        },
        in(c: string, vs: unknown[]) {
          filters.push((r) => vs.includes(r[c]));
          return builder;
        },
        not(c: string, _op: string, val: string) {
          if (c === 'status' && val.includes('cancelled')) {
            filters.push(
              (r) =>
                r.status !== 'cancelled' &&
                r.status !== 'rejected' &&
                r.status !== 'payment_failed',
            );
          }
          return builder;
        },
        order() {
          return builder;
        },
        async maybeSingle() {
          const res = execute();
          const list = Array.isArray(res.data) ? res.data : res.data ? [res.data] : [];
          return { data: list[0] ?? null, error: null };
        },
        async single() {
          const res = execute();
          const list = Array.isArray(res.data) ? res.data : res.data ? [res.data] : [];
          return { data: list[0] ?? null, error: list[0] ? null : { code: 'PGRST116' } };
        },
        then<TResult1 = unknown>(
          onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
        ) {
          return Promise.resolve(execute()).then(onfulfilled);
        },
      };
      return builder;
    },
    async rpc(fn: string, args: Record<string, unknown> = {}) {
      if (fn !== 'redeem_coupon_for_order') {
        return { data: null, error: { message: `Unexpected RPC ${fn}` } };
      }
      const coupon = db.coupons.find((c) => c.id === args.p_coupon_id);
      if (!coupon || coupon.is_active === false) {
        return { data: [{ redeemed: false, code: 'COUPON_NOT_APPLICABLE', message: 'Inactive' }], error: null };
      }
      const priorUses = db.coupon_redemptions.filter((cr) => {
        if (
          cr.user_id !== args.p_user_id ||
          cr.coupon_id !== args.p_coupon_id ||
          cr.order_id === args.p_order_id
        ) {
          return false;
        }
        const linked = db.orders.find((o) => o.id === cr.order_id);
        return linked && !['cancelled', 'rejected', 'payment_failed'].includes(String(linked.status));
      }).length;
      if (priorUses >= Number(coupon.max_uses_per_user ?? 1)) {
        return { data: [{ redeemed: false, code: 'USER_COUPON_LIMIT_REACHED', message: 'User limit exceeded' }], error: null };
      }
      db.coupon_redemptions.push({
        order_id: args.p_order_id,
        coupon_id: args.p_coupon_id,
        user_id: args.p_user_id,
      });
      coupon.current_uses = Number(coupon.current_uses ?? 0) + 1;
      return { data: [{ redeemed: true, code: 'REDEEMED', new_uses: coupon.current_uses }], error: null };
    },
  };
}

function jsonReq(method: string, body: unknown, actorId: string) {
  return new Request('http://localhost/fn', {
    method,
    headers: { 'Content-Type': 'application/json', 'x-user': actorId },
    body: JSON.stringify(body),
  });
}

describe('Phase B0 Cross-App Integration (Customer <-> Admin <-> Kitchen)', () => {
  it('propagates Admin private coupon, zone fees, Kitchen rejection push, coupon slot recovery, and Admin coupon deactivation end-to-end', async () => {
    const db = createDb();
    const client = createClient(db);

    const adminDeps: AdminServerDeps = {
      requireAdmin: async (req) => ({
        ok: true,
        userId: req.headers.get('x-user') || ADMIN_ID,
        role: 'admin',
        serviceClient: client,
        userClient: client,
      }),
    };

    const edgeDeps = {
      requireAuthenticatedUser: async (req: Request) => ({
        user: { id: req.headers.get('x-user') || CUSTOMER_ID },
      }),
      createServiceClient: () => client,
      isAuthError: () => false,
    };

    // 1. Admin creates category, product, and a private single-use promo code (is_public: false)
    const catRes = await handleCategoriesMutation(
      jsonReq('POST', { name: 'Bowls', sort_order: 1 }, ADMIN_ID),
      adminDeps,
    );
    const catId = String((catRes.body.category as { id: string }).id);

    const prodRes = await handleCreateProduct(
      jsonReq(
        'POST',
        { category_id: catId, name: 'Signature Bowl', price_paise: 30000, is_available: true },
        ADMIN_ID,
      ),
      adminDeps,
    );
    const prodId = String((prodRes.body.product as { id: string }).id);

    const couponRes = await handleCouponsMutation(
      jsonReq(
        'POST',
        {
          code: 'PRIV50',
          title: 'Private INR 50 Off',
          discount_type: 'flat_paise',
          discount_value: 5000,
          min_order_paise: 20000,
          valid_from: '2025-01-01T00:00:00.000Z',
          valid_until: '2099-01-01T00:00:00.000Z',
          max_total_uses: 10,
          max_uses_per_user: 1,
          is_public: false,
          is_active: true,
        },
        ADMIN_ID,
      ),
      adminDeps,
    );
    expect(couponRes.status).toBe(201);
    const couponId = String((couponRes.body.coupon as { id: string }).id);

    // 2. Customer validates across Zone A (2000 fee) vs Zone B (4500 fee) with private promo code
    const valZoneA = await handleValidateCheckoutRequest(
      jsonReq(
        'POST',
        { items: [{ product_id: prodId, quantity: 1 }], address_id: ZONE_A_ADDR_ID, coupon_code: 'priv50' },
        CUSTOMER_ID,
      ),
      edgeDeps,
    );
    expect(valZoneA.status).toBe(200);
    const zoneAJson = await valZoneA.json();
    expect(zoneAJson.totals.delivery_fee_paise).toBe(2000);
    expect(zoneAJson.totals.discount_paise).toBe(5000);
    expect(zoneAJson.restaurant.delivery_zone_name).toBe('Zone A');

    const valZoneB = await handleValidateCheckoutRequest(
      jsonReq(
        'POST',
        { items: [{ product_id: prodId, quantity: 1 }], address_id: ZONE_B_ADDR_ID, coupon_code: 'priv50' },
        CUSTOMER_ID,
      ),
      edgeDeps,
    );
    expect((await valZoneB.json()).totals.delivery_fee_paise).toBe(4500);

    // 3. Customer places COD order with private coupon -> second order attempt blocked by max_uses_per_user=1
    const pushed: Array<{ title: string; body: string }> = [];
    const sendToExpo: ExpoSendFn = async ({ messages }) => {
      pushed.push(...messages.map((m) => ({ title: m.title, body: m.body })));
      return messages.map(() => ({ status: 'ok' as const }));
    };
    const sentEventKeys = new Set<string>();

    const order1Res = await handleCreateOrderRequest(
      jsonReq(
        'POST',
        {
          idempotency_key: 'b0-order-1-123456',
          address_id: ZONE_A_ADDR_ID,
          payment_method: 'cod',
          coupon_code: 'PRIV50',
          items: [{ product_id: prodId, quantity: 1 }],
        },
        CUSTOMER_ID,
      ),
      {
        ...edgeDeps,
        onOrderPlaced: async ({ serviceClient, orderId }) => {
          await dispatchOrderStatusNotification({
            serviceClient,
            orderId,
            newStatus: 'placed',
            sendToExpo,
            sentEventKeys,
          });
        },
      },
    );
    expect(order1Res.status).toBe(201);
    const order1Id = String((await order1Res.json()).order_id);
    expect(db.coupons[0].current_uses).toBe(1);

    const reuseBlocked = await handleValidateCheckoutRequest(
      jsonReq(
        'POST',
        { items: [{ product_id: prodId, quantity: 1 }], address_id: ZONE_A_ADDR_ID, coupon_code: 'PRIV50' },
        CUSTOMER_ID,
      ),
      edgeDeps,
    );
    expect(reuseBlocked.status).toBe(400);
    expect((await reuseBlocked.json()).error.code).toBe('COUPON_NOT_APPLICABLE');

    // 4. Kitchen staff rejects order -> customer receives rejection push & user's coupon eligibility recovers cleanly
    const rejectRes = await handleUpdateOrderStatusRequest(
      jsonReq('POST', { order_id: order1Id, new_status: 'rejected', reason: 'Kitchen out of paneer' }, KITCHEN_ID),
      {
        ...edgeDeps,
        sendToExpo,
        sentEventKeys,
      },
    );
    expect(rejectRes.status).toBe(200);
    expect(db.orders[0].status).toBe('rejected');
    expect(db.orders[0].rejection_reason).toBe('Kitchen out of paneer');
    expect(pushed.some((p) => p.title.includes('Rejected') && p.body.includes('Kitchen out of paneer'))).toBe(true);

    const afterRejectValidate = await handleValidateCheckoutRequest(
      jsonReq(
        'POST',
        { items: [{ product_id: prodId, quantity: 1 }], address_id: ZONE_A_ADDR_ID, coupon_code: 'PRIV50' },
        CUSTOMER_ID,
      ),
      edgeDeps,
    );
    expect(afterRejectValidate.status).toBe(200);

    // 5. Admin deactivates coupon & pauses restaurant delivery -> checkout immediately reflects both
    await handleCouponsMutation(
      jsonReq('PATCH', { id: couponId, is_active: false }, ADMIN_ID),
      adminDeps,
    );
    const afterDeactivate = await handleValidateCheckoutRequest(
      jsonReq(
        'POST',
        { items: [{ product_id: prodId, quantity: 1 }], address_id: ZONE_A_ADDR_ID, coupon_code: 'PRIV50' },
        CUSTOMER_ID,
      ),
      edgeDeps,
    );
    expect(afterDeactivate.status).toBe(400);

    const baseSettings = db.restaurant_settings[0];
    await handleUpdateRestaurantSettings(
      jsonReq('PATCH', { ...baseSettings, delivery_enabled: false }, ADMIN_ID),
      adminDeps,
    );
    const deliveryPaused = await handleValidateCheckoutRequest(
      jsonReq(
        'POST',
        { items: [{ product_id: prodId, quantity: 1 }], address_id: ZONE_A_ADDR_ID },
        CUSTOMER_ID,
      ),
      edgeDeps,
    );
    expect(deliveryPaused.status).toBe(400);
    expect((await deliveryPaused.json()).error.code).toBe('DELIVERY_DISABLED');
  });
});
