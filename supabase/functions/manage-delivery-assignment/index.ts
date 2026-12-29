import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

import { AuthError, createServiceClient, requireAuthenticatedUser } from '../_shared/supabase.ts';
import { handleManageDeliveryAssignmentRequest } from './handler.ts';

serve((req) =>
  handleManageDeliveryAssignmentRequest(req, {
    requireAuthenticatedUser,
    createServiceClient,
    isAuthError: (err) => err instanceof AuthError,
    getExpoAccessToken: () => Deno.env.get('EXPO_ACCESS_TOKEN') ?? null,
  }),
);
