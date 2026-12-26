'use client';

import { Trash2, X } from 'lucide-react';
import React, { useState } from 'react';

import { formatPaiseForInput, parseRupeesToPaise } from '@/lib/catalogValidation';
import { formatPaise } from '@/lib/money';
import {
  createAddon,
  createAddonGroup,
  deleteAddon,
  deleteAddonGroup,
  updateAddon,
  updateAddonGroup,
} from '@/services/catalogService';
import type { AdminAddon, AdminAddonGroup, AdminProduct } from '@/types/catalog';

interface AddonsModalProps {
  product: AdminProduct;
  onClose: () => void;
  onRefreshNeeded: () => Promise<void>;
}

export function AddonsModal({ product, onClose, onRefreshNeeded }: AddonsModalProps) {
  const [groups, setGroups] = useState<AdminAddonGroup[]>(
    [...(product.product_addon_groups ?? [])].sort((a, b) => a.sort_order - b.sort_order),
  );

  // Add-on Group Form State
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [minSelect, setMinSelect] = useState('0');
  const [maxSelect, setMaxSelect] = useState('2');

  // Add-on Item Form State
  const [editingAddonId, setEditingAddonId] = useState<string | null>(null);
  const [targetGroupId, setTargetGroupId] = useState(
    product.product_addon_groups?.[0]?.id ?? '',
  );
  const [addonName, setAddonName] = useState('');
  const [addonPriceInr, setAddonPriceInr] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const min = Number.parseInt(minSelect || '0', 10);
    const max = Number.parseInt(maxSelect || '1', 10);
    if (!groupName.trim()) {
      setError('Add-on group name is required.');
      return;
    }
    if (!Number.isInteger(min) || min < 0 || !Number.isInteger(max) || max < 1 || max < min) {
      setError('Maximum selection must be at least 1 and >= minimum selection.');
      return;
    }

    setSaving(true);
    try {
      if (editingGroupId) {
        const updated = await updateAddonGroup({
          id: editingGroupId,
          name: groupName.trim(),
          min_select: min,
          max_select: max,
          is_required: min > 0,
        });
        setGroups((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
        setEditingGroupId(null);
      } else {
        const created = await createAddonGroup({
          product_id: product.id,
          name: groupName.trim(),
          min_select: min,
          max_select: max,
          is_required: min > 0,
          sort_order: groups.length,
        });
        setGroups((prev) => [...prev, { ...created, addons: created.addons ?? [] }]);
        if (!targetGroupId) setTargetGroupId(created.id);
      }
      setGroupName('');
      setMinSelect('0');
      setMaxSelect('2');
      await onRefreshNeeded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save add-on group.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAddon = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!targetGroupId) {
      setError('Create or select an add-on group first.');
      return;
    }
    if (!addonName.trim()) {
      setError('Add-on name is required.');
      return;
    }
    const pricePaise = parseRupeesToPaise(addonPriceInr || '0');
    if (pricePaise === null) {
      setError('Enter a valid add-on price in INR.');
      return;
    }

    setSaving(true);
    try {
      if (editingAddonId) {
        const updated = await updateAddon({
          id: editingAddonId,
          addon_group_id: targetGroupId,
          name: addonName.trim(),
          price_paise: pricePaise,
        });
        setGroups((prev) =>
          prev.map((g) => ({
            ...g,
            addons: (g.addons ?? []).map((a) => (a.id === updated.id ? updated : a)),
          })),
        );
        setEditingAddonId(null);
      } else {
        const created = await createAddon({
          addon_group_id: targetGroupId,
          name: addonName.trim(),
          price_paise: pricePaise,
          is_available: true,
          is_active: true,
        });
        setGroups((prev) =>
          prev.map((g) =>
            g.id === targetGroupId ? { ...g, addons: [...(g.addons ?? []), created] } : g,
          ),
        );
      }
      setAddonName('');
      setAddonPriceInr('');
      await onRefreshNeeded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save add-on.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAddon = async (addon: AdminAddon) => {
    setError(null);
    try {
      const updated = await updateAddon({
        id: addon.id,
        is_active: !addon.is_active,
        is_available: !addon.is_active,
      });
      setGroups((prev) =>
        prev.map((g) => ({
          ...g,
          addons: (g.addons ?? []).map((a) => (a.id === updated.id ? updated : a)),
        })),
      );
      await onRefreshNeeded();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update add-on.');
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Manage Add-ons">
      <div className="modal-panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 19 }}>Add-On Groups &amp; Add-Ons • {product.name}</h2>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Assign customization groups, min/max selection rules, and add-on prices.
            </span>
          </div>
          <button type="button" className="btn btn-outline" aria-label="Close add-ons" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {error ? (
          <div role="alert" style={{ color: 'var(--danger)', fontSize: 13, fontWeight: 600 }}>
            {error}
          </div>
        ) : null}

        {groups.map((group) => (
          <div key={group.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div>
                <strong>{group.name}</strong>{' '}
                <span className="badge badge-info">
                  Select {group.min_select}–{group.max_select}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setEditingGroupId(group.id);
                    setGroupName(group.name);
                    setMinSelect(String(group.min_select));
                    setMaxSelect(String(group.max_select));
                  }}>
                  Edit Group
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  aria-label={`Delete group ${group.name}`}
                  onClick={async () => {
                    await deleteAddonGroup(group.id);
                    setGroups((prev) => prev.filter((g) => g.id !== group.id));
                    await onRefreshNeeded();
                  }}>
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            {(group.addons ?? []).length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>No add-ons in this group yet.</div>
            ) : (
              (group.addons ?? []).map((addon) => (
                <div
                  key={addon.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '6px 0',
                    borderTop: '1px solid var(--border)',
                    fontSize: 13,
                  }}>
                  <div>
                    <strong>{addon.name}</strong> • {formatPaise(addon.price_paise)}{' '}
                    <span className={`badge ${addon.is_active ? 'badge-success' : 'badge-danger'}`}>
                      {addon.is_active ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => {
                        setEditingAddonId(addon.id);
                        setTargetGroupId(group.id);
                        setAddonName(addon.name);
                        setAddonPriceInr(formatPaiseForInput(addon.price_paise));
                      }}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => void handleToggleAddon(addon)}>
                      {addon.is_active ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      aria-label={`Delete add-on ${addon.name}`}
                      onClick={async () => {
                        await deleteAddon(addon.id);
                        setGroups((prev) =>
                          prev.map((g) =>
                            g.id === group.id
                              ? { ...g, addons: (g.addons ?? []).filter((a) => a.id !== addon.id) }
                              : g,
                          ),
                        );
                        await onRefreshNeeded();
                      }}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ))}

        {/* Create / Edit Add-on Group */}
        <form
          onSubmit={handleSaveGroup}
          className="card"
          style={{ background: 'var(--surface-muted)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <strong style={{ fontSize: 14 }}>
            {editingGroupId ? 'Edit Add-On Group' : 'Create Add-On Group'}
          </strong>
          <div className="order-meta-grid">
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
              Group Name
              <input
                type="text"
                className="input"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. Dips & Sauces"
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
              Min Select
              <input
                type="number"
                min={0}
                className="input"
                value={minSelect}
                onChange={(e) => setMinSelect(e.target.value)}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
              Max Select
              <input
                type="number"
                min={1}
                className="input"
                value={maxSelect}
                onChange={(e) => setMaxSelect(e.target.value)}
              />
            </label>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            {editingGroupId ? (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  setEditingGroupId(null);
                  setGroupName('');
                }}>
                Cancel
              </button>
            ) : null}
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {editingGroupId ? 'Update Group' : 'Add Group'}
            </button>
          </div>
        </form>

        {/* Create / Edit Add-on Item */}
        {groups.length > 0 ? (
          <form
            onSubmit={handleSaveAddon}
            className="card"
            style={{ background: 'var(--surface-muted)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong style={{ fontSize: 14 }}>
              {editingAddonId ? 'Edit Add-On Item' : 'Add Item to Group'}
            </strong>
            <div className="order-meta-grid">
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                Group
                <select
                  className="select"
                  value={targetGroupId}
                  onChange={(e) => setTargetGroupId(e.target.value)}>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                Add-On Name
                <input
                  type="text"
                  className="input"
                  value={addonName}
                  onChange={(e) => setAddonName(e.target.value)}
                  placeholder="e.g. Garlic Dip"
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                Price (INR)
                <input
                  type="text"
                  className="input"
                  value={addonPriceInr}
                  onChange={(e) => setAddonPriceInr(e.target.value)}
                  placeholder="25.00"
                />
              </label>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              {editingAddonId ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setEditingAddonId(null);
                    setAddonName('');
                    setAddonPriceInr('');
                  }}>
                  Cancel
                </button>
              ) : null}
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {editingAddonId ? 'Update Add-On' : 'Add Add-On'}
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
}
