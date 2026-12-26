import { createServiceClient } from '../_shared/supabase.ts';
import { handleSendOrderNotificationRequest } from './handler.ts';

Deno.serve((req) =>
  handleSendOrderNotificationRequest(req, {
    createServiceClient,
    getServerSecrets: () => ({
      serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? null,
      internalWebhookSecret: Deno.env.get('INTERNAL_WEBHOOK_SECRET') ?? null,
      expoAccessToken: Deno.env.get('EXPO_ACCESS_TOKEN') ?? null,
    }),
  }),
);
