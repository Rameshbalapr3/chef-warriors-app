import { NextResponse } from 'next/server';

import { handleAdminDeliveryStaffRoute } from '@/server/deliveryHandlers';

export async function POST(req: Request) {
  const res = await handleAdminDeliveryStaffRoute(req);
  return NextResponse.json(res.body, { status: res.status });
}
