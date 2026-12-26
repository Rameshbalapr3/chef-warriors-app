/* eslint-disable @next/next/no-img-element */
'use client';

import { Upload, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';

import { validateMenuImageFile } from '@/lib/catalogValidation';
import {
  createAdminCategory,
  updateAdminCategory,
  uploadMenuImage,
} from '@/services/catalogService';
import type { AdminCategory } from '@/types/catalog';

interface CategoryFormModalProps {
  category: AdminCategory | null;
  onClose: () => void;
  onSaved: (category: AdminCategory) => void;
}

export function CategoryFormModal({
  category,
  onClose,
  onSaved,
}: CategoryFormModalProps) {
  const [name, setName] = useState(category?.name ?? '');
  const [description, setDescription] = useState(category?.description ?? '');
  const [sortOrder, setSortOrder] = useState(String(category?.sort_order ?? 0));
  const [isActive, setIsActive] = useState(category?.is_active ?? true);

  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(
    category?.image_url ?? null,
  );
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(category?.image_url ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const check = validateMenuImageFile({ type: file.type, size: file.size });
    if (!check.ok) {
      setError(check.message);
      return;
    }

    setError(null);
    setPendingFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Category name must be at least 2 characters.');
      return;
    }
    const orderNum = Number.parseInt(sortOrder.trim() || '0', 10);
    if (!Number.isInteger(orderNum) || orderNum < 0) {
      setError('Display order must be 0 or greater.');
      return;
    }

    setSaving(true);
    try {
      let nextUrl = existingImageUrl;
      if (pendingFile) {
        const uploaded = await uploadMenuImage({
          file: pendingFile,
          folder: 'categories',
          previousUrl: existingImageUrl,
        });
        nextUrl = uploaded.url;
      }

      const saved = category
        ? await updateAdminCategory({
            id: category.id,
            name: name.trim(),
            description: description.trim() || null,
            image_url: nextUrl,
            sort_order: orderNum,
            is_active: isActive,
          })
        : await createAdminCategory({
            name: name.trim(),
            description: description.trim() || null,
            image_url: nextUrl,
            sort_order: orderNum,
            is_active: isActive,
          });

      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save category.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={category ? 'Edit Category' : 'Add Category'}>
      <form className="modal-panel" onSubmit={handleSubmit}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: 19 }}>
            {category ? `Edit Category • ${category.name}` : 'Create Category'}
          </h2>
          <button type="button" className="btn btn-outline" aria-label="Close category form" onClick={onClose}>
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

        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <div
            style={{
              width: 72,
              height: 72,
              borderRadius: 12,
              border: '1px solid var(--border)',
              background: 'var(--surface-muted)',
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 11,
              color: 'var(--text-muted)',
            }}>
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Category preview"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              'No Image'
            )}
          </div>
          <label className="btn btn-outline" style={{ cursor: 'pointer' }}>
            <Upload size={14} />
            <span>{previewUrl ? 'Replace Image' : 'Upload Category Image'}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-label="Category Image File"
              onChange={handleFileChange}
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
              Remove
            </button>
          ) : null}
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 13, fontWeight: 600 }}>
          Category Name
          <input
            type="text"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Signature Bowls"
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 13, fontWeight: 600 }}>
          Description
          <textarea
            className="textarea"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional category summary"
          />
        </label>

        <div className="order-meta-grid">
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 13, fontWeight: 600 }}>
            Display Sort Order
            <input
              type="number"
              min={0}
              className="input"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
            />
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, alignSelf: 'end', paddingBottom: 10 }}>
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Active in customer menu
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving...' : category ? 'Save Category' : 'Create Category'}
          </button>
        </div>
      </form>
    </div>
  );
}
