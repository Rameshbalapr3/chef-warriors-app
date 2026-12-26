export function formatPaise(amountPaise: number, currency = 'INR'): string {
  const safe = Number.isFinite(amountPaise) ? Math.trunc(amountPaise) : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const whole = Math.trunc(abs / 100);
  const fraction = abs % 100;
  const symbol = currency === 'INR' ? '₹' : `${currency} `;
  const formattedWhole = whole.toLocaleString('en-IN');
  const suffix = fraction === 0 ? '' : `.${String(fraction).padStart(2, '0')}`;
  return `${negative ? '-' : ''}${symbol}${formattedWhole}${suffix}`;
}
