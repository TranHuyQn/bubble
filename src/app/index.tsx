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

import { DEFAULT_CONFIG, FREE_PLAY, VOLUME_NAMES } from '../config';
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
import GameScreen from '../components/GameScreen';
import { LinearGradient } from 'expo-linear-gradient';
import { mockAds, mockStore } from '../services';
import { playSfx, startMusic } from '../sound';
import { clearSave, loadSave, storeSave } from '../storage';
import { onBubbleKey, setGameKeysActive } from '../../modules/bubble-keys/src';

const CFG = DEFAULT_CONFIG;
const fmtCountdown = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

type Sheet = 'none' | 'lives' | 'premium' | 'volume';


export default function Home() {
  const [save, setSave] = useState<SaveState | null>(null);
  const [now, setNow] = useState(Date.now());
  const [volume, setVolume] = useState(1);
  const [sheet, setSheet] = useState<Sheet>('none');
  const [playingLevel, setPlayingLevel] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [price, setPrice] = useState(CFG.premiumFallbackPrice);
  const saveRef = useRef<SaveState | null>(null);
  const [focused, setFocused] = useState(0); // TV D-pad focus in level grid
  const [result, setResult] = useState<null | { win: boolean; medal: number; pearls: number; total: number; level: number }>(null);
  const [resultFocus, setResultFocus] = useState(0);
  const uiRef = useRef({ focused: 0, volume: 1, playing: null as number | null, result: null as null | { win: boolean; level: number }, resultFocus: 0 });
  uiRef.current = { focused, volume, playing: playingLevel, result, resultFocus };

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

  useEffect(() => {
    setGameKeysActive(true);
    const off = onBubbleKey((e) => {
      if (e.action !== 'down') return;
      const ui = uiRef.current;
      if (ui.playing != null) return; // GameScreen handles keys
      if (ui.result) {
        if (e.key === 'left' || e.key === 'right') setResultFocus((f) => (f === 0 ? 1 : 0));
        if (e.key === 'ok') {
          const lvl = ui.result.level;
          setResult(null);
          if (ui.resultFocus === 0) startLevel(ui.result.win ? Math.min(75, lvl + 1) : lvl);
        }
        if (e.key === 'back') setResult(null);
        return;
      }
      const cols = 5;
      if (e.key === 'left') {
        if (ui.focused % cols === 0 && ui.volume > 1) { setVolume(ui.volume - 1); setFocused(ui.focused + cols - 1); }
        else setFocused(Math.max(0, ui.focused - 1));
      }
      if (e.key === 'right') {
        if (ui.focused % cols === cols - 1 && ui.volume < 5) { setVolume(ui.volume + 1); setFocused(ui.focused - cols + 1); }
        else setFocused(Math.min(14, ui.focused + 1));
      }
      if (e.key === 'jump') setFocused(Math.max(0, ui.focused - cols));
      if (e.key === 'ok' && e.repeat === 0) {
        startLevel((ui.volume - 1) * CFG.levelsPerVolume + ui.focused + 1);
      }
      if (e.key === 'down') setFocused(Math.min(14, ui.focused + cols));
    });
    return () => { off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [save]);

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
    playSfx('click');
    startMusic();
    if (!FREE_PLAY) {
      const reason = FREE_PLAY ? 'open' : levelLockReason(save, level, CFG);
      if (reason === 'volume-locked') return setSheet('volume');
      if (reason === 'not-reached') return;
      if (hasNoLives(save)) return setSheet('lives');
    }
    setPlayingLevel(level);
  };

  const handleWin = async (medal: Medal, pearls: number, totalPearls: number) => {
    const level = playingLevel ?? 1;
    setPlayingLevel(null);
    let next = completeLevel(save, level, medal, CFG);
    if (!FREE_PLAY && shouldShowInterstitial(next, level, Date.now(), CFG)) {
      await mockAds.showInterstitial();
      next = { ...next, lastInterstitialAt: Date.now() };
    }
    commit(next);
    setResultFocus(0);
    setResult({ win: true, medal, pearls, total: totalPearls, level });
  };

  const handleDie = () => {
    const level = playingLevel ?? 1;
    setPlayingLevel(null);
    setResultFocus(0);
    setResult({ win: false, medal: 0, pearls: 0, total: 0, level });
    if (FREE_PLAY) return;
    const next = loseLife(save, Date.now(), CFG);
    commit(next);
    if (hasNoLives(next)) setSheet('lives');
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
      playSfx('unlock');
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

  if (playingLevel != null) {
    return (
      <SafeAreaView style={styles.screen}>
        <GameScreen
          level={playingLevel}
          onWin={handleWin}
          onDie={handleDie}
          onQuit={() => setPlayingLevel(null)}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <LinearGradient colors={['#38bdf8', '#bae6fd', '#dcfce7']} style={StyleSheet.absoluteFill} />
      <Text style={{ position: 'absolute', left: 30, top: 26, fontSize: 44 }}>☁️</Text>
      <Text style={{ position: 'absolute', right: 60, top: 40, fontSize: 36 }}>☁️</Text>
      <Text style={{ position: 'absolute', right: 26, bottom: 18, fontSize: 54 }}>🌳</Text>
      <Text style={{ position: 'absolute', left: 22, bottom: 14, fontSize: 46 }}>🌲</Text>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>🫧 Bubble</Text>
          {!FREE_PLAY && (<Pressable onPress={() => setSheet(save.premiumUnlocked ? 'none' : 'premium')}>
            <Text style={styles.premiumBadge}>{save.premiumUnlocked ? 'PREMIUM' : 'Go Premium'}</Text>
          </Pressable>)}
        </View>

        {!FREE_PLAY && (<Pressable style={styles.livesBar} onPress={() => !save.premiumUnlocked && setSheet('lives')}>
          <Text style={styles.livesText}>
            {save.premiumUnlocked
              ? '♥ Unlimited lives'
              : `♥ ${save.lives}/${CFG.fullLives}` +
                (nextLifeMs != null ? ` · next in ${fmtCountdown(nextLifeMs)}` : '')}
          </Text>
          <Text style={styles.meta}>★ Gold medals: {goldMedals(save)}</Text>
        </Pressable>)}

        <View style={styles.volumeRow}>
          {VOLUME_NAMES.map((name, i) => {
            const v = i + 1;
            const unlocked = FREE_PLAY || isVolumeUnlocked(save, v, CFG);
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
          {!FREE_PLAY && !isVolumeUnlocked(save, volume, CFG)
            ? ` — needs ${missingGoldForVolume(save, volume, CFG)} more gold medals`
            : ''}
        </Text>

        <View style={styles.grid}>
          {levels.map((level, idx) => {
            const reason = FREE_PLAY ? 'open' : levelLockReason(save, level, CFG);
            const medal = save.medals[level - 1] ?? 0;
            return (
              <Pressable
                key={level}
                onPress={() => { setFocused(idx); startLevel(level); }}
                style={[styles.levelBtn, reason !== 'open' && styles.levelLocked, idx === focused && styles.levelFocused]}
              >
                <Text style={styles.levelText}>{reason === 'open' ? level : '🔒'}</Text>
                <Text style={styles.medalText}>{medal ? '★'.repeat(medal) : ' '}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.hint}>◀ ▶ ▲ ▼ chọn màn · OK chơi · ◀▶ ở mép để đổi volume</Text>

        {result && (
          <View style={styles.resultOverlay}>
            <Text style={styles.resultTitle}>{result.win ? '🎉 Qua màn!' : '💔 Thua rồi'}</Text>
            {result.win && (
              <Text style={styles.resultBody}>
                {'★'.repeat(result.medal)}{'☆'.repeat(3 - result.medal)} · Ngọc {result.pearls}/{result.total}
              </Text>
            )}
            <View style={styles.resultRow}>
              <Pressable style={[styles.resultBtn, resultFocus === 0 && styles.resultBtnFocused]}
                onPress={() => { const l = result.level; setResult(null); startLevel(result.win ? Math.min(75, l + 1) : l); }}>
                <Text style={styles.resultBtnText}>{result.win ? '▶ Màn tiếp' : '↻ Chơi lại'}</Text>
              </Pressable>
              <Pressable style={[styles.resultBtn, resultFocus === 1 && styles.resultBtnFocused]}
                onPress={() => setResult(null)}>
                <Text style={styles.resultBtnText}>☰ Chọn màn</Text>
              </Pressable>
            </View>
          </View>
        )}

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
  content: { padding: 28, gap: 14, alignItems: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20 },
  title: { color: '#0369a1', fontSize: 52, fontWeight: '900', textShadowColor: '#ffffff', textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 0 },
  meta: { color: '#bae6fd', fontSize: 14 },
  hint: { color: '#075985', textAlign: 'center', fontSize: 18, fontWeight: '700', backgroundColor: 'rgba(255,255,255,0.65)', paddingHorizontal: 18, paddingVertical: 8, borderRadius: 999, overflow: 'hidden' },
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
  volumeRow: { flexDirection: 'row', gap: 10, width: '70%' },
  volumeTab: {
    flex: 1,
    backgroundColor: '#0c4a6e',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  volumeTabActive: { backgroundColor: '#0284c7' },
  volumeText: { color: '#f0f9ff', fontWeight: '800', fontSize: 20 },
  volumeName: { color: '#075985', fontSize: 24, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, width: '78%', justifyContent: 'center' },
  levelBtn: {
    width: '17%',
    aspectRatio: 1.15,
    backgroundColor: '#ffffff',
    borderRadius: 18,
    borderBottomWidth: 6,
    borderBottomColor: '#0284c7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  levelLocked: { backgroundColor: '#155e75', opacity: 0.65 },
  levelText: { color: '#082f49', fontSize: 30, fontWeight: '800' },
  levelFocused: { borderWidth: 5, borderColor: '#facc15', backgroundColor: '#7dd3fc', transform: [{ scale: 1.12 }] },
  medalText: { color: '#f59e0b', fontSize: 16 },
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
  resultOverlay: { position: 'absolute', top: '22%', alignSelf: 'center', backgroundColor: 'rgba(8,47,73,0.96)', borderRadius: 28, padding: 36, alignItems: 'center', gap: 16, borderWidth: 3, borderColor: '#38bdf8', zIndex: 10 },
  resultTitle: { color: '#f0f9ff', fontSize: 40, fontWeight: '800' },
  resultBody: { color: '#facc15', fontSize: 26, fontWeight: '700' },
  resultRow: { flexDirection: 'row', gap: 16 },
  resultBtn: { backgroundColor: '#155e75', borderRadius: 16, paddingVertical: 16, paddingHorizontal: 28 },
  resultBtnFocused: { backgroundColor: '#facc15', transform: [{ scale: 1.1 }] },
  resultBtnText: { color: '#082f49', fontSize: 22, fontWeight: '800' },
  devBox: { borderWidth: 1, borderColor: '#155e75', borderRadius: 16, padding: 14, gap: 10 },
  devRow: { flexDirection: 'row', gap: 8 },
  devBtn: { flex: 1, backgroundColor: '#155e75', borderRadius: 10, padding: 10, alignItems: 'center' },
  devText: { color: '#e0f2fe', fontWeight: '600' },
});
