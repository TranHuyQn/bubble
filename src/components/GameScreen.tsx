import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { createGame, GameEvent, GameState, Input, medalFor, PHYSICS, stepGame } from '../game/engine';
import { generateLevel, platformXAt } from '../game/levels';
import { isMuted, playSfx, setMuted, startMusic } from '../sound';
import { onBubbleKey, setGameKeysActive } from '../../modules/bubble-keys/src';

const WORLD_H = 520;
const SKY: [string, string][] = [
  ['#38bdf8', '#bae6fd'],
  ['#34d399', '#d1fae5'],
  ['#fb7185', '#ffe4e6'],
  ['#1e293b', '#475569'],
  ['#a78bfa', '#ede9fe'],
];
const GROUND_TOP = ['#22c55e', '#10b981', '#f43f5e', '#64748b', '#8b5cf6'];
const CONFETTI = ['#facc15', '#38bdf8', '#fb7185', '#4ade80', '#c084fc'];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  shape: 'circle' | 'rect' | 'star';
}

interface Props {
  level: number;
  onWin: (medal: 1 | 2 | 3, pearls: number, totalPearls: number) => void;
  onDie: () => void;
  onQuit: () => void;
}

export default function GameScreen({ level, onWin, onDie, onQuit }: Props) {
  const [size, setSize] = useState({ w: 360, h: 420 });
  const [, setFrame] = useState(0);
  const [mutedUi, setMutedUi] = useState(isMuted());
  const gameRef = useRef<GameState>(createGame(generateLevel(level)));
  const inputRef = useRef<Input>({ left: false, right: false, jump: false });
  const particlesRef = useRef<Particle[]>([]);
  const squashRef = useRef(0); // >0 squashed, <0 stretched; decays to 0
  const shakeRef = useRef(0);
  const trailRef = useRef<{ x: number; y: number; life: number }[]>([]);
  const doneRef = useRef(false);
  const camRef = useRef(0);
  const game = gameRef.current;
  const volume = game.def.volume;

  useEffect(() => {
    gameRef.current = createGame(generateLevel(level));
    particlesRef.current = [];
    trailRef.current = [];
    doneRef.current = false;
    startMusic();
    setGameKeysActive(true);
    const offKeys = onBubbleKey((e) => {
      if (e.key === 'left') inputRef.current.left = e.action === 'down';
      if (e.key === 'right') inputRef.current.right = e.action === 'down';
      if (e.key === 'jump' || e.key === 'ok') inputRef.current.jump = e.action === 'down';
      if (e.key === 'back' && e.action === 'down') onQuit();
    });

    const burst = (
      x: number,
      y: number,
      n: number,
      colors: string[],
      speed: number,
      shape: Particle['shape'] = 'circle',
      gravity = 500,
    ) => {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.35 + Math.random() * 0.85);
        particlesRef.current.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - speed * 0.45,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.55,
          size: 4 + Math.random() * 7,
          color: colors[i % colors.length],
          gravity,
          shape,
        });
      }
    };

    const onEvent = (e: GameEvent, g: GameState) => {
      const p = g.player;
      switch (e) {
        case 'jump':
          playSfx('jump');
          squashRef.current = -0.35;
          burst(p.x, p.y + 22, 7, ['#ffffff', '#e0f2fe'], 130);
          break;
        case 'land':
          playSfx('land');
          squashRef.current = 0.42;
          burst(p.x, p.y + 22, 9, ['#ffffff', '#fef9c3'], 150);
          break;
        case 'pearl':
          playSfx('pearl');
          burst(p.x, p.y - 10, 10, ['#fde047', '#fef9c3', '#ffffff'], 170, 'star', 260);
          break;
        case 'stomp':
          playSfx('stomp');
          squashRef.current = -0.3;
          burst(p.x, p.y + 26, 14, ['#fb7185', '#fda4af', '#ffffff'], 230, 'star');
          break;
        case 'hurt':
          playSfx('hurt');
          shakeRef.current = 9;
          burst(p.x, p.y, 16, ['#ef4444', '#fca5a5', '#ffffff'], 260);
          break;
        case 'win':
          playSfx('win');
          for (let i = 0; i < 5; i++) {
            burst(p.x + (i - 2) * 70, p.y - 130, 22, CONFETTI, 300, 'rect', 420);
          }
          break;
        case 'die':
          playSfx('lose');
          shakeRef.current = 12;
          burst(p.x, p.y, 26, ['#bae6fd', '#38bdf8', '#ffffff'], 300);
          break;
      }
    };

    let raf = 0;
    let last = Date.now();
    let acc = 0;
    const loop = () => {
      const now = Date.now();
      const frameDt = Math.min(0.1, (now - last) / 1000);
      acc += frameDt;
      last = now;
      const step = 1 / 120;
      while (acc >= step) {
        const g = stepGame(gameRef.current, inputRef.current, step);
        for (const e of g.events) onEvent(e, g);
        acc -= step;
      }
      // Particles, squash, shake, bubble trail.
      const g = gameRef.current;
      particlesRef.current = particlesRef.current.filter((pt) => {
        pt.life += frameDt;
        pt.vy += pt.gravity * frameDt;
        pt.x += pt.vx * frameDt;
        pt.y += pt.vy * frameDt;
        return pt.life < pt.maxLife;
      });
      squashRef.current *= Math.pow(0.0015, frameDt);
      shakeRef.current *= Math.pow(0.0005, frameDt);
      if (g.status === 'playing' && Math.abs(g.player.vx) > 120 && Math.random() < 0.5) {
        trailRef.current.push({
          x: g.player.x - g.player.facing * 20,
          y: g.player.y + 8,
          life: 0,
        });
      }
      trailRef.current = trailRef.current.filter((t) => {
        t.life += frameDt;
        t.y -= 42 * frameDt;
        return t.life < 0.55;
      });
      setFrame((f) => f + 1);
      if (g.status !== 'playing' && !doneRef.current) {
        doneRef.current = true;
        setTimeout(() => {
          if (g.status === 'won') onWin(medalFor(g), g.pearlsCollected, g.def.pearls.length);
          else onDie();
        }, 1100);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      offKeys();
      setGameKeysActive(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [level]);

  const scale = size.h / WORLD_H;
  const viewW = size.w / scale;
  const shakeX = (Math.random() - 0.5) * shakeRef.current;
  const shakeY = (Math.random() - 0.5) * shakeRef.current;
  const camTarget = Math.max(
    0,
    Math.min(game.def.width - viewW, game.player.x + game.player.vx * 0.35 - viewW * 0.4),
  );
  camRef.current += (camTarget - camRef.current) * 0.12;
  const camX = camRef.current + shakeX;
  const sx = (x: number) => (x - camX) * scale;
  const sy = (y: number) => (y + shakeY) * scale;
  const p = game.player;
  const r = PHYSICS.playerRadius;
  const blinkEyes = Math.floor(game.time * 1.4) % 4 === 0 && game.time % 1 > 0.82;
  const invulnBlink = p.invulnerable > 0 && Math.floor(game.time * 12) % 2 === 0;
  const squash = squashRef.current;
  const stretchFromFall = p.onGround ? 0 : Math.max(-0.22, Math.min(0.22, p.vy / 4200));
  const scaleY = 1 - squash + stretchFromFall;
  const scaleX = 1 + squash * 0.8 - stretchFromFall * 0.6;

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
          Màn {level} · {'❤️'.repeat(Math.max(0, game.hearts))}
          {'♡'.repeat(Math.max(0, 3 - game.hearts))}
        </Text>
        <Text style={styles.hudText}>
          ⭐ {game.pearlsCollected}/{game.def.pearls.length}
        </Text>
        <Pressable
          hitSlop={10}
          onPress={() => {
            const next = !mutedUi;
            setMuted(next);
            setMutedUi(next);
          }}
        >
          <Text style={styles.hudText}>{mutedUi ? '🔇' : '🔊'}</Text>
        </Pressable>
      </View>

      <View
        style={styles.arena}
        onLayout={(e) =>
          setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
        }
      >
        <LinearGradient colors={SKY[volume - 1]} style={StyleSheet.absoluteFill} />

        {/* sun / moon */}
        <View
          style={{
            position: 'absolute',
            right: 34,
            top: 22,
            width: 52,
            height: 52,
            borderRadius: 99,
            backgroundColor: volume === 4 ? '#e2e8f0' : '#fde047',
            opacity: 0.95,
          }}
        />

        {/* drifting clouds, parallax */}
        {[0, 1, 2, 3, 4].map((i) => {
          const drift = game.time * (6 + i * 3);
          const x = (((i * 300 + drift - camX * 0.22) % (size.w + 260)) + size.w + 260) % (size.w + 260) - 150;
          return (
            <Text
              key={i}
              style={{
                position: 'absolute',
                left: x,
                top: 18 + (i % 3) * 42,
                fontSize: 34 + (i % 3) * 10,
                opacity: 0.85,
              }}
            >
              ☁️
            </Text>
          );
        })}

        {/* distant hills, parallax */}
        {[0, 1, 2, 3].map((i) => (
          <View
            key={i}
            style={[
              styles.hill,
              {
                left: (((i * 340 - camX * 0.35) % (size.w + 340)) + size.w + 340) % (size.w + 340) - 160,
                bottom: size.h * 0.1,
                width: 300 * scale + 60,
                height: 150 * scale + 30,
              },
            ]}
          />
        ))}

        {/* water at the bottom */}
        <View style={[styles.water, { height: 34 * scale + 12 }]}>
          <Text style={{ fontSize: 17 * scale, color: 'rgba(255,255,255,0.75)', letterSpacing: 6 }}>
            {'∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿∿'}
          </Text>
        </View>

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
                height: isGround ? size.h - sy(plat.y) : plat.kind === 'crate' ? 64 * scale : 24 * scale,
                backgroundColor: isGround ? '#a16207' : plat.kind === 'crate' ? '#d97706' : '#b45309',
                borderTopWidth: 16 * scale,
                borderTopColor: GROUND_TOP[volume - 1],
                borderRadius: isGround ? 0 : 9,
              }}
            >
              {isGround && (
                <>
                  <Text style={{ color: 'rgba(0,0,0,0.18)', fontSize: 21 * scale, letterSpacing: 20, marginTop: 10 * scale }}>
                    {'● ● ● ● ● ● ● ● ● ●'}
                  </Text>
                  <Text style={{ position: 'absolute', top: -34 * scale, left: (i % 3) * 90 * scale, fontSize: 30 * scale }}>
                    {['🌳', '🌲', '🌻', '🌷'][i % 4]}
                  </Text>
                  <Text style={{ position: 'absolute', top: -22 * scale, right: 24 * scale, fontSize: 20 * scale }}>🌿</Text>
                </>
              )}
            </View>
          );
        })}

        {game.def.springs.map((sp, i) =>
          sp.x < camX - 60 || sp.x > camX + viewW + 60 ? null : (
            <Text key={`sp${i}`} style={{ position: 'absolute', left: sx(sp.x) - 22 * scale, top: sy(sp.y) - 30 * scale, fontSize: 34 * scale }}>🌀</Text>
          ),
        )}
        {game.def.hearts.map((h, i) =>
          h.taken || h.x < camX - 60 || h.x > camX + viewW + 60 ? null : (
            <Text key={`h${i}`} style={{ position: 'absolute', left: sx(h.x) - 18 * scale, top: sy(h.y + Math.sin(game.time * 3 + i) * 5) - 18 * scale, fontSize: 36 * scale }}>❤️</Text>
          ),
        )}

        {game.def.spikes.map((s, i) =>
          s.x + s.w < camX - 40 || s.x > camX + viewW + 40 ? null : (
            <Text
              key={i}
              style={{
                position: 'absolute',
                left: sx(s.x),
                top: sy(s.y) - 21 * scale,
                fontSize: 23 * scale,
                color: '#334155',
                letterSpacing: -4,
              }}
            >
              ▲▲▲
            </Text>
          ),
        )}

        {game.def.pearls.map((pearl, i) => {
          if (pearl.taken || pearl.x < camX - 40 || pearl.x > camX + viewW + 40) return null;
          const bob = Math.sin(game.time * 3.2 + i * 0.9) * 5;
          const pulse = 1 + Math.sin(game.time * 4.5 + i) * 0.16;
          return (
            <Text
              key={i}
              style={{
                position: 'absolute',
                left: sx(pearl.x) - 15 * scale,
                top: sy(pearl.y + bob) - 15 * scale,
                fontSize: 30 * scale * pulse,
                transform: [{ rotate: `${Math.sin(game.time * 2.4 + i) * 18}deg` }],
                textShadowColor: 'rgba(234,179,8,0.9)',
                textShadowOffset: { width: 0, height: 0 },
                textShadowRadius: 8,
              }}
            >
              ⭐
            </Text>
          );
        })}

        {game.def.enemies.map((e, i) => {
          if (!e.alive || e.x < camX - 60 || e.x > camX + viewW + 60) return null;
          const wiggle = Math.sin(game.time * 14 + i * 2) * 7;
          const bob = Math.abs(Math.sin(game.time * 9 + i)) * 3;
          return (
            <Text
              key={i}
              style={{
                position: 'absolute',
                left: sx(e.x),
                top: sy(e.y) - (34 + bob) * scale,
                fontSize: 30 * scale,
                transform: [{ scaleX: e.dir }, { rotate: `${wiggle}deg` }],
              }}
            >
              🦀
            </Text>
          );
        })}

        {/* goal flag, waving */}
        <View
          style={{
            position: 'absolute',
            left: sx(game.def.goalX),
            top: sy(game.def.goalY) - 112 * scale,
            width: 5 * scale,
            height: 112 * scale,
            backgroundColor: '#f8fafc',
          }}
        />
        <Text
          style={{
            position: 'absolute',
            left: sx(game.def.goalX) + 4 * scale,
            top: sy(game.def.goalY) - 114 * scale,
            fontSize: 36 * scale,
            transform: [{ rotate: `${Math.sin(game.time * 5) * 7}deg` }],
          }}
        >
          🚩
        </Text>

        {/* bubble trail */}
        {trailRef.current.map((t, i) => (
          <View
            key={i}
            style={{
              position: 'absolute',
              left: sx(t.x) - 6 * scale,
              top: sy(t.y) - 6 * scale,
              width: 12 * scale,
              height: 12 * scale,
              borderRadius: 99,
              borderWidth: 1.5,
              borderColor: 'rgba(255,255,255,0.8)',
              backgroundColor: 'rgba(186,230,253,0.35)',
              opacity: 1 - t.life / 0.55,
            }}
          />
        ))}

        {/* the bubble hero: squash & stretch, blinking eyes, glossy highlight */}
        <View
          style={{
            position: 'absolute',
            left: sx(p.x) - r * scale,
            top: sy(p.y) - r * scale,
            width: r * 2 * scale,
            height: r * 2 * scale,
            borderRadius: 99,
            backgroundColor: '#ef4444',
            borderWidth: 2.5,
            borderColor: '#7f1d1d',
            opacity: invulnBlink ? 0.35 : 1,
            transform: [{ scaleX }, { scaleY }],
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <View
            style={{
              position: 'absolute',
              left: '16%',
              top: '10%',
              width: '36%',
              height: '26%',
              borderRadius: 99,
              backgroundColor: 'rgba(255,255,255,0.85)',
              transform: [{ rotate: '-24deg' }],
            }}
          />
          <Text
            style={{
              fontSize: 21 * scale,
              transform: [{ translateX: p.facing * 3 * scale }],
            }}
          >
            {game.status === 'dead' ? '×_×' : blinkEyes ? '–‿–' : '•‿•'}
          </Text>
          <Text style={{ fontSize: 13 * scale, color: '#fb7185', marginTop: -3 * scale }}>
            ●&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;●
          </Text>
        </View>

        {/* particles */}
        {particlesRef.current.map((pt, i) => {
          const fade = 1 - pt.life / pt.maxLife;
          if (pt.shape === 'star') {
            return (
              <Text
                key={i}
                style={{
                  position: 'absolute',
                  left: sx(pt.x),
                  top: sy(pt.y),
                  fontSize: pt.size * 1.7 * scale,
                  color: pt.color,
                  opacity: fade,
                }}
              >
                ✦
              </Text>
            );
          }
          return (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: sx(pt.x),
                top: sy(pt.y),
                width: pt.size * scale,
                height: pt.shape === 'rect' ? pt.size * 0.55 * scale : pt.size * scale,
                borderRadius: pt.shape === 'rect' ? 2 : 99,
                backgroundColor: pt.color,
                opacity: fade,
                transform: [{ rotate: `${pt.life * 540}deg` }],
              }}
            />
          );
        })}

        {game.status !== 'playing' && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              {game.status === 'won' ? '🎉 Level clear!' : '💧 Bubble popped'}
            </Text>
          </View>
        )}
      </View>

      {!Platform.isTV && (<View style={styles.controls}>
        <View style={styles.pad}>
          <Pressable style={({ pressed }) => [styles.btn, pressed && styles.btnPressed]} {...bind('left')}>
            <Text style={styles.btnText}>◀</Text>
          </Pressable>
          <Pressable style={({ pressed }) => [styles.btn, pressed && styles.btnPressed]} {...bind('right')}>
            <Text style={styles.btnText}>▶</Text>
          </Pressable>
        </View>
        <Pressable
          style={({ pressed }) => [styles.btn, styles.jumpBtn, pressed && styles.btnPressed]}
          {...bind('jump')}
        >
          <Text style={styles.btnText}>▲</Text>
        </Pressable>
      </View>)}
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
  hudText: { color: '#ffffff', fontSize: 21, fontWeight: '800', backgroundColor: 'rgba(8,47,73,0.55)', paddingHorizontal: 16, paddingVertical: 7, borderRadius: 999, overflow: 'hidden', textShadowColor: 'rgba(0,0,0,0.4)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 3 },
  arena: { flex: 1, overflow: 'hidden' },
  hill: {
    position: 'absolute',
    backgroundColor: 'rgba(74,222,128,0.5)',
    borderTopLeftRadius: 999,
    borderTopRightRadius: 999,
  },
  water: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(2,132,199,0.55)',
    justifyContent: 'flex-start',
    overflow: 'hidden',
  },
  banner: {
    position: 'absolute',
    alignSelf: 'center',
    top: '36%',
    backgroundColor: 'rgba(8,47,73,0.88)',
    paddingHorizontal: 24,
    paddingVertical: 13,
    borderRadius: 16,
  },
  bannerText: { color: '#f0f9ff', fontSize: 23, fontWeight: '800' },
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
    borderBottomWidth: 5,
    borderBottomColor: '#0369a1',
  },
  btnPressed: { transform: [{ translateY: 3 }], borderBottomWidth: 2 },
  jumpBtn: { backgroundColor: '#facc15', borderBottomColor: '#a16207', width: 82, height: 82 },
  btnText: { color: '#082f49', fontSize: 26, fontWeight: '900' },
});
