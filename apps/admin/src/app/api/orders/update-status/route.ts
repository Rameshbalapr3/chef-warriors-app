import { NextResponse } from 'next/server';

import { handleAdminUpdateOrderStatusRoute } from '@/server/orderStatusHandler';

export async function POST(req: Request) {
  const res = await handleAdminUpdateOrderStatusRoute(req);
  return NextResponse.json(res.body, { status: res.status });
}
