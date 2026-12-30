'use client';

import { RefreshCw, Search } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { AdminGuard } from '@/components/AdminGuard';
import { AdminShell } from '@/components/AdminShell';
import { useAdminAuth } from '@/features/auth/AdminAuthContext';
import { formatPaise } from '@/lib/money';
import {
  fetchKitchenStock,
  toggleKitchenDishStock,
  type KitchenStockCategory,
  type KitchenStockProduct,
} from '@/services/catalogService';

export default function KitchenStockPage() {
  const { staffProfile } = useAdminAuth();
  const [categories, setCategories] = useState<KitchenStockCategory[]>([]);
  const [products, setProducts] = useState<KitchenStockProduct[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [onlySoldOut, setOnlySoldOut] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadStock = useCallback(async () => {
    setError(null);
    try {
      const res = await fetchKitchenStock();
      setCategories(res.categories);
      setProducts(res.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load kitchen stock.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!staffProfile) return;
    void loadStock();
  }, [loadStock, staffProfile]);

  const categoryNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) {
      map.set(cat.id, cat.name);
    }
    return map;
  }, [categories]);

  const soldOutCount = useMemo(
    () => products.filter((p) => !p.is_available).length,
    [products],
  );
  const inStockCount = products.length - soldOutCount;

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (onlySoldOut && p.is_available) return false;
      if (!q) return true;
      const cat = categoryNames.get(p.category_id)?.toLowerCase() ?? '';
      return p.name.toLowerCase().includes(q) || cat.includes(q);
    });
  }, [categoryNames, onlySoldOut, products, searchQuery]);

  const handleToggle = async (product: KitchenStockProduct) => {
    setBusyId(product.id);
    setError(null);
    try {
      const updated = await toggleKitchenDishStock(product.id, !product.is_available);
      setProducts((prev) => prev.map((item) => (item.id === product.id ? updated : item)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update dish stock.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminGuard>
      <AdminShell>
        <div className="page-header">
          <div>
            <h1 className="page-title">Kitchen Stock (Sold Out Board)</h1>
            <p className="page-subtitle">
              1-tap mark dishes In Stock or Sold Out. Updates the Customer App immediately.
            </p>
          </div>
          <div className="page-header-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setLoading(true);
                void loadStock();
              }}>
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <section className="kpi-grid" aria-label="Stock Counts">
          <div className="card kpi-card">
            <span className="kpi-label">In Stock</span>
            <span className="kpi-value" style={{ color: 'var(--success)' }}>
              {inStockCount}
            </span>
          </div>
          <div className="card kpi-card">
            <span className="kpi-label">Sold Out</span>
            <span className="kpi-value" style={{ color: soldOutCount > 0 ? 'var(--danger)' : 'var(--text)' }}>
              {soldOutCount}
            </span>
          </div>
        </section>

        <div className="card filters-bar" style={{ justifyContent: 'space-between' }}>
          <div className="filter-search-wrap">
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="search"
              className="input"
              style={{ width: '100%', paddingLeft: 32 }}
              placeholder="Search dish or category..."
              aria-label="Search dishes"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <button
            type="button"
            className={`btn ${onlySoldOut ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => setOnlySoldOut((prev) => !prev)}>
            Sold Out Only ({soldOutCount})
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            className="card"
            style={{
              background: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--danger)',
            }}>
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="card">Loading kitchen stock...</div>
        ) : visibleProducts.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 28, color: 'var(--text-secondary)' }}>
            No dishes match your filter.
          </div>
        ) : (
          <div className="orders-grid">
            {visibleProducts.map((product) => {
              const isBusy = busyId === product.id;
              return (
                <div key={product.id} className="card catalog-card-row">
                  <div className="catalog-card-info" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 15 }}>{product.name}</strong>
                      <span className={`badge ${product.is_available ? 'badge-success' : 'badge-danger'}`}>
                        {product.is_available ? 'In Stock' : 'Sold Out'}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {categoryNames.get(product.category_id) ?? 'Menu'} •{' '}
                      {formatPaise(product.price_paise)}
                    </div>
                  </div>
                  <div className="catalog-card-actions">
                    <button
                      type="button"
                      disabled={isBusy}
                      className={`btn ${product.is_available ? 'btn-danger' : 'btn-primary'}`}
                      onClick={() => void handleToggle(product)}>
                      {isBusy
                        ? 'Saving...'
                        : product.is_available
                          ? 'Mark Sold Out'
                          : 'Mark In Stock'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </AdminShell>
    </AdminGuard>
  );
}
