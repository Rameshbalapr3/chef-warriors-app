import crypto from 'node:crypto';

import {
  MENU_IMAGES_BUCKET,
  extractMenuImageStoragePath,
  validateMenuImageFile,
} from '@/lib/catalogValidation';
import type { AdminServerDeps, HandlerResult } from './catalogHandlers';

const EXT_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export async function handleMenuImageUpload(
  req: Request,
  deps: AdminServerDeps,
): Promise<HandlerResult> {
  const auth = await deps.requireAdmin(req);
  if (!auth.ok) {
    return { status: auth.status, body: { error: { code: auth.code, message: auth.message } } };
  }

  if (!auth.serviceClient || !auth.serviceClient.storage) {
    return {
      status: 503,
      body: {
        error: {
          code: 'SERVICE_KEY_REQUIRED',
          message: 'Server SUPABASE_SERVICE_ROLE_KEY is required for Storage uploads.',
        },
      },
    };
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return {
      status: 400,
      body: { error: { code: 'INVALID_FORM_DATA', message: 'Multipart form data is required.' } },
    };
  }

  const fileEntry = formData.get('file');
  if (!fileEntry || typeof fileEntry === 'string') {
    return {
      status: 400,
      body: { error: { code: 'MISSING_FILE', message: 'Image file is required.' } },
    };
  }

  const file = fileEntry as File;
  const check = validateMenuImageFile({ type: file.type, size: file.size });
  if (!check.ok) {
    return {
      status: 400,
      body: { error: { code: 'INVALID_IMAGE', message: check.message } },
    };
  }

  const rawFolder = formData.get('folder');
  const folder =
    rawFolder === 'categories'
      ? 'categories'
      : rawFolder === 'brand'
        ? 'brand'
        : 'products';
  const ext = EXT_BY_MIME[file.type] ?? 'jpg';
  const objectPath = `${folder}/${crypto.randomUUID()}.${ext}`;
  const buffer = new Uint8Array(await file.arrayBuffer());

  const bucket = auth.serviceClient.storage.from(MENU_IMAGES_BUCKET);
  const { error: uploadErr } = await bucket.upload(objectPath, buffer, {
    contentType: file.type,
    upsert: false,
  });

  if (uploadErr) {
    console.error('Menu image upload failed:', uploadErr);
    return {
      status: 500,
      body: {
        error: {
          code: 'UPLOAD_FAILED',
          message: 'Unable to upload image to Storage.',
        },
      },
    };
  }

  const { data: pub } = bucket.getPublicUrl(objectPath);

  const previousUrl = formData.get('previousUrl');
  const oldPath =
    typeof previousUrl === 'string' ? extractMenuImageStoragePath(previousUrl) : null;
  if (oldPath && oldPath !== objectPath) {
    await bucket.remove([oldPath]).catch(() => {});
  }

  return {
    status: 201,
    body: {
      url: pub.publicUrl,
      path: objectPath,
      removedPreviousPath: oldPath,
    },
  };
}
