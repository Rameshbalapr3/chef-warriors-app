import { dispatchOrderStatusNotification } from '../_shared/notifications.ts';
import { AuthError, createServiceClient, requireAuthenticatedUser } from '../_shared/supabase.ts';
import { handleCreateOrderRequest } from './handler.ts';

Deno.serve((req) =>
  handleCreateOrderRequest(req, {
    requireAuthenticatedUser,
    createServiceClient,
    isAuthError: (err) => err instanceof AuthError,
    onOrderPlaced: async ({ serviceClient, orderId }) => {
      await dispatchOrderStatusNotification({
        serviceClient,
        orderId,
        newStatus: 'placed',
        expoAccessToken: Deno.env.get('EXPO_ACCESS_TOKEN') ?? null,
      });
    },
  }),
);
