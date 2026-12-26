import { NextResponse } from 'next/server';

import { requireAdminUser } from '@/lib/requireAdminServer';
import {
  handleGetRestaurantSettings,
  handleUpdateRestaurantSettings,
} from '@/server/settingsHandlers';

export async function GET(req: Request) {
  const res = await handleGetRestaurantSettings(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}

export async function PATCH(req: Request) {
  const res = await handleUpdateRestaurantSettings(req, { requireAdmin: requireAdminUser });
  return NextResponse.json(res.body, { status: res.status });
}
