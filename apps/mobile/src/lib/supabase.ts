import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { env, isSupabaseConfigured } from './env';

/**
 * Secure session storage adapter:
 * - Native (iOS / Android): uses Expo SecureStore (chunked if session JSON > 2048 bytes).
 * - Web / Node test environments: falls back to AsyncStorage.
 */
const CHUNK_SIZE = 1800;

const secureStorageAdapter = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      return AsyncStorage.getItem(key);
    }
    const chunkCountStr = await SecureStore.getItemAsync(`${key}__chunks`);
    if (!chunkCountStr) {
      return SecureStore.getItemAsync(key);
    }
    const chunkCount = Number.parseInt(chunkCountStr, 10);
    if (!Number.isFinite(chunkCount) || chunkCount <= 0) {
      return null;
    }
    const parts: string[] = [];
    for (let i = 0; i < chunkCount; i += 1) {
      const part = await SecureStore.getItemAsync(`${key}__chunk_${i}`);
      if (part === null) return null;
      parts.push(part);
    }
    return parts.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      await AsyncStorage.setItem(key, value);
      return;
    }
    if (value.length <= CHUNK_SIZE) {
      await SecureStore.deleteItemAsync(`${key}__chunks`);
      await SecureStore.setItemAsync(key, value);
      return;
    }
    const chunks: string[] = [];
    for (let offset = 0; offset < value.length; offset += CHUNK_SIZE) {
      chunks.push(value.slice(offset, offset + CHUNK_SIZE));
    }
    await SecureStore.setItemAsync(`${key}__chunks`, String(chunks.length));
    await Promise.all(
      chunks.map((chunk, index) => SecureStore.setItemAsync(`${key}__chunk_${index}`, chunk)),
    );
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      await AsyncStorage.removeItem(key);
      return;
    }
    const chunkCountStr = await SecureStore.getItemAsync(`${key}__chunks`);
    if (chunkCountStr) {
      const chunkCount = Number.parseInt(chunkCountStr, 10);
      if (Number.isFinite(chunkCount) && chunkCount > 0) {
        await Promise.all(
          Array.from({ length: chunkCount }, (_, i) =>
            SecureStore.deleteItemAsync(`${key}__chunk_${i}`),
          ),
        );
      }
      await SecureStore.deleteItemAsync(`${key}__chunks`);
    }
    await SecureStore.deleteItemAsync(key);
  },
};

// Placeholder fallback prevents module-load crash when .env is not yet configured;
// callers check `isSupabaseConfigured()` before making live network requests.
const clientUrl = env.supabaseUrl || 'https://placeholder.supabase.co';
const clientAnonKey = env.supabaseAnonKey || 'placeholder-anon-key-not-configured';

const isTestEnv = typeof process.env.JEST_WORKER_ID === 'string';

export const supabase: SupabaseClient = createClient(clientUrl, clientAnonKey, {
  auth: {
    storage: secureStorageAdapter,
    autoRefreshToken: !isTestEnv,
    persistSession: !isTestEnv,
    detectSessionInUrl: Platform.OS === 'web' && !isTestEnv,
  },
});

export { isSupabaseConfigured };
