import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import CouponsManagementPage from '@/app/coupons/page';
import MenuManagementPage from '@/app/menu/page';
import * as catalogService from '@/services/catalogService';
import type { AdminCategory, AdminCoupon, AdminProduct } from '@/types/catalog';
import type { StaffProfile } from '@/types/admin';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/menu',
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

jest.mock('@/services/catalogService', () => ({
  fetchAdminCatalog: jest.fn(),
  createAdminProduct: jest.fn(),
  updateAdminProduct: jest.fn(),
  deleteAdminProduct: jest.fn(),
  createAdminCategory: jest.fn(),
  updateAdminCategory: jest.fn(),
  deleteAdminCategory: jest.fn(),
  createProductVariant: jest.fn(),
  updateProductVariant: jest.fn(),
  deleteProductVariant: jest.fn(),
  createAddonGroup: jest.fn(),
  updateAddonGroup: jest.fn(),
  deleteAddonGroup: jest.fn(),
  createAddon: jest.fn(),
  updateAddon: jest.fn(),
  deleteAddon: jest.fn(),
  uploadMenuImage: jest.fn(),
  fetchAdminCoupons: jest.fn(),
  createAdminCoupon: jest.fn(),
  updateAdminCoupon: jest.fn(),
  deleteAdminCoupon: jest.fn(),
}));

const sampleCategory: AdminCategory = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Signature Bowls',
  slug: 'signature-bowls',
  description: 'Wholesome hot bowls',
  image_url: null,
  sort_order: 1,
  is_active: true,
  created_at: '',
  updated_at: '',
};

const sampleProduct: AdminProduct = {
  id: '22222222-2222-4222-8222-222222222222',
  category_id: sampleCategory.id,
  name: 'Herb Grilled Paneer Bowl',
  slug: 'herb-grilled-paneer-bowl',
  description: 'Paneer with herb rice',
  images: [],
  price_paise: 24900,
  offer_price_paise: null,
  dietary_label: 'veg',
  is_featured: true,
  is_available: true,
  is_active: true,
  prep_time_minutes: 15,
  sort_order: 0,
  created_at: '',
  updated_at: '',
  product_variants: [
    {
      id: '33333333-3333-4333-8333-333333333333',
      product_id: '22222222-2222-4222-8222-222222222222',
      name: 'Regular',
      price_paise: 24900,
      price_delta_paise: 0,
      is_default: true,
      is_active: true,
      sort_order: 0,
      created_at: '',
      updated_at: '',
    },
  ],
  product_addon_groups: [],
};

const sampleCoupon: AdminCoupon = {
  id: '44444444-4444-4444-8444-444444444444',
  code: 'DEVWELCOME',
  title: 'Welcome Offer',
  description: null,
  discount_type: 'percentage',
  discount_value: 15,
  max_discount_paise: 10000,
  min_order_paise: 25000,
  valid_from: '2026-01-01T00:00:00.000Z',
  valid_until: '2099-12-31T23:59:59.000Z',
  max_total_uses: 100,
  max_uses_per_user: 1,
  current_uses: 4,
  is_public: true,
  is_active: true,
  created_at: '',
  updated_at: '',
};

describe('Menu Management & Coupon UI', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockProfile = {
      id: 'admin-1',
      full_name: 'Chef Admin',
      phone: '+919900000001',
      email: 'admin@chefwarriors.example',
      role: 'admin',
      created_at: '',
      updated_at: '',
    };
    (catalogService.fetchAdminCatalog as jest.Mock).mockResolvedValue({
      categories: [sampleCategory],
      products: [sampleProduct],
    });
    (catalogService.fetchAdminCoupons as jest.Mock).mockResolvedValue([sampleCoupon]);
  });

  it('blocks kitchen_staff from accessing Menu Management UI', () => {
    mockProfile = { ...mockProfile, role: 'kitchen_staff' };
    render(<MenuManagementPage />);
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Administrator Permission Required/i,
    );
    expect(catalogService.fetchAdminCatalog).not.toHaveBeenCalled();
  });

  it('renders products, filters/searches, toggles availability, opens Variants/Add-ons, and deletes products', async () => {
    (catalogService.updateAdminProduct as jest.Mock).mockResolvedValue({
      ...sampleProduct,
      is_available: false,
    });
    (catalogService.deleteAdminProduct as jest.Mock).mockResolvedValue(undefined);

    render(<MenuManagementPage />);
    await waitFor(() => expect(screen.getByText('Herb Grilled Paneer Bowl')).toBeInTheDocument());

    // Quick availability toggle
    fireEvent.click(screen.getByRole('button', { name: 'Available' }));
    await waitFor(() =>
      expect(catalogService.updateAdminProduct).toHaveBeenCalledWith(sampleProduct.id, {
        is_available: false,
      }),
    );

    // Open Variants modal
    fireEvent.click(screen.getByRole('button', { name: 'Variants' }));
    expect(screen.getByRole('dialog', { name: 'Manage Variants' })).toBeInTheDocument();
    expect(screen.getByText('Regular')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close variants' }));

    // Open Add-ons modal
    fireEvent.click(screen.getByRole('button', { name: 'Add-Ons' }));
    expect(screen.getByRole('dialog', { name: 'Manage Add-ons' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close add-ons' }));

    // Search filters list
    fireEvent.change(screen.getByLabelText('Search products'), { target: { value: 'NoSuchDish' } });
    expect(screen.getByText('No menu products found')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search products'), { target: { value: '' } });

    // Dietary filter works
    fireEvent.change(screen.getByLabelText('Filter by dietary type'), {
      target: { value: 'non_veg' },
    });
    expect(screen.getByText('No menu products found')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Filter by dietary type'), { target: { value: 'all' } });

    // Duplicate opens prefilled Add Product dialog
    fireEvent.click(screen.getByRole('button', { name: 'Duplicate Herb Grilled Paneer Bowl' }));
    expect(screen.getByRole('dialog', { name: 'Add Product' })).toBeInTheDocument();
    expect(screen.getByLabelText('Product Name')).toHaveValue('Herb Grilled Paneer Bowl Copy');
    fireEvent.click(screen.getByRole('button', { name: 'Close product form' }));

    // Bulk selection toggles availability
    fireEvent.click(screen.getByLabelText('Select Herb Grilled Paneer Bowl'));
    expect(screen.getByText('1 selected')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark Unavailable' }));
    await waitFor(() =>
      expect(catalogService.updateAdminProduct).toHaveBeenCalledWith(sampleProduct.id, {
        is_available: false,
      }),
    );

    // Safe 2-click delete product
    fireEvent.click(screen.getByRole('button', { name: 'Delete Herb Grilled Paneer Bowl' }));
    expect(catalogService.deleteAdminProduct).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Delete' }));
    await waitFor(() =>
      expect(catalogService.deleteAdminProduct).toHaveBeenCalledWith(sampleProduct.id),
    );
  });

  it('shows dish count and supports reordering categories safely', async () => {
    const secondCategory: AdminCategory = {
      ...sampleCategory,
      id: '11111111-1111-4111-8111-111111111112',
      name: 'Biryani',
      slug: 'biryani',
      sort_order: 2,
    };
    (catalogService.fetchAdminCatalog as jest.Mock).mockResolvedValue({
      categories: [sampleCategory, secondCategory],
      products: [sampleProduct],
    });
    (catalogService.updateAdminCategory as jest.Mock).mockImplementation(async (input) => ({
      ...(input.id === sampleCategory.id ? sampleCategory : secondCategory),
      ...input,
    }));

    render(<MenuManagementPage />);
    await waitFor(() => expect(screen.getByText('Herb Grilled Paneer Bowl')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Categories (2)' }));
    expect(screen.getByText(/1 dish • Order 1/i)).toBeInTheDocument();
    expect(screen.getByText(/0 dishes • Order 2/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Move Biryani up' }));
    await waitFor(() =>
      expect(catalogService.updateAdminCategory).toHaveBeenCalledWith({
        id: secondCategory.id,
        sort_order: 1,
      }),
    );
  });

  it('renders and creates coupons in CouponsManagementPage', async () => {
    (catalogService.createAdminCoupon as jest.Mock).mockResolvedValue({
      ...sampleCoupon,
      id: '55555555-5555-4555-8555-555555555555',
      code: 'SAVE50',
      discount_type: 'flat_paise',
      discount_value: 5000,
      current_uses: 0,
    });
    (catalogService.updateAdminCoupon as jest.Mock).mockImplementation(async (input) => ({
      ...sampleCoupon,
      code: input.id === '55555555-5555-4555-8555-555555555555' ? 'SAVE50' : sampleCoupon.code,
      current_uses: input.id === '55555555-5555-4555-8555-555555555555' ? 0 : sampleCoupon.current_uses,
      ...input,
    }));
    (catalogService.deleteAdminCoupon as jest.Mock).mockResolvedValue(undefined);

    render(<CouponsManagementPage />);
    await waitFor(() => expect(screen.getByText('DEVWELCOME')).toBeInTheDocument());

    // Search filters coupon list cleanly
    fireEvent.change(screen.getByLabelText('Search coupons'), { target: { value: 'NONE' } });
    expect(screen.getByText(/No coupons match/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search coupons'), { target: { value: '' } });

    // Open Create modal & test 1-click preset + live preview
    fireEvent.click(screen.getByRole('button', { name: 'Create Coupon' }));
    fireEvent.click(screen.getByRole('button', { name: /10% Off \(Min ₹199\)/i }));
    expect(screen.getByLabelText('Coupon Discount Preview')).toHaveTextContent(
      /Customer saves ₹30 and pays ₹270/i,
    );

    fireEvent.change(screen.getByLabelText('Coupon Code'), { target: { value: 'save50' } });
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Flat 50 Off' } });
    fireEvent.change(screen.getByLabelText('Discount Type'), { target: { value: 'flat_paise' } });
    fireEvent.change(screen.getByLabelText(/Discount Amount/i), { target: { value: '50' } });

    fireEvent.click(screen.getAllByRole('button', { name: 'Create Coupon' })[1]);

    await waitFor(() =>
      expect(catalogService.createAdminCoupon).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'SAVE50',
          discount_type: 'flat_paise',
          discount_value: 5000,
        }),
      ),
    );

    // Disable toggle updates coupon status
    fireEvent.click(screen.getAllByRole('button', { name: 'Disable' })[0]);
    await waitFor(() =>
      expect(catalogService.updateAdminCoupon).toHaveBeenCalledWith(
        expect.objectContaining({ is_active: false }),
      ),
    );

    // Unused coupon (current_uses === 0) supports safe 2-click delete
    fireEvent.click(screen.getByRole('button', { name: 'Delete coupon SAVE50' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Delete' }));
    await waitFor(() =>
      expect(catalogService.deleteAdminCoupon).toHaveBeenCalledWith(
        '55555555-5555-4555-8555-555555555555',
      ),
    );
  });
});
