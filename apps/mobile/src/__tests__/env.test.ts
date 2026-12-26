describe('env Supabase configuration guard', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
    delete process.env.EXPO_PUBLIC_SUPABASE_URL;
    delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    delete process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('rejects secret keys in mobile client env', () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example-project.supabase.co';
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'sb_secret_never_allow_in_mobile_client';

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { isSupabaseConfigured, env } = require('@/lib/env');
    expect(env.supabaseAnonKey).toBe('');
    expect(isSupabaseConfigured()).toBe(false);
  });

  it('accepts valid public URL and publishable key', () => {
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example-project.supabase.co';
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'sb_publishable_example_public_key_12345';

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { isSupabaseConfigured } = require('@/lib/env');
    expect(isSupabaseConfigured()).toBe(true);
  });
});
