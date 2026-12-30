/**
 * @jest-environment node
 */

import {
  extractMenuImageStoragePath,
  parseRupeesToPaise,
  validateCouponInput,
  validateMenuImageFile,
} from '@/lib/catalogValidation';
import {
  handleAddonsMutation,
  handleCategoriesMutation,
  handleCouponsMutation,
  handleCreateProduct,
  handleDeleteProduct,
  handleListKitchenStock,
  handleToggleKitchenStock,
  handleUpdateProduct,
  handleVariantsMutation,
  type AdminDbClient,
  type AdminServerDeps,
  type StaffServerDeps,
} from '@/server/catalogHandlers';
import { handleListCustomers } from '@/server/customerHandlers';
import { handleMenuImageUpload } from '@/server/storageHandlers';

const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CAT_ID = '11111111-1111-4111-8111-111111111111';
const PROD_ID = '22222222-2222-4222-8222-222222222222';
const STORAGE_URL_1 =
  'https://example.supabase.co/storage/v1/object/public/menu-images/products/old-dish.png';
const STORAGE_URL_2 =
  'https://example.supabase.co/storage/v1/object/public/menu-images/products/new-dish.png';

interface MockCatalogDb {
  categories: Record<string, unknown>[];
  products: Record<string, unknown>[];
  product_variants: Record<string, unknown>[];
  product_addon_groups: Record<string, unknown>[];
  addons: Record<string, unknown>[];
  coupons: Record<string, unknown>[];
}

function createCatalogMock(db: MockCatalogDb) {
  let seq = 1;
  const removedPaths: string[] = [];
  const uploadedPaths: string[] = [];

  const client: AdminDbClient = {
    from(tableName: string) {
      const table = tableName as keyof MockCatalogDb;
      const filters: ((r: Record<string, unknown>) => boolean)[] = [];
      let action: 'select' | 'insert' | 'update' | 'delete' = 'select';
      let payload: unknown = null;

      const execute = () => {
        const rows = db[table] ?? [];
        const matched = rows.filter((r) => filters.every((f) => f(r)));

        if (action === 'insert') {
          const item = {
            id: (payload as Record<string, unknown>).id ?? `44444444-4444-4444-8444-00000000000${seq++}`,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...(payload as Record<string, unknown>),
          };
          rows.push(item);
          return { data: [item], error: null };
        }
        if (action === 'update') {
          for (const row of matched) {
            Object.assign(row, payload as Record<string, unknown>);
          }
          return { data: matched, error: null };
        }
        if (action === 'delete') {
          db[table] = rows.filter((r) => !filters.every((f) => f(r)));
          return { data: matched, error: null };
        }
        return { data: matched, error: null };
      };

      const builder = {
        select() {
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
        delete() {
          action = 'delete';
          return builder;
        },
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return builder;
        },
        order() {
          return builder;
        },
        async maybeSingle() {
          const res = execute();
          return { data: res.data[0] ? { ...res.data[0] } : null, error: null };
        },
        async single() {
          const res = execute();
          return { data: res.data[0] ? { ...res.data[0] } : null, error: null };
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
          upload: async (path: string) => {
            uploadedPaths.push(path);
            return { error: null };
          },
          getPublicUrl: (path: string) => ({
            data: {
              publicUrl: `https://example.supabase.co/storage/v1/object/public/menu-images/${path}`,
            },
          }),
          remove: async (paths: string[]) => {
            removedPaths.push(...paths);
            return { error: null };
          },
        };
      },
    },
  };

  return { client, removedPaths, uploadedPaths };
}

function makeDeps(dbClient: AdminDbClient, allowed = true): AdminServerDeps {
  return {
    requireAdmin: async () =>
      allowed
        ? {
            ok: true,
            userId: ADMIN_ID,
            role: 'admin',
            serviceClient: dbClient,
            userClient: dbClient,
          }
        : {
            ok: false,
            status: 403,
            code: 'ADMIN_ONLY',
            message: 'Only restaurant administrators can manage menu items, images, or coupons.',
          },
  };
}

function jsonReq(url: string, method: string, body?: unknown) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe('Admin Menu, Variants, Add-ons, Storage & Coupon Server Handlers', () => {
  it('blocks unauthorized users and kitchen_staff with 403 ADMIN_ONLY', async () => {
    const { client } = createCatalogMock({
      categories: [],
      products: [],
      product_variants: [],
      product_addon_groups: [],
      addons: [],
      coupons: [],
    });

    const denied = await handleCreateProduct(
      jsonReq('https://admin.local/api/menu', 'POST', { name: 'Test' }),
      makeDeps(client, false),
    );
    expect(denied.status).toBe(403);
    expect((denied.body.error as { code: string }).code).toBe('ADMIN_ONLY');
  });

  it('creates, edits (cleaning up replaced image), toggles availability, and deletes products cleanly', async () => {
    const db: MockCatalogDb = {
      categories: [{ id: CAT_ID, name: 'Bowls', slug: 'bowls', sort_order: 0, is_active: true }],
      products: [],
      product_variants: [],
      product_addon_groups: [],
      addons: [],
      coupons: [],
    };
    const { client, removedPaths } = createCatalogMock(db);
    const deps = makeDeps(client, true);

    const createRes = await handleCreateProduct(
      jsonReq('https://admin.local/api/menu', 'POST', {
        category_id: CAT_ID,
        name: 'Herb Paneer Bowl',
        price_paise: 24900,
        dietary_label: 'veg',
        images: [STORAGE_URL_1],
        is_available: true,
        is_active: true,
      }),
      deps,
    );
    expect(createRes.status).toBe(201);
    expect(db.products).toHaveLength(1);
    const createdProductId = String((createRes.body.product as { id: string }).id);

    // Quick availability toggle
    const availRes = await handleUpdateProduct(
      jsonReq(`https://admin.local/api/menu/${createdProductId}`, 'PATCH', { is_available: false }),
      createdProductId,
      deps,
    );
    expect(availRes.status).toBe(200);
    expect(db.products[0].is_available).toBe(false);

    // Replace image -> old object removed from Storage
    const editRes = await handleUpdateProduct(
      jsonReq(`https://admin.local/api/menu/${createdProductId}`, 'PATCH', {
        name: 'Smoked Paneer Bowl',
        images: [STORAGE_URL_2],
      }),
      createdProductId,
      deps,
    );
    expect(editRes.status).toBe(200);
    expect(removedPaths).toContain('products/old-dish.png');

    // Delete product -> remaining image removed from Storage
    const deleteRes = await handleDeleteProduct(
      jsonReq(`https://admin.local/api/menu/${createdProductId}`, 'DELETE'),
      createdProductId,
      deps,
    );
    expect(deleteRes.status).toBe(200);
    expect(db.products).toHaveLength(0);
    expect(removedPaths).toContain('products/new-dish.png');
  });

  it('prevents deleting a category with dependent products and supports category CRUD', async () => {
    const db: MockCatalogDb = {
      categories: [{ id: CAT_ID, name: 'Bowls', slug: 'bowls', sort_order: 1, is_active: true }],
      products: [{ id: PROD_ID, category_id: CAT_ID, name: 'Bowl 1' }],
      product_variants: [],
      product_addon_groups: [],
      addons: [],
      coupons: [],
    };
    const { client } = createCatalogMock(db);
    const deps = makeDeps(client, true);

    const blockedDelete = await handleCategoriesMutation(
      jsonReq(`https://admin.local/api/menu/categories?id=${CAT_ID}`, 'DELETE'),
      deps,
    );
    expect(blockedDelete.status).toBe(409);
    expect((blockedDelete.body.error as { code: string }).code).toBe('CATEGORY_IN_USE');

    // Reassign/remove dependent product then delete succeeds
    db.products = [];
    const okDelete = await handleCategoriesMutation(
      jsonReq(`https://admin.local/api/menu/categories?id=${CAT_ID}`, 'DELETE'),
      deps,
    );
    expect(okDelete.status).toBe(200);
    expect(db.categories).toHaveLength(0);
  });

  it('manages product variants and add-on groups/add-ons with min/max validation', async () => {
    const db: MockCatalogDb = {
      categories: [],
      products: [{ id: PROD_ID, name: 'Bowl' }],
      product_variants: [],
      product_addon_groups: [],
      addons: [],
      coupons: [],
    };
    const { client } = createCatalogMock(db);
    const deps = makeDeps(client, true);

    const varRes = await handleVariantsMutation(
      jsonReq('https://admin.local/api/menu/variants', 'POST', {
        product_id: PROD_ID,
        name: 'Large',
        price_paise: 34900,
        is_default: true,
      }),
      deps,
    );
    expect(varRes.status).toBe(201);
    expect(db.product_variants).toHaveLength(1);

    const invalidGroupRes = await handleAddonsMutation(
      jsonReq('https://admin.local/api/menu/addons', 'POST', {
        entity: 'group',
        product_id: PROD_ID,
        name: 'Toppings',
        min_select: 3,
        max_select: 2,
      }),
      deps,
    );
    expect(invalidGroupRes.status).toBe(400);

    const validGroupRes = await handleAddonsMutation(
      jsonReq('https://admin.local/api/menu/addons', 'POST', {
        entity: 'group',
        product_id: PROD_ID,
        name: 'Toppings',
        min_select: 0,
        max_select: 2,
      }),
      deps,
    );
    expect(validGroupRes.status).toBe(201);
    const createdGroupId = String((validGroupRes.body.group as { id: string }).id);

    const addonRes = await handleAddonsMutation(
      jsonReq('https://admin.local/api/menu/addons', 'POST', {
        entity: 'addon',
        addon_group_id: createdGroupId,
        name: 'Garlic Dip',
        price_paise: 2500,
      }),
      deps,
    );
    expect(addonRes.status).toBe(201);
    expect(db.addons).toHaveLength(1);
  });

  it('validates image file type, size, Storage upload, and coupon rules', async () => {
    expect(parseRupeesToPaise('249.50')).toBe(24950);
    expect(parseRupeesToPaise('-5')).toBeNull();
    expect(extractMenuImageStoragePath(STORAGE_URL_1)).toBe('products/old-dish.png');

    expect(validateMenuImageFile({ type: 'image/svg+xml', size: 1024 }).ok).toBe(false);
    expect(validateMenuImageFile({ type: 'image/png', size: 6 * 1024 * 1024 }).ok).toBe(false);
    expect(validateMenuImageFile({ type: 'image/webp', size: 500_000 }).ok).toBe(true);

    const usedCouponId = '55555555-5555-4555-8555-555555555555';
    const { client, removedPaths, uploadedPaths } = createCatalogMock({
      categories: [],
      products: [],
      product_variants: [],
      product_addon_groups: [],
      addons: [],
      coupons: [{ id: usedCouponId, code: 'USED10', current_uses: 3 }],
    });
    const deps = makeDeps(client, true);

    const formData = new FormData();
    formData.append('folder', 'products');
    formData.append('previousUrl', STORAGE_URL_1);
    formData.append('file', new File([new Uint8Array([1, 2, 3, 4])], 'dish.png', { type: 'image/png' }));

    const uploadRes = await handleMenuImageUpload(
      new Request('https://admin.local/api/storage/menu-image', { method: 'POST', body: formData }),
      deps,
    );
    expect(uploadRes.status).toBe(201);
    expect(uploadedPaths).toHaveLength(1);
    expect(removedPaths).toContain('products/old-dish.png');

    // Invalid >100% coupon rejected
    const badCoupon = validateCouponInput({
      code: 'BAD150',
      title: 'Invalid',
      discount_type: 'percentage',
      discount_value: 150,
      min_order_paise: 0,
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_until: '2026-12-31T23:59:59.000Z',
    });
    expect(badCoupon.ok).toBe(false);

    const couponCreate = await handleCouponsMutation(
      jsonReq('https://admin.local/api/coupons', 'POST', {
        code: 'CHEF20',
        title: '20% Off Orders',
        discount_type: 'percentage',
        discount_value: 20,
        max_discount_paise: 10000,
        min_order_paise: 25000,
        valid_from: '2026-01-01T00:00:00.000Z',
        valid_until: '2099-12-31T23:59:59.000Z',
      }),
      deps,
    );
    expect(couponCreate.status).toBe(201);
    const createdId = String((couponCreate.body.coupon as { id: string }).id);

    // Unused coupon deletes cleanly
    const couponDelete = await handleCouponsMutation(
      new Request(`https://admin.local/api/coupons?id=${createdId}`, { method: 'DELETE' }),
      deps,
    );
    expect(couponDelete.status).toBe(200);

    // Used coupon is blocked with 409 COUPON_IN_USE
    const blockedDelete = await handleCouponsMutation(
      new Request(`https://admin.local/api/coupons?id=${usedCouponId}`, { method: 'DELETE' }),
      deps,
    );
    expect(blockedDelete.status).toBe(409);
    expect((blockedDelete.body.error as { code: string }).code).toBe('COUPON_IN_USE');
  });

  it('lists aggregated customers for admin and blocks kitchen_staff', async () => {
    const kitchenDeps: AdminServerDeps = {
      requireAdmin: async () => ({
        ok: false,
        status: 403,
        code: 'ADMIN_ONLY',
        message: 'Only restaurant administrators can manage menu items, images, or coupons.',
      }),
    };
    const denied = await handleListCustomers(
      new Request('https://admin.local/api/customers', { method: 'GET' }),
      kitchenDeps,
    );
    expect(denied.status).toBe(403);

    const mockDb: AdminDbClient = {
      from(table: string) {
        const rows =
          table === 'profiles'
            ? [
                {
                  id: 'cust-1',
                  full_name: 'Aarav',
                  phone: '+919900000001',
                  email: 'aarav@example.com',
                  created_at: '2026-12-01T00:00:00.000Z',
                },
              ]
            : [
                {
                  id: 'ord-1',
                  user_id: 'cust-1',
                  order_number: 'CW-1',
                  status: 'delivered',
                  total_paise: 30000,
                  placed_at: '2026-12-29T10:00:00.000Z',
                  created_at: '2026-12-29T10:00:00.000Z',
                },
                {
                  id: 'ord-2',
                  user_id: 'cust-1',
                  order_number: 'CW-2',
                  status: 'cancelled',
                  total_paise: 20000,
                  placed_at: '2026-12-28T10:00:00.000Z',
                  created_at: '2026-12-28T10:00:00.000Z',
                },
              ];
        const chain = {
          select: () => chain,
          eq: () => chain,
          order: () => chain,
          limit: async () => ({ data: rows, error: null }),
        };
        return chain;
      },
    };
    const adminDeps: AdminServerDeps = {
      requireAdmin: async () => ({
        ok: true,
        userId: ADMIN_ID,
        role: 'admin',
        serviceClient: mockDb,
        userClient: mockDb,
      }),
    };
    const res = await handleListCustomers(
      new Request('https://admin.local/api/customers', { method: 'GET' }),
      adminDeps,
    );
    expect(res.status).toBe(200);
    const list = res.body.customers as Array<{ order_count: number; total_spent_paise: number }>;
    expect(list).toHaveLength(1);
    expect(list[0].order_count).toBe(2);
    expect(list[0].total_spent_paise).toBe(30000);
  });

  it('allows kitchen_staff to list and toggle dish stock availability while rejecting non-staff', async () => {
    const db: MockCatalogDb = {
      categories: [{ id: CAT_ID, name: 'Bowls', sort_order: 1 }],
      products: [
        {
          id: PROD_ID,
          name: 'Paneer Bowl',
          category_id: CAT_ID,
          dietary_label: 'veg',
          is_available: true,
          price_paise: 24900,
          sort_order: 1,
        },
      ],
      product_variants: [],
      product_addon_groups: [],
      addons: [],
      coupons: [],
    };
    const { client } = createCatalogMock(db);

    const deniedDeps: StaffServerDeps = {
      requireStaff: async () => ({
        ok: false,
        status: 403,
        code: 'FORBIDDEN',
        message: 'Only authorized restaurant or kitchen staff can update stock availability.',
      }),
    };
    const deniedRes = await handleToggleKitchenStock(
      jsonReq('https://admin.local/api/menu/stock', 'PATCH', {
        id: PROD_ID,
        is_available: false,
      }),
      deniedDeps,
    );
    expect(deniedRes.status).toBe(403);

    const kitchenStaffDeps: StaffServerDeps = {
      requireStaff: async () => ({
        ok: true,
        userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        role: 'kitchen_staff',
        serviceClient: client,
        userClient: client,
      }),
    };

    const listRes = await handleListKitchenStock(
      new Request('https://admin.local/api/menu/stock', { method: 'GET' }),
      kitchenStaffDeps,
    );
    expect(listRes.status).toBe(200);
    expect((listRes.body.products as unknown[])).toHaveLength(1);

    const invalidPayload = await handleToggleKitchenStock(
      jsonReq('https://admin.local/api/menu/stock', 'PATCH', {
        id: PROD_ID,
        is_available: 'sold_out',
      }),
      kitchenStaffDeps,
    );
    expect(invalidPayload.status).toBe(400);

    const toggleRes = await handleToggleKitchenStock(
      jsonReq('https://admin.local/api/menu/stock', 'PATCH', {
        id: PROD_ID,
        is_available: false,
      }),
      kitchenStaffDeps,
    );
    expect(toggleRes.status).toBe(200);
    expect((toggleRes.body.product as { is_available: boolean }).is_available).toBe(false);
    expect(db.products[0].is_available).toBe(false);
  });
});
