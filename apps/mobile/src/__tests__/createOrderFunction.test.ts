import {
  handleCreateOrderRequest,
  type CreateOrderDependencies,
} from '../../../../supabase/functions/create-order/handler.ts';
import { handleValidateCheckoutRequest } from '../../../../supabase/functions/validate-checkout/handler.ts';
import type { ServiceDbClient } from '../../../../supabase/functions/_shared/checkout.ts';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const ADDRESS_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_ADDRESS_ID = '44444444-4444-4444-8444-444444444444';
const PRODUCT_BOWL_ID = '55555555-5555-4555-8555-555555555555';
const PRODUCT_OUT_OF_STOCK_ID = '66666666-6666-4666-8666-666666666666';
const PRODUCT_INACTIVE_ID = '77777777-7777-4777-8777-777777777777';
const VARIANT_REGULAR_ID = '88888888-8888-4888-8888-888888888888';
const ADDON_DIP_ID = '99999999-9999-4999-8999-999999999999';
const COUPON_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

interface MockDatabase {
  restaurant_settings: Record<string, unknown>[];
  products: Record<string, unknown>[];
  addresses: Record<string, unknown>[];
  coupons: Record<string, unknown>[];
  coupon_redemptions: Record<string, unknown>[];
  orders: Record<string, unknown>[];
  order_items: Record<string, unknown>[];
  order_status_history: Record<string, unknown>[];
  payments: Record<string, unknown>[];
}

function createInitialDb(): MockDatabase {
  return {
    restaurant_settings: [
      {
        id: 'settings-1',
        name: 'Chef Warriors (Dev)',
        singleton_key: true,
        timezone: 'Asia/Kolkata',
        is_open_override: true,
        accepting_orders: true,
        opening_hours: {},
        currency: 'INR',
        min_order_paise: 15000,
        base_delivery_fee_paise: 3000,
        free_delivery_above_paise: 50000,
        packaging_fee_paise: 1000,
        tax_rate_bps: 500,
        tax_inclusive: false,
        cod_enabled: true,
        cod_max_order_paise: 200000,
        online_payment_enabled: true,
        serviceable_postal_codes: ['400001'],
      },
    ],
    products: [
      {
        id: PRODUCT_BOWL_ID,
        name: 'Herb Grilled Paneer Bowl',
        price_paise: 24900,
        offer_price_paise: null,
        dietary_label: 'veg',
        is_available: true,
        is_active: true,
        categories: { id: 'cat-1', is_active: true },
        product_variants: [
          {
            id: VARIANT_REGULAR_ID,
            name: 'Regular',
            price_paise: 24900,
            price_delta_paise: 0,
            is_active: true,
          },
        ],
        product_addon_groups: [
          {
            id: 'grp-1',
            name: 'Toppings',
            min_select: 0,
            max_select: 2,
            is_required: false,
            is_active: true,
            addons: [
              {
                id: ADDON_DIP_ID,
                name: 'Garlic Dip',
                price_paise: 2500,
                is_available: true,
                is_active: true,
              },
            ],
          },
        ],
      },
      {
        id: PRODUCT_OUT_OF_STOCK_ID,
        name: 'Seasonal Mango Salad',
        price_paise: 19900,
        offer_price_paise: null,
        dietary_label: 'veg',
        is_available: false,
        is_active: true,
        categories: { id: 'cat-1', is_active: true },
        product_variants: [],
        product_addon_groups: [],
      },
      {
        id: PRODUCT_INACTIVE_ID,
        name: 'Archived Dish',
        price_paise: 15000,
        offer_price_paise: null,
        dietary_label: 'veg',
        is_available: true,
        is_active: false,
        categories: { id: 'cat-1', is_active: true },
        product_variants: [],
        product_addon_groups: [],
      },
    ],
    addresses: [
      {
        id: ADDRESS_ID,
        user_id: USER_ID,
        label: 'Home',
        recipient_name: 'Aarav',
        phone: '+919876543210',
        address_line: 'Flat 101',
        landmark: 'City Mall',
        locality: 'Fort',
        city: 'Mumbai',
        state: 'Maharashtra',
        postal_code: '400001',
        delivery_instructions: 'Ring bell',
        latitude: null,
        longitude: null,
      },
      {
        id: OTHER_ADDRESS_ID,
        user_id: OTHER_USER_ID,
        label: 'Work',
        recipient_name: 'Vikram',
        phone: '+919811111111',
        address_line: 'Tower B',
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
    coupons: [
      {
        id: COUPON_ID,
        code: 'DEVWELCOME',
        title: 'Dev Welcome',
        discount_type: 'percentage',
        discount_value: 10,
        min_order_paise: 25000,
        max_discount_paise: 10000,
        valid_from: '2025-01-01T00:00:00.000Z',
        valid_until: '2099-12-31T23:59:59.000Z',
        max_total_uses: 100,
        current_uses: 0,
        max_uses_per_user: 2,
        is_active: true,
      },
    ],
    coupon_redemptions: [],
    orders: [],
    order_items: [],
    order_status_history: [],
    payments: [],
  };
}

function createMockServiceClient(db: MockDatabase): ServiceDbClient {
  let idCounter = 1;

  return {
    from(tableName: string) {
      if (!(tableName in db)) {
        throw new Error(`Unexpected table queried: ${tableName}`);
      }
      const table = tableName as keyof MockDatabase;
      const filters: ((row: Record<string, unknown>) => boolean)[] = [];
      let action: 'select' | 'insert' | 'update' | 'delete' = 'select';
      let insertPayload: unknown = null;
      let updatePayload: Record<string, unknown> | null = null;
      let selectOptions: { count?: string; head?: boolean } | undefined;
      let selectColumns = '*';

      const applyFilters = (rows: Record<string, unknown>[]) =>
        rows.filter((row) => filters.every((fn) => fn(row)));

      const execute = () => {
        const tableRows = db[table];

        if (action === 'insert') {
          const items = Array.isArray(insertPayload) ? insertPayload : [insertPayload];
          if (table === 'orders') {
            for (const item of items as Record<string, unknown>[]) {
              const dup = tableRows.find(
                (r) =>
                  r.user_id === item.user_id &&
                  r.idempotency_key === item.idempotency_key,
              );
              if (dup) {
                return { data: null, error: { code: '23505', message: 'duplicate key' } };
              }
            }
          }
          const created = (items as Record<string, unknown>[]).map((row) => ({
            id: row.id ?? `rec-${table}-${idCounter++}`,
            created_at: '2026-12-26T10:00:00.000Z',
            updated_at: '2026-12-26T10:00:00.000Z',
            ...row,
          }));
          tableRows.push(...created);
          return { data: Array.isArray(insertPayload) ? created : created[0], error: null };
        }

        if (action === 'update') {
          const matched = applyFilters(tableRows);
          for (const row of matched) {
            Object.assign(row, updatePayload);
          }
          return { data: matched, error: null };
        }

        if (action === 'delete') {
          const removedIds = new Set(
            applyFilters(tableRows).map((row) => String(row.id)),
          );
          const toKeep = tableRows.filter((row) => !filters.every((fn) => fn(row)));
          db[table] = toKeep as MockDatabase[typeof table];
          if (table === 'orders' && removedIds.size > 0) {
            db.order_items = db.order_items.filter(
              (oi) => !removedIds.has(String(oi.order_id)),
            );
            db.order_status_history = db.order_status_history.filter(
              (h) => !removedIds.has(String(h.order_id)),
            );
            db.payments = db.payments.filter(
              (p) => !removedIds.has(String(p.order_id)),
            );
            db.coupon_redemptions = db.coupon_redemptions.filter(
              (cr) => !removedIds.has(String(cr.order_id)),
            );
          }
          return { data: null, error: null };
        }

        let resultRows = applyFilters(tableRows);
        if (table === 'orders' && selectColumns.includes('order_items(*)')) {
          resultRows = resultRows.map((order) => ({
            ...order,
            order_items: db.order_items.filter((oi) => oi.order_id === order.id),
          }));
        }

        if (selectOptions?.head) {
          return { data: null, count: resultRows.length, error: null };
        }

        return { data: resultRows, error: null };
      };

      const builder = {
        select(cols = '*', opts?: { count?: string; head?: boolean }) {
          if (action === 'select') {
            selectColumns = cols;
            selectOptions = opts;
          }
          return builder;
        },
        insert(payload: unknown) {
          action = 'insert';
          insertPayload = payload;
          return builder;
        },
        update(payload: Record<string, unknown>) {
          action = 'update';
          updatePayload = payload;
          return builder;
        },
        delete() {
          action = 'delete';
          return builder;
        },
        eq(col: string, val: unknown) {
          filters.push((row) => row[col] === val);
          return builder;
        },
        in(col: string, values: unknown[]) {
          filters.push((row) => values.includes(row[col]));
          return builder;
        },
        not(col: string, _op: string, rawList: string) {
          const excluded = rawList
            .replace(/[()"]/g, '')
            .split(',')
            .map((s) => s.trim());
          filters.push((row) => !excluded.includes(String(row[col])));
          return builder;
        },
        async maybeSingle() {
          const res = execute();
          if (res.error) return res;
          const rows = Array.isArray(res.data) ? res.data : res.data ? [res.data] : [];
          return { data: rows[0] ?? null, error: null };
        },
        async single() {
          const res = execute();
          if (res.error) return res;
          const rows = Array.isArray(res.data) ? res.data : res.data ? [res.data] : [];
          if (rows.length === 0) {
            return { data: null, error: { code: 'PGRST116', message: 'No rows found' } };
          }
          return { data: rows[0], error: null };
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
        return { data: null, error: { message: `Unexpected RPC: ${fn}` } };
      }

      const couponId = String(args.p_coupon_id ?? '');
      const userId = String(args.p_user_id ?? '');
      const orderId = String(args.p_order_id ?? '');

      const coupon = db.coupons.find((c) => c.id === couponId);
      if (!coupon) {
        return {
          data: [{ redeemed: false, code: 'INVALID_COUPON', message: 'Promo code no longer exists.' }],
          error: null,
        };
      }
      if (coupon.is_active === false) {
        return {
          data: [{ redeemed: false, code: 'COUPON_NOT_APPLICABLE', message: 'This promo code is no longer active.' }],
          error: null,
        };
      }
      const now = Date.now();
      if (
        now < new Date(String(coupon.valid_from)).getTime() ||
        now > new Date(String(coupon.valid_until)).getTime()
      ) {
        return {
          data: [{ redeemed: false, code: 'COUPON_NOT_APPLICABLE', message: 'This promo code has expired.' }],
          error: null,
        };
      }
      const maxTotal =
        coupon.max_total_uses === null || coupon.max_total_uses === undefined
          ? null
          : Number(coupon.max_total_uses);
      const currentUses = Number(coupon.current_uses ?? 0);
      if (maxTotal !== null && currentUses >= maxTotal) {
        return {
          data: [{ redeemed: false, code: 'COUPON_LIMIT_REACHED', message: 'This promo code has reached its usage limit.', new_uses: currentUses }],
          error: null,
        };
      }

      const order = db.orders.find(
        (o) => o.id === orderId && o.user_id === userId && o.coupon_id === couponId,
      );
      if (!order) {
        return {
          data: [{ redeemed: false, code: 'ORDER_NOT_FOUND', message: 'Associated order not found.' }],
          error: null,
        };
      }

      const existingRedemption = db.coupon_redemptions.find((cr) => cr.order_id === orderId);
      if (existingRedemption) {
        return {
          data: [{ redeemed: true, code: 'REDEEMED', message: 'Promo code already redeemed.', new_uses: currentUses }],
          error: null,
        };
      }

      const priorUserUses = db.coupon_redemptions.filter((cr) => {
        if (cr.user_id !== userId || cr.coupon_id !== couponId || cr.order_id === orderId) {
          return false;
        }
        const linkedOrder = db.orders.find((o) => o.id === cr.order_id);
        return (
          linkedOrder &&
          !['cancelled', 'rejected', 'payment_failed'].includes(String(linkedOrder.status))
        );
      }).length;
      if (priorUserUses >= Number(coupon.max_uses_per_user ?? 1)) {
        return {
          data: [{ redeemed: false, code: 'USER_COUPON_LIMIT_REACHED', message: 'You have already used this promo code the maximum allowed times.', new_uses: currentUses }],
          error: null,
        };
      }

      db.coupon_redemptions.push({
        order_id: orderId,
        coupon_id: couponId,
        user_id: userId,
      });
      coupon.current_uses = currentUses + 1;
      return {
        data: [{ redeemed: true, code: 'REDEEMED', message: 'Promo code redeemed.', new_uses: coupon.current_uses }],
        error: null,
      };
    },
  };
}

class MockAuthError extends Error {
  status = 401;
}

function makeDeps(db: MockDatabase, authenticated = true): CreateOrderDependencies {
  const client = createMockServiceClient(db);
  return {
    requireAuthenticatedUser: async () => {
      if (!authenticated) {
        throw new MockAuthError('Unauthorized');
      }
      return { user: { id: USER_ID } };
    },
    createServiceClient: () => client,
    isAuthError: (err: unknown) => err instanceof MockAuthError,
  };
}

function makeRequest(body: unknown): Request {
  return new Request('https://example.supabase.co/functions/v1/create-order', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('create-order Edge Function handler', () => {
  it('creates COD order, order_items, status history, payment record, and calculates authoritative paise totals', async () => {
    const db = createInitialDb();
    const res = await handleCreateOrderRequest(
      makeRequest({
        idempotency_key: 'cod-12345678-valid',
        address_id: ADDRESS_ID,
        payment_method: 'cod',
        coupon_code: 'devwelcome',
        notes: 'Leave at door',
        items: [
          {
            product_id: PRODUCT_BOWL_ID,
            variant_id: VARIANT_REGULAR_ID,
            addon_ids: [ADDON_DIP_ID],
            quantity: 2,
            special_instructions: 'No onions',
          },
        ],
      }),
      makeDeps(db, true),
    );

    expect(res.status).toBe(201);
    const json = await res.json();

    // Unit: 24900 + 2500 = 27400 * 2 = 54800 subtotal
    // Coupon 10% = 5480 discount -> discountedSubtotal = 49320 (< 50000 free delivery threshold)
    // Delivery fee = 3000, packaging = 1000, taxable = 49320 + 1000 = 50320
    // Tax 5% (500 bps) of 50320 = 2516
    // Final total = 49320 + 3000 + 1000 + 2516 = 55836 paise
    expect(json.deduplicated).toBe(false);
    expect(json.totals).toEqual({
      subtotal_paise: 54800,
      discount_paise: 5480,
      delivery_fee_paise: 3000,
      packaging_fee_paise: 1000,
      tax_paise: 2516,
      total_paise: 55836,
    });
    expect(db.orders).toHaveLength(1);
    expect(db.orders[0].status).toBe('placed');
    expect(db.orders[0].payment_status).toBe('cod_pending');
    expect(db.order_items).toHaveLength(1);
    expect(db.order_status_history).toHaveLength(1);
    expect(db.order_status_history[0].new_status).toBe('placed');
    expect(db.payments).toHaveLength(1);
    expect(db.payments[0]).toMatchObject({
      provider: 'cod',
      status: 'cod_pending',
      amount_paise: 55836,
    });
    expect(db.coupons[0].current_uses).toBe(1);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const db = createInitialDb();
    const res = await handleCreateOrderRequest(
      makeRequest({
        idempotency_key: 'cod-12345678-unauth',
        address_id: ADDRESS_ID,
        payment_method: 'cod',
        items: [{ product_id: PRODUCT_BOWL_ID, variant_id: VARIANT_REGULAR_ID, quantity: 1 }],
      }),
      makeDeps(db, false),
    );

    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error.code).toBe('UNAUTHORIZED');
    expect(db.orders).toHaveLength(0);
  });

  it('rejects invalid UUID and inactive/nonexistent products', async () => {
    const db = createInitialDb();

    const invalidRes = await handleCreateOrderRequest(
      makeRequest({
        idempotency_key: 'cod-12345678-bad-prod',
        address_id: ADDRESS_ID,
        payment_method: 'cod',
        items: [{ product_id: 'not-a-uuid', quantity: 1 }],
      }),
      makeDeps(db, true),
    );
    expect(invalidRes.status).toBe(400);
    expect((await invalidRes.json()).error.code).toBe('INVALID_PRODUCT');

    const inactiveRes = await handleCreateOrderRequest(
      makeRequest({
        idempotency_key: 'cod-12345678-inactive-prod',
        address_id: ADDRESS_ID,
        payment_method: 'cod',
        items: [{ product_id: PRODUCT_INACTIVE_ID, quantity: 1 }],
      }),
      makeDeps(db, true),
    );
    expect(inactiveRes.status).toBe(400);
    expect((await inactiveRes.json()).error.code).toBe('PRODUCT_UNAVAILABLE');
  });

  it('rejects unavailable (out of stock) products', async () => {
    const db = createInitialDb();
    const res = await handleCreateOrderRequest(
      makeRequest({
        idempotency_key: 'cod-12345678-oos',
        address_id: ADDRESS_ID,
        payment_method: 'cod',
        items: [{ product_id: PRODUCT_OUT_OF_STOCK_ID, quantity: 1 }],
      }),
      makeDeps(db, true),
    );

    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error.code).toBe('PRODUCT_OUT_OF_STOCK');
    expect(db.orders).toHaveLength(0);
  });

  it('ignores client-manipulated prices and totals and uses database prices strictly', async () => {
    const db = createInitialDb();
    const res = await handleCreateOrderRequest(
      makeRequest({
        idempotency_key: 'cod-12345678-tamper',
        address_id: ADDRESS_ID,
        payment_method: 'cod',
        subtotal_paise: 100,
        discount_paise: 99999,
        total_paise: 1,
        items: [
          {
            product_id: PRODUCT_BOWL_ID,
            variant_id: VARIANT_REGULAR_ID,
            quantity: 1,
            unit_price_paise: 1,
            line_total_paise: 1,
          },
        ],
      }),
      makeDeps(db, true),
    );

    expect(res.status).toBe(201);
    const json = await res.json();
    // Authoritative total: 24900 subtotal + 1000 packaging = 25900 taxable; delivery = 3000 (<50000)
    // 5% tax of 25900 = 1295 -> 30195 paise total
    expect(json.totals).toEqual({
      subtotal_paise: 24900,
      discount_paise: 0,
      delivery_fee_paise: 3000,
      packaging_fee_paise: 1000,
      tax_paise: 1295,
      total_paise: 30195,
    });
    expect(db.orders[0].total_paise).toBe(30195);
  });

  it('rejects invalid and inapplicable coupons', async () => {
    const db = createInitialDb();

    const invalidCouponRes = await handleCreateOrderRequest(
      makeRequest({
        idempotency_key: 'cod-12345678-badcoupon',
        address_id: ADDRESS_ID,
        payment_method: 'cod',
        coupon_code: 'NOPE999',
        items: [{ product_id: PRODUCT_BOWL_ID, variant_id: VARIANT_REGULAR_ID, quantity: 1 }],
      }),
      makeDeps(db, true),
    );
    expect(invalidCouponRes.status).toBe(400);
    expect((await invalidCouponRes.json()).error.code).toBe('INVALID_COUPON');

    // Subtotal 24900 is below coupon min_order_paise (25000)
    const minOrderCouponRes = await handleCreateOrderRequest(
      makeRequest({
        idempotency_key: 'cod-12345678-mincoupon',
        address_id: ADDRESS_ID,
        payment_method: 'cod',
        coupon_code: 'DEVWELCOME',
        items: [{ product_id: PRODUCT_BOWL_ID, variant_id: VARIANT_REGULAR_ID, quantity: 1 }],
      }),
      makeDeps(db, true),
    );
    expect(minOrderCouponRes.status).toBe(400);
    expect((await minOrderCouponRes.json()).error.code).toBe('COUPON_NOT_APPLICABLE');
    expect(db.orders).toHaveLength(0);
  });

  it('blocks unauthorized access to another customer address with 403', async () => {
    const db = createInitialDb();
    const res = await handleCreateOrderRequest(
      makeRequest({
        idempotency_key: 'cod-12345678-other-addr',
        address_id: OTHER_ADDRESS_ID,
        payment_method: 'cod',
        items: [{ product_id: PRODUCT_BOWL_ID, variant_id: VARIANT_REGULAR_ID, quantity: 1 }],
      }),
      makeDeps(db, true),
    );

    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('INVALID_ADDRESS');
    expect(db.orders).toHaveLength(0);
  });

  it('deduplicates repeated requests sharing the same idempotency_key without creating a second order', async () => {
    const db = createInitialDb();
    const payload = {
      idempotency_key: 'cod-12345678-repeat',
      address_id: ADDRESS_ID,
      payment_method: 'cod',
      items: [{ product_id: PRODUCT_BOWL_ID, variant_id: VARIANT_REGULAR_ID, quantity: 1 }],
    };

    const firstRes = await handleCreateOrderRequest(makeRequest(payload), makeDeps(db, true));
    expect(firstRes.status).toBe(201);
    const firstJson = await firstRes.json();
    expect(firstJson.deduplicated).toBe(false);

    const secondRes = await handleCreateOrderRequest(makeRequest(payload), makeDeps(db, true));
    expect(secondRes.status).toBe(200);
    const secondJson = await secondRes.json();
    expect(secondJson.deduplicated).toBe(true);
    expect(secondJson.order_id).toBe(firstJson.order_id);
    expect(db.orders).toHaveLength(1);
    expect(db.payments).toHaveLength(1);
  });

  it('rejects razorpay payment method until online payment phase is implemented', async () => {
    const db = createInitialDb();
    const res = await handleCreateOrderRequest(
      makeRequest({
        idempotency_key: 'rzp-12345678-blocked',
        address_id: ADDRESS_ID,
        payment_method: 'razorpay',
        items: [{ product_id: PRODUCT_BOWL_ID, variant_id: VARIANT_REGULAR_ID, quantity: 1 }],
      }),
      makeDeps(db, true),
    );

    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('PAYMENT_METHOD_UNAVAILABLE');
    expect(db.orders).toHaveLength(0);
  });

  it('enforces max_total_uses atomically across concurrent checkout requests and rolls back overflow orders', async () => {
    const db = createInitialDb();
    db.coupons[0].max_total_uses = 2;
    db.coupons[0].max_uses_per_user = 1;

    // Create 5 distinct users and addresses sharing the limited coupon
    const userIds = Array.from({ length: 5 }, (_, idx) =>
      `11111111-1111-4111-8111-11111111110${idx + 1}`,
    );
    const addrIds = Array.from({ length: 5 }, (_, idx) =>
      `33333333-3333-4333-8333-33333333330${idx + 1}`,
    );
    userIds.forEach((uid, idx) => {
      db.addresses.push({
        id: addrIds[idx],
        user_id: uid,
        label: 'Home',
        recipient_name: `Customer ${idx + 1}`,
        phone: `+91980000000${idx}`,
        address_line: 'Flat 1',
        landmark: null,
        locality: 'Fort',
        city: 'Mumbai',
        state: 'Maharashtra',
        postal_code: '400001',
        delivery_instructions: null,
        latitude: null,
        longitude: null,
      });
    });

    const client = createMockServiceClient(db);
    const responses = await Promise.all(
      userIds.map((uid, idx) =>
        handleCreateOrderRequest(
          makeRequest({
            idempotency_key: `concurrent-total-${idx}-12345678`,
            address_id: addrIds[idx],
            payment_method: 'cod',
            coupon_code: 'DEVWELCOME',
            items: [
              {
                product_id: PRODUCT_BOWL_ID,
                variant_id: VARIANT_REGULAR_ID,
                addon_ids: [ADDON_DIP_ID],
                quantity: 2,
              },
            ],
          }),
          {
            requireAuthenticatedUser: async () => ({ user: { id: uid } }),
            createServiceClient: () => client,
            isAuthError: () => false,
          },
        ),
      ),
    );

    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(2);
    expect(statuses.filter((s) => s === 409)).toHaveLength(3);
    expect(db.coupons[0].current_uses).toBe(2);
    expect(db.orders).toHaveLength(2);
    expect(db.order_items).toHaveLength(2);
    expect(db.payments).toHaveLength(2);
    expect(db.order_status_history).toHaveLength(2);
  });

  it('enforces max_uses_per_user atomically when the same user fires concurrent orders with distinct idempotency keys', async () => {
    const db = createInitialDb();
    db.coupons[0].max_total_uses = 50;
    db.coupons[0].max_uses_per_user = 1;

    const deps = makeDeps(db, true);
    const responses = await Promise.all(
      [1, 2, 3].map((n) =>
        handleCreateOrderRequest(
          makeRequest({
            idempotency_key: `concurrent-user-${n}-12345678`,
            address_id: ADDRESS_ID,
            payment_method: 'cod',
            coupon_code: 'DEVWELCOME',
            items: [
              {
                product_id: PRODUCT_BOWL_ID,
                variant_id: VARIANT_REGULAR_ID,
                addon_ids: [ADDON_DIP_ID],
                quantity: 2,
              },
            ],
          }),
          deps,
        ),
      ),
    );

    const statuses = responses.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(2);
    expect(db.coupons[0].current_uses).toBe(1);
    expect(db.orders).toHaveLength(1);
    expect(db.payments).toHaveLength(1);
  });

  it('does not increment coupon current_uses when order persistence fails or when idempotency_key repeats', async () => {
    const db = createInitialDb();
    const baseClient = createMockServiceClient(db);

    // Simulate failure inserting payment row
    const failingPaymentsClient: ServiceDbClient = {
      from(tableName: string) {
        if (tableName === 'payments') {
          return {
            insert() {
              return Promise.resolve({
                data: null,
                error: { message: 'Simulated payment insert failure' },
              });
            },
          };
        }
        return baseClient.from(tableName);
      },
      rpc: baseClient.rpc,
    };

    const failedRes = await handleCreateOrderRequest(
      makeRequest({
        idempotency_key: 'cod-fail-coupon-12345678',
        address_id: ADDRESS_ID,
        payment_method: 'cod',
        coupon_code: 'DEVWELCOME',
        items: [{ product_id: PRODUCT_BOWL_ID, variant_id: VARIANT_REGULAR_ID, quantity: 2 }],
      }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: USER_ID } }),
        createServiceClient: () => failingPaymentsClient,
        isAuthError: () => false,
      },
    );

    expect(failedRes.status).toBe(500);
    expect(db.orders).toHaveLength(0);
    expect(db.coupons[0].current_uses).toBe(0);

    // Now test idempotency retry with coupon does not double-increment current_uses
    const deps = makeDeps(db, true);
    const payload = {
      idempotency_key: 'cod-idem-coupon-12345678',
      address_id: ADDRESS_ID,
      payment_method: 'cod',
      coupon_code: 'DEVWELCOME',
      items: [{ product_id: PRODUCT_BOWL_ID, variant_id: VARIANT_REGULAR_ID, quantity: 2 }],
    };

    const first = await handleCreateOrderRequest(makeRequest(payload), deps);
    const second = await handleCreateOrderRequest(makeRequest(payload), deps);
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect((await second.json()).deduplicated).toBe(true);
    expect(db.orders).toHaveLength(1);
    expect(db.coupons[0].current_uses).toBe(1);
  });

  it('validates private promo codes (is_public = false) via validate-checkout and rejects exhausted/invalid coupons', async () => {
    const db = createInitialDb();
    db.coupons.push({
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      code: 'VIPPRIVATE20',
      title: 'VIP Private 20% Off',
      discount_type: 'percentage',
      discount_value: 20,
      min_order_paise: 20000,
      max_discount_paise: 15000,
      valid_from: '2025-01-01T00:00:00.000Z',
      valid_until: '2099-12-31T23:59:59.000Z',
      max_total_uses: 5,
      current_uses: 0,
      max_uses_per_user: 1,
      is_public: false,
      is_active: true,
    });

    const validateDeps = {
      requireAuthenticatedUser: async () => ({ user: { id: USER_ID } }),
      createServiceClient: () => createMockServiceClient(db),
      isAuthError: () => false,
    };

    const privateRes = await handleValidateCheckoutRequest(
      new Request('https://example.supabase.co/functions/v1/validate-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address_id: ADDRESS_ID,
          coupon_code: 'vipprivate20',
          items: [{ product_id: PRODUCT_BOWL_ID, variant_id: VARIANT_REGULAR_ID, quantity: 2 }],
        }),
      }),
      validateDeps,
    );

    expect(privateRes.status).toBe(200);
    const privateJson = await privateRes.json();
    expect(privateJson.valid).toBe(true);
    expect(privateJson.coupon.code).toBe('VIPPRIVATE20');
    // 2 * 24900 = 49800; 20% discount = 9960; discounted = 39840; packaging = 1000; delivery = 3000; 5% tax of 40840 = 2042
    expect(privateJson.totals).toEqual({
      subtotal_paise: 49800,
      discount_paise: 9960,
      delivery_fee_paise: 3000,
      packaging_fee_paise: 1000,
      tax_paise: 2042,
      total_paise: 45882,
    });

    // Exhausted private coupon is rejected
    db.coupons[1].current_uses = 5;
    const exhaustedRes = await handleValidateCheckoutRequest(
      new Request('https://example.supabase.co/functions/v1/validate-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address_id: ADDRESS_ID,
          coupon_code: 'VIPPRIVATE20',
          items: [{ product_id: PRODUCT_BOWL_ID, variant_id: VARIANT_REGULAR_ID, quantity: 2 }],
        }),
      }),
      validateDeps,
    );

    expect(exhaustedRes.status).toBe(400);
    expect((await exhaustedRes.json()).error.code).toBe('COUPON_NOT_APPLICABLE');
  });
});
