'use client';

import {
  Clock,
  ExternalLink,
  History,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { AdminGuard } from '@/components/AdminGuard';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/features/auth/AdminAuthContext';
import {
  AVAILABILITY_LABELS,
  AVAILABILITY_TONE,
  DELIVERY_ASSIGNMENT_STATUS_LABELS,
  DELIVERY_STATUS_TONE,
  canOrderAcceptDeliveryAssignment,
  canReassignDeliveryStatus,
} from '@/lib/deliveryWorkflow';
import { isAdminSupabaseConfigured } from '@/lib/env';
import { formatPaise } from '@/lib/money';
import { STATUS_TONE, WORKFLOW_STATUS_LABELS } from '@/lib/orderWorkflow';
import { getSupabaseBrowserClient } from '@/lib/supabaseClient';
import {
  assignOrReassignDelivery,
  cancelDeliveryAssignment,
  fetchAdminDeliveryOverview,
  fetchDeliveryHistory,
  updateDeliveryStaffStatus,
} from '@/services/deliveryAdminService';
import type {
  AdminDeliveryItemSummary,
  DeliveryAssignmentHistoryEntry,
  DeliveryAvailabilityStatus,
  DeliveryDashboardOverview,
  DeliveryStaffMember,
  DeliveryStatusHistoryEntry,
  DriverLocationPing,
} from '@/types/admin';

type DeliveryTab = 'awaiting' | 'active' | 'staff' | 'completed' | 'failed';
type StaffFilter = 'all' | DeliveryAvailabilityStatus;

let deliveriesChannelSeq = 0;

const EMPTY_OVERVIEW: DeliveryDashboardOverview = {
  stats: {
    availableStaff: 0,
    busyStaff: 0,
    offlineStaff: 0,
    awaitingAssignment: 0,
    activeDeliveries: 0,
    completedDeliveries: 0,
    failedDeliveries: 0,
  },
  staffMembers: [],
  awaitingOrders: [],
  activeDeliveries: [],
  completedDeliveries: [],
  failedDeliveries: [],
};

function formatOrderAddress(item: AdminDeliveryItemSummary): string {
  const addr = item.order.address_snapshot;
  return [
    addr.address_line?.replace(/\n+/g, ', '),
    addr.landmark ? `Near ${addr.landmark}` : '',
    addr.locality,
    addr.city,
    addr.postal_code,
  ]
    .filter((part) => typeof part === 'string' && part.trim().length > 0)
    .join(', ');
}

export default function DeliveryManagementPage() {
  const { staffProfile } = useAdminAuth();
  const [overview, setOverview] = useState<DeliveryDashboardOverview>(EMPTY_OVERVIEW);
  const [activeTab, setActiveTab] = useState<DeliveryTab>('awaiting');
  const [staffFilter, setStaffFilter] = useState<StaffFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [busyStaffId, setBusyStaffId] = useState<string | null>(null);

  // Assign / Reassign modal state
  const [assignModalItem, setAssignModalItem] = useState<AdminDeliveryItemSummary | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [assignNotes, setAssignNotes] = useState('');

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState<AdminDeliveryItemSummary | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Edit Delivery Staff Vehicle & Phone modal state
  const [editingStaff, setEditingStaff] = useState<DeliveryStaffMember | null>(null);
  const [editPhone, setEditPhone] = useState('');
  const [editVehicleType, setEditVehicleType] = useState('Scooter');
  const [editVehicleNumber, setEditVehicleNumber] = useState('');
  const [savingStaff, setSavingStaff] = useState(false);

  // Night COD Cash Settlement Tally state (stored locally per date)
  const todayStorageKey = `cw-admin-cod-settled-${new Date().toISOString().slice(0, 10)}`;
  const [settledDriverIds, setSettledDriverIds] = useState<Record<string, string>>({});

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(todayStorageKey);
      if (raw) {
        setSettledDriverIds(JSON.parse(raw) as Record<string, string>);
      }
    } catch {
      // Ignore storage read failure
    }
  }, [todayStorageKey]);

  const toggleDriverCodSettled = (driverId: string) => {
    setSettledDriverIds((prev) => {
      const next = { ...prev };
      if (next[driverId]) {
        delete next[driverId];
      } else {
        next[driverId] = new Date().toISOString();
      }
      try {
        window.localStorage.setItem(todayStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage write failure
      }
      return next;
    });
  };

  // History modal state
  const [historyModal, setHistoryModal] = useState<{
    item: AdminDeliveryItemSummary;
    statusHistory: DeliveryStatusHistoryEntry[];
    assignmentHistory: DeliveryAssignmentHistoryEntry[];
    recentLocations: DriverLocationPing[];
  } | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const loadOverview = useCallback(async () => {
    setError(null);
    try {
      const next = await fetchAdminDeliveryOverview();
      setOverview(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load delivery overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!staffProfile || staffProfile.role !== 'admin') return;
    void loadOverview();
  }, [loadOverview, staffProfile]);

  useEffect(() => {
    if (!staffProfile || staffProfile.role !== 'admin' || !isAdminSupabaseConfigured()) return;

    const supabase = getSupabaseBrowserClient();
    const channel = supabase
      .channel(`admin-deliveries-live-${++deliveriesChannelSeq}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_assignments' }, () => {
        void loadOverview();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'delivery_staff_profiles' }, () => {
        void loadOverview();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => {
        void loadOverview();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'driver_locations' }, () => {
        void loadOverview();
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadOverview, staffProfile]);

  const availableDrivers = useMemo(
    () =>
      overview.staffMembers.filter(
        (m) => m.is_active && m.availability_status === 'available' && !m.active_order_id,
      ),
    [overview.staffMembers],
  );

  const staffLookup = useMemo(() => {
    const map = new Map<string, DeliveryStaffMember>();
    for (const member of overview.staffMembers) {
      map.set(member.user_id, member);
    }
    return map;
  }, [overview.staffMembers]);

  const driverCodStats = useMemo(() => {
    const map = new Map<
      string,
      {
        collectedPaise: number;
        todayCollectedPaise: number;
        pendingPaise: number;
        deliveredCount: number;
        todayDeliveredCount: number;
      }
    >();
    const today = new Date();
    const allAssigned = [...overview.activeDeliveries, ...overview.completedDeliveries];
    for (const item of allAssigned) {
      const driverId = item.assignment?.driver_id;
      if (!driverId) continue;
      const entry = map.get(driverId) ?? {
        collectedPaise: 0,
        todayCollectedPaise: 0,
        pendingPaise: 0,
        deliveredCount: 0,
        todayDeliveredCount: 0,
      };
      const ts = item.assignment?.delivered_at ?? item.order.delivered_at ?? item.order.placed_at;
      const d = ts ? new Date(ts) : null;
      const isToday =
        d !== null &&
        d.getFullYear() === today.getFullYear() &&
        d.getMonth() === today.getMonth() &&
        d.getDate() === today.getDate();

      if (item.order.status === 'delivered' || item.assignment?.status === 'delivered') {
        entry.deliveredCount += 1;
        if (isToday) entry.todayDeliveredCount += 1;
      }
      if (item.order.payment_method === 'cod' && item.order.status !== 'cancelled') {
        if (item.order.payment_status === 'cod_collected') {
          entry.collectedPaise += item.order.total_paise;
          if (isToday) entry.todayCollectedPaise += item.order.total_paise;
        } else if (item.order.payment_status === 'cod_pending') {
          entry.pendingPaise += item.order.total_paise;
        }
      }
      map.set(driverId, entry);
    }
    return map;
  }, [overview.activeDeliveries, overview.completedDeliveries]);

  const fleetTodayCashSummary = useMemo(() => {
    let totalTodayCodPaise = 0;
    let settledTodayCodPaise = 0;
    for (const member of overview.staffMembers) {
      const stat = driverCodStats.get(member.user_id);
      if (!stat) continue;
      totalTodayCodPaise += stat.todayCollectedPaise;
      if (settledDriverIds[member.user_id]) {
        settledTodayCodPaise += stat.todayCollectedPaise;
      }
    }
    return {
      totalTodayCodPaise,
      settledTodayCodPaise,
      unsettledTodayCodPaise: Math.max(0, totalTodayCodPaise - settledTodayCodPaise),
    };
  }, [driverCodStats, overview.staffMembers, settledDriverIds]);

  const handleQuickAutoAssign = async (item: AdminDeliveryItemSummary) => {
    const firstFree = availableDrivers[0];
    if (!firstFree) return;
    setBusyOrderId(item.order.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      await assignOrReassignDelivery({
        orderId: item.order.id,
        driverId: firstFree.user_id,
        notes: null,
      });
      setActionSuccess(
        `Quick-assigned ${item.order.order_number} to ${firstFree.full_name}.`,
      );
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to auto-assign rider.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return overview.staffMembers.filter((m) => {
      if (staffFilter !== 'all' && m.availability_status !== staffFilter) return false;
      if (!q) return true;
      return (
        m.full_name.toLowerCase().includes(q) ||
        (m.phone ?? '').toLowerCase().includes(q) ||
        (m.vehicle_number ?? '').toLowerCase().includes(q)
      );
    });
  }, [overview.staffMembers, searchQuery, staffFilter]);

  const filterOrderItems = useCallback(
    (items: AdminDeliveryItemSummary[]) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return items;
      return items.filter(
        ({ order, assignment }) =>
          order.order_number.toLowerCase().includes(q) ||
          order.customer_name.toLowerCase().includes(q) ||
          order.customer_phone.toLowerCase().includes(q) ||
          (assignment?.driver_name_snapshot ?? '').toLowerCase().includes(q),
      );
    },
    [searchQuery],
  );

  const openAssignModal = (item: AdminDeliveryItemSummary) => {
    setActionError(null);
    setActionSuccess(null);
    setAssignModalItem(item);
    setSelectedDriverId(availableDrivers[0]?.user_id ?? '');
    setAssignNotes(item.assignment?.notes ?? '');
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalItem || !selectedDriverId) {
      setActionError('Please choose an available delivery partner.');
      return;
    }

    setBusyOrderId(assignModalItem.order.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await assignOrReassignDelivery({
        orderId: assignModalItem.order.id,
        driverId: selectedDriverId,
        notes: assignNotes.trim() || null,
      });
      setAssignModalItem(null);
      setActionSuccess(
        `Order ${assignModalItem.order.order_number} ${res.action === 'reassigned' ? 'reassigned' : 'assigned'} successfully.`,
      );
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to assign delivery.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleCancelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 3) {
      setActionError('Please enter a cancellation reason (at least 3 characters).');
      return;
    }

    setBusyOrderId(cancelTarget.order.id);
    setActionError(null);
    setActionSuccess(null);
    try {
      await cancelDeliveryAssignment({
        orderId: cancelTarget.order.id,
        reason: cancelReason.trim(),
      });
      setActionSuccess(`Delivery assignment for ${cancelTarget.order.order_number} cancelled.`);
      setCancelTarget(null);
      setCancelReason('');
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to cancel assignment.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleOpenHistory = async (item: AdminDeliveryItemSummary) => {
    setLoadingHistory(true);
    setActionError(null);
    try {
      const hist = await fetchDeliveryHistory(item.order.id);
      setHistoryModal({
        item,
        statusHistory: hist.status_history,
        assignmentHistory: hist.assignment_history,
        recentLocations: hist.recent_locations,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to load delivery history.');
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleSaveStaffVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    setSavingStaff(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      await updateDeliveryStaffStatus({
        userId: editingStaff.user_id,
        phone: editPhone,
        vehicleType: editVehicleType,
        vehicleNumber: editVehicleNumber,
      });
      setActionSuccess(`Updated staff details for ${editingStaff.full_name}.`);
      setEditingStaff(null);
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update delivery staff.');
    } finally {
      setSavingStaff(false);
    }
  };

  const handleToggleStaffActive = async (member: DeliveryStaffMember) => {
    setActionError(null);
    setActionSuccess(null);
    setBusyStaffId(member.user_id);
    try {
      await updateDeliveryStaffStatus({
        userId: member.user_id,
        isActive: !member.is_active,
      });
      setActionSuccess(
        `${member.full_name} marked ${member.is_active ? 'inactive' : 'active'}.`,
      );
      await loadOverview();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update staff status.');
    } finally {
      setBusyStaffId(null);
    }
  };

  const visibleList: AdminDeliveryItemSummary[] = useMemo(() => {
    if (activeTab === 'awaiting') return filterOrderItems(overview.awaitingOrders);
    if (activeTab === 'active') return filterOrderItems(overview.activeDeliveries);
    if (activeTab === 'completed') return filterOrderItems(overview.completedDeliveries);
    if (activeTab === 'failed') return filterOrderItems(overview.failedDeliveries);
    return [];
  }, [activeTab, filterOrderItems, overview]);

  const readyAwaitingCount = overview.awaitingOrders.filter(
    (entry) => entry.order.status === 'ready_for_pickup',
  ).length;
  const awaitingSubLabel =
    overview.stats.awaitingAssignment === 0
      ? 'Queue clear'
      : readyAwaitingCount === overview.stats.awaitingAssignment
        ? 'Ready for pickup'
        : `${readyAwaitingCount} ready • ${overview.stats.awaitingAssignment - readyAwaitingCount} in kitchen`;

  const kpis: Array<{
    label: string;
    value: number;
    sub: string;
    tab: DeliveryTab;
  }> = [
    {
      label: 'Available Drivers',
      value: overview.stats.availableStaff,
      sub: `${overview.stats.busyStaff} busy • ${overview.stats.offlineStaff} offline`,
      tab: 'staff',
    },
    {
      label: 'Awaiting Assignment',
      value: overview.stats.awaitingAssignment,
      sub: awaitingSubLabel,
      tab: 'awaiting',
    },
    {
      label: 'Active Deliveries',
      value: overview.stats.activeDeliveries,
      sub: 'Out with drivers',
      tab: 'active',
    },
    {
      label: 'Completed',
      value: overview.stats.completedDeliveries,
      sub:
        overview.stats.failedDeliveries > 0
          ? `${overview.stats.failedDeliveries} failed`
          : 'No failures',
      tab: 'completed',
    },
  ];

  return (
    <AdminGuard allowedRoles={['admin']}>
      <AdminShell>
        <div className="page-header">
          <div>
            <h1 className="page-title">Delivery Management</h1>
            <p className="page-subtitle">Assign riders and track deliveries.</p>
          </div>
          <div className="page-header-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setLoading(true);
                void loadOverview();
              }}>
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Balanced 4-Card Summary */}
        <section className="kpi-grid" aria-label="Delivery Fleet & Queue Metrics">
          {kpis.map((item) => (
            <button
              key={item.label}
              type="button"
              className="card kpi-card"
              style={{ textAlign: 'left', cursor: 'pointer' }}
              onClick={() => setActiveTab(item.tab)}>
              <span className="kpi-label">{item.label}</span>
              <span className="kpi-value">{item.value}</span>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{item.sub}</span>
            </button>
          ))}
        </section>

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
            <button type="button" className="btn btn-outline" onClick={() => void loadOverview()}>
              Retry
            </button>
          </div>
        ) : null}

        {actionError ? (
          <div
            role="alert"
            className="card"
            style={{
              background: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--danger)',
            }}>
            {actionError}
          </div>
        ) : null}

        {actionSuccess ? (
          <div
            role="status"
            className="card"
            style={{
              background: 'var(--success-soft)',
              borderColor: 'var(--success)',
              color: 'var(--success)',
            }}>
            {actionSuccess}
          </div>
        ) : null}

        {/* Filter Tabs & Search */}
        <div className="card filters-bar" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {(
              [
                ['awaiting', `Awaiting Assignment (${overview.stats.awaitingAssignment})`],
                ['active', `Active (${overview.stats.activeDeliveries})`],
                ['staff', `Delivery Staff (${overview.staffMembers.length})`],
                ['completed', `Completed (${overview.stats.completedDeliveries})`],
                ['failed', `Failed (${overview.stats.failedDeliveries})`],
              ] as Array<[DeliveryTab, string]>
            ).map(([tabKey, label]) => (
              <button
                key={tabKey}
                type="button"
                className={`btn ${activeTab === tabKey ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setActiveTab(tabKey)}>
                {label}
              </button>
            ))}
          </div>

          <div className="filter-search-wrap" style={{ maxWidth: 300 }}>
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
              aria-label="Search deliveries"
              style={{ paddingLeft: 32 }}
              placeholder={
                activeTab === 'staff' ? 'Search driver or plate...' : 'Search order # or driver...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <div className="card">Loading deliveries...</div>
        ) : activeTab === 'staff' ? (
          <div className="orders-grid">
            {overview.staffMembers.length > 0 ? (
              <div
                className="card"
                style={{
                  background: 'var(--surface-muted)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                }}>
                <div style={{ fontSize: 13 }}>
                  <strong>Night COD Cash Tally (Today):</strong> Collected{' '}
                  <strong style={{ color: 'var(--success)' }}>
                    {formatPaise(fleetTodayCashSummary.totalTodayCodPaise)}
                  </strong>{' '}
                  • Settled:{' '}
                  <strong>{formatPaise(fleetTodayCashSummary.settledTodayCodPaise)}</strong> •
                  Remaining:{' '}
                  <strong style={{ color: 'var(--warning)' }}>
                    {formatPaise(fleetTodayCashSummary.unsettledTodayCodPaise)}
                  </strong>
                </div>
              </div>
            ) : null}

            {overview.staffMembers.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {(['all', 'available', 'busy', 'offline'] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    className={`settings-tab-pill ${staffFilter === status ? 'active' : ''}`}
                    onClick={() => setStaffFilter(status)}>
                    {status === 'all'
                      ? `All (${overview.staffMembers.length})`
                      : `${AVAILABILITY_LABELS[status]} (${overview.staffMembers.filter((m) => m.availability_status === status).length})`}
                  </button>
                ))}
              </div>
            ) : null}

            {overview.staffMembers.length === 0 ? (
              <div className="card" style={{ color: 'var(--text-secondary)' }}>
                No delivery staff added yet.
              </div>
            ) : filteredStaff.length === 0 ? (
              <div className="card" style={{ color: 'var(--text-secondary)' }}>
                No delivery staff match your filter.
              </div>
            ) : (
              filteredStaff.map((member) => {
                const isBusy = busyStaffId === member.user_id;
                const hasCoords =
                  member.current_latitude != null && member.current_longitude != null;

                return (
                  <div key={member.user_id} className="card catalog-card-row">
                    <div
                      className="catalog-card-info"
                      style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 16 }}>{member.full_name}</strong>
                        <span className={`badge badge-${AVAILABILITY_TONE[member.availability_status]}`}>
                          {AVAILABILITY_LABELS[member.availability_status]}
                        </span>
                        {!member.is_active ? <span className="badge badge-danger">Inactive</span> : null}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                        {member.phone ?? 'No phone'} • {member.vehicle_type || 'No vehicle'}
                        {member.vehicle_number ? ` (${member.vehicle_number})` : ''}
                      </div>
                      {(() => {
                        const cod = driverCodStats.get(member.user_id);
                        if (!cod) return null;
                        const settledAt = settledDriverIds[member.user_id];
                        return (
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                            <span>
                              Today: <strong>{cod.todayDeliveredCount}</strong> • Today COD:{' '}
                              <strong style={{ color: 'var(--success)' }}>
                                {formatPaise(cod.todayCollectedPaise)}
                              </strong>{' '}
                              • Total Delivered: <strong>{cod.deliveredCount}</strong>
                            </span>
                            {cod.pendingPaise > 0 ? (
                              <span>
                                • COD Pending:{' '}
                                <strong style={{ color: 'var(--warning)' }}>
                                  {formatPaise(cod.pendingPaise)}
                                </strong>
                              </span>
                            ) : null}
                            {settledAt ? (
                              <span className="badge badge-success">
                                Today Settled ✓ ({new Date(settledAt).toLocaleTimeString()})
                              </span>
                            ) : null}
                          </div>
                        );
                      })()}
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span>
                          {member.location_updated_at
                            ? `Last GPS: ${new Date(member.location_updated_at).toLocaleTimeString()}`
                            : 'No GPS ping yet'}
                        </span>
                        {hasCoords ? (
                          <a
                            href={`https://www.google.com/maps?q=${member.current_latitude},${member.current_longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: 'var(--primary)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <ExternalLink size={12} />
                            Open Map
                          </a>
                        ) : null}
                      </div>
                    </div>
                    <div className="catalog-card-actions">
                      {member.phone ? (
                        <a href={`tel:${member.phone}`} className="btn btn-outline">
                          <Phone size={14} />
                          <span>Call</span>
                        </a>
                      ) : null}
                      <button
                        type="button"
                        className="btn btn-outline"
                        disabled={isBusy}
                        onClick={() => toggleDriverCodSettled(member.user_id)}>
                        {settledDriverIds[member.user_id] ? 'Undo Settled' : 'Mark Cash Settled ✓'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        disabled={isBusy}
                        onClick={() => {
                          setActionError(null);
                          setEditPhone(member.phone || '');
                          setEditVehicleType(member.vehicle_type || 'Scooter');
                          setEditVehicleNumber(member.vehicle_number || '');
                          setEditingStaff(member);
                        }}>
                        Edit Staff
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        disabled={isBusy}
                        onClick={() => void handleToggleStaffActive(member)}>
                        {member.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : visibleList.length === 0 ? (
          <div className="card" style={{ color: 'var(--text-secondary)' }}>
            {searchQuery.trim()
              ? 'No deliveries match your search.'
              : 'No deliveries in this queue right now.'}
          </div>
        ) : (
          <div className="orders-grid">
            {visibleList.map((item) => {
              const { order, assignment } = item;
              const driverMember = assignment?.driver_id ? staffLookup.get(assignment.driver_id) : null;
              const eligibility = canOrderAcceptDeliveryAssignment(order.status);
              const canAssign =
                eligibility.ok &&
                (!assignment || canReassignDeliveryStatus(assignment.status));
              const canCancel =
                Boolean(assignment) &&
                assignment!.status !== 'delivered' &&
                assignment!.status !== 'cancelled';
              const addrLat = order.address_snapshot.latitude;
              const addrLng = order.address_snapshot.longitude;
              const hasAddressCoords =
                addrLat != null && addrLng != null && Number.isFinite(addrLat) && Number.isFinite(addrLng);

              return (
                <article key={order.id} className="card order-card">
                  <div className="order-card-head">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 16 }}>{order.order_number}</strong>
                        <span className={`badge badge-${STATUS_TONE[order.status]}`}>
                          Kitchen: {WORKFLOW_STATUS_LABELS[order.status]}
                        </span>
                        {assignment ? (
                          <span className={`badge badge-${DELIVERY_STATUS_TONE[assignment.status]}`}>
                            Delivery: {DELIVERY_ASSIGNMENT_STATUS_LABELS[assignment.status]}
                          </span>
                        ) : (
                          <span className="badge badge-warning">Unassigned</span>
                        )}
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                        Customer: <strong>{order.customer_name}</strong> ({order.customer_phone})
                      </div>
                    </div>

                    <div className="order-card-total">
                      <div style={{ fontSize: 17, fontWeight: 800 }}>{formatPaise(order.total_paise)}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        {order.payment_method.toUpperCase()}
                      </div>
                    </div>
                  </div>

                  <div className="order-meta-grid">
                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                        DELIVERY ADDRESS
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                        <MapPin size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        {formatOrderAddress(item)}
                        {hasAddressCoords ? (
                          <a
                            href={`https://www.google.com/maps?q=${addrLat},${addrLng}`}
                            target="_blank"
                            rel="noreferrer"
                            style={{ marginLeft: 8, color: 'var(--primary)', fontWeight: 700, fontSize: 12 }}>
                            Map
                          </a>
                        ) : null}
                      </div>
                      {order.address_snapshot.delivery_instructions ? (
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                          Note: {order.address_snapshot.delivery_instructions}
                        </div>
                      ) : null}
                    </div>

                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                        DISTANCE &amp; ETA
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                        <Clock size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        {item.computed_distance_km !== null
                          ? `${item.computed_distance_km} km • ~${item.computed_eta_minutes ?? '--'} mins`
                          : 'Distance unavailable'}
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                        ASSIGNED PARTNER
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                        <Truck size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        {driverMember
                          ? `${driverMember.full_name} (${driverMember.phone ?? 'No phone'})`
                          : assignment?.driver_name_snapshot ?? 'Not assigned yet'}
                      </div>
                      {item.latest_location ? (
                        <div style={{ fontSize: 12, color: 'var(--success)', marginTop: 2, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                          <span>
                            GPS updated {new Date(item.latest_location.recorded_at).toLocaleTimeString()}
                          </span>
                          <a
                            href={`https://www.google.com/maps?q=${item.latest_location.latitude},${item.latest_location.longitude}`}
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: 'var(--primary)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                            <ExternalLink size={11} />
                            Open Map
                          </a>
                        </div>
                      ) : null}
                      {assignment?.rejection_reason ? (
                        <div style={{ fontSize: 12, color: 'var(--danger)', marginTop: 2 }}>
                          Rejected: {assignment.rejection_reason}
                        </div>
                      ) : null}
                      {assignment?.failure_reason ? (
                        <div style={{ fontSize: 12, color: 'var(--danger)', marginTop: 2 }}>
                          Failed: {assignment.failure_reason}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <div className="order-card-actions">
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-outline"
                        disabled={loadingHistory}
                        onClick={() => void handleOpenHistory(item)}>
                        <History size={14} />
                        <span>History &amp; GPS</span>
                      </button>
                      {order.customer_phone ? (
                        <a href={`tel:${order.customer_phone}`} className="btn btn-outline">
                          <Phone size={14} />
                          <span>Call Customer</span>
                        </a>
                      ) : null}
                      {driverMember?.phone ? (
                        <a href={`tel:${driverMember.phone}`} className="btn btn-outline">
                          <Phone size={14} />
                          <span>Call Driver</span>
                        </a>
                      ) : null}
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {canAssign ? (
                        <>
                          {!assignment?.driver_id && availableDrivers.length > 0 ? (
                            <button
                              type="button"
                              className="btn btn-outline"
                              disabled={busyOrderId === order.id}
                              onClick={() => void handleQuickAutoAssign(item)}>
                              Quick Assign ({availableDrivers[0]!.full_name.split(' ')[0]})
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="btn btn-primary"
                            disabled={busyOrderId === order.id}
                            onClick={() => openAssignModal(item)}>
                            <UserCheck size={14} />
                            <span>{assignment?.driver_id ? 'Reassign Driver' : 'Assign Driver'}</span>
                          </button>
                        </>
                      ) : order.status === 'out_for_delivery' && assignment?.status === 'cancelled' ? (
                        <Link href="/orders" className="btn btn-outline">
                          Resolve in Orders →
                        </Link>
                      ) : null}
                      {canCancel ? (
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={busyOrderId === order.id}
                          onClick={() => {
                            setActionError(null);
                            setCancelReason('');
                            setCancelTarget(item);
                          }}>
                          Cancel Assignment
                        </button>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Assign / Reassign Modal */}
        {assignModalItem ? (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Assign Delivery Partner">
            <form className="modal-panel" onSubmit={(e) => void handleAssignSubmit(e)}>
              <div className="modal-head">
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>
                    {assignModalItem.assignment?.driver_id ? 'Reassign' : 'Assign'} Delivery Partner
                  </h2>
                  <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                    {assignModalItem.order.order_number} • {formatOrderAddress(assignModalItem)}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  aria-label="Close assign modal"
                  onClick={() => setAssignModalItem(null)}
                  style={{ padding: '6px 8px' }}>
                  <X size={16} />
                </button>
              </div>

              {assignModalItem.computed_distance_km !== null ? (
                <div className="card" style={{ background: 'var(--surface-muted)', padding: 10, fontSize: 13 }}>
                  Distance: <strong>{assignModalItem.computed_distance_km} km</strong> • ETA:{' '}
                  <strong>~{assignModalItem.computed_eta_minutes} mins</strong>
                </div>
              ) : null}

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                  Available Drivers ({availableDrivers.length})
                </label>
                {availableDrivers.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--danger)' }}>
                    No drivers available ({overview.stats.busyStaff} busy, {overview.stats.offlineStaff} offline).
                  </div>
                ) : (
                  <select
                    className="select"
                    value={selectedDriverId}
                    onChange={(e) => setSelectedDriverId(e.target.value)}
                    required>
                    <option value="">Select delivery partner...</option>
                    {availableDrivers.map((d) => (
                      <option key={d.user_id} value={d.user_id}>
                        {d.full_name} {d.vehicle_type ? `• ${d.vehicle_type}` : ''} ({d.phone ?? 'No phone'})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                  Instructions (Optional)
                </label>
                <textarea
                  className="textarea"
                  rows={2}
                  value={assignNotes}
                  onChange={(e) => setAssignNotes(e.target.value)}
                  placeholder="Gate code, hot bag note..."
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setAssignModalItem(null)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!selectedDriverId || busyOrderId === assignModalItem.order.id}>
                  {busyOrderId === assignModalItem.order.id ? 'Assigning...' : 'Confirm Assignment'}
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {/* Cancel Assignment Modal */}
        {cancelTarget ? (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Cancel Delivery Assignment">
            <form className="modal-panel" onSubmit={(e) => void handleCancelSubmit(e)}>
              <div className="modal-head">
                <h2 style={{ margin: 0, fontSize: 18 }}>
                  Cancel Assignment — {cancelTarget.order.order_number}
                </h2>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setCancelTarget(null)}
                  style={{ padding: '6px 8px' }}>
                  <X size={16} />
                </button>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                  Reason
                </label>
                <textarea
                  className="textarea"
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g., Vehicle issue; reassigning."
                  required
                />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={() => setCancelTarget(null)}>
                  Keep Assignment
                </button>
                <button type="submit" className="btn btn-danger">
                  Cancel Assignment
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {/* Edit Delivery Staff Modal */}
        {editingStaff ? (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit Delivery Staff">
            <form className="modal-panel" onSubmit={(e) => void handleSaveStaffVehicle(e)}>
              <div className="modal-head">
                <h2 style={{ margin: 0, fontSize: 18 }}>Edit Staff — {editingStaff.full_name}</h2>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setEditingStaff(null)}
                  style={{ padding: '6px 8px' }}>
                  <X size={16} />
                </button>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                  Phone Number
                </label>
                <input
                  type="tel"
                  className="input"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="+91 9876543210"
                />
              </div>

              <div className="order-meta-grid">
                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                    Vehicle Type
                  </label>
                  <select
                    className="select"
                    value={editVehicleType}
                    onChange={(e) => setEditVehicleType(e.target.value)}>
                    <option value="Scooter">Scooter</option>
                    <option value="Motorcycle">Motorcycle</option>
                    <option value="Bicycle">Bicycle</option>
                    <option value="Car">Car</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                    Vehicle Plate (Optional)
                  </label>
                  <input
                    type="text"
                    className="input"
                    value={editVehicleNumber}
                    onChange={(e) => setEditVehicleNumber(e.target.value)}
                    placeholder="MH01AB1234"
                  />
                </div>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setEditingStaff(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingStaff}>
                  {savingStaff ? 'Saving...' : 'Save Staff Details'}
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {/* History & Live GPS Modal */}
        {historyModal ? (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Delivery Audit History">
            <div className="modal-panel">
              <div className="modal-head">
                <h2 style={{ margin: 0, fontSize: 18 }}>
                  History — {historyModal.item.order.order_number}
                </h2>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setHistoryModal(null)}
                  style={{ padding: '6px 8px' }}>
                  <X size={16} />
                </button>
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>Timeline</h3>
                {historyModal.statusHistory.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No events yet.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: 'grid', gap: 6 }}>
                    {historyModal.statusHistory.map((h) => (
                      <li key={h.id}>
                        <strong>{h.new_status}</strong> — {new Date(h.created_at).toLocaleString()}
                        {h.note ? ` • ${h.note}` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>Assignments</h3>
                {historyModal.assignmentHistory.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No records yet.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: 'grid', gap: 6 }}>
                    {historyModal.assignmentHistory.map((a) => (
                      <li key={a.id}>
                        <strong>{a.action.toUpperCase()}</strong> —{' '}
                        {new Date(a.created_at).toLocaleString()}
                        {a.reason ? ` • ${a.reason}` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>Recent GPS</h3>
                {historyModal.recentLocations.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No GPS pings yet.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: 'grid', gap: 4 }}>
                    {historyModal.recentLocations.slice(0, 6).map((loc) => (
                      <li key={loc.id}>
                        {new Date(loc.recorded_at).toLocaleTimeString()} —{' '}
                        <a
                          href={`https://www.google.com/maps?q=${loc.latitude},${loc.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: 'var(--primary)', fontWeight: 700 }}>
                          Open Map ({loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)})
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={() => setHistoryModal(null)}>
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
