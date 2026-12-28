import { createAudioPlayer, setAudioModeAsync, AudioPlayer } from 'expo-audio';

/**
 * All sounds are original, synthesized for Bubble (see assets/sounds).
 * SFX players are pooled per effect so rapid repeats can overlap.
 */

export type SfxName =
  | 'jump'
  | 'land'
  | 'pearl'
  | 'stomp'
  | 'hurt'
  | 'click'
  | 'win'
  | 'lose'
  | 'unlock';

const SOURCES: Record<SfxName, number> = {
  jump: require('../assets/sounds/jump.wav'),
  land: require('../assets/sounds/land.wav'),
  pearl: require('../assets/sounds/pearl.wav'),
  stomp: require('../assets/sounds/stomp.wav'),
  hurt: require('../assets/sounds/hurt.wav'),
  click: require('../assets/sounds/click.wav'),
  win: require('../assets/sounds/win.wav'),
  lose: require('../assets/sounds/lose.wav'),
  unlock: require('../assets/sounds/unlock.wav'),
};

let muted = false;
let players: Partial<Record<SfxName, AudioPlayer[]>> = {};
let music: AudioPlayer | null = null;
let started = false;

export function isMuted() {
  return muted;
}

export function setMuted(value: boolean) {
  muted = value;
  if (music) music.volume = value ? 0 : 0.5;
}

async function ensureStarted() {
  if (started) return;
  started = true;
  try {
    await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false });
  } catch {
    // Audio mode is best-effort; playback still works on most devices.
  }
  for (const name of Object.keys(SOURCES) as SfxName[]) {
    players[name] = [createAudioPlayer(SOURCES[name]), createAudioPlayer(SOURCES[name])];
  }
  music = createAudioPlayer(require('../assets/sounds/music.wav'));
  music.loop = true;
  music.volume = muted ? 0 : 0.5;
}

export function playSfx(name: SfxName) {
  if (muted) return;
  void ensureStarted().then(() => {
    const pool = players[name];
    if (!pool) return;
    const player = pool.find((p) => !p.playing) ?? pool[0];
    try {
      player.seekTo(0);
      player.play();
    } catch {
      // Ignore transient audio errors; gameplay must never crash on sound.
    }
  });
}

export function startMusic() {
  void ensureStarted().then(() => {
    try {
      if (music && !music.playing) music.play();
    } catch {
      // best effort
    }
  });
}

export function stopMusic() {
  try {
    music?.pause();
  } catch {
    // best effort
  }
}
