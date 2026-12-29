import { Platform, Vibration } from 'react-native';

const isTestEnv = typeof process !== 'undefined' && typeof process.env?.JEST_WORKER_ID === 'string';

/**
 * Triggers a gentle tactile micro-pulse on native Android/iOS interactions where supported.
 * Never throws in Web, Jest, or restricted environments.
 */
export function triggerTapHaptic(intensity: 'light' | 'medium' = 'light'): void {
  if (isTestEnv || Platform.OS === 'web') return;
  try {
    if (Platform.OS === 'android') {
      Vibration.vibrate(intensity === 'medium' ? 14 : 8);
    }
  } catch {
    // Ignore unsupported hardware vibration cleanly
  }
}
