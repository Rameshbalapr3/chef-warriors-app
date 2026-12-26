import { AuthError, createServiceClient, requireAuthenticatedUser } from '../_shared/supabase.ts';
import { handleValidateCheckoutRequest } from './handler.ts';

Deno.serve((req) =>
  handleValidateCheckoutRequest(req, {
    requireAuthenticatedUser,
    createServiceClient,
    isAuthError: (err) => err instanceof AuthError,
  }),
);
