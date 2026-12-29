import { NextResponse } from 'next/server';

import { handleAdminDeliveryAssignRoute } from '@/server/deliveryHandlers';

export async function POST(req: Request) {
  const res = await handleAdminDeliveryAssignRoute(req);
  return NextResponse.json(res.body, { status: res.status });
}
