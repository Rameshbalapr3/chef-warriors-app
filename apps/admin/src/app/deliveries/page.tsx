'use client';

import {
  Clock,
  History,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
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
  DeliveryDashboardOverview,
  DeliveryStaffMember,
  DeliveryStatusHistoryEntry,
  DriverLocationPing,
} from '@/types/admin';

type DeliveryTab = 'awaiting' | 'active' | 'staff' | 'completed' | 'failed';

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
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  // Assign / Reassign modal state
  const [assignModalItem, setAssignModalItem] = useState<AdminDeliveryItemSummary | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [assignNotes, setAssignNotes] = useState('');

  // Cancel modal state
  const [cancelTarget, setCancelTarget] = useState<AdminDeliveryItemSummary | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Edit Delivery Staff Vehicle modal state
  const [editingStaff, setEditingStaff] = useState<DeliveryStaffMember | null>(null);
  const [editVehicleType, setEditVehicleType] = useState('Scooter');
  const [editVehicleNumber, setEditVehicleNumber] = useState('');
  const [savingStaff, setSavingStaff] = useState(false);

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
        vehicleType: editVehicleType,
        vehicleNumber: editVehicleNumber,
      });
      setActionSuccess(`Updated vehicle details for ${editingStaff.full_name}.`);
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
    }
  };

  const visibleList: AdminDeliveryItemSummary[] = useMemo(() => {
    if (activeTab === 'awaiting') return filterOrderItems(overview.awaitingOrders);
    if (activeTab === 'active') return filterOrderItems(overview.activeDeliveries);
    if (activeTab === 'completed') return filterOrderItems(overview.completedDeliveries);
    if (activeTab === 'failed') return filterOrderItems(overview.failedDeliveries);
    return [];
  }, [activeTab, filterOrderItems, overview]);

  const kpis = [
    { label: 'Available Drivers', value: overview.stats.availableStaff },
    { label: 'Busy Drivers', value: overview.stats.busyStaff },
    { label: 'Offline Drivers', value: overview.stats.offlineStaff },
    { label: 'Awaiting Assignment', value: overview.stats.awaitingAssignment },
    { label: 'Active Deliveries', value: overview.stats.activeDeliveries },
    { label: 'Completed Deliveries', value: overview.stats.completedDeliveries },
    { label: 'Failed Deliveries', value: overview.stats.failedDeliveries },
  ];

  return (
    <AdminGuard allowedRoles={['admin']}>
      <AdminShell>
        <div className="page-header">
          <div>
            <h1 className="page-title">Delivery Management</h1>
            <p className="page-subtitle">
              Assign available delivery partners, track live handoffs, and monitor driver GPS status.
            </p>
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

        {/* KPI Overview */}
        <section className="kpi-grid" aria-label="Delivery Fleet & Queue Metrics">
          {kpis.map((item) => (
            <div key={item.label} className="card kpi-card">
              <span className="kpi-label">{item.label}</span>
              <span className="kpi-value">{item.value}</span>
            </div>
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
              style={{ paddingLeft: 32 }}
              placeholder="Search order # or driver..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <div className="card">Loading delivery dispatch board...</div>
        ) : activeTab === 'staff' ? (
          <div className="orders-grid">
            <div className="card" style={{ background: 'var(--surface-muted)', fontSize: 13, color: 'var(--text-secondary)' }}>
              Delivery Staff accounts (canonical <code>driver</code> role) are provisioned initially in Supabase Dashboard. Manage operational active status and vehicle details below.
            </div>
            {overview.staffMembers.length === 0 ? (
              <div className="card" style={{ color: 'var(--text-secondary)' }}>
                No delivery staff found yet. Assign the <code>driver</code> role to an account in Supabase Dashboard to manage them here.
              </div>
            ) : (
              overview.staffMembers.map((member) => (
                <div key={member.user_id} className="card catalog-card-row">
                  <div className="catalog-card-info" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 16 }}>{member.full_name}</strong>
                      <span className={`badge badge-${AVAILABILITY_TONE[member.availability_status]}`}>
                        {AVAILABILITY_LABELS[member.availability_status]}
                      </span>
                      {!member.is_active ? <span className="badge badge-danger">Inactive</span> : null}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                      {member.email ?? 'No email'} • {member.phone ?? 'No phone'}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      Vehicle: {member.vehicle_type || 'Unset'} {member.vehicle_number ? `(${member.vehicle_number})` : ''}
                      {member.location_updated_at
                        ? ` • Last GPS: ${new Date(member.location_updated_at).toLocaleString()}`
                        : ' • No GPS ping yet'}
                    </div>
                  </div>
                  <div className="catalog-card-actions">
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => {
                        setActionError(null);
                        setEditVehicleType(member.vehicle_type || 'Scooter');
                        setEditVehicleNumber(member.vehicle_number || '');
                        setEditingStaff(member);
                      }}>
                      Edit Vehicle
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => void handleToggleStaffActive(member)}>
                      {member.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : visibleList.length === 0 ? (
          <div className="card" style={{ color: 'var(--text-secondary)' }}>
            No deliveries in this queue right now.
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
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                        DISTANCE &amp; ETA
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                        <Clock size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        {item.computed_distance_km !== null
                          ? `${item.computed_distance_km} km • ~${item.computed_eta_minutes ?? '--'} mins`
                          : 'Coordinates unavailable (address pin unset)'}
                      </div>
                    </div>

                    <div>
                      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                        ASSIGNED PARTNER &amp; LIVE GPS
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                        <Truck size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        {driverMember
                          ? `${driverMember.full_name} (${driverMember.phone ?? 'No phone'})`
                          : assignment?.driver_name_snapshot ?? 'Not assigned yet'}
                      </div>
                      {item.latest_location ? (
                        <div style={{ fontSize: 12, color: 'var(--success)', marginTop: 2 }}>
                          GPS: {item.latest_location.latitude.toFixed(4)}, {item.latest_location.longitude.toFixed(4)} •{' '}
                          {new Date(item.latest_location.recorded_at).toLocaleTimeString()}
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
                      {driverMember?.phone ? (
                        <a href={`tel:${driverMember.phone}`} className="btn btn-outline">
                          <Phone size={14} />
                          <span>Call Driver</span>
                        </a>
                      ) : null}
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {canAssign ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={busyOrderId === order.id}
                          onClick={() => openAssignModal(item)}>
                          <UserCheck size={14} />
                          <span>{assignment?.driver_id ? 'Reassign Driver' : 'Assign Driver'}</span>
                        </button>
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
                    Order {assignModalItem.order.order_number} • {formatOrderAddress(assignModalItem)}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setAssignModalItem(null)}
                  style={{ padding: '6px 8px' }}>
                  <X size={16} />
                </button>
              </div>

              {assignModalItem.computed_distance_km !== null ? (
                <div className="card" style={{ background: 'var(--surface-muted)', padding: 10, fontSize: 13 }}>
                  Estimated Distance: <strong>{assignModalItem.computed_distance_km} km</strong> • ETA:{' '}
                  <strong>~{assignModalItem.computed_eta_minutes} mins</strong>
                </div>
              ) : null}

              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                  Available Delivery Staff ({availableDrivers.length})
                </label>
                {availableDrivers.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--danger)' }}>
                    No available delivery partners online right now. Ensure a driver toggles Available in the mobile app.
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
                  Dispatch Instructions (Optional)
                </label>
                <textarea
                  className="textarea"
                  rows={2}
                  value={assignNotes}
                  onChange={(e) => setAssignNotes(e.target.value)}
                  placeholder="Gate code, fragile items, hot bag note..."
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
                  Cancellation Reason (Required)
                </label>
                <textarea
                  className="textarea"
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="e.g., Partner vehicle breakdown; reassigning."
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

        {/* Edit Delivery Staff Vehicle Modal */}
        {editingStaff ? (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit Delivery Vehicle">
            <form className="modal-panel" onSubmit={(e) => void handleSaveStaffVehicle(e)}>
              <div className="modal-head">
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>Edit Vehicle — {editingStaff.full_name}</h2>
                  <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                    Update vehicle details for this Delivery Staff account.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setEditingStaff(null)}
                  style={{ padding: '6px 8px' }}>
                  <X size={16} />
                </button>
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
                  {savingStaff ? 'Saving...' : 'Save Vehicle Details'}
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
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>
                    Delivery Audit — {historyModal.item.order.order_number}
                  </h2>
                  <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                    Immutable status transitions, assignment events, and recent GPS pings.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setHistoryModal(null)}
                  style={{ padding: '6px 8px' }}>
                  <X size={16} />
                </button>
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>Delivery Status Timeline</h3>
                {historyModal.statusHistory.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No status events yet.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: 'grid', gap: 6 }}>
                    {historyModal.statusHistory.map((h) => (
                      <li key={h.id}>
                        <strong>{h.new_status}</strong> ({h.actor_role}) —{' '}
                        {new Date(h.created_at).toLocaleString()}
                        {h.note ? ` • ${h.note}` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>Assignment History</h3>
                {historyModal.assignmentHistory.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No assignment records yet.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: 'grid', gap: 6 }}>
                    {historyModal.assignmentHistory.map((a) => (
                      <li key={a.id}>
                        <strong>{a.action.toUpperCase()}</strong> ({a.actor_role}) —{' '}
                        {new Date(a.created_at).toLocaleString()}
                        {a.reason ? ` • Reason: ${a.reason}` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>Recent GPS Pings</h3>
                {historyModal.recentLocations.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No GPS coordinates logged yet.</p>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, display: 'grid', gap: 4 }}>
                    {historyModal.recentLocations.slice(0, 6).map((loc) => (
                      <li key={loc.id}>
                        {loc.latitude.toFixed(5)}, {loc.longitude.toFixed(5)} —{' '}
                        {new Date(loc.recorded_at).toLocaleString()}
                        {loc.accuracy_meters != null ? ` (±${Math.round(loc.accuracy_meters)}m)` : ''}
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
