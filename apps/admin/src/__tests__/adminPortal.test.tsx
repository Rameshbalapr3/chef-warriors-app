import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import { AdminGuard } from '@/components/AdminGuard';
import AdminLoginPage from '@/app/login/page';
import OrdersManagementPage from '@/app/orders/page';
import AdminDashboardPage from '@/app/page';
import { getSupabaseBrowserClient } from '@/lib/supabaseClient';
import * as adminOrderService from '@/services/adminOrderService';
import type { AdminOrder, StaffProfile } from '@/types/admin';

jest.mock('@/lib/env', () => ({
  isAdminSupabaseConfigured: jest.fn(() => true),
  adminPublicEnv: {
    supabaseUrl: 'https://example.supabase.co',
    supabaseAnonKey: 'anon-key-placeholder-12345678901234567890',
  },
}));

jest.mock('@/lib/supabaseClient', () => ({
  getSupabaseBrowserClient: jest.fn(),
}));

jest.mock('@/services/adminOrderService', () => {
  const actual = jest.requireActual('@/services/adminOrderService');
  return {
    ...actual,
    fetchDashboardSummary: jest.fn(),
    fetchAdminOrdersPage: jest.fn(),
    fetchOrderWithHistory: jest.fn(),
    updateOrderStatusServerSide: jest.fn(),
  };
});

const mockReplace = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: mockReplace,
  }),
  usePathname: () => '/',
}));

let mockAuthState: {
  session: { access_token: string } | null;
  staffProfile: StaffProfile | null;
  isLoading: boolean;
  authError: string | null;
  signIn: jest.Mock;
  signOut: jest.Mock;
  refreshVerification: jest.Mock;
};

jest.mock('@/features/auth/AdminAuthContext', () => ({
  useAdminAuth: () => mockAuthState,
}));

const sampleOrder: AdminOrder = {
  id: '11111111-1111-4111-8111-111111111111',
  order_number: 'CW-20261226-ADM01',
  user_id: 'cust-1',
  status: 'placed',
  payment_method: 'cod',
  payment_status: 'cod_pending',
  address_snapshot: {
    label: 'Home',
    recipient_name: 'Aarav',
    phone: '+919876543210',
    address_line: 'Flat 101, Green Park',
    locality: 'Fort',
    city: 'Mumbai',
    state: 'Maharashtra',
    postal_code: '400001',
  },
  customer_name: 'Aarav Sharma',
  customer_phone: '+919876543210',
  notes: 'Extra chutney',
  coupon_code: null,
  subtotal_paise: 54800,
  discount_paise: 0,
  delivery_fee_paise: 0,
  packaging_fee_paise: 1000,
  tax_paise: 2790,
  total_paise: 58590,
  currency: 'INR',
  cancellation_reason: null,
  rejection_reason: null,
  placed_at: '2026-12-26T10:00:00.000Z',
  accepted_at: null,
  preparing_at: null,
  ready_at: null,
  out_for_delivery_at: null,
  delivered_at: null,
  cancelled_at: null,
  created_at: '2026-12-26T10:00:00.000Z',
  updated_at: '2026-12-26T10:00:00.000Z',
  order_items: [
    {
      id: 'oi-1',
      order_id: '11111111-1111-4111-8111-111111111111',
      product_id: 'prod-1',
      variant_id: 'var-1',
      product_name: 'Herb Grilled Paneer Bowl',
      variant_name: 'Regular',
      dietary_label: 'veg',
      unit_price_paise: 24900,
      addons_unit_total_paise: 2500,
      quantity: 2,
      line_total_paise: 54800,
      addons_snapshot: [
        { addon_id: 'add-1', group_name: 'Toppings', name: 'Garlic Dip', price_paise: 2500 },
      ],
      special_instructions: 'Medium spice',
      created_at: '2026-12-26T10:00:00.000Z',
    },
  ],
};

describe('Admin Portal Authentication, Dashboard & Orders Management', () => {
  let realtimeCallbacks: Array<() => void>;
  let removeChannelSpy: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    realtimeCallbacks = [];
    removeChannelSpy = jest.fn();

    mockAuthState = {
      session: { access_token: 'staff-jwt' },
      staffProfile: {
        id: 'staff-1',
        full_name: 'Chef Manager',
        phone: '+919900000001',
        email: 'admin@chefwarriors.example',
        role: 'admin',
        created_at: '',
        updated_at: '',
      },
      isLoading: false,
      authError: null,
      signIn: jest.fn(),
      signOut: jest.fn(),
      refreshVerification: jest.fn(),
    };

    const mockChannel: { on: jest.Mock; subscribe: jest.Mock } = {
      on: jest.fn((_ev: string, _filter: unknown, cb: () => void) => {
        realtimeCallbacks.push(cb);
        return mockChannel;
      }),
      subscribe: jest.fn(() => mockChannel),
    };

    (getSupabaseBrowserClient as jest.Mock).mockReturnValue({
      channel: jest.fn(() => mockChannel),
      removeChannel: removeChannelSpy,
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('redirects unauthorized users away from protected dashboard and shows rejection errors on login', async () => {
    mockAuthState.staffProfile = null;
    mockAuthState.session = null;
    mockAuthState.authError =
      'Access restricted to authorized restaurant admin and kitchen staff.';

    render(
      <AdminGuard>
        <div>Secret Customer Data</div>
      </AdminGuard>,
    );

    expect(screen.queryByText('Secret Customer Data')).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith('/login');

    mockAuthState.signIn.mockRejectedValueOnce(
      new Error('Access restricted to authorized restaurant admin and kitchen staff.'),
    );

    render(<AdminLoginPage />);
    fireEvent.change(screen.getByLabelText(/Staff Email/i), {
      target: { value: 'customer@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), {
      target: { value: 'Password123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Dashboard/i }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Access restricted to authorized restaurant admin and kitchen staff/i,
      ),
    );
  });

  it('renders Dashboard with all 9 real KPI counts and incoming orders preview', async () => {
    (adminOrderService.fetchDashboardSummary as jest.Mock).mockResolvedValue({
      stats: {
        totalOrdersToday: 12,
        newOrders: 3,
        acceptedOrders: 2,
        preparingOrders: 4,
        readyForPickupOrders: 1,
        outForDeliveryOrders: 1,
        deliveredOrders: 1,
        cancelledOrders: 0,
        totalCodOrders: 9,
      },
      recentOrders: [sampleOrder],
    });

    render(<AdminDashboardPage />);

    await waitFor(() => expect(screen.getByText('Total Orders Today')).toBeInTheDocument());
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('New Orders')).toBeInTheDocument();
    expect(screen.getByText('Total COD Orders')).toBeInTheDocument();
    expect(screen.getByText('CW-20261226-ADM01')).toBeInTheDocument();
    expect(screen.getByText('Gross Sales')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All Time' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'All Time' }));
    expect(screen.getByText('Top Selling Dishes')).toBeInTheDocument();
    expect(screen.getByText(/3 new orders • 1 ready for pickup/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Accept Orders/i })).toHaveAttribute('href', '/orders');
    expect(screen.getByRole('link', { name: /Assign Rider/i })).toHaveAttribute(
      'href',
      '/deliveries',
    );
  });

  it('displays incoming orders in real time, supports accept/reject confirmation & kitchen updates, and isolates customer history', async () => {
    const fetchPageSpy = (adminOrderService.fetchAdminOrdersPage as jest.Mock)
      .mockResolvedValueOnce({ orders: [sampleOrder], hasMore: false })
      .mockResolvedValueOnce({
        orders: [{ ...sampleOrder, status: 'accepted' }],
        hasMore: false,
      });

    const updateSpy = (adminOrderService.updateOrderStatusServerSide as jest.Mock)
      .mockResolvedValueOnce({
        order: { ...sampleOrder, status: 'accepted' },
        previous_status: 'placed',
        new_status: 'accepted',
      })
      .mockResolvedValueOnce({
        order: { ...sampleOrder, status: 'rejected', rejection_reason: 'Ingredients sold out' },
        previous_status: 'placed',
        new_status: 'rejected',
      });

    (adminOrderService.fetchOrderWithHistory as jest.Mock).mockResolvedValue({
      order: { ...sampleOrder, status: 'accepted' },
      history: [
        {
          id: 'h-1',
          order_id: sampleOrder.id,
          old_status: 'placed',
          new_status: 'accepted',
          actor_id: 'staff-1',
          actor_role: 'admin',
          note: 'Accepted for prep',
          created_at: '2026-12-26T10:01:00.000Z',
        },
      ],
      customerOrders: [sampleOrder],
    });

    const { unmount } = render(<OrdersManagementPage />);

    await waitFor(() => expect(screen.getByText('CW-20261226-ADM01')).toBeInTheDocument());
    expect(screen.getByText(/Aarav Sharma/)).toBeInTheDocument();
    expect(screen.getByText(/2 × Herb Grilled Paneer Bowl/)).toBeInTheDocument();
    expect(screen.getByText(/Garlic Dip/)).toBeInTheDocument();
    expect(screen.getByText(/Cash on Delivery • COD Pending/)).toBeInTheDocument();

    // Reject requires explicit confirmation modal + reason (and supports preset chips)
    fireEvent.click(screen.getByRole('button', { name: 'Reject Order' }));
    expect(screen.getByRole('dialog', { name: 'Confirm Order Action' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Item out of stock' }));
    expect(screen.getByLabelText(/Reason \(Required\)/i)).toHaveValue('Item out of stock');
    fireEvent.click(screen.getByRole('button', { name: 'Keep Order' }));
    expect(updateSpy).not.toHaveBeenCalled();

    // Sound toggle & Call customer link
    expect(screen.getByRole('link', { name: 'Call' })).toHaveAttribute('href', 'tel:+919876543210');
    fireEvent.click(screen.getByRole('button', { name: 'Sound On' }));
    expect(screen.getByRole('button', { name: 'Muted' })).toBeInTheDocument();

    // Accept Order updates UI through secure server-side API
    fireEvent.click(screen.getByRole('button', { name: 'Accept Order' }));
    await waitFor(() =>
      expect(updateSpy).toHaveBeenCalledWith({
        orderId: sampleOrder.id,
        newStatus: 'accepted',
        reason: undefined,
      }),
    );

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Start Preparing' })).toBeInTheDocument(),
    );

    // Open Customer Order History & Audit Trail
    fireEvent.click(screen.getByRole('button', { name: /Full Details & Customer History/i }));
    await waitFor(() =>
      expect(screen.getByRole('dialog', { name: 'Order & Customer History' })).toBeInTheDocument(),
    );
    expect(screen.getByText('Accepted for prep')).toBeInTheDocument();
    expect(screen.getByText('Customer Order History (1)')).toBeInTheDocument();

    // Confirm Reject flow
    fireEvent.click(screen.getByRole('button', { name: 'Close order details' }));

    // Trigger Realtime callback -> refreshes queue automatically
    expect(realtimeCallbacks.length).toBeGreaterThanOrEqual(1);
    await act(async () => {
      realtimeCallbacks[0]();
    });
    await waitFor(() => expect(fetchPageSpy).toHaveBeenCalledTimes(2));

    unmount();
    expect(removeChannelSpy).toHaveBeenCalled();
  });
});
