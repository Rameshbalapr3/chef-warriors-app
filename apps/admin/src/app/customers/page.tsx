'use client';

import { Phone, RefreshCw, Search, X } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { AdminGuard } from '@/components/AdminGuard';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/features/auth/AdminAuthContext';
import { formatPaise } from '@/lib/money';
import { STATUS_TONE, WORKFLOW_STATUS_LABELS } from '@/lib/orderWorkflow';
import { getSupabaseBrowserClient } from '@/lib/supabaseClient';
import type { CustomerDirectoryEntry } from '@/types/admin';

type SegmentFilter = 'all' | 'repeat' | 'single';

export default function CustomersPage() {
  const { staffProfile } = useAdminAuth();
  const [customers, setCustomers] = useState<CustomerDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [segment, setSegment] = useState<SegmentFilter>('all');
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerDirectoryEntry | null>(null);

  const loadCustomers = useCallback(async () => {
    setError(null);
    try {
      const { data } = await getSupabaseBrowserClient().auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        throw new Error('Admin session expired. Please sign in again.');
      }
      const res = await fetch('/api/customers', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      const payload = (await res.json().catch(() => ({}))) as {
        customers?: CustomerDirectoryEntry[];
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(payload.error?.message || `Unable to load customers (${res.status}).`);
      }
      setCustomers(payload.customers ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load customers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (staffProfile?.role !== 'admin') return;
    void loadCustomers();
  }, [loadCustomers, staffProfile?.role]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (segment === 'repeat' && c.order_count < 2) return false;
      if (segment === 'single' && c.order_count !== 1) return false;
      if (!q) return true;
      return (
        c.full_name.toLowerCase().includes(q) ||
        (c.phone ?? '').toLowerCase().includes(q) ||
        (c.email ?? '').toLowerCase().includes(q)
      );
    });
  }, [customers, searchQuery, segment]);

  const repeatCount = useMemo(
    () => customers.filter((c) => c.order_count >= 2).length,
    [customers],
  );
  const lifetimeRevenuePaise = useMemo(
    () => customers.reduce((sum, c) => sum + c.total_spent_paise, 0),
    [customers],
  );

  return (
    <AdminGuard allowedRoles={['admin']}>
      <AdminShell>
        <div className="page-header">
          <div>
            <h1 className="page-title">Customers</h1>
            <p className="page-subtitle">Customer contact directory and order history.</p>
          </div>
          <div className="page-header-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setLoading(true);
                void loadCustomers();
              }}>
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <section className="kpi-grid kpi-grid-3" aria-label="Customer Metrics">
          <div className="card kpi-card">
            <span className="kpi-label">Total Customers</span>
            <span className="kpi-value">{customers.length}</span>
          </div>
          <div className="card kpi-card">
            <span className="kpi-label">Repeat Buyers (2+)</span>
            <span className="kpi-value">{repeatCount}</span>
          </div>
          <div className="card kpi-card">
            <span className="kpi-label">Lifetime Spend</span>
            <span className="kpi-value">{formatPaise(lifetimeRevenuePaise)}</span>
          </div>
        </section>

        {error ? (
          <div
            role="alert"
            className="card"
            style={{
              background: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--danger)',
              fontWeight: 600,
            }}>
            {error}
          </div>
        ) : null}

        {!loading && customers.length > 0 ? (
          <div className="filters-bar">
            <div className="filter-search-wrap">
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="search"
                className="input"
                aria-label="Search customers"
                placeholder="Search name, phone, or email..."
                style={{ paddingLeft: 34 }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(
                [
                  ['all', `All (${customers.length})`],
                  ['repeat', `Repeat (${repeatCount})`],
                  ['single', `1 Order (${customers.filter((c) => c.order_count === 1).length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`settings-tab-pill ${segment === key ? 'active' : ''}`}
                  onClick={() => setSegment(key)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="card">Loading customers...</div>
        ) : filteredCustomers.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 28, color: 'var(--text-secondary)' }}>
            {customers.length === 0 ? 'No customers yet.' : 'No customers match your search.'}
          </div>
        ) : (
          <div className="orders-grid">
            {filteredCustomers.map((customer) => (
              <article key={customer.id} className="card catalog-card-row">
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 16 }}>{customer.full_name}</strong>
                    {customer.order_count >= 2 ? (
                      <span className="badge badge-success">Repeat</span>
                    ) : null}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 3 }}>
                    {customer.phone ?? 'No phone'}
                    {customer.email ? ` • ${customer.email}` : ''}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {customer.order_count} {customer.order_count === 1 ? 'order' : 'orders'} • Total{' '}
                    <strong>{formatPaise(customer.total_spent_paise)}</strong>
                    {customer.last_order_at
                      ? ` • Last order ${new Date(customer.last_order_at).toLocaleDateString()}`
                      : ''}
                  </div>
                </div>

                <div className="catalog-card-actions">
                  {customer.phone ? (
                    <a href={`tel:${customer.phone}`} className="btn btn-outline">
                      <Phone size={14} />
                      <span>Call</span>
                    </a>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setSelectedCustomer(customer)}>
                    Orders ({customer.order_count})
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        {selectedCustomer ? (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Customer Orders">
            <div className="modal-panel">
              <div className="modal-head">
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>{selectedCustomer.full_name}</h2>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {selectedCustomer.phone ?? 'No phone'}
                    {selectedCustomer.email ? ` • ${selectedCustomer.email}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  aria-label="Close customer orders"
                  onClick={() => setSelectedCustomer(null)}>
                  <X size={16} />
                </button>
              </div>

              {selectedCustomer.orders.length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>No orders placed yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {selectedCustomer.orders.map((order) => (
                    <div
                      key={order.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingBottom: 8,
                        borderBottom: '1px solid var(--border)',
                        fontSize: 13,
                        gap: 10,
                      }}>
                      <div>
                        <strong>{order.order_number}</strong>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {new Date(order.placed_at).toLocaleString()}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong>{formatPaise(order.total_paise, order.currency)}</strong>
                        <span className={`badge badge-${STATUS_TONE[order.status]}`}>
                          {WORKFLOW_STATUS_LABELS[order.status]}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setSelectedCustomer(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </AdminShell>
    </AdminGuard>
  );
}
