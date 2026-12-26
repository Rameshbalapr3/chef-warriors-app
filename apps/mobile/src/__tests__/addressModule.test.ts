import {
  combineAddressLines,
  formatAddressSummary,
  resolveActiveAddress,
  splitAddressLines,
  toAddressLabelOption,
} from '@/services/addressService';
import type { Address } from '@/types/database';

const sampleAddresses: Address[] = [
  {
    id: 'addr-1',
    user_id: 'user-1',
    label: 'Home',
    recipient_name: 'Aarav',
    phone: '+919876543210',
    address_line: 'Flat 201\nGreen Park',
    landmark: 'City Mall',
    locality: 'Bandra',
    city: 'Mumbai',
    state: 'Maharashtra',
    postal_code: '400050',
    delivery_instructions: 'Ring bell once',
    latitude: null,
    longitude: null,
    is_default: false,
    created_at: '',
    updated_at: '',
  },
  {
    id: 'addr-2',
    user_id: 'user-1',
    label: 'Work',
    recipient_name: 'Aarav',
    phone: '+919876543210',
    address_line: 'Floor 4, Tech Tower',
    landmark: null,
    locality: 'BKC',
    city: 'Mumbai',
    state: 'Maharashtra',
    postal_code: '400051',
    delivery_instructions: null,
    latitude: null,
    longitude: null,
    is_default: true,
    created_at: '',
    updated_at: '',
  },
];

describe('addressService helpers', () => {
  it('combines and splits address line 1 and optional line 2 losslessly', () => {
    const combined = combineAddressLines('Flat 201', 'Green Park');
    expect(combined).toBe('Flat 201\nGreen Park');
    expect(splitAddressLines(combined)).toEqual({
      addressLine1: 'Flat 201',
      addressLine2: 'Green Park',
    });
    expect(splitAddressLines('Single Line')).toEqual({
      addressLine1: 'Single Line',
      addressLine2: '',
    });
  });

  it('formats full address summary cleanly without newlines', () => {
    expect(formatAddressSummary(sampleAddresses[0])).toBe(
      'Flat 201, Green Park, Near City Mall, Bandra, Mumbai, Maharashtra - 400050',
    );
  });

  it('resolves selected address first, then default, then first address', () => {
    expect(resolveActiveAddress(sampleAddresses, 'addr-1')?.id).toBe('addr-1');
    expect(resolveActiveAddress(sampleAddresses, 'missing-id')?.id).toBe('addr-2');
    expect(resolveActiveAddress(sampleAddresses, null)?.id).toBe('addr-2');
    expect(resolveActiveAddress([], null)).toBeNull();
  });

  it('normalizes unknown labels to Other', () => {
    expect(toAddressLabelOption('Home')).toBe('Home');
    expect(toAddressLabelOption('Work')).toBe('Work');
    expect(toAddressLabelOption('Parents House')).toBe('Other');
  });
});
