import { getSupabaseBrowserClient } from '@/lib/supabaseClient';
import type { AdminRestaurantSettings } from '@/lib/settingsValidation';

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const supabase = getSupabaseBrowserClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Admin session expired. Please sign in again.');
  }
  return { Authorization: `Bearer ${token}` };
}

export async function fetchAdminRestaurantSettings(): Promise<AdminRestaurantSettings> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/settings', { method: 'GET', headers });
  const payload = (await res.json().catch(() => ({}))) as {
    settings?: AdminRestaurantSettings;
    error?: { message?: string };
  };
  if (!res.ok || !payload.settings) {
    throw new Error(payload.error?.message || 'Unable to fetch restaurant settings.');
  }
  return payload.settings;
}

export async function saveAdminRestaurantSettings(
  settings: Partial<AdminRestaurantSettings>,
): Promise<AdminRestaurantSettings> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/settings', {
    method: 'PATCH',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(settings),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    settings?: AdminRestaurantSettings;
    error?: { message?: string };
  };
  if (!res.ok || !payload.settings) {
    throw new Error(payload.error?.message || 'Unable to save restaurant settings.');
  }
  return payload.settings;
}

export async function uploadRestaurantLogo(params: {
  file: File;
  previousUrl?: string | null;
}): Promise<{ url: string; path: string }> {
  const headers = await getAdminAuthHeaders();
  const formData = new FormData();
  formData.append('file', params.file);
  formData.append('folder', 'brand');
  if (params.previousUrl) {
    formData.append('previousUrl', params.previousUrl);
  }
  const res = await fetch('/api/storage/menu-image', {
    method: 'POST',
    headers,
    body: formData,
  });
  const payload = (await res.json().catch(() => ({}))) as {
    url?: string;
    path?: string;
    error?: { message?: string };
  };
  if (!res.ok || !payload.url || !payload.path) {
    throw new Error(payload.error?.message || 'Unable to upload restaurant logo.');
  }
  return { url: payload.url, path: payload.path };
}
