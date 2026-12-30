import { NextResponse } from 'next/server';

import { requireStaffUser } from '@/lib/requireAdminServer';
import { handleListKitchenStock, handleToggleKitchenStock } from '@/server/catalogHandlers';

export async function GET(req: Request) {
  const res = await handleListKitchenStock(req, { requireStaff: requireStaffUser });
  return NextResponse.json(res.body, { status: res.status });
}

export async function PATCH(req: Request) {
  const res = await handleToggleKitchenStock(req, { requireStaff: requireStaffUser });
  return NextResponse.json(res.body, { status: res.status });
}
