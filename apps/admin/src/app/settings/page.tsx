/* eslint-disable @next/next/no-img-element */
'use client';

import { Plus, RefreshCw, Save, Trash2, Upload } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { AdminGuard } from '@/components/AdminGuard';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/features/auth/AdminAuthContext';
import {
  formatPaiseForInput,
  parseRupeesToPaise,
  validateMenuImageFile,
} from '@/lib/catalogValidation';
import {
  WEEKDAY_KEYS,
  WEEKDAY_LABELS,
  validateRestaurantSettingsUpdate,
  type AdminRestaurantSettings,
  type DeliveryZoneRule,
  type HolidayClosureRule,
} from '@/lib/settingsValidation';
import {
  fetchAdminRestaurantSettings,
  saveAdminRestaurantSettings,
  uploadRestaurantLogo,
} from '@/services/settingsService';
import { isRestaurantCurrentlyOpen } from '../../../../../supabase/functions/_shared/pricing.ts';

export default function RestaurantSettingsPage() {
  const { staffProfile } = useAdminAuth();

  const [form, setForm] = useState<AdminRestaurantSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Money & percentage display inputs kept cleanly in sync
  const [minOrderInr, setMinOrderInr] = useState('0');
  const [deliveryFeeInr, setDeliveryFeeInr] = useState('0');
  const [freeDeliveryInr, setFreeDeliveryInr] = useState('');
  const [packagingFeeInr, setPackagingFeeInr] = useState('0');
  const [codMaxInr, setCodMaxInr] = useState('');
  const [gstPercent, setGstPercent] = useState('5');

  // Logo pending upload
  const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);

  // Temporary holiday add form
  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayLabel, setNewHolidayLabel] = useState('');
  const [newHolidayClosed, setNewHolidayClosed] = useState(true);
  const [newHolidayOpen, setNewHolidayOpen] = useState('11:00');
  const [newHolidayClose, setNewHolidayClose] = useState('21:00');

  // Delivery Zone draft inputs per zone
  const [zonePinDrafts, setZonePinDrafts] = useState<Record<string, string>>({});
  const [zoneFeeDrafts, setZoneFeeDrafts] = useState<Record<string, string>>({});

  const hydrateFromSettings = useCallback((data: AdminRestaurantSettings) => {
    const zones = Array.isArray(data.delivery_zones) ? data.delivery_zones : [];
    const normalized: AdminRestaurantSettings = {
      ...data,
      is_active: data.is_active !== false,
      delivery_enabled: data.delivery_enabled !== false,
      estimated_prep_minutes: data.estimated_prep_minutes ?? 20,
      estimated_delivery_minutes: data.estimated_delivery_minutes ?? 35,
      holiday_closures: Array.isArray(data.holiday_closures) ? data.holiday_closures : [],
      delivery_zones: zones,
      serviceable_postal_codes: Array.isArray(data.serviceable_postal_codes)
        ? data.serviceable_postal_codes
        : [],
      support_whatsapp: data.support_whatsapp ?? null,
      privacy_policy_url: data.privacy_policy_url ?? null,
      terms_url: data.terms_url ?? null,
      refund_policy_text: data.refund_policy_text ?? null,
    };
    setForm(normalized);
    setMinOrderInr(formatPaiseForInput(normalized.min_order_paise));
    setDeliveryFeeInr(formatPaiseForInput(normalized.base_delivery_fee_paise));
    setFreeDeliveryInr(
      normalized.free_delivery_above_paise != null
        ? formatPaiseForInput(normalized.free_delivery_above_paise)
        : '',
    );
    setPackagingFeeInr(formatPaiseForInput(normalized.packaging_fee_paise));
    setCodMaxInr(
      normalized.cod_max_order_paise != null
        ? formatPaiseForInput(normalized.cod_max_order_paise)
        : '',
    );
    setGstPercent(String(normalized.tax_rate_bps / 100));
    setLogoPreview(normalized.logo_url ?? null);
    setPendingLogoFile(null);

    const pinMap: Record<string, string> = {};
    const feeMap: Record<string, string> = {};
    for (const z of zones) {
      pinMap[z.id] = z.postal_codes.join(', ');
      feeMap[z.id] = z.fee_paise != null ? formatPaiseForInput(z.fee_paise) : '';
    }
    setZonePinDrafts(pinMap);
    setZoneFeeDrafts(feeMap);
    setDirty(false);
  }, []);

  const loadSettings = useCallback(async () => {
    setError(null);
    setSuccessMessage(null);
    try {
      const data = await fetchAdminRestaurantSettings();
      hydrateFromSettings(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load restaurant settings.');
    } finally {
      setLoading(false);
    }
  }, [hydrateFromSettings]);

  useEffect(() => {
    if (staffProfile?.role !== 'admin') return;
    void loadSettings();
  }, [loadSettings, staffProfile?.role]);

  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  const liveOpenState = useMemo(() => {
    if (!form) return null;
    return isRestaurantCurrentlyOpen(form);
  }, [form]);

  const updateField = <K extends keyof AdminRestaurantSettings>(
    key: K,
    value: AdminRestaurantSettings[K],
  ) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setDirty(true);
    setSuccessMessage(null);
  };

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateMenuImageFile({ type: file.type, size: file.size });
    if (!check.ok) {
      setError(check.message);
      return;
    }
    setError(null);
    setPendingLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
    setDirty(true);
  };

  const handleAddHoliday = () => {
    if (!form) return;
    if (!newHolidayDate || !newHolidayLabel.trim()) {
      setError('Select a date and label for the holiday or special hours.');
      return;
    }
    const nextEntry: HolidayClosureRule = newHolidayClosed
      ? { date: newHolidayDate, label: newHolidayLabel.trim(), closed: true }
      : {
        date: newHolidayDate,
        label: newHolidayLabel.trim(),
        closed: false,
        open: newHolidayOpen,
        close: newHolidayClose,
      };
    updateField('holiday_closures', [
      ...form.holiday_closures.filter((h) => h.date !== newHolidayDate),
      nextEntry,
    ]);
    setNewHolidayDate('');
    setNewHolidayLabel('');
  };

  const handleAddZone = () => {
    if (!form) return;
    const zoneId = `zone-${Date.now()}`;
    const newZone: DeliveryZoneRule = {
      id: zoneId,
      name: `Zone ${form.delivery_zones.length + 1}`,
      postal_codes: [],
      fee_paise: null,
      is_active: true,
    };
    updateField('delivery_zones', [...form.delivery_zones, newZone]);
    setZonePinDrafts((prev) => ({ ...prev, [zoneId]: '' }));
    setZoneFeeDrafts((prev) => ({ ...prev, [zoneId]: '' }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setError(null);
    setSuccessMessage(null);

    const minOrderPaise = parseRupeesToPaise(minOrderInr || '0');
    const baseDeliveryFeePaise = parseRupeesToPaise(deliveryFeeInr || '0');
    const packagingFeePaise = parseRupeesToPaise(packagingFeeInr || '0');
    const freeDeliveryPaise =
      freeDeliveryInr.trim().length > 0 ? parseRupeesToPaise(freeDeliveryInr) : null;
    const codMaxPaise =
      codMaxInr.trim().length > 0 ? parseRupeesToPaise(codMaxInr) : null;

    if (
      minOrderPaise === null ||
      baseDeliveryFeePaise === null ||
      packagingFeePaise === null ||
      (freeDeliveryInr.trim().length > 0 && freeDeliveryPaise === null) ||
      (codMaxInr.trim().length > 0 && codMaxPaise === null)
    ) {
      setError('One or more INR amounts are invalid. Use non-negative amounts like 30 or 49.50.');
      return;
    }

    const parsedGst = Number(gstPercent.trim());
    if (!Number.isFinite(parsedGst) || parsedGst < 0 || parsedGst > 50) {
      setError('GST percentage must be between 0 and 50.');
      return;
    }
    const taxRateBps = Math.round(parsedGst * 100);

    const hydratedZones: DeliveryZoneRule[] = [];
    for (const z of form.delivery_zones) {
      const pinText = zonePinDrafts[z.id] ?? z.postal_codes.join(',');
      const pins = pinText
        .split(/[,\s]+/)
        .map((p) => p.trim())
        .filter(Boolean);
      const feeText = (zoneFeeDrafts[z.id] ?? '').trim();
      let zoneFee: number | null = null;
      if (feeText.length > 0) {
        zoneFee = parseRupeesToPaise(feeText);
        if (zoneFee === null) {
          setError(`Invalid delivery fee for zone "${z.name}".`);
          return;
        }
      }
      hydratedZones.push({ ...z, postal_codes: pins, fee_paise: zoneFee });
    }

    const candidatePayload = {
      ...form,
      min_order_paise: minOrderPaise,
      base_delivery_fee_paise: baseDeliveryFeePaise,
      free_delivery_above_paise: freeDeliveryPaise,
      packaging_fee_paise: packagingFeePaise,
      cod_max_order_paise: codMaxPaise,
      tax_rate_bps: taxRateBps,
      delivery_zones: hydratedZones,
    };

    const validation = validateRestaurantSettingsUpdate(
      candidatePayload as unknown as Record<string, unknown>,
    );
    if (!validation.ok) {
      setError(validation.message);
      return;
    }

    setSaving(true);
    try {
      let nextLogoUrl = form.logo_url;
      if (pendingLogoFile) {
        const uploaded = await uploadRestaurantLogo({
          file: pendingLogoFile,
          previousUrl: form.logo_url,
        });
        nextLogoUrl = uploaded.url;
      }

      const saved = await saveAdminRestaurantSettings({
        ...validation.data,
        logo_url: nextLogoUrl,
      });
      hydrateFromSettings(saved);
      setSuccessMessage('Restaurant & delivery settings saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save restaurant settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminGuard allowedRoles={['admin']}>
      <AdminShell>
        <div className="page-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 className="page-title">Restaurant Settings</h1>
              {liveOpenState ? (
                <span
                  className={`badge ${liveOpenState.open ? 'badge-success' : 'badge-danger'}`}>
                  {liveOpenState.open ? 'Open Now' : liveOpenState.reason ?? 'Closed'}
                </span>
              ) : null}
              {dirty ? (
                <span className="badge badge-warning">Unsaved Changes</span>
              ) : null}
            </div>
            <p className="page-subtitle">
              Configure profile, opening hours, delivery zones, tax/packaging, and payment options.
            </p>
          </div>
          <div className="page-header-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => void loadSettings()}>
              <RefreshCw size={15} />
              <span>Reload</span>
            </button>
          </div>
        </div>

        {error ? (
          <div role="alert" className="card" style={{ background: 'var(--danger-soft)', borderColor: 'var(--danger)', color: 'var(--danger)', fontWeight: 600 }}>
            {error}
          </div>
        ) : null}

        {successMessage ? (
          <div role="status" className="card" style={{ background: 'var(--success-soft)', borderColor: 'var(--success)', color: 'var(--success)', fontWeight: 600 }}>
            {successMessage}
          </div>
        ) : null}

        {loading || !form ? (
          <div className="card">Loading restaurant configuration...</div>
        ) : (
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* 1. Restaurant Profile */}
            <section className="card" aria-label="Restaurant Profile">
              <h2 style={{ margin: '0 0 12px', fontSize: 18 }}>1. Restaurant Profile</h2>

              <div style={{ display: 'flex', gap: 14, alignItems: 'center', marginBottom: 14, flexWrap: 'wrap' }}>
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
                  {logoPreview ? (
                    <img
                      src={logoPreview}
                      alt="Restaurant logo"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    'No Logo'
                  )}
                </div>
                <label className="btn btn-outline" style={{ cursor: 'pointer' }}>
                  <Upload size={14} />
                  <span>{logoPreview ? 'Replace Logo' : 'Upload Logo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    aria-label="Restaurant Logo File"
                    onChange={handleLogoFileChange}
                    style={{ display: 'none' }}
                  />
                </label>
              </div>

              <div className="order-meta-grid">
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Restaurant Name
                  <input
                    type="text"
                    className="input"
                    value={form.name}
                    onChange={(e) => updateField('name', e.target.value)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Branch Location
                  <input
                    type="text"
                    className="input"
                    value={form.branch_name}
                    onChange={(e) => updateField('branch_name', e.target.value)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Description / Tagline
                  <input
                    type="text"
                    className="input"
                    value={form.tagline ?? ''}
                    onChange={(e) => updateField('tagline', e.target.value || null)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Contact Phone
                  <input
                    type="text"
                    className="input"
                    value={form.support_phone ?? ''}
                    onChange={(e) => updateField('support_phone', e.target.value || null)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  WhatsApp Support
                  <input
                    type="text"
                    className="input"
                    placeholder="Optional WhatsApp number with country code"
                    value={form.support_whatsapp ?? ''}
                    onChange={(e) => updateField('support_whatsapp', e.target.value || null)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Contact Email
                  <input
                    type="email"
                    className="input"
                    value={form.support_email ?? ''}
                    onChange={(e) => updateField('support_email', e.target.value || null)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Privacy Policy URL
                  <input
                    type="url"
                    className="input"
                    placeholder="https://..."
                    value={form.privacy_policy_url ?? ''}
                    onChange={(e) => updateField('privacy_policy_url', e.target.value || null)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Terms &amp; Conditions URL
                  <input
                    type="url"
                    className="input"
                    placeholder="https://..."
                    value={form.terms_url ?? ''}
                    onChange={(e) => updateField('terms_url', e.target.value || null)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  GST Number (Optional)
                  <input
                    type="text"
                    className="input"
                    placeholder="e.g. 27ABCDE1234F1Z5"
                    value={form.gst_number ?? ''}
                    onChange={(e) => updateField('gst_number', e.target.value.toUpperCase() || null)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Street Address
                  <input
                    type="text"
                    className="input"
                    value={form.address_line}
                    onChange={(e) => updateField('address_line', e.target.value)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  City
                  <input
                    type="text"
                    className="input"
                    placeholder="City"
                    value={form.city}
                    onChange={(e) => updateField('city', e.target.value)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  State
                  <input
                    type="text"
                    className="input"
                    placeholder="State"
                    value={form.state}
                    onChange={(e) => updateField('state', e.target.value)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Postal Code (PIN)
                  <input
                    type="text"
                    className="input"
                    placeholder="400001"
                    value={form.postal_code}
                    onChange={(e) => updateField('postal_code', e.target.value)}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Google Maps Latitude
                  <input
                    type="number"
                    step="any"
                    className="input"
                    value={form.latitude ?? ''}
                    onChange={(e) =>
                      updateField(
                        'latitude',
                        e.target.value === '' ? null : Number(e.target.value),
                      )
                    }
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Google Maps Longitude
                  <input
                    type="number"
                    step="any"
                    className="input"
                    value={form.longitude ?? ''}
                    onChange={(e) =>
                      updateField(
                        'longitude',
                        e.target.value === '' ? null : Number(e.target.value),
                      )
                    }
                  />
                </label>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 12, fontSize: 13, fontWeight: 600 }}>
                Refund &amp; Cancellation Policy
                <textarea
                  rows={3}
                  className="input"
                  style={{ minHeight: 76, resize: 'vertical' }}
                  placeholder="Optional customer-facing cancellation and refund policy text"
                  value={form.refund_policy_text ?? ''}
                  onChange={(e) => updateField('refund_policy_text', e.target.value || null)}
                />
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, fontSize: 13, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => updateField('is_active', e.target.checked)}
                />
                Restaurant Active
              </label>
            </section>

            {/* 2. Opening Hours Management */}
            <section className="card" aria-label="Opening Hours">
              <h2 style={{ margin: '0 0 12px', fontSize: 18 }}>2. Opening Hours &amp; Holidays</h2>

              <div className="order-meta-grid" style={{ marginBottom: 14 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={form.accepting_orders}
                    onChange={(e) => updateField('accepting_orders', e.target.checked)}
                  />
                  Accepting Online Orders
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Open Status Mode
                  <select
                    className="select"
                    aria-label="Open Status Mode"
                    value={
                      form.is_open_override === true
                        ? 'force_open'
                        : form.is_open_override === false
                          ? 'force_closed'
                          : 'schedule'
                    }
                    onChange={(e) =>
                      updateField(
                        'is_open_override',
                        e.target.value === 'force_open'
                          ? true
                          : e.target.value === 'force_closed'
                            ? false
                            : null,
                      )
                    }>
                    <option value="schedule">Follow Weekly Schedule</option>
                    <option value="force_open">Force Open Now</option>
                    <option value="force_closed">Temporarily Closed</option>
                  </select>
                </label>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                {WEEKDAY_KEYS.map((day) => {
                  const sched = form.opening_hours[day] ?? {
                    open: '11:00',
                    close: '23:00',
                    closed: false,
                  };
                  return (
                    <div key={day} className="hours-row">
                      <strong className="hours-day-label">{WEEKDAY_LABELS[day]}</strong>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                        <input
                          type="checkbox"
                          checked={!sched.closed}
                          onChange={(e) =>
                            updateField('opening_hours', {
                              ...form.opening_hours,
                              [day]: { ...sched, closed: !e.target.checked },
                            })
                          }
                        />
                        Open
                      </label>
                      {!sched.closed ? (
                        <div className="hours-times">
                          <input
                            type="time"
                            className="input"
                            aria-label={`${WEEKDAY_LABELS[day]} open time`}
                            value={sched.open}
                            onChange={(e) =>
                              updateField('opening_hours', {
                                ...form.opening_hours,
                                [day]: { ...sched, open: e.target.value },
                              })
                            }
                          />
                          <span>to</span>
                          <input
                            type="time"
                            className="input"
                            aria-label={`${WEEKDAY_LABELS[day]} close time`}
                            value={sched.close}
                            onChange={(e) =>
                              updateField('opening_hours', {
                                ...form.opening_hours,
                                [day]: { ...sched, close: e.target.value },
                              })
                            }
                          />
                        </div>
                      ) : (
                        <span className="badge badge-danger">Closed All Day</span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Temporary Holiday Closures & Special Hours */}
              <div className="card" style={{ background: 'var(--surface-muted)' }}>
                <strong style={{ fontSize: 14 }}>Temporary Holidays &amp; Special Hours</strong>
                {form.holiday_closures.map((h) => (
                  <div
                    key={h.date}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 0',
                      fontSize: 13,
                    }}>
                    <span>
                      <strong>{h.date}</strong> • {h.label}{' '}
                      {h.closed ? '(Closed)' : `(${h.open}–${h.close})`}
                    </span>
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() =>
                        updateField(
                          'holiday_closures',
                          form.holiday_closures.filter((x) => x.date !== h.date),
                        )
                      }>
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                <div className="holiday-form-row">
                  <input
                    type="date"
                    className="input"
                    aria-label="Holiday Date"
                    value={newHolidayDate}
                    onChange={(e) => setNewHolidayDate(e.target.value)}
                  />
                  <input
                    type="text"
                    className="input"
                    placeholder="Holiday / Event label"
                    value={newHolidayLabel}
                    onChange={(e) => setNewHolidayLabel(e.target.value)}
                  />
                  <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={newHolidayClosed}
                      onChange={(e) => setNewHolidayClosed(e.target.checked)}
                    />
                    Closed
                  </label>
                  {!newHolidayClosed ? (
                    <>
                      <input
                        type="time"
                        className="input"
                        value={newHolidayOpen}
                        onChange={(e) => setNewHolidayOpen(e.target.value)}
                      />
                      <input
                        type="time"
                        className="input"
                        value={newHolidayClose}
                        onChange={(e) => setNewHolidayClose(e.target.value)}
                      />
                    </>
                  ) : null}
                  <button type="button" className="btn btn-outline" onClick={handleAddHoliday}>
                    <Plus size={14} />
                    <span>Add Date</span>
                  </button>
                </div>
              </div>
            </section>

            {/* 3. Delivery Settings */}
            <section className="card" aria-label="Delivery Settings">
              <h2 style={{ margin: '0 0 12px', fontSize: 18 }}>3. Delivery Configuration</h2>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: 13, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={form.delivery_enabled}
                  onChange={(e) => updateField('delivery_enabled', e.target.checked)}
                />
                Delivery Enabled
              </label>

              <div className="order-meta-grid">
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Default Delivery Fee (INR)
                  <input
                    type="text"
                    className="input"
                    value={deliveryFeeInr}
                    onChange={(e) => {
                      setDeliveryFeeInr(e.target.value);
                      setDirty(true);
                    }}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Free Delivery Threshold (INR)
                  <input
                    type="text"
                    className="input"
                    placeholder="Optional (e.g. 499)"
                    value={freeDeliveryInr}
                    onChange={(e) => {
                      setFreeDeliveryInr(e.target.value);
                      setDirty(true);
                    }}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Minimum Order Amount (INR)
                  <input
                    type="text"
                    className="input"
                    value={minOrderInr}
                    onChange={(e) => {
                      setMinOrderInr(e.target.value);
                      setDirty(true);
                    }}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Max Delivery Distance (km)
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    className="input"
                    value={form.delivery_radius_km}
                    onChange={(e) => updateField('delivery_radius_km', Number(e.target.value))}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Prep Estimate (mins)
                  <input
                    type="number"
                    min={1}
                    max={180}
                    className="input"
                    value={form.estimated_prep_minutes}
                    onChange={(e) =>
                      updateField('estimated_prep_minutes', Number.parseInt(e.target.value || '20', 10))
                    }
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Est. Delivery Time (mins)
                  <input
                    type="number"
                    min={1}
                    max={240}
                    className="input"
                    value={form.estimated_delivery_minutes}
                    onChange={(e) =>
                      updateField(
                        'estimated_delivery_minutes',
                        Number.parseInt(e.target.value || '35', 10),
                      )
                    }
                  />
                </label>
              </div>
            </section>

            {/* 4. Delivery Zones */}
            <section className="card" aria-label="Delivery Zones">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                <h2 style={{ margin: 0, fontSize: 18 }}>4. Delivery Zones (PIN Codes)</h2>
                <button type="button" className="btn btn-outline" onClick={handleAddZone}>
                  <Plus size={14} />
                  <span>Add Delivery Zone</span>
                </button>
              </div>

              {form.delivery_zones.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  No structured delivery zones configured. Active fallback PIN codes:{' '}
                  {form.serviceable_postal_codes.join(', ') || 'None specified'}.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {form.delivery_zones.map((zone) => (
                    <div
                      key={zone.id}
                      className="card"
                      style={{ background: 'var(--surface-muted)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="order-meta-grid">
                        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                          Zone Name
                          <input
                            type="text"
                            className="input"
                            value={zone.name}
                            onChange={(e) =>
                              updateField(
                                'delivery_zones',
                                form.delivery_zones.map((z) =>
                                  z.id === zone.id ? { ...z, name: e.target.value } : z,
                                ),
                              )
                            }
                          />
                        </label>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                          PIN Codes (comma separated)
                          <input
                            type="text"
                            className="input"
                            placeholder="400001, 400002"
                            value={zonePinDrafts[zone.id] ?? zone.postal_codes.join(', ')}
                            onChange={(e) => {
                              setZonePinDrafts((prev) => ({
                                ...prev,
                                [zone.id]: e.target.value,
                              }));
                              setDirty(true);
                            }}
                          />
                        </label>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                          Zone Delivery Fee (Optional INR)
                          <input
                            type="text"
                            className="input"
                            placeholder="Uses default if blank"
                            value={zoneFeeDrafts[zone.id] ?? ''}
                            onChange={(e) => {
                              setZoneFeeDrafts((prev) => ({
                                ...prev,
                                [zone.id]: e.target.value,
                              }));
                              setDirty(true);
                            }}
                          />
                        </label>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600 }}>
                          <input
                            type="checkbox"
                            checked={zone.is_active}
                            onChange={(e) =>
                              updateField(
                                'delivery_zones',
                                form.delivery_zones.map((z) =>
                                  z.id === zone.id ? { ...z, is_active: e.target.checked } : z,
                                ),
                              )
                            }
                          />
                          Zone Active
                        </label>
                        <button
                          type="button"
                          className="btn btn-danger"
                          aria-label={`Remove zone ${zone.name}`}
                          onClick={() =>
                            updateField(
                              'delivery_zones',
                              form.delivery_zones.filter((z) => z.id !== zone.id),
                            )
                          }>
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 5. Tax & Packaging */}
            <section className="card" aria-label="Tax and Packaging">
              <h2 style={{ margin: '0 0 12px', fontSize: 18 }}>5. Tax &amp; Packaging</h2>
              <div className="order-meta-grid">
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  GST Percentage (%)
                  <input
                    type="text"
                    className="input"
                    value={gstPercent}
                    onChange={(e) => {
                      setGstPercent(e.target.value);
                      setDirty(true);
                    }}
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                  Packaging Charge (INR)
                  <input
                    type="text"
                    className="input"
                    value={packagingFeeInr}
                    onChange={(e) => {
                      setPackagingFeeInr(e.target.value);
                      setDirty(true);
                    }}
                  />
                </label>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, fontSize: 13, fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={form.tax_inclusive}
                  onChange={(e) => updateField('tax_inclusive', e.target.checked)}
                />
                Menu prices already include GST (Tax-inclusive)
              </label>
            </section>

            {/* 6. Payment Settings */}
            <section className="card" aria-label="Payment Settings">
              <h2 style={{ margin: '0 0 12px', fontSize: 18 }}>6. Payment Settings</h2>
              <div className="order-meta-grid">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={form.cod_enabled}
                      onChange={(e) => updateField('cod_enabled', e.target.checked)}
                    />
                    Enable Cash on Delivery (COD)
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>
                    Maximum COD Order Limit (Optional INR)
                    <input
                      type="text"
                      className="input"
                      placeholder="e.g. 2000"
                      value={codMaxInr}
                      onChange={(e) => {
                        setCodMaxInr(e.target.value);
                        setDirty(true);
                      }}
                    />
                  </label>
                </div>

                <div className="card" style={{ background: 'var(--surface-muted)', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong style={{ fontSize: 14 }}>Razorpay Online Payments</strong>
                    <span className="badge badge-info">Coming Soon</span>
                  </div>
                  <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    Online Razorpay checkout &amp; webhook verification will be enabled in the next phase.
                  </span>
                </div>
              </div>
            </section>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ padding: '12px 22px' }}>
                <Save size={16} />
                <span>{saving ? 'Saving Settings...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        )}
      </AdminShell>
    </AdminGuard>
  );
}
