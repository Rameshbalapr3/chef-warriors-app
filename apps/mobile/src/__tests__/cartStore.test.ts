import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  CART_STORAGE_KEY,
  selectCartCount,
  selectCartSubtotalPaise,
  toCheckoutItemsPayload,
  useCartStore,
} from '@/store/cartStore';

describe('cartStore', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useCartStore.setState({ items: [], hasHydrated: true, hydrationError: null });
  });

  it('merges identical customizations regardless of addon order and tracks integer paise totals', () => {
    const store = useCartStore.getState();
    store.addItem({
      productId: 'prod-1',
      productName: 'Paneer Bowl',
      imageUrl: null,
      dietaryLabel: 'veg',
      variantId: 'var-1',
      variantName: 'Regular',
      unitPricePaise: 24900,
      addons: [
        { id: 'addon-b', groupName: 'Toppings', name: 'Extra Paneer', pricePaise: 6000 },
        { id: 'addon-a', groupName: 'Toppings', name: 'Dip', pricePaise: 2500 },
      ],
      quantity: 1,
      specialInstructions: '  Less spicy  ',
    });

    store.addItem({
      productId: 'prod-1',
      productName: 'Paneer Bowl',
      imageUrl: null,
      dietaryLabel: 'veg',
      variantId: 'var-1',
      variantName: 'Regular',
      unitPricePaise: 24900,
      addons: [
        { id: 'addon-a', groupName: 'Toppings', name: 'Dip', pricePaise: 2500 },
        { id: 'addon-b', groupName: 'Toppings', name: 'Extra Paneer', pricePaise: 6000 },
      ],
      quantity: 2,
      specialInstructions: 'Less spicy',
    });

    const items = useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(selectCartCount(items)).toBe(3);
    expect(selectCartSubtotalPaise(items)).toBe((24900 + 2500 + 6000) * 3);

    expect(toCheckoutItemsPayload(items)).toEqual([
      {
        product_id: 'prod-1',
        variant_id: 'var-1',
        addon_ids: ['addon-a', 'addon-b'],
        quantity: 3,
        special_instructions: 'Less spicy',
      },
    ]);
  });

  it('keeps separate cart lines when variant, add-ons, or notes differ', () => {
    const store = useCartStore.getState();
    store.addItem({
      productId: 'prod-1',
      productName: 'Paneer Bowl',
      imageUrl: null,
      dietaryLabel: 'veg',
      variantId: 'var-1',
      variantName: 'Regular',
      unitPricePaise: 24900,
      addons: [],
      quantity: 1,
      specialInstructions: '',
    });

    store.addItem({
      productId: 'prod-1',
      productName: 'Paneer Bowl',
      imageUrl: null,
      dietaryLabel: 'veg',
      variantId: 'var-2',
      variantName: 'Large',
      unitPricePaise: 32900,
      addons: [],
      quantity: 1,
      specialInstructions: '',
    });

    store.addItem({
      productId: 'prod-1',
      productName: 'Paneer Bowl',
      imageUrl: null,
      dietaryLabel: 'veg',
      variantId: 'var-1',
      variantName: 'Regular',
      unitPricePaise: 24900,
      addons: [],
      quantity: 1,
      specialInstructions: 'Extra hot',
    });

    expect(useCartStore.getState().items).toHaveLength(3);
    expect(selectCartSubtotalPaise(useCartStore.getState().items)).toBe(24900 + 32900 + 24900);
  });

  it('clamps quantity to 50 and removes item when quantity reaches zero', () => {
    const store = useCartStore.getState();
    store.addItem({
      productId: 'prod-2',
      productName: 'Cooler',
      imageUrl: null,
      dietaryLabel: null,
      variantId: null,
      variantName: null,
      unitPricePaise: 9000,
      addons: [],
      quantity: 1,
    });

    const key = useCartStore.getState().items[0].key;
    store.updateQuantity(key, 80);
    expect(useCartStore.getState().items[0].quantity).toBe(50);

    store.updateQuantity(key, 0);
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  it('replaces edited item customizations and merges when matching another line', () => {
    const store = useCartStore.getState();
    store.addItem({
      productId: 'prod-1',
      productName: 'Paneer Bowl',
      imageUrl: null,
      dietaryLabel: 'veg',
      variantId: 'var-1',
      variantName: 'Regular',
      unitPricePaise: 24900,
      addons: [],
      quantity: 1,
      specialInstructions: '',
    });
    store.addItem({
      productId: 'prod-1',
      productName: 'Paneer Bowl',
      imageUrl: null,
      dietaryLabel: 'veg',
      variantId: 'var-2',
      variantName: 'Large',
      unitPricePaise: 32900,
      addons: [],
      quantity: 2,
      specialInstructions: '',
    });

    const firstKey = useCartStore.getState().items[0].key;
    store.replaceItem(firstKey, {
      productId: 'prod-1',
      productName: 'Paneer Bowl',
      imageUrl: null,
      dietaryLabel: 'veg',
      variantId: 'var-2',
      variantName: 'Large',
      unitPricePaise: 32900,
      addons: [],
      quantity: 1,
      specialInstructions: '',
    });

    const items = useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0].variantName).toBe('Large');
    expect(items[0].quantity).toBe(3);
  });

  it('persists cart items to AsyncStorage and rehydrates them cleanly', async () => {
    useCartStore.getState().addItem({
      productId: 'prod-3',
      productName: 'Corn Toss',
      imageUrl: null,
      dietaryLabel: 'veg',
      variantId: null,
      variantName: null,
      unitPricePaise: 18000,
      addons: [],
      quantity: 2,
      specialInstructions: 'Crispy',
    });

    const raw = await AsyncStorage.getItem(CART_STORAGE_KEY);
    expect(raw).toBeTruthy();

    useCartStore.setState({ items: [], hasHydrated: false, hydrationError: null });
    await AsyncStorage.setItem(CART_STORAGE_KEY, raw!);
    await useCartStore.persist.rehydrate();
    await Promise.resolve();

    const state = useCartStore.getState();
    expect(state.hasHydrated).toBe(true);
    expect(state.hydrationError).toBeNull();
    expect(state.items).toHaveLength(1);
    expect(state.items[0].productName).toBe('Corn Toss');
    expect(state.items[0].quantity).toBe(2);
    expect(state.items[0].specialInstructions).toBe('Crispy');
  });
});
