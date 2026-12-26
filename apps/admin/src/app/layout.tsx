import type { Metadata } from 'next';
import React from 'react';

import { AdminAuthProvider } from '@/features/auth/AdminAuthContext';
import './globals.css';

export const metadata: Metadata = {
  title: 'Chef Warriors • Admin & Kitchen Dashboard',
  description: 'Restaurant Order Management and Kitchen Workflow Portal',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AdminAuthProvider>{children}</AdminAuthProvider>
      </body>
    </html>
  );
}
