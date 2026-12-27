import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { ShelemNative } from '../native/ShelemNative';
import { useI18n } from '../i18n';
import { uiAsset } from '../data/tables';

export const FLAPPY_BEST_SCORE_KEY = 'shelem_tjoker_flappy_best';

const PLAYER_W = 54;
const PLAYER_RATIO = 168 / 220;
const PLAYER_H = Math.round(PLAYER_W * PLAYER_RATIO);
const PILLAR_W = 62;

// Snappy hybrid Tap + Hold-to-Glide physics:
// Every tap immediately cancels downward fall with a crisp upward jump (~76px arc),
// making recovery from near the bottom effortless with a single tap, while holding
// sustains a smooth, controlled climb.
const GRAVITY = 780;        // px/s^2 downward pull when released
const FLAP_VY = -345;       // px/s immediate jump velocity on every tap
const HOLD_ACCEL = 1520;    // px/s^2 smooth upward acceleration while holding
const MAX_UP_SPEED = -285;  // px/s steady climb cap while holding
const MAX_DOWN_SPEED = 315; // px/s gentle terminal fall speed

const SPARK_COUNT = 6;
const SPARK_DEFS = [
  { symbol: '✦', color: '#fde68a', size: 12 },
  { symbol: '•', color: '#6ee7b7', size: 13 },
  { symbol: '✦', color: '#fef08a', size: 10 },
  { symbol: '♠', color: '#d1fae5', size: 11 },
  { symbol: '♦', color: '#fde68a', size: 10 },
  { symbol: '•', color: '#facc15', size: 11 },
];

type AnimVal = InstanceType<typeof Animated.Value>;

type SuitSymbol = '♠' | '♥' | '♦' | '♣';

interface Pillar {
  id: number;
  x: number;
  gapY: number;     // center Y of safe gap
  gapH: number;     // height of safe gap
  passed: boolean;
  topCardSuit: SuitSymbol;
  topCardRank: string;
  botCardSuit: SuitSymbol;
  botCardRank: string;
  variant: 'crown' | 'joker';
  xAnim: AnimVal;
}

interface Collectible {
  id: number;
  x: number;
  y: number;
  kind: 'coin' | 'tjoker' | 'spade';
  collected: boolean;
  xAnim: AnimVal;
}

interface SparkSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  vy: number;
  xAnim: AnimVal;
  yAnim: AnimVal;
  opAnim: AnimVal;
}

const SUITS: SuitSymbol[] = ['♠', '♥', '♦', '♣'];
const TOP_RANKS = ['A', 'K', 'Q', 'J'];
const BOT_RANKS = ['A', 'J', 'K', 'Q'];

const BG_FLOATERS = [
  { symbol: '♠', leftPct: '10%', topPct: '14%', size: 22, color: 'rgba(148, 197, 178, 0.14)' },
  { symbol: '♦', leftPct: '85%', topPct: '18%', size: 20, color: 'rgba(245, 216, 125, 0.16)' },
  { symbol: '♣', leftPct: '16%', topPct: '78%', size: 20, color: 'rgba(148, 197, 178, 0.13)' },
  { symbol: '♥', leftPct: '82%', topPct: '74%', size: 22, color: 'rgba(248, 113, 113, 0.14)' },
  { symbol: '★', leftPct: '48%', topPct: '32%', size: 16, color: 'rgba(245, 216, 125, 0.18)' },
  { symbol: '★', leftPct: '66%', topPct: '62%', size: 14, color: 'rgba(245, 216, 125, 0.15)' },
];

export interface FlappyTjokerMiniGameProps {
  onClose?: () => void;
  onBestUpdated?: (best: number) => void;
}

/**
 * Playable royal-themed Flappy Tjoker mini-game ("پرواز توکر"):
 * Tap for a crisp flap or hold anywhere to glide smoothly upward, release to
 * descend, weave through ornate playing-card pillars, and collect coins.
 *
 * Uses Animated.Value transforms driven directly inside requestAnimationFrame
 * so moving sprites stay GPU-composited with almost zero React re-renders.
 */
export function FlappyTjokerMiniGame({ onClose, onBestUpdated }: FlappyTjokerMiniGameProps) {
  const { t, formatDigits } = useI18n();
  const win = useWindowDimensions();
  const [arenaW, setArenaW] = useState(Math.min(430, Math.max(300, win.width - 20)));
  const [arenaH, setArenaH] = useState(Math.min(620, Math.max(430, win.height - 84)));

  const [started, setStarted] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [score, setScore] = useState(0);
  const [coins, setCoins] = useState(0);
  const [bestScore, setBestScore] = useState(0);
  const [isNewBest, setIsNewBest] = useState(false);
  const [popupLabel, setPopupLabel] = useState('+2');

  // State only changes when pillars/collectibles spawn, expire, or get collected
  // (~1-2 times/sec instead of 60 times/sec).
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [collectibles, setCollectibles] = useState<Collectible[]>([]);

  // GPU-composited Animated.Values updated synchronously in rAF
  const playerYAnim = useRef(new Animated.Value(210)).current;
  const tiltAnim = useRef(new Animated.Value(0)).current;
  const flapScaleYAnim = useRef(new Animated.Value(1)).current;
  const popupXAnim = useRef(new Animated.Value(-100)).current;
  const popupYAnim = useRef(new Animated.Value(-100)).current;
  const popupOpAnim = useRef(new Animated.Value(0)).current;

  const sparkSlotsRef = useRef<SparkSlot[]>(
    SPARK_DEFS.map(() => ({
      active: false,
      life: 0,
      maxLife: 0.42,
      x: -60,
      y: -60,
      vy: 0,
      xAnim: new Animated.Value(-60),
      yAnim: new Animated.Value(-60),
      opAnim: new Animated.Value(0),
    })),
  );
  const sparkCursorRef = useRef(0);
  const popupLifeRef = useRef(0);
  const popupBaseYRef = useRef(0);

  const tiltInterpolate = useMemo(
    () =>
      tiltAnim.interpolate({
        inputRange: [-30, 32],
        outputRange: ['-30deg', '32deg'],
      }),
    [tiltAnim],
  );

  const holdingRef = useRef(false);
  const activePointersRef = useRef<Set<number | string>>(new Set());
  const startedRef = useRef(false);
  const gameOverRef = useRef(false);
  const gameOverAtRef = useRef(0);
  const playerYRef = useRef(210);
  const playerVyRef = useRef(0);
  const flapPopRef = useRef(0);
  const smoothTiltRef = useRef(0);
  const pillarsRef = useRef<Pillar[]>([]);
  const collectiblesRef = useRef<Collectible[]>([]);
  const nextIdRef = useRef(1);
  const spawnDistRef = useRef(0);
  const scoreRef = useRef(0);
  const coinsRef = useRef(0);
  const bestScoreRef = useRef(0);
  const sparkTimerRef = useRef(0);
  const flapPhaseRef = useRef(0);
  const arenaWRef = useRef(arenaW);
  const arenaHRef = useRef(arenaH);
  const onBestUpdatedRef = useRef(onBestUpdated);

  arenaWRef.current = arenaW;
  arenaHRef.current = arenaH;
  onBestUpdatedRef.current = onBestUpdated;
  startedRef.current = started;
  gameOverRef.current = gameOver;

  const playerX = Math.round(Math.max(52, arenaW * 0.24));
  const playerXRef = useRef(playerX);
  playerXRef.current = playerX;

  useEffect(() => {
    void ShelemNative.getPref(FLAPPY_BEST_SCORE_KEY)
      .then((val) => {
        const n = Number(val);
        if (Number.isFinite(n) && n > 0) {
          const clean = Math.floor(n);
          bestScoreRef.current = clean;
          setBestScore(clean);
        }
      })
      .catch(() => {});
  }, []);

  const hideAllSparkles = useCallback(() => {
    for (const s of sparkSlotsRef.current) {
      s.active = false;
      s.life = 0;
      s.opAnim.setValue(0);
    }
    popupLifeRef.current = 0;
    popupOpAnim.setValue(0);
  }, [popupOpAnim]);

  const spawnSpark = useCallback((x: number, y: number, vy = 0, maxLife = 0.4) => {
    const idx = sparkCursorRef.current;
    sparkCursorRef.current = (idx + 1) % SPARK_COUNT;
    const slot = sparkSlotsRef.current[idx];
    slot.active = true;
    slot.life = 0;
    slot.maxLife = maxLife;
    slot.x = x;
    slot.y = y;
    slot.vy = vy;
    slot.xAnim.setValue(x);
    slot.yAnim.setValue(y);
    slot.opAnim.setValue(0.95);
  }, []);

  const triggerFlapVisual = useCallback(() => {
    flapPopRef.current = 1;
    // Small wing burst sparkle right under the winged coin on each flap
    spawnSpark(playerXRef.current - 2, playerYRef.current + PLAYER_H * 0.65, 22, 0.34);
  }, [spawnSpark]);

  const resetAndStart = useCallback(
    (keepHolding = false) => {
      const midY = Math.round(arenaHRef.current * 0.48);
      playerYRef.current = midY;
      playerVyRef.current = FLAP_VY * 0.85;
      smoothTiltRef.current = -16;
      flapPopRef.current = 1;
      flapPhaseRef.current = 0;
      pillarsRef.current = [];
      collectiblesRef.current = [];
      hideAllSparkles();
      spawnDistRef.current = 135; // generous opening before first pillar
      scoreRef.current = 0;
      coinsRef.current = 0;
      sparkTimerRef.current = 0;
      holdingRef.current = keepHolding;
      if (!keepHolding) {
        activePointersRef.current.clear();
      }
      startedRef.current = true;
      gameOverRef.current = false;

      playerYAnim.setValue(midY);
      tiltAnim.setValue(-16);
      flapScaleYAnim.setValue(1.12);

      setPillars([]);
      setCollectibles([]);
      setScore(0);
      setCoins(0);
      setIsNewBest(false);
      setGameOver(false);
      setStarted(true);
    },
    [flapScaleYAnim, hideAllSparkles, playerYAnim, tiltAnim],
  );

  const handlePressIn = useCallback(
    (pointerId: number | string) => {
      if (gameOverRef.current) {
        // Short cooldown after losing so a frantic final tap won't skip the summary
        if (Date.now() - gameOverAtRef.current < 300) return;
        activePointersRef.current.clear();
        activePointersRef.current.add(pointerId);
        resetAndStart(true);
        return;
      }

      activePointersRef.current.add(pointerId);
      holdingRef.current = true;

      if (!startedRef.current) {
        resetAndStart(true);
        return;
      }

      // Always deliver a full crisp upward jump on every tap so even rapid taps
      // near the bottom immediately rocket the winged coin back up!
      playerVyRef.current = FLAP_VY;
      triggerFlapVisual();
    },
    [resetAndStart, triggerFlapVisual],
  );

  const handlePressOut = useCallback((pointerId?: number | string) => {
    if (pointerId !== undefined) {
      activePointersRef.current.delete(pointerId);
    } else {
      activePointersRef.current.clear();
    }
    if (activePointersRef.current.size === 0) {
      holdingRef.current = false;
    }
  }, []);

  // Web keyboard controls (Space / ArrowUp) & blur safety release
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.code !== 'ArrowUp' && e.code !== 'KeyW') return;
      if (e.repeat) return;
      e.preventDefault();
      handlePressIn('kbd');
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.code !== 'ArrowUp' && e.code !== 'KeyW') return;
      handlePressOut('kbd');
    };
    const releaseAll = () => {
      activePointersRef.current.clear();
      holdingRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseAll);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAll);
    };
  }, [handlePressIn, handlePressOut]);

  // Idle hover animation before game starts — zero React re-renders
  useEffect(() => {
    if (started || gameOver) return;
    let rafId = 0;
    const baseY = arenaHRef.current * 0.47;
    const startedAt = Date.now();
    const idleTick = () => {
      const tSec = (Date.now() - startedAt) / 1000;
      const bobY = baseY + Math.sin(tSec * 2.7) * 9;
      const tilt = Math.cos(tSec * 2.7) * 5;
      const wing = 1 + Math.sin(tSec * 7.5) * 0.04;
      playerYRef.current = bobY;
      playerYAnim.setValue(bobY);
      tiltAnim.setValue(tilt);
      flapScaleYAnim.setValue(wing);
      rafId = requestAnimationFrame(idleTick);
    };
    rafId = requestAnimationFrame(idleTick);
    return () => cancelAnimationFrame(rafId);
  }, [started, gameOver, arenaH, playerYAnim, tiltAnim, flapScaleYAnim]);

  // Main 60 FPS physics loop — animates directly via Animated.Value
  useEffect(() => {
    if (!started || gameOver) return;
    let rafId = 0;
    let lastTs = 0;

    const tick = (ts: number) => {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.035, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const W = arenaWRef.current;
      const H = arenaHRef.current;
      const pX = playerXRef.current;
      const speed = Math.min(230, 142 + scoreRef.current * 1.1);

      // Smooth hybrid Tap + Hold physics
      let vy = playerVyRef.current;
      if (holdingRef.current) {
        if (vy > MAX_UP_SPEED) {
          vy = Math.max(MAX_UP_SPEED, vy - HOLD_ACCEL * dt);
        } else {
          // Let a strong tap pop settle gently into steady climb velocity
          vy = Math.min(MAX_UP_SPEED, vy + GRAVITY * 0.45 * dt);
        }
      } else {
        vy = Math.min(MAX_DOWN_SPEED, vy + GRAVITY * dt);
      }

      let y = playerYRef.current + vy * dt;

      // Forgiving ceiling cushion / floor hit
      const topLimit = 8;
      const botLimit = H - PLAYER_H - 6;
      let hit = false;
      if (y < topLimit) {
        y = topLimit;
        vy = Math.max(0, vy);
      } else if (y > botLimit) {
        y = botLimit;
        hit = true;
      }
      playerYRef.current = y;
      playerVyRef.current = vy;

      // Smooth interpolated tilt + snappy wing flap pop
      flapPhaseRef.current += dt * (holdingRef.current ? 16 : 6.5);
      flapPopRef.current = Math.max(0, flapPopRef.current - dt * 5.2);
      const targetTilt = Math.max(-26, Math.min(30, vy * 0.088));
      smoothTiltRef.current += (targetTilt - smoothTiltRef.current) * Math.min(1, dt * 14);
      const wingScale =
        1 +
        flapPopRef.current * 0.14 +
        Math.sin(flapPhaseRef.current) * (holdingRef.current ? 0.06 : 0.025);

      playerYAnim.setValue(y);
      tiltAnim.setValue(smoothTiltRef.current);
      flapScaleYAnim.setValue(wingScale);

      // Spawn royal card pillars with collectible coins inside the gap
      let pillarsDirty = false;
      let collectiblesDirty = false;

      spawnDistRef.current -= speed * dt;
      if (spawnDistRef.current <= 0) {
        const gapH = Math.max(138, 184 - Math.min(46, scoreRef.current * 0.55));
        const minCenter = Math.max(108, gapH / 2 + 58);
        const maxCenter = Math.min(H - 114, H - gapH / 2 - 58);
        const gapY = minCenter + Math.random() * Math.max(20, maxCenter - minCenter);
        const startX = W + 18;

        pillarsRef.current.push({
          id: nextIdRef.current++,
          x: startX,
          gapY,
          gapH,
          passed: false,
          topCardSuit: SUITS[Math.floor(Math.random() * SUITS.length)],
          topCardRank: TOP_RANKS[Math.floor(Math.random() * TOP_RANKS.length)],
          botCardSuit: SUITS[Math.floor(Math.random() * SUITS.length)],
          botCardRank: BOT_RANKS[Math.floor(Math.random() * BOT_RANKS.length)],
          variant: nextIdRef.current % 2 === 0 ? 'crown' : 'joker',
          xAnim: new Animated.Value(startX),
        });
        pillarsDirty = true;

        // Place 1-2 collectibles inside/near the gap
        const roll = Math.random();
        const itemKind: Collectible['kind'] = roll < 0.52 ? 'coin' : roll < 0.8 ? 'tjoker' : 'spade';
        const c1X = startX + PILLAR_W / 2;
        collectiblesRef.current.push({
          id: nextIdRef.current++,
          x: c1X,
          y: gapY + (Math.random() - 0.5) * (gapH * 0.34),
          kind: itemKind,
          collected: false,
          xAnim: new Animated.Value(c1X),
        });
        if (Math.random() < 0.55) {
          const c2X = startX + PILLAR_W + 68;
          collectiblesRef.current.push({
            id: nextIdRef.current++,
            x: c2X,
            y: Math.max(88, Math.min(H - 96, gapY + (Math.random() - 0.5) * 64)),
            kind: Math.random() < 0.65 ? 'coin' : 'tjoker',
            collected: false,
            xAnim: new Animated.Value(c2X),
          });
        }
        collectiblesDirty = true;

        spawnDistRef.current = Math.max(210, 255 - Math.min(42, scoreRef.current * 0.42));
      }

      // Passive golden sparkle trail using pooled Animated.Values
      sparkTimerRef.current -= dt;
      if (sparkTimerRef.current <= 0) {
        sparkTimerRef.current = holdingRef.current ? 0.085 : 0.14;
        spawnSpark(pX - 4, y + PLAYER_H * 0.5 + (Math.random() - 0.5) * 14, 0, 0.38);
      }

      // Update pooled sparkles (zero allocations, zero React re-renders)
      for (const s of sparkSlotsRef.current) {
        if (!s.active) continue;
        s.life += dt;
        if (s.life >= s.maxLife) {
          s.active = false;
          s.opAnim.setValue(0);
          continue;
        }
        s.x -= speed * 0.48 * dt;
        s.y += s.vy * dt;
        s.xAnim.setValue(s.x);
        s.yAnim.setValue(s.y);
        s.opAnim.setValue(Math.max(0, 1 - s.life / s.maxLife));
      }

      // Update floating score popup
      if (popupLifeRef.current > 0) {
        popupLifeRef.current -= dt;
        if (popupLifeRef.current <= 0) {
          popupOpAnim.setValue(0);
        } else {
          const progress = 1 - popupLifeRef.current / 0.42;
          popupYAnim.setValue(popupBaseYRef.current - progress * 28);
          popupOpAnim.setValue(Math.max(0, 1 - progress));
        }
      }

      // Move & check pillars (generous hitbox so near-misses feel fair)
      const hitLeft = pX + 11;
      const hitRight = pX + PLAYER_W - 11;
      const hitTop = y + 9;
      const hitBottom = y + PLAYER_H - 7;

      let scoreDelta = 0;
      const alivePillars: Pillar[] = [];
      for (const p of pillarsRef.current) {
        p.x -= speed * dt;
        if (p.x + PILLAR_W < -30) {
          pillarsDirty = true;
          continue;
        }
        p.xAnim.setValue(p.x);

        if (!p.passed && p.x + PILLAR_W < pX + 6) {
          p.passed = true;
          scoreDelta += 1;
        }

        const overlapX = hitRight > p.x + 5 && hitLeft < p.x + PILLAR_W - 5;
        if (overlapX) {
          const topEnd = p.gapY - p.gapH / 2;
          const botStart = p.gapY + p.gapH / 2;
          if (hitTop < topEnd - 3 || hitBottom > botStart + 3) {
            hit = true;
          }
        }
        alivePillars.push(p);
      }
      pillarsRef.current = alivePillars;

      // Move & collect floating coins/tokens
      let coinDelta = 0;
      let latestPopup: { x: number; y: number; text: string } | null = null;
      const aliveCollectibles: Collectible[] = [];
      for (const c of collectiblesRef.current) {
        c.x -= speed * dt;
        if (c.x < -30 || c.collected) {
          collectiblesDirty = true;
          continue;
        }
        const dx = pX + PLAYER_W / 2 - c.x;
        const dy = y + PLAYER_H / 2 - c.y;
        if (dx * dx + dy * dy < 34 * 34) {
          c.collected = true;
          collectiblesDirty = true;
          coinDelta += c.kind === 'tjoker' ? 3 : 1;
          scoreDelta += c.kind === 'tjoker' ? 5 : 2;
          latestPopup = {
            x: c.x - 10,
            y: c.y - 12,
            text: c.kind === 'tjoker' ? '+5' : '+2',
          };
          continue;
        }
        c.xAnim.setValue(c.x);
        aliveCollectibles.push(c);
      }
      collectiblesRef.current = aliveCollectibles;

      if (latestPopup) {
        popupBaseYRef.current = latestPopup.y;
        popupLifeRef.current = 0.42;
        popupXAnim.setValue(latestPopup.x);
        popupYAnim.setValue(latestPopup.y);
        popupOpAnim.setValue(1);
        setPopupLabel(latestPopup.text);
      }

      if (pillarsDirty) {
        setPillars([...alivePillars]);
      }
      if (collectiblesDirty) {
        setCollectibles([...aliveCollectibles]);
      }
      if (scoreDelta > 0) {
        scoreRef.current += scoreDelta;
        setScore(scoreRef.current);
      }
      if (coinDelta > 0) {
        coinsRef.current += coinDelta;
        setCoins(coinsRef.current);
      }

      if (hit) {
        activePointersRef.current.clear();
        holdingRef.current = false;
        gameOverRef.current = true;
        gameOverAtRef.current = Date.now();
        const finalScore = scoreRef.current;
        if (finalScore > bestScoreRef.current) {
          bestScoreRef.current = finalScore;
          setBestScore(finalScore);
          setIsNewBest(true);
          onBestUpdatedRef.current?.(finalScore);
          void ShelemNative.setPref(FLAPPY_BEST_SCORE_KEY, String(finalScore)).catch(() => {});
        }
        setGameOver(true);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    started,
    gameOver,
    playerYAnim,
    tiltAnim,
    flapScaleYAnim,
    popupXAnim,
    popupYAnim,
    popupOpAnim,
    spawnSpark,
  ]);

  const renderCardFace = (suit: SuitSymbol, rank: string) => {
    const isRed = suit === '♥' || suit === '♦';
    return (
      <View style={styles.pillarCardFace}>
        <Text style={[styles.pillarCardRank, isRed && styles.redSuit]}>{rank}</Text>
        <Text style={[styles.pillarCardSuit, isRed && styles.redSuit]}>{suit}</Text>
      </View>
    );
  };

  // Direct low-latency touch/pointer handlers without Pressable's responder lag
  const arenaInputProps: any =
    Platform.OS === 'web'
      ? {
          onPointerDown: (e: any) => {
            if (e?.button !== undefined && e.button !== 0) return;
            e?.preventDefault?.();
            handlePressIn(e?.pointerId ?? 'mouse');
          },
          onPointerUp: (e: any) => {
            handlePressOut(e?.pointerId ?? 'mouse');
          },
          onPointerCancel: (e: any) => {
            handlePressOut(e?.pointerId ?? 'mouse');
          },
          onPointerLeave: (e: any) => {
            handlePressOut(e?.pointerId ?? 'mouse');
          },
        }
      : {
          onStartShouldSetResponder: () => !gameOverRef.current,
          onMoveShouldSetResponder: () => !gameOverRef.current,
          onResponderTerminationRequest: () => false,
          onResponderGrant: (e: any) => {
            handlePressIn(e?.nativeEvent?.identifier ?? 'touch');
          },
          onResponderMove: (e: any) => {
            // Keep tracking overlapping fingers on rapid two-thumb taps
            const touches = e?.nativeEvent?.touches;
            if (Array.isArray(touches) && touches.length > activePointersRef.current.size) {
              for (const touch of touches) {
                const tid = touch?.identifier;
                if (tid !== undefined && !activePointersRef.current.has(tid)) {
                  handlePressIn(tid);
                }
              }
            }
          },
          onResponderRelease: (e: any) => {
            const changed = e?.nativeEvent?.changedTouches;
            if (Array.isArray(changed) && changed.length > 0) {
              for (const touch of changed) {
                handlePressOut(touch?.identifier);
              }
            } else {
              handlePressOut(e?.nativeEvent?.identifier ?? 'touch');
            }
          },
          onResponderTerminate: () => {
            handlePressOut();
          },
        };

  return (
    <View
      style={styles.root}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 120 && height > 200) {
          setArenaW((prev) => (Math.abs(prev - width) > 1 ? width : prev));
          setArenaH((prev) => (Math.abs(prev - height) > 1 ? height : prev));
        }
      }}
    >
      {/* Interactive Full-Arena Touch Surface (Zero-delay Tap & Hold) */}
      <View {...arenaInputProps} style={styles.arenaTouch}>
        {/* Subtle decorative emerald diamond pattern */}
        <View pointerEvents="none" style={styles.bgOrbTop} />
        <View pointerEvents="none" style={styles.bgOrbBot} />
        {BG_FLOATERS.map((f, idx) => (
          <View
            key={idx}
            pointerEvents="none"
            style={[
              styles.bgFloater,
              { left: f.leftPct as any, top: f.topPct as any },
            ]}
          >
            <Text style={{ fontSize: f.size, color: f.color, fontWeight: '900' }}>
              {f.symbol}
            </Text>
          </View>
        ))}

        {/* Card Pillars (GPU-composited translateX) */}
        {pillars.map((p) => {
          const topH = Math.max(24, p.gapY - p.gapH / 2);
          const botTop = p.gapY + p.gapH / 2;
          const botH = Math.max(24, arenaH - botTop);
          return (
            <React.Fragment key={p.id}>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.pillarBody,
                  styles.pillarTop,
                  { height: topH, transform: [{ translateX: p.xAnim }] },
                ]}
              >
                <View style={styles.pillarInnerStripe}>
                  <Text style={styles.pillarEmblem}>♠</Text>
                  {topH > 110 ? renderCardFace(p.topCardSuit, p.topCardRank) : null}
                  {p.variant === 'joker' && topH > 180 ? (
                    <View style={styles.pillarChipBadge}>
                      <Text style={styles.pillarChipSuit}>♣</Text>
                    </View>
                  ) : null}
                </View>
                <View style={[styles.pillarCap, styles.pillarCapBottom]}>
                  <View style={styles.pillarCapJewel} />
                </View>
              </Animated.View>

              <Animated.View
                pointerEvents="none"
                style={[
                  styles.pillarBody,
                  styles.pillarBot,
                  { top: botTop, height: botH, transform: [{ translateX: p.xAnim }] },
                ]}
              >
                <View style={[styles.pillarCap, styles.pillarCapTop]}>
                  <View style={styles.pillarCapJewel} />
                </View>
                <View style={styles.pillarInnerStripe}>
                  {botH > 110 ? renderCardFace(p.botCardSuit, p.botCardRank) : null}
                  {p.variant === 'crown' && botH > 175 ? (
                    <View style={styles.pillarChipBadge}>
                      <Text style={styles.pillarChipSuit}>♦</Text>
                    </View>
                  ) : null}
                  <Text style={styles.pillarEmblem}>♥</Text>
                </View>
              </Animated.View>
            </React.Fragment>
          );
        })}

        {/* Floating Collectibles (GPU-composited translateX) */}
        {collectibles.map((c) => (
          <Animated.View
            key={c.id}
            pointerEvents="none"
            style={[
              styles.collectible,
              c.kind === 'tjoker'
                ? styles.collectibleTjoker
                : c.kind === 'spade'
                  ? styles.collectibleSpade
                  : styles.collectibleCoin,
              {
                top: c.y - 14,
                marginLeft: -14,
                transform: [{ translateX: c.xAnim }],
              },
            ]}
          >
            <Text
              style={[
                styles.collectibleTxt,
                c.kind === 'tjoker' && { color: '#fef08a', fontSize: 13 },
                c.kind === 'spade' && { color: '#d1fae5', fontSize: 13 },
              ]}
            >
              {c.kind === 'tjoker' ? 'T' : c.kind === 'spade' ? '♠' : '★'}
            </Text>
          </Animated.View>
        ))}

        {/* Pooled Golden Sparkle Trail (zero allocations, zero re-renders) */}
        {SPARK_DEFS.map((def, idx) => {
          const slot = sparkSlotsRef.current[idx];
          return (
            <Animated.View
              key={idx}
              pointerEvents="none"
              style={[
                styles.sparkSlot,
                {
                  opacity: slot.opAnim,
                  transform: [{ translateX: slot.xAnim }, { translateY: slot.yAnim }],
                },
              ]}
            >
              <Text style={{ fontSize: def.size, color: def.color, fontWeight: '900' }}>
                {def.symbol}
              </Text>
            </Animated.View>
          );
        })}

        {/* Floating Coin Score Popup */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.sparkSlot,
            {
              opacity: popupOpAnim,
              transform: [{ translateX: popupXAnim }, { translateY: popupYAnim }],
            },
          ]}
        >
          <Text style={styles.popupTxt}>{popupLabel}</Text>
        </Animated.View>

        {/* Player: Winged Crowned Tjoker Coin (GPU-composited transform) */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.playerWrap,
            {
              left: playerX,
              transform: [
                { translateY: playerYAnim },
                { rotate: tiltInterpolate },
                { scaleY: flapScaleYAnim },
              ],
            },
          ]}
        >
          <Image
            source={{ uri: uiAsset('/brand/tjoker-game-flappy.webp'), cache: 'force-cache' }}
            style={styles.playerImg}
            resizeMode="contain"
          />
        </Animated.View>

        {/* Bottom Gold Border Rail */}
        <View pointerEvents="none" style={styles.bottomRail} />

        {/* Start Instruction Banner */}
        {!started && !gameOver ? (
          <View pointerEvents="none" style={styles.startBannerWrap}>
            <Text style={styles.touchHand}>👆</Text>
            <View style={styles.startBanner}>
              <Text style={styles.startTitle}>{t('kflappy_hold_title')}</Text>
              <Text style={styles.startSub}>{t('kflappy_hold_sub')}</Text>
            </View>
          </View>
        ) : null}
      </View>

      {/* Game Over Card (sibling above touch surface so retry button taps never conflict) */}
      {gameOver ? (
        <View style={styles.overOverlay}>
          <View style={styles.overCard}>
            <Image
              source={{ uri: uiAsset('/brand/tjoker-game-flappy.webp'), cache: 'force-cache' }}
              style={styles.overIcon}
              resizeMode="contain"
            />
            <Text style={styles.overTitle}>{t('kflappy_over_title')}</Text>
            {isNewBest ? (
              <Text style={styles.overNewBest}>{t('kflappy_new_best')}</Text>
            ) : null}
            <View style={styles.overStatsRow}>
              <View style={styles.overStatBox}>
                <Text style={styles.overStatVal}>{formatDigits(score)}</Text>
                <Text style={styles.overStatLbl}>
                  {t('kflappy_score', { a0: '' }).replace(/:\s*$/, '')}
                </Text>
              </View>
              <View style={styles.overStatBox}>
                <Text style={[styles.overStatVal, { color: '#6ee7b7' }]}>
                  {formatDigits(bestScore)}
                </Text>
                <Text style={styles.overStatLbl}>
                  {t('kflappy_best', { a0: '' }).replace(/:\s*$/, '')}
                </Text>
              </View>
              <View style={styles.overStatBox}>
                <Text style={[styles.overStatVal, { color: '#fde047' }]}>
                  {formatDigits(coins)}
                </Text>
                <Text style={styles.overStatLbl}>{t('kflappy_coins', { a0: '' }).trim()}</Text>
              </View>
            </View>
            <TouchableOpacity
              activeOpacity={0.86}
              onPress={() => resetAndStart(false)}
              style={styles.retryBtn}
            >
              <Text style={styles.retryBtnTxt}>{t('kflappy_retry')}</Text>
            </TouchableOpacity>
            {onClose ? (
              <TouchableOpacity
                activeOpacity={0.86}
                onPress={onClose}
                style={styles.closeBtn}
              >
                <Text style={styles.closeBtnTxt}>{t('kwr_leave_btn') || 'خروج'}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Top HUD Bar: Scoreboard Panel & Circular Back Button */}
      <View pointerEvents="box-none" style={styles.hudWrap}>
        {onClose ? (
          <TouchableOpacity
            onPress={onClose}
            activeOpacity={0.85}
            style={styles.backCircle}
            accessibilityLabel={t('kzh0hg0')}
          >
            <Text style={styles.backCircleTxt}>‹</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.backSpacer} />
        )}

        <View pointerEvents="none" style={styles.scoreBoard}>
          <Text style={styles.scoreMain}>{t('kflappy_score', { a0: formatDigits(score) })}</Text>
          <Text style={styles.scoreBest}>
            {t('kflappy_best', { a0: formatDigits(Math.max(bestScore, score)) })}
          </Text>
          <View style={styles.coinPill}>
            <Text style={styles.coinPillTxt}>{t('kflappy_coins', { a0: formatDigits(coins) })}</Text>
          </View>
        </View>

        <View style={styles.backSpacer} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#062c24',
    overflow: 'hidden',
    position: 'relative',
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#d2b47c',
  },
  arenaTouch: {
    flex: 1,
    width: '100%',
    height: '100%',
    position: 'relative',
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? ({
          userSelect: 'none',
          WebkitUserSelect: 'none',
          touchAction: 'none',
          WebkitTapHighlightColor: 'transparent',
          cursor: 'pointer',
        } as any)
      : {}),
  },
  bgOrbTop: {
    position: 'absolute',
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    top: -60,
    left: '15%',
  },
  bgOrbBot: {
    position: 'absolute',
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(212, 175, 55, 0.06)',
    bottom: -80,
    right: '10%',
  },
  bgFloater: {
    position: 'absolute',
  },
  hudWrap: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    zIndex: 20,
  },
  backCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(5, 36, 29, 0.92)',
    borderWidth: 1.8,
    borderColor: '#e0bf6a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backCircleTxt: {
    color: '#f5d87d',
    fontSize: 24,
    fontWeight: '900',
    lineHeight: 26,
    marginTop: -2,
  },
  backSpacer: {
    width: 38,
  },
  scoreBoard: {
    minWidth: 146,
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(5, 36, 29, 0.92)',
    borderWidth: 1.6,
    borderColor: 'rgba(224, 191, 106, 0.8)',
    alignItems: 'center',
    gap: 2,
  },
  scoreMain: {
    color: '#f7e09c',
    fontSize: 19,
    fontWeight: '900',
  },
  scoreBest: {
    color: '#d9c79b',
    fontSize: 11.5,
    fontWeight: '800',
  },
  coinPill: {
    marginTop: 2,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(212, 175, 55, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.55)',
  },
  coinPillTxt: {
    color: '#fde68a',
    fontSize: 10.5,
    fontWeight: '800',
  },
  pillarBody: {
    position: 'absolute',
    left: 0,
    width: PILLAR_W,
    backgroundColor: '#0e4a3b',
    borderLeftWidth: 3,
    borderRightWidth: 3,
    borderColor: '#d9b45a',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
    ...(Platform.OS === 'web' ? ({ willChange: 'transform' } as any) : {}),
  },
  pillarTop: {
    top: 0,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
  },
  pillarBot: {
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
  },
  pillarInnerStripe: {
    flex: 1,
    width: '82%',
    backgroundColor: 'rgba(6, 44, 34, 0.55)',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: 'rgba(217, 180, 90, 0.35)',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingVertical: 8,
  },
  pillarEmblem: {
    color: 'rgba(245, 216, 125, 0.45)',
    fontSize: 18,
    fontWeight: '900',
  },
  pillarCardFace: {
    width: 40,
    height: 54,
    borderRadius: 5,
    backgroundColor: '#fdf8eb',
    borderWidth: 1.5,
    borderColor: '#c9a44b',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 0,
  },
  pillarCardRank: {
    color: '#0f172a',
    fontSize: 12,
    fontWeight: '900',
    lineHeight: 14,
  },
  pillarCardSuit: {
    color: '#0f172a',
    fontSize: 19,
    fontWeight: '900',
    lineHeight: 20,
  },
  redSuit: {
    color: '#b91c1c',
  },
  pillarChipBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#12634e',
    borderWidth: 2,
    borderColor: '#f5d87d',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillarChipSuit: {
    color: '#fde68a',
    fontSize: 14,
    fontWeight: '900',
  },
  pillarCap: {
    width: '100%',
    height: 18,
    backgroundColor: '#c89e44',
    borderColor: '#fef08a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillarCapBottom: {
    borderTopWidth: 2,
    borderBottomWidth: 2,
  },
  pillarCapTop: {
    borderTopWidth: 2,
    borderBottomWidth: 2,
  },
  pillarCapJewel: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#10b981',
    borderWidth: 1,
    borderColor: '#fef3c7',
  },
  collectible: {
    position: 'absolute',
    left: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    ...(Platform.OS === 'web' ? ({ willChange: 'transform' } as any) : {}),
  },
  collectibleCoin: {
    backgroundColor: '#eab308',
    borderColor: '#fef08a',
  },
  collectibleTjoker: {
    backgroundColor: '#059669',
    borderColor: '#facc15',
  },
  collectibleSpade: {
    backgroundColor: '#0f172a',
    borderColor: '#d4af37',
  },
  collectibleTxt: {
    color: '#3f2203',
    fontSize: 12,
    fontWeight: '900',
  },
  sparkSlot: {
    position: 'absolute',
    left: 0,
    top: 0,
    ...(Platform.OS === 'web' ? ({ willChange: 'transform, opacity' } as any) : {}),
  },
  popupTxt: {
    color: '#fef08a',
    fontSize: 14,
    fontWeight: '900',
  },
  playerWrap: {
    position: 'absolute',
    top: 0,
    width: PLAYER_W,
    height: PLAYER_H,
    zIndex: 12,
    ...(Platform.OS === 'web' ? ({ willChange: 'transform' } as any) : {}),
  },
  playerImg: {
    width: '100%',
    height: '100%',
  },
  bottomRail: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 6,
    backgroundColor: '#d4af37',
  },
  startBannerWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 22,
    alignItems: 'center',
    gap: 4,
    zIndex: 16,
  },
  touchHand: {
    fontSize: 28,
    marginBottom: -4,
  },
  startBanner: {
    width: '100%',
    maxWidth: 340,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 18,
    backgroundColor: 'rgba(5, 34, 27, 0.94)',
    borderWidth: 1.8,
    borderColor: '#e0bf6a',
    alignItems: 'center',
    gap: 3,
  },
  startTitle: {
    color: '#f8e3a1',
    fontSize: 16.5,
    fontWeight: '900',
    textAlign: 'center',
  },
  startSub: {
    color: '#d4e9e0',
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  overOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(3, 18, 14, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    zIndex: 25,
  },
  overCard: {
    width: '100%',
    maxWidth: 310,
    borderRadius: 22,
    backgroundColor: '#07271f',
    borderWidth: 2,
    borderColor: '#e0bf6a',
    padding: 18,
    alignItems: 'center',
    gap: 10,
  },
  overIcon: {
    width: 84,
    height: 64,
  },
  overTitle: {
    color: '#f7e09c',
    fontSize: 19,
    fontWeight: '900',
  },
  overNewBest: {
    color: '#6ee7b7',
    fontSize: 12.5,
    fontWeight: '900',
  },
  overStatsRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  overStatBox: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(3, 16, 13, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(224, 191, 106, 0.35)',
    alignItems: 'center',
    gap: 2,
  },
  overStatVal: {
    color: '#f8e3a1',
    fontSize: 17,
    fontWeight: '900',
  },
  overStatLbl: {
    color: '#b7d4c8',
    fontSize: 10.5,
    fontWeight: '700',
  },
  retryBtn: {
    width: '100%',
    marginTop: 4,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#e8c45b',
    alignItems: 'center',
  },
  retryBtnTxt: {
    color: '#221303',
    fontSize: 14.5,
    fontWeight: '900',
  },
  closeBtn: {
    width: '100%',
    marginTop: 2,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(212, 175, 55, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.5)',
    alignItems: 'center',
  },
  closeBtnTxt: {
    color: '#f5d87d',
    fontSize: 13.5,
    fontWeight: '800',
  },
});

export default FlappyTjokerMiniGame;
