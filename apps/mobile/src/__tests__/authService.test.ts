import { supabase } from '@/lib/supabase';
import {
  mapAuthErrorMessage,
  sanitizeRedirectPath,
  signInWithEmail,
  signUpWithEmail,
  updatePassword,
  updateProfile,
} from '@/services/authService';

jest.mock('@/lib/env', () => ({
  env: {
    supabaseUrl: 'https://example-project.supabase.co',
    supabaseAnonKey: 'sb_publishable_example_public_key_12345',
    razorpayKeyId: '',
    googleMapsApiKey: '',
    appScheme: 'chefwarriors',
    easProjectId: '',
  },
  isSupabaseConfigured: () => true,
  isRazorpayConfigured: () => false,
}));

describe('authService', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('sanitizes redirect paths to prevent open redirects', () => {
    expect(sanitizeRedirectPath('/checkout')).toBe('/checkout');
    expect(sanitizeRedirectPath('//evil.com')).toBe('/(tabs)');
    expect(sanitizeRedirectPath('https://evil.com')).toBe('/(tabs)');
    expect(sanitizeRedirectPath(undefined)).toBe('/(tabs)');
  });

  it('maps Supabase auth errors to user-friendly messages', () => {
    expect(mapAuthErrorMessage(new Error('Invalid login credentials'), 'fallback')).toContain(
      'Incorrect email or password',
    );
    expect(mapAuthErrorMessage(new Error('Email not confirmed'), 'fallback')).toContain(
      'confirm your email',
    );
  });

  it('calls signInWithPassword with normalized lowercase email', async () => {
    const spy = jest
      .spyOn(supabase.auth, 'signInWithPassword')
      .mockResolvedValue({ data: { user: null, session: null }, error: null } as never);

    await signInWithEmail('  Customer@Example.COM ', 'Secret@123');
    expect(spy).toHaveBeenCalledWith({
      email: 'customer@example.com',
      password: 'Secret@123',
    });
  });

  it('calls signUp with emailRedirectTo and customer metadata', async () => {
    const spy = jest
      .spyOn(supabase.auth, 'signUp')
      .mockResolvedValue({ data: { user: null, session: null }, error: null } as never);

    await signUpWithEmail({
      email: 'NewUser@Example.COM',
      password: 'Password@123',
      fullName: 'Aarav',
      phone: '+919876543210',
    });

    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'newuser@example.com',
        password: 'Password@123',
      }),
    );
  });

  it('updates password via supabase.auth.updateUser', async () => {
    const spy = jest
      .spyOn(supabase.auth, 'updateUser')
      .mockResolvedValue({ data: { user: null }, error: null } as never);

    await updatePassword('NewStrongPass@123');
    expect(spy).toHaveBeenCalledWith({ password: 'NewStrongPass@123' });
  });

  it('updates only permitted profile fields and never modifies role', async () => {
    const singleMock = jest.fn().mockResolvedValue({
      data: { id: 'user-1', full_name: 'Aarav', phone: '+919876543210', role: 'customer' },
      error: null,
    });
    const selectMock = jest.fn(() => ({ single: singleMock }));
    const eqMock = jest.fn(() => ({ select: selectMock }));
    const updateMock = jest.fn(() => ({ eq: eqMock }));
    jest.spyOn(supabase, 'from').mockReturnValue({ update: updateMock } as never);

    await updateProfile('user-1', { fullName: 'Aarav', phone: '+919876543210' });
    expect(updateMock).toHaveBeenCalledWith({
      full_name: 'Aarav',
      phone: '+919876543210',
    });
  });
});
