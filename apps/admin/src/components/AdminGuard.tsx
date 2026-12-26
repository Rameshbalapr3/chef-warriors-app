'use client';

import { useRouter } from 'next/navigation';
import React, { useEffect } from 'react';

import { useAdminAuth } from '@/features/auth/AdminAuthContext';
import type { StaffRole } from '@/types/admin';

export function AdminGuard({
  children,
  allowedRoles = ['admin', 'kitchen_staff'],
}: {
  children: React.ReactNode;
  allowedRoles?: StaffRole[];
}) {
  const { staffProfile, isLoading, authError } = useAdminAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !staffProfile) {
      router.replace('/login');
    }
  }, [isLoading, router, staffProfile]);

  if (isLoading) {
    return (
      <div className="admin-main" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div className="card">Verifying staff session...</div>
      </div>
    );
  }

  if (!staffProfile) {
    return (
      <div className="admin-main" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div className="card" style={{ maxWidth: 420 }}>
          <h2 style={{ marginTop: 0 }}>Staff Access Required</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
            {authError ?? 'Redirecting to the authorized staff login portal...'}
          </p>
        </div>
      </div>
    );
  }

  if (!allowedRoles.includes(staffProfile.role as StaffRole)) {
    return (
      <div className="admin-main" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div className="card" role="alert" style={{ maxWidth: 460 }}>
          <h2 style={{ marginTop: 0 }}>Administrator Permission Required</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
            Kitchen staff accounts are scoped to Orders Management. Only restaurant administrators
            can edit menu products, categories, or promo codes.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
