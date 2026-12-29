import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

import { AuthError, createServiceClient, requireAuthenticatedUser } from '../_shared/supabase.ts';
import { handleUpdateDeliveryLocationRequest } from './handler.ts';

serve((req) =>
  handleUpdateDeliveryLocationRequest(req, {
    requireAuthenticatedUser,
    createServiceClient,
    isAuthError: (err) => err instanceof AuthError,
  }),
);
