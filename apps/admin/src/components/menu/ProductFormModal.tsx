/* eslint-disable @next/next/no-img-element */
'use client';

import { Upload, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';

import {
  AdornedInput,
  SettingToggle,
  SettingsField,
} from '@/components/settings/SettingsFormPrimitives';
import {
  formatPaiseForInput,
  parseRupeesToPaise,
  validateMenuImageFile,
  type DietaryLabel,
} from '@/lib/catalogValidation';
import {
  createAdminProduct,
  updateAdminProduct,
  uploadMenuImage,
} from '@/services/catalogService';
import type { AdminCategory, AdminProduct } from '@/types/catalog';

interface ProductFormModalProps {
  product: AdminProduct | null;
  cloneFrom?: AdminProduct | null;
  categories: AdminCategory[];
  onClose: () => void;
  onSaved: (product: AdminProduct) => void;
}

export function ProductFormModal({
  product,
  cloneFrom,
  categories,
  onClose,
  onSaved,
}: ProductFormModalProps) {
  const source = product ?? cloneFrom ?? null;
  const [name, setName] = useState(
    product ? product.name : cloneFrom ? `${cloneFrom.name} Copy` : '',
  );
  const [description, setDescription] = useState(source?.description ?? '');
  const [categoryId, setCategoryId] = useState(
    source?.category_id ?? categories[0]?.id ?? '',
  );
  const [priceInr, setPriceInr] = useState(
    source ? formatPaiseForInput(source.price_paise) : '',
  );
  const [offerPriceInr, setOfferPriceInr] = useState(
    source?.offer_price_paise != null ? formatPaiseForInput(source.offer_price_paise) : '',
  );
  const [dietaryLabel, setDietaryLabel] = useState<string>(source?.dietary_label ?? '');
  const [prepTimeMinutes, setPrepTimeMinutes] = useState(
    source?.prep_time_minutes != null ? String(source.prep_time_minutes) : '',
  );
  const [isFeatured, setIsFeatured] = useState(source?.is_featured ?? false);
  const [isAvailable, setIsAvailable] = useState(source?.is_available ?? true);
  const [isActive, setIsActive] = useState(source?.is_active ?? true);

  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(
    source?.images?.[0] ?? null,
  );
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(source?.images?.[0] ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const baseNum = Number(priceInr);
  const offerNum = Number(offerPriceInr);
  const discountPct =
    offerPriceInr.trim().length > 0 &&
    Number.isFinite(baseNum) &&
    Number.isFinite(offerNum) &&
    baseNum > 0 &&
    offerNum > 0 &&
    offerNum < baseNum
      ? Math.round(((baseNum - offerNum) / baseNum) * 100)
      : null;

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const check = validateMenuImageFile({ type: file.type, size: file.size });
    if (!check.ok) {
      setError(check.message);
      return;
    }

    setError(null);
    setPendingFile(file);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError('Product name must be at least 2 characters.');
      return;
    }
    if (!categoryId) {
      setError('Please select a category.');
      return;
    }

    const pricePaise = parseRupeesToPaise(priceInr);
    if (pricePaise === null) {
      setError('Enter a valid base price in INR (e.g. 249 or 249.50).');
      return;
    }

    let offerPricePaise: number | null = null;
    if (offerPriceInr.trim().length > 0) {
      offerPricePaise = parseRupeesToPaise(offerPriceInr);
      if (offerPricePaise === null || offerPricePaise >= pricePaise) {
        setError('Offer price must be a valid amount strictly less than the base price.');
        return;
      }
    }

    let prepInt: number | null = null;
    if (prepTimeMinutes.trim().length > 0) {
      prepInt = Number.parseInt(prepTimeMinutes.trim(), 10);
      if (!Number.isInteger(prepInt) || prepInt <= 0) {
        setError('Preparation time must be a positive number of minutes.');
        return;
      }
    }

    setSaving(true);
    try {
      let nextImages = existingImageUrl ? [existingImageUrl] : [];
      if (pendingFile) {
        const uploaded = await uploadMenuImage({
          file: pendingFile,
          folder: 'products',
          previousUrl: existingImageUrl,
        });
        nextImages = [uploaded.url];
      }

      const payload = {
        category_id: categoryId,
        name: name.trim(),
        description: description.trim() || null,
        images: nextImages,
        price_paise: pricePaise,
        offer_price_paise: offerPricePaise,
        dietary_label: (dietaryLabel || null) as DietaryLabel | null,
        prep_time_minutes: prepInt,
        is_featured: isFeatured,
        is_available: isAvailable,
        is_active: isActive,
      };

      const saved = product
        ? await updateAdminProduct(product.id, payload)
        : await createAdminProduct(payload);

      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={product ? 'Edit Product' : 'Add Product'}>
      <form className="modal-panel" onSubmit={handleSubmit} style={{ gap: 12 }}>
        <div className="modal-head">
          <h2 style={{ margin: 0, fontSize: 18 }}>
            {product ? `Edit Product • ${product.name}` : cloneFrom ? 'Duplicate Product' : 'Add New Product'}
          </h2>
          <button
            type="button"
            className="btn btn-outline"
            aria-label="Close product form"
            onClick={onClose}
            style={{ flexShrink: 0 }}>
            <X size={16} />
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            style={{
              background: 'var(--danger-soft)',
              color: 'var(--danger)',
              border: '1px solid var(--danger)',
              borderRadius: 10,
              padding: '10px 12px',
              fontSize: 13,
              fontWeight: 600,
            }}>
            {error}
          </div>
        ) : null}

        {/* Image Upload & Preview */}
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <div
            style={{
              width: 84,
              height: 84,
              borderRadius: 12,
              border: '1px solid var(--border)',
              background: 'var(--surface-muted)',
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 12,
              color: 'var(--text-muted)',
            }}>
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Product preview"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              'No Image'
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="btn btn-outline" style={{ cursor: 'pointer' }}>
              <Upload size={14} />
              <span>{previewUrl ? 'Replace Image' : 'Upload Image'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="Product Image File"
                onChange={handleFileSelected}
                style={{ display: 'none' }}
              />
            </label>
            {previewUrl ? (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setPendingFile(null);
                  setExistingImageUrl(null);
                  setPreviewUrl(null);
                }}>
                Remove Image
              </button>
            ) : null}
          </div>
        </div>

        <div className="order-meta-grid">
          <SettingsField label="Product Name" required>
            <input
              type="text"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Chicken Biryani"
            />
          </SettingsField>

          <SettingsField label="Category" required>
            <select
              className="select"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                  {cat.is_active ? '' : ' (Inactive)'}
                </option>
              ))}
            </select>
          </SettingsField>
        </div>

        <SettingsField label="Description">
          <textarea
            className="textarea"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional dish details..."
          />
        </SettingsField>

        <div className="order-meta-grid">
          <SettingsField label="Base Price (INR)" required>
            <AdornedInput
              prefix="₹"
              type="text"
              value={priceInr}
              onChange={(e) => setPriceInr(e.target.value)}
              placeholder="249.00"
            />
          </SettingsField>

          <SettingsField label="Offer Price (Optional INR)">
            <AdornedInput
              prefix="₹"
              suffix={discountPct ? `${discountPct}% OFF` : undefined}
              type="text"
              value={offerPriceInr}
              onChange={(e) => setOfferPriceInr(e.target.value)}
              placeholder="199.00"
            />
          </SettingsField>

          <SettingsField label="Dietary Type">
            <select
              className="select"
              value={dietaryLabel}
              onChange={(e) => setDietaryLabel(e.target.value)}>
              <option value="">Unspecified</option>
              <option value="veg">Veg</option>
              <option value="non_veg">Non-Veg</option>
              <option value="egg">Egg</option>
              <option value="vegan">Vegan</option>
            </select>
          </SettingsField>

          <SettingsField label="Prep Time (Minutes)">
            <AdornedInput
              suffix="mins"
              type="number"
              min={1}
              max={240}
              value={prepTimeMinutes}
              onChange={(e) => setPrepTimeMinutes(e.target.value)}
              placeholder="15"
            />
          </SettingsField>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <SettingToggle
            label="Available for ordering"
            checked={isAvailable}
            onChange={setIsAvailable}
          />
          <SettingToggle
            label="Featured on Home"
            checked={isFeatured}
            onChange={setIsFeatured}
          />
          <SettingToggle
            label="Active in catalog"
            checked={isActive}
            onChange={setIsActive}
          />
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : product ? 'Save Product Changes' : 'Create Product'}
          </button>
        </div>
      </form>
    </div>
  );
}
