/**
 * Bubble level definitions — original, generated from a per-level seed.
 *
 * A level is a chain of platforms the bubble hops across: ground chunks
 * and floating ledges, pearls to collect, spike patches and patrolling
 * crabs to avoid (or stomp), and a flag at the end. Spacing is bounded
 * so every hop is physically reachable with the engine's jump.
 */

export interface Platform {
  x: number;
  y: number; // top surface
  w: number;
  kind: 'ground' | 'ledge' | 'moving' | 'crate';
  /** Moving platforms oscillate horizontally around x. */
  moveRange?: number;
  moveSpeed?: number;
  phase?: number;
}

export interface Enemy {
  x: number;
  y: number; // platform top it walks on
  minX: number;
  maxX: number;
  speed: number;
  dir: 1 | -1;
  alive: boolean;
}

export interface Spike {
  x: number;
  y: number; // platform top
  w: number;
}

export interface Spring { x: number; y: number }
export interface HeartPickup { x: number; y: number; taken: boolean }
export interface Pearl {
  x: number;
  y: number;
  taken: boolean;
}

export interface LevelDef {
  level: number;
  volume: number;
  width: number;
  spawn: { x: number; y: number };
  goalX: number;
  goalY: number;
  platforms: Platform[];
  enemies: Enemy[];
  spikes: Spike[];
  pearls: Pearl[];
  springs: Spring[];
  hearts: HeartPickup[];
}

/** Deterministic PRNG so a level is identical on every device. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const GROUND_Y = 420;

export function generateLevel(level: number): LevelDef {
  const volume = Math.ceil(level / 15);
  const rand = mulberry32(level * 2654435761);
  const difficulty = (level - 1) / 74; // 0..1 across the game

  const platforms: Platform[] = [];
  const enemies: Enemy[] = [];
  const spikes: Spike[] = [];
  const pearls: Pearl[] = [];
  const springs: Spring[] = [];
  const hearts: HeartPickup[] = [];

  // Start island.
  platforms.push({ x: 0, y: GROUND_Y, w: 420, kind: 'ground' });
  let cursorX = 420;
  let cursorY = GROUND_Y;

  const segments = 8 + Math.floor(difficulty * 5) + volume;
  for (let i = 0; i < segments; i++) {
    // Red Ball-style: mostly continuous ground, gentle height changes,
    // short gaps. Floating ledges are optional pearl detours, never the
    // only way forward.
    const gap = i % 3 === 2 ? 55 + rand() * (35 + difficulty * 45) : 0;
    const y = Math.max(330, Math.min(GROUND_Y + 20, cursorY + (rand() - 0.5) * 90));
    const w = 320 + rand() * 220;
    const x = cursorX + gap;
    platforms.push({ x, y, w, kind: 'ground' });

    if (gap > 0) {
      for (let pIdx = 0; pIdx < 3; pIdx++) {
        const t = (pIdx + 1) / 4;
        pearls.push({ x: cursorX + gap * t, y: Math.min(cursorY, y) - 70 - Math.sin(t * Math.PI) * 50, taken: false });
      }
    }
    // Pearl row on the ground + optional ledge above with more pearls.
    for (let pIdx = 0; pIdx < 4; pIdx++) pearls.push({ x: x + 70 + pIdx * 48, y: y - 52, taken: false });
    if (rand() < 0.55) {
      const lx = x + 90 + rand() * (w - 320);
      const ly = y - 150;
      const moving = volume >= 3 && rand() < 0.35;
      platforms.push({ x: lx, y: ly, w: 190, kind: moving ? 'moving' : 'ledge',
        moveRange: moving ? 55 : undefined, moveSpeed: moving ? 0.8 : undefined, phase: rand() * 6.28 });
      for (let pIdx = 0; pIdx < 3; pIdx++) pearls.push({ x: lx + 35 + pIdx * 55, y: ly - 46, taken: false });
    }
    if (i >= 2 && rand() < 0.3 + difficulty * 0.35) {
      const ex = x + 90 + rand() * (w - 220);
      enemies.push({ x: ex, y, minX: x + 40, maxX: x + w - 70,
        speed: 34 + rand() * 26 + difficulty * 36, dir: rand() < 0.5 ? 1 : -1, alive: true });
    }
    if (i >= 1 && rand() < 0.4) springs.push({ x: x + w - 70, y });
    if (i >= 2 && rand() < 0.35) platforms.push({ x: x + 140 + rand() * (w - 300), y: y - 64, w: 64, kind: 'crate' });
    if (i === Math.floor(segments / 2)) hearts.push({ x: x + w / 2, y: y - 90, taken: false });
    if (i >= 4 && rand() < 0.12 + difficulty * 0.3) {
      spikes.push({ x: x + 120 + rand() * (w - 280), y, w: 50 });
    }
    cursorX = x + w;
    cursorY = y;
  }

  // Goal island.
  const goalGap = 70;
  const goalPlatform: Platform = {
    x: cursorX + goalGap,
    y: GROUND_Y,
    w: 460,
    kind: 'ground',
  };
  platforms.push(goalPlatform);
  for (let p = 0; p < 3; p++) {
    pearls.push({ x: goalPlatform.x + 70 + p * 46, y: GROUND_Y - 44, taken: false });
  }

  return {
    level,
    volume,
    width: goalPlatform.x + goalPlatform.w,
    spawn: { x: 90, y: GROUND_Y - 40 },
    goalX: goalPlatform.x + 300,
    goalY: GROUND_Y,
    platforms,
    enemies,
    spikes,
    pearls,
    springs,
    hearts,
  };
}

/** Platform x at time t (moving platforms oscillate). */
export function platformXAt(p: Platform, tSeconds: number): number {
  if (p.kind !== 'moving' || !p.moveRange || !p.moveSpeed) return p.x;
  return p.x + Math.sin(tSeconds * p.moveSpeed + (p.phase ?? 0)) * p.moveRange;
}
