import { isRazorpayConfigured } from '@/lib/env';

export interface RazorpayCheckoutInput {
  keyId: string;
  razorpayOrderId: string;
  amountPaise: number;
  currency: string;
  restaurantName: string;
  orderNumber: string;
  customerName: string;
  customerEmail?: string | null;
  customerPhone?: string | null;
}

export interface RazorpayCheckoutSuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface NativeRazorpayModule {
  open: (options: Record<string, unknown>) => Promise<RazorpayCheckoutSuccess>;
}

/**
 * Launches native Razorpay Checkout if `react-native-razorpay` is linked (EAS/Dev Build).
 * Never fakes payment success when credentials or native module are missing.
 */
export async function openRazorpayCheckout(
  input: RazorpayCheckoutInput,
): Promise<RazorpayCheckoutSuccess> {
  if (!isRazorpayConfigured() && !input.keyId.startsWith('rzp_')) {
    throw new Error(
      'Razorpay public key is not configured yet. Set EXPO_PUBLIC_RAZORPAY_KEY_ID and server secrets (see OPEN_DECISIONS.md).',
    );
  }

  let razorpayModule: NativeRazorpayModule | null = null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const loaded = require('react-native-razorpay') as { default?: NativeRazorpayModule };
    razorpayModule = loaded?.default ?? (loaded as unknown as NativeRazorpayModule);
  } catch {
    razorpayModule = null;
  }

  if (!razorpayModule || typeof razorpayModule.open !== 'function') {
    throw new Error(
      'Native Razorpay SDK requires an EAS Development Build (not available in standard Expo Go). Your order is saved as Payment Pending and can be paid once built with react-native-razorpay.',
    );
  }

  return razorpayModule.open({
    description: `Order ${input.orderNumber}`,
    currency: input.currency,
    key: input.keyId,
    amount: input.amountPaise,
    name: input.restaurantName,
    order_id: input.razorpayOrderId,
    prefill: {
      name: input.customerName,
      email: input.customerEmail ?? '',
      contact: input.customerPhone ?? '',
    },
    theme: { color: '#C2410C' },
  });
}
