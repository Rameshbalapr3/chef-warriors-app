/* eslint-disable @next/next/no-img-element */
'use client';

import {
  ArrowDown,
  ArrowUp,
  Copy,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { AdminGuard } from '@/components/AdminGuard';
import { AdminShell } from '@/components/AdminShell';
import { AddonsModal } from '@/components/menu/AddonsModal';
import { CategoryFormModal } from '@/components/menu/CategoryFormModal';
import { ProductFormModal } from '@/components/menu/ProductFormModal';
import { VariantsModal } from '@/components/menu/VariantsModal';
import { useAdminAuth } from '@/features/auth/AdminAuthContext';
import type { DietaryLabel } from '@/lib/catalogValidation';
import { formatPaise } from '@/lib/money';
import {
  deleteAdminCategory,
  deleteAdminProduct,
  fetchAdminCatalog,
  updateAdminCategory,
  updateAdminProduct,
} from '@/services/catalogService';
import type { AdminCategory, AdminProduct } from '@/types/catalog';

type MenuTab = 'products' | 'categories';
type AvailabilityFilter = 'all' | 'available' | 'unavailable' | 'inactive';
type DietaryFilter = 'all' | DietaryLabel;
type SortOption = 'sort_order' | 'name_asc' | 'name_desc' | 'price_asc' | 'price_desc';

const PRODUCTS_PAGE_SIZE = 12;

function getDietaryBadgeClass(label: DietaryLabel): string {
  if (label === 'non_veg') return 'badge-danger';
  if (label === 'egg') return 'badge-warning';
  return 'badge-success';
}

export default function MenuManagementPage() {
  const { staffProfile } = useAdminAuth();
  const [activeTab, setActiveTab] = useState<MenuTab>('products');
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<AvailabilityFilter>('all');
  const [dietaryFilter, setDietaryFilter] = useState<DietaryFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('sort_order');
  const [visibleCount, setVisibleCount] = useState(PRODUCTS_PAGE_SIZE);

  // Bulk selection & safe delete confirmation
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Modals
  const [productModal, setProductModal] = useState<{
    open: boolean;
    product: AdminProduct | null;
    cloneFrom?: AdminProduct | null;
  }>({
    open: false,
    product: null,
    cloneFrom: null,
  });
  const [categoryModal, setCategoryModal] = useState<{
    open: boolean;
    category: AdminCategory | null;
  }>({ open: false, category: null });
  const [variantsProduct, setVariantsProduct] = useState<AdminProduct | null>(null);
  const [addonsProduct, setAddonsProduct] = useState<AdminProduct | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    setError(null);
    try {
      const data = await fetchAdminCatalog();
      setCategories(data.categories);
      setProducts(data.products);
      setSelectedIds([]);
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load menu catalog.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (staffProfile?.role !== 'admin') return;
    void loadCatalog();
  }, [loadCatalog, staffProfile?.role]);

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, c.name);
    }
    return map;
  }, [categories]);

  const productCountByCategory = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      counts.set(p.category_id, (counts.get(p.category_id) ?? 0) + 1);
    }
    return counts;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (categoryFilter !== 'all' && p.category_id !== categoryFilter) return false;
      if (availabilityFilter === 'available' && (!p.is_available || !p.is_active)) return false;
      if (availabilityFilter === 'unavailable' && p.is_available) return false;
      if (availabilityFilter === 'inactive' && p.is_active) return false;
      if (dietaryFilter !== 'all' && p.dietary_label !== dietaryFilter) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'name_asc':
          return a.name.localeCompare(b.name);
        case 'name_desc':
          return b.name.localeCompare(a.name);
        case 'price_asc':
          return (a.offer_price_paise ?? a.price_paise) - (b.offer_price_paise ?? b.price_paise);
        case 'price_desc':
          return (b.offer_price_paise ?? b.price_paise) - (a.offer_price_paise ?? a.price_paise);
        default:
          return a.sort_order - b.sort_order;
      }
    });
  }, [products, searchQuery, categoryFilter, availabilityFilter, dietaryFilter, sortBy]);

  const visibleProducts = filteredProducts.slice(0, visibleCount);
  const hasMoreProducts = visibleProducts.length < filteredProducts.length;

  const handleQuickToggleAvailability = async (product: AdminProduct) => {
    setActionError(null);
    setBusyId(product.id);
    try {
      const updated = await updateAdminProduct(product.id, {
        is_available: !product.is_available,
      });
      setProducts((prev) => prev.map((p) => (p.id === product.id ? updated : p)));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update availability.');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkAvailability = async (isAvailable: boolean) => {
    if (selectedIds.length === 0) return;
    setActionError(null);
    setBulkBusy(true);
    try {
      const updatedItems = await Promise.all(
        selectedIds.map((id) => updateAdminProduct(id, { is_available: isAvailable })),
      );
      const byId = new Map(updatedItems.map((u) => [u.id, u]));
      setProducts((prev) => prev.map((p) => byId.get(p.id) ?? p));
      setSelectedIds([]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update selected items.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleDeleteProduct = async (product: AdminProduct) => {
    setActionError(null);
    setBusyId(product.id);
    try {
      await deleteAdminProduct(product.id);
      setProducts((prev) => prev.filter((p) => p.id !== product.id));
      setSelectedIds((prev) => prev.filter((id) => id !== product.id));
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete product.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleCategoryActive = async (category: AdminCategory) => {
    setActionError(null);
    setBusyId(category.id);
    try {
      const updated = await updateAdminCategory({
        id: category.id,
        is_active: !category.is_active,
      });
      setCategories((prev) => prev.map((c) => (c.id === category.id ? updated : c)));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update category.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMoveCategory = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= categories.length) return;
    const current = categories[index];
    const swapWith = categories[targetIndex];
    const currentOrder = current.sort_order === swapWith.sort_order ? index : current.sort_order;
    const swapOrder =
      current.sort_order === swapWith.sort_order ? targetIndex : swapWith.sort_order;

    setActionError(null);
    setBusyId(current.id);
    try {
      const [updatedCurrent, updatedSwap] = await Promise.all([
        updateAdminCategory({ id: current.id, sort_order: swapOrder }),
        updateAdminCategory({ id: swapWith.id, sort_order: currentOrder }),
      ]);
      setCategories((prev) =>
        prev
          .map((c) =>
            c.id === updatedCurrent.id
              ? updatedCurrent
              : c.id === updatedSwap.id
                ? updatedSwap
                : c,
          )
          .sort((a, b) => a.sort_order - b.sort_order),
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to reorder categories.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteCategory = async (category: AdminCategory) => {
    setActionError(null);
    setBusyId(category.id);
    try {
      await deleteAdminCategory(category.id);
      setCategories((prev) => prev.filter((c) => c.id !== category.id));
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to delete category.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AdminGuard allowedRoles={['admin']}>
      <AdminShell>
        <div className="page-header">
          <div>
            <h1 className="page-title">Menu Management</h1>
            <p className="page-subtitle">Manage categories, dishes, pricing, and availability.</p>
          </div>
          <div className="page-header-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setLoading(true);
                void loadCatalog();
              }}>
              <RefreshCw size={15} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setCategoryModal({ open: true, category: null })}>
              <Plus size={15} />
              <span>Add Category</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                if (categories.length === 0) {
                  setActionError('Create a category first before adding dishes.');
                  setCategoryModal({ open: true, category: null });
                  return;
                }
                setProductModal({ open: true, product: null, cloneFrom: null });
              }}>
              <Plus size={15} />
              <span>Add Product</span>
            </button>
          </div>
        </div>

        {/* Sub-tabs */}
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className={`btn ${activeTab === 'products' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => {
              setActiveTab('products');
              setConfirmDeleteId(null);
            }}>
            Products ({products.length})
          </button>
          <button
            type="button"
            className={`btn ${activeTab === 'categories' ? 'btn-primary' : 'btn-outline'}`}
            onClick={() => {
              setActiveTab('categories');
              setConfirmDeleteId(null);
            }}>
            Categories ({categories.length})
          </button>
        </div>

        {error || actionError ? (
          <div
            role="alert"
            className="card"
            style={{
              background: 'var(--danger-soft)',
              borderColor: 'var(--danger)',
              color: 'var(--danger)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}>
            <span>{error ?? actionError}</span>
            {error ? (
              <button type="button" className="btn btn-outline" onClick={() => void loadCatalog()}>
                Retry
              </button>
            ) : null}
          </div>
        ) : null}

        {loading ? (
          <div className="card">Loading menu catalog...</div>
        ) : activeTab === 'products' ? (
          <>
            <div className="card filters-bar">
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
                  placeholder="Search dishes..."
                  aria-label="Search products"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setVisibleCount(PRODUCTS_PAGE_SIZE);
                  }}
                />
              </div>

              <select
                className="select"
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setVisibleCount(PRODUCTS_PAGE_SIZE);
                }}>
                <option value="all">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>

              <select
                className="select"
                aria-label="Filter by availability"
                value={availabilityFilter}
                onChange={(e) =>
                  setAvailabilityFilter(e.target.value as AvailabilityFilter)
                }>
                <option value="all">All Availability</option>
                <option value="available">Available Now</option>
                <option value="unavailable">Unavailable</option>
                <option value="inactive">Archived / Inactive</option>
              </select>

              <select
                className="select"
                aria-label="Filter by dietary type"
                value={dietaryFilter}
                onChange={(e) => setDietaryFilter(e.target.value as DietaryFilter)}>
                <option value="all">All Dietary</option>
                <option value="veg">Veg</option>
                <option value="non_veg">Non-Veg</option>
                <option value="egg">Egg</option>
                <option value="vegan">Vegan</option>
              </select>

              <select
                className="select"
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}>
                <option value="sort_order">Menu Order</option>
                <option value="name_asc">Name (A–Z)</option>
                <option value="name_desc">Name (Z–A)</option>
                <option value="price_asc">Price (Low–High)</option>
                <option value="price_desc">Price (High–Low)</option>
              </select>
            </div>

            {selectedIds.length > 0 ? (
              <div
                className="card"
                style={{
                  background: 'var(--primary-soft)',
                  borderColor: '#f3c8b2',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                  padding: '10px 14px',
                }}>
                <strong style={{ fontSize: 13 }}>{selectedIds.length} selected</strong>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={bulkBusy}
                    onClick={() => void handleBulkAvailability(true)}>
                    Mark Available
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={bulkBusy}
                    onClick={() => void handleBulkAvailability(false)}>
                    Mark Unavailable
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={bulkBusy}
                    onClick={() => setSelectedIds([])}>
                    Clear
                  </button>
                </div>
              </div>
            ) : null}

            {visibleProducts.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: 32 }}>
                <h3 style={{ margin: '0 0 6px' }}>No menu products found</h3>
                <p style={{ margin: 0, fontSize: 14, color: 'var(--text-secondary)' }}>
                  Add a dish or clear search filters.
                </p>
              </div>
            ) : (
              <div className="orders-grid">
                {visibleProducts.map((product) => {
                  const isBusy = busyId === product.id;
                  const catName = categoryNameById.get(product.category_id) ?? 'Uncategorized';
                  const variantCount = product.product_variants?.length ?? 0;
                  const groupCount = product.product_addon_groups?.length ?? 0;
                  const isSelected = selectedIds.includes(product.id);
                  const isConfirmingDelete = confirmDeleteId === product.id;

                  return (
                    <article key={product.id} className="card catalog-card-row">
                      <div className="catalog-card-info">
                        <input
                          type="checkbox"
                          aria-label={`Select ${product.name}`}
                          checked={isSelected}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked
                                ? [...prev, product.id]
                                : prev.filter((id) => id !== product.id),
                            )
                          }
                          style={{ width: 16, height: 16, flexShrink: 0, cursor: 'pointer' }}
                        />

                        <div
                          style={{
                            width: 64,
                            height: 64,
                            borderRadius: 12,
                            border: '1px solid var(--border)',
                            background: 'var(--surface-muted)',
                            overflow: 'hidden',
                            flexShrink: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 11,
                            color: 'var(--text-muted)',
                          }}>
                          {product.images?.[0] ? (
                            <img
                              src={product.images[0]}
                              alt={product.name}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            'No Img'
                          )}
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 16 }}>{product.name}</strong>
                            <span className="badge badge-info">{catName}</span>
                            {product.dietary_label ? (
                              <span
                                className={`badge ${getDietaryBadgeClass(product.dietary_label)}`}>
                                {product.dietary_label.replace('_', '-').toUpperCase()}
                              </span>
                            ) : null}
                            {product.is_featured ? (
                              <span className="badge badge-warning" style={{ gap: 4 }}>
                                <Star size={11} />
                                Featured
                              </span>
                            ) : null}
                            {!product.is_active ? (
                              <span className="badge badge-danger">Inactive</span>
                            ) : null}
                          </div>

                          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                            <strong>{formatPaise(product.offer_price_paise ?? product.price_paise)}</strong>
                            {product.offer_price_paise !== null ? (
                              <span style={{ marginLeft: 6, textDecoration: 'line-through', color: 'var(--text-muted)' }}>
                                {formatPaise(product.price_paise)}
                              </span>
                            ) : null}
                            {product.prep_time_minutes ? ` • ${product.prep_time_minutes} mins` : ''}
                            {` • ${variantCount} variant(s) • ${groupCount} add-on group(s)`}
                          </div>
                        </div>
                      </div>

                      <div className="catalog-card-actions">
                        <button
                          type="button"
                          disabled={isBusy}
                          className={`btn ${product.is_available ? 'badge-success' : 'btn-danger'}`}
                          style={{ border: '1px solid currentColor' }}
                          onClick={() => void handleQuickToggleAvailability(product)}>
                          {product.is_available ? 'Available' : 'Unavailable'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() =>
                            setProductModal({ open: true, product, cloneFrom: null })
                          }>
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline"
                          aria-label={`Duplicate ${product.name}`}
                          onClick={() =>
                            setProductModal({ open: true, product: null, cloneFrom: product })
                          }>
                          <Copy size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => setVariantsProduct(product)}>
                          Variants
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline"
                          onClick={() => setAddonsProduct(product)}>
                          Add-Ons
                        </button>
                        {isConfirmingDelete ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-danger"
                              disabled={isBusy}
                              onClick={() => void handleDeleteProduct(product)}>
                              {isBusy ? 'Deleting...' : 'Confirm Delete'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(null)}>
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-danger"
                            aria-label={`Delete ${product.name}`}
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(product.id)}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}

                {hasMoreProducts ? (
                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setVisibleCount((c) => c + PRODUCTS_PAGE_SIZE)}>
                      Load More Products
                    </button>
                  </div>
                ) : null}
              </div>
            )}
          </>
        ) : (
          <div className="orders-grid">
            {categories.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: 32 }}>
                No categories created yet. Click Add Category to begin.
              </div>
            ) : (
              categories.map((cat, idx) => {
                const isBusy = busyId === cat.id;
                const dishCount = productCountByCategory.get(cat.id) ?? 0;
                const isConfirmingDelete = confirmDeleteId === cat.id;

                return (
                  <article key={cat.id} className="card catalog-card-row">
                    <div className="catalog-card-info">
                      <div
                        style={{
                          width: 52,
                          height: 52,
                          borderRadius: 10,
                          border: '1px solid var(--border)',
                          background: 'var(--surface-muted)',
                          overflow: 'hidden',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 11,
                          color: 'var(--text-muted)',
                        }}>
                        {cat.image_url ? (
                          <img
                            src={cat.image_url}
                            alt={cat.name}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          'Cat'
                        )}
                      </div>
                      <div>
                        <strong>{cat.name}</strong>{' '}
                        <span className={`badge ${cat.is_active ? 'badge-success' : 'badge-danger'}`}>
                          {cat.is_active ? 'Active' : 'Inactive'}
                        </span>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                          {dishCount} {dishCount === 1 ? 'dish' : 'dishes'} • Order {cat.sort_order}
                        </div>
                      </div>
                    </div>
                    <div className="catalog-card-actions">
                      <button
                        type="button"
                        className="btn btn-outline"
                        aria-label={`Move ${cat.name} up`}
                        disabled={isBusy || idx === 0}
                        onClick={() => void handleMoveCategory(idx, -1)}>
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        aria-label={`Move ${cat.name} down`}
                        disabled={isBusy || idx === categories.length - 1}
                        onClick={() => void handleMoveCategory(idx, 1)}>
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => setCategoryModal({ open: true, category: cat })}>
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        disabled={isBusy}
                        onClick={() => void handleToggleCategoryActive(cat)}>
                        {cat.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                      {isConfirmingDelete ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-danger"
                            disabled={isBusy}
                            onClick={() => void handleDeleteCategory(cat)}>
                            {isBusy ? 'Deleting...' : 'Confirm Delete'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(null)}>
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-danger"
                          aria-label={`Delete category ${cat.name}`}
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(cat.id)}>
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}

        {productModal.open ? (
          <ProductFormModal
            product={productModal.product}
            cloneFrom={productModal.cloneFrom}
            categories={categories}
            onClose={() => setProductModal({ open: false, product: null, cloneFrom: null })}
            onSaved={(saved) => {
              setProducts((prev) => {
                const exists = prev.some((p) => p.id === saved.id);
                return exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev];
              });
              setProductModal({ open: false, product: null, cloneFrom: null });
            }}
          />
        ) : null}

        {categoryModal.open ? (
          <CategoryFormModal
            category={categoryModal.category}
            onClose={() => setCategoryModal({ open: false, category: null })}
            onSaved={(saved) => {
              setCategories((prev) => {
                const exists = prev.some((c) => c.id === saved.id);
                const next = exists
                  ? prev.map((c) => (c.id === saved.id ? saved : c))
                  : [...prev, saved];
                return next.sort((a, b) => a.sort_order - b.sort_order);
              });
              setCategoryModal({ open: false, category: null });
            }}
          />
        ) : null}

        {variantsProduct ? (
          <VariantsModal
            product={variantsProduct}
            onClose={() => setVariantsProduct(null)}
            onRefreshNeeded={loadCatalog}
          />
        ) : null}

        {addonsProduct ? (
          <AddonsModal
            product={addonsProduct}
            onClose={() => setAddonsProduct(null)}
            onRefreshNeeded={loadCatalog}
          />
        ) : null}
      </AdminShell>
    </AdminGuard>
  );
}
