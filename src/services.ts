import { DEFAULT_CONFIG } from './config';

/**
 * Store + ads boundaries.
 *
 * These are deliberately thin interfaces with in-app mocks so the game
 * logic runs end-to-end in Expo Go. For production, swap the mocks for
 * RevenueCat / expo-iap (purchase + restore + receipt validation) and a
 * mediation SDK (rewarded + interstitial) without touching core.ts:
 * the only contract the game needs is "premium granted/revoked" and
 * "reward earned".
 */

export interface PurchaseResult {
  ok: boolean;
  productId: string;
  /** Store receipt / purchase token, validated before granting. */
  receipt?: string;
  message?: string;
}

export interface StoreService {
  priceString(): Promise<string>;
  purchasePremium(): Promise<PurchaseResult>;
  restorePremium(): Promise<PurchaseResult>;
  /** Local receipt validation placeholder (CrossPlatformValidator analogue). */
  validateReceipt(receipt: string, productId: string): boolean;
}

export interface AdsService {
  /** Resolves true only when the user earned the reward. */
  showRewarded(): Promise<boolean>;
  showInterstitial(): Promise<void>;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const mockStore: StoreService = {
  async priceString() {
    return DEFAULT_CONFIG.premiumFallbackPrice;
  },
  async purchasePremium() {
    await wait(600);
    return {
      ok: true,
      productId: DEFAULT_CONFIG.premiumProductId,
      receipt: `mock-receipt:${DEFAULT_CONFIG.premiumProductId}:${Date.now()}`,
    };
  },
  async restorePremium() {
    await wait(600);
    return { ok: false, productId: DEFAULT_CONFIG.premiumProductId, message: 'No purchase to restore (mock store).' };
  },
  validateReceipt(receipt, productId) {
    return receipt.startsWith(`mock-receipt:${productId}:`);
  },
};

export const mockAds: AdsService = {
  async showRewarded() {
    await wait(1200);
    return true;
  },
  async showInterstitial() {
    await wait(400);
  },
};
