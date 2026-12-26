import { NextResponse } from 'next/server';

import { requireAdminUser } from '@/lib/requireAdminServer';
import { handleMenuImageUpload } from '@/server/storageHandlers';

export async function POST(req: Request) {
  const res = await handleMenuImageUpload(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}
