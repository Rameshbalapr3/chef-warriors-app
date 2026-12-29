import {
  CheckoutFunctionError,
  createOrder,
  validateCheckout,
} from '@/services/orderService';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: jest.fn(() => true),
  supabase: {
    functions: {
      invoke: jest.fn(),
    },
  },
}));

describe('orderService validateCheckout & createOrder Edge Function wrappers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('invokes validate-checkout Edge Function with private coupon code and returns authoritative totals', async () => {
    const mockResponse = {
      valid: true,
      currency: 'INR',
      coupon: {
        id: 'c-priv',
        code: 'VIPPRIVATE20',
        title: 'VIP 20%',
        message: 'VIPPRIVATE20 applied',
      },
      totals: {
        subtotal_paise: 40000,
        discount_paise: 8000,
        delivery_fee_paise: 3000,
        packaging_fee_paise: 1000,
        tax_paise: 1650,
        total_paise: 37650,
      },
      payment_options: {
        cod_enabled: true,
        cod_max_order_paise: 200000,
        online_payment_enabled: false,
      },
      restaurant: {
        name: 'Chef Warriors',
        tax_inclusive: false,
        delivery_enabled: true,
        estimated_prep_minutes: 20,
        estimated_delivery_minutes: 35,
        delivery_zone_name: 'Fort Core',
      },
    };

    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: mockResponse,
      error: null,
    });

    const res = await validateCheckout({
      items: [
        {
          product_id: 'prod-1',
          variant_id: 'var-1',
          addon_ids: [],
          quantity: 1,
          special_instructions: null,
        },
      ],
      addressId: 'addr-1',
      couponCode: 'VIPPRIVATE20',
    });

    expect(supabase.functions.invoke).toHaveBeenCalledWith('validate-checkout', {
      body: {
        items: [
          {
            product_id: 'prod-1',
            variant_id: 'var-1',
            addon_ids: [],
            quantity: 1,
            special_instructions: null,
          },
        ],
        address_id: 'addr-1',
        coupon_code: 'VIPPRIVATE20',
      },
    });
    expect(res).toEqual(mockResponse);
  });

  it('extracts structured HTTP error codes and messages from Edge Function responses', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: null,
      error: {
        name: 'FunctionsHttpError',
        message: 'Edge Function returned a non-2xx status code',
        context: {
          status: 400,
          json: async () => ({
            error: {
              code: 'INVALID_COUPON',
              message: 'Invalid promo code.',
            },
          }),
        },
      },
    });

    await expect(
      validateCheckout({
        items: [
          {
            product_id: 'prod-1',
            variant_id: null,
            addon_ids: [],
            quantity: 1,
            special_instructions: null,
          },
        ],
        couponCode: 'NOPE',
      }),
    ).rejects.toMatchObject({
      name: 'CheckoutFunctionError',
      code: 'INVALID_COUPON',
      status: 400,
      isNetworkError: false,
      message: 'Invalid promo code.',
    });
  });

  it('maps fetch/network failures to isNetworkError=true for validateCheckout and createOrder', async () => {
    const fetchErr = new Error('Network request failed');
    fetchErr.name = 'FunctionsFetchError';
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: null,
      error: fetchErr,
    });

    let caughtValidate: unknown;
    try {
      await validateCheckout({
        items: [
          {
            product_id: 'prod-1',
            variant_id: null,
            addon_ids: [],
            quantity: 1,
            special_instructions: null,
          },
        ],
      });
    } catch (e) {
      caughtValidate = e;
    }

    expect(caughtValidate).toBeInstanceOf(CheckoutFunctionError);
    expect((caughtValidate as CheckoutFunctionError).isNetworkError).toBe(true);

    (supabase.functions.invoke as jest.Mock).mockRejectedValue(new TypeError('Failed to fetch'));

    let caughtOrder: unknown;
    try {
      await createOrder({
        idempotencyKey: 'idem-net-123456',
        items: [
          {
            product_id: 'prod-1',
            variant_id: null,
            addon_ids: [],
            quantity: 1,
            special_instructions: null,
          },
        ],
        addressId: 'addr-1',
        paymentMethod: 'cod',
      });
    } catch (e) {
      caughtOrder = e;
    }

    expect(caughtOrder).toBeInstanceOf(CheckoutFunctionError);
    expect((caughtOrder as CheckoutFunctionError).isNetworkError).toBe(true);
    expect((caughtOrder as CheckoutFunctionError).message).toContain('cart was preserved');
  });
});
