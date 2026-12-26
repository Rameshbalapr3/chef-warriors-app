import { AuthError, createServiceClient, requireAuthenticatedUser } from '../_shared/supabase.ts';
import { handleUpdateOrderStatusRequest } from './handler.ts';

Deno.serve((req) =>
  handleUpdateOrderStatusRequest(req, {
    requireAuthenticatedUser,
    createServiceClient,
    isAuthError: (err) => err instanceof AuthError,
    getExpoAccessToken: () => Deno.env.get('EXPO_ACCESS_TOKEN') ?? null,
  }),
);
