import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_CONFIG } from './config';
import { defaultSave, SaveState } from './core';

const KEY = 'bubble.save.v1';

export async function loadSave(): Promise<SaveState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return defaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    const base = defaultSave();
    return {
      ...base,
      ...parsed,
      medals:
        Array.isArray(parsed.medals) && parsed.medals.length === DEFAULT_CONFIG.totalLevels
          ? (parsed.medals as SaveState['medals'])
          : base.medals,
    };
  } catch {
    return defaultSave();
  }
}

export async function storeSave(save: SaveState): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(save));
}

export async function clearSave(): Promise<void> {
  await AsyncStorage.removeItem(KEY);
}
