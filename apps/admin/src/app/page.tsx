'use client';

import { RefreshCw } from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';

import { AdminGuard } from '@/components/AdminGuard';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/features/auth/AdminAuthContext';
import { isAdminSupabaseConfigured } from '@/lib/env';
import { formatPaise } from '@/lib/money';
import {
  PAYMENT_METHOD_TEXT,
  PAYMENT_STATUS_TEXT,
  STATUS_TONE,
  WORKFLOW_STATUS_LABELS,
} from '@/lib/orderWorkflow';
import { getSupabaseBrowserClient } from '@/lib/supabaseClient';
import { fetchDashboardSummary } from '@/services/adminOrderService';
import type { AdminOrder, DashboardStats } from '@/types/admin';
import { isRestaurantCurrentlyOpen } from '../../../../supabase/functions/_shared/pricing.ts';

const EMPTY_STATS: DashboardStats = {
  totalOrdersToday: 0,
  newOrders: 0,
  acceptedOrders: 0,
  preparingOrders: 0,
  readyForPickupOrders: 0,
  outForDeliveryOrders: 0,
  deliveredOrders: 0,
  cancelledOrders: 0,
  totalCodOrders: 0,
};

let dashboardChannelSeq = 0;

export default function AdminDashboardPage() {
  const { staffProfile } = useAdminAuth();
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [recentOrders, setRecentOrders] = useState<AdminOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [storeOpenStatus, setStoreOpenStatus] = useState<{
    open: boolean;
    reason?: string;
    name?: string;
  } | null>(null);

  const loadSummary = useCallback(async () => {
    setError(null);
    try {
      const data = await fetchDashboardSummary();
      setStats(data.stats);
      setRecentOrders(data.recentOrders);

      if (isAdminSupabaseConfigured()) {
        const supabase = getSupabaseBrowserClient();
        const { data: settingsRow } = await supabase
          .from('restaurant_settings')
          .select('*')
          .eq('singleton_key', true)
          .maybeSingle();
        if (settingsRow) {
          const check = isRestaurantCurrentlyOpen(settingsRow);
          setStoreOpenStatus({ open: check.open, reason: check.reason, name: settingsRow.name });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard statistics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!staffProfile) return;
    void loadSummary();
  }, [loadSummary, staffProfile]);

  useEffect(() => {
    if (!staffProfile || !isAdminSupabaseConfigured()) return;

    const supabase = getSupabaseBrowserClient();
    const channel = supabase
      .channel(`admin-dashboard-orders-${++dashboardChannelSeq}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => {
          void loadSummary();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadSummary, staffProfile]);

  const kpis = [
    { label: 'Total Orders Today', value: stats.totalOrdersToday },
    { label: 'New Orders', value: stats.newOrders },
    { label: 'Accepted Orders', value: stats.acceptedOrders },
    { label: 'Preparing Orders', value: stats.preparingOrders },
    { label: 'Ready for Pickup', value: stats.readyForPickupOrders },
    { label: 'Out for Delivery', value: stats.outForDeliveryOrders },
    { label: 'Delivered Orders', value: stats.deliveredOrders },
    { label: 'Cancelled Orders', value: stats.cancelledOrders },
    { label: 'Total COD Orders', value: stats.totalCodOrders },
  ];

  return (
    <AdminGuard>
      <AdminShell>
        <div className="page-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 className="page-title">Restaurant Dashboard</h1>
              {storeOpenStatus ? (
                <span
                  className={`badge ${storeOpenStatus.open ? 'badge-success' : 'badge-danger'}`}>
                  {storeOpenStatus.open
                    ? 'Kitchen Open'
                    : storeOpenStatus.reason ?? 'Kitchen Closed'}
                </span>
              ) : null}
            </div>
            <p className="page-subtitle">
              Real-time overview of kitchen queue, deliveries, and Cash on Delivery orders.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setLoading(true);
                void loadSummary();
              }}>
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
            <Link href="/orders" className="btn btn-primary">
              Manage Orders
            </Link>
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            className="card"
            style={{
              background: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--danger)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}>
            <span>{error}</span>
            <button type="button" className="btn btn-outline" onClick={() => void loadSummary()}>
              Retry
            </button>
          </div>
        ) : null}

        {loading ? (
          <div className="card">Loading live restaurant metrics...</div>
        ) : (
          <>
            <section className="kpi-grid" aria-label="Dashboard Statistics">
              {kpis.map((item) => (
                <div key={item.label} className="card kpi-card">
                  <span className="kpi-label">{item.label}</span>
                  <span className="kpi-value">{item.value}</span>
                </div>
              ))}
            </section>

            <section className="card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 12,
                }}>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Latest Incoming Orders</h2>
                <Link
                  href="/orders"
                  style={{ fontSize: 13, fontWeight: 700, color: 'var(--primary)' }}>
                  View All Orders →
                </Link>
              </div>

              {recentOrders.length === 0 ? (
                <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>
                  No orders recorded yet. New customer orders will appear here automatically.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {recentOrders.map((order) => (
                    <div
                      key={order.id}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 10,
                        paddingBottom: 10,
                        borderBottom: '1px solid var(--border)',
                      }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>{order.order_number}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                          {order.customer_name} • {PAYMENT_METHOD_TEXT[order.payment_method]} (
                          {PAYMENT_STATUS_TEXT[order.payment_status] ?? order.payment_status})
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontWeight: 700, fontSize: 14 }}>
                          {formatPaise(order.total_paise, order.currency)}
                        </span>
                        <span className={`badge badge-${STATUS_TONE[order.status]}`}>
                          {WORKFLOW_STATUS_LABELS[order.status]}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </AdminShell>
    </AdminGuard>
  );
}
