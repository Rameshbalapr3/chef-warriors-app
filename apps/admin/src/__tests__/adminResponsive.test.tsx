import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

import { AdminShell } from '@/components/AdminShell';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/',
}));

jest.mock('@/features/auth/AdminAuthContext', () => ({
  useAdminAuth: () => ({
    session: { access_token: 'tok' },
    staffProfile: {
      id: 'admin-1',
      full_name: 'Chef Admin',
      phone: '+919900000001',
      email: 'admin@chefwarriors.example',
      role: 'admin',
      created_at: '',
      updated_at: '',
    },
    isLoading: false,
    authError: null,
    signOut: jest.fn(),
  }),
}));

describe('AdminShell Responsive Navigation Drawer', () => {
  it('renders mobile topbar toggle and opens/closes navigation drawer via button and Escape', () => {
    render(
      <AdminShell>
        <div>Dashboard Content</div>
      </AdminShell>,
    );

    const openBtn = screen.getByRole('button', { name: /open navigation menu/i });
    expect(openBtn).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(openBtn);
    expect(openBtn).toHaveAttribute('aria-expanded', 'true');

    const closeBtn = screen.getByRole('button', { name: /close navigation menu/i });
    fireEvent.click(closeBtn);
    expect(openBtn).toHaveAttribute('aria-expanded', 'false');

    // Escape closes opened drawer
    fireEvent.click(openBtn);
    expect(openBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(openBtn).toHaveAttribute('aria-expanded', 'false');
  });
});
