'use client';

import { Check, Copy, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { AdminGuard } from '@/components/AdminGuard';
import { AdminShell } from '@/components/AdminShell';
import {
  AdornedInput,
  SettingToggle,
  SettingsField,
} from '@/components/settings/SettingsFormPrimitives';
import { useAdminAuth } from '@/features/auth/AdminAuthContext';
import { formatPaiseForInput, parseRupeesToPaise, type DiscountType } from '@/lib/catalogValidation';
import { formatPaise } from '@/lib/money';
import {
  createAdminCoupon,
  deleteAdminCoupon,
  fetchAdminCoupons,
  updateAdminCoupon,
} from '@/services/catalogService';
import type { AdminCoupon } from '@/types/catalog';

type StatusFilter = 'all' | 'active' | 'disabled';

const COUPON_PRESETS: Array<{
  label: string;
  code: string;
  title: string;
  discountType: DiscountType;
  discountInput: string;
  minOrderInr: string;
  maxDiscountInr: string;
}> = [
    {
      label: '10% Off (Min ₹199)',
      code: 'SAVE10',
      title: '10% Off on ₹199+',
      discountType: 'percentage',
      discountInput: '10',
      minOrderInr: '199',
      maxDiscountInr: '50',
    },
    {
      label: 'Flat ₹50 Off',
      code: 'FLAT50',
      title: 'Flat ₹50 Off on ₹299+',
      discountType: 'flat_paise',
      discountInput: '50',
      minOrderInr: '299',
      maxDiscountInr: '',
    },
    {
      label: '20% Welcome',
      code: 'WELCOME20',
      title: '20% Off Welcome Offer',
      discountType: 'percentage',
      discountInput: '20',
      minOrderInr: '149',
      maxDiscountInr: '100',
    },
  ];

function addDaysIsoDate(baseDateStr: string, days: number): string {
  const base = baseDateStr ? new Date(`${baseDateStr}T00:00:00.000Z`) : new Date();
  if (Number.isNaN(base.getTime())) {
    return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  }
  return new Date(base.getTime() + days * 86400000).toISOString().slice(0, 10);
}

function CouponOfferPreview({
  discountType,
  discountInput,
  minOrderInr,
  maxDiscountInr,
}: {
  discountType: DiscountType;
  discountInput: string;
  minOrderInr: string;
  maxDiscountInr: string;
}) {
  const minOrder = Number(minOrderInr);
  const safeMin = Number.isFinite(minOrder) && minOrder >= 0 ? minOrder : 0;
  const sampleOrder = Math.max(300, Math.ceil(safeMin));

  const rawDiscount = Number(discountInput);
  const validDiscount = Number.isFinite(rawDiscount) && rawDiscount > 0 ? rawDiscount : 0;
  const rawCap = Number(maxDiscountInr);
  const hasCap =
    discountType === 'percentage' &&
    maxDiscountInr.trim().length > 0 &&
    Number.isFinite(rawCap) &&
    rawCap > 0;

  let discountRupees = 0;
  if (validDiscount > 0) {
    if (discountType === 'percentage') {
      discountRupees = (sampleOrder * Math.min(validDiscount, 100)) / 100;
      if (hasCap) {
        discountRupees = Math.min(discountRupees, rawCap);
      }
    } else {
      discountRupees = Math.min(validDiscount, sampleOrder);
    }
  }

  const finalPayable = Math.max(0, sampleOrder - discountRupees);
  if (validDiscount <= 0) return null;

  return (
    <div
      className="settings-callout settings-callout-muted"
      aria-label="Coupon Discount Preview"
      style={{ padding: '8px 12px' }}>
      ₹{sampleOrder} order: Customer saves{' '}
      <strong style={{ color: 'var(--success)' }}>₹{discountRupees.toFixed(0)}</strong> and pays{' '}
      <strong>₹{finalPayable.toFixed(0)}</strong>
    </div>
  );
}

function getTitlePercentMismatch(
  titleText: string,
  discountType: DiscountType,
  discountValue: number | null,
): string | null {
  if (discountType !== 'percentage' || !discountValue || discountValue <= 0) return null;
  const match = titleText.match(/(\d+)\s*%/);
  if (!match) return null;
  const mentioned = Number.parseInt(match[1], 10);
  if (!Number.isFinite(mentioned) || mentioned === discountValue) return null;
  return `Title mentions ${mentioned}%, while actual discount is ${discountValue}%.`;
}

export default function CouponsManagementPage() {
  const { staffProfile } = useAdminAuth();
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [editingCoupon, setEditingCoupon] = useState<AdminCoupon | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Modal Form state
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [discountType, setDiscountType] = useState<DiscountType>('percentage');
  const [discountInput, setDiscountInput] = useState('');
  const [maxDiscountInr, setMaxDiscountInr] = useState('');
  const [minOrderInr, setMinOrderInr] = useState('0');
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [maxTotalUses, setMaxTotalUses] = useState('');
  const [maxUsesPerUser, setMaxUsesPerUser] = useState('1');
  const [isPublic, setIsPublic] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadCoupons = useCallback(async () => {
    setError(null);
    try {
      setCoupons(await fetchAdminCoupons());
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load coupons.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (staffProfile?.role !== 'admin') return;
    void loadCoupons();
  }, [loadCoupons, staffProfile?.role]);

  const filteredCoupons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return coupons.filter((c) => {
      if (statusFilter === 'active' && !c.is_active) return false;
      if (statusFilter === 'disabled' && c.is_active) return false;
      if (!q) return true;
      return c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q);
    });
  }, [coupons, searchQuery, statusFilter]);

  const openModal = (coupon: AdminCoupon | null) => {
    setFormError(null);
    setEditingCoupon(coupon);
    setCode(coupon?.code ?? '');
    setTitle(coupon?.title ?? '');
    setDiscountType(coupon?.discount_type ?? 'percentage');
    setDiscountInput(
      coupon
        ? coupon.discount_type === 'percentage'
          ? String(coupon.discount_value)
          : formatPaiseForInput(coupon.discount_value)
        : '',
    );
    setMaxDiscountInr(
      coupon?.max_discount_paise ? formatPaiseForInput(coupon.max_discount_paise) : '',
    );
    setMinOrderInr(coupon ? formatPaiseForInput(coupon.min_order_paise) : '0');
    const fromDate = (coupon?.valid_from ?? new Date().toISOString()).slice(0, 10);
    setValidFrom(fromDate);
    setValidUntil(
      (
        coupon?.valid_until ??
        new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
      ).slice(0, 10),
    );
    setMaxTotalUses(coupon?.max_total_uses != null ? String(coupon.max_total_uses) : '');
    setMaxUsesPerUser(String(coupon?.max_uses_per_user ?? 1));
    setIsPublic(coupon?.is_public ?? true);
    setIsActive(coupon?.is_active ?? true);
    setModalOpen(true);
  };

  const applyPreset = (preset: (typeof COUPON_PRESETS)[number]) => {
    setFormError(null);
    setCode(preset.code);
    setTitle(preset.title);
    setDiscountType(preset.discountType);
    setDiscountInput(preset.discountInput);
    setMinOrderInr(preset.minOrderInr);
    setMaxDiscountInr(preset.maxDiscountInr);
  };

  const handleCopyCode = async (coupon: AdminCoupon) => {
    try {
      await navigator.clipboard?.writeText(coupon.code);
    } catch {
      // Clipboard may be unavailable in non-HTTPS or test environments
    }
    setCopiedId(coupon.id);
    setTimeout(() => {
      setCopiedId((prev) => (prev === coupon.id ? null : prev));
    }, 1500);
  };

  const handleToggleActive = async (coupon: AdminCoupon) => {
    setError(null);
    setBusyId(coupon.id);
    try {
      const updated = await updateAdminCoupon({
        id: coupon.id,
        is_active: !coupon.is_active,
      });
      setCoupons((prev) => prev.map((c) => (c.id === coupon.id ? updated : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update coupon status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteCoupon = async (coupon: AdminCoupon) => {
    setError(null);
    setBusyId(coupon.id);
    try {
      await deleteAdminCoupon(coupon.id);
      setCoupons((prev) => prev.filter((c) => c.id !== coupon.id));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete coupon.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const discountVal =
      discountType === 'percentage'
        ? Number.parseInt(discountInput.trim(), 10)
        : parseRupeesToPaise(discountInput);

    if (discountVal === null || !Number.isInteger(discountVal) || discountVal <= 0) {
      setFormError('Enter a valid positive discount value.');
      return;
    }

    const minOrderPaise = parseRupeesToPaise(minOrderInr || '0');
    if (minOrderPaise === null) {
      setFormError('Enter a valid minimum order amount in INR.');
      return;
    }

    let maxDiscountPaise: number | null = null;
    if (discountType === 'percentage' && maxDiscountInr.trim().length > 0) {
      maxDiscountPaise = parseRupeesToPaise(maxDiscountInr);
      if (maxDiscountPaise === null || maxDiscountPaise <= 0) {
        setFormError('Enter a valid max discount cap in INR.');
        return;
      }
    }

    let parsedMaxTotal: number | null = null;
    if (maxTotalUses.trim().length > 0) {
      parsedMaxTotal = Number.parseInt(maxTotalUses.trim(), 10);
      if (!Number.isInteger(parsedMaxTotal) || parsedMaxTotal <= 0) {
        setFormError('Max total uses must be a positive whole number.');
        return;
      }
    }

    const parsedPerUser = Number.parseInt(maxUsesPerUser.trim() || '1', 10);
    if (!Number.isInteger(parsedPerUser) || parsedPerUser <= 0) {
      setFormError('Max uses per user must be at least 1.');
      return;
    }

    const payload = {
      code: code.trim().toUpperCase(),
      title: title.trim(),
      discount_type: discountType,
      discount_value: discountVal,
      max_discount_paise: maxDiscountPaise,
      min_order_paise: minOrderPaise,
      valid_from: new Date(`${validFrom}T00:00:00.000Z`).toISOString(),
      valid_until: new Date(`${validUntil}T23:59:59.000Z`).toISOString(),
      max_total_uses: parsedMaxTotal,
      max_uses_per_user: parsedPerUser,
      is_public: isPublic,
      is_active: isActive,
    };

    setSaving(true);
    try {
      const saved = editingCoupon
        ? await updateAdminCoupon({ id: editingCoupon.id, ...payload })
        : await createAdminCoupon(payload);
      setCoupons((prev) =>
        editingCoupon ? prev.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...prev],
      );
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save coupon.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminGuard allowedRoles={['admin']}>
      <AdminShell>
        <div className="page-header">
          <div>
            <h1 className="page-title">Coupons &amp; Offers</h1>
            <p className="page-subtitle">Manage promotional discount codes.</p>
          </div>
          <div className="page-header-actions">
            <button type="button" className="btn btn-outline" onClick={() => void loadCoupons()}>
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={() => openModal(null)}>
              <Plus size={15} />
              <span>Create Coupon</span>
            </button>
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
              fontWeight: 600,
            }}>
            {error}
          </div>
        ) : null}

        {!loading && coupons.length > 0 ? (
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
                aria-label="Search coupons"
                placeholder="Search code or title..."
                style={{ paddingLeft: 34 }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(['all', 'active', 'disabled'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  className={`settings-tab-pill ${statusFilter === status ? 'active' : ''}`}
                  onClick={() => setStatusFilter(status)}>
                  {status === 'all'
                    ? `All (${coupons.length})`
                    : status === 'active'
                      ? `Active (${coupons.filter((c) => c.is_active).length})`
                      : `Disabled (${coupons.filter((c) => !c.is_active).length})`}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="card">Loading promo codes...</div>
        ) : coupons.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 32 }}>
            <p style={{ margin: '0 0 12px', color: 'var(--text-secondary)' }}>No coupons yet.</p>
            <button type="button" className="btn btn-primary" onClick={() => openModal(null)}>
              <Plus size={15} />
              <span>Create Coupon</span>
            </button>
          </div>
        ) : filteredCoupons.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 24, color: 'var(--text-secondary)' }}>
            No coupons match your search.
          </div>
        ) : (
          <div className="orders-grid">
            {filteredCoupons.map((coupon) => {
              const isExpired = new Date(coupon.valid_until).getTime() < Date.now();
              const isBusy = busyId === coupon.id;
              const isConfirmingDelete = confirmDeleteId === coupon.id;
              const discountMain =
                coupon.discount_type === 'percentage'
                  ? `${coupon.discount_value}%`
                  : formatPaise(coupon.discount_value);

              return (
                <article key={coupon.id} className="card coupon-card">
                  <div className="coupon-card-main">
                    <div
                      className={`coupon-offer-pill ${!coupon.is_active || isExpired ? 'inactive' : ''}`}>
                      <span className="coupon-offer-value">{discountMain}</span>
                      <span className="coupon-offer-label">OFF</span>
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span className="coupon-code-badge">{coupon.code}</span>
                        <button
                          type="button"
                          className="btn btn-outline"
                          aria-label={`Copy ${coupon.code}`}
                          style={{ minHeight: 26, padding: '2px 8px', fontSize: 11 }}
                          onClick={() => void handleCopyCode(coupon)}>
                          {copiedId === coupon.id ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedId === coupon.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        <span
                          className={`badge ${!coupon.is_active
                            ? 'badge-danger'
                            : isExpired
                              ? 'badge-warning'
                              : 'badge-success'
                            }`}>
                          {!coupon.is_active ? 'Disabled' : isExpired ? 'Expired' : 'Active'}
                        </span>
                        {coupon.is_public ? <span className="badge badge-info">Public</span> : null}
                      </div>

                      <div style={{ fontSize: 13, color: 'var(--text)', fontWeight: 600, marginTop: 4 }}>
                        {coupon.title} • Min {formatPaise(coupon.min_order_paise)}
                        {coupon.max_discount_paise
                          ? ` • Cap ${formatPaise(coupon.max_discount_paise)}`
                          : ''}
                      </div>

                      {(() => {
                        const mismatch = getTitlePercentMismatch(
                          coupon.title,
                          coupon.discount_type,
                          coupon.discount_value,
                        );
                        return mismatch ? (
                          <div style={{ fontSize: 12, color: 'var(--warning)', fontWeight: 600, marginTop: 2 }}>
                            Warning: {mismatch}
                          </div>
                        ) : null;
                      })()}

                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                        {new Date(coupon.valid_from).toLocaleDateString()} –{' '}
                        {new Date(coupon.valid_until).toLocaleDateString()} • Used{' '}
                        {coupon.current_uses}
                        {coupon.max_total_uses ? ` / ${coupon.max_total_uses}` : ''} •{' '}
                        {coupon.max_uses_per_user}/user
                      </div>
                    </div>
                  </div>

                  <div className="catalog-card-actions">
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={isBusy}
                      onClick={() => openModal(coupon)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      disabled={isBusy}
                      onClick={() => void handleToggleActive(coupon)}>
                      {isBusy ? 'Updating...' : coupon.is_active ? 'Disable' : 'Enable'}
                    </button>
                    {coupon.current_uses === 0 ? (
                      isConfirmingDelete ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-danger"
                            disabled={isBusy}
                            onClick={() => void handleDeleteCoupon(coupon)}>
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(null)}>
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-danger"
                          aria-label={`Delete coupon ${coupon.code}`}
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(coupon.id)}>
                          <Trash2 size={14} />
                        </button>
                      )
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {modalOpen ? (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Coupon Form">
            <form className="modal-panel" onSubmit={handleSave} style={{ gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontSize: 18 }}>
                  {editingCoupon ? `Edit Coupon • ${editingCoupon.code}` : 'Create Coupon'}
                </h2>
                <button
                  type="button"
                  className="btn btn-outline"
                  aria-label="Close coupon form"
                  onClick={() => setModalOpen(false)}>
                  <X size={16} />
                </button>
              </div>

              {!editingCoupon ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>
                    Presets:
                  </span>
                  {COUPON_PRESETS.map((preset) => (
                    <button
                      key={preset.code}
                      type="button"
                      className="btn btn-outline"
                      style={{ minHeight: 28, padding: '3px 10px', fontSize: 12 }}
                      onClick={() => applyPreset(preset)}>
                      {preset.label}
                    </button>
                  ))}
                </div>
              ) : null}

              {formError ? (
                <div
                  role="alert"
                  style={{
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: 'var(--danger-soft)',
                    color: 'var(--danger)',
                    fontSize: 13,
                    fontWeight: 600,
                  }}>
                  {formError}
                </div>
              ) : null}

              <div className="order-meta-grid">
                <SettingsField label="Coupon Code" required>
                  <input
                    type="text"
                    className="input"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="WELCOME20"
                  />
                </SettingsField>
                <SettingsField label="Title" required>
                  <input
                    type="text"
                    className="input"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="20% Off First Order"
                  />
                </SettingsField>
              </div>

              <div className="order-meta-grid">
                <SettingsField label="Discount Type">
                  <select
                    className="select"
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as DiscountType)}>
                    <option value="percentage">Percentage (%)</option>
                    <option value="flat_paise">Flat Discount (INR)</option>
                  </select>
                </SettingsField>
                <SettingsField
                  label={discountType === 'percentage' ? 'Percentage (%)' : 'Discount Amount (INR)'}
                  required>
                  <AdornedInput
                    prefix={discountType === 'flat_paise' ? '₹' : undefined}
                    suffix={discountType === 'percentage' ? '%' : undefined}
                    type="text"
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    placeholder={discountType === 'percentage' ? '15' : '50.00'}
                  />
                </SettingsField>
                <SettingsField label="Min Order (INR)">
                  <AdornedInput
                    prefix="₹"
                    type="text"
                    value={minOrderInr}
                    onChange={(e) => setMinOrderInr(e.target.value)}
                  />
                </SettingsField>
                {discountType === 'percentage' ? (
                  <SettingsField label="Max Discount Cap (Optional INR)">
                    <AdornedInput
                      prefix="₹"
                      type="text"
                      placeholder="No cap"
                      value={maxDiscountInr}
                      onChange={(e) => setMaxDiscountInr(e.target.value)}
                    />
                  </SettingsField>
                ) : null}
              </div>

              <CouponOfferPreview
                discountType={discountType}
                discountInput={discountInput}
                minOrderInr={minOrderInr}
                maxDiscountInr={maxDiscountInr}
              />

              {(() => {
                const parsedPct = Number.parseInt(discountInput.trim(), 10);
                const mismatch = getTitlePercentMismatch(
                  title,
                  discountType,
                  Number.isInteger(parsedPct) ? parsedPct : null,
                );
                return mismatch ? (
                  <div
                    role="alert"
                    style={{
                      padding: '8px 12px',
                      borderRadius: 10,
                      background: 'var(--warning-soft, #FFF7ED)',
                      color: 'var(--warning)',
                      fontSize: 12,
                      fontWeight: 600,
                    }}>
                    {mismatch} Update the title so customers see the exact offer.
                  </div>
                ) : null;
              })()}

              <div className="order-meta-grid">
                <SettingsField label="Valid From">
                  <input
                    type="date"
                    className="input"
                    value={validFrom}
                    onChange={(e) => setValidFrom(e.target.value)}
                  />
                </SettingsField>
                <SettingsField label="Valid Until">
                  <input
                    type="date"
                    className="input"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                  />
                </SettingsField>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)', fontWeight: 700 }}>
                  Duration:
                </span>
                {[7, 30, 90].map((days) => (
                  <button
                    key={days}
                    type="button"
                    className="btn btn-outline"
                    style={{ minHeight: 26, padding: '2px 8px', fontSize: 11 }}
                    onClick={() => setValidUntil(addDaysIsoDate(validFrom, days))}>
                    {days} Days
                  </button>
                ))}
              </div>

              <div className="order-meta-grid">
                <SettingsField label="Max Total Uses (Optional)">
                  <input
                    type="number"
                    min={1}
                    className="input"
                    placeholder="Unlimited"
                    value={maxTotalUses}
                    onChange={(e) => setMaxTotalUses(e.target.value)}
                  />
                </SettingsField>
                <SettingsField label="Max Uses Per User">
                  <input
                    type="number"
                    min={1}
                    className="input"
                    value={maxUsesPerUser}
                    onChange={(e) => setMaxUsesPerUser(e.target.value)}
                  />
                </SettingsField>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <SettingToggle
                  label="Show publicly in Customer App Offers"
                  checked={isPublic}
                  onChange={setIsPublic}
                />
                <SettingToggle label="Active" checked={isActive} onChange={setIsActive} />
              </div>

              <div className="modal-actions">
                <button type="button" className="btn btn-outline" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : editingCoupon ? 'Save Coupon' : 'Create Coupon'}
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </AdminShell>
    </AdminGuard>
  );
}
