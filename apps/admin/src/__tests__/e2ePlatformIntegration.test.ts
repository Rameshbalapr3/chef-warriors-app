/**
 * @jest-environment node
 */

import { handleValidateCheckoutRequest } from '../../../../supabase/functions/validate-checkout/handler.ts';
import { handleCreateOrderRequest } from '../../../../supabase/functions/create-order/handler.ts';
import { handleUpdateOrderStatusRequest } from '../../../../supabase/functions/update-order-status/handler.ts';
import {
  dispatchOrderStatusNotification,
  type ExpoSendFn,
} from '../../../../supabase/functions/_shared/notifications.ts';
import type { ServiceDbClient } from '../../../../supabase/functions/_shared/checkout.ts';
import {
  handleAddonsMutation,
  handleCategoriesMutation,
  handleCouponsMutation,
  handleCreateProduct,
  handleUpdateProduct,
  handleVariantsMutation,
  type AdminDbClient,
  type AdminServerDeps,
} from '@/server/catalogHandlers';
import { handleUpdateRestaurantSettings } from '@/server/settingsHandlers';

const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const KITCHEN_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CUSTOMER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OTHER_CUSTOMER_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const CUSTOMER_ADDR_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ADDR_ID = '22222222-2222-4222-8222-222222222222';

interface MockPlatformDb {
  profiles: Record<string, unknown>[];
  restaurant_settings: Record<string, unknown>[];
  categories: Record<string, unknown>[];
  products: Record<string, unknown>[];
  product_variants: Record<string, unknown>[];
  product_addon_groups: Record<string, unknown>[];
  addons: Record<string, unknown>[];
  addresses: Record<string, unknown>[];
  coupons: Record<string, unknown>[];
  orders: Record<string, unknown>[];
  order_items: Record<string, unknown>[];
  order_status_history: Record<string, unknown>[];
  payments: Record<string, unknown>[];
  customer_push_tokens: Record<string, unknown>[];
}

function createInitialPlatformDb(): MockPlatformDb {
  return {
    profiles: [
      { id: ADMIN_ID, role: 'admin', full_name: 'Restaurant Admin' },
      { id: KITCHEN_ID, role: 'kitchen_staff', full_name: 'Chef Ravi' },
      {
        id: CUSTOMER_ID,
        role: 'customer',
        full_name: 'Aarav Customer',
        order_push_enabled: true,
      },
      {
        id: OTHER_CUSTOMER_ID,
        role: 'customer',
        full_name: 'Other Customer',
        order_push_enabled: true,
      },
    ],
    restaurant_settings: [
      {
        id: '55555555-5555-4555-8555-555555555555',
        singleton_key: true,
        name: 'Chef Warriors (Dev)',
        tagline: 'Sample Kitchen',
        logo_url: null,
        branch_name: 'Main Branch',
        address_line: '100 Sample High Street',
        city: 'Mumbai',
        state: 'Maharashtra',
        postal_code: '400001',
        phone: '+919800000000',
        email: 'dev@example.com',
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
        serviceable_postal_codes: ['400001'],
        delivery_zones: [
          {
            id: 'z-fort',
            name: 'Fort Core',
            postal_codes: ['400001'],
            fee_paise: 2500,
            is_active: true,
          },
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
        id: CUSTOMER_ADDR_ID,
        user_id: CUSTOMER_ID,
        label: 'Home',
        recipient_name: 'Aarav',
        phone: '+919876543210',
        address_line: 'Flat 101, Green Park',
        landmark: 'Near Clock Tower',
        locality: 'Fort',
        city: 'Mumbai',
        state: 'Maharashtra',
        postal_code: '400001',
        delivery_instructions: 'Ring bell once',
        latitude: null,
        longitude: null,
      },
      {
        id: OTHER_ADDR_ID,
        user_id: OTHER_CUSTOMER_ID,
        label: 'Work',
        recipient_name: 'Other Person',
        phone: '+919876543211',
        address_line: 'Suite 9',
        landmark: null,
        locality: 'Fort',
        city: 'Mumbai',
        state: 'Maharashtra',
        postal_code: '400001',
        delivery_instructions: null,
        latitude: null,
        longitude: null,
      },
    ],
    coupons: [],
    orders: [],
    order_items: [],
    order_status_history: [],
    payments: [],
    customer_push_tokens: [
      {
        id: 'tok-e2e-1',
        user_id: CUSTOMER_ID,
        expo_push_token: 'ExponentPushToken[e2e-customer-device]',
        is_active: true,
      },
    ],
  };
}

function hydrateRowRelations(
  db: MockPlatformDb,
  table: keyof MockPlatformDb,
  row: Record<string, unknown>,
  selectStr: string,
): Record<string, unknown> {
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
        .map((g) => ({
          ...g,
          addons: db.addons.filter((a) => a.addon_group_id === g.id),
        }));
    }
  }
  if (table === 'orders' && selectStr.includes('order_items')) {
    copy.order_items = db.order_items.filter((oi) => oi.order_id === row.id);
  }
  return copy;
}

function makeUuid(seq: number): string {
  return `99999999-9999-4999-8999-${String(seq).padStart(12, '0')}`;
}

function createSharedMockClient(db: MockPlatformDb): AdminDbClient & ServiceDbClient {
  let seq = 1;

  return {
    from(tableName: string) {
      const table = tableName as keyof MockPlatformDb;
      const filters: ((r: Record<string, unknown>) => boolean)[] = [];
      let action: 'select' | 'insert' | 'update' | 'delete' = 'select';
      let payload: unknown = null;
      let selectStr = '*';
      let isHead = false;
      let singleMode: 'none' | 'single' | 'maybeSingle' = 'none';

      const execute = () => {
        const rows = db[table] ?? [];
        const matched = rows.filter((r) => filters.every((f) => f(r)));

        if (action === 'insert') {
          const items = Array.isArray(payload) ? payload : [payload];
          const inserted = items.map((entry) => {
            const rec = entry as Record<string, unknown>;
            const id = typeof rec.id === 'string' ? rec.id : makeUuid(seq++);
            const created: Record<string, unknown> = {
              id,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              placed_at: new Date().toISOString(),
              ...rec,
            };
            if (table === 'orders') {
              const dup = db.orders.find(
                (o) =>
                  o.user_id === created.user_id &&
                  o.idempotency_key === created.idempotency_key,
              );
              if (dup) {
                return { error: { code: '23505', message: 'duplicate key' } };
              }
            }
            rows.push(created);
            return hydrateRowRelations(db, table, created, selectStr);
          });

          const conflict = inserted.find((r) => 'error' in r);
          if (conflict && 'error' in conflict) {
            return { data: null, error: conflict.error };
          }
          if (singleMode === 'single' || singleMode === 'maybeSingle') {
            return { data: inserted[0] ?? null, error: null };
          }
          return { data: inserted, error: null };
        }

        if (action === 'update') {
          const patch = payload as Record<string, unknown>;
          const updated = matched.map((row) => {
            Object.assign(row, patch, { updated_at: new Date().toISOString() });
            return hydrateRowRelations(db, table, row, selectStr);
          });
          if (singleMode === 'single') {
            return updated.length === 1
              ? { data: updated[0], error: null }
              : { data: null, error: { message: 'Not found' } };
          }
          if (singleMode === 'maybeSingle') {
            return { data: updated[0] ?? null, error: null };
          }
          return { data: updated, error: null };
        }

        if (action === 'delete') {
          db[table] = rows.filter((r) => !filters.every((f) => f(r))) as never;
          return { data: matched, error: null };
        }

        if (isHead) {
          return { count: matched.length, data: null, error: null };
        }

        const hydrated = matched.map((r) => hydrateRowRelations(db, table, r, selectStr));
        if (singleMode === 'single') {
          return hydrated[0]
            ? { data: hydrated[0], error: null }
            : { data: null, error: { message: 'Not found' } };
        }
        if (singleMode === 'maybeSingle') {
          return { data: hydrated[0] ?? null, error: null };
        }
        return { data: hydrated, error: null };
      };

      const builder = {
        select(cols = '*', opts?: { head?: boolean }) {
          selectStr = cols;
          isHead = Boolean(opts?.head);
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
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return builder;
        },
        in(col: string, vals: unknown[]) {
          filters.push((r) => vals.includes(r[col]));
          return builder;
        },
        not(col: string, _op: string, val: string) {
          if (col === 'status' && val.includes('cancelled')) {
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
        limit() {
          return builder;
        },
        single() {
          singleMode = 'single';
          return Promise.resolve(execute());
        },
        maybeSingle() {
          singleMode = 'maybeSingle';
          return Promise.resolve(execute());
        },
        then(
          resolve: (value: unknown) => unknown,
          reject?: (reason: unknown) => unknown,
        ) {
          return Promise.resolve(execute()).then(resolve, reject);
        },
      };

      return builder;
    },
    async rpc(fn: string, args: Record<string, unknown> = {}) {
      if (fn !== 'redeem_coupon_for_order') {
        return { data: null, error: { message: `Unexpected RPC: ${fn}` } };
      }
      const coupon = db.coupons.find((c) => c.id === args.p_coupon_id);
      if (!coupon || coupon.is_active === false) {
        return {
          data: [{ redeemed: false, code: 'COUPON_NOT_APPLICABLE', message: 'Invalid coupon.' }],
          error: null,
        };
      }
      const maxTotal =
        coupon.max_total_uses === null || coupon.max_total_uses === undefined
          ? null
          : Number(coupon.max_total_uses);
      const curr = Number(coupon.current_uses ?? 0);
      if (maxTotal !== null && curr >= maxTotal) {
        return {
          data: [{ redeemed: false, code: 'COUPON_LIMIT_REACHED', message: 'Coupon limit reached.' }],
          error: null,
        };
      }
      coupon.current_uses = curr + 1;
      return {
        data: [{ redeemed: true, code: 'REDEEMED', message: 'Redeemed', new_uses: coupon.current_uses }],
        error: null,
      };
    },
  };
}

describe('Chef Warriors End-to-End Platform Integration (Admin <-> Mobile <-> Edge Functions)', () => {
  it('runs complete catalog setup -> settings -> checkout -> COD order -> unavailability block -> kitchen/admin fulfillment & push notifications', async () => {
    const db = createInitialPlatformDb();
    const sharedDb = createSharedMockClient(db);

    const adminDeps: AdminServerDeps = {
      requireAdmin: async (req) => {
        const actor = req.headers.get('x-test-user');
        if (actor !== ADMIN_ID) {
          return {
            ok: false,
            status: 403,
            code: 'ADMIN_ONLY',
            message: 'Admin privileges required.',
          };
        }
        return {
          ok: true,
          userId: ADMIN_ID,
          role: 'admin',
          serviceClient: sharedDb,
          userClient: sharedDb,
        };
      },
    };

    const jsonReq = (method: string, body: unknown, userId: string) =>
      new Request('http://localhost/api', {
        method,
        headers: {
          'content-type': 'application/json',
          'x-test-user': userId,
        },
        body: method === 'GET' ? undefined : JSON.stringify(body),
      });

    // 1. Admin creates category, product, variant, add-on group/item, and coupon
    const catRes = await handleCategoriesMutation(
      jsonReq(
        'POST',
        { name: 'Signature Bowls', slug: 'signature-bowls', sort_order: 1, is_active: true },
        ADMIN_ID,
      ),
      adminDeps,
    );
    expect(catRes.status).toBe(201);
    const categoryId = (catRes.body.category as { id: string }).id;

    // Customer or kitchen staff cannot create products via admin handler
    const blockedProdRes = await handleCreateProduct(
      jsonReq('POST', { category_id: categoryId, name: 'Hack Dish', price_paise: 100 }, KITCHEN_ID),
      adminDeps,
    );
    expect(blockedProdRes.status).toBe(403);

    const prodRes = await handleCreateProduct(
      jsonReq(
        'POST',
        {
          category_id: categoryId,
          name: 'Dev Paneer Bowl',
          slug: 'dev-paneer-bowl',
          price_paise: 24900,
          dietary_label: 'veg',
          prep_time_minutes: 15,
          is_featured: true,
          is_available: true,
          is_active: true,
        },
        ADMIN_ID,
      ),
      adminDeps,
    );
    expect(prodRes.status).toBe(201);
    const productId = (prodRes.body.product as { id: string }).id;

    const varRes = await handleVariantsMutation(
      jsonReq(
        'POST',
        {
          product_id: productId,
          name: 'Large',
          price_paise: 32000,
          price_delta_paise: 0,
          is_active: true,
          sort_order: 1,
        },
        ADMIN_ID,
      ),
      adminDeps,
    );
    expect(varRes.status).toBe(201);
    const variantId = (varRes.body.variant as { id: string }).id;

    const grpRes = await handleAddonsMutation(
      jsonReq(
        'POST',
        {
          entity: 'group',
          product_id: productId,
          name: 'Extras',
          min_select: 0,
          max_select: 2,
          is_required: false,
          is_active: true,
          sort_order: 1,
        },
        ADMIN_ID,
      ),
      adminDeps,
    );
    expect(grpRes.status).toBe(201);
    const groupId = (grpRes.body.group as { id: string }).id;

    const addonRes = await handleAddonsMutation(
      jsonReq(
        'POST',
        {
          entity: 'addon',
          addon_group_id: groupId,
          name: 'Truffle Drizzle',
          price_paise: 3000,
          is_available: true,
          is_active: true,
          sort_order: 1,
        },
        ADMIN_ID,
      ),
      adminDeps,
    );
    expect(addonRes.status).toBe(201);
    const addonId = (addonRes.body.addon as { id: string }).id;

    const couponRes = await handleCouponsMutation(
      jsonReq(
        'POST',
        {
          code: 'DEV50',
          title: 'Flat INR 50 Off',
          discount_type: 'flat_paise',
          discount_value: 5000,
          max_discount_paise: 5000,
          min_order_paise: 20000,
          valid_from: new Date(Date.now() - 86400_000).toISOString(),
          valid_until: new Date(Date.now() + 86400_000).toISOString(),
          max_uses_per_user: 2,
          is_public: true,
          is_active: true,
        },
        ADMIN_ID,
      ),
      adminDeps,
    );
    expect(couponRes.status).toBe(201);

    // 2. Admin updates restaurant settings & delivery zones
    const settingsRes = await handleUpdateRestaurantSettings(
      jsonReq(
        'PATCH',
        {
          ...db.restaurant_settings[0],
          delivery_zones: [
            {
              id: 'z-fort',
              name: 'Fort Express',
              postal_codes: ['400001'],
              fee_paise: 2000,
              is_active: true,
            },
          ],
          serviceable_postal_codes: ['400001'],
          packaging_fee_paise: 1000,
          tax_rate_bps: 500,
          cod_enabled: true,
        },
        ADMIN_ID,
      ),
      adminDeps,
    );
    expect(settingsRes.status).toBe(200);

    // 3. Validate-checkout Edge Function security checks (GET rejected, bad JSON rejected, valid checkout calculated server-side)
    const validateDeps = {
      requireAuthenticatedUser: async (req: Request) => {
        const uid = req.headers.get('x-test-user');
        if (!uid) throw new Error('AUTH_REQUIRED');
        return { user: { id: uid } };
      },
      createServiceClient: () => sharedDb,
      isAuthError: (err: unknown) => err instanceof Error && err.message === 'AUTH_REQUIRED',
    };

    const getReject = await handleValidateCheckoutRequest(
      new Request('http://localhost/validate-checkout', { method: 'GET' }),
      validateDeps,
    );
    expect(getReject.status).toBe(405);

    const badJsonReject = await handleValidateCheckoutRequest(
      new Request('http://localhost/validate-checkout', {
        method: 'POST',
        headers: { 'x-test-user': CUSTOMER_ID },
        body: '{not-json',
      }),
      validateDeps,
    );
    expect(badJsonReject.status).toBe(400);

    const validCheckoutRes = await handleValidateCheckoutRequest(
      jsonReq(
        'POST',
        {
          items: [
            {
              product_id: productId,
              variant_id: variantId,
              addon_ids: [addonId],
              quantity: 1,
            },
          ],
          address_id: CUSTOMER_ADDR_ID,
          coupon_code: 'dev50',
          payment_method: 'cod',
        },
        CUSTOMER_ID,
      ),
      validateDeps,
    );
    expect(validCheckoutRes.status).toBe(200);
    const previewJson = await validCheckoutRes.json();
    // 32000 (Large) + 3000 (Addon) = 35000 subtotal - 5000 coupon + 1000 packaging = 31000 taxable -> 5% (1550) + 2000 zone fee = 34550
    expect(previewJson.totals).toEqual({
      subtotal_paise: 35000,
      discount_paise: 5000,
      delivery_fee_paise: 2000,
      packaging_fee_paise: 1000,
      tax_paise: 1550,
      total_paise: 34550,
    });

    // Customer cannot use another customer's address
    const foreignAddrRes = await handleValidateCheckoutRequest(
      jsonReq(
        'POST',
        {
          items: [{ product_id: productId, variant_id: variantId, quantity: 1 }],
          address_id: OTHER_ADDR_ID,
          payment_method: 'cod',
        },
        CUSTOMER_ID,
      ),
      validateDeps,
    );
    expect(foreignAddrRes.status).toBe(403);

    // 4. Customer places COD order (notifications tracked + deduplicated)
    const pushedMessages: Array<{ to: string; title: string; body: string }> = [];
    const sentEventKeys = new Set<string>();
    const sendToExpo: ExpoSendFn = async ({ messages }) => {
      pushedMessages.push(...messages);
      return messages.map(() => ({ status: 'ok' as const }));
    };

    const createOrderRes = await handleCreateOrderRequest(
      jsonReq(
        'POST',
        {
          idempotency_key: 'e2e-order-idem-001',
          items: [
            {
              product_id: productId,
              variant_id: variantId,
              addon_ids: [addonId],
              quantity: 1,
              special_instructions: 'No onions',
            },
          ],
          address_id: CUSTOMER_ADDR_ID,
          coupon_code: 'DEV50',
          payment_method: 'cod',
        },
        CUSTOMER_ID,
      ),
      {
        ...validateDeps,
        onOrderPlaced: async ({ serviceClient, orderId }) => {
          await dispatchOrderStatusNotification({
            serviceClient,
            orderId,
            newStatus: 'placed',
            expoAccessToken: 'expo-test-token',
            sendToExpo,
            sentEventKeys,
          });
        },
      },
    );
    expect(createOrderRes.status).toBe(201);
    const createdOrderJson = await createOrderRes.json();
    const orderId = createdOrderJson.order_id as string;
    expect(createdOrderJson.totals.total_paise).toBe(34550);
    expect(pushedMessages).toHaveLength(1);
    expect(pushedMessages[0].title).toContain('Order Placed');

    // Duplicate submission with same idempotency_key returns existing order without duplicate notification
    const dupOrderRes = await handleCreateOrderRequest(
      jsonReq(
        'POST',
        {
          idempotency_key: 'e2e-order-idem-001',
          items: [{ product_id: productId, quantity: 1 }],
          address_id: CUSTOMER_ADDR_ID,
          payment_method: 'cod',
        },
        CUSTOMER_ID,
      ),
      validateDeps,
    );
    const dupJson = await dupOrderRes.json();
    expect(dupJson.deduplicated).toBe(true);
    expect(db.orders).toHaveLength(1);
    expect(pushedMessages).toHaveLength(1);

    // 5. Admin marks product unavailable -> new customer checkout is blocked immediately
    const unavailableRes = await handleUpdateProduct(
      jsonReq('PATCH', { is_available: false }, ADMIN_ID),
      productId,
      adminDeps,
    );
    expect(unavailableRes.status).toBe(200);

    const blockedCheckout = await handleValidateCheckoutRequest(
      jsonReq(
        'POST',
        {
          items: [{ product_id: productId, quantity: 1 }],
          address_id: CUSTOMER_ADDR_ID,
          payment_method: 'cod',
        },
        CUSTOMER_ID,
      ),
      validateDeps,
    );
    expect(blockedCheckout.status).toBe(400);
    const blockedCheckoutJson = await blockedCheckout.json();
    expect(blockedCheckoutJson.error.code).toBe('PRODUCT_OUT_OF_STOCK');

    // 6. Order Workflow: Customer blocked, Kitchen fulfills prep, Admin completes delivery & collects COD
    const updateDeps = {
      ...validateDeps,
      getExpoAccessToken: () => 'expo-test-token',
      sendToExpo,
      sentEventKeys,
    };

    const custStatusAttempt = await handleUpdateOrderStatusRequest(
      jsonReq('POST', { order_id: orderId, new_status: 'accepted' }, CUSTOMER_ID),
      updateDeps,
    );
    expect(custStatusAttempt.status).toBe(403);

    for (const status of ['accepted', 'preparing', 'ready_for_pickup'] as const) {
      const stepRes = await handleUpdateOrderStatusRequest(
        jsonReq('POST', { order_id: orderId, new_status: status }, KITCHEN_ID),
        updateDeps,
      );
      expect(stepRes.status).toBe(200);
    }

    // Kitchen staff cannot skip stages (409) or dispatch delivery (403)
    const skipStageBlocked = await handleUpdateOrderStatusRequest(
      jsonReq('POST', { order_id: orderId, new_status: 'delivered' }, KITCHEN_ID),
      updateDeps,
    );
    expect(skipStageBlocked.status).toBe(409);

    const kitchenDispatchBlocked = await handleUpdateOrderStatusRequest(
      jsonReq('POST', { order_id: orderId, new_status: 'out_for_delivery' }, KITCHEN_ID),
      updateDeps,
    );
    expect(kitchenDispatchBlocked.status).toBe(403);

    // Admin dispatches out_for_delivery -> delivered (auto-marks COD payment as collected)
    const outRes = await handleUpdateOrderStatusRequest(
      jsonReq('POST', { order_id: orderId, new_status: 'out_for_delivery' }, ADMIN_ID),
      updateDeps,
    );
    expect(outRes.status).toBe(200);

    const deliveredRes = await handleUpdateOrderStatusRequest(
      jsonReq('POST', { order_id: orderId, new_status: 'delivered' }, ADMIN_ID),
      updateDeps,
    );
    expect(deliveredRes.status).toBe(200);
    const deliveredJson = await deliveredRes.json();
    expect(deliveredJson.order.status).toBe('delivered');
    expect(deliveredJson.order.payment_status).toBe('cod_collected');
    expect(db.payments[0].status).toBe('cod_collected');
    expect(db.order_status_history).toHaveLength(6); // placed + accepted + preparing + ready_for_pickup + out_for_delivery + delivered
    expect(pushedMessages).toHaveLength(6);
  });
});
