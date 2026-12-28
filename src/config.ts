/**
 * Bubble — remote-configurable balance values.
 *
 * In production these defaults are overridden by a remote config fetch
 * (Firebase Remote Config / Unity Remote Config style), so monetization
 * tuning does not need a new app release. The shape mirrors the behaviour
 * study this app is based on; every value here is ours to tune.
 */
export interface GameConfig {
  totalLevels: number;
  levelsPerVolume: number;
  /** Gold medals required to unlock volume 2..5 (index 0 = volume 2). */
  goldMedalsToUnlockVolume: number[];
  fullLives: number;
  lifeRecoverySeconds: number;
  interstitialStartLevel: number;
  interstitialCooldownSeconds: number;
  premiumProductId: string;
  premiumFallbackPrice: string;
}

export const DEFAULT_CONFIG: GameConfig = {
  totalLevels: 75,
  levelsPerVolume: 15,
  goldMedalsToUnlockVolume: [10, 25, 40, 55],
  fullLives: 5,
  lifeRecoverySeconds: 20 * 60,
  interstitialStartLevel: 3,
  interstitialCooldownSeconds: 120,
  premiumProductId: 'bubble_premium_unlock',
  premiumFallbackPrice: '$4.99',
};

/** Temporary playtest build: every level open, no lives wait, no ads. */
export const FREE_PLAY = true;

export const VOLUME_NAMES = [
  'Lagoon',
  'Kelp Forest',
  'Coral Reef',
  'Deep Trench',
  'Moon Pool',
] as const;
