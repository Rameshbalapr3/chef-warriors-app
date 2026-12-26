import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { calculateCartItemLineTotalPaise } from '@/lib/money';
import type { DietaryLabel } from '@/types/database';

export interface CartSelectedAddon {
  id: string;
  groupName: string;
  name: string;
  pricePaise: number;
}

export interface CartItem {
  key: string;
  productId: string;
  productName: string;
  imageUrl: string | null;
  dietaryLabel: DietaryLabel | null;
  variantId: string | null;
  variantName: string | null;
  unitPricePaise: number;
  addons: CartSelectedAddon[];
  addonsUnitTotalPaise: number;
  quantity: number;
  specialInstructions: string;
}

export interface AddCartItemInput {
  productId: string;
  productName: string;
  imageUrl: string | null;
  dietaryLabel: DietaryLabel | null;
  variantId: string | null;
  variantName: string | null;
  unitPricePaise: number;
  addons: CartSelectedAddon[];
  quantity: number;
  specialInstructions?: string;
}

interface CartState {
  items: CartItem[];
  hasHydrated: boolean;
  hydrationError: string | null;
  setHasHydrated: (value: boolean) => void;
  setHydrationError: (error: string | null) => void;
  addItem: (input: AddCartItemInput) => void;
  replaceItem: (oldKey: string, input: AddCartItemInput) => void;
  updateQuantity: (key: string, quantity: number) => void;
  updateSpecialInstructions: (key: string, notes: string) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
}

export function buildCartItemKey(
  productId: string,
  variantId: string | null,
  addonIds: string[],
  specialInstructions: string,
): string {
  const sortedAddons = [...addonIds].sort().join(',');
  return `${productId}::${variantId ?? 'base'}::${sortedAddons}::${specialInstructions.trim()}`;
}

function createCartItemFromInput(input: AddCartItemInput): CartItem {
  const notes = (input.specialInstructions ?? '').trim();
  const sortedAddons = [...input.addons].sort((a, b) => a.id.localeCompare(b.id));
  const addonIds = sortedAddons.map((a) => a.id);
  const key = buildCartItemKey(input.productId, input.variantId, addonIds, notes);
  const addonsUnitTotalPaise = sortedAddons.reduce((sum, a) => sum + a.pricePaise, 0);

  return {
    key,
    productId: input.productId,
    productName: input.productName,
    imageUrl: input.imageUrl,
    dietaryLabel: input.dietaryLabel,
    variantId: input.variantId,
    variantName: input.variantName,
    unitPricePaise: input.unitPricePaise,
    addons: sortedAddons,
    addonsUnitTotalPaise,
    quantity: Math.max(1, Math.min(50, Math.floor(input.quantity))),
    specialInstructions: notes,
  };
}

export const CART_STORAGE_KEY = 'chef-warriors-cart-v1';

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      hasHydrated: false,
      hydrationError: null,

      setHasHydrated: (value) => set({ hasHydrated: value }),
      setHydrationError: (error) => set({ hydrationError: error }),

      addItem: (input) =>
        set((state) => {
          const nextItem = createCartItemFromInput(input);
          const existing = state.items.find((i) => i.key === nextItem.key);
          if (existing) {
            return {
              items: state.items.map((item) =>
                item.key === nextItem.key
                  ? { ...item, quantity: Math.min(50, item.quantity + nextItem.quantity) }
                  : item,
              ),
            };
          }
          return { items: [...state.items, nextItem] };
        }),

      replaceItem: (oldKey, input) =>
        set((state) => {
          const updatedItem = createCartItemFromInput(input);
          const oldIndex = state.items.findIndex((i) => i.key === oldKey);
          if (oldIndex === -1) {
            return { items: [...state.items, updatedItem] };
          }

          const duplicateMatch = state.items.find(
            (i) => i.key === updatedItem.key && i.key !== oldKey,
          );

          if (duplicateMatch) {
            return {
              items: state.items
                .filter((i) => i.key !== oldKey)
                .map((i) =>
                  i.key === updatedItem.key
                    ? { ...i, quantity: Math.min(50, i.quantity + updatedItem.quantity) }
                    : i,
                ),
            };
          }

          return {
            items: state.items.map((i) => (i.key === oldKey ? updatedItem : i)),
          };
        }),

      updateQuantity: (key, quantity) =>
        set((state) => {
          if (quantity <= 0) {
            return { items: state.items.filter((i) => i.key !== key) };
          }
          const clamped = Math.min(50, Math.floor(quantity));
          return {
            items: state.items.map((item) =>
              item.key === key ? { ...item, quantity: clamped } : item,
            ),
          };
        }),

      updateSpecialInstructions: (key, notes) =>
        set((state) => {
          const target = state.items.find((i) => i.key === key);
          if (!target) return state;

          const trimmed = notes.trim();
          const newKey = buildCartItemKey(
            target.productId,
            target.variantId,
            target.addons.map((a) => a.id),
            trimmed,
          );

          if (newKey === key) return state;

          const collision = state.items.find((i) => i.key === newKey);
          if (collision) {
            return {
              items: state.items
                .filter((i) => i.key !== key)
                .map((i) =>
                  i.key === newKey
                    ? { ...i, quantity: Math.min(50, i.quantity + target.quantity) }
                    : i,
                ),
            };
          }

          return {
            items: state.items.map((i) =>
              i.key === key ? { ...i, key: newKey, specialInstructions: trimmed } : i,
            ),
          };
        }),

      removeItem: (key) =>
        set((state) => ({
          items: state.items.filter((i) => i.key !== key),
        })),

      clearCart: () => set({ items: [] }),
    }),
    {
      name: CART_STORAGE_KEY,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ items: state.items }),
      onRehydrateStorage: () => (_state, error) => {
        void Promise.resolve().then(() => {
          if (error) {
            useCartStore
              .getState()
              .setHydrationError(
                error instanceof Error ? error.message : 'Unable to load saved cart.',
              );
          } else {
            useCartStore.getState().setHydrationError(null);
          }
          useCartStore.getState().setHasHydrated(true);
        });
      },
    },
  ),
);

export function selectCartCount(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}

export function selectCartSubtotalPaise(items: CartItem[]): number {
  return items.reduce(
    (sum, item) =>
      sum + calculateCartItemLineTotalPaise(item.unitPricePaise, item.addonsUnitTotalPaise, item.quantity),
    0,
  );
}

export function toCheckoutItemsPayload(items: CartItem[]) {
  return items.map((item) => ({
    product_id: item.productId,
    variant_id: item.variantId,
    addon_ids: item.addons.map((a) => a.id),
    quantity: item.quantity,
    special_instructions: item.specialInstructions || null,
  }));
}
