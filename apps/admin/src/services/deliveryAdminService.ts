import { getSupabaseBrowserClient } from '@/lib/supabaseClient';
import type {
  DeliveryAssignmentHistoryEntry,
  DeliveryAssignmentRecord,
  DeliveryDashboardOverview,
  DeliveryStatusHistoryEntry,
  DriverLocationPing,
} from '@/types/admin';

async function getAccessToken(): Promise<string> {
  const supabase = getSupabaseBrowserClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error('Your staff session has expired. Please sign in again.');
  }
  return token;
}

export async function fetchAdminDeliveryOverview(): Promise<DeliveryDashboardOverview> {
  const token = await getAccessToken();
  const res = await fetch('/api/deliveries/overview', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  const payload = (await res.json().catch(() => ({}))) as {
    overview?: DeliveryDashboardOverview;
    error?: { message?: string };
  };
  if (!res.ok || !payload.overview) {
    throw new Error(payload.error?.message || 'Unable to load delivery overview.');
  }
  return payload.overview;
}

export async function assignOrReassignDelivery(params: {
  orderId: string;
  driverId: string;
  notes?: string | null;
}): Promise<{ assignment: DeliveryAssignmentRecord; action: string }> {
  const token = await getAccessToken();
  const res = await fetch('/api/deliveries/assign', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'assign',
      order_id: params.orderId,
      driver_id: params.driverId,
      notes: params.notes ?? null,
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    assignment?: DeliveryAssignmentRecord;
    action?: string;
    error?: { message?: string };
  };
  if (!res.ok || !payload.assignment) {
    throw new Error(payload.error?.message || 'Unable to assign delivery partner.');
  }
  return {
    assignment: payload.assignment,
    action: payload.action ?? 'assigned',
  };
}

export async function cancelDeliveryAssignment(params: {
  orderId: string;
  reason: string;
}): Promise<DeliveryAssignmentRecord> {
  const token = await getAccessToken();
  const res = await fetch('/api/deliveries/assign', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'cancel',
      order_id: params.orderId,
      reason: params.reason,
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    assignment?: DeliveryAssignmentRecord;
    error?: { message?: string };
  };
  if (!res.ok || !payload.assignment) {
    throw new Error(payload.error?.message || 'Unable to cancel delivery assignment.');
  }
  return payload.assignment;
}

export async function updateDeliveryStaffStatus(params: {
  userId: string;
  isActive?: boolean;
  phone?: string | null;
  vehicleType?: string | null;
  vehicleNumber?: string | null;
}): Promise<void> {
  const token = await getAccessToken();
  const res = await fetch('/api/deliveries/staff', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'update_staff',
      user_id: params.userId,
      is_active: params.isActive,
      phone: params.phone,
      vehicle_type: params.vehicleType,
      vehicle_number: params.vehicleNumber,
    }),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(payload.error?.message || 'Unable to update delivery staff.');
  }
}

export async function fetchDeliveryHistory(orderId: string): Promise<{
  status_history: DeliveryStatusHistoryEntry[];
  assignment_history: DeliveryAssignmentHistoryEntry[];
  recent_locations: DriverLocationPing[];
}> {
  const token = await getAccessToken();
  const res = await fetch(`/api/deliveries/history?order_id=${encodeURIComponent(orderId)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  const payload = (await res.json().catch(() => ({}))) as {
    status_history?: DeliveryStatusHistoryEntry[];
    assignment_history?: DeliveryAssignmentHistoryEntry[];
    recent_locations?: DriverLocationPing[];
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(payload.error?.message || 'Unable to load delivery history.');
  }
  return {
    status_history: payload.status_history ?? [],
    assignment_history: payload.assignment_history ?? [],
    recent_locations: payload.recent_locations ?? [],
  };
}
