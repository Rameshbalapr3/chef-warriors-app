import { NextResponse } from 'next/server';

import { requireAdminUser } from '@/lib/requireAdminServer';
import { handleCouponsMutation } from '@/server/catalogHandlers';

export async function GET(req: Request) {
  const res = await handleCouponsMutation(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}

export async function POST(req: Request) {
  const res = await handleCouponsMutation(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}

export async function PATCH(req: Request) {
  const res = await handleCouponsMutation(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}

export async function DELETE(req: Request) {
  const res = await handleCouponsMutation(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}
