import {
  MENU_IMAGES_BUCKET,
  UUID_REGEX,
  extractMenuImageStoragePath,
  validateAddonGroupInput,
  validateAddonInput,
  validateCategoryInput,
  validateCouponInput,
  validateProductInput,
  validateVariantInput,
} from '@/lib/catalogValidation';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AdminDbClient = { from: (table: string) => any; storage?: any };

export interface AdminServerDeps {
  requireAdmin: (req: Request) => Promise<
    | {
        ok: true;
        userId: string;
        role: 'admin';
        serviceClient: AdminDbClient | null;
        userClient: AdminDbClient;
      }
    | { ok: false; status: number; code: string; message: string }
  >;
}

export interface StaffServerDeps {
  requireStaff: (req: Request) => Promise<
    | {
        ok: true;
        userId: string;
        role: 'admin' | 'kitchen_staff';
        serviceClient: AdminDbClient | null;
        userClient: AdminDbClient;
      }
    | { ok: false; status: number; code: string; message: string }
  >;
}

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

function errRes(code: string, message: string, status = 400): HandlerResult {
  return { status, body: { error: { code, message } } };
}

async function parseJsonObject(
  req: Request,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; res: HandlerResult }> {
  try {
    const raw = (await req.json()) as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, res: errRes('INVALID_JSON', 'Request body must be a JSON object.', 400) };
    }
    return { ok: true, data: raw as Record<string, unknown> };
  } catch {
    return { ok: false, res: errRes('INVALID_JSON', 'Request body must be valid JSON.', 400) };
  }
}

function getDbErrorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('code' in error)) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
}

function ensureServiceDb(auth: {
  serviceClient: AdminDbClient | null;
}): AdminDbClient | HandlerResult {
  if (!auth.serviceClient) {
    return errRes(
      'SERVICE_KEY_REQUIRED',
      'Server-side SUPABASE_SERVICE_ROLE_KEY is required for catalog writes.',
      503,
    );
  }
  return auth.serviceClient;
}

async function removeStorageUrlsBestEffort(
  db: AdminDbClient,
  urls: Array<string | null | undefined>,
): Promise<string[]> {
  const paths = Array.from(
    new Set(
      urls
        .map((url) => extractMenuImageStoragePath(url))
        .filter((p): p is string => Boolean(p)),
    ),
  );
  if (paths.length === 0 || !db.storage) return [];
  try {
    await db.storage.from(MENU_IMAGES_BUCKET).remove(paths);
    return paths;
  } catch {
    return [];
  }
}

// ============================================================================
// Products & Full Catalog Reads
// ============================================================================

export async function handleListCatalog(
  req: Request,
  deps: AdminServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) return errRes(auth.code, auth.message, auth.status);

  const db = auth.serviceClient ?? auth.userClient;
  const [catRes, prodRes] = await Promise.all([
    db.from('categories').select('*').order('sort_order', { ascending: true }),
    db
      .from('products')
      .select(
        `
        *,
        product_variants(*),
        product_addon_groups(*, addons(*))
      `,
      )
      .order('sort_order', { ascending: true }),
  ]);

  if (catRes.error) {
    console.error('Categories load failed:', catRes.error);
    return errRes('CATALOG_LOAD_FAILED', 'Unable to load menu categories.', 500);
  }
  if (prodRes.error) {
    console.error('Products load failed:', prodRes.error);
    return errRes('CATALOG_LOAD_FAILED', 'Unable to load menu products.', 500);
  }

  return {
    status: 200,
    body: {
      categories: catRes.data ?? [],
      products: prodRes.data ?? [],
    },
  };
}

export async function handleCreateProduct(
  req: Request,
  deps: AdminServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) return errRes(auth.code, auth.message, auth.status);

  const dbOrErr = ensureServiceDb(auth);
  if ('status' in dbOrErr) return dbOrErr;
  const db = dbOrErr;

  const parsedJson = await parseJsonObject(req);
  if (!parsedJson.ok) return parsedJson.res;
  const body = parsedJson.data;

  const parsed = validateProductInput(body);
  if (!parsed.ok) return errRes('VALIDATION_ERROR', parsed.message, 400);

  const { data: cat, error: catErr } = await db
    .from('categories')
    .select('id')
    .eq('id', parsed.data.category_id)
    .maybeSingle();
  if (catErr) {
    console.error('Category lookup error during product create:', catErr);
    return errRes('CATALOG_LOOKUP_FAILED', 'Unable to verify selected category.', 500);
  }
  if (!cat) {
    return errRes('CATEGORY_NOT_FOUND', 'Selected category does not exist.', 404);
  }

  const { data: created, error } = await db
    .from('products')
    .insert(parsed.data)
    .select(
      `
      *,
      product_variants(*),
      product_addon_groups(*, addons(*))
    `,
    )
    .single();

  if (error) {
    if (getDbErrorCode(error) === '23505') {
      return errRes('DUPLICATE_SLUG', 'A dish with this slug already exists.', 409);
    }
    console.error('Product create failed:', error);
    return errRes('PRODUCT_CREATE_FAILED', 'Unable to create product.', 500);
  }

  return { status: 201, body: { product: created } };
}

export async function handleUpdateProduct(
  req: Request,
  productId: string,
  deps: AdminServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) return errRes(auth.code, auth.message, auth.status);
  if (!UUID_REGEX.test(productId)) return errRes('INVALID_ID', 'Invalid product UUID.');

  const dbOrErr = ensureServiceDb(auth);
  if ('status' in dbOrErr) return dbOrErr;
  const db = dbOrErr;

  const parsedJson = await parseJsonObject(req);
  if (!parsedJson.ok) return parsedJson.res;
  const body = parsedJson.data;

  const { data: existing, error: findErr } = await db
    .from('products')
    .select('*')
    .eq('id', productId)
    .maybeSingle();
  if (findErr) {
    console.error('Product lookup failed:', findErr);
    return errRes('PRODUCT_LOOKUP_FAILED', 'Unable to verify product.', 500);
  }
  if (!existing) {
    return errRes('PRODUCT_NOT_FOUND', 'Product not found.', 404);
  }

  // Allow fast partial toggle (availability/active) OR full product validation
  const merged = {
    category_id: body.category_id ?? existing.category_id,
    name: body.name ?? existing.name,
    slug: body.slug ?? existing.slug,
    description: body.description !== undefined ? body.description : existing.description,
    images: body.images !== undefined ? body.images : existing.images,
    price_paise: body.price_paise !== undefined ? body.price_paise : existing.price_paise,
    offer_price_paise:
      body.offer_price_paise !== undefined ? body.offer_price_paise : existing.offer_price_paise,
    dietary_label:
      body.dietary_label !== undefined ? body.dietary_label : existing.dietary_label,
    is_featured: body.is_featured !== undefined ? body.is_featured : existing.is_featured,
    is_available: body.is_available !== undefined ? body.is_available : existing.is_available,
    is_active: body.is_active !== undefined ? body.is_active : existing.is_active,
    prep_time_minutes:
      body.prep_time_minutes !== undefined ? body.prep_time_minutes : existing.prep_time_minutes,
    sort_order: body.sort_order !== undefined ? body.sort_order : existing.sort_order,
  };

  const parsed = validateProductInput(merged);
  if (!parsed.ok) return errRes('VALIDATION_ERROR', parsed.message, 400);

  if (parsed.data.category_id !== existing.category_id) {
    const { data: cat, error: catErr } = await db
      .from('categories')
      .select('id')
      .eq('id', parsed.data.category_id)
      .maybeSingle();
    if (catErr) {
      console.error('Category lookup error during product update:', catErr);
      return errRes('CATALOG_LOOKUP_FAILED', 'Unable to verify selected category.', 500);
    }
    if (!cat) {
      return errRes('CATEGORY_NOT_FOUND', 'Selected category does not exist.', 404);
    }
  }

  const { data: updated, error: updateErr } = await db
    .from('products')
    .update(parsed.data)
    .eq('id', productId)
    .select(
      `
      *,
      product_variants(*),
      product_addon_groups(*, addons(*))
    `,
    )
    .single();

  if (updateErr) {
    if (getDbErrorCode(updateErr) === '23505') {
      return errRes('DUPLICATE_SLUG', 'Another dish with this slug already exists.', 409);
    }
    console.error('Product update failed:', updateErr);
    return errRes('PRODUCT_UPDATE_FAILED', 'Unable to update product.', 500);
  }

  // Clean up replaced/removed product images in Storage so no orphans remain
  const oldImages = Array.isArray(existing.images) ? (existing.images as string[]) : [];
  const nextImagesSet = new Set(parsed.data.images);
  const removedUrls = oldImages.filter((url) => !nextImagesSet.has(url));
  const removedStoragePaths = await removeStorageUrlsBestEffort(db, removedUrls);

  return { status: 200, body: { product: updated, removedStoragePaths } };
}

export async function handleDeleteProduct(
  req: Request,
  productId: string,
  deps: AdminServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) return errRes(auth.code, auth.message, auth.status);
  if (!UUID_REGEX.test(productId)) return errRes('INVALID_ID', 'Invalid product UUID.');

  const dbOrErr = ensureServiceDb(auth);
  if ('status' in dbOrErr) return dbOrErr;
  const db = dbOrErr;

  const { data: existing, error: findErr } = await db
    .from('products')
    .select('id, images')
    .eq('id', productId)
    .maybeSingle();
  if (findErr) {
    console.error('Product lookup failed on delete:', findErr);
    return errRes('PRODUCT_LOOKUP_FAILED', 'Unable to verify product.', 500);
  }
  if (!existing) {
    return errRes('PRODUCT_NOT_FOUND', 'Product not found.', 404);
  }

  const { error } = await db.from('products').delete().eq('id', productId);
  if (error) {
    console.error('Product delete failed:', error);
    return errRes('PRODUCT_DELETE_FAILED', 'Unable to delete product.', 500);
  }

  const oldImages = Array.isArray(existing.images) ? (existing.images as string[]) : [];
  const removedStoragePaths = await removeStorageUrlsBestEffort(db, oldImages);

  return { status: 200, body: { deleted: true, id: productId, removedStoragePaths } };
}

// ============================================================================
// Category CRUD
// ============================================================================

export async function handleCategoriesMutation(
  req: Request,
  deps: AdminServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) return errRes(auth.code, auth.message, auth.status);

  const db = auth.serviceClient ?? auth.userClient;

  if (req.method === 'GET') {
    const { data, error } = await db
      .from('categories')
      .select('*')
      .order('sort_order', { ascending: true });
    if (error) {
      console.error('Categories list failed:', error);
      return errRes('CATEGORY_LOAD_FAILED', 'Unable to load categories.', 500);
    }
    return { status: 200, body: { categories: data ?? [] } };
  }

  const dbOrErr = ensureServiceDb(auth);
  if ('status' in dbOrErr) return dbOrErr;
  const writeDb = dbOrErr;

  if (req.method === 'DELETE') {
    const url = new URL(req.url);
    const id = url.searchParams.get('id') ?? '';
    if (!UUID_REGEX.test(id)) return errRes('INVALID_ID', 'Valid category UUID is required.');

    const { data: dependentProducts, error: depErr } = await writeDb
      .from('products')
      .select('id')
      .eq('category_id', id);
    if (depErr) {
      console.error('Category dependency check failed:', depErr);
      return errRes('CATEGORY_CHECK_FAILED', 'Unable to check category usage.', 500);
    }

    if (Array.isArray(dependentProducts) && dependentProducts.length > 0) {
      return errRes(
        'CATEGORY_IN_USE',
        `Cannot delete category while ${dependentProducts.length} product(s) still belong to it. Deactivate the category or reassign its products first.`,
        409,
      );
    }

    const { data: existingCat, error: findErr } = await writeDb
      .from('categories')
      .select('id, image_url')
      .eq('id', id)
      .maybeSingle();
    if (findErr) {
      console.error('Category lookup failed on delete:', findErr);
      return errRes('CATEGORY_LOOKUP_FAILED', 'Unable to verify category.', 500);
    }
    if (!existingCat) return errRes('CATEGORY_NOT_FOUND', 'Category not found.', 404);

    const { error } = await writeDb.from('categories').delete().eq('id', id);
    if (error) {
      console.error('Category delete failed:', error);
      return errRes('CATEGORY_DELETE_FAILED', 'Unable to delete category.', 500);
    }

    await removeStorageUrlsBestEffort(writeDb, [existingCat.image_url]);
    return { status: 200, body: { deleted: true, id } };
  }

  if (req.method !== 'POST' && req.method !== 'PATCH') {
    return errRes('METHOD_NOT_ALLOWED', 'Unsupported HTTP method.', 405);
  }

  const parsedJson = await parseJsonObject(req);
  if (!parsedJson.ok) return parsedJson.res;
  const body = parsedJson.data;

  if (req.method === 'POST') {
    const parsed = validateCategoryInput(body);
    if (!parsed.ok) return errRes('VALIDATION_ERROR', parsed.message, 400);
    const { data, error } = await writeDb
      .from('categories')
      .insert(parsed.data)
      .select('*')
      .single();
    if (error) {
      if (getDbErrorCode(error) === '23505') {
        return errRes('DUPLICATE_SLUG', 'A category with this slug already exists.', 409);
      }
      console.error('Category create failed:', error);
      return errRes('CATEGORY_CREATE_FAILED', 'Unable to create category.', 500);
    }
    return { status: 201, body: { category: data } };
  }

  if (req.method === 'PATCH') {
    const id = typeof body.id === 'string' ? body.id : '';
    if (!UUID_REGEX.test(id)) return errRes('INVALID_ID', 'Valid category UUID is required.');

    const { data: existing, error: findErr } = await writeDb
      .from('categories')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (findErr) {
      console.error('Category lookup failed on update:', findErr);
      return errRes('CATEGORY_LOOKUP_FAILED', 'Unable to verify category.', 500);
    }
    if (!existing) return errRes('CATEGORY_NOT_FOUND', 'Category not found.', 404);

    const parsed = validateCategoryInput({
      name: body.name ?? existing.name,
      slug: body.slug ?? existing.slug,
      description: body.description !== undefined ? body.description : existing.description,
      image_url: body.image_url !== undefined ? body.image_url : existing.image_url,
      sort_order: body.sort_order !== undefined ? body.sort_order : existing.sort_order,
      is_active: body.is_active !== undefined ? body.is_active : existing.is_active,
    });
    if (!parsed.ok) return errRes('VALIDATION_ERROR', parsed.message, 400);

    const { data, error } = await writeDb
      .from('categories')
      .update(parsed.data)
      .eq('id', id)
      .select('*')
      .single();
    if (error) {
      if (getDbErrorCode(error) === '23505') {
        return errRes('DUPLICATE_SLUG', 'Another category with this slug already exists.', 409);
      }
      console.error('Category update failed:', error);
      return errRes('CATEGORY_UPDATE_FAILED', 'Unable to update category.', 500);
    }

    if (existing.image_url && existing.image_url !== parsed.data.image_url) {
      await removeStorageUrlsBestEffort(writeDb, [existing.image_url]);
    }
    return { status: 200, body: { category: data } };
  }

  return errRes('METHOD_NOT_ALLOWED', 'Unsupported HTTP method.', 405);
}

// ============================================================================
// Variants CRUD
// ============================================================================

export async function handleVariantsMutation(
  req: Request,
  deps: AdminServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) return errRes(auth.code, auth.message, auth.status);

  const dbOrErr = ensureServiceDb(auth);
  if ('status' in dbOrErr) return dbOrErr;
  const db = dbOrErr;

  if (req.method === 'DELETE') {
    const url = new URL(req.url);
    const id = url.searchParams.get('id') ?? '';
    if (!UUID_REGEX.test(id)) return errRes('INVALID_ID', 'Valid variant UUID is required.');

    const { data: existing, error: findErr } = await db
      .from('product_variants')
      .select('id')
      .eq('id', id)
      .maybeSingle();
    if (findErr) {
      console.error('Variant lookup failed on delete:', findErr);
      return errRes('VARIANT_LOOKUP_FAILED', 'Unable to verify variant.', 500);
    }
    if (!existing) return errRes('VARIANT_NOT_FOUND', 'Variant not found.', 404);

    const { error } = await db.from('product_variants').delete().eq('id', id);
    if (error) {
      console.error('Variant delete failed:', error);
      return errRes('VARIANT_DELETE_FAILED', 'Unable to delete variant.', 500);
    }
    return { status: 200, body: { deleted: true, id } };
  }

  if (req.method !== 'POST' && req.method !== 'PATCH') {
    return errRes('METHOD_NOT_ALLOWED', 'Unsupported HTTP method.', 405);
  }

  const parsedJson = await parseJsonObject(req);
  if (!parsedJson.ok) return parsedJson.res;
  const body = parsedJson.data;

  if (req.method === 'POST') {
    const parsed = validateVariantInput(body);
    if (!parsed.ok) return errRes('VALIDATION_ERROR', parsed.message, 400);

    const { data: prod, error: prodErr } = await db
      .from('products')
      .select('id')
      .eq('id', parsed.data.product_id)
      .maybeSingle();
    if (prodErr) {
      console.error('Product lookup failed during variant create:', prodErr);
      return errRes('PRODUCT_LOOKUP_FAILED', 'Unable to verify parent product.', 500);
    }
    if (!prod) return errRes('PRODUCT_NOT_FOUND', 'Parent product does not exist.', 404);

    if (parsed.data.is_default) {
      const { error: resetErr } = await db
        .from('product_variants')
        .update({ is_default: false })
        .eq('product_id', parsed.data.product_id);
      if (resetErr) {
        console.error('Variant default reset failed:', resetErr);
        return errRes('VARIANT_CREATE_FAILED', 'Unable to update default variant.', 500);
      }
    }

    const { data, error } = await db
      .from('product_variants')
      .insert(parsed.data)
      .select('*')
      .single();
    if (error) {
      console.error('Variant create failed:', error);
      return errRes('VARIANT_CREATE_FAILED', 'Unable to create variant.', 500);
    }
    return { status: 201, body: { variant: data } };
  }

  if (req.method === 'PATCH') {
    const id = typeof body.id === 'string' ? body.id : '';
    if (!UUID_REGEX.test(id)) return errRes('INVALID_ID', 'Valid variant UUID is required.');

    const { data: existing, error: findErr } = await db
      .from('product_variants')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (findErr) {
      console.error('Variant lookup failed on update:', findErr);
      return errRes('VARIANT_LOOKUP_FAILED', 'Unable to verify variant.', 500);
    }
    if (!existing) return errRes('VARIANT_NOT_FOUND', 'Variant not found.', 404);

    const parsed = validateVariantInput({
      product_id: existing.product_id,
      name: body.name ?? existing.name,
      price_paise: body.price_paise !== undefined ? body.price_paise : existing.price_paise,
      price_delta_paise:
        body.price_delta_paise !== undefined ? body.price_delta_paise : existing.price_delta_paise,
      is_default: body.is_default !== undefined ? body.is_default : existing.is_default,
      is_active: body.is_active !== undefined ? body.is_active : existing.is_active,
      sort_order: body.sort_order !== undefined ? body.sort_order : existing.sort_order,
    });
    if (!parsed.ok) return errRes('VALIDATION_ERROR', parsed.message, 400);

    if (parsed.data.is_default) {
      const { error: resetErr } = await db
        .from('product_variants')
        .update({ is_default: false })
        .eq('product_id', existing.product_id);
      if (resetErr) {
        console.error('Variant default reset failed:', resetErr);
        return errRes('VARIANT_UPDATE_FAILED', 'Unable to update default variant.', 500);
      }
    }

    const { data, error } = await db
      .from('product_variants')
      .update(parsed.data)
      .eq('id', id)
      .select('*')
      .single();
    if (error) {
      console.error('Variant update failed:', error);
      return errRes('VARIANT_UPDATE_FAILED', 'Unable to update variant.', 500);
    }
    return { status: 200, body: { variant: data } };
  }

  return errRes('METHOD_NOT_ALLOWED', 'Unsupported HTTP method.', 405);
}

// ============================================================================
// Add-On Groups & Add-Ons CRUD
// ============================================================================

export async function handleAddonsMutation(
  req: Request,
  deps: AdminServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) return errRes(auth.code, auth.message, auth.status);

  const dbOrErr = ensureServiceDb(auth);
  if ('status' in dbOrErr) return dbOrErr;
  const db = dbOrErr;

  if (req.method === 'DELETE') {
    const url = new URL(req.url);
    const id = url.searchParams.get('id') ?? '';
    const entity = url.searchParams.get('entity') === 'group' ? 'group' : 'addon';
    if (!UUID_REGEX.test(id)) return errRes('INVALID_ID', 'Valid UUID is required.');

    const table = entity === 'group' ? 'product_addon_groups' : 'addons';
    const { data: existing, error: findErr } = await db
      .from(table)
      .select('id')
      .eq('id', id)
      .maybeSingle();
    if (findErr) {
      console.error('Addon/group lookup failed on delete:', findErr);
      return errRes('ADDON_LOOKUP_FAILED', 'Unable to verify record.', 500);
    }
    if (!existing) {
      return errRes(
        entity === 'group' ? 'GROUP_NOT_FOUND' : 'ADDON_NOT_FOUND',
        entity === 'group' ? 'Add-on group not found.' : 'Add-on not found.',
        404,
      );
    }

    const { error } = await db.from(table).delete().eq('id', id);
    if (error) {
      console.error('Addon/group delete failed:', error);
      return errRes('ADDON_DELETE_FAILED', 'Unable to delete record.', 500);
    }
    return { status: 200, body: { deleted: true, id, entity } };
  }

  if (req.method !== 'POST' && req.method !== 'PATCH') {
    return errRes('METHOD_NOT_ALLOWED', 'Unsupported HTTP method.', 405);
  }

  const parsedJson = await parseJsonObject(req);
  if (!parsedJson.ok) return parsedJson.res;
  const body = parsedJson.data;

  const entity = body.entity === 'group' ? 'group' : 'addon';

  if (entity === 'group') {
    if (req.method === 'POST') {
      const parsed = validateAddonGroupInput(body);
      if (!parsed.ok) return errRes('VALIDATION_ERROR', parsed.message, 400);

      const { data: prod, error: prodErr } = await db
        .from('products')
        .select('id')
        .eq('id', parsed.data.product_id)
        .maybeSingle();
      if (prodErr) {
        console.error('Product lookup failed during addon group create:', prodErr);
        return errRes('PRODUCT_LOOKUP_FAILED', 'Unable to verify parent product.', 500);
      }
      if (!prod) return errRes('PRODUCT_NOT_FOUND', 'Parent product does not exist.', 404);

      const { data, error } = await db
        .from('product_addon_groups')
        .insert(parsed.data)
        .select('*, addons(*)')
        .single();
      if (error) {
        console.error('Addon group create failed:', error);
        return errRes('ADDON_GROUP_CREATE_FAILED', 'Unable to create add-on group.', 500);
      }
      return { status: 201, body: { group: data } };
    }

    if (req.method === 'PATCH') {
      const id = typeof body.id === 'string' ? body.id : '';
      if (!UUID_REGEX.test(id)) return errRes('INVALID_ID', 'Valid group UUID is required.');
      const { data: existing, error: findErr } = await db
        .from('product_addon_groups')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (findErr) {
        console.error('Addon group lookup failed:', findErr);
        return errRes('ADDON_GROUP_LOOKUP_FAILED', 'Unable to verify add-on group.', 500);
      }
      if (!existing) return errRes('GROUP_NOT_FOUND', 'Add-on group not found.', 404);

      const parsed = validateAddonGroupInput({
        product_id: existing.product_id,
        name: body.name ?? existing.name,
        description: body.description !== undefined ? body.description : existing.description,
        min_select: body.min_select !== undefined ? body.min_select : existing.min_select,
        max_select: body.max_select !== undefined ? body.max_select : existing.max_select,
        is_required: body.is_required !== undefined ? body.is_required : existing.is_required,
        is_active: body.is_active !== undefined ? body.is_active : existing.is_active,
        sort_order: body.sort_order !== undefined ? body.sort_order : existing.sort_order,
      });
      if (!parsed.ok) return errRes('VALIDATION_ERROR', parsed.message, 400);

      const { data, error } = await db
        .from('product_addon_groups')
        .update(parsed.data)
        .eq('id', id)
        .select('*, addons(*)')
        .single();
      if (error) {
        console.error('Addon group update failed:', error);
        return errRes('ADDON_GROUP_UPDATE_FAILED', 'Unable to update add-on group.', 500);
      }
      return { status: 200, body: { group: data } };
    }
  } else {
    if (req.method === 'POST') {
      const parsed = validateAddonInput(body);
      if (!parsed.ok) return errRes('VALIDATION_ERROR', parsed.message, 400);

      const { data: grp, error: grpErr } = await db
        .from('product_addon_groups')
        .select('id')
        .eq('id', parsed.data.addon_group_id)
        .maybeSingle();
      if (grpErr) {
        console.error('Addon group lookup failed during addon create:', grpErr);
        return errRes('ADDON_GROUP_LOOKUP_FAILED', 'Unable to verify add-on group.', 500);
      }
      if (!grp) return errRes('GROUP_NOT_FOUND', 'Parent add-on group does not exist.', 404);

      const { data, error } = await db
        .from('addons')
        .insert(parsed.data)
        .select('*')
        .single();
      if (error) {
        console.error('Addon create failed:', error);
        return errRes('ADDON_CREATE_FAILED', 'Unable to create add-on.', 500);
      }
      return { status: 201, body: { addon: data } };
    }

    if (req.method === 'PATCH') {
      const id = typeof body.id === 'string' ? body.id : '';
      if (!UUID_REGEX.test(id)) return errRes('INVALID_ID', 'Valid add-on UUID is required.');
      const { data: existing, error: findErr } = await db
        .from('addons')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (findErr) {
        console.error('Addon lookup failed:', findErr);
        return errRes('ADDON_LOOKUP_FAILED', 'Unable to verify add-on.', 500);
      }
      if (!existing) return errRes('ADDON_NOT_FOUND', 'Add-on not found.', 404);

      const parsed = validateAddonInput({
        addon_group_id: body.addon_group_id ?? existing.addon_group_id,
        name: body.name ?? existing.name,
        price_paise: body.price_paise !== undefined ? body.price_paise : existing.price_paise,
        dietary_label:
          body.dietary_label !== undefined ? body.dietary_label : existing.dietary_label,
        is_available: body.is_available !== undefined ? body.is_available : existing.is_available,
        is_active: body.is_active !== undefined ? body.is_active : existing.is_active,
        sort_order: body.sort_order !== undefined ? body.sort_order : existing.sort_order,
      });
      if (!parsed.ok) return errRes('VALIDATION_ERROR', parsed.message, 400);

      if (parsed.data.addon_group_id !== existing.addon_group_id) {
        const { data: grp, error: grpErr } = await db
          .from('product_addon_groups')
          .select('id')
          .eq('id', parsed.data.addon_group_id)
          .maybeSingle();
        if (grpErr) {
          console.error('Addon group lookup failed during addon update:', grpErr);
          return errRes('ADDON_GROUP_LOOKUP_FAILED', 'Unable to verify add-on group.', 500);
        }
        if (!grp) return errRes('GROUP_NOT_FOUND', 'Parent add-on group does not exist.', 404);
      }

      const { data, error } = await db
        .from('addons')
        .update(parsed.data)
        .eq('id', id)
        .select('*')
        .single();
      if (error) {
        console.error('Addon update failed:', error);
        return errRes('ADDON_UPDATE_FAILED', 'Unable to update add-on.', 500);
      }
      return { status: 200, body: { addon: data } };
    }
  }

  return errRes('METHOD_NOT_ALLOWED', 'Unsupported HTTP method.', 405);
}

// ============================================================================
// Coupons CRUD
// ============================================================================

export async function handleCouponsMutation(
  req: Request,
  deps: AdminServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) return errRes(auth.code, auth.message, auth.status);

  const readDb = auth.serviceClient ?? auth.userClient;

  if (req.method === 'GET') {
    const { data, error } = await readDb
      .from('coupons')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      console.error('Coupons load failed:', error);
      return errRes('COUPONS_LOAD_FAILED', 'Unable to load coupons.', 500);
    }
    return { status: 200, body: { coupons: data ?? [] } };
  }

  if (req.method !== 'POST' && req.method !== 'PATCH' && req.method !== 'DELETE') {
    return errRes('METHOD_NOT_ALLOWED', 'Unsupported HTTP method.', 405);
  }

  const dbOrErr = ensureServiceDb(auth);
  if ('status' in dbOrErr) return dbOrErr;
  const db = dbOrErr;

  if (req.method === 'DELETE') {
    const url = new URL(req.url);
    const id = url.searchParams.get('id') ?? '';
    if (!UUID_REGEX.test(id)) return errRes('INVALID_ID', 'Valid coupon UUID is required.');

    const { data: existing, error: findErr } = await db
      .from('coupons')
      .select('id, current_uses')
      .eq('id', id)
      .maybeSingle();
    if (findErr) {
      console.error('Coupon lookup failed on delete:', findErr);
      return errRes('COUPON_LOOKUP_FAILED', 'Unable to verify coupon.', 500);
    }
    if (!existing) return errRes('COUPON_NOT_FOUND', 'Coupon not found.', 404);
    if (Number(existing.current_uses ?? 0) > 0) {
      return errRes(
        'COUPON_IN_USE',
        'Cannot delete a coupon that has already been redeemed. Disable it instead.',
        409,
      );
    }

    const { error } = await db.from('coupons').delete().eq('id', id);
    if (error) {
      console.error('Coupon delete failed:', error);
      return errRes('COUPON_DELETE_FAILED', 'Unable to delete coupon.', 500);
    }
    return { status: 200, body: { deleted: true, id } };
  }

  const parsedJson = await parseJsonObject(req);
  if (!parsedJson.ok) return parsedJson.res;
  const body = parsedJson.data;

  if (req.method === 'POST') {
    const parsed = validateCouponInput(body);
    if (!parsed.ok) return errRes('VALIDATION_ERROR', parsed.message, 400);
    const { data, error } = await db
      .from('coupons')
      .insert(parsed.data)
      .select('*')
      .single();
    if (error) {
      const isDup = getDbErrorCode(error) === '23505';
      if (!isDup) console.error('Coupon create failed:', error);
      return errRes(
        isDup ? 'DUPLICATE_COUPON' : 'COUPON_CREATE_FAILED',
        isDup ? 'A coupon with this code already exists.' : 'Unable to create coupon.',
        isDup ? 409 : 500,
      );
    }
    return { status: 201, body: { coupon: data } };
  }

  if (req.method === 'PATCH') {
    const id = typeof body.id === 'string' ? body.id : '';
    if (!UUID_REGEX.test(id)) return errRes('INVALID_ID', 'Valid coupon UUID is required.');
    const { data: existing, error: findErr } = await db
      .from('coupons')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (findErr) {
      console.error('Coupon lookup failed:', findErr);
      return errRes('COUPON_LOOKUP_FAILED', 'Unable to verify coupon.', 500);
    }
    if (!existing) return errRes('COUPON_NOT_FOUND', 'Coupon not found.', 404);

    const parsed = validateCouponInput({
      code: body.code ?? existing.code,
      title: body.title ?? existing.title,
      description: body.description !== undefined ? body.description : existing.description,
      discount_type: body.discount_type ?? existing.discount_type,
      discount_value: body.discount_value !== undefined ? body.discount_value : existing.discount_value,
      max_discount_paise:
        body.max_discount_paise !== undefined
          ? body.max_discount_paise
          : existing.max_discount_paise,
      min_order_paise:
        body.min_order_paise !== undefined ? body.min_order_paise : existing.min_order_paise,
      valid_from: body.valid_from ?? existing.valid_from,
      valid_until: body.valid_until ?? existing.valid_until,
      max_total_uses:
        body.max_total_uses !== undefined ? body.max_total_uses : existing.max_total_uses,
      max_uses_per_user:
        body.max_uses_per_user !== undefined
          ? body.max_uses_per_user
          : existing.max_uses_per_user,
      is_public: body.is_public !== undefined ? body.is_public : existing.is_public,
      is_active: body.is_active !== undefined ? body.is_active : existing.is_active,
    });
    if (!parsed.ok) return errRes('VALIDATION_ERROR', parsed.message, 400);

    const { data, error } = await db
      .from('coupons')
      .update(parsed.data)
      .eq('id', id)
      .select('*')
      .single();
    if (error) {
      const isDup = getDbErrorCode(error) === '23505';
      if (!isDup) console.error('Coupon update failed:', error);
      return errRes(
        isDup ? 'DUPLICATE_COUPON' : 'COUPON_UPDATE_FAILED',
        isDup ? 'Another coupon with this code already exists.' : 'Unable to update coupon.',
        isDup ? 409 : 500,
      );
    }
    return { status: 200, body: { coupon: data } };
  }

  return errRes('METHOD_NOT_ALLOWED', 'Unsupported HTTP method.', 405);
}

// ============================================================================
// Scoped Kitchen Stock Availability (Admin + Kitchen Staff)
// ============================================================================

export async function handleListKitchenStock(
  req: Request,
  deps: StaffServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireStaff(req);
  if (!auth.ok) return errRes(auth.code, auth.message, auth.status);

  const db = auth.serviceClient ?? auth.userClient;
  const [catRes, prodRes] = await Promise.all([
    db.from('categories').select('id, name, sort_order').order('sort_order', { ascending: true }),
    db
      .from('products')
      .select('id, name, category_id, dietary_label, is_available, price_paise, sort_order')
      .order('sort_order', { ascending: true }),
  ]);

  if (catRes.error || prodRes.error) {
    return errRes('STOCK_LOAD_FAILED', 'Unable to load kitchen dish availability.', 500);
  }

  return {
    status: 200,
    body: {
      categories: catRes.data ?? [],
      products: prodRes.data ?? [],
    },
  };
}

export async function handleToggleKitchenStock(
  req: Request,
  deps: StaffServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireStaff(req);
  if (!auth.ok) return errRes(auth.code, auth.message, auth.status);

  const dbOrErr = ensureServiceDb(auth);
  if ('status' in dbOrErr) return dbOrErr;
  const db = dbOrErr;

  const parsedJson = await parseJsonObject(req);
  if (!parsedJson.ok) return parsedJson.res;
  const body = parsedJson.data;

  const id = typeof body.id === 'string' ? body.id : '';
  if (!UUID_REGEX.test(id)) {
    return errRes('INVALID_ID', 'Valid product UUID is required.');
  }
  if (typeof body.is_available !== 'boolean') {
    return errRes('VALIDATION_ERROR', 'is_available must be a boolean.');
  }

  const { data: updated, error } = await db
    .from('products')
    .update({ is_available: body.is_available })
    .eq('id', id)
    .select('id, name, category_id, dietary_label, is_available, price_paise, sort_order')
    .maybeSingle();

  if (error) {
    return errRes('STOCK_UPDATE_FAILED', 'Unable to update dish availability.', 500);
  }
  if (!updated) {
    return errRes('PRODUCT_NOT_FOUND', 'Dish was not found.', 404);
  }

  return { status: 200, body: { product: updated } };
}
