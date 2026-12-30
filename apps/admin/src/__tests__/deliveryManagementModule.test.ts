/**
 * @jest-environment node
 */

import fs from 'node:fs';
import path from 'node:path';

import {
  buildDeliveryOverview,
  computeOrderDistanceAndEta,
} from '@/lib/deliveryWorkflow';
import {
  handleAdminDeliveryHistoryRoute,
  handleAdminDeliveryOverviewRoute,
  handleAdminDeliveryStaffRoute,
  type DeliveryServerDeps,
} from '@/server/deliveryHandlers';
import type { ServiceDbClient } from '../../../../supabase/functions/_shared/checkout.ts';
import {
  constantTimeEqual,
  hashDeliveryOtp,
  readDeliveryOtpSecretFromEnv,
} from '../../../../supabase/functions/_shared/deliveryWorkflow.ts';
import type { GenericExpoSendFn } from '../../../../supabase/functions/_shared/notifications.ts';
import { handleDeliveryStaffActionRequest } from '../../../../supabase/functions/delivery-staff-action/handler.ts';
import { handleGetDeliveryOtpRequest } from '../../../../supabase/functions/get-delivery-otp/handler.ts';
import { handleManageDeliveryAssignmentRequest } from '../../../../supabase/functions/manage-delivery-assignment/handler.ts';
import { handleUpdateDeliveryLocationRequest } from '../../../../supabase/functions/update-delivery-location/handler.ts';
import { handleUpdateOrderStatusRequest } from '../../../../supabase/functions/update-order-status/handler.ts';

const ADMIN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const KITCHEN_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CUSTOMER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OTHER_CUSTOMER_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const DRIVER_1_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const DRIVER_2_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const ORDER_1_ID = '11111111-1111-4111-8111-111111111111';
const ORDER_CANCELLED_ID = '22222222-2222-4222-8222-222222222222';
const OTP_SECRET = 'super-secret-delivery-otp-encryption-key-for-tests';

interface MockDeliveryDb {
  profiles: Record<string, unknown>[];
  restaurant_settings: Record<string, unknown>[];
  orders: Record<string, unknown>[];
  order_items: Record<string, unknown>[];
  order_status_history: Record<string, unknown>[];
  payments: Record<string, unknown>[];
  delivery_staff_profiles: Record<string, unknown>[];
  delivery_assignments: Record<string, unknown>[];
  delivery_otp_secrets: Record<string, unknown>[];
  delivery_assignment_history: Record<string, unknown>[];
  delivery_status_history: Record<string, unknown>[];
  driver_locations: Record<string, unknown>[];
  customer_push_tokens: Record<string, unknown>[];
  simulateAtomicFailure?: boolean;
}

function createMockDeliveryDb(): MockDeliveryDb {
  const now = new Date().toISOString();
  return {
    profiles: [
      { id: ADMIN_ID, role: 'admin', full_name: 'Admin User', email: 'admin@cw.test', phone: '+919900000001' },
      { id: KITCHEN_ID, role: 'kitchen_staff', full_name: 'Kitchen Chef', email: 'kitchen@cw.test', phone: null },
      { id: CUSTOMER_ID, role: 'customer', full_name: 'Customer One', email: 'cust1@cw.test', phone: '+919900000002' },
      { id: OTHER_CUSTOMER_ID, role: 'customer', full_name: 'Customer Two', email: 'cust2@cw.test', phone: '+919900000003' },
      { id: DRIVER_1_ID, role: 'driver', full_name: 'Vikram Rider', email: 'driver1@cw.test', phone: '+919876500001' },
      { id: DRIVER_2_ID, role: 'driver', full_name: 'Arjun Rider', email: 'driver2@cw.test', phone: '+919876500002' },
    ],
    restaurant_settings: [
      {
        singleton_key: true,
        name: 'Chef Warriors Kitchen',
        latitude: 19.076,
        longitude: 72.8777,
      },
    ],
    orders: [
      {
        id: ORDER_1_ID,
        order_number: 'CW-20261229-DEL001',
        user_id: CUSTOMER_ID,
        status: 'ready_for_pickup',
        payment_method: 'cod',
        payment_status: 'cod_pending',
        customer_name: 'Customer One',
        customer_phone: '+919900000002',
        subtotal_paise: 30000,
        discount_paise: 0,
        delivery_fee_paise: 3000,
        packaging_fee_paise: 1000,
        tax_paise: 1550,
        total_paise: 35550,
        address_snapshot: {
          label: 'Home',
          recipient_name: 'Customer One',
          phone: '+919900000002',
          address_line: '42 Marine Drive',
          locality: 'Fort',
          city: 'Mumbai',
          state: 'Maharashtra',
          postal_code: '400001',
          latitude: 19.086,
          longitude: 72.8877,
        },
        placed_at: now,
        created_at: now,
        updated_at: now,
      },
      {
        id: ORDER_CANCELLED_ID,
        order_number: 'CW-20261229-CAN002',
        user_id: OTHER_CUSTOMER_ID,
        status: 'cancelled',
        payment_method: 'cod',
        payment_status: 'cod_pending',
        customer_name: 'Customer Two',
        customer_phone: '+919900000003',
        total_paise: 20000,
        address_snapshot: {
          label: 'Work',
          recipient_name: 'Customer Two',
          phone: '+919900000003',
          address_line: '10 Hill Road',
          locality: 'Bandra',
          city: 'Mumbai',
          state: 'Maharashtra',
          postal_code: '400050',
        },
        placed_at: now,
        created_at: now,
        updated_at: now,
      },
    ],
    order_items: [
      {
        id: 'oi-1',
        order_id: ORDER_1_ID,
        product_name: 'Paneer Bowl',
        quantity: 1,
        line_total_paise: 30000,
      },
    ],
    order_status_history: [],
    payments: [
      { id: 'pay-1', order_id: ORDER_1_ID, provider: 'cod', status: 'cod_pending' },
    ],
    delivery_staff_profiles: [
      {
        user_id: DRIVER_1_ID,
        availability_status: 'available',
        is_active: true,
        vehicle_type: 'Scooter',
        vehicle_number: 'MH01CW1010',
        active_order_id: null,
        current_latitude: null,
        current_longitude: null,
        location_updated_at: null,
        last_active_at: now,
      },
      {
        user_id: DRIVER_2_ID,
        availability_status: 'offline',
        is_active: true,
        vehicle_type: 'Motorcycle',
        vehicle_number: 'MH01CW2020',
        active_order_id: null,
        current_latitude: null,
        current_longitude: null,
        location_updated_at: null,
        last_active_at: now,
      },
    ],
    delivery_assignments: [],
    delivery_otp_secrets: [],
    delivery_assignment_history: [],
    delivery_status_history: [],
    driver_locations: [],
    customer_push_tokens: [
      {
        id: 'tok-cust1',
        user_id: CUSTOMER_ID,
        expo_push_token: 'ExponentPushToken[customer_one_tok]',
        is_active: true,
      },
      {
        id: 'tok-driver1',
        user_id: DRIVER_1_ID,
        expo_push_token: 'ExponentPushToken[driver_one_tok]',
        is_active: true,
      },
    ],
  };
}

function createClient(db: MockDeliveryDb): ServiceDbClient {
  let seq = 1;
  return {
    from(tableName: string) {
      const table = tableName as Exclude<keyof MockDeliveryDb, 'simulateAtomicFailure'>;
      const filters: ((r: Record<string, unknown>) => boolean)[] = [];
      let action: 'select' | 'insert' | 'update' | 'upsert' = 'select';
      let payload: unknown = null;
      let onConflictCol = 'id';
      let singleMode: 'none' | 'single' | 'maybeSingle' = 'none';

      const execute = () => {
        const rows = db[table] ?? [];
        const matched = rows.filter((r) => filters.every((f) => f(r)));

        if (action === 'insert') {
          const items = Array.isArray(payload) ? payload : [payload];
          const inserted = items.map((entry) => {
            const rec = entry as Record<string, unknown>;
            const row = {
              id: typeof rec.id === 'string' ? rec.id : `gen-${seq++}`,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              ...rec,
            };
            rows.push(row);
            return row;
          });
          if (singleMode === 'single' || singleMode === 'maybeSingle') {
            return { data: inserted[0] ?? null, error: null };
          }
          return { data: inserted, error: null };
        }

        if (action === 'upsert') {
          const rec = payload as Record<string, unknown>;
          const existing = rows.find((r) => r[onConflictCol] === rec[onConflictCol]);
          if (existing) {
            Object.assign(existing, rec, { updated_at: new Date().toISOString() });
            return { data: existing, error: null };
          }
          const created = {
            id: `gen-${seq++}`,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            ...rec,
          };
          rows.push(created);
          return { data: created, error: null };
        }

        if (action === 'update') {
          const patch = payload as Record<string, unknown>;
          const updated = matched.map((row) => {
            Object.assign(row, patch, { updated_at: new Date().toISOString() });
            return { ...row };
          });
          if (singleMode === 'single') {
            return updated.length === 1
              ? { data: updated[0], error: null }
              : { data: null, error: { message: 'Not found' } };
          }
          if (singleMode === 'maybeSingle') {
            return { data: updated[0] ?? null, error: null };
          }
          return { data: updated, error: null };
        }

        if (singleMode === 'single') {
          return matched.length === 1
            ? { data: matched[0], error: null }
            : { data: null, error: { message: 'Not found' } };
        }
        if (singleMode === 'maybeSingle') {
          return { data: matched[0] ?? null, error: null };
        }
        return { data: matched, error: null };
      };

      const builder: Record<string, unknown> = {
        select() {
          return builder;
        },
        insert(p: unknown) {
          action = 'insert';
          payload = p;
          return builder;
        },
        upsert(p: unknown, opts?: { onConflict?: string }) {
          action = 'upsert';
          payload = p;
          if (opts?.onConflict) onConflictCol = opts.onConflict;
          return builder;
        },
        update(p: unknown) {
          action = 'update';
          payload = p;
          return builder;
        },
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return builder;
        },
        in(col: string, vals: unknown[]) {
          filters.push((r) => vals.includes(r[col]));
          return builder;
        },
        order() {
          return builder;
        },
        limit() {
          return builder;
        },
        async maybeSingle() {
          singleMode = 'maybeSingle';
          return execute();
        },
        async single() {
          singleMode = 'single';
          return execute();
        },
        then(resolve: (val: unknown) => unknown, reject: (err: unknown) => unknown) {
          return Promise.resolve(execute()).then(resolve, reject);
        },
      };
      return builder;
    },
    async rpc(fnName: string, args: Record<string, unknown> = {}) {
      if (fnName === 'verify_and_complete_delivery_with_otp') {
        if (db.simulateAtomicFailure) {
          return { data: null, error: { message: 'Simulated atomic transaction failure' } };
        }

        const orderId = String(args.p_order_id);
        const driverId = String(args.p_driver_id);
        const providedOtp = String(args.p_otp ?? '').trim();
        const note = (args.p_note as string | null) ?? null;
        const lat = typeof args.p_latitude === 'number' ? args.p_latitude : null;
        const lng = typeof args.p_longitude === 'number' ? args.p_longitude : null;
        const nowIso = new Date().toISOString();

        const order = db.orders.find((o) => o.id === orderId);
        if (!order) {
          return {
            data: [{ completed: false, code: 'ORDER_NOT_FOUND', http_status: 404, message: 'Associated order was not found.' }],
            error: null,
          };
        }

        const assignment = db.delivery_assignments.find((a) => a.order_id === orderId);
        if (!assignment) {
          return {
            data: [{ completed: false, code: 'ASSIGNMENT_NOT_FOUND', http_status: 404, message: 'Delivery assignment not found.' }],
            error: null,
          };
        }
        if (assignment.driver_id !== driverId) {
          return {
            data: [{ completed: false, code: 'FORBIDDEN_NOT_ASSIGNED_DRIVER', http_status: 403, message: 'Forbidden.' }],
            error: null,
          };
        }
        if (assignment.status !== 'reached_customer') {
          return {
            data: [{ completed: false, code: 'INVALID_DELIVERY_TRANSITION', http_status: 409, message: 'Order must be marked reached customer first.' }],
            error: null,
          };
        }

        const otpRow = db.delivery_otp_secrets.find((s) => s.delivery_assignment_id === assignment.id);
        if (!otpRow) {
          return {
            data: [{ completed: false, code: 'OTP_NOT_GENERATED', http_status: 409, message: 'Delivery verification OTP has not been initialized.' }],
            error: null,
          };
        }
        if (otpRow.verified_at) {
          return {
            data: [{ completed: false, code: 'OTP_ALREADY_USED', http_status: 409, message: 'This delivery verification OTP has already been used.' }],
            error: null,
          };
        }
        if (new Date(String(otpRow.expires_at)).getTime() <= Date.now()) {
          return {
            data: [{ completed: false, code: 'OTP_EXPIRED', http_status: 410, message: 'Delivery OTP has expired.' }],
            error: null,
          };
        }
        const currentAttempts = Number(otpRow.attempts ?? 0);
        const maxAttempts = Number(otpRow.max_attempts ?? 5);
        if (currentAttempts >= maxAttempts) {
          return {
            data: [{ completed: false, code: 'OTP_LOCKED', http_status: 429, message: 'Maximum OTP verification attempts exceeded.' }],
            error: null,
          };
        }

        const candidateHash = hashDeliveryOtp(providedOtp, String(otpRow.otp_salt));
        if (!constantTimeEqual(candidateHash, String(otpRow.otp_hash))) {
          const nextAttempts = currentAttempts + 1;
          otpRow.attempts = nextAttempts;
          const remaining = Math.max(0, maxAttempts - nextAttempts);
          return {
            data: [
              {
                completed: false,
                code: remaining === 0 ? 'OTP_LOCKED' : 'INVALID_DELIVERY_OTP',
                http_status: remaining === 0 ? 429 : 400,
                message: remaining === 0 ? 'Maximum OTP verification attempts exceeded.' : `Incorrect delivery OTP. ${remaining} attempt(s) remaining.`,
                attempts_remaining: remaining,
              },
            ],
            error: null,
          };
        }

        const oldOrderStatus = String(order.status);
        otpRow.verified_at = nowIso;
        assignment.status = 'delivered';
        assignment.delivered_at = nowIso;
        assignment.otp_verified_at = nowIso;
        if (note) assignment.delivery_proof_note = note;

        order.status = 'delivered';
        order.delivered_at = nowIso;
        if (order.payment_method === 'cod' && order.payment_status === 'cod_pending') {
          order.payment_status = 'cod_collected';
          const pay = db.payments.find((p) => p.order_id === orderId && p.provider === 'cod');
          if (pay) pay.status = 'cod_collected';
        }

        const staffRow = db.delivery_staff_profiles.find((s) => s.user_id === driverId && s.active_order_id === orderId);
        if (staffRow) {
          staffRow.availability_status = staffRow.availability_status === 'offline' ? 'offline' : 'available';
          staffRow.active_order_id = null;
        }
        if (lat !== null && lng !== null) {
          db.driver_locations.push({ order_id: orderId, driver_id: driverId, latitude: lat, longitude: lng, recorded_at: nowIso });
        }

        const histId = `osh-${seq++}`;
        db.order_status_history.push({ id: histId, order_id: orderId, old_status: oldOrderStatus, new_status: 'delivered', actor_id: driverId, actor_role: 'driver', created_at: nowIso });
        db.delivery_assignment_history.push({ id: `ah-${seq++}`, delivery_assignment_id: assignment.id, order_id: orderId, driver_id: driverId, action: 'completed', actor_id: driverId, actor_role: 'driver', created_at: nowIso });
        db.delivery_status_history.push({ id: `sh-${seq++}`, delivery_assignment_id: assignment.id, order_id: orderId, old_status: 'reached_customer', new_status: 'delivered', actor_id: driverId, actor_role: 'driver', created_at: nowIso });

        return {
          data: [{ completed: true, code: 'DELIVERED', http_status: 200, message: 'Order delivered.', old_order_status: oldOrderStatus, order_history_id: histId }],
          error: null,
        };
      }

      if (fnName !== 'assign_delivery_driver_atomic') {
        return { data: null, error: { message: 'Unknown RPC' } };
      }

      const orderId = String(args.p_order_id);
      const driverId = String(args.p_driver_id);
      const actorId = String(args.p_actor_id);
      const actorRole = String(args.p_actor_role ?? 'admin');
      const notes = (args.p_notes as string | null) ?? null;
      const distKm = (args.p_estimated_distance_km as number | null) ?? null;
      const etaMins = (args.p_estimated_eta_minutes as number | null) ?? null;

      const order = db.orders.find((o) => o.id === orderId);
      if (!order) {
        return {
          data: [{ assigned: false, code: 'ORDER_NOT_FOUND', message: 'Order was not found.' }],
          error: null,
        };
      }
      if (!['accepted', 'preparing', 'ready_for_pickup'].includes(String(order.status))) {
        return {
          data: [{ assigned: false, code: 'ORDER_NOT_ASSIGNABLE', message: 'Order must be accepted, preparing, or ready_for_pickup before delivery assignment.' }],
          error: null,
        };
      }

      const staffRow = db.delivery_staff_profiles.find((s) => s.user_id === driverId);
      const driverProfile = db.profiles.find((p) => p.id === driverId);
      if (!driverProfile || driverProfile.role !== 'driver' || !staffRow || !staffRow.is_active) {
        return {
          data: [{ assigned: false, code: 'INVALID_DELIVERY_STAFF', message: 'Driver unavailable.' }],
          error: null,
        };
      }
      if (staffRow.availability_status === 'offline') {
        return {
          data: [{ assigned: false, code: 'STAFF_OFFLINE', message: 'Selected delivery staff member is offline.' }],
          error: null,
        };
      }

      const driverConflict = db.delivery_assignments.find(
        (a) =>
          a.driver_id === driverId &&
          a.order_id !== orderId &&
          ['assigned', 'accepted', 'reached_restaurant', 'picked_up', 'out_for_delivery', 'reached_customer'].includes(
            String(a.status),
          ),
      );
      if (driverConflict) {
        return {
          data: [{ assigned: false, code: 'DRIVER_BUSY', message: 'Driver already has an active delivery.' }],
          error: null,
        };
      }

      const existing = db.delivery_assignments.find((a) => a.order_id === orderId);
      if (existing) {
        if (['picked_up', 'out_for_delivery', 'reached_customer'].includes(String(existing.status))) {
          return {
            data: [{ assigned: false, code: 'REASSIGN_LOCKED_AFTER_PICKUP', message: 'Cannot reassign after pickup.' }],
            error: null,
          };
        }
        if (existing.driver_id === driverId && existing.status === 'assigned') {
          return {
            data: [{ assigned: false, code: 'ALREADY_ASSIGNED', message: 'Already assigned to this driver.' }],
            error: null,
          };
        }
        const prev = existing.driver_id as string | null;
        const action = prev && prev !== driverId ? 'reassigned' : 'assigned';
        Object.assign(existing, {
          driver_id: driverId,
          driver_name_snapshot: driverProfile.full_name,
          assigned_by: actorId,
          status: 'assigned',
          assigned_at: new Date().toISOString(),
          attempt_count: Number(existing.attempt_count ?? 0) + 1,
          estimated_distance_km: distKm,
          estimated_eta_minutes: etaMins,
          notes,
        });
        if (prev && prev !== driverId) {
          const prevStaff = db.delivery_staff_profiles.find((s) => s.user_id === prev);
          if (prevStaff) {
            prevStaff.availability_status = 'available';
            prevStaff.active_order_id = null;
          }
        }
        staffRow.availability_status = 'busy';
        staffRow.active_order_id = orderId;
        db.delivery_assignment_history.push({
          id: `ah-${seq++}`,
          delivery_assignment_id: existing.id,
          order_id: orderId,
          driver_id: driverId,
          previous_driver_id: prev,
          action,
          actor_id: actorId,
          actor_role: actorRole,
          created_at: new Date().toISOString(),
        });
        db.delivery_status_history.push({
          id: `sh-${seq++}`,
          delivery_assignment_id: existing.id,
          order_id: orderId,
          old_status: existing.status,
          new_status: 'assigned',
          actor_id: actorId,
          actor_role: actorRole,
          created_at: new Date().toISOString(),
        });
        return {
          data: [{ assigned: true, code: 'ASSIGNED', assignment_id: existing.id, previous_driver_id: prev, action }],
          error: null,
        };
      }

      const id = `assign-${seq++}`;
      db.delivery_assignments.push({
        id,
        order_id: orderId,
        driver_id: driverId,
        driver_name_snapshot: driverProfile.full_name,
        assigned_by: actorId,
        status: 'assigned',
        assigned_at: new Date().toISOString(),
        attempt_count: 1,
        estimated_distance_km: distKm,
        estimated_eta_minutes: etaMins,
        otp_required: true,
        otp_verified_at: null,
        notes,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      staffRow.availability_status = 'busy';
      staffRow.active_order_id = orderId;
      db.delivery_assignment_history.push({
        id: `ah-${seq++}`,
        delivery_assignment_id: id,
        order_id: orderId,
        driver_id: driverId,
        previous_driver_id: null,
        action: 'assigned',
        actor_id: actorId,
        actor_role: actorRole,
        created_at: new Date().toISOString(),
      });
      db.delivery_status_history.push({
        id: `sh-${seq++}`,
        delivery_assignment_id: id,
        order_id: orderId,
        old_status: null,
        new_status: 'assigned',
        actor_id: actorId,
        actor_role: actorRole,
        created_at: new Date().toISOString(),
      });

      return {
        data: [{ assigned: true, code: 'ASSIGNED', assignment_id: id, previous_driver_id: null, action: 'assigned' }],
        error: null,
      };
    },
  };
}

function makeReq(url: string, body?: Record<string, unknown>, method = 'POST', headers: Record<string, string> = {}) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe('Phase B1 Delivery Management Backend, Security & Lifecycle', () => {
  it('enforces strict RBAC: rejects customer, kitchen_staff, and drivers from admin assignment routes', async () => {
    const db = createMockDeliveryDb();
    const client = createClient(db);

    for (const actorId of [CUSTOMER_ID, KITCHEN_ID, DRIVER_1_ID]) {
      const res = await handleManageDeliveryAssignmentRequest(
        makeReq('https://fn.test/manage-delivery-assignment', {
          action: 'assign',
          order_id: ORDER_1_ID,
          driver_id: DRIVER_1_ID,
        }),
        {
          requireAuthenticatedUser: async () => ({ user: { id: actorId } }),
          createServiceClient: () => client,
          isAuthError: () => false,
        },
      );
      expect(res.status).toBe(403);
    }
  });

  it('prevents assigning cancelled orders, offline drivers, and duplicate concurrent assignments', async () => {
    const db = createMockDeliveryDb();
    const client = createClient(db);
    const sentMessages: Array<{ to: string; title: string; body: string }> = [];
    const sendToExpo: GenericExpoSendFn = async ({ messages }) => {
      for (const m of messages) sentMessages.push({ to: m.to, title: m.title, body: m.body });
      return messages.map(() => ({ status: 'ok' }));
    };

    const assignDeps = {
      requireAuthenticatedUser: async () => ({ user: { id: ADMIN_ID } }),
      createServiceClient: () => client,
      isAuthError: () => false,
      sendToExpo,
      sentEventKeys: new Set<string>(),
    };

    // Reject cancelled order
    const cancelledRes = await handleManageDeliveryAssignmentRequest(
      makeReq('https://fn.test/manage', {
        action: 'assign',
        order_id: ORDER_CANCELLED_ID,
        driver_id: DRIVER_1_ID,
      }),
      assignDeps,
    );
    expect(cancelledRes.status).toBe(409);

    // Reject offline driver
    const offlineRes = await handleManageDeliveryAssignmentRequest(
      makeReq('https://fn.test/manage', {
        action: 'assign',
        order_id: ORDER_1_ID,
        driver_id: DRIVER_2_ID,
      }),
      assignDeps,
    );
    expect(offlineRes.status).toBe(409);

    // Concurrent assignment requests: only one succeeds, second returns ALREADY_ASSIGNED / conflict
    const [resA, resB] = await Promise.all([
      handleManageDeliveryAssignmentRequest(
        makeReq('https://fn.test/manage', {
          action: 'assign',
          order_id: ORDER_1_ID,
          driver_id: DRIVER_1_ID,
          notes: 'Handle hot bowl carefully',
        }),
        assignDeps,
      ),
      handleManageDeliveryAssignmentRequest(
        makeReq('https://fn.test/manage', {
          action: 'assign',
          order_id: ORDER_1_ID,
          driver_id: DRIVER_1_ID,
        }),
        assignDeps,
      ),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([200, 409]);
    expect(db.delivery_assignments).toHaveLength(1);
    expect(db.delivery_assignments[0]?.estimated_distance_km).toBeGreaterThan(0);
    // Notification sent once to assigned driver
    expect(sentMessages.filter((m) => m.to === 'ExponentPushToken[driver_one_tok]')).toHaveLength(1);
  });

  it('runs complete end-to-end delivery lifecycle with OTP verification, GPS tracking, and strict isolation', async () => {
    const db = createMockDeliveryDb();
    const client = createClient(db);
    const pushDispatches: Array<{ to: string; body: string; data: Record<string, unknown> }> = [];
    const sendToExpo: GenericExpoSendFn = async ({ messages }) => {
      for (const m of messages) pushDispatches.push({ to: m.to, body: m.body, data: m.data });
      return messages.map(() => ({ status: 'ok' }));
    };

    const sharedEventKeys = new Set<string>();

    // 1. Admin assigns DRIVER_1
    const assignRes = await handleManageDeliveryAssignmentRequest(
      makeReq('https://fn.test/manage', {
        action: 'assign',
        order_id: ORDER_1_ID,
        driver_id: DRIVER_1_ID,
      }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: ADMIN_ID } }),
        createServiceClient: () => client,
        isAuthError: () => false,
        sendToExpo,
        sentEventKeys: sharedEventKeys,
      },
    );
    expect(assignRes.status).toBe(200);

    const driver1Deps = {
      requireAuthenticatedUser: async () => ({ user: { id: DRIVER_1_ID } }),
      createServiceClient: () => client,
      isAuthError: () => false,
      getOtpEncryptionSecret: () => OTP_SECRET,
      sendToExpo,
      sentEventKeys: sharedEventKeys,
    };

    // Unrelated driver (DRIVER_2) cannot accept DRIVER_1's delivery
    const spoofDriverRes = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', { action: 'accept', order_id: ORDER_1_ID }),
      {
        ...driver1Deps,
        requireAuthenticatedUser: async () => ({ user: { id: DRIVER_2_ID } }),
      },
    );
    expect(spoofDriverRes.status).toBe(403);

    // Driver cannot skip directly from assigned -> picked_up
    const skipRes = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', { action: 'picked_up', order_id: ORDER_1_ID }),
      driver1Deps,
    );
    expect(skipRes.status).toBe(409);

    // Driver cannot go offline while holding an active delivery
    const offlineBlocked = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', { action: 'set_availability', availability_status: 'offline' }),
      driver1Deps,
    );
    expect(offlineBlocked.status).toBe(409);

    // 2. Accept -> Reached Restaurant -> Picked Up -> Out for Delivery (generates OTP)
    for (const step of ['accept', 'reached_restaurant', 'picked_up', 'out_for_delivery'] as const) {
      const stepRes = await handleDeliveryStaffActionRequest(
        makeReq('https://fn.test/action', { action: step, order_id: ORDER_1_ID }),
        driver1Deps,
      );
      expect(stepRes.status).toBe(200);
      const json = (await stepRes.json()) as Record<string, unknown>;
      // Never leak OTP inside delivery-staff-action HTTP response
      expect(JSON.stringify(json)).not.toMatch(/otp_hash|otp_ciphertext/);
    }

    expect(db.orders[0]?.status).toBe('out_for_delivery');
    expect(db.delivery_otp_secrets).toHaveLength(1);

    // Driver cannot publish invalid GPS coordinates
    const badGpsRes = await handleUpdateDeliveryLocationRequest(
      makeReq('https://fn.test/loc', { order_id: ORDER_1_ID, latitude: 199, longitude: 72.8 }),
      driver1Deps,
    );
    expect(badGpsRes.status).toBe(400);

    // Unrelated driver cannot publish GPS for ORDER_1
    const spoofGpsRes = await handleUpdateDeliveryLocationRequest(
      makeReq('https://fn.test/loc', { order_id: ORDER_1_ID, latitude: 19.08, longitude: 72.88 }),
      { ...driver1Deps, requireAuthenticatedUser: async () => ({ user: { id: DRIVER_2_ID } }) },
    );
    expect(spoofGpsRes.status).toBe(403);

    // Valid GPS update persists
    const goodGpsRes = await handleUpdateDeliveryLocationRequest(
      makeReq('https://fn.test/loc', {
        order_id: ORDER_1_ID,
        latitude: 19.081,
        longitude: 72.882,
        accuracy_meters: 12,
      }),
      driver1Deps,
    );
    expect(goodGpsRes.status).toBe(200);
    expect(db.driver_locations).toHaveLength(1);

    // 3. Reached Customer
    const reachedCustRes = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', { action: 'reached_customer', order_id: ORDER_1_ID }),
      driver1Deps,
    );
    expect(reachedCustRes.status).toBe(200);

    // 4. Customer OTP retrieval: Other customer & Driver blocked (403); Owning Customer receives 6-digit OTP
    const otherCustOtpRes = await handleGetDeliveryOtpRequest(
      makeReq('https://fn.test/otp', { order_id: ORDER_1_ID }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: OTHER_CUSTOMER_ID } }),
        createServiceClient: () => client,
        isAuthError: () => false,
        getOtpEncryptionSecret: () => OTP_SECRET,
      },
    );
    expect(otherCustOtpRes.status).toBe(403);

    const driverOtpRes = await handleGetDeliveryOtpRequest(
      makeReq('https://fn.test/otp', { order_id: ORDER_1_ID }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: DRIVER_1_ID } }),
        createServiceClient: () => client,
        isAuthError: () => false,
        getOtpEncryptionSecret: () => OTP_SECRET,
      },
    );
    expect(driverOtpRes.status).toBe(403);

    const ownerOtpRes = await handleGetDeliveryOtpRequest(
      makeReq('https://fn.test/otp', { order_id: ORDER_1_ID }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: CUSTOMER_ID } }),
        createServiceClient: () => client,
        isAuthError: () => false,
        getOtpEncryptionSecret: () => OTP_SECRET,
      },
    );
    expect(ownerOtpRes.status).toBe(200);
    const otpPayload = (await ownerOtpRes.json()) as { available: boolean; otp: string };
    expect(otpPayload.available).toBe(true);
    expect(otpPayload.otp).toMatch(/^\d{6}$/);

    // 5. Wrong OTP increments attempts and rejects; valid OTP completes delivery & collects COD
    const wrongOtp = otpPayload.otp === '000000' ? '111111' : '000000';
    const failOtpRes = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', {
        action: 'complete_with_otp',
        order_id: ORDER_1_ID,
        otp: wrongOtp,
      }),
      driver1Deps,
    );
    expect(failOtpRes.status).toBe(400);
    expect(db.delivery_otp_secrets[0]?.attempts).toBe(1);

    const completeRes = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', {
        action: 'complete_with_otp',
        order_id: ORDER_1_ID,
        otp: otpPayload.otp,
        note: 'Delivered to Aarav',
      }),
      driver1Deps,
    );
    expect(completeRes.status).toBe(200);
    expect(db.orders[0]?.status).toBe('delivered');
    expect(db.orders[0]?.payment_status).toBe('cod_collected');
    expect(db.payments[0]?.status).toBe('cod_collected');
    expect(db.delivery_staff_profiles[0]?.availability_status).toBe('available');
    expect(db.delivery_staff_profiles[0]?.active_order_id).toBeNull();

    // Post-delivery GPS ping must be stopped cleanly
    const stoppedGpsRes = await handleUpdateDeliveryLocationRequest(
      makeReq('https://fn.test/loc', { order_id: ORDER_1_ID, latitude: 19.082, longitude: 72.883 }),
      driver1Deps,
    );
    expect(stoppedGpsRes.status).toBe(409);

    // Check push notifications NEVER contain plaintext OTP and direct customers to Live Tracking
    const outForDeliveryPushes = pushDispatches.filter(
      (p) => p.to === 'ExponentPushToken[customer_one_tok]' && p.data.status === 'out_for_delivery',
    );
    expect(outForDeliveryPushes.length).toBe(1);
    expect(outForDeliveryPushes[0]?.body).not.toContain(otpPayload.otp);
    expect(outForDeliveryPushes[0]?.body).toContain('Live Tracking');

    const deliveredPushes = pushDispatches.filter(
      (p) => p.to === 'ExponentPushToken[customer_one_tok]' && p.data.status === 'delivered',
    );
    expect(deliveredPushes.length).toBe(1);
  });

  it('locks out OTP after max failed attempts and blocks expired OTPs', async () => {
    const db = createMockDeliveryDb();
    const client = createClient(db);
    const noopSend: GenericExpoSendFn = async ({ messages }) =>
      messages.map(() => ({ status: 'ok' }));
    const deps = {
      requireAuthenticatedUser: async () => ({ user: { id: DRIVER_1_ID } }),
      createServiceClient: () => client,
      isAuthError: () => false,
      getOtpEncryptionSecret: () => OTP_SECRET,
      sendToExpo: noopSend,
      sentEventKeys: new Set<string>(),
    };

    await handleManageDeliveryAssignmentRequest(
      makeReq('https://fn.test/manage', { action: 'assign', order_id: ORDER_1_ID, driver_id: DRIVER_1_ID }),
      { ...deps, requireAuthenticatedUser: async () => ({ user: { id: ADMIN_ID } }) },
    );
    for (const step of ['accept', 'reached_restaurant', 'picked_up', 'out_for_delivery', 'reached_customer'] as const) {
      await handleDeliveryStaffActionRequest(
        makeReq('https://fn.test/action', { action: step, order_id: ORDER_1_ID }),
        deps,
      );
    }

    // Force attempts to max_attempts (5)
    db.delivery_otp_secrets[0]!.attempts = 5;
    const lockedRes = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', { action: 'complete_with_otp', order_id: ORDER_1_ID, otp: '123456' }),
      deps,
    );
    expect(lockedRes.status).toBe(429);

    // Reset attempts, set past expiry
    db.delivery_otp_secrets[0]!.attempts = 0;
    db.delivery_otp_secrets[0]!.expires_at = new Date(Date.now() - 60_000).toISOString();
    const expiredRes = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', { action: 'complete_with_otp', order_id: ORDER_1_ID, otp: '123456' }),
      deps,
    );
    expect(expiredRes.status).toBe(410);

    // Customer can regenerate an expired OTP via get-delivery-otp { regenerate: true } and driver completes delivery
    const customerOtpDeps = {
      requireAuthenticatedUser: async () => ({ user: { id: CUSTOMER_ID } }),
      createServiceClient: () => client,
      isAuthError: () => false,
      getOtpEncryptionSecret: () => OTP_SECRET,
    };
    const staleOtpRead = await handleGetDeliveryOtpRequest(
      makeReq('https://fn.test/otp', { order_id: ORDER_1_ID }),
      customerOtpDeps,
    );
    expect(((await staleOtpRead.json()) as { reason?: string }).reason).toBe('otp_unavailable');

    const regenOtpRes = await handleGetDeliveryOtpRequest(
      makeReq('https://fn.test/otp', { order_id: ORDER_1_ID, regenerate: true }),
      customerOtpDeps,
    );
    expect(regenOtpRes.status).toBe(200);
    const regenBody = (await regenOtpRes.json()) as {
      available: boolean;
      otp: string;
      regenerated?: boolean;
    };
    expect(regenBody.available).toBe(true);
    expect(regenBody.regenerated).toBe(true);
    expect(regenBody.otp).toMatch(/^\d{6}$/);

    // Driver can trigger resend_otp without seeing the plaintext OTP, and customer receives the refreshed OTP
    db.delivery_otp_secrets[0]!.expires_at = new Date(Date.now() - 60_000).toISOString();
    const driverResend = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', { action: 'resend_otp', order_id: ORDER_1_ID }),
      deps,
    );
    expect(driverResend.status).toBe(200);
    const driverResendBody = (await driverResend.json()) as { resent?: boolean; otp?: string };
    expect(driverResendBody.resent).toBe(true);
    expect(driverResendBody.otp).toBeUndefined();

    const customerAfterDriverResend = await handleGetDeliveryOtpRequest(
      makeReq('https://fn.test/otp', { order_id: ORDER_1_ID }),
      customerOtpDeps,
    );
    const refreshedOtpBody = (await customerAfterDriverResend.json()) as {
      available: boolean;
      otp: string;
    };
    expect(refreshedOtpBody.available).toBe(true);
    expect(refreshedOtpBody.otp).toMatch(/^\d{6}$/);

    const completedAfterRegen = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', {
        action: 'complete_with_otp',
        order_id: ORDER_1_ID,
        otp: refreshedOtpBody.otp,
      }),
      deps,
    );
    expect(completedAfterRegen.status).toBe(200);
  });

  it('supports admin overview, staff promotion guard, and audit history APIs cleanly', async () => {
    const db = createMockDeliveryDb();
    const client = createClient(db);
    const adminDeps: DeliveryServerDeps = {
      requireAdmin: async () => ({
        ok: true,
        userId: ADMIN_ID,
        role: 'admin',
        serviceClient: client as never,
        userClient: client as never,
      }),
      getSecrets: () => ({
        supabaseUrl: 'https://demo.supabase.co',
        supabaseAnonKey: 'anon-key-placeholder-value',
        serviceRoleKey: 'service-key-placeholder-value',
        expoAccessToken: null,
      }),
      createUserClient: () => client as never,
      createServiceClient: () => client,
    };

    const overviewRes = await handleAdminDeliveryOverviewRoute(
      new Request('https://admin.test/api/deliveries/overview'),
      adminDeps,
    );
    expect(overviewRes.status).toBe(200);
    const { overview } = overviewRes.body as { overview: ReturnType<typeof buildDeliveryOverview> };
    expect(overview.stats.awaitingAssignment).toBe(1);
    expect(overview.stats.availableStaff).toBe(1);
    expect(overview.stats.offlineStaff).toBe(1);

    // Distance/ETA helper computes when coords exist and returns null gracefully when absent
    const dist = computeOrderDistanceAndEta({
      order: db.orders[0] as never,
      restaurantCoords: { latitude: 19.076, longitude: 72.8777 },
    });
    expect(dist.distanceKm).toBeGreaterThan(0);
    expect(dist.etaMinutes).toBeGreaterThanOrEqual(3);

    const noCoordsDist = computeOrderDistanceAndEta({
      order: db.orders[1] as never,
      restaurantCoords: { latitude: 19.076, longitude: 72.8777 },
    });
    expect(noCoordsDist.distanceKm).toBeNull();
    expect(noCoordsDist.etaMinutes).toBeNull();

    // Role provisioning via Admin UI must remain disabled (403 ROLE_PROVISIONING_RESTRICTED)
    const disabledPromote = await handleAdminDeliveryStaffRoute(
      makeReq('https://admin.test/api/deliveries/staff', {
        action: 'promote_by_email',
        email: 'kitchen@cw.test',
      }),
      adminDeps,
    );
    expect(disabledPromote.status).toBe(403);
    expect((disabledPromote.body as { error?: { code?: string } }).error?.code).toBe(
      'ROLE_PROVISIONING_RESTRICTED',
    );

    const historyRes = await handleAdminDeliveryHistoryRoute(
      new Request(`https://admin.test/api/deliveries/history?order_id=${ORDER_1_ID}`),
      adminDeps,
    );
    expect(historyRes.status).toBe(200);
  });

  it('enforces parallel OTP 5-attempt cap, rollback preservation, get-delivery-otp lockout, and admin bypass protection', async () => {
    const db = createMockDeliveryDb();
    const client = createClient(db);
    const noopSend: GenericExpoSendFn = async ({ messages }) =>
      messages.map(() => ({ status: 'ok' }));
    const adminDeps = {
      requireAuthenticatedUser: async () => ({ user: { id: ADMIN_ID } }),
      createServiceClient: () => client,
      isAuthError: () => false,
      getOtpEncryptionSecret: () => OTP_SECRET,
      sendToExpo: noopSend,
      sentEventKeys: new Set<string>(),
    };
    const driverDeps = {
      ...adminDeps,
      requireAuthenticatedUser: async () => ({ user: { id: DRIVER_1_ID } }),
    };

    // Unready ('placed') or already dispatched ('out_for_delivery') orders cannot be newly assigned
    db.orders[0]!.status = 'placed';
    const placedAssignRes = await handleManageDeliveryAssignmentRequest(
      makeReq('https://fn.test/manage', { action: 'assign', order_id: ORDER_1_ID, driver_id: DRIVER_1_ID }),
      adminDeps,
    );
    expect(placedAssignRes.status).toBe(409);

    db.orders[0]!.status = 'ready_for_pickup';
    const assignedRes = await handleManageDeliveryAssignmentRequest(
      makeReq('https://fn.test/manage', { action: 'assign', order_id: ORDER_1_ID, driver_id: DRIVER_1_ID }),
      adminDeps,
    );
    expect(assignedRes.status).toBe(200);

    // Reassign to DRIVER_2 while offline=false -> DRIVER_1 must be freed to 'available'
    db.delivery_staff_profiles[1]!.availability_status = 'available';
    const reassignRes = await handleManageDeliveryAssignmentRequest(
      makeReq('https://fn.test/manage', { action: 'assign', order_id: ORDER_1_ID, driver_id: DRIVER_2_ID }),
      adminDeps,
    );
    expect(reassignRes.status).toBe(200);
    expect(db.delivery_staff_profiles[0]?.availability_status).toBe('available');
    expect(db.delivery_staff_profiles[0]?.active_order_id).toBeNull();
    expect(db.delivery_staff_profiles[1]?.availability_status).toBe('busy');

    // Reassign back to DRIVER_1 for completion checks
    await handleManageDeliveryAssignmentRequest(
      makeReq('https://fn.test/manage', { action: 'assign', order_id: ORDER_1_ID, driver_id: DRIVER_1_ID }),
      adminDeps,
    );

    // Admin direct status update to 'out_for_delivery' or 'delivered' is blocked while active assignment exists
    const adminBypassRes = await handleUpdateOrderStatusRequest(
      makeReq('https://fn.test/update-order-status', {
        order_id: ORDER_1_ID,
        new_status: 'out_for_delivery',
      }),
      adminDeps,
    );
    expect(adminBypassRes.status).toBe(409);
    const adminBypassBody = (await adminBypassRes.json()) as { error?: { code?: string } };
    expect(adminBypassBody.error?.code).toBe('ACTIVE_DELIVERY_ASSIGNMENT_EXISTS');

    for (const step of ['accept', 'reached_restaurant', 'picked_up', 'out_for_delivery', 'reached_customer'] as const) {
      await handleDeliveryStaffActionRequest(
        makeReq('https://fn.test/action', { action: step, order_id: ORDER_1_ID }),
        driverDeps,
      );
    }

    const custOtpRes = await handleGetDeliveryOtpRequest(
      makeReq('https://fn.test/otp', { order_id: ORDER_1_ID }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: CUSTOMER_ID } }),
        createServiceClient: () => client,
        isAuthError: () => false,
        getOtpEncryptionSecret: () => OTP_SECRET,
      },
    );
    const { otp } = (await custOtpRes.json()) as { otp: string };

    // Simulate failed atomic completion transaction -> must NOT burn OTP or change order/assignment
    db.simulateAtomicFailure = true;
    const failedTxRes = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', { action: 'complete_with_otp', order_id: ORDER_1_ID, otp }),
      driverDeps,
    );
    expect(failedTxRes.status).toBe(500);
    expect(db.delivery_otp_secrets[0]?.verified_at).toBeNull();
    expect(db.orders[0]?.status).toBe('out_for_delivery');
    db.simulateAtomicFailure = false;

    // 8 concurrent wrong OTP attempts cannot exceed max_attempts = 5
    const badOtp = otp === '000000' ? '111111' : '000000';
    const parallelResponses = await Promise.all(
      Array.from({ length: 8 }, () =>
        handleDeliveryStaffActionRequest(
          makeReq('https://fn.test/action', {
            action: 'complete_with_otp',
            order_id: ORDER_1_ID,
            otp: badOtp,
          }),
          driverDeps,
        ),
      ),
    );
    expect(db.delivery_otp_secrets[0]?.attempts).toBe(5);
    expect(parallelResponses.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(3);

    // Locked OTP must no longer be revealed by get-delivery-otp
    const lockedCustomerFetch = await handleGetDeliveryOtpRequest(
      makeReq('https://fn.test/otp', { order_id: ORDER_1_ID }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: CUSTOMER_ID } }),
        createServiceClient: () => client,
        isAuthError: () => false,
        getOtpEncryptionSecret: () => OTP_SECRET,
      },
    );
    expect(lockedCustomerFetch.status).toBe(200);
    expect(await lockedCustomerFetch.json()).toEqual({
      available: false,
      otp: null,
      reason: 'otp_locked',
    });

    // Reset lockout -> valid completion -> replay/reuse is rejected & Admin cancel expires OTP
    db.delivery_otp_secrets[0]!.attempts = 0;
    const validDone = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', { action: 'complete_with_otp', order_id: ORDER_1_ID, otp }),
      driverDeps,
    );
    expect(validDone.status).toBe(200);

    const replayDone = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', { action: 'complete_with_otp', order_id: ORDER_1_ID, otp }),
      driverDeps,
    );
    expect(replayDone.status).toBe(409);
  });

  it('enforces fail-closed active delivery assignment checks in update-order-status without touching order or assignment state on failure', async () => {
    const db = createMockDeliveryDb();
    const baseClient = createClient(db);
    const noopSend: GenericExpoSendFn = async ({ messages }) =>
      messages.map(() => ({ status: 'ok' }));
    const adminDeps = {
      requireAuthenticatedUser: async () => ({ user: { id: ADMIN_ID } }),
      createServiceClient: () => baseClient,
      isAuthError: () => false,
      sendToExpo: noopSend,
      sentEventKeys: new Set<string>(),
    };

    // Assign DRIVER_1 so an active delivery assignment exists for ORDER_1_ID
    await handleManageDeliveryAssignmentRequest(
      makeReq('https://fn.test/manage', { action: 'assign', order_id: ORDER_1_ID, driver_id: DRIVER_1_ID }),
      adminDeps,
    );

    // 1 & 2. Active assignment blocks both 'out_for_delivery' and 'delivered'
    const blockOutRes = await handleUpdateOrderStatusRequest(
      makeReq('https://fn.test/update-order-status', {
        order_id: ORDER_1_ID,
        new_status: 'out_for_delivery',
      }),
      adminDeps,
    );
    expect(blockOutRes.status).toBe(409);
    expect(((await blockOutRes.json()) as { error?: { code?: string } }).error?.code).toBe(
      'ACTIVE_DELIVERY_ASSIGNMENT_EXISTS',
    );
    expect(db.orders[0]?.status).toBe('ready_for_pickup');

    db.orders[0]!.status = 'out_for_delivery';
    const blockDeliveredRes = await handleUpdateOrderStatusRequest(
      makeReq('https://fn.test/update-order-status', {
        order_id: ORDER_1_ID,
        new_status: 'delivered',
      }),
      adminDeps,
    );
    expect(blockDeliveredRes.status).toBe(409);
    expect(((await blockDeliveredRes.json()) as { error?: { code?: string } }).error?.code).toBe(
      'ACTIVE_DELIVERY_ASSIGNMENT_EXISTS',
    );
    expect(db.orders[0]?.status).toBe('out_for_delivery');

    // Reset status to ready_for_pickup for failure/cancellation tests
    db.orders[0]!.status = 'ready_for_pickup';

    // Helper wrapping baseClient to track writes and inject DB error or thrown exception on delivery_assignments SELECT
    const createFaultyAssignmentClient = (mode: 'db_error' | 'throw') => {
      const orderUpdates: unknown[] = [];
      const assignmentUpdates: unknown[] = [];
      const client: ServiceDbClient = {
        from(tableName: string) {
          const delegate = baseClient.from(tableName) as Record<string, (...args: unknown[]) => unknown>;
          let isUpdate = false;
          const proxy: Record<string, unknown> = {
            select(...args: unknown[]) {
              delegate.select?.(...args);
              return proxy;
            },
            insert(...args: unknown[]) {
              delegate.insert?.(...args);
              return proxy;
            },
            upsert(...args: unknown[]) {
              delegate.upsert?.(...args);
              return proxy;
            },
            update(...args: unknown[]) {
              isUpdate = true;
              if (tableName === 'orders') orderUpdates.push(args[0]);
              if (tableName === 'delivery_assignments') assignmentUpdates.push(args[0]);
              delegate.update?.(...args);
              return proxy;
            },
            eq(...args: unknown[]) {
              delegate.eq?.(...args);
              return proxy;
            },
            in(...args: unknown[]) {
              delegate.in?.(...args);
              return proxy;
            },
            order(...args: unknown[]) {
              delegate.order?.(...args);
              return proxy;
            },
            limit(...args: unknown[]) {
              delegate.limit?.(...args);
              return proxy;
            },
            async maybeSingle() {
              if (tableName === 'delivery_assignments' && !isUpdate) {
                if (mode === 'db_error') {
                  return {
                    data: null,
                    error: { message: 'FATAL internal relation lock timeout secret_host=10.0.0.5' },
                  };
                }
                throw new Error('ECONNRESET internal socket failure');
              }
              return (delegate.maybeSingle as () => Promise<unknown>)();
            },
            async single() {
              return (delegate.single as () => Promise<unknown>)();
            },
            then(resolve: (val: unknown) => unknown, reject: (err: unknown) => unknown) {
              return (delegate as unknown as Promise<unknown>).then(resolve, reject);
            },
          };
          return proxy as ReturnType<ServiceDbClient['from']>;
        },
      };
      return { client, orderUpdates, assignmentUpdates };
    };

    // 4 & 6. Query returning error fails closed (500 DELIVERY_ASSIGNMENT_CHECK_FAILED), leaks no raw DB details, executes zero writes
    const errHarness = createFaultyAssignmentClient('db_error');
    const dbErrRes = await handleUpdateOrderStatusRequest(
      makeReq('https://fn.test/update-order-status', {
        order_id: ORDER_1_ID,
        new_status: 'out_for_delivery',
      }),
      { ...adminDeps, createServiceClient: () => errHarness.client },
    );
    expect(dbErrRes.status).toBe(500);
    const dbErrJson = (await dbErrRes.json()) as { error?: { code?: string; message?: string } };
    expect(dbErrJson.error?.code).toBe('DELIVERY_ASSIGNMENT_CHECK_FAILED');
    expect(JSON.stringify(dbErrJson)).not.toContain('10.0.0.5');
    expect(errHarness.orderUpdates).toHaveLength(0);
    expect(errHarness.assignmentUpdates).toHaveLength(0);
    expect(db.orders[0]?.status).toBe('ready_for_pickup');

    // 5 & 6. Query throwing exception fails closed (500 DELIVERY_ASSIGNMENT_CHECK_FAILED) with zero writes
    const throwHarness = createFaultyAssignmentClient('throw');
    const throwRes = await handleUpdateOrderStatusRequest(
      makeReq('https://fn.test/update-order-status', {
        order_id: ORDER_1_ID,
        new_status: 'out_for_delivery',
      }),
      { ...adminDeps, createServiceClient: () => throwHarness.client },
    );
    expect(throwRes.status).toBe(500);
    const throwJson = (await throwRes.json()) as { error?: { code?: string } };
    expect(throwJson.error?.code).toBe('DELIVERY_ASSIGNMENT_CHECK_FAILED');
    expect(JSON.stringify(throwJson)).not.toContain('ECONNRESET');
    expect(throwHarness.orderUpdates).toHaveLength(0);
    expect(throwHarness.assignmentUpdates).toHaveLength(0);

    // 7. Existing cancellation workflow stays functional & expires OTP secrets while releasing driver
    db.delivery_otp_secrets.push({
      id: 'otp-cancel-test',
      delivery_assignment_id: db.delivery_assignments[0]!.id,
      order_id: ORDER_1_ID,
      otp_hash: 'hash',
      otp_salt: 'salt',
      otp_ciphertext: 'cipher',
      expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      attempts: 0,
      max_attempts: 5,
      verified_at: null,
    });
    const cancelRes = await handleUpdateOrderStatusRequest(
      makeReq('https://fn.test/update-order-status', {
        order_id: ORDER_1_ID,
        new_status: 'cancelled',
        reason: 'Customer requested cancellation',
      }),
      adminDeps,
    );
    expect(cancelRes.status).toBe(200);
    expect(db.orders[0]?.status).toBe('cancelled');
    expect(db.delivery_assignments[0]?.status).toBe('cancelled');
    expect(db.delivery_staff_profiles[0]?.availability_status).toBe('available');
    expect(new Date(String(db.delivery_otp_secrets[0]?.expires_at)).getTime()).toBeLessThanOrEqual(
      Date.now() + 1000,
    );

    // 7b. Existing rejection workflow from 'placed' remains functional
    const ORDER_3_ID = '33333333-3333-4333-8333-333333333333';
    db.orders.push({
      id: ORDER_3_ID,
      order_number: 'CW-20261229-REJ003',
      user_id: CUSTOMER_ID,
      status: 'placed',
      payment_method: 'cod',
      payment_status: 'cod_pending',
      customer_name: 'Customer One',
      customer_phone: '+919900000002',
      total_paise: 15000,
      address_snapshot: db.orders[0]!.address_snapshot,
      placed_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    const rejectOrderRes = await handleUpdateOrderStatusRequest(
      makeReq('https://fn.test/update-order-status', {
        order_id: ORDER_3_ID,
        new_status: 'rejected',
        reason: 'Item unavailable',
      }),
      adminDeps,
    );
    expect(rejectOrderRes.status).toBe(200);
    expect(db.orders.find((o) => o.id === ORDER_3_ID)?.status).toBe('rejected');

    // 3. When no active assignment exists, legitimate workflow continues to out_for_delivery -> delivered
    const ORDER_4_ID = '44444444-4444-4444-8444-444444444444';
    db.orders.push({
      id: ORDER_4_ID,
      order_number: 'CW-20261229-LEG004',
      user_id: CUSTOMER_ID,
      status: 'ready_for_pickup',
      payment_method: 'cod',
      payment_status: 'cod_pending',
      customer_name: 'Customer One',
      customer_phone: '+919900000002',
      total_paise: 15000,
      address_snapshot: db.orders[0]!.address_snapshot,
      placed_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    const outRes = await handleUpdateOrderStatusRequest(
      makeReq('https://fn.test/update-order-status', {
        order_id: ORDER_4_ID,
        new_status: 'out_for_delivery',
      }),
      adminDeps,
    );
    expect(outRes.status).toBe(200);
    const delivRes = await handleUpdateOrderStatusRequest(
      makeReq('https://fn.test/update-order-status', {
        order_id: ORDER_4_ID,
        new_status: 'delivered',
      }),
      adminDeps,
    );
    expect(delivRes.status).toBe(200);
    expect(db.orders.find((o) => o.id === ORDER_4_ID)?.status).toBe('delivered');
  });

  it('requires dedicated DELIVERY_OTP_SECRET with zero fallback to SUPABASE_SERVICE_ROLE_KEY and fails closed cleanly', async () => {
    // 1. Entrypoints must NEVER reference SUPABASE_SERVICE_ROLE_KEY for OTP encryption/decryption
    const staffActionEntry = fs.readFileSync(
      path.resolve(process.cwd(), '../../supabase/functions/delivery-staff-action/index.ts'),
      'utf8',
    );
    const getOtpEntry = fs.readFileSync(
      path.resolve(process.cwd(), '../../supabase/functions/get-delivery-otp/index.ts'),
      'utf8',
    );
    expect(staffActionEntry).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(getOtpEntry).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(staffActionEntry).toContain('readDeliveryOtpSecretFromEnv');
    expect(getOtpEntry).toContain('readDeliveryOtpSecretFromEnv');

    // 2. Missing DELIVERY_OTP_SECRET returns null even when SUPABASE_SERVICE_ROLE_KEY is present
    const serviceRoleOnlyEnv: Record<string, string | undefined> = {
      SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_some_service_role_key_must_never_be_used',
    };
    expect(readDeliveryOtpSecretFromEnv((k) => serviceRoleOnlyEnv[k])).toBeNull();

    // 3. Invalid / empty / short secrets are rejected cleanly
    expect(readDeliveryOtpSecretFromEnv(() => '')).toBeNull();
    expect(readDeliveryOtpSecretFromEnv(() => '   ')).toBeNull();
    expect(readDeliveryOtpSecretFromEnv(() => 'too-short-key')).toBeNull();
    expect(
      readDeliveryOtpSecretFromEnv((k) => (k === 'DELIVERY_OTP_SECRET' ? `  ${OTP_SECRET}  ` : undefined)),
    ).toBe(OTP_SECRET);

    const db = createMockDeliveryDb();
    const client = createClient(db);
    const noopSend: GenericExpoSendFn = async ({ messages }) =>
      messages.map(() => ({ status: 'ok' }));
    const adminDeps = {
      requireAuthenticatedUser: async () => ({ user: { id: ADMIN_ID } }),
      createServiceClient: () => client,
      isAuthError: () => false,
      sendToExpo: noopSend,
      sentEventKeys: new Set<string>(),
    };

    await handleManageDeliveryAssignmentRequest(
      makeReq('https://fn.test/manage', { action: 'assign', order_id: ORDER_1_ID, driver_id: DRIVER_1_ID }),
      adminDeps,
    );
    for (const step of ['accept', 'reached_restaurant', 'picked_up'] as const) {
      await handleDeliveryStaffActionRequest(
        makeReq('https://fn.test/action', { action: step, order_id: ORDER_1_ID }),
        {
          requireAuthenticatedUser: async () => ({ user: { id: DRIVER_1_ID } }),
          createServiceClient: () => client,
          isAuthError: () => false,
          getOtpEncryptionSecret: () => null,
          sendToExpo: noopSend,
          sentEventKeys: new Set<string>(),
        },
      );
    }

    // Missing / empty / invalid secret during out_for_delivery fails closed (503) without storing OTP rows
    for (const badSecret of [null, '', '   ', 'short']) {
      const failGen = await handleDeliveryStaffActionRequest(
        makeReq('https://fn.test/action', { action: 'out_for_delivery', order_id: ORDER_1_ID }),
        {
          requireAuthenticatedUser: async () => ({ user: { id: DRIVER_1_ID } }),
          createServiceClient: () => client,
          isAuthError: () => false,
          getOtpEncryptionSecret: () => badSecret,
          sendToExpo: noopSend,
          sentEventKeys: new Set<string>(),
        },
      );
      expect(failGen.status).toBe(503);
      const errBody = (await failGen.json()) as { error?: { code?: string } };
      expect(errBody.error?.code).toBe('OTP_SECRET_UNCONFIGURED');
      expect(db.delivery_otp_secrets).toHaveLength(0);
    }

    // Valid dedicated secret generates OTP -> stored encrypted & hashed -> retrieved with same secret -> verified cleanly
    const dedicatedEnv: Record<string, string | undefined> = {
      DELIVERY_OTP_SECRET: OTP_SECRET,
      SUPABASE_SERVICE_ROLE_KEY: 'different-service-role-key-that-would-fail-decryption',
    };
    const resolveFromEnv = () => readDeliveryOtpSecretFromEnv((k) => dedicatedEnv[k]);

    const outOk = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', { action: 'out_for_delivery', order_id: ORDER_1_ID }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: DRIVER_1_ID } }),
        createServiceClient: () => client,
        isAuthError: () => false,
        getOtpEncryptionSecret: resolveFromEnv,
        sendToExpo: noopSend,
        sentEventKeys: new Set<string>(),
      },
    );
    expect(outOk.status).toBe(200);
    expect(db.delivery_otp_secrets).toHaveLength(1);

    // get-delivery-otp fails closed with 503 if secret is missing/empty/invalid
    for (const badSecret of [null, '', '   ', 'short']) {
      const failGetOtp = await handleGetDeliveryOtpRequest(
        makeReq('https://fn.test/otp', { order_id: ORDER_1_ID }),
        {
          requireAuthenticatedUser: async () => ({ user: { id: CUSTOMER_ID } }),
          createServiceClient: () => client,
          isAuthError: () => false,
          getOtpEncryptionSecret: () => badSecret,
        },
      );
      expect(failGetOtp.status).toBe(503);
      expect(((await failGetOtp.json()) as { error?: { code?: string } }).error?.code).toBe(
        'OTP_SECRET_UNCONFIGURED',
      );
    }

    // Using the same dedicated DELIVERY_OTP_SECRET retrieves plaintext OTP for customer and completes delivery cleanly
    const getOtpOk = await handleGetDeliveryOtpRequest(
      makeReq('https://fn.test/otp', { order_id: ORDER_1_ID }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: CUSTOMER_ID } }),
        createServiceClient: () => client,
        isAuthError: () => false,
        getOtpEncryptionSecret: resolveFromEnv,
      },
    );
    expect(getOtpOk.status).toBe(200);
    const { otp } = (await getOtpOk.json()) as { otp: string };
    expect(otp).toMatch(/^\d{6}$/);

    await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', { action: 'reached_customer', order_id: ORDER_1_ID }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: DRIVER_1_ID } }),
        createServiceClient: () => client,
        isAuthError: () => false,
        getOtpEncryptionSecret: resolveFromEnv,
        sendToExpo: noopSend,
        sentEventKeys: new Set<string>(),
      },
    );

    const completeOk = await handleDeliveryStaffActionRequest(
      makeReq('https://fn.test/action', {
        action: 'complete_with_otp',
        order_id: ORDER_1_ID,
        otp,
      }),
      {
        requireAuthenticatedUser: async () => ({ user: { id: DRIVER_1_ID } }),
        createServiceClient: () => client,
        isAuthError: () => false,
        getOtpEncryptionSecret: resolveFromEnv,
        sendToExpo: noopSend,
        sentEventKeys: new Set<string>(),
      },
    );
    expect(completeOk.status).toBe(200);
    expect(db.orders[0]?.status).toBe('delivered');
  });
});
