import { NextResponse } from 'next/server';

import { handleAdminDeliveryOverviewRoute } from '@/server/deliveryHandlers';

export async function GET(req: Request) {
  const res = await handleAdminDeliveryOverviewRoute(req);
  return NextResponse.json(res.body, { status: res.status });
}
