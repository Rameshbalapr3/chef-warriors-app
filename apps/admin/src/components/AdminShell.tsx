'use client';

import { ChefHat, ClipboardList, LayoutDashboard, LogOut, Settings, Tag, UtensilsCrossed } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React from 'react';

import { useAdminAuth } from '@/features/auth/AdminAuthContext';

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { staffProfile, signOut } = useAdminAuth();

  const handleSignOut = async () => {
    await signOut();
    router.replace('/login');
  };

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ChefHat size={20} color="var(--primary)" />
            <span className="admin-brand-title">Chef Warriors</span>
          </div>
          <span className="admin-brand-sub">Admin &amp; Kitchen Portal</span>
        </div>

        <nav className="admin-nav" aria-label="Admin Navigation">
          <Link
            href="/"
            className={`admin-nav-link ${pathname === '/' ? 'active' : ''}`}>
            <LayoutDashboard size={17} />
            <span>Dashboard</span>
          </Link>
          <Link
            href="/orders"
            className={`admin-nav-link ${pathname.startsWith('/orders') ? 'active' : ''}`}>
            <ClipboardList size={17} />
            <span>Orders Management</span>
          </Link>
          {staffProfile?.role === 'admin' ? (
            <>
              <Link
                href="/menu"
                className={`admin-nav-link ${pathname.startsWith('/menu') ? 'active' : ''}`}>
                <UtensilsCrossed size={17} />
                <span>Menu Management</span>
              </Link>
              <Link
                href="/coupons"
                className={`admin-nav-link ${pathname.startsWith('/coupons') ? 'active' : ''}`}>
                <Tag size={17} />
                <span>Coupons &amp; Offers</span>
              </Link>
              <Link
                href="/settings"
                className={`admin-nav-link ${pathname.startsWith('/settings') ? 'active' : ''}`}>
                <Settings size={17} />
                <span>Restaurant Settings</span>
              </Link>
            </>
          ) : null}
        </nav>

        <div
          style={{
            borderTop: '1px solid var(--border)',
            paddingTop: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>
              {staffProfile?.full_name || staffProfile?.email || 'Staff Member'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', textTransform: 'capitalize' }}>
              Role: {staffProfile?.role.replace('_', ' ') ?? 'staff'}
            </div>
          </div>
          <button type="button" className="btn btn-outline" onClick={() => void handleSignOut()}>
            <LogOut size={15} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <main className="admin-main">{children}</main>
    </div>
  );
}
