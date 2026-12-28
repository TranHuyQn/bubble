import { DEFAULT_CONFIG, GameConfig } from './config';

/**
 * Bubble core rules — pure functions, no React Native imports, so every
 * gate can be unit-tested with plain Node.
 *
 * Design (clean-room, from a behaviour study of the genre):
 *  - One entitlement flag (`premiumUnlocked`) bypasses every gate:
 *    level locks, volume locks, life loss and ads.
 *  - Levels unlock by progression (`openLevel`); volumes unlock by
 *    accumulated gold medals.
 *  - Lives regenerate against an absolute timestamp anchor, so closing
 *    the app does not pause or reset the timer.
 */

export type Medal = 0 | 1 | 2 | 3; // 3 = gold

export interface SaveState {
  /** Highest level the player may enter (1-based). totalLevels+1 = all open. */
  openLevel: number;
  /** Best medal per level, index 0 = level 1. */
  medals: Medal[];
  lives: number;
  /** Epoch ms anchor from which life regeneration is measured. */
  livesRecoveryMoment: number | null;
  premiumUnlocked: boolean;
  lastInterstitialAt: number | null;
}

export function defaultSave(cfg: GameConfig = DEFAULT_CONFIG): SaveState {
  return {
    openLevel: 1,
    medals: Array.from({ length: cfg.totalLevels }, () => 0 as Medal),
    lives: cfg.fullLives,
    livesRecoveryMoment: null,
    premiumUnlocked: false,
    lastInterstitialAt: null,
  };
}

export const volumeOfLevel = (level: number, cfg = DEFAULT_CONFIG) =>
  Math.min(
    Math.ceil(cfg.totalLevels / cfg.levelsPerVolume),
    Math.max(1, Math.ceil(level / cfg.levelsPerVolume)),
  );

export function goldMedals(save: SaveState): number {
  return save.medals.filter((m) => m === 3).length;
}

export function goldRequiredForVolume(volume: number, cfg = DEFAULT_CONFIG): number {
  if (volume <= 1) return 0;
  return cfg.goldMedalsToUnlockVolume[volume - 2] ?? Number.POSITIVE_INFINITY;
}

export function isVolumeUnlocked(save: SaveState, volume: number, cfg = DEFAULT_CONFIG): boolean {
  if (save.premiumUnlocked) return true;
  return goldMedals(save) >= goldRequiredForVolume(volume, cfg);
}

export function missingGoldForVolume(save: SaveState, volume: number, cfg = DEFAULT_CONFIG): number {
  if (isVolumeUnlocked(save, volume, cfg)) return 0;
  return goldRequiredForVolume(volume, cfg) - goldMedals(save);
}

export type LevelLockReason = 'open' | 'volume-locked' | 'not-reached';

export function levelLockReason(save: SaveState, level: number, cfg = DEFAULT_CONFIG): LevelLockReason {
  if (save.premiumUnlocked) return 'open';
  if (!isVolumeUnlocked(save, volumeOfLevel(level, cfg), cfg)) return 'volume-locked';
  return level <= save.openLevel ? 'open' : 'not-reached';
}

export const isLevelUnlocked = (save: SaveState, level: number, cfg = DEFAULT_CONFIG) =>
  levelLockReason(save, level, cfg) === 'open';

/** Apply elapsed-time life regeneration. Returns a new state if changed. */
export function applyLifeRegen(save: SaveState, now: number, cfg = DEFAULT_CONFIG): SaveState {
  if (save.premiumUnlocked || save.lives >= cfg.fullLives || save.livesRecoveryMoment == null) {
    return save;
  }
  const periodMs = cfg.lifeRecoverySeconds * 1000;
  let { lives, livesRecoveryMoment } = save;
  while (lives < cfg.fullLives && livesRecoveryMoment + periodMs <= now) {
    livesRecoveryMoment += periodMs;
    lives += 1;
  }
  if (lives === save.lives) return save;
  return {
    ...save,
    lives,
    livesRecoveryMoment: lives >= cfg.fullLives ? null : livesRecoveryMoment,
  };
}

/** Milliseconds until the next life, or null when full / premium. */
export function msUntilNextLife(save: SaveState, now: number, cfg = DEFAULT_CONFIG): number | null {
  if (save.premiumUnlocked || save.lives >= cfg.fullLives || save.livesRecoveryMoment == null) {
    return null;
  }
  return Math.max(0, save.livesRecoveryMoment + cfg.lifeRecoverySeconds * 1000 - now);
}

export const hasNoLives = (save: SaveState) => !save.premiumUnlocked && save.lives <= 0;

/**
 * The player died. Premium players never lose a life. The first loss from
 * a full bar anchors the regeneration clock.
 */
export function loseLife(save: SaveState, now: number, cfg = DEFAULT_CONFIG): SaveState {
  if (save.premiumUnlocked) return save;
  const anchored =
    save.lives >= cfg.fullLives && save.livesRecoveryMoment == null
      ? { ...save, livesRecoveryMoment: now }
      : save;
  return { ...anchored, lives: Math.max(0, anchored.lives - 1) };
}

/** Rewarded-ad reward / premium grant: refill the whole bar at once. */
export function refillLives(save: SaveState, cfg = DEFAULT_CONFIG): SaveState {
  return { ...save, lives: cfg.fullLives, livesRecoveryMoment: null };
}

export function completeLevel(
  save: SaveState,
  level: number,
  medal: Medal,
  cfg = DEFAULT_CONFIG,
): SaveState {
  const medals = [...save.medals];
  medals[level - 1] = Math.max(medals[level - 1] ?? 0, medal) as Medal;
  return {
    ...save,
    medals,
    openLevel: Math.max(save.openLevel, Math.min(cfg.totalLevels + 1, level + 1)),
  };
}

/**
 * Granting premium does exactly two things: open every level and refill
 * lives. Everything else (no ads, no life loss, no locks) follows from
 * the single `premiumUnlocked` flag being checked first at every gate.
 */
export function grantPremium(save: SaveState, cfg = DEFAULT_CONFIG): SaveState {
  return refillLives(
    { ...save, premiumUnlocked: true, openLevel: Math.max(save.openLevel, cfg.totalLevels + 1) },
    cfg,
  );
}

export function revokePremium(save: SaveState): SaveState {
  return { ...save, premiumUnlocked: false };
}

/** Interstitial gate: premium, early levels and cooldown all suppress ads. */
export function shouldShowInterstitial(
  save: SaveState,
  level: number,
  now: number,
  cfg = DEFAULT_CONFIG,
): boolean {
  if (save.premiumUnlocked) return false;
  if (level < cfg.interstitialStartLevel) return false;
  if (save.lastInterstitialAt == null) return true;
  return now - save.lastInterstitialAt >= cfg.interstitialCooldownSeconds * 1000;
}
