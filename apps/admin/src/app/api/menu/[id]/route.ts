import { NextResponse } from 'next/server';

import { requireAdminUser } from '@/lib/requireAdminServer';
import { handleDeleteProduct, handleUpdateProduct } from '@/server/catalogHandlers';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const res = await handleUpdateProduct(req, id, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const res = await handleDeleteProduct(req, id, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}
