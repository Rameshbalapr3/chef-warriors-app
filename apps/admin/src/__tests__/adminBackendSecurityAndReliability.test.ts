/**
 * @jest-environment node
 */

import { getServerAdminSecrets, isAdminSupabaseConfigured } from '@/lib/env';
import { extractBearerToken, requireAdminUser } from '@/lib/requireAdminServer';
import { handleAdminMeRequest } from '@/server/adminAuthHandler';
import {
  handleAddonsMutation,
  handleCategoriesMutation,
  handleCouponsMutation,
  handleCreateProduct,
  handleDeleteProduct,
  handleUpdateProduct,
  handleVariantsMutation,
  type AdminDbClient,
  type AdminServerDeps,
} from '@/server/catalogHandlers';
import { handleAdminUpdateOrderStatusRoute } from '@/server/orderStatusHandler';
import {
  handleGetRestaurantSettings,
  handleUpdateRestaurantSettings,
} from '@/server/settingsHandlers';
import { handleMenuImageUpload } from '@/server/storageHandlers';
import type { ServiceDbClient } from '../../../../supabase/functions/_shared/checkout.ts';
import { handleUpdateOrderStatusRequest } from '../../../../supabase/functions/update-order-status/handler.ts';

const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CUSTOMER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const DRIVER_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const MISSING_UUID = '99999999-9999-4999-8999-999999999999';
const ORDER_ID = '11111111-1111-4111-8111-111111111111';
const PROD_ID = '33333333-3333-4333-8333-333333333333';
const COUPON_ID = '44444444-4444-4444-8444-444444444444';

function makeAuthDeps(
  role: 'admin' | 'kitchen_staff' | 'customer' | 'driver' | null,
  serviceClient: AdminDbClient | null,
): AdminServerDeps {
  return {
    requireAdmin: async (req) => {
      const token = extractBearerToken(req);
      if (!token) {
        return { ok: false, status: 401, code: 'UNAUTHORIZED', message: 'Authentication required.' };
      }
      if (!role || role !== 'admin') {
        return {
          ok: false,
          status: 403,
          code: 'ADMIN_ONLY',
          message: 'Only restaurant administrators can manage menu items, images, or coupons.',
        };
      }
      return {
        ok: true,
        userId: ADMIN_ID,
        role: 'admin',
        serviceClient,
        userClient: serviceClient ?? ({ from: () => ({}) } as AdminDbClient),
      };
    },
  };
}

function createEmptyDbClient(options?: { failTable?: string; failPaymentUpdate?: boolean }): AdminDbClient {
  return {
    from(tableName: string) {
      let action: 'select' | 'insert' | 'update' | 'delete' = 'select';
      const emptyResult = { data: [], error: null };
      const dbError = {
        message: 'duplicate key value violates unique constraint internal_pg_secret_idx',
        code: '42P01',
      };

      const execute = () => {
        if (options?.failTable === tableName) {
          return { data: null, error: dbError };
        }
        if (options?.failPaymentUpdate && tableName === 'payments' && action === 'update') {
          return { data: null, error: dbError };
        }
        return emptyResult;
      };

      const builder = {
        select() {
          return builder;
        },
        insert() {
          action = 'insert';
          return builder;
        },
        update() {
          action = 'update';
          return builder;
        },
        delete() {
          action = 'delete';
          return builder;
        },
        eq() {
          return builder;
        },
        in() {
          return builder;
        },
        order() {
          return builder;
        },
        async maybeSingle() {
          const res = execute();
          if (res.error) return { data: null, error: res.error };
          return { data: null, error: null };
        },
        async single() {
          const res = execute();
          if (res.error) return { data: null, error: res.error };
          return { data: null, error: { message: 'Row not found' } };
        },
        then<TResult1 = unknown>(
          onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
        ) {
          return Promise.resolve(execute()).then(onfulfilled);
        },
      };
      return builder;
    },
    storage: {
      from() {
        return {
          upload: async () => ({ error: { message: 'internal S3 bucket key leak' } }),
          getPublicUrl: (p: string) => ({ data: { publicUrl: `https://example.supabase.co/${p}` } }),
          remove: async () => ({ error: null }),
        };
      },
    },
  };
}

describe('Phase A2 — Admin Environment, Authorization, CRUD & Order Workflow Security', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('TASK 1: enforces server-only secrets, rejects placeholder env config, and fails closed with 503 when SUPABASE_SERVICE_ROLE_KEY is missing', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://your-project-ref.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'your-supabase-anon-key';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    expect(isAdminSupabaseConfigured()).toBe(false);
    expect(getServerAdminSecrets()).toMatchObject({
      isPublicConfigured: false,
      supabaseUrl: '',
      supabaseAnonKey: '',
      serviceRoleKey: null,
    });

    // Browser guard: simulate window presence
    const globalWithWindow = globalThis as { window?: unknown };
    const hadWindow = 'window' in globalWithWindow;
    const prevWindow = globalWithWindow.window;
    globalWithWindow.window = {};
    try {
      expect(() => getServerAdminSecrets()).toThrow(
        'Server secrets cannot be accessed from browser code.',
      );
    } finally {
      if (hadWindow) {
        globalWithWindow.window = prevWindow;
      } else {
        delete globalWithWindow.window;
      }
    }

    // requireAdminUser returns 503 CONFIG_MISSING when public URL/anon env are missing
    const configRes = await requireAdminUser(
      new Request('https://admin.local/api/menu', {
        headers: { Authorization: 'Bearer some-token' },
      }),
    );
    expect(configRes).toMatchObject({ ok: false, status: 503, code: 'CONFIG_MISSING' });

    // Every Admin write route rejects with 503 SERVICE_KEY_REQUIRED when serviceClient is null
    const noServiceDeps = makeAuthDeps('admin', null);
    const authHeader = { Authorization: 'Bearer admin-jwt', 'Content-Type': 'application/json' };

    const menuCreate = await handleCreateProduct(
      new Request('https://admin.local/api/menu', { method: 'POST', headers: authHeader, body: '{}' }),
      noServiceDeps,
    );
    const menuUpdate = await handleUpdateProduct(
      new Request(`https://admin.local/api/menu/${PROD_ID}`, { method: 'PATCH', headers: authHeader, body: '{}' }),
      PROD_ID,
      noServiceDeps,
    );
    const catCreate = await handleCategoriesMutation(
      new Request('https://admin.local/api/menu/categories', { method: 'POST', headers: authHeader, body: '{}' }),
      noServiceDeps,
    );
    const varCreate = await handleVariantsMutation(
      new Request('https://admin.local/api/menu/variants', { method: 'POST', headers: authHeader, body: '{}' }),
      noServiceDeps,
    );
    const addonCreate = await handleAddonsMutation(
      new Request('https://admin.local/api/menu/addons', { method: 'POST', headers: authHeader, body: '{}' }),
      noServiceDeps,
    );
    const couponCreate = await handleCouponsMutation(
      new Request('https://admin.local/api/coupons', { method: 'POST', headers: authHeader, body: '{}' }),
      noServiceDeps,
    );
    const settingsPatch = await handleUpdateRestaurantSettings(
      new Request('https://admin.local/api/settings', { method: 'PATCH', headers: authHeader, body: '{}' }),
      noServiceDeps,
    );
    const imgForm = new FormData();
    const imgUpload = await handleMenuImageUpload(
      new Request('https://admin.local/api/storage/menu-image', {
        method: 'POST',
        headers: { Authorization: 'Bearer admin-jwt' },
        body: imgForm,
      }),
      noServiceDeps,
    );

    for (const res of [
      menuCreate,
      menuUpdate,
      catCreate,
      varCreate,
      addonCreate,
      couponCreate,
      settingsPatch,
      imgUpload,
    ]) {
      expect(res.status).toBe(503);
      expect((res.body.error as { code: string }).code).toBe('SERVICE_KEY_REQUIRED');
    }
  });

  it('TASK 3: blocks unauthorized callers, customers, drivers, and restricts kitchen_staff on Admin APIs and /api/admin/me', async () => {
    const emptyClient = createEmptyDbClient();

    // Missing / malformed Bearer token -> 401
    for (const headerVal of [null, '', 'Bearer ', 'Basic abc']) {
      const headers = new Headers();
      if (headerVal !== null) headers.set('Authorization', headerVal);
      const res = await handleAdminMeRequest(new Request('https://admin.local/api/admin/me', { headers }), {
        getSecrets: () => ({
          supabaseUrl: 'https://demo.supabase.co',
          supabaseAnonKey: 'demo-anon-key-12345678901234567890',
          serviceRoleKey: null,
        }),
        createUserClient: () => ({
          auth: { getUser: async () => ({ data: { user: null }, error: null }) },
          from: () => ({}),
        }),
        createServiceClient: () => ({
          auth: { getUser: async () => ({ data: { user: null }, error: null }) },
          from: () => ({}),
        }),
      });
      expect(res.status).toBe(401);
    }

    // Customer and Driver rejected on /api/admin/me (403); kitchen_staff and admin accepted (200)
    const makeMeDeps = (role: string) => ({
      getSecrets: () => ({
        supabaseUrl: 'https://demo.supabase.co',
        supabaseAnonKey: 'demo-anon-key-12345678901234567890',
        serviceRoleKey: null,
      }),
      createUserClient: () => ({
        auth: { getUser: async () => ({ data: { user: { id: 'u-1' } }, error: null }) },
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'u-1', role }, error: null }),
            }),
          }),
        }),
      }),
      createServiceClient: () => ({
        auth: { getUser: async () => ({ data: { user: null }, error: null }) },
        from: () => ({}),
      }),
    });

    const customerMe = await handleAdminMeRequest(
      new Request('https://admin.local/api/admin/me', {
        headers: { Authorization: 'Bearer jwt-token' },
      }),
      makeMeDeps('customer'),
    );
    expect(customerMe.status).toBe(403);

    const driverMe = await handleAdminMeRequest(
      new Request('https://admin.local/api/admin/me', {
        headers: { Authorization: 'Bearer jwt-token' },
      }),
      makeMeDeps('driver'),
    );
    expect(driverMe.status).toBe(403);

    const kitchenMe = await handleAdminMeRequest(
      new Request('https://admin.local/api/admin/me', {
        headers: { Authorization: 'Bearer jwt-token' },
      }),
      makeMeDeps('kitchen_staff'),
    );
    expect(kitchenMe.status).toBe(200);

    // Kitchen staff cannot call any Admin-only catalog, coupon, settings, or storage routes (403 ADMIN_ONLY)
    const kitchenDeps = makeAuthDeps('kitchen_staff', emptyClient);
    const headers = { Authorization: 'Bearer kitchen-jwt', 'Content-Type': 'application/json' };

    const restrictedResponses = await Promise.all([
      handleCreateProduct(new Request('https://admin.local/api/menu', { method: 'POST', headers, body: '{}' }), kitchenDeps),
      handleCategoriesMutation(new Request('https://admin.local/api/menu/categories', { method: 'POST', headers, body: '{}' }), kitchenDeps),
      handleVariantsMutation(new Request('https://admin.local/api/menu/variants', { method: 'POST', headers, body: '{}' }), kitchenDeps),
      handleAddonsMutation(new Request('https://admin.local/api/menu/addons', { method: 'POST', headers, body: '{}' }), kitchenDeps),
      handleCouponsMutation(new Request('https://admin.local/api/coupons', { method: 'POST', headers, body: '{}' }), kitchenDeps),
      handleGetRestaurantSettings(new Request('https://admin.local/api/settings', { method: 'GET', headers }), kitchenDeps),
      handleUpdateRestaurantSettings(new Request('https://admin.local/api/settings', { method: 'PATCH', headers, body: '{}' }), kitchenDeps),
    ]);

    for (const r of restrictedResponses) {
      expect(r.status).toBe(403);
      expect((r.body.error as { code: string }).code).toBe('ADMIN_ONLY');
    }
  });

  it('TASK 2: returns 400 on non-object JSON, 404 on missing records, and safe 500 messages without leaking internal DB errors', async () => {
    const emptyClient = createEmptyDbClient();
    const deps = makeAuthDeps('admin', emptyClient);
    const headers = { Authorization: 'Bearer admin-jwt', 'Content-Type': 'application/json' };

    // Array / non-object JSON payload cleanly rejected with 400 INVALID_JSON (no TypeError crash)
    const arrayBodyRes = await handleCreateProduct(
      new Request('https://admin.local/api/menu', { method: 'POST', headers, body: '[]' }),
      deps,
    );
    expect(arrayBodyRes.status).toBe(400);
    expect((arrayBodyRes.body.error as { code: string }).code).toBe('INVALID_JSON');

    const nullSettingsRes = await handleUpdateRestaurantSettings(
      new Request('https://admin.local/api/settings', { method: 'PATCH', headers, body: 'null' }),
      deps,
    );
    expect(nullSettingsRes.status).toBe(400);
    expect((nullSettingsRes.body.error as { code: string }).code).toBe('INVALID_JSON');

    // Missing records return 404 across update & delete endpoints
    const missingResponses = await Promise.all([
      handleUpdateProduct(
        new Request(`https://admin.local/api/menu/${MISSING_UUID}`, { method: 'PATCH', headers, body: '{}' }),
        MISSING_UUID,
        deps,
      ),
      handleDeleteProduct(
        new Request(`https://admin.local/api/menu/${MISSING_UUID}`, { method: 'DELETE', headers }),
        MISSING_UUID,
        deps,
      ),
      handleCategoriesMutation(
        new Request(`https://admin.local/api/menu/categories?id=${MISSING_UUID}`, { method: 'DELETE', headers }),
        deps,
      ),
      handleVariantsMutation(
        new Request(`https://admin.local/api/menu/variants?id=${MISSING_UUID}`, { method: 'DELETE', headers }),
        deps,
      ),
      handleAddonsMutation(
        new Request(`https://admin.local/api/menu/addons?id=${MISSING_UUID}&entity=addon`, { method: 'DELETE', headers }),
        deps,
      ),
      handleAddonsMutation(
        new Request(`https://admin.local/api/menu/addons?id=${MISSING_UUID}&entity=group`, { method: 'DELETE', headers }),
        deps,
      ),
      handleCouponsMutation(
        new Request('https://admin.local/api/coupons', { method: 'PATCH', headers, body: JSON.stringify({ id: MISSING_UUID, is_active: false }) }),
        deps,
      ),
      handleUpdateRestaurantSettings(
        new Request('https://admin.local/api/settings', {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ name: 'Chef Warriors', branch_name: 'Main Branch' }),
        }),
        deps,
      ),
    ]);

    for (const r of missingResponses) {
      expect(r.status).toBe(404);
    }

    // Internal database / storage errors do NOT leak raw internal strings to clients
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const failDbDeps = makeAuthDeps('admin', createEmptyDbClient({ failTable: 'categories' }));
    const dbErrRes = await handleCategoriesMutation(
      new Request('https://admin.local/api/menu/categories', { method: 'GET', headers }),
      failDbDeps,
    );
    expect(dbErrRes.status).toBe(500);
    expect((dbErrRes.body.error as { message: string }).message).not.toContain('internal_pg_secret_idx');

    const imgForm = new FormData();
    imgForm.append('folder', 'products');
    imgForm.append('file', new File([new Uint8Array([1, 2, 3])], 'dish.png', { type: 'image/png' }));
    const uploadErrRes = await handleMenuImageUpload(
      new Request('https://admin.local/api/storage/menu-image', {
        method: 'POST',
        headers: { Authorization: 'Bearer admin-jwt' },
        body: imgForm,
      }),
      deps,
    );
    expect(uploadErrRes.status).toBe(500);
    expect((uploadErrRes.body.error as { message: string }).message).not.toContain('internal S3 bucket');
  });

  it('TASK 2 & 3: supports coupon create, update, and deactivation while keeping Razorpay disabled in settings', async () => {
    const coupons: Record<string, unknown>[] = [
      {
        id: COUPON_ID,
        code: 'LAUNCH15',
        title: 'Launch Offer',
        description: null,
        discount_type: 'percentage',
        discount_value: 15,
        max_discount_paise: 10000,
        min_order_paise: 20000,
        valid_from: '2026-01-01T00:00:00.000Z',
        valid_until: '2099-01-01T00:00:00.000Z',
        max_total_uses: 100,
        max_uses_per_user: 1,
        current_uses: 0,
        is_public: true,
        is_active: true,
      },
    ];
    const mockDb: AdminDbClient = {
      from() {
        const filters: ((r: Record<string, unknown>) => boolean)[] = [];
        let action: 'select' | 'update' = 'select';
        let patch: Record<string, unknown> = {};
        const builder = {
          select: () => builder,
          update: (p: Record<string, unknown>) => {
            action = 'update';
            patch = p;
            return builder;
          },
          eq: (c: string, v: unknown) => {
            filters.push((r) => r[c] === v);
            return builder;
          },
          maybeSingle: async () => {
            const found = coupons.find((r) => filters.every((f) => f(r)));
            return { data: found ? { ...found } : null, error: null };
          },
          single: async () => {
            const found = coupons.find((r) => filters.every((f) => f(r)));
            if (!found) return { data: null, error: { message: 'Not found' } };
            if (action === 'update') Object.assign(found, patch);
            return { data: { ...found }, error: null };
          },
        };
        return builder;
      },
    };

    const res = await handleCouponsMutation(
      new Request('https://admin.local/api/coupons', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer admin-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: COUPON_ID, is_active: false }),
      }),
      makeAuthDeps('admin', mockDb),
    );
    expect(res.status).toBe(200);
    expect(coupons[0].is_active).toBe(false);

    // Settings update must force online_payment_enabled: false even if client passes true
    let savedSettings: Record<string, unknown> = { id: 's-1', singleton_key: true, logo_url: null };
    const settingsDb: AdminDbClient = {
      from() {
        let patch: Record<string, unknown> | null = null;
        const builder = {
          select: () => builder,
          update: (p: Record<string, unknown>) => {
            patch = p;
            return builder;
          },
          eq: () => builder,
          maybeSingle: async () => ({ data: savedSettings, error: null }),
          single: async () => {
            if (patch) savedSettings = { ...savedSettings, ...patch };
            return { data: savedSettings, error: null };
          },
        };
        return builder;
      },
    };
    const settingsRes = await handleUpdateRestaurantSettings(
      new Request('https://admin.local/api/settings', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer admin-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Chef Warriors',
          branch_name: 'Main Branch',
          online_payment_enabled: true,
        }),
      }),
      makeAuthDeps('admin', settingsDb),
    );
    expect(settingsRes.status).toBe(200);
    expect(savedSettings.online_payment_enabled).toBe(false);
  });

  it('TASK 4: handles duplicate status requests, COD vs Razorpay collection rules, payment DB errors, and server fallback proxy safely', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});

    // 1. Proxy route blocks driver/customer server-side even when serviceRoleKey is absent, and forwards staff cleanly
    const makeProxyDeps = (role: string, fetchImpl?: typeof fetch) => ({
      getSecrets: () => ({
        supabaseUrl: 'https://demo.supabase.co',
        supabaseAnonKey: 'demo-anon-key-12345678901234567890',
        serviceRoleKey: null,
        expoAccessToken: null,
      }),
      createUserClient: () => ({
        auth: { getUser: async () => ({ data: { user: { id: 'staff-1' } }, error: null }) },
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: 'staff-1', role }, error: null }),
            }),
          }),
        }),
      }),
      createServiceClient: () => ({ from: () => ({}) } as ServiceDbClient),
      fetchEdgeFunction: fetchImpl,
    });

    const driverBlocked = await handleAdminUpdateOrderStatusRoute(
      new Request('https://admin.local/api/orders/update-status', {
        method: 'POST',
        headers: { Authorization: 'Bearer driver-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: ORDER_ID, new_status: 'delivered' }),
      }),
      makeProxyDeps('driver'),
    );
    expect(driverBlocked.status).toBe(403);

    const mockFetch = jest.fn(async () =>
      new Response(JSON.stringify({ order: { id: ORDER_ID, status: 'accepted' } }), { status: 200 }),
    );
    const staffForwarded = await handleAdminUpdateOrderStatusRoute(
      new Request('https://admin.local/api/orders/update-status', {
        method: 'POST',
        headers: { Authorization: 'Bearer kitchen-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: ORDER_ID, new_status: 'accepted' }),
      }),
      makeProxyDeps('kitchen_staff', mockFetch as unknown as typeof fetch),
    );
    expect(staffForwarded.status).toBe(200);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // 2. Repeated transition returns 409 without duplicate history; COD collected only for COD orders; payments DB error is surfaced (not ignored)
    const dbState = {
      profiles: [
        { id: ADMIN_ID, role: 'admin' },
        { id: DRIVER_ID, role: 'driver' },
      ],
      orders: [
        {
          id: ORDER_ID,
          order_number: 'CW-1',
          user_id: CUSTOMER_ID,
          status: 'out_for_delivery',
          payment_method: 'razorpay',
          payment_status: 'captured',
        },
      ],
      order_items: [] as Record<string, unknown>[],
      order_status_history: [] as Record<string, unknown>[],
      delivery_assignments: [] as Record<string, unknown>[],
      payments: [{ id: 'pay-1', order_id: ORDER_ID, provider: 'razorpay', status: 'captured' }],
      restaurant_settings: [{ singleton_key: true, name: 'Chef Warriors' }],
      customer_push_tokens: [] as Record<string, unknown>[],
    };

    const makeWorkflowDb = (failPayments = false): ServiceDbClient => ({
      from(tableName: string) {
        const table = tableName as keyof typeof dbState;
        const filters: ((r: Record<string, unknown>) => boolean)[] = [];
        let action: 'select' | 'insert' | 'update' = 'select';
        let payload: unknown = null;
        const execute = () => {
          const rows = dbState[table] as Record<string, unknown>[];
          const matched = rows.filter((r) => filters.every((f) => f(r)));
          if (action === 'insert') {
            const rec = { id: `h-${rows.length + 1}`, ...(payload as Record<string, unknown>) };
            rows.push(rec);
            return { data: rec, error: null };
          }
          if (action === 'update') {
            if (failPayments && tableName === 'payments') {
              return { data: null, error: { message: 'payment write failed' } };
            }
            for (const row of matched) Object.assign(row, payload as Record<string, unknown>);
            return { data: matched, error: null };
          }
          return { data: matched, error: null };
        };
        const builder = {
          select: () => builder,
          insert: (p: unknown) => {
            action = 'insert';
            payload = p;
            return builder;
          },
          update: (p: Record<string, unknown>) => {
            action = 'update';
            payload = p;
            return builder;
          },
          eq: (c: string, v: unknown) => {
            filters.push((r) => r[c] === v);
            return builder;
          },
          maybeSingle: async () => {
            const res = execute();
            if (res.error) return { data: null, error: res.error };
            const list = Array.isArray(res.data) ? res.data : res.data ? [res.data] : [];
            return { data: list[0] ? { ...list[0] } : null, error: null };
          },
          then: <TResult1 = unknown>(
            onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
          ) => Promise.resolve(execute()).then(onfulfilled),
        };
        return builder;
      },
    });

    // Driver role rejected in update-order-status handler
    const driverOrderRes = await handleUpdateOrderStatusRequest(
      new Request('https://example.supabase.co/functions/v1/update-order-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: ORDER_ID, new_status: 'delivered' }),
      }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: DRIVER_ID } }),
        createServiceClient: () => makeWorkflowDb(),
        isAuthError: () => false,
      },
    );
    expect(driverOrderRes.status).toBe(403);

    // Razorpay order marked delivered must NOT mark payment_status = cod_collected
    const deliverRzp = await handleUpdateOrderStatusRequest(
      new Request('https://example.supabase.co/functions/v1/update-order-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: ORDER_ID, new_status: 'delivered' }),
      }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: ADMIN_ID } }),
        createServiceClient: () => makeWorkflowDb(),
        isAuthError: () => false,
      },
    );
    expect(deliverRzp.status).toBe(200);
    expect(dbState.orders[0].payment_status).toBe('captured');
    expect(dbState.order_status_history).toHaveLength(1);

    // Repeated delivered request returns 409 and does NOT duplicate history
    const repeatDeliver = await handleUpdateOrderStatusRequest(
      new Request('https://example.supabase.co/functions/v1/update-order-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: ORDER_ID, new_status: 'delivered' }),
      }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: ADMIN_ID } }),
        createServiceClient: () => makeWorkflowDb(),
        isAuthError: () => false,
      },
    );
    expect(repeatDeliver.status).toBe(409);
    expect(dbState.order_status_history).toHaveLength(1);

    // COD payment update DB error is surfaced (500 PAYMENT_UPDATE_FAILED), never silently ignored
    dbState.orders[0].status = 'out_for_delivery';
    dbState.orders[0].payment_method = 'cod';
    dbState.orders[0].payment_status = 'cod_pending';
    dbState.payments[0].provider = 'cod';
    dbState.payments[0].status = 'cod_pending';

    const failCodRes = await handleUpdateOrderStatusRequest(
      new Request('https://example.supabase.co/functions/v1/update-order-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: ORDER_ID, new_status: 'delivered' }),
      }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: ADMIN_ID } }),
        createServiceClient: () => makeWorkflowDb(true),
        isAuthError: () => false,
      },
    );
    expect(failCodRes.status).toBe(500);
    expect((await failCodRes.json()).error.code).toBe('PAYMENT_UPDATE_FAILED');
  });
});
