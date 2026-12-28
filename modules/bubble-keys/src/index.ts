import { requireNativeModule } from 'expo-modules-core';

export type BubbleKey = 'left' | 'right' | 'jump' | 'down' | 'ok' | 'back';
export interface BubbleKeyEvent {
  key: BubbleKey;
  action: 'down' | 'up';
  repeat: number;
}

interface BubbleKeysNative {
  setGameActive(active: boolean): void;
  addListener(event: 'onKey', listener: (e: BubbleKeyEvent) => void): { remove(): void };
}

let native: BubbleKeysNative | null = null;
try {
  native = requireNativeModule<BubbleKeysNative>('BubbleKeys');
} catch {
  native = null; // Expo Go / web: touch controls only.
}

export function onBubbleKey(listener: (e: BubbleKeyEvent) => void): () => void {
  if (!native) return () => {};
  const sub = native.addListener('onKey', listener);
  return () => sub.remove();
}

export function setGameKeysActive(active: boolean) {
  try {
    native?.setGameActive(active);
  } catch {
    // best effort
  }
}
