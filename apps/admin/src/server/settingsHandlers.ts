import { MENU_IMAGES_BUCKET, extractMenuImageStoragePath } from '@/lib/catalogValidation';
import { validateRestaurantSettingsUpdate } from '@/lib/settingsValidation';
import type { AdminServerDeps, HandlerResult } from './catalogHandlers';

function errRes(code: string, message: string, status = 400): HandlerResult {
  return { status, body: { error: { code, message } } };
}

export async function handleGetRestaurantSettings(
  req: Request,
  deps: AdminServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) return errRes(auth.code, auth.message, auth.status);

  const db = auth.serviceClient ?? auth.userClient;
  const { data, error } = await db
    .from('restaurant_settings')
    .select('*')
    .eq('singleton_key', true)
    .maybeSingle();

  if (error) {
    console.error('Restaurant settings load failed:', error);
    return errRes('SETTINGS_LOAD_FAILED', 'Unable to load restaurant settings.', 500);
  }
  if (!data) {
    return errRes('SETTINGS_NOT_FOUND', 'Restaurant settings row was not found.', 404);
  }

  return { status: 200, body: { settings: data } };
}

export async function handleUpdateRestaurantSettings(
  req: Request,
  deps: AdminServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) return errRes(auth.code, auth.message, auth.status);

  if (!auth.serviceClient) {
    return errRes(
      'SERVICE_KEY_REQUIRED',
      'Server-side SUPABASE_SERVICE_ROLE_KEY is required to update restaurant settings.',
      503,
    );
  }

  let body: Record<string, unknown>;
  try {
    const raw = (await req.json()) as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return errRes('INVALID_JSON', 'Request body must be a JSON object.');
    }
    body = raw as Record<string, unknown>;
  } catch {
    return errRes('INVALID_JSON', 'Request body must be valid JSON.');
  }

  const parsed = validateRestaurantSettingsUpdate(body);
  if (!parsed.ok) {
    return errRes('VALIDATION_ERROR', parsed.message, 400);
  }

  const db = auth.serviceClient;
  const { data: existing, error: findErr } = await db
    .from('restaurant_settings')
    .select('id, logo_url')
    .eq('singleton_key', true)
    .maybeSingle();

  if (findErr) {
    console.error('Restaurant settings lookup failed:', findErr);
    return errRes('SETTINGS_LOOKUP_FAILED', 'Unable to verify restaurant settings.', 500);
  }

  if (!existing) {
    return errRes('SETTINGS_NOT_FOUND', 'Restaurant settings row does not exist.', 404);
  }

  const { data: updated, error: updateErr } = await db
    .from('restaurant_settings')
    .update(parsed.data)
    .eq('singleton_key', true)
    .select('*')
    .single();

  if (updateErr) {
    console.error('Restaurant settings update failed:', updateErr);
    return errRes(
      'SETTINGS_UPDATE_FAILED',
      'Unable to save restaurant settings.',
      500,
    );
  }

  // Clean up replaced logo image from Storage
  if (existing.logo_url && existing.logo_url !== parsed.data.logo_url && db.storage) {
    const oldPath = extractMenuImageStoragePath(existing.logo_url);
    if (oldPath) {
      await db.storage.from(MENU_IMAGES_BUCKET).remove([oldPath]).catch(() => {});
    }
  }

  return { status: 200, body: { settings: updated } };
}
