'use client';

import { RefreshCw, Search, X } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';

import { AdminGuard } from '@/components/AdminGuard';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/features/auth/AdminAuthContext';
import { isAdminSupabaseConfigured } from '@/lib/env';
import { formatPaise } from '@/lib/money';
import {
  ADMIN_FILTER_STATUSES,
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
import type { AdminOrder, OrderStatus, OrderStatusHistoryEntry } from '@/types/admin';

let ordersChannelSeq = 0;

export default function OrdersManagementPage() {
  const { staffProfile } = useAdminAuth();

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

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
        setOrders((prev) => (reset ? res.orders : [...prev, ...res.orders]));
        setHasMore(res.hasMore);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load orders.');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [dateFilter, debouncedSearchQuery, orders.length, statusFilter],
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

  const executeStatusChange = async (
    order: AdminOrder,
    nextStatus: OrderStatus,
    reason?: string | null,
  ) => {
    setActionError(null);
    setUpdatingOrderId(order.id);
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
            <p className="page-subtitle">
              Real-time kitchen ticket queue, status workflow, and customer order details.
            </p>
          </div>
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

        {/* Search & Filters */}
        <div className="card filters-bar">
          <div style={{ position: 'relative', flex: '1 1 240px' }}>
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
              placeholder="Search order number or customer..."
              aria-label="Search orders"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <select
            className="select"
            aria-label="Filter by order status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}>
            {ADMIN_FILTER_STATUSES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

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
              Adjust your filters or wait for new customer orders to arrive.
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

              const addressParts = [
                order.address_snapshot.address_line?.replace(/\n+/g, ', '),
                order.address_snapshot.landmark,
                order.address_snapshot.locality,
                order.address_snapshot.city,
                order.address_snapshot.postal_code,
              ]
                .map((p) => (typeof p === 'string' ? p.trim() : ''))
                .filter(Boolean);

              return (
                <article key={order.id} className="card order-card">
                  <div className="order-card-head">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <strong style={{ fontSize: 16 }}>{order.order_number}</strong>
                        <span className={`badge badge-${STATUS_TONE[order.status]}`}>
                          {WORKFLOW_STATUS_LABELS[order.status]}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                        Placed {new Date(order.placed_at).toLocaleString()}
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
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
                      </div>
                      {order.notes ? (
                        <div style={{ fontSize: 12, color: 'var(--primary)', marginTop: 4 }}>
                          Order note: &ldquo;{order.notes}&rdquo;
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

                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 8,
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      paddingTop: 10,
                      borderTop: '1px solid var(--border)',
                    }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {allowedNext.map((nextStatus) => {
                        const isDestructive =
                          nextStatus === 'rejected' || nextStatus === 'cancelled';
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
                            {isBusy ? 'Updating...' : getNextActionLabel(nextStatus)}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={loadingDetail}
                      onClick={() => void handleOpenDetail(order.id)}>
                      Full Details &amp; Customer History
                    </button>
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

              <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>
                This action notifies the customer and updates the order status immediately.
              </p>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600 }}>
                {confirmTarget.nextStatus === 'rejected'
                  ? 'Rejection Reason (Required)'
                  : 'Cancellation Reason (Optional)'}
                <textarea
                  className="textarea"
                  rows={3}
                  value={confirmReason}
                  onChange={(e) => setConfirmReason(e.target.value)}
                  placeholder="e.g. Dish out of stock for evening service"
                />
              </label>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 19 }}>{detailOrder.order.order_number}</h2>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Customer: {detailOrder.order.customer_name} ({detailOrder.order.customer_phone})
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  aria-label="Close order details"
                  onClick={() => setDetailOrder(null)}>
                  <X size={16} />
                </button>
              </div>

              <div className="card" style={{ background: 'var(--surface-muted)' }}>
                <div style={{ fontWeight: 700, marginBottom: 6, fontSize: 13 }}>
                  Receipt &amp; Payment Status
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
                <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>Status Audit History</h3>
                {detailOrder.history.map((h) => (
                  <div
                    key={h.id}
                    style={{
                      fontSize: 13,
                      padding: '6px 0',
                      borderBottom: '1px solid var(--border)',
                    }}>
                    <strong>{WORKFLOW_STATUS_LABELS[h.new_status] ?? h.new_status}</strong> •{' '}
                    {new Date(h.created_at).toLocaleString()} ({h.actor_role}
                    {h.actor_id ? ` ${h.actor_id.slice(0, 8)}` : ''})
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
