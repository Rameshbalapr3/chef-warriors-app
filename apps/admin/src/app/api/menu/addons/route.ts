import { NextResponse } from 'next/server';

import { requireAdminUser } from '@/lib/requireAdminServer';
import { handleAddonsMutation } from '@/server/catalogHandlers';

export async function POST(req: Request) {
  const res = await handleAddonsMutation(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}

export async function PATCH(req: Request) {
  const res = await handleAddonsMutation(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}

export async function DELETE(req: Request) {
  const res = await handleAddonsMutation(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}
