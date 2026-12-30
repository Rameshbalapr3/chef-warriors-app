import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import RestaurantSettingsPage from '@/app/settings/page';
import { extractLatLngFromGoogleMapsUrl } from '@/components/settings/settingsHelpers';
import type { AdminRestaurantSettings } from '@/lib/settingsValidation';
import * as settingsService from '@/services/settingsService';
import type { StaffProfile } from '@/types/admin';

jest.setTimeout(15000);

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

  it('starts directly in the 4-step guided flow, guides incomplete setup, and saves cleanly', async () => {
    (settingsService.fetchAdminRestaurantSettings as jest.Mock).mockResolvedValueOnce({
      ...sampleSettings,
      support_phone: null,
      delivery_zones: [],
      serviceable_postal_codes: [],
    });

    render(<RestaurantSettingsPage />);

    await waitFor(() =>
      expect(screen.getByDisplayValue('Chef Warriors (Dev)')).toBeInTheDocument(),
    );

    // Starts in Step 1 directly without clutter
    expect(screen.getByText('Step 1: Your Hotel Details')).toBeInTheDocument();
    expect(screen.getByText(/Next to finish \(3\/5 ready\)/i)).toBeInTheDocument();

    // Fill phone & paste Google Maps link
    fireEvent.change(screen.getByLabelText('Contact Phone'), {
      target: { value: '+919876500001' },
    });
    fireEvent.change(screen.getByLabelText('Paste Google Maps Link (Optional)'), {
      target: { value: 'https://www.google.com/maps/@13.0827,80.2707,17z' },
    });
    expect(screen.getByText(/Pin saved from link/i)).toBeInTheDocument();

    // Step 2: Timings & quick preset
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));
    expect(screen.getByText(/Step 2: Shop Open & Close Timings/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /All Days 8 AM – 10 PM/i }));
    expect(screen.getByLabelText('Sunday open time')).toHaveValue('08:00');

    // Step 3: Delivery & PINs
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));
    expect(screen.getByText(/Step 3: Delivery & Area PIN Codes/i)).toBeInTheDocument();

    // Step 4: Tax & Payment + live bill preview
    fireEvent.click(screen.getByRole('button', { name: /Next Step/i }));
    expect(screen.getByText(/Step 4: GST Bill & Cash on Delivery/i)).toBeInTheDocument();
    const preview = screen.getByLabelText('Sample Customer Bill Preview');
    expect(preview).toHaveTextContent('₹250.00');
    fireEvent.click(screen.getByRole('button', { name: /5% GST Inside Price/i }));
    expect(preview).toHaveTextContent('₹240.00');

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() =>
      expect(settingsService.saveAdminRestaurantSettings).toHaveBeenCalledWith(
        expect.objectContaining({
          support_phone: '+919876500001',
          latitude: 13.0827,
          longitude: 80.2707,
          tax_rate_bps: 500,
          tax_inclusive: true,
        }),
      ),
    );
    expect(screen.getByRole('status')).toHaveTextContent(/saved successfully/i);
  });

  it('supports switching to All Settings mode, tracking unsaved changes, discarding, and saving', async () => {
    render(<RestaurantSettingsPage />);

    await waitFor(() =>
      expect(screen.getByDisplayValue('Chef Warriors (Dev)')).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole('button', { name: 'All Settings' }));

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
    expect(screen.getByText('Unsaved Changes')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => {
      expect(screen.queryByText('Unsaved Changes')).not.toBeInTheDocument();
    });
    expect(screen.getByLabelText('Restaurant Name')).toHaveValue('Chef Warriors (Dev)');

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

    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    await waitFor(() =>
      expect(settingsService.saveAdminRestaurantSettings).toHaveBeenCalledWith(
        expect.objectContaining({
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

  it('extracts coordinates from Google Maps share URLs safely', () => {
    expect(
      extractLatLngFromGoogleMapsUrl('https://www.google.com/maps/@13.0827,80.2707,17z'),
    ).toEqual({ lat: 13.0827, lng: 80.2707 });
    expect(
      extractLatLngFromGoogleMapsUrl('https://maps.google.com/?q=18.9322,72.8264'),
    ).toEqual({ lat: 18.9322, lng: 72.8264 });
    expect(
      extractLatLngFromGoogleMapsUrl(
        'https://www.google.com/maps/place/Kitchen/data=!3d12.9716!4d77.5946',
      ),
    ).toEqual({ lat: 12.9716, lng: 77.5946 });
    expect(extractLatLngFromGoogleMapsUrl('https://example.com/not-a-map')).toBeNull();
  });
});
