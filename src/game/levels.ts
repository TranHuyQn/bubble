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
  kind: 'ground' | 'ledge' | 'moving';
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

  // Start island.
  platforms.push({ x: 0, y: GROUND_Y, w: 420, kind: 'ground' });
  let cursorX = 420;
  let cursorY = GROUND_Y;

  const segments = 10 + Math.floor(difficulty * 10) + volume;
  for (let i = 0; i < segments; i++) {
    const gap = 60 + rand() * (55 + difficulty * 55); // 60..170, comfortably jumpable
    const rise = (rand() - 0.42) * 150; // ledges drift up and down
    const y = Math.max(170, Math.min(GROUND_Y, cursorY + rise));
    const isGround = y >= GROUND_Y - 4;
    const w = isGround ? 260 + rand() * 320 : 150 + rand() * 170;
    const x = cursorX + gap;
    const moving = volume >= 3 && !isGround && rand() < 0.3;
    platforms.push({
      x,
      y,
      w,
      kind: moving ? 'moving' : isGround ? 'ground' : 'ledge',
      moveRange: moving ? 60 + rand() * 60 : undefined,
      moveSpeed: moving ? 0.7 + rand() * 0.7 : undefined,
      phase: moving ? rand() * Math.PI * 2 : undefined,
    });

    // Pearls: an arc over the gap, plus a row on wide platforms.
    const arcN = 3;
    for (let p = 0; p < arcN; p++) {
      const t = (p + 1) / (arcN + 1);
      pearls.push({
        x: cursorX + gap * t,
        y: Math.min(cursorY, y) - 60 - Math.sin(t * Math.PI) * 55,
        taken: false,
      });
    }
    if (w > 300 && rand() < 0.8) {
      for (let p = 0; p < 3; p++) {
        pearls.push({ x: x + 60 + p * 46, y: y - 44, taken: false });
      }
    }

    // Hazards scale with difficulty; never on the first segments.
    if (i >= 2 && w > 240 && rand() < 0.25 + difficulty * 0.45) {
      const ex = x + 50 + rand() * (w - 130);
      enemies.push({
        x: ex,
        y,
        minX: x + 24,
        maxX: x + w - 56,
        speed: 42 + rand() * 40 + difficulty * 55,
        dir: rand() < 0.5 ? 1 : -1,
        alive: true,
      });
    }
    if (i >= 3 && w > 280 && rand() < 0.18 + difficulty * 0.4) {
      spikes.push({ x: x + 70 + rand() * (w - 190), y, w: 54 });
    }

    cursorX = x + w;
    cursorY = y;
  }

  // Goal island.
  const goalGap = 90;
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
  };
}

/** Platform x at time t (moving platforms oscillate). */
export function platformXAt(p: Platform, tSeconds: number): number {
  if (p.kind !== 'moving' || !p.moveRange || !p.moveSpeed) return p.x;
  return p.x + Math.sin(tSeconds * p.moveSpeed + (p.phase ?? 0)) * p.moveRange;
}
