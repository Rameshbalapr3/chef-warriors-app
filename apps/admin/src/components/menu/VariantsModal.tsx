'use client';

import { Trash2, X } from 'lucide-react';
import React, { useState } from 'react';

import { formatPaiseForInput, parseRupeesToPaise } from '@/lib/catalogValidation';
import { formatPaise } from '@/lib/money';
import {
  createProductVariant,
  deleteProductVariant,
  updateProductVariant,
} from '@/services/catalogService';
import type { AdminProduct, AdminProductVariant } from '@/types/catalog';

interface VariantsModalProps {
  product: AdminProduct;
  onClose: () => void;
  onRefreshNeeded: () => Promise<void>;
}

export function VariantsModal({
  product,
  onClose,
  onRefreshNeeded,
}: VariantsModalProps) {
  const [variants, setVariants] = useState<AdminProductVariant[]>(
    [...(product.product_variants ?? [])].sort((a, b) => a.sort_order - b.sort_order),
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [priceInr, setPriceInr] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setPriceInr('');
    setIsDefault(false);
  };

  const handleSaveVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Variant name is required (e.g. Small, Medium, Large).');
      return;
    }
    const pricePaise = parseRupeesToPaise(priceInr);
    if (pricePaise === null) {
      setError('Enter a valid variant price in INR.');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        const updated = await updateProductVariant({
          id: editingId,
          name: name.trim(),
          price_paise: pricePaise,
          price_delta_paise: 0,
          is_default: isDefault,
        });
        setVariants((prev) =>
          prev.map((v) =>
            v.id === updated.id
              ? updated
              : isDefault
                ? { ...v, is_default: false }
                : v,
          ),
        );
      } else {
        const created = await createProductVariant({
          product_id: product.id,
          name: name.trim(),
          price_paise: pricePaise,
          price_delta_paise: 0,
          is_default: isDefault,
          sort_order: variants.length,
        });
        setVariants((prev) => [
          ...(isDefault ? prev.map((v) => ({ ...v, is_default: false })) : prev),
          created,
        ]);
      }
      resetForm();
      await onRefreshNeeded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save variant.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (variant: AdminProductVariant) => {
    setError(null);
    try {
      const updated = await updateProductVariant({
        id: variant.id,
        is_active: !variant.is_active,
      });
      setVariants((prev) => prev.map((v) => (v.id === variant.id ? updated : v)));
      await onRefreshNeeded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update variant.');
    }
  };

  const handleDelete = async (variantId: string) => {
    setError(null);
    try {
      await deleteProductVariant(variantId);
      setVariants((prev) => prev.filter((v) => v.id !== variantId));
      await onRefreshNeeded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete variant.');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Manage Variants">
      <div className="modal-panel">
        <div className="modal-head">
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: 19 }}>Product Variants • {product.name}</h2>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Configure portions or sizes (e.g. Small, Medium, Large) with explicit prices.
            </span>
          </div>
          <button type="button" className="btn btn-outline" aria-label="Close variants" onClick={onClose} style={{ flexShrink: 0 }}>
            <X size={16} />
          </button>
        </div>

        {error ? (
          <div role="alert" style={{ color: 'var(--danger)', fontSize: 13, fontWeight: 600 }}>
            {error}
          </div>
        ) : null}

        {variants.length === 0 ? (
          <div className="card" style={{ background: 'var(--surface-muted)', fontSize: 13 }}>
            No variants configured yet. Base price ({formatPaise(product.price_paise)}) applies.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {variants.map((v) => (
              <div
                key={v.id}
                className="card catalog-card-row"
                style={{ padding: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <strong>{v.name}</strong>{' '}
                  {v.is_default ? <span className="badge badge-info">Default</span> : null}{' '}
                  <span className={`badge ${v.is_active ? 'badge-success' : 'badge-danger'}`}>
                    {v.is_active ? 'Enabled' : 'Disabled'}
                  </span>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {v.price_paise !== null
                      ? formatPaise(v.price_paise)
                      : `Base + ${formatPaise(v.price_delta_paise)}`}
                  </div>
                </div>
                <div className="catalog-card-actions">
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => {
                      setEditingId(v.id);
                      setName(v.name);
                      setPriceInr(
                        v.price_paise !== null
                          ? formatPaiseForInput(v.price_paise)
                          : formatPaiseForInput(product.price_paise + v.price_delta_paise),
                      );
                      setIsDefault(v.is_default);
                    }}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => void handleToggleActive(v)}>
                    {v.is_active ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    aria-label={`Delete variant ${v.name}`}
                    onClick={() => void handleDelete(v.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={handleSaveVariant}
          className="card"
          style={{ background: 'var(--surface-muted)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ fontSize: 14 }}>
              {editingId ? 'Edit Variant' : 'Add Variant'}
            </strong>
            {!editingId ? (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {['Half', 'Full', 'Small', 'Medium', 'Large'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="btn btn-outline"
                    style={{ minHeight: 26, padding: '2px 8px', fontSize: 11 }}
                    onClick={() => setName(preset)}>
                    {preset}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <div className="order-meta-grid">
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
              Variant Name
              <input
                type="text"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Large"
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
              Price (INR)
              <input
                type="text"
                className="input"
                value={priceInr}
                onChange={(e) => setPriceInr(e.target.value)}
                placeholder="349.00"
              />
            </label>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
            />
            Default selected option
          </label>
          <div className="modal-actions">
            {editingId ? (
              <button type="button" className="btn btn-outline" onClick={resetForm}>
                Cancel Edit
              </button>
            ) : null}
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Update Variant' : 'Add Variant'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
