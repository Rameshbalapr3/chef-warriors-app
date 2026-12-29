export type DeliveryStaffRole = 'driver';
export type DeliveryAvailabilityStatus = 'offline' | 'available' | 'busy';

export type DeliveryAssignmentStatus =
  | 'pending_assignment'
  | 'assigned'
  | 'accepted'
  | 'rejected'
  | 'reached_restaurant'
  | 'picked_up'
  | 'out_for_delivery'
  | 'reached_customer'
  | 'delivered'
  | 'failed'
  | 'cancelled';

export const DELIVERY_ASSIGNMENT_STATUS_LABELS: Record<DeliveryAssignmentStatus, string> = {
  pending_assignment: 'Pending Assignment',
  assigned: 'Assigned',
  accepted: 'Accepted',
  rejected: 'Rejected',
  reached_restaurant: 'Reached Restaurant',
  picked_up: 'Picked Up',
  out_for_delivery: 'Out for Delivery',
  reached_customer: 'Reached Customer',
  delivered: 'Delivered',
  failed: 'Delivery Failed',
  cancelled: 'Cancelled',
};

export const ACTIVE_DELIVERY_STATUSES: ReadonlySet<DeliveryAssignmentStatus> = new Set([
  'assigned',
  'accepted',
  'reached_restaurant',
  'picked_up',
  'out_for_delivery',
  'reached_customer',
]);

export const TRACKABLE_LOCATION_DELIVERY_STATUSES: ReadonlySet<DeliveryAssignmentStatus> = new Set([
  'accepted',
  'reached_restaurant',
  'picked_up',
  'out_for_delivery',
  'reached_customer',
]);

export const TERMINAL_OR_UNASSIGNABLE_ORDER_STATUSES: ReadonlySet<string> = new Set([
  'delivered',
  'cancelled',
  'rejected',
  'payment_failed',
  'refund_pending',
  'refunded',
]);

export const VALID_DELIVERY_TRANSITIONS: Record<
  DeliveryAssignmentStatus,
  DeliveryAssignmentStatus[]
> = {
  pending_assignment: ['assigned', 'cancelled'],
  assigned: ['accepted', 'rejected', 'cancelled'],
  accepted: ['reached_restaurant', 'failed', 'cancelled'],
  rejected: ['assigned', 'cancelled'],
  reached_restaurant: ['picked_up', 'failed', 'cancelled'],
  picked_up: ['out_for_delivery', 'failed', 'cancelled'],
  out_for_delivery: ['reached_customer', 'failed', 'cancelled'],
  reached_customer: ['delivered', 'failed', 'cancelled'],
  delivered: [],
  failed: ['assigned', 'cancelled'],
  cancelled: ['assigned'],
};

const DRIVER_ALLOWED_TRANSITIONS: Partial<
  Record<DeliveryAssignmentStatus, DeliveryAssignmentStatus[]>
> = {
  assigned: ['accepted', 'rejected'],
  accepted: ['reached_restaurant', 'failed'],
  reached_restaurant: ['picked_up', 'failed'],
  picked_up: ['out_for_delivery', 'failed'],
  out_for_delivery: ['reached_customer', 'failed'],
  reached_customer: ['delivered', 'failed'],
};

export const ELIGIBLE_ASSIGNMENT_ORDER_STATUSES: ReadonlySet<string> = new Set([
  'accepted',
  'preparing',
  'ready_for_pickup',
]);

export function isDeliveryRole(role: unknown): role is DeliveryStaffRole {
  return role === 'driver';
}

export function isActiveDeliveryAssignmentStatus(status: string | null | undefined): boolean {
  return Boolean(status && ACTIVE_DELIVERY_STATUSES.has(status as DeliveryAssignmentStatus));
}

export function canOrderAcceptDeliveryAssignment(orderStatus: string): {
  ok: boolean;
  code?: string;
  message?: string;
} {
  if (orderStatus === 'placed') {
    return {
      ok: false,
      code: 'ORDER_NOT_ACCEPTED',
      message: 'Accept the order in the kitchen before assigning a delivery partner.',
    };
  }
  if (orderStatus === 'out_for_delivery') {
    return {
      ok: false,
      code: 'ORDER_ALREADY_DISPATCHED',
      message: 'Orders already marked "Out for Delivery" cannot be newly assigned here.',
    };
  }
  if (!ELIGIBLE_ASSIGNMENT_ORDER_STATUSES.has(orderStatus)) {
    return {
      ok: false,
      code: 'ORDER_NOT_ASSIGNABLE',
      message: `Orders in "${orderStatus}" status cannot be assigned for delivery.`,
    };
  }
  return { ok: true };
}

export function canReassignDeliveryStatus(status: DeliveryAssignmentStatus): boolean {
  return (
    status === 'pending_assignment' ||
    status === 'assigned' ||
    status === 'accepted' ||
    status === 'rejected' ||
    status === 'reached_restaurant' ||
    status === 'failed' ||
    status === 'cancelled'
  );
}

export function validateDeliveryStaffTransition(params: {
  currentStatus: DeliveryAssignmentStatus;
  nextStatus: DeliveryAssignmentStatus;
  orderStatus: string;
  reason?: string | null;
}): { ok: true } | { ok: false; code: string; status: number; message: string } {
  const { currentStatus, nextStatus, orderStatus, reason } = params;

  if (currentStatus === nextStatus) {
    return {
      ok: false,
      code: 'INVALID_DELIVERY_TRANSITION',
      status: 409,
      message: `Delivery is already "${DELIVERY_ASSIGNMENT_STATUS_LABELS[currentStatus]}".`,
    };
  }

  const allowedForDriver = DRIVER_ALLOWED_TRANSITIONS[currentStatus] ?? [];
  if (!allowedForDriver.includes(nextStatus)) {
    return {
      ok: false,
      code: 'INVALID_DELIVERY_TRANSITION',
      status: 409,
      message: `Cannot transition delivery from "${DELIVERY_ASSIGNMENT_STATUS_LABELS[currentStatus]}" to "${DELIVERY_ASSIGNMENT_STATUS_LABELS[nextStatus]}".`,
    };
  }

  if (TERMINAL_OR_UNASSIGNABLE_ORDER_STATUSES.has(orderStatus)) {
    return {
      ok: false,
      code: 'ORDER_CLOSED',
      status: 409,
      message: `Order is already "${orderStatus}" and can no longer progress in delivery.`,
    };
  }

  if (nextStatus === 'picked_up' && orderStatus !== 'ready_for_pickup') {
    return {
      ok: false,
      code: 'ORDER_NOT_READY_FOR_PICKUP',
      status: 409,
      message:
        'Kitchen has not marked this order "Ready for Pickup" yet. Confirm pickup once kitchen handoff is ready.',
    };
  }

  if ((nextStatus === 'rejected' || nextStatus === 'failed') && (!reason || reason.trim().length < 3)) {
    return {
      ok: false,
      code: 'REASON_REQUIRED',
      status: 400,
      message:
        nextStatus === 'rejected'
          ? 'Please provide a rejection reason (minimum 3 characters).'
          : 'Please provide a delivery failure reason (minimum 3 characters).',
    };
  }

  return { ok: true };
}

export function extractCoordinatePair(
  lat: unknown,
  lng: unknown,
): { latitude: number; longitude: number } | null {
  if (!isValidCoordinatePair(lat, lng)) {
    return null;
  }
  return {
    latitude: lat as number,
    longitude: lng as number,
  };
}

export function isValidCoordinatePair(
  lat: unknown,
  lng: unknown,
): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function calculateHaversineKm(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(toLat - fromLat);
  const dLng = toRad(toLng - fromLng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(fromLat)) *
      Math.cos(toRad(toLat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function estimateDeliveryMinutesFromDistance(distanceKm: number | null): number | null {
  if (distanceKm === null || !Number.isFinite(distanceKm) || distanceKm < 0) {
    return null;
  }
  // Conservative urban two-wheeler average ~22 km/h + 3 min handoff buffer
  const travelMinutes = Math.ceil((distanceKm / 22) * 60);
  return Math.max(3, travelMinutes + 3);
}

// ----------------------------------------------------------------------------
// Portable Cryptographic Primitives (FIPS 180-4 SHA-256 + CSPRNG)
// Works identically in Deno, Node, Jest/JSDOM, and React Native without Node-only imports.
// ----------------------------------------------------------------------------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8ToBytes(input: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input);
  }
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return new Uint8Array(bytes);
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

export function sha256Bytes(data: Uint8Array): Uint8Array {
  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(7, w[i - 15]!) ^ rotr(18, w[i - 15]!) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(17, w[i - 2]!) ^ rotr(19, w[i - 2]!) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, h0, false);
  outView.setUint32(4, h1, false);
  outView.setUint32(8, h2, false);
  outView.setUint32(12, h3, false);
  outView.setUint32(16, h4, false);
  outView.setUint32(20, h5, false);
  outView.setUint32(24, h6, false);
  outView.setUint32(28, h7, false);
  return out;
}

export function hmacSha256Bytes(keyBytes: Uint8Array, messageBytes: Uint8Array): Uint8Array {
  const blockSize = 64;
  const k = keyBytes.length > blockSize ? sha256Bytes(keyBytes) : keyBytes;
  const oKeyPad = new Uint8Array(blockSize);
  const iKeyPad = new Uint8Array(blockSize);
  for (let i = 0; i < blockSize; i += 1) {
    const kb = k[i] ?? 0;
    oKeyPad[i] = kb ^ 0x5c;
    iKeyPad[i] = kb ^ 0x36;
  }
  const inner = new Uint8Array(blockSize + messageBytes.length);
  inner.set(iKeyPad, 0);
  inner.set(messageBytes, blockSize);
  const innerHash = sha256Bytes(inner);

  const outer = new Uint8Array(blockSize + innerHash.length);
  outer.set(oKeyPad, 0);
  outer.set(innerHash, blockSize);
  return sha256Bytes(outer);
}

function getRandomBytes(length: number): Uint8Array {
  const buf = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(buf);
    return buf;
  }
  throw new Error('Secure random generator (crypto.getRandomValues) is unavailable.');
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function generateDeliveryOtp(digits = 6): string {
  const max = Math.pow(10, digits);
  const min = Math.pow(10, digits - 1);
  const range = max - min;
  // Rejection sampling eliminates modulo bias over 32-bit unsigned ints
  const limit = Math.floor(0x100000000 / range) * range;
  while (true) {
    const bytes = getRandomBytes(4);
    const val =
      ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0;
    if (val < limit) {
      return String(min + (val % range));
    }
  }
}

export function generateOtpSalt(): string {
  return bytesToHex(getRandomBytes(16));
}

export function hashDeliveryOtp(otp: string, salt: string): string {
  const normalized = otp.trim();
  return bytesToHex(hmacSha256Bytes(utf8ToBytes(salt), utf8ToBytes(`cw-delivery-otp:${normalized}`)));
}

export const MIN_DELIVERY_OTP_SECRET_LENGTH = 16;

/**
 * Validates and returns a dedicated delivery OTP secret.
 * Rejects empty, whitespace-only, or short values and intentionally avoids
 * falling back to `SUPABASE_SERVICE_ROLE_KEY` or other database credentials.
 */
export function resolveDeliveryOtpSecret(rawSecret: string | null | undefined): string | null {
  if (typeof rawSecret !== 'string') return null;
  const trimmed = rawSecret.trim();
  if (trimmed.length < MIN_DELIVERY_OTP_SECRET_LENGTH) {
    return null;
  }
  return trimmed;
}

export function readDeliveryOtpSecretFromEnv(
  getEnv: (name: string) => string | undefined,
): string | null {
  return resolveDeliveryOtpSecret(getEnv('DELIVERY_OTP_SECRET'));
}

export function encryptOtpForCustomer(params: {
  otp: string;
  assignmentId: string;
  orderId: string;
  serverSecret: string;
}): string {
  const iv = getRandomBytes(16);
  const plainBytes = utf8ToBytes(params.otp.trim());
  const masterKey = sha256Bytes(utf8ToBytes(params.serverSecret));
  const streamKey = hmacSha256Bytes(
    masterKey,
    utf8ToBytes(`enc:${params.assignmentId}:${params.orderId}:${bytesToHex(iv)}`),
  );
  const cipher = new Uint8Array(plainBytes.length);
  for (let i = 0; i < plainBytes.length; i += 1) {
    cipher[i] = plainBytes[i]! ^ streamKey[i % streamKey.length]!;
  }
  const tag = hmacSha256Bytes(
    masterKey,
    utf8ToBytes(`mac:${params.assignmentId}:${params.orderId}:${bytesToHex(iv)}:${bytesToHex(cipher)}`),
  );
  return `v1:${bytesToHex(iv)}:${bytesToHex(cipher)}:${bytesToHex(tag)}`;
}

export function decryptOtpForCustomer(params: {
  ciphertext: string;
  assignmentId: string;
  orderId: string;
  serverSecret: string;
}): string | null {
  const parts = params.ciphertext.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;
  const [, ivHex, cipherHex, tagHex] = parts;
  if (!ivHex || !cipherHex || !tagHex) return null;

  const masterKey = sha256Bytes(utf8ToBytes(params.serverSecret));
  const expectedTag = bytesToHex(
    hmacSha256Bytes(
      masterKey,
      utf8ToBytes(`mac:${params.assignmentId}:${params.orderId}:${ivHex}:${cipherHex}`),
    ),
  );
  if (!constantTimeEqual(expectedTag, tagHex)) {
    return null;
  }

  const streamKey = hmacSha256Bytes(
    masterKey,
    utf8ToBytes(`enc:${params.assignmentId}:${params.orderId}:${ivHex}`),
  );
  const cipher = hexToBytes(cipherHex);
  const plain = new Uint8Array(cipher.length);
  for (let i = 0; i < cipher.length; i += 1) {
    plain[i] = cipher[i]! ^ streamKey[i % streamKey.length]!;
  }
  return new TextDecoder().decode(plain);
}
