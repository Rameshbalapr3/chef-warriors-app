import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import RestaurantSettingsPage from '@/app/settings/page';
import type { AdminRestaurantSettings } from '@/lib/settingsValidation';
import * as settingsService from '@/services/settingsService';
import type { StaffProfile } from '@/types/admin';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/settings',
}));

let mockProfile: StaffProfile = {
  id: 'admin-1',
  full_name: 'Chef Admin',
  phone: '+919900000001',
  email: 'admin@chefwarriors.example',
  role: 'admin',
  created_at: '',
  updated_at: '',
};

jest.mock('@/features/auth/AdminAuthContext', () => ({
  useAdminAuth: () => ({
    session: { access_token: 'tok' },
    staffProfile: mockProfile,
    isLoading: false,
    authError: null,
    signOut: jest.fn(),
  }),
}));

jest.mock('@/services/settingsService', () => ({
  fetchAdminRestaurantSettings: jest.fn(),
  saveAdminRestaurantSettings: jest.fn(),
  uploadRestaurantLogo: jest.fn(),
}));

const sampleSettings: AdminRestaurantSettings = {
  id: 'set-1',
  singleton_key: true,
  name: 'Chef Warriors (Dev)',
  tagline: 'Sample Kitchen',
  logo_url: null,
  banner_url: null,
  branch_name: 'Main Branch',
  address_line: '100 Sample High Street',
  locality: 'Fort',
  city: 'Mumbai',
  state: 'Maharashtra',
  postal_code: '400001',
  country: 'IN',
  latitude: 18.9322,
  longitude: 72.8264,
  gst_number: null,
  is_active: true,
  timezone: 'Asia/Kolkata',
  currency: 'INR',
  is_open_override: true,
  accepting_orders: true,
  opening_hours: {
    mon: { open: '11:00', close: '23:00', closed: false },
    tue: { open: '11:00', close: '23:00', closed: false },
    wed: { open: '11:00', close: '23:00', closed: false },
    thu: { open: '11:00', close: '23:00', closed: false },
    fri: { open: '11:00', close: '23:00', closed: false },
    sat: { open: '11:00', close: '23:00', closed: false },
    sun: { open: '11:00', close: '23:00', closed: false },
  },
  holiday_closures: [],
  delivery_enabled: true,
  min_order_paise: 15000,
  base_delivery_fee_paise: 3000,
  free_delivery_above_paise: 49900,
  packaging_fee_paise: 1000,
  delivery_radius_km: 8,
  estimated_prep_minutes: 20,
  estimated_delivery_minutes: 35,
  serviceable_postal_codes: ['400001'],
  delivery_zones: [
    { id: 'z1', name: 'Fort Core', postal_codes: ['400001'], fee_paise: 2500, is_active: true },
  ],
  tax_rate_bps: 500,
  tax_inclusive: false,
  cod_enabled: true,
  cod_max_order_paise: 200000,
  online_payment_enabled: false,
  support_phone: '+91-0000000000',
  support_whatsapp: null,
  support_email: 'support@example.invalid',
  privacy_policy_url: null,
  terms_url: null,
  refund_policy_text: null,
};

describe('Admin Restaurant Settings Page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockProfile = { ...mockProfile, role: 'admin' };
    (settingsService.fetchAdminRestaurantSettings as jest.Mock).mockResolvedValue(sampleSettings);
    (settingsService.saveAdminRestaurantSettings as jest.Mock).mockImplementation(async (data) => ({
      ...sampleSettings,
      ...data,
    }));
  });

  it('blocks kitchen_staff from accessing Restaurant Settings', () => {
    mockProfile = { ...mockProfile, role: 'kitchen_staff' };
    render(<RestaurantSettingsPage />);
    expect(screen.getByRole('alert')).toHaveTextContent(/Administrator Permission Required/i);
    expect(settingsService.fetchAdminRestaurantSettings).not.toHaveBeenCalled();
  });

  it('renders all 6 settings sections, tracks unsaved changes, and saves validated configuration', async () => {
    render(<RestaurantSettingsPage />);

    await waitFor(() =>
      expect(screen.getByDisplayValue('Chef Warriors (Dev)')).toBeInTheDocument(),
    );

    expect(screen.getByText('1. Restaurant Profile')).toBeInTheDocument();
    expect(screen.getByText(/2\. Opening Hours/i)).toBeInTheDocument();
    expect(screen.getByText('3. Delivery Configuration')).toBeInTheDocument();
    expect(screen.getByText(/4\. Delivery Zones/i)).toBeInTheDocument();
    expect(screen.getByText(/5\. Tax & Packaging/i)).toBeInTheDocument();
    expect(screen.getByText('6. Payment Settings')).toBeInTheDocument();
    expect(screen.getByText('Coming Soon')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Restaurant Name'), {
      target: { value: 'Chef Warriors Kitchen' },
    });
    fireEvent.change(screen.getByLabelText('WhatsApp Support'), {
      target: { value: '+919876543210' },
    });
    fireEvent.change(screen.getByLabelText('Privacy Policy URL'), {
      target: { value: 'https://chefwarriors.example/privacy' },
    });
    fireEvent.change(screen.getByLabelText('Terms & Conditions URL'), {
      target: { value: 'https://chefwarriors.example/terms' },
    });
    fireEvent.change(screen.getByLabelText(/Refund & Cancellation Policy/i), {
      target: { value: 'Refunds processed within 5 business days.' },
    });
    expect(screen.getByText('Unsaved Changes')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() =>
      expect(settingsService.saveAdminRestaurantSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Chef Warriors Kitchen',
          support_whatsapp: '+919876543210',
          privacy_policy_url: 'https://chefwarriors.example/privacy',
          terms_url: 'https://chefwarriors.example/terms',
          refund_policy_text: 'Refunds processed within 5 business days.',
          online_payment_enabled: false,
        }),
      ),
    );
    expect(screen.getByRole('status')).toHaveTextContent(/saved successfully/i);
  });
});
