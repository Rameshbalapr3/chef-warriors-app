import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

import { readDeliveryOtpSecretFromEnv } from '../_shared/deliveryWorkflow.ts';
import { AuthError, createServiceClient, requireAuthenticatedUser } from '../_shared/supabase.ts';
import { handleGetDeliveryOtpRequest } from './handler.ts';

serve((req) =>
  handleGetDeliveryOtpRequest(req, {
    requireAuthenticatedUser,
    createServiceClient,
    isAuthError: (err) => err instanceof AuthError,
    getOtpEncryptionSecret: () => readDeliveryOtpSecretFromEnv((name) => Deno.env.get(name)),
  }),
);
