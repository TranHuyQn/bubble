import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DEFAULT_CONFIG, VOLUME_NAMES } from '../config';
import {
  applyLifeRegen,
  completeLevel,
  defaultSave,
  goldMedals,
  grantPremium,
  hasNoLives,
  isVolumeUnlocked,
  levelLockReason,
  loseLife,
  Medal,
  missingGoldForVolume,
  msUntilNextLife,
  refillLives,
  SaveState,
  shouldShowInterstitial,
  volumeOfLevel,
} from '../core';
import { mockAds, mockStore } from '../services';
import { clearSave, loadSave, storeSave } from '../storage';

const CFG = DEFAULT_CONFIG;
const fmtCountdown = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

type Sheet = 'none' | 'lives' | 'premium' | 'volume';

interface Run {
  level: number;
  hearts: number;
  pearls: number;
  goal: number;
  startedAt: number;
  pearlPos: { x: number; y: number };
  spikePos: { x: number; y: number };
}

const randPos = () => ({ x: 8 + Math.random() * 76, y: 10 + Math.random() * 68 });

export default function Home() {
  const [save, setSave] = useState<SaveState | null>(null);
  const [now, setNow] = useState(Date.now());
  const [volume, setVolume] = useState(1);
  const [sheet, setSheet] = useState<Sheet>('none');
  const [run, setRun] = useState<Run | null>(null);
  const [busy, setBusy] = useState(false);
  const [price, setPrice] = useState(CFG.premiumFallbackPrice);
  const saveRef = useRef<SaveState | null>(null);

  const commit = useCallback((next: SaveState) => {
    saveRef.current = next;
    setSave(next);
    void storeSave(next);
  }, []);

  useEffect(() => {
    void (async () => {
      const loaded = applyLifeRegen(await loadSave(), Date.now(), CFG);
      commit(loaded);
      setPrice(await mockStore.priceString());
    })();
  }, [commit]);

  // Regen ticker: the anchor timestamp does the real work; this only
  // re-renders the countdown and banks lives as they come due.
  useEffect(() => {
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      const cur = saveRef.current;
      if (cur) {
        const next = applyLifeRegen(cur, t, CFG);
        if (next !== cur) commit(next);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [commit]);

  const levels = useMemo(() => {
    const start = (volume - 1) * CFG.levelsPerVolume + 1;
    return Array.from({ length: CFG.levelsPerVolume }, (_, i) => start + i);
  }, [volume]);

  if (!save) {
    return (
      <SafeAreaView style={styles.screen}>
        <ActivityIndicator color="#7dd3fc" style={{ marginTop: 80 }} />
      </SafeAreaView>
    );
  }

  const nextLifeMs = msUntilNextLife(save, now, CFG);

  const startLevel = (level: number) => {
    const reason = levelLockReason(save, level, CFG);
    if (reason === 'volume-locked') return setSheet('volume');
    if (reason === 'not-reached') return;
    if (hasNoLives(save)) return setSheet('lives');
    setRun({
      level,
      hearts: 3,
      pearls: 0,
      goal: 5 + Math.floor(level / 10),
      startedAt: Date.now(),
      pearlPos: randPos(),
      spikePos: randPos(),
    });
  };

  const finishRun = async (won: boolean, heartsLeft: number) => {
    if (!run) return;
    const level = run.level;
    setRun(null);
    if (!won) {
      const next = loseLife(save, Date.now(), CFG);
      commit(next);
      if (hasNoLives(next)) setSheet('lives');
      return;
    }
    const medal = (heartsLeft >= 3 ? 3 : heartsLeft === 2 ? 2 : 1) as Medal;
    let next = completeLevel(save, level, medal, CFG);
    if (shouldShowInterstitial(next, level, Date.now(), CFG)) {
      await mockAds.showInterstitial();
      next = { ...next, lastInterstitialAt: Date.now() };
    }
    commit(next);
    Alert.alert('Level complete', `Medal: ${'★'.repeat(medal)}${'☆'.repeat(3 - medal)}`);
  };

  const tapPearl = () => {
    if (!run) return;
    const pearls = run.pearls + 1;
    if (pearls >= run.goal) void finishRun(true, run.hearts);
    else setRun({ ...run, pearls, pearlPos: randPos(), spikePos: randPos() });
  };

  const tapSpike = () => {
    if (!run) return;
    const hearts = run.hearts - 1;
    if (hearts <= 0) void finishRun(false, 0);
    else setRun({ ...run, hearts, spikePos: randPos() });
  };

  const watchRewarded = async () => {
    setBusy(true);
    const earned = await mockAds.showRewarded();
    setBusy(false);
    if (earned) {
      commit(refillLives(save, CFG));
      setSheet('none');
    }
  };

  const buyPremium = async () => {
    setBusy(true);
    const result = await mockStore.purchasePremium();
    setBusy(false);
    if (result.ok && result.receipt && mockStore.validateReceipt(result.receipt, result.productId)) {
      commit(grantPremium(save, CFG));
      setSheet('none');
      Alert.alert('Premium unlocked', 'All levels open, unlimited lives, no ads.');
    } else {
      Alert.alert('Purchase failed', result.message ?? 'Receipt could not be validated.');
    }
  };

  const restorePremium = async () => {
    setBusy(true);
    const result = await mockStore.restorePremium();
    setBusy(false);
    if (result.ok) {
      commit(grantPremium(save, CFG));
      setSheet('none');
    } else {
      Alert.alert('Restore', result.message ?? 'Nothing to restore.');
    }
  };

  if (run) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <Text style={styles.title}>Level {run.level}</Text>
          <Text style={styles.meta}>
            {'♥'.repeat(run.hearts)} · Pearls {run.pearls}/{run.goal}
          </Text>
        </View>
        <Text style={styles.hint}>Tap the pearl. Avoid the spike.</Text>
        <View style={styles.arena}>
          <Pressable
            onPress={tapPearl}
            style={[styles.pearl, { left: `${run.pearlPos.x}%`, top: `${run.pearlPos.y}%` }]}
          >
            <Text style={styles.pearlText}>●</Text>
          </Pressable>
          <Pressable
            onPress={tapSpike}
            style={[styles.spike, { left: `${run.spikePos.x}%`, top: `${run.spikePos.y}%` }]}
          >
            <Text style={styles.spikeText}>▲</Text>
          </Pressable>
        </View>
        <Pressable style={styles.secondaryBtn} onPress={() => setRun(null)}>
          <Text style={styles.secondaryText}>Quit level</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>Bubble</Text>
          <Pressable onPress={() => setSheet(save.premiumUnlocked ? 'none' : 'premium')}>
            <Text style={styles.premiumBadge}>{save.premiumUnlocked ? 'PREMIUM' : 'Go Premium'}</Text>
          </Pressable>
        </View>

        <Pressable style={styles.livesBar} onPress={() => !save.premiumUnlocked && setSheet('lives')}>
          <Text style={styles.livesText}>
            {save.premiumUnlocked
              ? '♥ Unlimited lives'
              : `♥ ${save.lives}/${CFG.fullLives}` +
                (nextLifeMs != null ? ` · next in ${fmtCountdown(nextLifeMs)}` : '')}
          </Text>
          <Text style={styles.meta}>★ Gold medals: {goldMedals(save)}</Text>
        </Pressable>

        <View style={styles.volumeRow}>
          {VOLUME_NAMES.map((name, i) => {
            const v = i + 1;
            const unlocked = isVolumeUnlocked(save, v, CFG);
            return (
              <Pressable
                key={name}
                onPress={() => setVolume(v)}
                style={[styles.volumeTab, volume === v && styles.volumeTabActive]}
              >
                <Text style={styles.volumeText}>
                  {unlocked ? '' : '🔒 '}
                  {v}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.volumeName}>
          {VOLUME_NAMES[volume - 1]}
          {!isVolumeUnlocked(save, volume, CFG)
            ? ` — needs ${missingGoldForVolume(save, volume, CFG)} more gold medals`
            : ''}
        </Text>

        <View style={styles.grid}>
          {levels.map((level) => {
            const reason = levelLockReason(save, level, CFG);
            const medal = save.medals[level - 1] ?? 0;
            return (
              <Pressable
                key={level}
                onPress={() => startLevel(level)}
                style={[styles.levelBtn, reason !== 'open' && styles.levelLocked]}
              >
                <Text style={styles.levelText}>{reason === 'open' ? level : '🔒'}</Text>
                <Text style={styles.medalText}>{medal ? '★'.repeat(medal) : ' '}</Text>
              </Pressable>
            );
          })}
        </View>

        {__DEV__ && (
          <View style={styles.devBox}>
            <Text style={styles.meta}>Dev tools</Text>
            <View style={styles.devRow}>
              <Pressable
                style={styles.devBtn}
                onPress={() => {
                  let s = save;
                  for (let l = 1; l <= 15; l++) s = completeLevel(s, l, 3, CFG);
                  commit(s);
                }}
              >
                <Text style={styles.devText}>Gold ×15</Text>
              </Pressable>
              <Pressable
                style={styles.devBtn}
                onPress={() => commit(applyLifeRegen(save, Date.now() + 20 * 60_000, CFG))}
              >
                <Text style={styles.devText}>+20 min</Text>
              </Pressable>
              <Pressable
                style={styles.devBtn}
                onPress={async () => {
                  await clearSave();
                  commit(defaultSave());
                }}
              >
                <Text style={styles.devText}>Reset save</Text>
              </Pressable>
            </View>
          </View>
        )}
      </ScrollView>

      <Modal visible={sheet !== 'none'} transparent animationType="slide">
        <View style={styles.sheetBackdrop}>
          <View style={styles.sheet}>
            {sheet === 'lives' && (
              <>
                <Text style={styles.sheetTitle}>Out of lives</Text>
                <Text style={styles.sheetBody}>
                  {nextLifeMs != null
                    ? `Next life in ${fmtCountdown(nextLifeMs)}.`
                    : 'Your lives are refilling.'}
                </Text>
                <Pressable style={styles.primaryBtn} onPress={watchRewarded} disabled={busy}>
                  <Text style={styles.primaryText}>
                    {busy ? 'Showing ad…' : `Watch ad — refill all ${CFG.fullLives} lives`}
                  </Text>
                </Pressable>
                <Pressable style={styles.secondaryBtn} onPress={() => setSheet('premium')}>
                  <Text style={styles.secondaryText}>Go Premium — never wait</Text>
                </Pressable>
              </>
            )}
            {sheet === 'premium' && (
              <>
                <Text style={styles.sheetTitle}>Bubble Premium</Text>
                <Text style={styles.sheetBody}>
                  One purchase ({price}): all {CFG.totalLevels} levels open, unlimited lives, no
                  ads. No subscription.
                </Text>
                <Pressable style={styles.primaryBtn} onPress={buyPremium} disabled={busy}>
                  <Text style={styles.primaryText}>{busy ? 'Processing…' : `Unlock for ${price}`}</Text>
                </Pressable>
                <Pressable style={styles.secondaryBtn} onPress={restorePremium} disabled={busy}>
                  <Text style={styles.secondaryText}>Restore purchase</Text>
                </Pressable>
              </>
            )}
            {sheet === 'volume' && (
              <>
                <Text style={styles.sheetTitle}>{VOLUME_NAMES[volume - 1]} is locked</Text>
                <Text style={styles.sheetBody}>
                  Earn {missingGoldForVolume(save, volume, CFG)} more gold medals to open this
                  volume — or unlock everything with Premium.
                </Text>
                <Pressable style={styles.primaryBtn} onPress={() => setSheet('premium')}>
                  <Text style={styles.primaryText}>Go Premium</Text>
                </Pressable>
              </>
            )}
            <Pressable style={styles.secondaryBtn} onPress={() => setSheet('none')}>
              <Text style={styles.secondaryText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#082f49' },
  content: { padding: 20, gap: 16 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20 },
  title: { color: '#f0f9ff', fontSize: 32, fontWeight: '800' },
  meta: { color: '#bae6fd', fontSize: 14 },
  hint: { color: '#bae6fd', textAlign: 'center' },
  premiumBadge: {
    color: '#082f49',
    backgroundColor: '#facc15',
    fontWeight: '800',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  livesBar: {
    backgroundColor: '#0c4a6e',
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  livesText: { color: '#f0f9ff', fontSize: 16, fontWeight: '700' },
  volumeRow: { flexDirection: 'row', gap: 8 },
  volumeTab: {
    flex: 1,
    backgroundColor: '#0c4a6e',
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  volumeTabActive: { backgroundColor: '#0284c7' },
  volumeText: { color: '#f0f9ff', fontWeight: '700' },
  volumeName: { color: '#e0f2fe', fontSize: 16, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  levelBtn: {
    width: '18%',
    aspectRatio: 0.9,
    backgroundColor: '#38bdf8',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelLocked: { backgroundColor: '#155e75', opacity: 0.65 },
  levelText: { color: '#082f49', fontSize: 18, fontWeight: '800' },
  medalText: { color: '#facc15', fontSize: 11 },
  arena: { flex: 1, margin: 20, backgroundColor: '#0c4a6e', borderRadius: 24, overflow: 'hidden' },
  pearl: { position: 'absolute', width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  pearlText: { color: '#fef9c3', fontSize: 44 },
  spike: { position: 'absolute', width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  spikeText: { color: '#f87171', fontSize: 40 },
  primaryBtn: { backgroundColor: '#facc15', borderRadius: 14, padding: 16, alignItems: 'center' },
  primaryText: { color: '#082f49', fontWeight: '800', fontSize: 16 },
  secondaryBtn: { padding: 14, alignItems: 'center' },
  secondaryText: { color: '#bae6fd', fontWeight: '600' },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: '#0c4a6e', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, gap: 14 },
  sheetTitle: { color: '#f0f9ff', fontSize: 24, fontWeight: '800' },
  sheetBody: { color: '#bae6fd', fontSize: 15, lineHeight: 21 },
  devBox: { borderWidth: 1, borderColor: '#155e75', borderRadius: 16, padding: 14, gap: 10 },
  devRow: { flexDirection: 'row', gap: 8 },
  devBtn: { flex: 1, backgroundColor: '#155e75', borderRadius: 10, padding: 10, alignItems: 'center' },
  devText: { color: '#e0f2fe', fontWeight: '600' },
});
