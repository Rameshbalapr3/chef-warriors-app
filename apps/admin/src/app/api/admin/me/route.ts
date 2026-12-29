import { NextResponse } from 'next/server';

import { handleAdminMeRequest } from '@/server/adminAuthHandler';

export async function GET(req: Request) {
  const res = await handleAdminMeRequest(req);
  return NextResponse.json(res.body, { status: res.status });
}
