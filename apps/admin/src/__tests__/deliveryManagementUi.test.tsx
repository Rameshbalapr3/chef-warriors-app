import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import DeliveryManagementPage from '@/app/deliveries/page';
import { useAdminAuth } from '@/features/auth/AdminAuthContext';
import {
  assignOrReassignDelivery,
  cancelDeliveryAssignment,
  fetchAdminDeliveryOverview,
} from '@/services/deliveryAdminService';

const mockReplace = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
  usePathname: () => '/deliveries',
}));

jest.mock('@/features/auth/AdminAuthContext', () => ({
  useAdminAuth: jest.fn(),
}));

jest.mock('@/lib/env', () => ({
  isAdminSupabaseConfigured: () => false,
}));

jest.mock('@/services/deliveryAdminService', () => ({
  fetchAdminDeliveryOverview: jest.fn(),
  assignOrReassignDelivery: jest.fn(),
  cancelDeliveryAssignment: jest.fn(),
  updateDeliveryStaffStatus: jest.fn(),
  fetchDeliveryHistory: jest.fn(),
}));

const mockUseAdminAuth = useAdminAuth as jest.Mock;
const mockFetchOverview = fetchAdminDeliveryOverview as jest.Mock;
const mockAssign = assignOrReassignDelivery as jest.Mock;
const mockCancel = cancelDeliveryAssignment as jest.Mock;

describe('Admin Delivery Management UI', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetchOverview.mockResolvedValue({
      stats: {
        availableStaff: 1,
        busyStaff: 0,
        offlineStaff: 1,
        awaitingAssignment: 1,
        activeDeliveries: 0,
        completedDeliveries: 0,
        failedDeliveries: 0,
      },
      staffMembers: [
        {
          user_id: 'drv-1',
          full_name: 'Vikram Rider',
          phone: '+919876500001',
          email: 'vikram@cw.test',
          role: 'driver',
          availability_status: 'available',
          is_active: true,
          vehicle_type: 'Scooter',
          vehicle_number: 'MH01CW1010',
          active_order_id: null,
          current_latitude: null,
          current_longitude: null,
          location_updated_at: null,
          last_active_at: null,
        },
        {
          user_id: 'drv-2',
          full_name: 'Arjun Rider',
          phone: '+919876500002',
          email: 'arjun@cw.test',
          role: 'driver',
          availability_status: 'offline',
          is_active: true,
          vehicle_type: 'Bike',
          vehicle_number: null,
          active_order_id: null,
          current_latitude: null,
          current_longitude: null,
          location_updated_at: null,
          last_active_at: null,
        },
      ],
      awaitingOrders: [
        {
          order: {
            id: 'ord-1',
            order_number: 'CW-20261229-DEL001',
            user_id: 'cust-1',
            status: 'ready_for_pickup',
            payment_method: 'cod',
            payment_status: 'cod_pending',
            address_snapshot: {
              recipient_name: 'Aarav',
              phone: '+919900000002',
              address_line: '42 Marine Drive',
              locality: 'Fort',
              city: 'Mumbai',
              state: 'Maharashtra',
              postal_code: '400001',
            },
            customer_name: 'Aarav',
            customer_phone: '+919900000002',
            notes: null,
            coupon_code: null,
            subtotal_paise: 30000,
            discount_paise: 0,
            delivery_fee_paise: 3000,
            packaging_fee_paise: 1000,
            tax_paise: 1550,
            total_paise: 35550,
            currency: 'INR',
            cancellation_reason: null,
            rejection_reason: null,
            placed_at: new Date().toISOString(),
            accepted_at: null,
            preparing_at: null,
            ready_at: null,
            out_for_delivery_at: null,
            delivered_at: null,
            cancelled_at: null,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          assignment: null,
          computed_distance_km: 1.5,
          computed_eta_minutes: 8,
          latest_location: null,
        },
      ],
      activeDeliveries: [],
      completedDeliveries: [],
      failedDeliveries: [],
    });
  });

  it('blocks kitchen_staff from admin-only Delivery Management page', () => {
    mockUseAdminAuth.mockReturnValue({
      staffProfile: {
        id: 'kitchen-1',
        full_name: 'Chef',
        role: 'kitchen_staff',
      },
      isLoading: false,
      authError: null,
      signOut: jest.fn(),
    });

    render(<DeliveryManagementPage />);
    expect(screen.getByText(/Administrator Permission Required/i)).toBeInTheDocument();
  });

  it('renders KPIs, awaiting order, and submits driver assignment as admin', async () => {
    mockUseAdminAuth.mockReturnValue({
      staffProfile: {
        id: 'admin-1',
        full_name: 'Admin User',
        role: 'admin',
      },
      isLoading: false,
      authError: null,
      signOut: jest.fn(),
    });

    mockAssign.mockResolvedValue({ assignment: { id: 'a1' }, action: 'assigned' });
    mockCancel.mockResolvedValue({ id: 'a1', status: 'cancelled' });

    render(<DeliveryManagementPage />);

    expect(await screen.findByText('CW-20261229-DEL001')).toBeInTheDocument();
    expect(screen.getByText(/1\.5 km/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Assign Driver/i }));
    expect(screen.getByRole('dialog', { name: /Assign Delivery Partner/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Confirm Assignment/i }));
    await waitFor(() => {
      expect(mockAssign).toHaveBeenCalledWith({
        orderId: 'ord-1',
        driverId: 'drv-1',
        notes: null,
      });
    });

    // Switch to Delivery Staff tab & filter by availability
    fireEvent.click(screen.getByRole('button', { name: /Delivery Staff \(2\)/i }));
    expect(screen.getByText('Vikram Rider')).toBeInTheDocument();
    expect(screen.getByText('Arjun Rider')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Available \(1\)/i }));
    expect(screen.getByText('Vikram Rider')).toBeInTheDocument();
    expect(screen.queryByText('Arjun Rider')).not.toBeInTheDocument();

    // Clicking Awaiting Assignment KPI switches back to awaiting queue with Call Customer link
    fireEvent.click(screen.getByRole('button', { name: /Awaiting Assignment 1 Ready for pickup/i }));
    expect(screen.getByRole('link', { name: /Call Customer/i })).toHaveAttribute(
      'href',
      'tel:+919900000002',
    );
  });
});
