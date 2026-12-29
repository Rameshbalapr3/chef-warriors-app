import { NextResponse } from 'next/server';

import { handleAdminDeliveryHistoryRoute } from '@/server/deliveryHandlers';

export async function GET(req: Request) {
  const res = await handleAdminDeliveryHistoryRoute(req);
  return NextResponse.json(res.body, { status: res.status });
}
