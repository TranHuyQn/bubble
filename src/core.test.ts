import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyLifeRegen,
  completeLevel,
  defaultSave,
  goldMedals,
  grantPremium,
  hasNoLives,
  isLevelUnlocked,
  isVolumeUnlocked,
  levelLockReason,
  loseLife,
  missingGoldForVolume,
  msUntilNextLife,
  refillLives,
  shouldShowInterstitial,
} from './core';

const T0 = 1_700_000_000_000;
const MIN = 60_000;

test('level 1 open, level 2 not reached, volume 2 medal-locked', () => {
  const s = defaultSave();
  assert.equal(isLevelUnlocked(s, 1), true);
  assert.equal(levelLockReason(s, 2), 'not-reached');
  assert.equal(levelLockReason(s, 16), 'volume-locked');
  assert.equal(missingGoldForVolume(s, 2), 10);
});

test('completing levels opens the next one and banks medals', () => {
  let s = defaultSave();
  for (let level = 1; level <= 10; level++) s = completeLevel(s, level, 3);
  assert.equal(s.openLevel, 11);
  assert.equal(goldMedals(s), 10);
  assert.equal(isVolumeUnlocked(s, 2), true);
  // Volume 2 is open by medals, but level 16 still needs progression.
  assert.equal(levelLockReason(s, 16), 'not-reached');
});

test('death loses a life and anchors the regen clock only from full', () => {
  let s = loseLife(defaultSave(), T0);
  assert.equal(s.lives, 4);
  assert.equal(s.livesRecoveryMoment, T0);
  s = loseLife(s, T0 + MIN);
  assert.equal(s.lives, 3);
  assert.equal(s.livesRecoveryMoment, T0); // anchor unchanged
});

test('lives regenerate one per 20 minutes against the anchor', () => {
  let s = loseLife(loseLife(defaultSave(), T0), T0);
  assert.equal(msUntilNextLife(s, T0), 20 * MIN);
  s = applyLifeRegen(s, T0 + 19 * MIN);
  assert.equal(s.lives, 3);
  s = applyLifeRegen(s, T0 + 20 * MIN);
  assert.equal(s.lives, 4);
  s = applyLifeRegen(s, T0 + 90 * MIN);
  assert.equal(s.lives, 5);
  assert.equal(s.livesRecoveryMoment, null);
});

test('empty bar blocks play; rewarded refill restores the whole bar', () => {
  let s = defaultSave();
  for (let i = 0; i < 5; i++) s = loseLife(s, T0);
  assert.equal(hasNoLives(s), true);
  s = refillLives(s);
  assert.equal(s.lives, 5);
  assert.equal(hasNoLives(s), false);
});

test('premium opens everything, stops life loss and suppresses ads', () => {
  const s = grantPremium(loseLife(defaultSave(), T0));
  assert.equal(s.openLevel, 76);
  assert.equal(s.lives, 5);
  assert.equal(isLevelUnlocked(s, 75), true);
  assert.equal(loseLife(s, T0).lives, 5);
  assert.equal(shouldShowInterstitial(s, 30, T0), false);
});

test('interstitials start at level 3 with a 120s cooldown', () => {
  const s = defaultSave();
  assert.equal(shouldShowInterstitial(s, 2, T0), false);
  assert.equal(shouldShowInterstitial(s, 3, T0), true);
  const shown = { ...s, lastInterstitialAt: T0 };
  assert.equal(shouldShowInterstitial(shown, 3, T0 + 60_000), false);
  assert.equal(shouldShowInterstitial(shown, 3, T0 + 120_000), true);
});
