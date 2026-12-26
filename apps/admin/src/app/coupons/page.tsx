'use client';

import { Plus, RefreshCw, X } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';

import { AdminGuard } from '@/components/AdminGuard';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/features/auth/AdminAuthContext';
import { formatPaiseForInput, parseRupeesToPaise, type DiscountType } from '@/lib/catalogValidation';
import { formatPaise } from '@/lib/money';
import {
  createAdminCoupon,
  fetchAdminCoupons,
  updateAdminCoupon,
} from '@/services/catalogService';
import type { AdminCoupon } from '@/types/catalog';

export default function CouponsManagementPage() {
  const { staffProfile } = useAdminAuth();
  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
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
  const [isPublic, setIsPublic] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadCoupons = useCallback(async () => {
    setError(null);
    try {
      setCoupons(await fetchAdminCoupons());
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
    setValidFrom((coupon?.valid_from ?? new Date().toISOString()).slice(0, 10));
    setValidUntil(
      (
        coupon?.valid_until ??
        new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
      ).slice(0, 10),
    );
    setIsPublic(coupon?.is_public ?? true);
    setIsActive(coupon?.is_active ?? true);
    setModalOpen(true);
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
    if (maxDiscountInr.trim().length > 0) {
      maxDiscountPaise = parseRupeesToPaise(maxDiscountInr);
      if (maxDiscountPaise === null || maxDiscountPaise <= 0) {
        setFormError('Enter a valid max discount cap in INR.');
        return;
      }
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
            <p className="page-subtitle">
              Create and manage promotional discount codes enforced securely at checkout.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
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
          <div role="alert" className="card" style={{ color: 'var(--danger)' }}>
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="card">Loading promo codes...</div>
        ) : coupons.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 32 }}>
            No coupons created yet. Click Create Coupon to launch an offer.
          </div>
        ) : (
          <div className="orders-grid">
            {coupons.map((coupon) => (
              <article
                key={coupon.id}
                className="card"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 12,
                }}>
                <div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <strong style={{ fontSize: 16 }}>{coupon.code}</strong>
                    <span className={`badge ${coupon.is_active ? 'badge-success' : 'badge-danger'}`}>
                      {coupon.is_active ? 'Active' : 'Disabled'}
                    </span>
                    {coupon.is_public ? <span className="badge badge-info">Public</span> : null}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>
                    {coupon.title} •{' '}
                    {coupon.discount_type === 'percentage'
                      ? `${coupon.discount_value}% OFF`
                      : `${formatPaise(coupon.discount_value)} OFF`}
                    {coupon.max_discount_paise
                      ? ` (Up to ${formatPaise(coupon.max_discount_paise)})`
                      : ''}
                    {` • Min order ${formatPaise(coupon.min_order_paise)}`}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    Valid {new Date(coupon.valid_from).toLocaleDateString()} –{' '}
                    {new Date(coupon.valid_until).toLocaleDateString()} • Used {coupon.current_uses}
                    {coupon.max_total_uses ? ` / ${coupon.max_total_uses}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-outline" onClick={() => openModal(coupon)}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={async () => {
                      const updated = await updateAdminCoupon({
                        id: coupon.id,
                        is_active: !coupon.is_active,
                      });
                      setCoupons((prev) => prev.map((c) => (c.id === coupon.id ? updated : c)));
                    }}>
                    {coupon.is_active ? 'Disable' : 'Enable'}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        {modalOpen ? (
          <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Coupon Form">
            <form className="modal-panel" onSubmit={handleSave}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontSize: 19 }}>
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

              {formError ? (
                <div role="alert" style={{ color: 'var(--danger)', fontSize: 13, fontWeight: 600 }}>
                  {formError}
                </div>
              ) : null}

              <div className="order-meta-grid">
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Coupon Code
                  <input
                    type="text"
                    className="input"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="WELCOME20"
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Title
                  <input
                    type="text"
                    className="input"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="20% Off First Order"
                  />
                </label>
              </div>

              <div className="order-meta-grid">
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Discount Type
                  <select
                    className="select"
                    value={discountType}
                    onChange={(e) => setDiscountType(e.target.value as DiscountType)}>
                    <option value="percentage">Percentage (%)</option>
                    <option value="flat_paise">Flat Discount (INR)</option>
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  {discountType === 'percentage' ? 'Percentage (%)' : 'Discount Amount (INR)'}
                  <input
                    type="text"
                    className="input"
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    placeholder={discountType === 'percentage' ? '15' : '50.00'}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Min Order (INR)
                  <input
                    type="text"
                    className="input"
                    value={minOrderInr}
                    onChange={(e) => setMinOrderInr(e.target.value)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Max Discount Cap (Optional INR)
                  <input
                    type="text"
                    className="input"
                    value={maxDiscountInr}
                    onChange={(e) => setMaxDiscountInr(e.target.value)}
                  />
                </label>
              </div>

              <div className="order-meta-grid">
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Valid From
                  <input
                    type="date"
                    className="input"
                    value={validFrom}
                    onChange={(e) => setValidFrom(e.target.value)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Valid Until
                  <input
                    type="date"
                    className="input"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                  />
                </label>
              </div>

              <div style={{ display: 'flex', gap: 16, fontSize: 13, fontWeight: 600 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={isPublic}
                    onChange={(e) => setIsPublic(e.target.checked)}
                  />
                  Show publicly in Customer App Offers
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                  />
                  Active
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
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
