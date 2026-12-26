import { NextResponse } from 'next/server';

import { requireAdminUser } from '@/lib/requireAdminServer';
import { handleCreateProduct, handleListCatalog } from '@/server/catalogHandlers';

export async function GET(req: Request) {
  const res = await handleListCatalog(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}

export async function POST(req: Request) {
  const res = await handleCreateProduct(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}
