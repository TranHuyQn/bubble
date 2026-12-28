import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { createGame, GameState, Input, medalFor, PHYSICS, stepGame } from '../game/engine';
import { generateLevel, platformXAt } from '../game/levels';

const WORLD_H = 560;
const VOLUME_SKY = ['#7dd3fc', '#6ee7b7', '#fda4af', '#334155', '#c4b5fd'];
const VOLUME_GROUND = ['#16a34a', '#059669', '#e11d48', '#475569', '#7c3aed'];

interface Props {
  level: number;
  onWin: (medal: 1 | 2 | 3, pearls: number, totalPearls: number) => void;
  onDie: () => void;
  onQuit: () => void;
}

export default function GameScreen({ level, onWin, onDie, onQuit }: Props) {
  const [size, setSize] = useState({ w: 360, h: 420 });
  const [, setFrame] = useState(0);
  const gameRef = useRef<GameState>(createGame(generateLevel(level)));
  const inputRef = useRef<Input>({ left: false, right: false, jump: false });
  const doneRef = useRef(false);
  const game = gameRef.current;
  const volume = game.def.volume;

  useEffect(() => {
    gameRef.current = createGame(generateLevel(level));
    doneRef.current = false;
    let raf = 0;
    let last = Date.now();
    let acc = 0;
    const loop = () => {
      const now = Date.now();
      acc += Math.min(0.1, (now - last) / 1000);
      last = now;
      const step = 1 / 120;
      while (acc >= step) {
        stepGame(gameRef.current, inputRef.current, step);
        acc -= step;
      }
      setFrame((f) => f + 1);
      const g = gameRef.current;
      if (g.status !== 'playing' && !doneRef.current) {
        doneRef.current = true;
        setTimeout(() => {
          if (g.status === 'won') onWin(medalFor(g), g.pearlsCollected, g.def.pearls.length);
          else onDie();
        }, 650);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  const scale = size.h / WORLD_H;
  const viewW = size.w / scale;
  const camX = Math.max(
    0,
    Math.min(game.def.width - viewW, game.player.x - viewW * 0.38),
  );
  const sx = (x: number) => (x - camX) * scale;
  const sy = (y: number) => y * scale;
  const p = game.player;
  const r = PHYSICS.playerRadius;
  const blink = p.invulnerable > 0 && Math.floor(game.time * 12) % 2 === 0;

  const bind = (key: keyof Input) => ({
    onPressIn: () => {
      inputRef.current[key] = true;
    },
    onPressOut: () => {
      inputRef.current[key] = false;
    },
  });

  return (
    <View style={styles.root}>
      <View style={styles.hud}>
        <Pressable onPress={onQuit} hitSlop={10}>
          <Text style={styles.hudText}>✕</Text>
        </Pressable>
        <Text style={styles.hudText}>
          Level {level} · {'♥'.repeat(Math.max(0, game.hearts))}
          {'♡'.repeat(Math.max(0, 3 - game.hearts))}
        </Text>
        <Text style={styles.hudText}>
          ● {game.pearlsCollected}/{game.def.pearls.length}
        </Text>
      </View>

      <View
        style={[styles.arena, { backgroundColor: VOLUME_SKY[volume - 1] }]}
        onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      >
        {/* distant hills, parallax */}
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={[
              styles.hill,
              {
                left: ((i * 340 - camX * 0.35) % (size.w + 340)) - 120,
                bottom: size.h * 0.12,
                width: 300 * scale + 60,
                height: 150 * scale + 30,
              },
            ]}
          />
        ))}

        {game.def.platforms.map((plat, i) => {
          const x = platformXAt(plat, game.time);
          if (x + plat.w < camX - 40 || x > camX + viewW + 40) return null;
          const isGround = plat.kind === 'ground';
          return (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: sx(x),
                top: sy(plat.y),
                width: plat.w * scale,
                height: isGround ? size.h - sy(plat.y) : 22 * scale,
                backgroundColor: isGround ? '#92400e' : '#a16207',
                borderTopWidth: 10 * scale,
                borderTopColor: VOLUME_GROUND[volume - 1],
                borderRadius: isGround ? 0 : 8,
              }}
            />
          );
        })}

        {game.def.spikes.map((s, i) =>
          s.x + s.w < camX - 40 || s.x > camX + viewW + 40 ? null : (
            <Text
              key={i}
              style={{
                position: 'absolute',
                left: sx(s.x),
                top: sy(s.y) - 20 * scale,
                fontSize: 22 * scale,
                color: '#334155',
                letterSpacing: -4,
              }}
            >
              ▲▲▲
            </Text>
          ),
        )}

        {game.def.pearls.map((pearl, i) =>
          pearl.taken || pearl.x < camX - 40 || pearl.x > camX + viewW + 40 ? null : (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: sx(pearl.x) - 8 * scale,
                top: sy(pearl.y) - 8 * scale,
                width: 16 * scale,
                height: 16 * scale,
                borderRadius: 99,
                backgroundColor: '#fef08a',
                borderWidth: 2,
                borderColor: '#eab308',
              }}
            />
          ),
        )}

        {game.def.enemies.map((e, i) =>
          !e.alive || e.x < camX - 60 || e.x > camX + viewW + 60 ? null : (
            <Text
              key={i}
              style={{
                position: 'absolute',
                left: sx(e.x),
                top: sy(e.y) - 34 * scale,
                fontSize: 30 * scale,
                transform: [{ scaleX: e.dir }],
              }}
            >
              🦀
            </Text>
          ),
        )}

        {/* goal flag */}
        <View
          style={{
            position: 'absolute',
            left: sx(game.def.goalX),
            top: sy(game.def.goalY) - 110 * scale,
            width: 5 * scale,
            height: 110 * scale,
            backgroundColor: '#f8fafc',
          }}
        />
        <Text
          style={{
            position: 'absolute',
            left: sx(game.def.goalX) + 4 * scale,
            top: sy(game.def.goalY) - 112 * scale,
            fontSize: 34 * scale,
          }}
        >
          🚩
        </Text>

        {/* the bubble */}
        <View
          style={{
            position: 'absolute',
            left: sx(p.x) - r * scale,
            top: sy(p.y) - r * scale,
            width: r * 2 * scale,
            height: r * 2 * scale,
            borderRadius: 99,
            backgroundColor: 'rgba(186,230,253,0.75)',
            borderWidth: 2.5,
            borderColor: '#0284c7',
            opacity: blink ? 0.35 : 1,
            transform: [{ rotate: `${p.roll}rad` }],
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 15 * scale }}>{game.status === 'dead' ? '×_×' : '•‿•'}</Text>
        </View>

        {game.status !== 'playing' && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>{game.status === 'won' ? '🎉 Level clear!' : '💧 Bubble popped'}</Text>
          </View>
        )}
      </View>

      <View style={styles.controls}>
        <View style={styles.pad}>
          <Pressable style={styles.btn} {...bind('left')}>
            <Text style={styles.btnText}>◀</Text>
          </Pressable>
          <Pressable style={styles.btn} {...bind('right')}>
            <Text style={styles.btnText}>▶</Text>
          </Pressable>
        </View>
        <Pressable style={[styles.btn, styles.jumpBtn]} {...bind('jump')}>
          <Text style={styles.btnText}>▲</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#082f49' },
  hud: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  hudText: { color: '#f0f9ff', fontSize: 16, fontWeight: '700' },
  arena: { flex: 1, marginHorizontal: 12, borderRadius: 20, overflow: 'hidden' },
  hill: {
    position: 'absolute',
    backgroundColor: 'rgba(255,255,255,0.35)',
    borderTopLeftRadius: 999,
    borderTopRightRadius: 999,
  },
  banner: {
    position: 'absolute',
    alignSelf: 'center',
    top: '38%',
    backgroundColor: 'rgba(8,47,73,0.85)',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 16,
  },
  bannerText: { color: '#f0f9ff', fontSize: 22, fontWeight: '800' },
  controls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingVertical: 16,
  },
  pad: { flexDirection: 'row', gap: 14 },
  btn: {
    width: 68,
    height: 68,
    borderRadius: 99,
    backgroundColor: '#0ea5e9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  jumpBtn: { backgroundColor: '#facc15', width: 80, height: 80 },
  btnText: { color: '#082f49', fontSize: 26, fontWeight: '900' },
});
