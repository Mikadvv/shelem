import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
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
const GRAVITY = 880;       // px/s^2 downward pull when released
const HOLD_ACCEL = 1920;   // px/s^2 upward lift while holding
const MAX_UP_SPEED = -275; // px/s
const MAX_DOWN_SPEED = 320;// px/s
const TAP_IMPULSE = -210;  // crisp boost on quick tap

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
}

interface Collectible {
  id: number;
  x: number;
  y: number;
  kind: 'coin' | 'tjoker' | 'spade';
  collected: boolean;
}

interface Sparkle {
  id: number;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  symbol: string;
  color: string;
  size: number;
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
 * Hold anywhere to glide upward, release to descend, weave through ornate
 * playing-card pillars, and collect coins & Tjoker emblems.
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
  const [holding, setHolding] = useState(false);

  const [playerY, setPlayerY] = useState(210);
  const [playerVy, setPlayerVy] = useState(0);
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [collectibles, setCollectibles] = useState<Collectible[]>([]);
  const [sparkles, setSparkles] = useState<Sparkle[]>([]);

  const holdingRef = useRef(false);
  const playerYRef = useRef(210);
  const playerVyRef = useRef(0);
  const pillarsRef = useRef<Pillar[]>([]);
  const collectiblesRef = useRef<Collectible[]>([]);
  const sparklesRef = useRef<Sparkle[]>([]);
  const nextIdRef = useRef(1);
  const spawnDistRef = useRef(0);
  const scoreRef = useRef(0);
  const coinsRef = useRef(0);
  const bestScoreRef = useRef(0);
  const sparkTimerRef = useRef(0);
  const flapPhaseRef = useRef(0);
  const arenaWRef = useRef(arenaW);
  const arenaHRef = useRef(arenaH);
  arenaWRef.current = arenaW;
  arenaHRef.current = arenaH;

  const playerX = Math.round(Math.max(52, arenaW * 0.24));
  const playerXRef = useRef(playerX);
  playerXRef.current = playerX;

  useEffect(() => {
    void ShelemNative.getPref(FLAPPY_BEST_SCORE_KEY).then((val) => {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) {
        const clean = Math.floor(n);
        bestScoreRef.current = clean;
        setBestScore(clean);
      }
    }).catch(() => {});
  }, []);

  const resetAndStart = useCallback(() => {
    const midY = Math.round(arenaHRef.current * 0.48);
    playerYRef.current = midY;
    playerVyRef.current = TAP_IMPULSE * 0.72;
    pillarsRef.current = [];
    collectiblesRef.current = [];
    sparklesRef.current = [];
    spawnDistRef.current = 120; // generous opening before first pillar
    scoreRef.current = 0;
    coinsRef.current = 0;
    sparkTimerRef.current = 0;
    setPlayerY(midY);
    setPlayerVy(playerVyRef.current);
    setPillars([]);
    setCollectibles([]);
    setSparkles([]);
    setScore(0);
    setCoins(0);
    setIsNewBest(false);
    setGameOver(false);
    setStarted(true);
  }, []);

  const handlePressIn = useCallback(() => {
    holdingRef.current = true;
    setHolding(true);
    if (!started || gameOver) {
      resetAndStart();
      return;
    }
    // Crisp immediate lift for both tapping and holding
    if (playerVyRef.current > TAP_IMPULSE) {
      playerVyRef.current = Math.min(playerVyRef.current - 120, TAP_IMPULSE);
    }
  }, [started, gameOver, resetAndStart]);

  const handlePressOut = useCallback(() => {
    holdingRef.current = false;
    setHolding(false);
  }, []);

  // Idle hover animation before game starts
  useEffect(() => {
    if (started && !gameOver) return;
    let rafId = 0;
    const baseY = arenaHRef.current * 0.47;
    const startedAt = Date.now();
    const idleTick = () => {
      if (gameOver) return;
      const tSec = (Date.now() - startedAt) / 1000;
      const bobY = baseY + Math.sin(tSec * 2.6) * 10;
      playerYRef.current = bobY;
      setPlayerY(bobY);
      setPlayerVy(Math.cos(tSec * 2.6) * 55);
      rafId = requestAnimationFrame(idleTick);
    };
    rafId = requestAnimationFrame(idleTick);
    return () => cancelAnimationFrame(rafId);
  }, [started, gameOver, arenaH]);

  // Main physics loop
  useEffect(() => {
    if (!started || gameOver) return;
    let rafId = 0;
    let lastTs = 0;

    const tick = (ts: number) => {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.04, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      const W = arenaWRef.current;
      const H = arenaHRef.current;
      const pX = playerXRef.current;
      const speed = Math.min(235, 138 + scoreRef.current * 1.15);

      flapPhaseRef.current += dt * (holdingRef.current ? 15 : 6);

      // Smooth hold-to-fly physics
      let vy = playerVyRef.current;
      if (holdingRef.current) {
        vy -= HOLD_ACCEL * dt;
        if (vy < MAX_UP_SPEED) vy = MAX_UP_SPEED;
      } else {
        vy += GRAVITY * dt;
        if (vy > MAX_DOWN_SPEED) vy = MAX_DOWN_SPEED;
      }
      let y = playerYRef.current + vy * dt;

      // Soft ceiling bounce / floor collision
      const topLimit = 10;
      const botLimit = H - PLAYER_H - 10;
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

      // Spawn royal card pillars with collectible coins inside the gap
      spawnDistRef.current -= speed * dt;
      if (spawnDistRef.current <= 0) {
        const gapH = Math.max(134, 178 - Math.min(44, scoreRef.current * 0.55));
        const minCenter = Math.max(108, gapH / 2 + 58);
        const maxCenter = Math.min(H - 114, H - gapH / 2 - 58);
        const gapY = minCenter + Math.random() * Math.max(20, maxCenter - minCenter);

        const nextPillar: Pillar = {
          id: nextIdRef.current++,
          x: W + 18,
          gapY,
          gapH,
          passed: false,
          topCardSuit: SUITS[Math.floor(Math.random() * SUITS.length)],
          topCardRank: TOP_RANKS[Math.floor(Math.random() * TOP_RANKS.length)],
          botCardSuit: SUITS[Math.floor(Math.random() * SUITS.length)],
          botCardRank: BOT_RANKS[Math.floor(Math.random() * BOT_RANKS.length)],
          variant: nextIdRef.current % 2 === 0 ? 'crown' : 'joker',
        };
        pillarsRef.current.push(nextPillar);

        // Place a line of 1-3 collectibles inside/near the gap
        const roll = Math.random();
        const itemKind: Collectible['kind'] = roll < 0.52 ? 'coin' : roll < 0.8 ? 'tjoker' : 'spade';
        collectiblesRef.current.push({
          id: nextIdRef.current++,
          x: W + 18 + PILLAR_W / 2,
          y: gapY + (Math.random() - 0.5) * (gapH * 0.36),
          kind: itemKind,
          collected: false,
        });
        if (Math.random() < 0.55) {
          collectiblesRef.current.push({
            id: nextIdRef.current++,
            x: W + 18 + PILLAR_W + 66,
            y: Math.max(88, Math.min(H - 96, gapY + (Math.random() - 0.5) * 68)),
            kind: Math.random() < 0.65 ? 'coin' : 'tjoker',
            collected: false,
          });
        }

        const spacing = Math.max(205, 250 - Math.min(40, scoreRef.current * 0.4));
        spawnDistRef.current = spacing;
      }

      // Sparkle trail behind winged coin
      sparkTimerRef.current -= dt;
      if (sparkTimerRef.current <= 0) {
        sparkTimerRef.current = holdingRef.current ? 0.06 : 0.11;
        const trailSymbols = ['✦', '•', '♠', '♦'];
        sparklesRef.current.push({
          id: nextIdRef.current++,
          x: pX - 4,
          y: y + PLAYER_H * 0.52 + (Math.random() - 0.5) * 18,
          life: 0,
          maxLife: 0.45,
          symbol: trailSymbols[Math.floor(Math.random() * trailSymbols.length)],
          color: Math.random() < 0.7 ? '#fde68a' : '#6ee7b7',
          size: 8 + Math.random() * 6,
        });
      }

      // Move & check pillars (generous inner hitbox so near-misses feel awesome)
      const hitLeft = pX + 10;
      const hitRight = pX + PLAYER_W - 10;
      const hitTop = y + 8;
      const hitBottom = y + PLAYER_H - 6;

      let scoreDelta = 0;
      const alivePillars: Pillar[] = [];
      for (const p of pillarsRef.current) {
        p.x -= speed * dt;
        if (p.x + PILLAR_W < -30) continue;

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
      const aliveCollectibles: Collectible[] = [];
      for (const c of collectiblesRef.current) {
        c.x -= speed * dt;
        if (c.x < -30 || c.collected) continue;
        const dx = (pX + PLAYER_W / 2) - c.x;
        const dy = (y + PLAYER_H / 2) - c.y;
        if (dx * dx + dy * dy < 32 * 32) {
          c.collected = true;
          coinDelta += c.kind === 'tjoker' ? 3 : 1;
          scoreDelta += c.kind === 'tjoker' ? 5 : 2;
          sparklesRef.current.push({
            id: nextIdRef.current++,
            x: c.x,
            y: c.y,
            life: 0,
            maxLife: 0.35,
            symbol: c.kind === 'tjoker' ? '+5' : '+2',
            color: '#fef08a',
            size: 13,
          });
          continue;
        }
        aliveCollectibles.push(c);
      }
      collectiblesRef.current = aliveCollectibles;

      // Update sparkles
      const aliveSparkles: Sparkle[] = [];
      for (const s of sparklesRef.current) {
        s.life += dt;
        s.x -= speed * 0.45 * dt;
        if (s.life < s.maxLife) aliveSparkles.push(s);
      }
      sparklesRef.current = aliveSparkles;

      if (scoreDelta > 0) {
        scoreRef.current += scoreDelta;
        setScore(scoreRef.current);
      }
      if (coinDelta > 0) {
        coinsRef.current += coinDelta;
        setCoins(coinsRef.current);
      }

      setPlayerY(y);
      setPlayerVy(vy);
      setPillars([...alivePillars]);
      setCollectibles([...aliveCollectibles]);
      setSparkles([...aliveSparkles]);

      if (hit) {
        holdingRef.current = false;
        setHolding(false);
        const finalScore = scoreRef.current;
        if (finalScore > bestScoreRef.current) {
          bestScoreRef.current = finalScore;
          setBestScore(finalScore);
          setIsNewBest(true);
          onBestUpdated?.(finalScore);
          void ShelemNative.setPref(FLAPPY_BEST_SCORE_KEY, String(finalScore)).catch(() => {});
        }
        setGameOver(true);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [started, gameOver, onBestUpdated]);

  const tiltDeg = Math.max(-24, Math.min(28, playerVy * 0.085));
  const flapScaleY = started && !gameOver ? 1 + Math.sin(flapPhaseRef.current) * (holding ? 0.08 : 0.03) : 1;

  const renderCardFace = (suit: SuitSymbol, rank: string) => {
    const isRed = suit === '♥' || suit === '♦';
    return (
      <View style={styles.pillarCardFace}>
        <Text style={[styles.pillarCardRank, isRed && styles.redSuit]}>{rank}</Text>
        <Text style={[styles.pillarCardSuit, isRed && styles.redSuit]}>{suit}</Text>
      </View>
    );
  };

  return (
    <View
      style={styles.root}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 120 && height > 200) {
          setArenaW(width);
          setArenaH(height);
        }
      }}
    >
      {/* Interactive Full-Arena Touch Pad (Hold to ascend, Release to descend) */}
      <Pressable
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={styles.arenaTouch}
      >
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

        {/* Card Pillars */}
        {pillars.map((p) => {
          const topH = Math.max(24, p.gapY - p.gapH / 2);
          const botTop = p.gapY + p.gapH / 2;
          const botH = Math.max(24, arenaH - botTop);
          return (
            <React.Fragment key={p.id}>
              {/* Upper Pillar */}
              <View
                pointerEvents="none"
                style={[styles.pillarBody, styles.pillarTop, { left: p.x, height: topH }]}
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
              </View>

              {/* Lower Pillar */}
              <View
                pointerEvents="none"
                style={[styles.pillarBody, styles.pillarBot, { left: p.x, top: botTop, height: botH }]}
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
              </View>
            </React.Fragment>
          );
        })}

        {/* Floating Collectibles */}
        {collectibles.map((c) => (
          <View
            key={c.id}
            pointerEvents="none"
            style={[
              styles.collectible,
              c.kind === 'tjoker'
                ? styles.collectibleTjoker
                : c.kind === 'spade'
                  ? styles.collectibleSpade
                  : styles.collectibleCoin,
              { left: c.x - 14, top: c.y - 14 },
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
          </View>
        ))}

        {/* Golden Sparkle Trail */}
        {sparkles.map((s) => {
          const op = Math.max(0, 1 - s.life / s.maxLife);
          return (
            <View
              key={s.id}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: s.x,
                top: s.y - (s.symbol.startsWith('+') ? s.life * 28 : 0),
                opacity: op,
              }}
            >
              <Text
                style={{
                  fontSize: s.size,
                  color: s.color,
                  fontWeight: '900',
                }}
              >
                {s.symbol}
              </Text>
            </View>
          );
        })}

        {/* Player: Winged Crowned Tjoker Coin */}
        <View
          pointerEvents="none"
          style={[
            styles.playerWrap,
            {
              left: playerX,
              top: playerY,
              transform: [{ rotate: `${tiltDeg.toFixed(1)}deg` }, { scaleY: flapScaleY }],
            },
          ]}
        >
          <Image
            source={{ uri: uiAsset('/brand/tjoker-flappy.webp'), cache: 'force-cache' }}
            style={styles.playerImg}
            resizeMode="contain"
          />
        </View>

        {/* Bottom Gold Border Rail */}
        <View pointerEvents="none" style={styles.bottomRail} />

        {/* Start Instruction Banner (matching sample screenshot!) */}
        {!started && !gameOver ? (
          <View pointerEvents="none" style={styles.startBannerWrap}>
            <Text style={styles.touchHand}>👆</Text>
            <View style={styles.startBanner}>
              <Text style={styles.startTitle}>{t('kflappy_hold_title')}</Text>
              <Text style={styles.startSub}>{t('kflappy_hold_sub')}</Text>
            </View>
          </View>
        ) : null}

        {/* Game Over Card */}
        {gameOver ? (
          <View style={styles.overOverlay}>
            <View style={styles.overCard}>
              <Image
                source={{ uri: uiAsset('/brand/tjoker-flappy.webp'), cache: 'force-cache' }}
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
                  <Text style={styles.overStatLbl}>{t('kflappy_score', { a0: '' }).replace(/:\s*$/, '')}</Text>
                </View>
                <View style={styles.overStatBox}>
                  <Text style={[styles.overStatVal, { color: '#6ee7b7' }]}>{formatDigits(bestScore)}</Text>
                  <Text style={styles.overStatLbl}>{t('kflappy_best', { a0: '' }).replace(/:\s*$/, '')}</Text>
                </View>
                <View style={styles.overStatBox}>
                  <Text style={[styles.overStatVal, { color: '#fde047' }]}>{formatDigits(coins)}</Text>
                  <Text style={styles.overStatLbl}>{t('kflappy_coins', { a0: '' }).trim()}</Text>
                </View>
              </View>
              <TouchableOpacity
                activeOpacity={0.86}
                onPress={resetAndStart}
                style={styles.retryBtn}
              >
                <Text style={styles.retryBtnTxt}>{t('kflappy_retry')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </Pressable>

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
    ...(Platform.OS === 'web' ? ({ userSelect: 'none', touchAction: 'none' } as any) : {}),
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
    width: PILLAR_W,
    backgroundColor: '#0e4a3b',
    borderLeftWidth: 3,
    borderRightWidth: 3,
    borderColor: '#d9b45a',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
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
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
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
  playerWrap: {
    position: 'absolute',
    width: PLAYER_W,
    height: PLAYER_H,
    zIndex: 12,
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
});

export default FlappyTjokerMiniGame;
