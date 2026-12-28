import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGame, medalFor, PHYSICS, stepGame } from './engine';
import { generateLevel, GROUND_Y } from './levels';

const DT = 1 / 60;
const idle = { left: false, right: false, jump: false };

function run(state: ReturnType<typeof createGame>, input = idle, seconds = 1) {
  for (let i = 0; i < seconds / DT; i++) stepGame(state, input, DT);
  return state;
}

test('all 75 levels generate with reachable hops and a goal', () => {
  for (let level = 1; level <= 75; level++) {
    const def = generateLevel(level);
    assert.ok(def.platforms.length >= 12, `level ${level} platforms`);
    assert.ok(def.pearls.length >= 20, `level ${level} pearls`);
    assert.ok(def.goalX < def.width);
    const ground = def.platforms.filter((pl) => pl.kind === 'ground');
    for (let i = 1; i < ground.length; i++) {
      const prev = ground[i - 1];
      const cur = ground[i];
      const gap = cur.x - (prev.x + prev.w);
      // Max jump distance at full speed is ~245px; keep a safety margin.
      assert.ok(gap < 230, `level ${level} gap ${gap} before platform ${i}`);
      assert.ok(prev.y - cur.y < 175, `level ${level} rise too high at ${i}`);
    }
  }
});

test('bubble falls, lands on the start island and rolls right', () => {
  const s = run(createGame(generateLevel(1)), idle, 1);
  assert.equal(s.player.onGround, true);
  assert.equal(Math.round(s.player.y + PHYSICS.playerRadius), GROUND_Y);
  const x0 = s.player.x;
  run(s, { left: false, right: true, jump: false }, 1);
  assert.ok(s.player.x > x0 + 150);
  assert.ok(s.player.roll > 0);
});

test('jump rises then lands again', () => {
  const s = run(createGame(generateLevel(1)), idle, 0.6);
  const groundY = s.player.y;
  stepGame(s, { left: false, right: false, jump: true }, DT);
  run(s, { left: false, right: false, jump: true }, 0.35);
  assert.ok(s.player.y < groundY - 90, 'should be well above ground');
  run(s, idle, 1.2);
  assert.equal(s.player.onGround, true);
});

test('stomping a crab kills it and bounces; side contact hurts', () => {
  const def = generateLevel(1);
  def.enemies = [
    { x: 200, y: GROUND_Y, minX: 180, maxX: 220, speed: 0, dir: 1, alive: true },
  ];
  const s = createGame(def);
  s.player.x = 216;
  s.player.y = GROUND_Y - 90;
  s.player.vy = 500;
  run(s, idle, 0.3);
  assert.equal(s.def.enemies[0].alive, false);
  assert.equal(s.hearts, 3);

  const s2 = createGame(def);
  run(s2, idle, 0.6);
  s2.player.x = 190;
  s2.player.y = GROUND_Y - PHYSICS.playerRadius;
  s2.player.vy = 0;
  stepGame(s2, idle, DT);
  assert.equal(s2.hearts, 2);
});

test('spikes hurt, falling in water kills, flag wins', () => {
  const def = generateLevel(1);
  def.spikes = [{ x: 200, y: GROUND_Y, w: 54 }];
  const s = createGame(def);
  run(s, idle, 0.6);
  s.player.x = 227;
  s.player.y = GROUND_Y - PHYSICS.playerRadius;
  stepGame(s, idle, DT);
  assert.equal(s.hearts, 2);

  const s2 = createGame(generateLevel(1));
  s2.player.y = PHYSICS.killY + 40;
  stepGame(s2, idle, DT);
  assert.equal(s2.hearts, 2); // fall costs a heart, respawn at checkpoint
  assert.equal(s2.status, 'playing');
  s2.hearts = 1;
  s2.player.y = PHYSICS.killY + 40;
  stepGame(s2, idle, DT);
  assert.equal(s2.status, 'dead');

  const s3 = createGame(generateLevel(1));
  s3.player.x = s3.def.goalX + 5;
  s3.player.y = GROUND_Y - PHYSICS.playerRadius;
  stepGame(s3, idle, DT);
  assert.equal(s3.status, 'won');
});

test('medal rewards keeping hearts and collecting pearls', () => {
  const s = createGame(generateLevel(1));
  s.pearlsCollected = s.def.pearls.length;
  assert.equal(medalFor(s), 3);
  s.hearts = 1;
  s.pearlsCollected = 0;
  assert.equal(medalFor(s), 1);
});
