'use client';

import React from 'react';

export function SettingsSectionHead({
  icon,
  title,
  description,
  rightSlot,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  rightSlot?: React.ReactNode;
}) {
  return (
    <div className="settings-section-head">
      <div className="settings-section-title-wrap">
        <div className="settings-section-icon" aria-hidden="true">
          {icon}
        </div>
        <div>
          <h2 className="settings-section-title">{title}</h2>
          {description ? <p className="settings-section-desc">{description}</p> : null}
        </div>
      </div>
      {rightSlot ? <div>{rightSlot}</div> : null}
    </div>
  );
}

export function SettingToggle({
  label,
  description,
  checked,
  onChange,
  badgeText,
  badgeVariant = 'success',
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  badgeText?: string;
  badgeVariant?: 'success' | 'warning' | 'danger' | 'info';
}) {
  return (
    <label className="settings-toggle-card">
      <span className="settings-toggle-copy">
        <span className="settings-toggle-title">
          <span>{label}</span>
          {badgeText ? <span className={`badge badge-${badgeVariant}`}>{badgeText}</span> : null}
        </span>
        {description ? <span className="settings-toggle-desc">{description}</span> : null}
      </span>
      <span className="toggle-switch">
        <input
          type="checkbox"
          className="toggle-switch-input"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="toggle-switch-track" aria-hidden="true">
          <span className="toggle-switch-thumb" />
        </span>
      </span>
    </label>
  );
}

export function SettingsField({
  label,
  required,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  const autoId = React.useId();
  const fieldId = htmlFor ?? autoId;
  const control =
    React.isValidElement<{ id?: string }>(children) && !children.props.id
      ? React.cloneElement(children, { id: fieldId })
      : children;

  return (
    <div className="settings-field">
      <div className="settings-field-label-row">
        <label htmlFor={fieldId} className="settings-field-label">
          {label}
        </label>
        {required ? (
          <span className="settings-required-star" aria-hidden="true">
            *
          </span>
        ) : null}
      </div>
      {control}
      {hint ? <span className="settings-field-hint">{hint}</span> : null}
    </div>
  );
}

export function AdornedInput({
  prefix,
  suffix,
  ...inputProps
}: React.InputHTMLAttributes<HTMLInputElement> & {
  prefix?: string;
  suffix?: string;
}) {
  return (
    <div className="input-adorned">
      {prefix ? <span className="input-adornment">{prefix}</span> : null}
      <input {...inputProps} className={`input ${inputProps.className ?? ''}`.trim()} />
      {suffix ? (
        <span className="input-adornment input-adornment-suffix">{suffix}</span>
      ) : null}
    </div>
  );
}

export function TaxBillPreview({
  gstPercentText,
  packagingInrText,
  deliveryInrText,
  taxInclusive,
}: {
  gstPercentText: string;
  packagingInrText: string;
  deliveryInrText: string;
  taxInclusive: boolean;
}) {
  const sampleFood = 200;
  const gstPct = Number(gstPercentText);
  const safeGst = Number.isFinite(gstPct) && gstPct >= 0 ? gstPct : 0;
  const pkg = Number(packagingInrText);
  const safePkg = Number.isFinite(pkg) && pkg >= 0 ? pkg : 0;
  const del = Number(deliveryInrText);
  const safeDel = Number.isFinite(del) && del >= 0 ? del : 0;

  const gstAmount = taxInclusive
    ? sampleFood - sampleFood / (1 + safeGst / 100)
    : (sampleFood * safeGst) / 100;
  const total = taxInclusive
    ? sampleFood + safePkg + safeDel
    : sampleFood + gstAmount + safePkg + safeDel;

  return (
    <div
      className="settings-callout settings-callout-muted"
      aria-label="Sample Customer Bill Preview"
      style={{ padding: '10px 14px' }}>
      <strong>₹{sampleFood} bill example:</strong> Total{' '}
      <strong>₹{total.toFixed(2)}</strong>{' '}
      <span>
        (GST ₹{gstAmount.toFixed(2)} {taxInclusive ? 'incl.' : 'extra'}, Pkg ₹{safePkg.toFixed(0)},
        Delivery ₹{safeDel.toFixed(0)})
      </span>
    </div>
  );
}
