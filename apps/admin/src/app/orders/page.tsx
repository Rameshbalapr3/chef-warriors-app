'use client';

import {
  Bell,
  Download,
  ExternalLink,
  Phone,
  Printer,
  RefreshCw,
  Search,
  Truck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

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
  getAllowedNextStatuses,
  getNextActionLabel,
  isStaffRole,
} from '@/lib/orderWorkflow';
import { getSupabaseBrowserClient } from '@/lib/supabaseClient';
import {
  ADMIN_ORDERS_PAGE_SIZE,
  fetchAdminOrdersPage,
  fetchOrderWithHistory,
  updateOrderStatusServerSide,
  type DateRangeFilter,
} from '@/services/adminOrderService';
import {
  assignOrReassignDelivery,
  fetchAdminDeliveryOverview,
} from '@/services/deliveryAdminService';
import type {
  AdminOrder,
  DeliveryStaffMember,
  OrderStatus,
  OrderStatusHistoryEntry,
} from '@/types/admin';

let ordersChannelSeq = 0;

const QUICK_STATUS_PILLS: Array<{ value: 'all' | OrderStatus; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'placed', label: 'New' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'preparing', label: 'Preparing' },
  { value: 'ready_for_pickup', label: 'Ready' },
  { value: 'out_for_delivery', label: 'Out for Delivery' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'rejected', label: 'Rejected' },
];

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadOrdersCsv(orders: AdminOrder[]): void {
  const headers = [
    'Order Number',
    'Placed At',
    'Status',
    'Customer Name',
    'Customer Phone',
    'Payment Method',
    'Payment Status',
    'Total INR',
  ];
  const rows = orders.map((o) => [
    escapeCsvCell(o.order_number),
    escapeCsvCell(new Date(o.placed_at).toISOString()),
    escapeCsvCell(WORKFLOW_STATUS_LABELS[o.status] ?? o.status),
    escapeCsvCell(o.customer_name),
    escapeCsvCell(o.customer_phone),
    escapeCsvCell(PAYMENT_METHOD_TEXT[o.payment_method] ?? o.payment_method),
    escapeCsvCell(PAYMENT_STATUS_TEXT[o.payment_status] ?? o.payment_status),
    escapeCsvCell((o.total_paise / 100).toFixed(2)),
  ]);
  const csv = [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `orders-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

const REASON_PRESETS = [
  'Item out of stock',
  'Kitchen too busy',
  'Customer requested',
  'Outside delivery area',
];

function formatElapsedShort(isoTimestamp: string): string {
  const diffMs = Date.now() - new Date(isoTimestamp).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return 'Just now';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function getPrepCountdownBadge(
  order: AdminOrder,
  prepMinutes: number,
  nowMs: number,
): { label: string; tone: 'info' | 'warning' | 'danger' } | null {
  if (order.status !== 'accepted' && order.status !== 'preparing') return null;
  const startIso = order.accepted_at ?? order.placed_at;
  const startMs = new Date(startIso).getTime();
  if (!Number.isFinite(startMs)) return null;
  const targetMs = startMs + Math.max(5, prepMinutes) * 60_000;
  const remainingMins = Math.ceil((targetMs - nowMs) / 60_000);
  if (remainingMins < 0) {
    return { label: `Overdue ${Math.abs(remainingMins)}m`, tone: 'danger' };
  }
  if (remainingMins <= 5) {
    return {
      label: remainingMins === 0 ? 'Due now' : `Ready soon: ${remainingMins}m`,
      tone: 'warning',
    };
  }
  return { label: `Prep: ${remainingMins}m left`, tone: 'info' };
}

function playNewOrderChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Ignore audio errors in restricted browsers or headless environments
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function printOrderTicket(order: AdminOrder): void {
  const win = window.open('', '_blank', 'width=360,height=680');
  if (!win) return;

  const itemsHtml = (order.order_items ?? [])
    .map((item) => {
      const variant = item.variant_name ? ` (${escapeHtml(item.variant_name)})` : '';
      const addons =
        item.addons_snapshot?.length > 0
          ? `<div class="sub">+ ${escapeHtml(item.addons_snapshot.map((a) => a.name).join(', '))}</div>`
          : '';
      const note = item.special_instructions
        ? `<div class="note-box">COOK NOTE: ${escapeHtml(item.special_instructions)}</div>`
        : '';
      return `<tr>
        <td><strong class="qty">${item.quantity}x</strong> <strong>${escapeHtml(item.product_name)}</strong>${variant}${addons}${note}</td>
        <td class="r">${escapeHtml(formatPaise(item.line_total_paise, order.currency))}</td>
      </tr>`;
    })
    .join('');

  const paymentBanner =
    order.payment_method === 'cod' && order.payment_status !== 'cod_collected'
      ? `COLLECT CASH: ${escapeHtml(formatPaise(order.total_paise, order.currency))}`
      : `${escapeHtml(PAYMENT_METHOD_TEXT[order.payment_method])} - ${escapeHtml(
          PAYMENT_STATUS_TEXT[order.payment_status] ?? order.payment_status,
        )}`;

  win.document.write(`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>KOT - ${escapeHtml(order.order_number)}</title>
<style>
  @page { size: 80mm auto; margin: 4mm; }
  body { font-family: 'Courier New', monospace; font-size: 12px; width: 72mm; margin: 0 auto; padding: 6px; color: #000; }
  .center { text-align: center; }
  h2 { margin: 0 0 2px; font-size: 17px; letter-spacing: 0.4px; }
  .kot-tag { display: inline-block; border: 2px solid #000; padding: 2px 8px; font-weight: 800; font-size: 12px; margin-bottom: 6px; }
  .muted { color: #333; font-size: 11px; }
  .sub { color: #222; font-size: 11px; padding-left: 14px; }
  .note-box { margin: 3px 0 3px 10px; padding: 3px 6px; border: 1px dashed #000; font-weight: 700; font-size: 11px; }
  .qty { font-size: 14px; }
  hr { border: none; border-top: 1px dashed #000; margin: 7px 0; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 4px 0; vertical-align: top; }
  .r { text-align: right; white-space: nowrap; }
  .tot { font-weight: 800; font-size: 14px; }
  .pay-banner { margin-top: 8px; padding: 6px; border: 2px solid #000; text-align: center; font-weight: 800; font-size: 13px; }
  @media print { body { width: 100%; padding: 0; } }
</style>
</head>
<body>
  <div class="center">
    <div class="kot-tag">KITCHEN TICKET / BILL</div>
    <h2>${escapeHtml(order.order_number)}</h2>
    <div class="muted">${escapeHtml(new Date(order.placed_at).toLocaleString())}</div>
  </div>
  <hr />
  <div><strong>${escapeHtml(order.customer_name)}</strong> • ${escapeHtml(order.customer_phone)}</div>
  <div class="muted">${escapeHtml(order.address_snapshot.address_line.replace(/\n+/g, ', '))}</div>
  ${order.notes ? `<div class="note-box">ORDER NOTE: ${escapeHtml(order.notes)}</div>` : ''}
  <hr />
  <table>${itemsHtml}</table>
  <hr />
  <table>
    <tr><td>Subtotal</td><td class="r">${escapeHtml(formatPaise(order.subtotal_paise, order.currency))}</td></tr>
    ${order.discount_paise > 0 ? `<tr><td>Discount</td><td class="r">-${escapeHtml(formatPaise(order.discount_paise, order.currency))}</td></tr>` : ''}
    <tr><td>Delivery</td><td class="r">${escapeHtml(formatPaise(order.delivery_fee_paise, order.currency))}</td></tr>
    <tr><td>Packaging</td><td class="r">${escapeHtml(formatPaise(order.packaging_fee_paise, order.currency))}</td></tr>
    <tr><td>Tax</td><td class="r">${escapeHtml(formatPaise(order.tax_paise, order.currency))}</td></tr>
    <tr class="tot"><td>TOTAL</td><td class="r">${escapeHtml(formatPaise(order.total_paise, order.currency))}</td></tr>
  </table>
  <div class="pay-banner">${paymentBanner}</div>
</body>
</html>`);
  win.document.close();
  win.focus();
  win.print();
}

export default function OrdersManagementPage() {
  const { staffProfile } = useAdminAuth();

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [autoAcceptEnabled, setAutoAcceptEnabled] = useState(false);
  const [estimatedPrepMinutes, setEstimatedPrepMinutes] = useState(20);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [updatingActionKey, setUpdatingActionKey] = useState<string | null>(null);
  const [assignedOrderIds, setAssignedOrderIds] = useState<Set<string>>(new Set());
  const [assignedDriverNames, setAssignedDriverNames] = useState<Record<string, string>>({});

  // Inline Assign Rider modal state
  const [assignModalOrder, setAssignModalOrder] = useState<AdminOrder | null>(null);
  const [availableDrivers, setAvailableDrivers] = useState<DeliveryStaffMember[]>([]);
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [assignNotes, setAssignNotes] = useState('');
  const [assigningDriver, setAssigningDriver] = useState(false);

  const seenPlacedIdsRef = useRef<Set<string> | null>(null);
  const autoAcceptedIdsRef = useRef<Set<string>>(new Set());

  // Confirmation modal for Reject / Cancel
  const [confirmTarget, setConfirmTarget] = useState<{
    order: AdminOrder;
    nextStatus: 'rejected' | 'cancelled';
  } | null>(null);
  const [confirmReason, setConfirmReason] = useState('');

  // Order detail & Customer Order History drawer modal
  const [detailOrder, setDetailOrder] = useState<{
    order: AdminOrder;
    history: OrderStatusHistoryEntry[];
    customerOrders: AdminOrder[];
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadOrders = useCallback(
    async (reset = true) => {
      if (reset) {
        setError(null);
      }
      const nextOffset = reset ? 0 : orders.length;
      try {
        const res = await fetchAdminOrdersPage({
          statusFilter,
          dateFilter,
          searchQuery: debouncedSearchQuery,
          offset: nextOffset,
          limit: ADMIN_ORDERS_PAGE_SIZE,
        });
        const placedIds = res.orders.filter((o) => o.status === 'placed').map((o) => o.id);
        if (seenPlacedIdsRef.current === null) {
          seenPlacedIdsRef.current = new Set(placedIds);
        } else if (reset) {
          const hasNewPlaced = placedIds.some((id) => !seenPlacedIdsRef.current!.has(id));
          for (const id of placedIds) {
            seenPlacedIdsRef.current.add(id);
          }
          if (hasNewPlaced && soundEnabled) {
            playNewOrderChime();
          }
        }
        setOrders((prev) => (reset ? res.orders : [...prev, ...res.orders]));
        setHasMore(res.hasMore);

        if (isAdminSupabaseConfigured() && res.orders.length > 0) {
          const ids = res.orders.map((o) => o.id);
          const { data: assignRows } = await getSupabaseBrowserClient()
            .from('delivery_assignments')
            .select('order_id, status, driver_name_snapshot')
            .in('order_id', ids);
          if (Array.isArray(assignRows)) {
            const activeSet = new Set<string>();
            const driverNames: Record<string, string> = {};
            for (const row of assignRows as Array<{
              order_id: string;
              status: string;
              driver_name_snapshot?: string | null;
            }>) {
              if (
                row.status !== 'cancelled' &&
                row.status !== 'rejected' &&
                row.status !== 'pending_assignment'
              ) {
                activeSet.add(row.order_id);
                if (row.driver_name_snapshot) {
                  driverNames[row.order_id] = row.driver_name_snapshot;
                }
              }
            }
            setAssignedOrderIds(activeSet);
            setAssignedDriverNames(driverNames);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load orders.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [dateFilter, debouncedSearchQuery, orders.length, soundEnabled, statusFilter],
  );

  useEffect(() => {
    if (!staffProfile) return;
    setLoading(true);
    void loadOrders(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staffProfile, statusFilter, dateFilter, debouncedSearchQuery]);

  useEffect(() => {
    if (!staffProfile || !isAdminSupabaseConfigured()) return;
    const supabase = getSupabaseBrowserClient();
    if (typeof supabase?.from !== 'function') return;
    let active = true;
    void supabase
      .from('restaurant_settings')
      .select('estimated_prep_minutes')
      .eq('singleton_key', true)
      .maybeSingle()
      .then(({ data }) => {
        const mins = Number((data as { estimated_prep_minutes?: number } | null)?.estimated_prep_minutes);
        if (active && Number.isFinite(mins) && mins > 0) {
          setEstimatedPrepMinutes(mins);
        }
      });
    return () => {
      active = false;
    };
  }, [staffProfile]);

  useEffect(() => {
    if (typeof jest !== 'undefined') return;
    const timer = setInterval(() => {
      setNowTickMs(Date.now());
    }, 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!autoAcceptEnabled || !staffProfile || !isStaffRole(staffProfile.role)) return;
    const pendingToAccept = orders.filter(
      (o) => o.status === 'placed' && !autoAcceptedIdsRef.current.has(o.id),
    );
    if (pendingToAccept.length === 0) return;
    for (const ord of pendingToAccept) {
      autoAcceptedIdsRef.current.add(ord.id);
      void updateOrderStatusServerSide({ orderId: ord.id, newStatus: 'accepted' })
        .then((res) => {
          setOrders((prev) => prev.map((item) => (item.id === ord.id ? res.order : item)));
        })
        .catch(() => {
          autoAcceptedIdsRef.current.delete(ord.id);
        });
    }
  }, [autoAcceptEnabled, orders, staffProfile]);

  useEffect(() => {
    if (!staffProfile || !isAdminSupabaseConfigured()) return;

    const supabase = getSupabaseBrowserClient();
    const channel = supabase
      .channel(`admin-orders-management-${++ordersChannelSeq}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => {
          void loadOrders(true);
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'order_status_history' },
        () => {
          void loadOrders(true);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadOrders, staffProfile]);

  const placedCountInView = useMemo(
    () => orders.filter((o) => o.status === 'placed').length,
    [orders],
  );

  const handleOpenAssignRider = async (order: AdminOrder) => {
    setActionError(null);
    setAssignModalOrder(order);
    setAssignNotes('');
    setSelectedDriverId('');
    setLoadingDrivers(true);
    try {
      const overview = await fetchAdminDeliveryOverview();
      setAvailableDrivers(overview.staffMembers);
      const firstFree = overview.staffMembers.find(
        (m) => m.is_active && m.availability_status === 'available',
      );
      setSelectedDriverId(firstFree?.user_id ?? '');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to load available riders.');
    } finally {
      setLoadingDrivers(false);
    }
  };

  const handleConfirmAssignRider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalOrder || !selectedDriverId) return;
    setAssigningDriver(true);
    setActionError(null);
    try {
      await assignOrReassignDelivery({
        orderId: assignModalOrder.id,
        driverId: selectedDriverId,
        notes: assignNotes.trim() || null,
      });
      setAssignModalOrder(null);
      await loadOrders(true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to assign rider.');
    } finally {
      setAssigningDriver(false);
    }
  };

  const executeStatusChange = async (
    order: AdminOrder,
    nextStatus: OrderStatus,
    reason?: string | null,
  ) => {
    setActionError(null);
    setUpdatingOrderId(order.id);
    setUpdatingActionKey(`${order.id}:${nextStatus}`);
    try {
      const result = await updateOrderStatusServerSide({
        orderId: order.id,
        newStatus: nextStatus,
        reason,
      });

      setOrders((prev) => prev.map((item) => (item.id === order.id ? result.order : item)));

      if (detailOrder?.order.id === order.id) {
        const refreshed = await fetchOrderWithHistory(order.id);
        if (refreshed.order) {
          setDetailOrder({
            order: refreshed.order,
            history: refreshed.history,
            customerOrders: refreshed.customerOrders,
          });
        }
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update order status.');
    } finally {
      setUpdatingOrderId(null);
      setUpdatingActionKey(null);
    }
  };

  const handleOpenDetail = async (orderId: string) => {
    setLoadingDetail(true);
    setActionError(null);
    try {
      const data = await fetchOrderWithHistory(orderId);
      if (data.order) {
        setDetailOrder({
          order: data.order,
          history: data.history,
          customerOrders: data.customerOrders,
        });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to load order details.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleConfirmRejectOrCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTarget) return;

    if (confirmTarget.nextStatus === 'rejected' && confirmReason.trim().length < 3) {
      setActionError('Please enter a rejection reason (at least 3 characters).');
      return;
    }

    const target = confirmTarget;
    const reasonText = confirmReason.trim() || null;
    setConfirmTarget(null);
    setConfirmReason('');
    await executeStatusChange(target.order, target.nextStatus, reasonText);
  };

  return (
    <AdminGuard>
      <AdminShell>
        <div className="page-header">
          <div>
            <h1 className="page-title">Orders Management</h1>
            <p className="page-subtitle">Live kitchen queue and order actions.</p>
          </div>
          <div className="page-header-actions">
            <button
              type="button"
              className={`btn ${autoAcceptEnabled ? 'btn-primary' : 'btn-outline'}`}
              aria-pressed={autoAcceptEnabled}
              onClick={() => setAutoAcceptEnabled((prev) => !prev)}>
              <span>{autoAcceptEnabled ? 'Auto-Accept ON' : 'Auto-Accept OFF'}</span>
            </button>
            <button
              type="button"
              className="btn btn-outline"
              aria-pressed={soundEnabled}
              onClick={() => setSoundEnabled((prev) => !prev)}>
              {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
              <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
            </button>
            <button
              type="button"
              className="btn btn-outline"
              disabled={orders.length === 0}
              onClick={() => downloadOrdersCsv(orders)}>
              <Download size={15} />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setLoading(true);
                void loadOrders(true);
              }}>
              <RefreshCw size={15} />
              <span>Refresh Queue</span>
            </button>
          </div>
        </div>

        {/* New Order Attention Strip */}
        {placedCountInView > 0 && statusFilter !== 'placed' ? (
          <div
            className="card"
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
              <strong style={{ fontSize: 13 }}>
                {placedCountInView} new {placedCountInView === 1 ? 'order' : 'orders'} waiting
              </strong>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              style={{ minHeight: 30, padding: '4px 12px', fontSize: 12 }}
              onClick={() => setStatusFilter('placed')}>
              View New Orders
            </button>
          </div>
        ) : null}

        {/* Quick Status Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {QUICK_STATUS_PILLS.map((pill) => (
            <button
              key={pill.value}
              type="button"
              className={`settings-tab-pill ${statusFilter === pill.value ? 'active' : ''}`}
              onClick={() => setStatusFilter(pill.value)}>
              {pill.label}
            </button>
          ))}
        </div>

        {/* Search & Filters */}
        <div className="card filters-bar">
          <div className="filter-search-wrap">
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="search"
              className="input"
              style={{ width: '100%', paddingLeft: 32 }}
              placeholder="Search order # or customer..."
              aria-label="Search orders"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <select
            className="select"
            aria-label="Filter by date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as DateRangeFilter)}>
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
          </select>
        </div>

        {error || actionError ? (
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
              gap: 12,
            }}>
            <span>{error ?? actionError}</span>
            {error ? (
              <button type="button" className="btn btn-outline" onClick={() => void loadOrders(true)}>
                Retry
              </button>
            ) : null}
          </div>
        ) : null}

        {loading ? (
          <div className="card">Loading incoming orders...</div>
        ) : orders.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 32 }}>
            <h3 style={{ margin: '0 0 6px' }}>No matching orders</h3>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>
              Adjust filters or wait for new orders.
            </p>
          </div>
        ) : (
          <div className="orders-grid">
            {orders.map((order) => {
              const allowedNext =
                staffProfile && isStaffRole(staffProfile.role)
                  ? getAllowedNextStatuses(order.status, staffProfile.role)
                  : [];
              const isBusy = updatingOrderId === order.id;
              const isActiveKitchen =
                order.status === 'placed' ||
                order.status === 'accepted' ||
                order.status === 'preparing' ||
                order.status === 'ready_for_pickup';

              const addressParts = [
                order.address_snapshot.address_line?.replace(/\n+/g, ', '),
                order.address_snapshot.landmark,
                order.address_snapshot.locality,
                order.address_snapshot.city,
                order.address_snapshot.postal_code,
              ]
                .map((p) => (typeof p === 'string' ? p.trim() : ''))
                .filter(Boolean);

              const addrLat = order.address_snapshot.latitude;
              const addrLng = order.address_snapshot.longitude;
              const hasAddressCoords =
                addrLat != null &&
                addrLng != null &&
                Number.isFinite(addrLat) &&
                Number.isFinite(addrLng);

              const hasDriverAssignment = assignedOrderIds.has(order.id);
              const assignedDriverName = assignedDriverNames[order.id];
              const prepBadge = getPrepCountdownBadge(order, estimatedPrepMinutes, nowTickMs);

              return (
                <article key={order.id} className="card order-card">
                  <div className="order-card-head">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 16 }}>{order.order_number}</strong>
                        <span className={`badge badge-${STATUS_TONE[order.status]}`}>
                          {WORKFLOW_STATUS_LABELS[order.status]}
                        </span>
                        {isActiveKitchen ? (
                          <span className="badge badge-warning">
                            {formatElapsedShort(order.placed_at)}
                          </span>
                        ) : null}
                        {prepBadge ? (
                          <span className={`badge badge-${prepBadge.tone}`}>
                            {prepBadge.label}
                          </span>
                        ) : null}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                        Placed {new Date(order.placed_at).toLocaleString()}
                      </div>
                    </div>

                    <div className="order-card-total">
                      <div style={{ fontSize: 18, fontWeight: 800 }}>
                        {formatPaise(order.total_paise, order.currency)}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {PAYMENT_METHOD_TEXT[order.payment_method]} •{' '}
                        {PAYMENT_STATUS_TEXT[order.payment_status] ?? order.payment_status}
                      </div>
                    </div>
                  </div>

                  <div className="order-meta-grid">
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                        CUSTOMER &amp; DELIVERY
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>
                        {order.customer_name} • {order.customer_phone}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                        {addressParts.join(', ')}
                        {hasAddressCoords ? (
                          <a
                            href={`https://www.google.com/maps?q=${addrLat},${addrLng}`}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              marginLeft: 8,
                              color: 'var(--primary)',
                              fontWeight: 700,
                              fontSize: 12,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 3,
                            }}>
                            <ExternalLink size={11} />
                            Map
                          </a>
                        ) : null}
                      </div>
                      {order.notes ? (
                        <div style={{ fontSize: 12, color: 'var(--primary)', marginTop: 4 }}>
                          Note: &ldquo;{order.notes}&rdquo;
                        </div>
                      ) : null}
                    </div>

                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                        ORDER ITEMS
                      </div>
                      <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13 }}>
                        {(order.order_items ?? []).map((item) => (
                          <li key={item.id} style={{ marginBottom: 4 }}>
                            <strong>
                              {item.quantity} × {item.product_name}
                            </strong>
                            {item.variant_name ? ` (${item.variant_name})` : ''}
                            {item.addons_snapshot?.length > 0
                              ? ` — Add-ons: ${item.addons_snapshot.map((a) => a.name).join(', ')}`
                              : ''}
                            {item.special_instructions
                              ? ` [Note: ${item.special_instructions}]`
                              : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="order-card-actions">
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      {hasDriverAssignment &&
                      (order.status === 'ready_for_pickup' || order.status === 'out_for_delivery') ? (
                        <Link
                          href="/deliveries"
                          className="btn btn-outline"
                          style={{ borderColor: 'var(--primary)', color: 'var(--primary)' }}>
                          <Truck size={14} />
                          <span>
                            {assignedDriverName
                              ? `With Rider: ${assignedDriverName} • Track →`
                              : 'With Rider • Track →'}
                          </span>
                        </Link>
                      ) : null}
                      {allowedNext.map((nextStatus) => {
                        const isDestructive =
                          nextStatus === 'rejected' || nextStatus === 'cancelled';

                        // After Ready for Pickup, handover goes cleanly to Rider assignment instead of manual dispatch
                        if (
                          nextStatus === 'out_for_delivery' &&
                          staffProfile?.role === 'admin'
                        ) {
                          if (hasDriverAssignment) return null;
                          return (
                            <button
                              key="assign_rider"
                              type="button"
                              disabled={isBusy}
                              className="btn btn-primary"
                              onClick={() => void handleOpenAssignRider(order)}>
                              <Truck size={14} />
                              <span>Assign Rider</span>
                            </button>
                          );
                        }

                        if (nextStatus === 'delivered' && hasDriverAssignment) {
                          return null;
                        }

                        return (
                          <button
                            key={nextStatus}
                            type="button"
                            disabled={isBusy}
                            className={`btn ${isDestructive ? 'btn-danger' : 'btn-primary'}`}
                            onClick={() => {
                              if (isDestructive) {
                                setConfirmReason('');
                                setConfirmTarget({ order, nextStatus });
                              } else {
                                void executeStatusChange(order, nextStatus);
                              }
                            }}>
                            {updatingActionKey === `${order.id}:${nextStatus}`
                              ? 'Updating...'
                              : getNextActionLabel(nextStatus)}
                          </button>
                        );
                      })}
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {order.customer_phone ? (
                        <a href={`tel:${order.customer_phone}`} className="btn btn-outline">
                          <Phone size={14} />
                          <span>Call</span>
                        </a>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-outline"
                        aria-label={`Print ${order.order_number}`}
                        onClick={() => printOrderTicket(order)}>
                        <Printer size={14} />
                        <span>Print</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        aria-label="Full Details & Customer History"
                        disabled={loadingDetail}
                        onClick={() => void handleOpenDetail(order.id)}>
                        Details &amp; Bill
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}

            {hasMore ? (
              <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 6 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={loadingMore}
                  onClick={() => {
                    setLoadingMore(true);
                    void loadOrders(false);
                  }}>
                  {loadingMore ? 'Loading more...' : 'Load More Orders'}
                </button>
              </div>
            ) : null}
          </div>
        )}

        {/* Inline Assign Rider Modal (Handover from Kitchen to Delivery) */}
        {assignModalOrder ? (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Assign Rider">
            <form className="modal-panel" onSubmit={(e) => void handleConfirmAssignRider(e)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>
                    Assign Rider — {assignModalOrder.order_number}
                  </h2>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    Hand over this ready order to a delivery partner. They handle pickup, OTP &amp; completion.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  aria-label="Close assign rider"
                  onClick={() => setAssignModalOrder(null)}>
                  <X size={16} />
                </button>
              </div>

              {loadingDrivers ? (
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  Checking available riders...
                </div>
              ) : availableDrivers.filter((d) => d.is_active && d.availability_status === 'available').length === 0 ? (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--warning-soft, #FFF7ED)',
                    color: 'var(--warning)',
                    fontSize: 13,
                    fontWeight: 600,
                    display: 'grid',
                    gap: 8,
                  }}>
                  <span>
                    No riders are currently Available (busy or offline). Check Delivery Management or send via self-delivery below.
                  </span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Link href="/deliveries" className="btn btn-outline">
                      Open Delivery Management
                    </Link>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => {
                        const target = assignModalOrder;
                        setAssignModalOrder(null);
                        void executeStatusChange(target, 'out_for_delivery');
                      }}>
                      Self-Delivery (No Rider App)
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
                    Select Available Rider
                    <select
                      className="select"
                      value={selectedDriverId}
                      onChange={(e) => setSelectedDriverId(e.target.value)}>
                      {availableDrivers
                        .filter((d) => d.is_active && d.availability_status === 'available')
                        .map((driver) => (
                          <option key={driver.user_id} value={driver.user_id}>
                            {driver.full_name}
                            {driver.vehicle_type ? ` (${driver.vehicle_type})` : ''}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700 }}>
                    Note for Rider (Optional)
                    <textarea
                      className="textarea"
                      rows={2}
                      value={assignNotes}
                      onChange={(e) => setAssignNotes(e.target.value)}
                      placeholder="e.g. Collect COD cash, hot bag packed"
                    />
                  </label>
                </>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setAssignModalOrder(null)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!selectedDriverId || assigningDriver || loadingDrivers}>
                  {assigningDriver ? 'Assigning...' : 'Hand Over to Rider'}
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {/* Reject / Cancel Confirmation Modal */}
        {confirmTarget ? (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Confirm Order Action">
            <form className="modal-panel" onSubmit={handleConfirmRejectOrCancel}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontSize: 18 }}>
                  {confirmTarget.nextStatus === 'rejected'
                    ? `Reject ${confirmTarget.order.order_number}?`
                    : `Cancel ${confirmTarget.order.order_number}?`}
                </h2>
                <button
                  type="button"
                  className="btn btn-outline"
                  aria-label="Close confirmation"
                  onClick={() => setConfirmTarget(null)}>
                  <X size={16} />
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {REASON_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="btn btn-outline"
                    style={{ minHeight: 28, padding: '3px 10px', fontSize: 12 }}
                    onClick={() => setConfirmReason(preset)}>
                    {preset}
                  </button>
                ))}
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                {confirmTarget.nextStatus === 'rejected'
                  ? 'Reason (Required)'
                  : 'Reason (Optional)'}
                <textarea
                  className="textarea"
                  rows={3}
                  value={confirmReason}
                  onChange={(e) => setConfirmReason(e.target.value)}
                  placeholder="e.g. Dish out of stock"
                />
              </label>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setConfirmTarget(null)}>
                  Keep Order
                </button>
                <button type="submit" className="btn btn-danger">
                  {confirmTarget.nextStatus === 'rejected'
                    ? 'Confirm Reject Order'
                    : 'Confirm Cancel Order'}
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {/* Full Order Details + Audit History + Customer Order History Drawer */}
        {detailOrder ? (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Order & Customer History">
            <div className="modal-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 19 }}>{detailOrder.order.order_number}</h2>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {detailOrder.order.customer_name} ({detailOrder.order.customer_phone})
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => printOrderTicket(detailOrder.order)}>
                    <Printer size={14} />
                    <span>Print Bill</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    aria-label="Close order details"
                    onClick={() => setDetailOrder(null)}>
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="card" style={{ background: 'var(--surface-muted)' }}>
                <div style={{ fontWeight: 700, marginBottom: 6, fontSize: 13 }}>
                  Bill Summary
                </div>
                <div style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div>
                    Payment: {PAYMENT_METHOD_TEXT[detailOrder.order.payment_method]} •{' '}
                    {PAYMENT_STATUS_TEXT[detailOrder.order.payment_status] ??
                      detailOrder.order.payment_status}
                  </div>
                  <div>Subtotal: {formatPaise(detailOrder.order.subtotal_paise)}</div>
                  {detailOrder.order.discount_paise > 0 ? (
                    <div>Discount: -{formatPaise(detailOrder.order.discount_paise)}</div>
                  ) : null}
                  <div>Delivery: {formatPaise(detailOrder.order.delivery_fee_paise)}</div>
                  <div>Packaging: {formatPaise(detailOrder.order.packaging_fee_paise)}</div>
                  <div>Tax: {formatPaise(detailOrder.order.tax_paise)}</div>
                  <strong>Final Total: {formatPaise(detailOrder.order.total_paise)}</strong>
                </div>
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>Status History</h3>
                {detailOrder.history.map((h) => (
                  <div
                    key={h.id}
                    style={{
                      fontSize: 13,
                      padding: '6px 0',
                      borderBottom: '1px solid var(--border)',
                    }}>
                    <strong>{WORKFLOW_STATUS_LABELS[h.new_status] ?? h.new_status}</strong> •{' '}
                    {new Date(h.created_at).toLocaleString()}
                    {h.note ? (
                      <div style={{ color: 'var(--text-secondary)', fontSize: 12 }}>{h.note}</div>
                    ) : null}
                  </div>
                ))}
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>
                  Customer Order History ({detailOrder.customerOrders.length})
                </h3>
                {detailOrder.customerOrders.map((co) => (
                  <div
                    key={co.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: 13,
                      padding: '6px 0',
                      borderBottom: '1px solid var(--border)',
                    }}>
                    <div>
                      <strong>{co.order_number}</strong> • {new Date(co.placed_at).toLocaleDateString()}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span>{formatPaise(co.total_paise, co.currency)}</span>
                      <span className={`badge badge-${STATUS_TONE[co.status]}`}>
                        {WORKFLOW_STATUS_LABELS[co.status]}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </AdminShell>
    </AdminGuard>
  );
}
