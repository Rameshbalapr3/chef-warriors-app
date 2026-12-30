/* eslint-disable @next/next/no-img-element */
'use client';

import {
  AlertCircle,
  ArrowRight,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  List,
  MapPin,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Save,
  Store,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { AdminGuard } from '@/components/AdminGuard';
import { AdminShell } from '@/components/AdminShell';
import { GuidedSetupWizard } from '@/components/settings/GuidedSetupWizard';
import {
  AdornedInput,
  SettingToggle,
  SettingsField,
  SettingsSectionHead,
  TaxBillPreview,
} from '@/components/settings/SettingsFormPrimitives';
import {
  computeStoreReadiness,
  extractLatLngFromGoogleMapsUrl,
  type GuidedStepNumber,
} from '@/components/settings/settingsHelpers';
import { useAdminAuth } from '@/features/auth/AdminAuthContext';
import {
  formatPaiseForInput,
  parseRupeesToPaise,
  validateMenuImageFile,
} from '@/lib/catalogValidation';
import {
  WEEKDAY_KEYS,
  WEEKDAY_LABELS,
  isValidPostalCode,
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

type SettingsViewMode = 'guided' | 'all';

export default function RestaurantSettingsPage() {
  const { staffProfile } = useAdminAuth();

  const [form, setForm] = useState<AdminRestaurantSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<SettingsViewMode>('guided');
  const [guidedStep, setGuidedStep] = useState<GuidedStepNumber>(1);

  // Money & percentage display inputs kept cleanly in sync
  const [minOrderInr, setMinOrderInr] = useState('0');
  const [deliveryFeeInr, setDeliveryFeeInr] = useState('0');
  const [freeDeliveryInr, setFreeDeliveryInr] = useState('');
  const [packagingFeeInr, setPackagingFeeInr] = useState('0');
  const [codMaxInr, setCodMaxInr] = useState('');
  const [gstPercent, setGstPercent] = useState('5');

  // Google Maps share link paste helper
  const [mapsLinkInput, setMapsLinkInput] = useState('');
  const [mapsLinkNotice, setMapsLinkNotice] = useState<string | null>(null);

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
    setMapsLinkInput('');
    setMapsLinkNotice(null);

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

  const readiness = useMemo(() => {
    if (!form) return null;
    return computeStoreReadiness(form, zonePinDrafts);
  }, [form, zonePinDrafts]);

  const stepDoneMap = useMemo<Record<GuidedStepNumber, boolean>>(() => {
    if (!readiness) {
      return { 1: false, 2: false, 3: false, 4: true };
    }
    const byId = Object.fromEntries(readiness.items.map((item) => [item.id, item.done]));
    return {
      1: Boolean(byId.identity && byId.phone),
      2: Boolean(byId.hours && byId.live),
      3: Boolean(byId.pins),
      4: true,
    };
  }, [readiness]);

  const updateField = <K extends keyof AdminRestaurantSettings>(
    key: K,
    value: AdminRestaurantSettings[K],
  ) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
    setDirty(true);
    setSuccessMessage(null);
  };

  const handleMapsLinkChange = (rawLink: string) => {
    setMapsLinkInput(rawLink);
    if (!rawLink.trim()) {
      setMapsLinkNotice(null);
      return;
    }
    const coords = extractLatLngFromGoogleMapsUrl(rawLink);
    if (coords) {
      setForm((prev) =>
        prev ? { ...prev, latitude: coords.lat, longitude: coords.lng } : prev,
      );
      setDirty(true);
      setSuccessMessage(null);
      setMapsLinkNotice(
        `Pin saved from link (${coords.lat}, ${coords.lng}).`,
      );
    } else {
      setMapsLinkNotice('Paste a full Google Maps link containing @lat,lng or ?q=lat,lng.');
    }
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

  const handleCopyMondayHours = (targetDays: readonly (typeof WEEKDAY_KEYS)[number][]) => {
    if (!form) return;
    const mondayHours = form.opening_hours.mon ?? {
      open: '11:00',
      close: '23:00',
      closed: false,
    };
    const nextHours = { ...form.opening_hours };
    for (const day of targetDays) {
      nextHours[day] = { ...mondayHours };
    }
    updateField('opening_hours', nextHours);
  };

  const handleApplyPresetHours = (open: string, close: string) => {
    if (!form) return;
    const nextHours = { ...form.opening_hours };
    for (const day of WEEKDAY_KEYS) {
      nextHours[day] = { open, close, closed: false };
    }
    updateField('opening_hours', nextHours);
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
    setError(null);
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

  const openModeValue: 'schedule' | 'force_open' | 'force_closed' =
    form?.is_open_override === true
      ? 'force_open'
      : form?.is_open_override === false
        ? 'force_closed'
        : 'schedule';

  const hasValidCoordinates =
    form?.latitude != null &&
    form?.longitude != null &&
    Number.isFinite(form.latitude) &&
    Number.isFinite(form.longitude);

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
              {dirty ? <span className="badge badge-warning">Unsaved Changes</span> : null}
            </div>
          </div>
          <div className="page-header-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setViewMode((prev) => (prev === 'guided' ? 'all' : 'guided'))}>
              <List size={15} />
              <span>{viewMode === 'guided' ? 'All Settings' : 'Step-by-Step Guide'}</span>
            </button>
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

        {successMessage ? (
          <div
            role="status"
            className="card"
            style={{
              background: 'var(--success-soft)',
              borderColor: 'var(--success)',
              color: 'var(--success)',
              fontWeight: 600,
            }}>
            {successMessage}
          </div>
        ) : null}

        {loading || !form ? (
          <div className="card">Loading restaurant configuration...</div>
        ) : (
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Single-line smart tip only when an essential setup item is missing */}
            {readiness?.nextPending ? (
              <div
                className="card"
                style={{
                  background: 'var(--warning-soft)',
                  borderColor: '#fcd34d',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                  padding: '10px 14px',
                }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <AlertCircle size={16} color="var(--warning)" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>
                    Next to finish ({readiness.completedCount}/{readiness.totalCount} ready):{' '}
                    {readiness.nextPending.detail}
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                  onClick={() => {
                    setViewMode('guided');
                    setGuidedStep(readiness.nextPending!.guidedStep);
                  }}>
                  <span>{readiness.nextPending.actionLabel}</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            ) : null}

            {viewMode === 'guided' ? (
              <GuidedSetupWizard
                form={form}
                step={guidedStep}
                onStepChange={setGuidedStep}
                stepDoneMap={stepDoneMap}
                updateField={updateField}
                logoPreview={logoPreview}
                onLogoFileChange={handleLogoFileChange}
                mapsLinkInput={mapsLinkInput}
                onMapsLinkChange={handleMapsLinkChange}
                mapsLinkNotice={mapsLinkNotice}
                minOrderInr={minOrderInr}
                setMinOrderInr={setMinOrderInr}
                deliveryFeeInr={deliveryFeeInr}
                setDeliveryFeeInr={setDeliveryFeeInr}
                freeDeliveryInr={freeDeliveryInr}
                setFreeDeliveryInr={setFreeDeliveryInr}
                packagingFeeInr={packagingFeeInr}
                setPackagingFeeInr={setPackagingFeeInr}
                codMaxInr={codMaxInr}
                setCodMaxInr={setCodMaxInr}
                gstPercent={gstPercent}
                setGstPercent={setGstPercent}
                markDirty={() => {
                  setDirty(true);
                  setSuccessMessage(null);
                }}
                dirty={dirty}
                saving={saving}
                onDiscard={() => void loadSettings()}
                zonePinDrafts={zonePinDrafts}
                setZonePinDrafts={setZonePinDrafts}
                zoneFeeDrafts={zoneFeeDrafts}
                setZoneFeeDrafts={setZoneFeeDrafts}
                onAddZone={handleAddZone}
                onApplyPresetHours={handleApplyPresetHours}
                onCopyMondayHours={handleCopyMondayHours}
                newHolidayDate={newHolidayDate}
                setNewHolidayDate={setNewHolidayDate}
                newHolidayLabel={newHolidayLabel}
                setNewHolidayLabel={setNewHolidayLabel}
                newHolidayClosed={newHolidayClosed}
                setNewHolidayClosed={setNewHolidayClosed}
                newHolidayOpen={newHolidayOpen}
                setNewHolidayOpen={setNewHolidayOpen}
                newHolidayClose={newHolidayClose}
                setNewHolidayClose={setNewHolidayClose}
                onAddHoliday={handleAddHoliday}
                allChecksReady={readiness?.completedCount === readiness?.totalCount}
              />
            ) : (
              <>
                {/* 1. Restaurant Profile */}
                <section className="card settings-section-card" aria-label="Restaurant Profile">
                  <SettingsSectionHead icon={<Store size={18} />} title="1. Restaurant Profile" />

                  <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                    <div
                      style={{
                        width: 68,
                        height: 68,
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
                    <SettingsField label="Restaurant Name" required>
                      <input
                        type="text"
                        className="input"
                        value={form.name}
                        onChange={(e) => updateField('name', e.target.value)}
                      />
                    </SettingsField>
                    <SettingsField label="Branch Location" required>
                      <input
                        type="text"
                        className="input"
                        value={form.branch_name}
                        onChange={(e) => updateField('branch_name', e.target.value)}
                      />
                    </SettingsField>
                    <SettingsField label="Description / Tagline">
                      <input
                        type="text"
                        className="input"
                        value={form.tagline ?? ''}
                        onChange={(e) => updateField('tagline', e.target.value || null)}
                      />
                    </SettingsField>
                    <SettingsField label="Contact Phone">
                      <input
                        type="text"
                        className="input"
                        value={form.support_phone ?? ''}
                        onChange={(e) => updateField('support_phone', e.target.value || null)}
                      />
                    </SettingsField>
                    <SettingsField label="WhatsApp Support">
                      <input
                        type="text"
                        className="input"
                        placeholder="Optional WhatsApp number with country code"
                        value={form.support_whatsapp ?? ''}
                        onChange={(e) => updateField('support_whatsapp', e.target.value || null)}
                      />
                    </SettingsField>
                    <SettingsField label="Contact Email">
                      <input
                        type="email"
                        className="input"
                        value={form.support_email ?? ''}
                        onChange={(e) => updateField('support_email', e.target.value || null)}
                      />
                    </SettingsField>
                    <SettingsField label="Privacy Policy URL">
                      <input
                        type="url"
                        className="input"
                        placeholder="https://..."
                        value={form.privacy_policy_url ?? ''}
                        onChange={(e) => updateField('privacy_policy_url', e.target.value || null)}
                      />
                    </SettingsField>
                    <SettingsField label="Terms & Conditions URL">
                      <input
                        type="url"
                        className="input"
                        placeholder="https://..."
                        value={form.terms_url ?? ''}
                        onChange={(e) => updateField('terms_url', e.target.value || null)}
                      />
                    </SettingsField>
                    <SettingsField label="GST Number (Optional)">
                      <input
                        type="text"
                        className="input"
                        placeholder="e.g. 27ABCDE1234F1Z5"
                        value={form.gst_number ?? ''}
                        onChange={(e) =>
                          updateField('gst_number', e.target.value.toUpperCase() || null)
                        }
                      />
                    </SettingsField>
                    <SettingsField label="Street Address" required>
                      <input
                        type="text"
                        className="input"
                        value={form.address_line}
                        onChange={(e) => updateField('address_line', e.target.value)}
                      />
                    </SettingsField>
                    <SettingsField label="City" required>
                      <input
                        type="text"
                        className="input"
                        placeholder="City"
                        value={form.city}
                        onChange={(e) => updateField('city', e.target.value)}
                      />
                    </SettingsField>
                    <SettingsField label="State" required>
                      <input
                        type="text"
                        className="input"
                        placeholder="State"
                        value={form.state}
                        onChange={(e) => updateField('state', e.target.value)}
                      />
                    </SettingsField>
                    <SettingsField label="Postal Code (PIN)" required>
                      <input
                        type="text"
                        className="input"
                        placeholder="400001"
                        value={form.postal_code}
                        onChange={(e) => updateField('postal_code', e.target.value)}
                      />
                    </SettingsField>
                    <SettingsField label="Google Maps Latitude">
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
                    </SettingsField>
                    <SettingsField label="Google Maps Longitude">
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
                    </SettingsField>
                  </div>

                  <div style={{ display: 'flex', gap: 10, alignItems: 'end', flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 260px' }}>
                      <SettingsField label="Paste Google Maps Link (Auto-fill Coordinates)">
                        <input
                          type="url"
                          className="input"
                          placeholder="https://www.google.com/maps/@18.9322,72.8264,17z"
                          value={mapsLinkInput}
                          onChange={(e) => handleMapsLinkChange(e.target.value)}
                        />
                      </SettingsField>
                    </div>
                    {hasValidCoordinates ? (
                      <a
                        href={`https://www.google.com/maps?q=${form.latitude},${form.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-outline">
                        <ExternalLink size={14} />
                        <span>Verify Pin</span>
                      </a>
                    ) : null}
                  </div>
                  {mapsLinkNotice ? <div className="settings-callout">{mapsLinkNotice}</div> : null}

                  <SettingsField label="Refund & Cancellation Policy">
                    <textarea
                      rows={3}
                      className="input"
                      style={{ minHeight: 76, resize: 'vertical' }}
                      placeholder="Optional customer-facing cancellation and refund policy text"
                      value={form.refund_policy_text ?? ''}
                      onChange={(e) => updateField('refund_policy_text', e.target.value || null)}
                    />
                  </SettingsField>

                  <SettingToggle
                    label="Restaurant Active"
                    checked={form.is_active}
                    onChange={(checked) => updateField('is_active', checked)}
                  />
                </section>

                {/* 2. Opening Hours Management */}
                <section className="card settings-section-card" aria-label="Opening Hours">
                  <SettingsSectionHead icon={<Clock size={18} />} title="2. Opening Hours & Holidays" />

                  <div className="order-meta-grid">
                    <SettingToggle
                      label="Accepting Online Orders"
                      checked={form.accepting_orders}
                      onChange={(checked) => updateField('accepting_orders', checked)}
                    />
                    <SettingsField label="Open Status Mode">
                      <select
                        className="select"
                        aria-label="Open Status Mode"
                        value={openModeValue}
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
                    </SettingsField>
                  </div>

                  <div className="settings-hours-toolbar">
                    <strong style={{ fontSize: 14 }}>Weekly Schedule</strong>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }}
                        onClick={() => handleApplyPresetHours('11:00', '23:00')}>
                        All Days 11 AM – 11 PM
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }}
                        onClick={() =>
                          handleCopyMondayHours(['tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
                        }>
                        <Copy size={13} />
                        <span>Copy Mon to All Days</span>
                      </button>
                    </div>
                  </div>

                  <div className="settings-hours-list">
                    {WEEKDAY_KEYS.map((day) => {
                      const sched = form.opening_hours[day] ?? {
                        open: '11:00',
                        close: '23:00',
                        closed: false,
                      };
                      return (
                        <div
                          key={day}
                          className={`settings-hours-row ${sched.closed ? 'closed' : ''}`}>
                          <div className="settings-hours-day">
                            <strong className="hours-day-label">{WEEKDAY_LABELS[day]}</strong>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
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
                          </div>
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

                  <div className="settings-subblock">
                    <h3 className="settings-subblock-title">Temporary Holidays &amp; Special Hours</h3>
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
                <section className="card settings-section-card" aria-label="Delivery Settings">
                  <SettingsSectionHead icon={<Truck size={18} />} title="3. Delivery Configuration" />

                  <SettingToggle
                    label="Delivery Enabled"
                    checked={form.delivery_enabled}
                    onChange={(checked) => updateField('delivery_enabled', checked)}
                  />

                  <div className="order-meta-grid">
                    <SettingsField label="Default Delivery Fee (INR)">
                      <AdornedInput
                        prefix="₹"
                        type="text"
                        value={deliveryFeeInr}
                        onChange={(e) => {
                          setDeliveryFeeInr(e.target.value);
                          setDirty(true);
                        }}
                      />
                    </SettingsField>
                    <SettingsField label="Free Delivery Threshold (INR)">
                      <AdornedInput
                        prefix="₹"
                        type="text"
                        placeholder="Optional (e.g. 499)"
                        value={freeDeliveryInr}
                        onChange={(e) => {
                          setFreeDeliveryInr(e.target.value);
                          setDirty(true);
                        }}
                      />
                    </SettingsField>
                    <SettingsField label="Minimum Order Amount (INR)">
                      <AdornedInput
                        prefix="₹"
                        type="text"
                        value={minOrderInr}
                        onChange={(e) => {
                          setMinOrderInr(e.target.value);
                          setDirty(true);
                        }}
                      />
                    </SettingsField>
                    <SettingsField label="Max Delivery Distance (km)">
                      <AdornedInput
                        suffix="km"
                        type="number"
                        step="0.5"
                        min={0}
                        value={form.delivery_radius_km}
                        onChange={(e) => updateField('delivery_radius_km', Number(e.target.value))}
                      />
                    </SettingsField>
                    <SettingsField label="Prep Estimate (mins)">
                      <AdornedInput
                        suffix="mins"
                        type="number"
                        min={1}
                        max={180}
                        value={form.estimated_prep_minutes}
                        onChange={(e) =>
                          updateField(
                            'estimated_prep_minutes',
                            Number.parseInt(e.target.value || '20', 10),
                          )
                        }
                      />
                    </SettingsField>
                    <SettingsField label="Est. Delivery Time (mins)">
                      <AdornedInput
                        suffix="mins"
                        type="number"
                        min={1}
                        max={240}
                        value={form.estimated_delivery_minutes}
                        onChange={(e) =>
                          updateField(
                            'estimated_delivery_minutes',
                            Number.parseInt(e.target.value || '35', 10),
                          )
                        }
                      />
                    </SettingsField>
                  </div>
                </section>

                {/* 4. Delivery Zones */}
                <section className="card settings-section-card" aria-label="Delivery Zones">
                  <SettingsSectionHead
                    icon={<MapPin size={18} />}
                    title="4. Delivery Zones (PIN Codes)"
                    rightSlot={
                      <button type="button" className="btn btn-outline" onClick={handleAddZone}>
                        <Plus size={14} />
                        <span>Add Delivery Zone</span>
                      </button>
                    }
                  />

                  {form.delivery_zones.length === 0 ? (
                    <div className="settings-callout settings-callout-muted">
                      Active fallback PIN codes:{' '}
                      <strong>{form.serviceable_postal_codes.join(', ') || 'None specified'}</strong>.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {form.delivery_zones.map((zone) => {
                        const rawPinText = zonePinDrafts[zone.id] ?? zone.postal_codes.join(', ');
                        const parsedPins = rawPinText
                          .split(/[,\s]+/)
                          .map((p) => p.trim())
                          .filter(Boolean);
                        const invalidPins = parsedPins.filter((p) => !isValidPostalCode(p));
                        return (
                          <div key={zone.id} className="settings-subblock">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <strong>{zone.name || 'Unnamed Zone'}</strong>
                                <span className="badge badge-info">{parsedPins.length} PIN(s)</span>
                                {invalidPins.length > 0 ? (
                                  <span className="badge badge-danger">
                                    Invalid: {invalidPins.join(', ')}
                                  </span>
                                ) : null}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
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
                            <div className="order-meta-grid">
                              <SettingsField label="Zone Name" required>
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
                              </SettingsField>
                              <SettingsField label="PIN Codes (comma separated)" required>
                                <input
                                  type="text"
                                  className="input"
                                  placeholder="400001, 400002"
                                  value={rawPinText}
                                  onChange={(e) => {
                                    setZonePinDrafts((prev) => ({
                                      ...prev,
                                      [zone.id]: e.target.value,
                                    }));
                                    setDirty(true);
                                  }}
                                />
                              </SettingsField>
                              <SettingsField label="Zone Delivery Fee (Optional INR)">
                                <AdornedInput
                                  prefix="₹"
                                  type="text"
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
                              </SettingsField>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* 5. Tax & Packaging */}
                <section className="card settings-section-card" aria-label="Tax and Packaging">
                  <SettingsSectionHead icon={<Receipt size={18} />} title="5. Tax & Packaging" />
                  <div className="order-meta-grid">
                    <SettingsField label="GST Percentage (%)">
                      <AdornedInput
                        suffix="%"
                        type="text"
                        value={gstPercent}
                        onChange={(e) => {
                          setGstPercent(e.target.value);
                          setDirty(true);
                        }}
                      />
                    </SettingsField>
                    <SettingsField label="Packaging Charge (INR)">
                      <AdornedInput
                        prefix="₹"
                        type="text"
                        value={packagingFeeInr}
                        onChange={(e) => {
                          setPackagingFeeInr(e.target.value);
                          setDirty(true);
                        }}
                      />
                    </SettingsField>
                  </div>
                  <SettingToggle
                    label="Menu prices already include GST (Tax-inclusive)"
                    checked={form.tax_inclusive}
                    onChange={(checked) => updateField('tax_inclusive', checked)}
                  />
                  <TaxBillPreview
                    gstPercentText={gstPercent}
                    packagingInrText={packagingFeeInr}
                    deliveryInrText={deliveryFeeInr}
                    taxInclusive={form.tax_inclusive}
                  />
                </section>

                {/* 6. Payment Settings */}
                <section className="card settings-section-card" aria-label="Payment Settings">
                  <SettingsSectionHead icon={<CreditCard size={18} />} title="6. Payment Settings" />
                  <div className="order-meta-grid">
                    <div className="settings-subblock">
                      <SettingToggle
                        label="Enable Cash on Delivery (COD)"
                        checked={form.cod_enabled}
                        onChange={(checked) => updateField('cod_enabled', checked)}
                      />
                      <SettingsField label="Maximum COD Order Limit (Optional INR)">
                        <AdornedInput
                          prefix="₹"
                          type="text"
                          placeholder="e.g. 2000"
                          value={codMaxInr}
                          onChange={(e) => {
                            setCodMaxInr(e.target.value);
                            setDirty(true);
                          }}
                        />
                      </SettingsField>
                    </div>
                    <div className="settings-subblock" style={{ justifyContent: 'center', background: 'var(--surface-muted)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 14 }}>Razorpay Online Payments</strong>
                        <span className="badge badge-info">Coming Soon</span>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Sticky Save Bar in All Settings mode */}
                <div className="settings-sticky-bar">
                  <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                    {dirty ? 'You have unsaved changes.' : 'All changes saved.'}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {dirty ? (
                      <button
                        type="button"
                        className="btn btn-outline"
                        disabled={saving}
                        onClick={() => void loadSettings()}>
                        <RotateCcw size={15} />
                        <span>Discard</span>
                      </button>
                    ) : null}
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={saving}
                      style={{ padding: '10px 20px' }}>
                      <Save size={16} />
                      <span>{saving ? 'Saving Settings...' : 'Save Changes'}</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </form>
        )}
      </AdminShell>
    </AdminGuard>
  );
}
