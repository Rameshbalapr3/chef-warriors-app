import { NextResponse } from 'next/server';

import { requireAdminUser } from '@/lib/requireAdminServer';
import { handleVariantsMutation } from '@/server/catalogHandlers';

export async function POST(req: Request) {
  const res = await handleVariantsMutation(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}

export async function PATCH(req: Request) {
  const res = await handleVariantsMutation(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}

export async function DELETE(req: Request) {
  const res = await handleVariantsMutation(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}
