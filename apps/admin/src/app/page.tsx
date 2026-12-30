'use client';

import { ArrowRight, Bell, RefreshCw, Truck, Users, UtensilsCrossed } from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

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
  computeDashboardRevenueSummary,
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

function formatTimeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return 'Just now';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default function AdminDashboardPage() {
  const { staffProfile } = useAdminAuth();
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);
  const [recentOrders, setRecentOrders] = useState<AdminOrder[]>([]);
  const [allOrders, setAllOrders] = useState<AdminOrder[]>([]);
  const [revenueRange, setRevenueRange] = useState<'today' | '7d' | 'all'>('today');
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
      setAllOrders(data.orders ?? data.recentOrders);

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

  const isAdmin = staffProfile?.role === 'admin';

  const financials = useMemo(
    () => computeDashboardRevenueSummary(allOrders, revenueRange),
    [allOrders, revenueRange],
  );

  const salesInsights = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;
    let todaySalesPaise = 0;
    let yesterdaySalesPaise = 0;
    const hourBuckets = new Array<number>(24).fill(0);

    for (const order of allOrders) {
      if (order.status === 'cancelled' || order.status === 'rejected' || order.status === 'payment_failed') {
        continue;
      }
      const d = new Date(order.placed_at || order.created_at);
      const t = d.getTime();
      if (!Number.isFinite(t)) continue;
      hourBuckets[d.getHours()] += 1;
      if (t >= todayStart) {
        todaySalesPaise += order.total_paise;
      } else if (t >= yesterdayStart && t < todayStart) {
        yesterdaySalesPaise += order.total_paise;
      }
    }

    let peakHour = -1;
    let peakCount = 0;
    for (let h = 0; h < 24; h++) {
      if (hourBuckets[h]! > peakCount) {
        peakCount = hourBuckets[h]!;
        peakHour = h;
      }
    }

    const formatHour = (h: number) => {
      const period = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return `${h12}:00 ${period}`;
    };

    return {
      todaySalesPaise,
      yesterdaySalesPaise,
      deltaPaise: todaySalesPaise - yesterdaySalesPaise,
      peakWindowLabel:
        peakHour >= 0 && peakCount > 0
          ? `${formatHour(peakHour)} – ${formatHour((peakHour + 1) % 24)} (${peakCount} orders)`
          : 'No orders yet',
    };
  }, [allOrders]);

  const kpis: Array<{
    label: string;
    value: number;
    href: string;
    highlight?: boolean;
  }> = [
    { label: 'Total Orders Today', value: stats.totalOrdersToday, href: '/orders' },
    { label: 'New Orders', value: stats.newOrders, href: '/orders', highlight: stats.newOrders > 0 },
    { label: 'Accepted Orders', value: stats.acceptedOrders, href: '/orders' },
    { label: 'Preparing Orders', value: stats.preparingOrders, href: '/orders' },
    {
      label: 'Ready for Pickup',
      value: stats.readyForPickupOrders,
      href: isAdmin ? '/deliveries' : '/orders',
      highlight: stats.readyForPickupOrders > 0,
    },
    {
      label: 'Out for Delivery',
      value: stats.outForDeliveryOrders,
      href: isAdmin ? '/deliveries' : '/orders',
    },
    { label: 'Delivered Orders', value: stats.deliveredOrders, href: '/orders' },
    { label: 'Cancelled Orders', value: stats.cancelledOrders, href: '/orders' },
    { label: 'Total COD Orders', value: stats.totalCodOrders, href: '/orders' },
  ];

  const attentionItems: string[] = [];
  if (stats.newOrders > 0) {
    attentionItems.push(`${stats.newOrders} new ${stats.newOrders === 1 ? 'order' : 'orders'}`);
  }
  if (stats.readyForPickupOrders > 0) {
    attentionItems.push(`${stats.readyForPickupOrders} ready for pickup`);
  }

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
          </div>
          <div className="page-header-actions">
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
            {isAdmin ? (
              <>
                <Link href="/deliveries" className="btn btn-outline">
                  <Truck size={15} />
                  <span>Deliveries</span>
                </Link>
                <Link href="/menu" className="btn btn-outline">
                  <UtensilsCrossed size={15} />
                  <span>Menu</span>
                </Link>
                <Link href="/customers" className="btn btn-outline">
                  <Users size={15} />
                  <span>Customers</span>
                </Link>
              </>
            ) : null}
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
          <div className="card">Loading live metrics...</div>
        ) : (
          <>
            {attentionItems.length > 0 ? (
              <div
                className="card"
                aria-label="Action Needed"
                style={{
                  background: 'var(--primary-soft)',
                  borderColor: '#f3c8b2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                  padding: '10px 14px',
                }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Bell size={16} color="var(--primary)" />
                  <strong style={{ fontSize: 13 }}>{attentionItems.join(' • ')}</strong>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {stats.newOrders > 0 ? (
                    <Link
                      href="/orders"
                      className="btn btn-primary"
                      style={{ minHeight: 30, padding: '4px 12px', fontSize: 12 }}>
                      <span>Accept Orders</span>
                      <ArrowRight size={13} />
                    </Link>
                  ) : null}
                  {isAdmin && stats.readyForPickupOrders > 0 ? (
                    <Link
                      href="/deliveries"
                      className="btn btn-outline"
                      style={{ minHeight: 30, padding: '4px 12px', fontSize: 12 }}>
                      <span>Assign Rider</span>
                      <ArrowRight size={13} />
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Revenue & Payment Summary */}
            <section className="card" aria-label="Sales Summary">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                  marginBottom: 12,
                }}>
                <strong style={{ fontSize: 15 }}>Sales &amp; Cash Summary</strong>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {(
                    [
                      ['today', 'Today'],
                      ['7d', 'Last 7 Days'],
                      ['all', 'All Time'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`settings-tab-pill ${revenueRange === key ? 'active' : ''}`}
                      onClick={() => setRevenueRange(key)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="kpi-grid">
                <div className="card kpi-card" style={{ background: 'var(--bg)' }}>
                  <span className="kpi-label">Gross Sales</span>
                  <span className="kpi-value">{formatPaise(financials.grossSalesPaise)}</span>
                </div>
                <div className="card kpi-card" style={{ background: 'var(--bg)' }}>
                  <span className="kpi-label">COD Pending</span>
                  <span className="kpi-value">{formatPaise(financials.codPendingPaise)}</span>
                </div>
                <div className="card kpi-card" style={{ background: 'var(--bg)' }}>
                  <span className="kpi-label">COD Collected</span>
                  <span className="kpi-value">{formatPaise(financials.codCollectedPaise)}</span>
                </div>
                <div className="card kpi-card" style={{ background: 'var(--bg)' }}>
                  <span className="kpi-label">Online Paid</span>
                  <span className="kpi-value">{formatPaise(financials.onlinePaidPaise)}</span>
                </div>
              </div>

              <div
                style={{
                  marginTop: 10,
                  paddingTop: 10,
                  borderTop: '1px solid var(--border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                  fontSize: 12,
                  color: 'var(--text-secondary)',
                }}>
                <span>
                  <strong>Yesterday Sales:</strong> {formatPaise(salesInsights.yesterdaySalesPaise)}{' '}
                  {salesInsights.deltaPaise !== 0 ? (
                    <span
                      style={{
                        color: salesInsights.deltaPaise > 0 ? 'var(--success)' : 'var(--warning)',
                        fontWeight: 700,
                      }}>
                      ({salesInsights.deltaPaise > 0 ? '+' : '-'}
                      {formatPaise(Math.abs(salesInsights.deltaPaise))} vs today)
                    </span>
                  ) : null}
                </span>
                <span>
                  <strong>Peak Hour:</strong> {salesInsights.peakWindowLabel}
                </span>
              </div>
            </section>

            <section className="kpi-grid kpi-grid-3" aria-label="Dashboard Statistics">
              {kpis.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="card kpi-card kpi-card-link"
                  style={
                    item.highlight
                      ? { background: 'var(--primary-soft)', borderColor: '#f3c8b2' }
                      : undefined
                  }>
                  <span className="kpi-label">{item.label}</span>
                  <span className="kpi-value">{item.value}</span>
                </Link>
              ))}
            </section>

            {financials.topItems.length > 0 ? (
              <section className="card" aria-label="Top Selling Dishes">
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 10,
                  }}>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Top Selling Dishes</h2>
                  {isAdmin ? (
                    <Link
                      href="/menu"
                      style={{ fontSize: 13, fontWeight: 700, color: 'var(--primary)' }}>
                      Menu →
                    </Link>
                  ) : null}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {financials.topItems.map((item) => (
                    <div
                      key={item.name}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 13,
                        paddingBottom: 8,
                        borderBottom: '1px solid var(--border)',
                      }}>
                      <strong>{item.name}</strong>
                      <span style={{ color: 'var(--text-secondary)' }}>
                        <strong>{item.quantity}</strong> sold • {formatPaise(item.revenuePaise)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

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
                  View All →
                </Link>
              </div>

              {recentOrders.length === 0 ? (
                <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>
                  No orders yet.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {recentOrders.map((order) => (
                    <Link
                      key={order.id}
                      href="/orders"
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
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontWeight: 700, fontSize: 14 }}>{order.order_number}</span>
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {formatTimeAgo(order.placed_at || order.created_at)}
                          </span>
                        </div>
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
                    </Link>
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
