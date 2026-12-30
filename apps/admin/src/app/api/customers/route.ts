import { NextResponse } from 'next/server';

import { requireAdminUser } from '@/lib/requireAdminServer';
import { handleListCustomers } from '@/server/customerHandlers';

export async function GET(req: Request) {
  const res = await handleListCustomers(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}
