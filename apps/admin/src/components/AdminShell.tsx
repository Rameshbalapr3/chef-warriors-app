'use client';

import {
  CheckSquare,
  ChefHat,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Tag,
  Truck,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';

import { useAdminAuth } from '@/features/auth/AdminAuthContext';

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { staffProfile, signOut } = useAdminAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const handleSignOut = async () => {
    await signOut();
    router.replace('/login');
  };

  return (
    <div className="admin-shell">
      <header className="admin-mobile-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button
            type="button"
            className="btn btn-outline"
            aria-label="Open navigation menu"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
            style={{ padding: '7px 10px' }}>
            <Menu size={18} />
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
            <ChefHat size={19} color="var(--primary)" />
            <span className="admin-brand-title" style={{ fontSize: 16 }}>
              Chef Warriors
            </span>
          </div>
        </div>
        <span className="badge badge-info" style={{ textTransform: 'capitalize' }}>
          {staffProfile?.role.replace('_', ' ') ?? 'staff'}
        </span>
      </header>

      {drawerOpen ? (
        <div
          className="admin-drawer-backdrop"
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
        />
      ) : null}

      <aside className={`admin-sidebar${drawerOpen ? ' open' : ''}`}>
        <div className="admin-sidebar-head">
          <div className="admin-brand">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ChefHat size={20} color="var(--primary)" />
              <span className="admin-brand-title">Chef Warriors</span>
            </div>
            <span className="admin-brand-sub">Admin &amp; Kitchen Portal</span>
          </div>
          <button
            type="button"
            className="btn btn-outline admin-drawer-close"
            aria-label="Close navigation menu"
            onClick={() => setDrawerOpen(false)}
            style={{ padding: '6px 8px' }}>
            <X size={16} />
          </button>
        </div>

        <nav className="admin-nav" aria-label="Admin Navigation">
          <Link
            href="/"
            onClick={() => setDrawerOpen(false)}
            className={`admin-nav-link ${pathname === '/' ? 'active' : ''}`}>
            <LayoutDashboard size={17} />
            <span>Dashboard</span>
          </Link>
          <Link
            href="/orders"
            onClick={() => setDrawerOpen(false)}
            className={`admin-nav-link ${pathname.startsWith('/orders') ? 'active' : ''}`}>
            <ClipboardList size={17} />
            <span>Orders Management</span>
          </Link>
          <Link
            href="/stock"
            onClick={() => setDrawerOpen(false)}
            className={`admin-nav-link ${pathname.startsWith('/stock') ? 'active' : ''}`}>
            <CheckSquare size={17} />
            <span>Kitchen Stock</span>
          </Link>
          {staffProfile?.role === 'admin' ? (
            <>
              <Link
                href="/deliveries"
                onClick={() => setDrawerOpen(false)}
                className={`admin-nav-link ${pathname.startsWith('/deliveries') ? 'active' : ''}`}>
                <Truck size={17} />
                <span>Delivery Management</span>
              </Link>
              <Link
                href="/menu"
                onClick={() => setDrawerOpen(false)}
                className={`admin-nav-link ${pathname.startsWith('/menu') ? 'active' : ''}`}>
                <UtensilsCrossed size={17} />
                <span>Menu Management</span>
              </Link>
              <Link
                href="/coupons"
                onClick={() => setDrawerOpen(false)}
                className={`admin-nav-link ${pathname.startsWith('/coupons') ? 'active' : ''}`}>
                <Tag size={17} />
                <span>Coupons &amp; Offers</span>
              </Link>
              <Link
                href="/customers"
                onClick={() => setDrawerOpen(false)}
                className={`admin-nav-link ${pathname.startsWith('/customers') ? 'active' : ''}`}>
                <Users size={17} />
                <span>Customers</span>
              </Link>
              <Link
                href="/settings"
                onClick={() => setDrawerOpen(false)}
                className={`admin-nav-link ${pathname.startsWith('/settings') ? 'active' : ''}`}>
                <Settings size={17} />
                <span>Restaurant Settings</span>
              </Link>
            </>
          ) : null}
        </nav>

        <div className="admin-sidebar-footer">
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, wordBreak: 'break-word' }}>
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

      <main className="admin-main">
        <div className="admin-main-inner">{children}</div>
      </main>
    </div>
  );
}
