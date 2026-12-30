/* eslint-disable @next/next/no-img-element */
'use client';

import {
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardList,
  Copy,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Truck,
  Upload,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import React from 'react';

import {
  AdornedInput,
  SettingToggle,
  SettingsField,
  TaxBillPreview,
} from './SettingsFormPrimitives';
import type { GuidedStepNumber } from './settingsHelpers';

import {
  WEEKDAY_KEYS,
  WEEKDAY_LABELS,
  isValidPostalCode,
  type AdminRestaurantSettings,
} from '@/lib/settingsValidation';

const GUIDED_STEPS: Array<{ num: GuidedStepNumber; title: string }> = [
  { num: 1, title: 'Hotel Info' },
  { num: 2, title: 'Shop Timings' },
  { num: 3, title: 'Delivery & PINs' },
  { num: 4, title: 'Tax & Payment' },
];

export function GuidedSetupWizard({
  form,
  step,
  onStepChange,
  stepDoneMap,
  updateField,
  logoPreview,
  onLogoFileChange,
  mapsLinkInput,
  onMapsLinkChange,
  mapsLinkNotice,
  minOrderInr,
  setMinOrderInr,
  deliveryFeeInr,
  setDeliveryFeeInr,
  freeDeliveryInr,
  setFreeDeliveryInr,
  packagingFeeInr,
  setPackagingFeeInr,
  codMaxInr,
  setCodMaxInr,
  gstPercent,
  setGstPercent,
  markDirty,
  dirty,
  saving,
  onDiscard,
  zonePinDrafts,
  setZonePinDrafts,
  zoneFeeDrafts,
  setZoneFeeDrafts,
  onAddZone,
  onApplyPresetHours,
  onCopyMondayHours,
  newHolidayDate,
  setNewHolidayDate,
  newHolidayLabel,
  setNewHolidayLabel,
  newHolidayClosed,
  setNewHolidayClosed,
  newHolidayOpen,
  setNewHolidayOpen,
  newHolidayClose,
  setNewHolidayClose,
  onAddHoliday,
  allChecksReady,
}: {
  form: AdminRestaurantSettings;
  step: GuidedStepNumber;
  onStepChange: (step: GuidedStepNumber) => void;
  stepDoneMap: Record<GuidedStepNumber, boolean>;
  updateField: <K extends keyof AdminRestaurantSettings>(
    key: K,
    value: AdminRestaurantSettings[K],
  ) => void;
  logoPreview: string | null;
  onLogoFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  mapsLinkInput: string;
  onMapsLinkChange: (value: string) => void;
  mapsLinkNotice: string | null;
  minOrderInr: string;
  setMinOrderInr: (val: string) => void;
  deliveryFeeInr: string;
  setDeliveryFeeInr: (val: string) => void;
  freeDeliveryInr: string;
  setFreeDeliveryInr: (val: string) => void;
  packagingFeeInr: string;
  setPackagingFeeInr: (val: string) => void;
  codMaxInr: string;
  setCodMaxInr: (val: string) => void;
  gstPercent: string;
  setGstPercent: (val: string) => void;
  markDirty: () => void;
  dirty: boolean;
  saving: boolean;
  onDiscard: () => void;
  zonePinDrafts: Record<string, string>;
  setZonePinDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  zoneFeeDrafts: Record<string, string>;
  setZoneFeeDrafts: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  onAddZone: () => void;
  onApplyPresetHours: (open: string, close: string) => void;
  onCopyMondayHours: (targets: readonly (typeof WEEKDAY_KEYS)[number][]) => void;
  newHolidayDate: string;
  setNewHolidayDate: (val: string) => void;
  newHolidayLabel: string;
  setNewHolidayLabel: (val: string) => void;
  newHolidayClosed: boolean;
  setNewHolidayClosed: (val: boolean) => void;
  newHolidayOpen: string;
  setNewHolidayOpen: (val: string) => void;
  newHolidayClose: string;
  setNewHolidayClose: (val: string) => void;
  onAddHoliday: () => void;
  allChecksReady: boolean;
}) {
  const openModeValue: 'schedule' | 'force_open' | 'force_closed' =
    form.is_open_override === true
      ? 'force_open'
      : form.is_open_override === false
        ? 'force_closed'
        : 'schedule';

  const parsedGstNum = Number(gstPercent.trim() || '0');
  const isNoGst = Number.isFinite(parsedGstNum) && parsedGstNum === 0;
  const isFiveGstInclusive =
    Number.isFinite(parsedGstNum) && parsedGstNum === 5 && form.tax_inclusive;
  const isFiveGstExclusive =
    Number.isFinite(parsedGstNum) && parsedGstNum === 5 && !form.tax_inclusive;

  return (
    <section className="card settings-section-card" aria-label="Guided Store Setup">
      <div className="settings-stepper" role="tablist" aria-label="Guided Setup Steps">
        {GUIDED_STEPS.map((item) => {
          const isCurrent = step === item.num;
          const isComplete = stepDoneMap[item.num] && !isCurrent;
          return (
            <button
              key={item.num}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              className={`settings-step-btn ${isCurrent ? 'active' : ''}`}
              onClick={() => onStepChange(item.num)}>
              <span
                className="settings-step-num"
                style={
                  isComplete
                    ? { background: 'var(--success-soft)', color: 'var(--success)' }
                    : undefined
                }
                aria-hidden="true">
                {isComplete ? <Check size={14} /> : item.num}
              </span>
              <strong style={{ fontSize: 13, color: 'var(--text)' }}>{item.title}</strong>
            </button>
          );
        })}
      </div>

      {/* STEP 1 */}
      {step === 1 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="settings-section-title">Step 1: Your Hotel Details</h2>

          <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
            <div
              style={{
                width: 60,
                height: 60,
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
                  alt="Hotel logo preview"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                'No Logo'
              )}
            </div>
            <label className="btn btn-outline" style={{ cursor: 'pointer' }}>
              <Upload size={14} />
              <span>{logoPreview ? 'Change Logo' : 'Upload Logo'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-label="Restaurant Logo File"
                onChange={onLogoFileChange}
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
                placeholder="e.g. Anna Nagar"
                value={form.branch_name}
                onChange={(e) => updateField('branch_name', e.target.value)}
              />
            </SettingsField>
            <SettingsField label="Contact Phone">
              <input
                type="text"
                className="input"
                placeholder="+91 98765 43210"
                value={form.support_phone ?? ''}
                onChange={(e) => updateField('support_phone', e.target.value || null)}
              />
            </SettingsField>
          </div>

          <div className="order-meta-grid">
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
                value={form.city}
                onChange={(e) => updateField('city', e.target.value)}
              />
            </SettingsField>
            <SettingsField label="State" required>
              <input
                type="text"
                className="input"
                value={form.state}
                onChange={(e) => updateField('state', e.target.value)}
              />
            </SettingsField>
            <SettingsField label="Postal Code (PIN)" required>
              <input
                type="text"
                className="input"
                placeholder="600001"
                value={form.postal_code}
                onChange={(e) => updateField('postal_code', e.target.value)}
              />
            </SettingsField>
          </div>

          <SettingsField label="Paste Google Maps Link (Optional)">
            <input
              type="url"
              className="input"
              placeholder="https://www.google.com/maps/@13.0827,80.2707,17z"
              value={mapsLinkInput}
              onChange={(e) => onMapsLinkChange(e.target.value)}
            />
          </SettingsField>
          {mapsLinkNotice ? <div className="settings-callout">{mapsLinkNotice}</div> : null}

          <details className="settings-details-box">
            <summary className="settings-details-summary">More Options (Optional)</summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
              <div className="order-meta-grid">
                <SettingsField label="Description / Tagline">
                  <input
                    type="text"
                    className="input"
                    value={form.tagline ?? ''}
                    onChange={(e) => updateField('tagline', e.target.value || null)}
                  />
                </SettingsField>
                <SettingsField label="WhatsApp Support">
                  <input
                    type="text"
                    className="input"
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
                <SettingsField label="GST Number (Optional)">
                  <input
                    type="text"
                    className="input"
                    value={form.gst_number ?? ''}
                    onChange={(e) =>
                      updateField('gst_number', e.target.value.toUpperCase() || null)
                    }
                  />
                </SettingsField>
                <SettingsField label="Privacy Policy URL">
                  <input
                    type="url"
                    className="input"
                    value={form.privacy_policy_url ?? ''}
                    onChange={(e) => updateField('privacy_policy_url', e.target.value || null)}
                  />
                </SettingsField>
                <SettingsField label="Terms & Conditions URL">
                  <input
                    type="url"
                    className="input"
                    value={form.terms_url ?? ''}
                    onChange={(e) => updateField('terms_url', e.target.value || null)}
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
              <SettingsField label="Refund & Cancellation Policy">
                <textarea
                  rows={2}
                  className="input"
                  value={form.refund_policy_text ?? ''}
                  onChange={(e) => updateField('refund_policy_text', e.target.value || null)}
                />
              </SettingsField>
              <SettingToggle
                label="Restaurant Active"
                checked={form.is_active}
                onChange={(checked) => updateField('is_active', checked)}
              />
            </div>
          </details>
        </div>
      ) : null}

      {/* STEP 2 */}
      {step === 2 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="settings-section-title">Step 2: Shop Open &amp; Close Timings</h2>

          <SettingToggle
            label="Accepting Online Orders"
            checked={form.accepting_orders}
            onChange={(checked) => updateField('accepting_orders', checked)}
            badgeText={form.accepting_orders ? 'On' : 'Paused'}
            badgeVariant={form.accepting_orders ? 'success' : 'warning'}
          />

          <div className="settings-choice-grid">
            <button
              type="button"
              className={`settings-choice-card ${openModeValue === 'schedule' ? 'active' : ''}`}
              onClick={() => updateField('is_open_override', null)}>
              <strong style={{ fontSize: 14 }}>Auto (Follow Timings)</strong>
            </button>
            <button
              type="button"
              className={`settings-choice-card ${openModeValue === 'force_open' ? 'active' : ''}`}
              onClick={() => updateField('is_open_override', true)}>
              <strong style={{ fontSize: 14 }}>Open Right Now</strong>
            </button>
            <button
              type="button"
              className={`settings-choice-card ${openModeValue === 'force_closed' ? 'active' : ''}`}
              onClick={() => updateField('is_open_override', false)}>
              <strong style={{ fontSize: 14 }}>Close Temporarily</strong>
            </button>
          </div>

          <div className="settings-subblock">
            <div className="settings-hours-toolbar">
              <h3 className="settings-subblock-title">Daily Timings</h3>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }}
                  onClick={() => onApplyPresetHours('11:00', '23:00')}>
                  All Days 11 AM – 11 PM
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }}
                  onClick={() => onApplyPresetHours('08:00', '22:00')}>
                  All Days 8 AM – 10 PM
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }}
                  onClick={() =>
                    onCopyMondayHours(['tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
                  }>
                  <Copy size={12} />
                  <span>Copy Mon to All</span>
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
                      <label
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}>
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
          </div>

          <details className="settings-details-box">
            <summary className="settings-details-summary">
              Holidays ({form.holiday_closures.length}) — Optional
            </summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
              {form.holiday_closures.map((h) => (
                <div
                  key={h.date}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '6px 10px',
                    borderRadius: 8,
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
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
              <div className="order-meta-grid" style={{ alignItems: 'end' }}>
                <SettingsField label="Date">
                  <input
                    type="date"
                    className="input"
                    value={newHolidayDate}
                    onChange={(e) => setNewHolidayDate(e.target.value)}
                  />
                </SettingsField>
                <SettingsField label="Event Name">
                  <input
                    type="text"
                    className="input"
                    placeholder="e.g. Diwali"
                    value={newHolidayLabel}
                    onChange={(e) => setNewHolidayLabel(e.target.value)}
                  />
                </SettingsField>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={newHolidayClosed}
                      onChange={(e) => setNewHolidayClosed(e.target.checked)}
                    />
                    Closed
                  </label>
                  {!newHolidayClosed ? (
                    <div className="hours-times">
                      <input
                        type="time"
                        className="input"
                        value={newHolidayOpen}
                        onChange={(e) => setNewHolidayOpen(e.target.value)}
                      />
                      <span>to</span>
                      <input
                        type="time"
                        className="input"
                        value={newHolidayClose}
                        onChange={(e) => setNewHolidayClose(e.target.value)}
                      />
                    </div>
                  ) : null}
                </div>
                <button type="button" className="btn btn-outline" onClick={onAddHoliday}>
                  <Plus size={14} />
                  <span>Add Date</span>
                </button>
              </div>
            </div>
          </details>
        </div>
      ) : null}

      {/* STEP 3 */}
      {step === 3 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="settings-section-title">Step 3: Delivery &amp; Area PIN Codes</h2>

          <SettingToggle
            label="Delivery Enabled"
            checked={form.delivery_enabled}
            onChange={(checked) => updateField('delivery_enabled', checked)}
            badgeText={form.delivery_enabled ? 'On' : 'Off'}
            badgeVariant={form.delivery_enabled ? 'success' : 'danger'}
          />

          <div className="order-meta-grid">
            <SettingsField label="Delivery Fee (INR)">
              <AdornedInput
                prefix="₹"
                type="text"
                value={deliveryFeeInr}
                onChange={(e) => {
                  setDeliveryFeeInr(e.target.value);
                  markDirty();
                }}
              />
            </SettingsField>
            <SettingsField label="Free Delivery Above (INR)">
              <AdornedInput
                prefix="₹"
                type="text"
                placeholder="Optional"
                value={freeDeliveryInr}
                onChange={(e) => {
                  setFreeDeliveryInr(e.target.value);
                  markDirty();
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
                  markDirty();
                }}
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

          <div className="settings-subblock">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <h3 className="settings-subblock-title">Delivery PIN Codes</h3>
              <button type="button" className="btn btn-outline" onClick={onAddZone}>
                <Plus size={14} />
                <span>Add PIN Area</span>
              </button>
            </div>

            {form.delivery_zones.length === 0 ? (
              <div className="settings-callout settings-callout-muted">
                Fallback PINs: <strong>{form.serviceable_postal_codes.join(', ') || 'None'}</strong>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {form.delivery_zones.map((zone) => {
                  const pinText = zonePinDrafts[zone.id] ?? zone.postal_codes.join(', ');
                  const pins = pinText
                    .split(/[,\s]+/)
                    .map((p) => p.trim())
                    .filter(Boolean);
                  const invalidPins = pins.filter((p) => !isValidPostalCode(p));
                  return (
                    <div
                      key={zone.id}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        border: '1px solid var(--border)',
                        background: 'var(--surface)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <strong>{zone.name || 'Delivery Area'}</strong>
                          <span className="badge badge-info">{pins.length} PIN</span>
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
                            Active
                          </label>
                          <button
                            type="button"
                            className="btn btn-danger"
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
                        <SettingsField label="Area Name">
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
                        <SettingsField label="PIN Codes (comma separated)">
                          <input
                            type="text"
                            className="input"
                            placeholder="600001, 600002"
                            value={pinText}
                            onChange={(e) => {
                              setZonePinDrafts((prev) => ({
                                ...prev,
                                [zone.id]: e.target.value,
                              }));
                              markDirty();
                            }}
                          />
                        </SettingsField>
                        <SettingsField label="Area Fee (Optional ₹)">
                          <AdornedInput
                            prefix="₹"
                            type="text"
                            placeholder={`Default ₹${deliveryFeeInr || '0'}`}
                            value={zoneFeeDrafts[zone.id] ?? ''}
                            onChange={(e) => {
                              setZoneFeeDrafts((prev) => ({
                                ...prev,
                                [zone.id]: e.target.value,
                              }));
                              markDirty();
                            }}
                          />
                        </SettingsField>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <details className="settings-details-box">
            <summary className="settings-details-summary">Distance &amp; Prep Time (Optional)</summary>
            <div className="order-meta-grid" style={{ marginTop: 12 }}>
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
            </div>
          </details>
        </div>
      ) : null}

      {/* STEP 4 */}
      {step === 4 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 className="settings-section-title">Step 4: GST Bill &amp; Cash on Delivery</h2>

          <div className="settings-choice-grid">
            <button
              type="button"
              className={`settings-choice-card ${isNoGst ? 'active' : ''}`}
              onClick={() => {
                setGstPercent('0');
                updateField('tax_inclusive', false);
              }}>
              <strong style={{ fontSize: 14 }}>No GST (0%)</strong>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>₹100 → ₹100</span>
            </button>
            <button
              type="button"
              className={`settings-choice-card ${isFiveGstInclusive ? 'active' : ''}`}
              onClick={() => {
                setGstPercent('5');
                updateField('tax_inclusive', true);
              }}>
              <strong style={{ fontSize: 14 }}>5% GST Inside Price</strong>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                ₹100 → ₹100 (incl.)
              </span>
            </button>
            <button
              type="button"
              className={`settings-choice-card ${isFiveGstExclusive ? 'active' : ''}`}
              onClick={() => {
                setGstPercent('5');
                updateField('tax_inclusive', false);
              }}>
              <strong style={{ fontSize: 14 }}>5% GST Extra on Bill</strong>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>₹100 → ₹105</span>
            </button>
          </div>

          <div className="order-meta-grid">
            <SettingsField label="GST Percentage (%)">
              <AdornedInput
                suffix="%"
                type="text"
                value={gstPercent}
                onChange={(e) => {
                  setGstPercent(e.target.value);
                  markDirty();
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
                  markDirty();
                }}
              />
            </SettingsField>
          </div>

          <TaxBillPreview
            gstPercentText={gstPercent}
            packagingInrText={packagingFeeInr}
            deliveryInrText={deliveryFeeInr}
            taxInclusive={form.tax_inclusive}
          />

          <SettingToggle
            label="Enable Cash on Delivery (COD)"
            checked={form.cod_enabled}
            onChange={(checked) => updateField('cod_enabled', checked)}
            badgeText={form.cod_enabled ? 'On' : 'Off'}
            badgeVariant={form.cod_enabled ? 'success' : 'danger'}
          />

          <div className="order-meta-grid">
            <SettingsField label="Maximum COD Order Limit (Optional INR)">
              <AdornedInput
                prefix="₹"
                type="text"
                placeholder="No limit"
                value={codMaxInr}
                onChange={(e) => {
                  setCodMaxInr(e.target.value);
                  markDirty();
                }}
              />
            </SettingsField>
            <div
              className="settings-subblock"
              style={{ justifyContent: 'center', background: 'var(--surface-muted)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 14 }}>Razorpay</strong>
                <span className="badge badge-info">Coming Soon</span>
              </div>
            </div>
          </div>

          {allChecksReady && !dirty ? (
            <div className="settings-next-links">
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--success)' }}>
                Ready! Next:
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <Link href="/menu" className="btn btn-outline" style={{ minHeight: 34, fontSize: 12 }}>
                  <UtensilsCrossed size={14} />
                  <span>Menu</span>
                </Link>
                <Link href="/deliveries" className="btn btn-outline" style={{ minHeight: 34, fontSize: 12 }}>
                  <Truck size={14} />
                  <span>Delivery</span>
                </Link>
                <Link href="/orders" className="btn btn-outline" style={{ minHeight: 34, fontSize: 12 }}>
                  <ClipboardList size={14} />
                  <span>Orders</span>
                </Link>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="settings-guided-footer">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {step > 1 ? (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => onStepChange((step - 1) as GuidedStepNumber)}>
              <ArrowLeft size={15} />
              <span>Previous</span>
            </button>
          ) : null}
          {dirty ? (
            <button
              type="button"
              className="btn btn-outline"
              disabled={saving}
              onClick={onDiscard}>
              <RotateCcw size={15} />
              <span>Discard</span>
            </button>
          ) : null}
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {dirty && step < 4 ? (
            <button type="submit" className="btn btn-outline" disabled={saving}>
              <Save size={15} />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          ) : null}
          {step < 4 ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onStepChange((step + 1) as GuidedStepNumber)}>
              <span>Next Step</span>
              <ArrowRight size={15} />
            </button>
          ) : (
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save size={15} />
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
