import {
  calculateCartItemLineTotalPaise,
  formatPaise,
  getEffectiveProductPricePaise,
  getVariantUnitPricePaise,
} from '@/lib/money';

describe('money helpers (integer paise)', () => {
  it('formats whole rupee paise cleanly', () => {
    expect(formatPaise(24900)).toBe('₹249');
    expect(formatPaise(0)).toBe('₹0');
  });

  it('formats fractional paise to 2 decimal places', () => {
    expect(formatPaise(24950)).toBe('₹249.50');
  });

  it('prefers offer_price_paise over price_paise', () => {
    expect(getEffectiveProductPricePaise({ price_paise: 28000, offer_price_paise: 24900 })).toBe(
      24900,
    );
    expect(getEffectiveProductPricePaise({ price_paise: 28000, offer_price_paise: null })).toBe(
      28000,
    );
  });

  it('computes variant unit price using override or delta', () => {
    const product = { price_paise: 28000, offer_price_paise: 24900 };
    expect(
      getVariantUnitPricePaise(product, { price_paise: 32900, price_delta_paise: 0 }),
    ).toBe(32900);
    expect(
      getVariantUnitPricePaise(product, { price_paise: null, price_delta_paise: 5000 }),
    ).toBe(29900);
  });

  it('computes line total accurately', () => {
    expect(calculateCartItemLineTotalPaise(24900, 2500, 2)).toBe(54800);
  });
});
