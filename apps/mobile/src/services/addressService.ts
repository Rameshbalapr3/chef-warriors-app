import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { ADDRESS_LABELS, type AddressFormValues, type AddressLabelOption } from '@/schemas/address';
import type { Address } from '@/types/database';

const ADDRESS_COLUMNS =
  'id, user_id, label, recipient_name, phone, address_line, landmark, locality, city, state, postal_code, delivery_instructions, latitude, longitude, is_default, created_at, updated_at';

export function splitAddressLines(storedAddressLine: string): {
  addressLine1: string;
  addressLine2: string;
} {
  const parts = storedAddressLine.split('\n');
  return {
    addressLine1: parts[0] ?? '',
    addressLine2: parts.slice(1).join(', '),
  };
}

export function combineAddressLines(addressLine1: string, addressLine2?: string): string {
  const line1 = addressLine1.trim();
  const line2 = (addressLine2 ?? '').trim();
  return line2 ? `${line1}\n${line2}` : line1;
}

export function toAddressLabelOption(label: string): AddressLabelOption {
  return (ADDRESS_LABELS as readonly string[]).includes(label)
    ? (label as AddressLabelOption)
    : 'Other';
}

export function formatAddressSummary(addr: Address): string {
  const line = addr.address_line.replace(/\n+/g, ', ');
  const landmark = addr.landmark ? `, Near ${addr.landmark}` : '';
  return `${line}${landmark}, ${addr.locality}, ${addr.city}, ${addr.state} - ${addr.postal_code}`;
}

export function resolveActiveAddress(
  addresses: Address[],
  selectedAddressId: string | null,
): Address | null {
  if (addresses.length === 0) return null;
  if (selectedAddressId) {
    const matched = addresses.find((a) => a.id === selectedAddressId);
    if (matched) return matched;
  }
  return addresses.find((a) => a.is_default) ?? addresses[0];
}

export async function fetchAddresses(userId: string): Promise<Address[]> {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await supabase
    .from('addresses')
    .select(ADDRESS_COLUMNS)
    .eq('user_id', userId)
    .order('is_default', { ascending: false })
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as Address[];
}

export async function fetchAddressById(userId: string, addressId: string): Promise<Address | null> {
  if (!isSupabaseConfigured()) return null;
  const { data, error } = await supabase
    .from('addresses')
    .select(ADDRESS_COLUMNS)
    .eq('id', addressId)
    .eq('user_id', userId)
    .maybeSingle<Address>();
  if (error) throw error;
  return data;
}

export async function saveAddress(
  userId: string,
  values: AddressFormValues,
  addressId?: string,
): Promise<Address> {
  const payload = {
    user_id: userId,
    label: values.label,
    recipient_name: values.recipientName.trim(),
    phone: values.phone.trim(),
    address_line: combineAddressLines(values.addressLine1, values.addressLine2),
    landmark: values.landmark?.trim() || null,
    locality: values.locality.trim(),
    city: values.city.trim(),
    state: values.state.trim(),
    postal_code: values.postalCode.trim(),
    delivery_instructions: values.deliveryInstructions?.trim() || null,
    latitude: typeof values.latitude === 'number' ? values.latitude : null,
    longitude: typeof values.longitude === 'number' ? values.longitude : null,
    is_default: values.isDefault,
  };

  if (addressId) {
    const { data, error } = await supabase
      .from('addresses')
      .update(payload)
      .eq('id', addressId)
      .eq('user_id', userId)
      .select(ADDRESS_COLUMNS)
      .single<Address>();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from('addresses')
    .insert(payload)
    .select(ADDRESS_COLUMNS)
    .single<Address>();
  if (error) throw error;
  return data;
}

export async function setDefaultAddress(userId: string, addressId: string): Promise<Address> {
  const { data, error } = await supabase
    .from('addresses')
    .update({ is_default: true })
    .eq('id', addressId)
    .eq('user_id', userId)
    .select(ADDRESS_COLUMNS)
    .single<Address>();
  if (error) throw error;
  return data;
}

export async function deleteAddress(userId: string, addressId: string): Promise<void> {
  const { error } = await supabase
    .from('addresses')
    .delete()
    .eq('id', addressId)
    .eq('user_id', userId);
  if (error) throw error;
}
