import { LevelDef, platformXAt } from './levels';

/**
 * Bubble platformer engine — pure, fixed-timestep, unit-testable.
 * The bubble rolls and hops across platforms, stomps crabs, avoids
 * spikes, collects pearls and reaches the flag.
 */

export const PHYSICS = {
  gravity: 1550, // px/s^2
  moveSpeed: 310, // px/s
  jumpVelocity: -810, // px/s
  stompBounce: -600,
  playerRadius: 30,
  coyoteSeconds: 0.16,
  invulnerableSeconds: 1.6,
  killY: 640,
} as const;

export interface Input {
  left: boolean;
  right: boolean;
  jump: boolean;
}

export type GameEvent =
  | 'jump'
  | 'land'
  | 'pearl'
  | 'stomp'
  | 'hurt'
  | 'die'
  | 'win';

export interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  onGround: boolean;
  coyote: number;
  jumpBuffer: number;
  prevJump: boolean;
  invulnerable: number;
  facing: 1 | -1;
  roll: number; // radians, for the rolling visual
}

export interface GameState {
  def: LevelDef;
  player: Player;
  hearts: number;
  checkpoint: { x: number; y: number };
  checkpointIndex: number;
  pearlsCollected: number;
  time: number;
  status: 'playing' | 'won' | 'dead';
  events: GameEvent[];
}

export function createGame(def: LevelDef): GameState {
  // Deep-copy mutable entities so a level can be replayed.
  const copy: LevelDef = {
    ...def,
    platforms: def.platforms.map((p) => ({ ...p })),
    enemies: def.enemies.map((e) => ({ ...e })),
    spikes: def.spikes.map((s) => ({ ...s })),
    pearls: def.pearls.map((p) => ({ ...p })),
    springs: def.springs.map((p) => ({ ...p })),
    hearts: def.hearts.map((p) => ({ ...p })),
  };
  return {
    def: copy,
    player: {
      x: copy.spawn.x,
      y: copy.spawn.y,
      vx: 0,
      vy: 0,
      onGround: false,
      coyote: 0,
      jumpBuffer: 0,
      prevJump: false,
      invulnerable: 0,
      facing: 1,
      roll: 0,
    },
    hearts: 3,
    checkpoint: { ...copy.spawn },
    checkpointIndex: 0,
    pearlsCollected: 0,
    time: 0,
    status: 'playing',
    events: [],
  };
}

const overlapX = (cx: number, r: number, x: number, w: number) =>
  cx + r > x && cx - r < x + w;

function hurt(state: GameState, fromX: number) {
  const p = state.player;
  if (p.invulnerable > 0 || state.status !== 'playing') return;
  state.hearts -= 1;
  p.invulnerable = PHYSICS.invulnerableSeconds;
  p.vy = -380;
  p.vx = (p.x < fromX ? -1 : 1) * 200;
  state.events.push(state.hearts <= 0 ? 'die' : 'hurt');
  if (state.hearts <= 0) state.status = 'dead';
}

/** Advance the simulation by dt seconds (clamped by the caller). */
export function stepGame(state: GameState, input: Input, dt: number): GameState {
  state.events = [];
  if (state.status !== 'playing') return state;
  const p = state.player;
  const r = PHYSICS.playerRadius;
  state.time += dt;
  p.invulnerable = Math.max(0, p.invulnerable - dt);
  p.coyote = Math.max(0, p.coyote - dt);

  // Horizontal movement.
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (dir !== 0) p.facing = dir as 1 | -1;
  const targetVx = dir * PHYSICS.moveSpeed;
  const accel = p.onGround ? 2200 : 1500;
  p.vx += Math.max(-accel * dt, Math.min(accel * dt, targetVx - p.vx));

  // Jump (coyote time + input buffer, like Red Ball: forgiving).
  if (input.jump && !p.prevJump) p.jumpBuffer = 0.14;
  else p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);
  p.prevJump = input.jump;
  if ((input.jump || p.jumpBuffer > 0) && (p.onGround || p.coyote > 0)) {
    p.jumpBuffer = 0;
    p.vy = PHYSICS.jumpVelocity;
    p.onGround = false;
    p.coyote = 0;
    state.events.push('jump');
  }
  // Variable jump height: releasing early cuts the rise.
  if (!input.jump && p.vy < -340) p.vy = -340;

  p.vy = Math.min(950, p.vy + PHYSICS.gravity * dt);

  const prevBottom = p.y + r;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.x = Math.max(r, Math.min(state.def.width - r, p.x));
  p.roll += (p.vx * dt) / r;

  // Platform landing (one-way from above, like classic platformers).
  const wasGround = p.onGround;
  p.onGround = false;
  if (p.vy >= 0) {
    for (const plat of state.def.platforms) {
      const px = platformXAt(plat, state.time);
      if (!overlapX(p.x, r * 0.8, px, plat.w)) continue;
      if (prevBottom <= plat.y + 28 && p.y + r >= plat.y) {
        p.y = plat.y - r;
        p.vy = 0;
        p.onGround = true;
        // Ride moving platforms.
        if (plat.kind === 'moving') {
          p.x += platformXAt(plat, state.time) - platformXAt(plat, state.time - dt);
        }
        break;
      }
    }
  }
  if (p.onGround && !wasGround) state.events.push('land');
  if (wasGround && !p.onGround && p.vy >= 0) p.coyote = PHYSICS.coyoteSeconds;

  // Enemies patrol; stomp from above, hurt from the side.
  for (const e of state.def.enemies) {
    if (!e.alive) continue;
    e.x += e.dir * e.speed * dt;
    if (e.x < e.minX) {
      e.x = e.minX;
      e.dir = 1;
    } else if (e.x > e.maxX) {
      e.x = e.maxX;
      e.dir = -1;
    }
    const dx = Math.abs(p.x - (e.x + 16));
    const dy = p.y + r - e.y; // feet relative to enemy's platform top
    if (dx < r + 14 && dy > -46 && dy < 10) {
      if (p.vy > 60 && dy < -14) {
        e.alive = false;
        p.vy = input.jump ? PHYSICS.jumpVelocity * 0.9 : PHYSICS.stompBounce;
        state.events.push('stomp');
      } else {
        hurt(state, e.x + 16);
      }
    }
  }

  // Spikes.
  for (const s of state.def.spikes) {
    if (overlapX(p.x, r * 0.7, s.x, s.w) && p.y + r > s.y - 16 && p.y + r < s.y + 12) {
      hurt(state, s.x + s.w / 2);
    }
  }

  // Springs: big Red Ball-style bounce.
  for (const sp of state.def.springs) {
    if (Math.abs(p.x - sp.x) < 34 && p.y + r > sp.y - 26 && p.y + r < sp.y + 16 && p.vy >= -100) {
      p.vy = -1180;
      p.onGround = false;
      state.events.push('jump');
    }
  }
  // Heart pickups.
  for (const h of state.def.hearts) {
    if (!h.taken && Math.abs(p.x - h.x) < 44 && Math.abs(p.y - h.y) < 52) {
      h.taken = true;
      state.hearts = Math.min(5, state.hearts + 1);
      state.events.push('pearl');
    }
  }

  // Pearls.
  for (const pearl of state.def.pearls) {
    if (pearl.taken) continue;
    const dx = p.x - pearl.x;
    const dy = p.y - pearl.y;
    if (dx * dx + dy * dy < (r + 14) * (r + 14)) {
      pearl.taken = true;
      state.pearlsCollected += 1;
      state.events.push('pearl');
    }
  }

  // Frequent checkpoints (Red Ball-style): every ~700px of safe ground,
  // so a fall respawns nearby instead of replaying half the level.
  if (p.onGround && p.x - state.checkpoint.x > 700) {
    state.checkpointIndex += 1;
    state.checkpoint = { x: p.x, y: p.y };
  }

  // Fell into the water: lose a heart and respawn at the checkpoint.
  if (p.y - r > PHYSICS.killY) {
    state.hearts -= 1;
    if (state.hearts <= 0) {
      state.status = 'dead';
      state.events.push('die');
    } else {
      p.x = state.checkpoint.x;
      p.y = state.checkpoint.y;
      p.vx = 0;
      p.vy = 0;
      p.invulnerable = PHYSICS.invulnerableSeconds;
      state.events.push('hurt');
    }
  } else if (p.x >= state.def.goalX && Math.abs(p.y + r - state.def.goalY) < 90) {
    state.status = 'won';
    state.events.push('win');
  }

  return state;
}

/** Medal from performance: hearts kept + pearl share. */
export function medalFor(state: GameState): 1 | 2 | 3 {
  const total = state.def.pearls.length || 1;
  const share = state.pearlsCollected / total;
  if (state.hearts >= 3 && share >= 0.5) return 3;
  if (state.hearts >= 2 || share >= 0.6) return 2;
  return 1;
}
