import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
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
import type { AssetPrepProgress } from '../data/assetCache';

export type SyncStageStatus = 'pending' | 'active' | 'done' | 'error';

export interface BootSyncScreenProps {
  authStatus: SyncStageStatus;
  configStatus: SyncStageStatus;
  assetStatus: SyncStageStatus;
  assetPrep: (AssetPrepProgress & { error?: string | null }) | null;
  statusLabel?: string;
  onRetryAssets: () => void;
  onSkipAssets: () => void;
  /** Web fullscreen gate: replaces the loading panel with the enter/return button. */
  fullscreenHint?: boolean;
  /** True when the app is mid-match (gate button reads "return to game"). */
  fullscreenReturn?: boolean;
  onEnterFullscreen?: () => void;
  /** Shows a compact language picker (web loading / fullscreen screen). */
  showLanguageSelector?: boolean;
}

const BEST_SCORE_KEY = 'shelem_joker_jump_best';
const GROUND_HEIGHT = 28;
const ARENA_HEIGHT = 200;
const PLAYER_SIZE = 44;
/** Player sprite aspect (128 x 151 px asset: 100 px coin + crown resting on its rim). */
const PLAYER_SPRITE_RATIO = 151 / 128;
const PLAYER_H = Math.round(PLAYER_SIZE * PLAYER_SPRITE_RATIO * 10) / 10;
const PLAYER_LEFT = 36;
const GRAVITY = 1520; // px/s^2
const JUMP_VELOCITY = 535; // px/s

export interface JokerJumpMiniGameProps {
  compact?: boolean;
  onClose?: () => void;
  onBestUpdated?: (best: number) => void;
}

interface Obstacle {
  id: number;
  x: number;
  kind: 'spade' | 'club' | 'heart' | 'diamond' | 'double' | 'gem';
  w: number;
  h: number;
  yOffset: number; // height above ground
  collected?: boolean;
}

const SUIT_FLOATERS = [
  { symbol: '♠', leftPct: '10%', topPct: '10%', size: 28, color: 'rgba(148, 197, 178, 0.14)' },
  { symbol: '♦', leftPct: '82%', topPct: '13%', size: 30, color: 'rgba(245, 216, 125, 0.18)' },
  { symbol: '♣', leftPct: '18%', topPct: '74%', size: 24, color: 'rgba(148, 197, 178, 0.12)' },
  { symbol: '♥', leftPct: '84%', topPct: '78%', size: 28, color: 'rgba(245, 160, 145, 0.14)' },
  { symbol: '★', leftPct: '50%', topPct: '6%', size: 18, color: 'rgba(245, 216, 125, 0.2)' },
];

interface RunnerSkyFloater {
  symbol: string;
  leftPct: string;
  skyPct: number; // 0 = track level, 1.0 = top of screen
  size: number;
  color: string;
}

const RUNNER_SKY_FLOATERS: RunnerSkyFloater[] = [
  // Low tier: Near the road (preserving the exact close spacing from previous version)
  { symbol: '♥', leftPct: '84%', skyPct: 0.08, size: 24, color: 'rgba(245, 160, 145, 0.24)' },
  { symbol: '♣', leftPct: '16%', skyPct: 0.12, size: 22, color: 'rgba(148, 197, 178, 0.22)' },
  { symbol: '★', leftPct: '62%', skyPct: 0.16, size: 16, color: 'rgba(245, 216, 125, 0.28)' },

  // Lower-mid tier: Hovering just above jumps
  { symbol: '♦', leftPct: '36%', skyPct: 0.24, size: 24, color: 'rgba(245, 216, 125, 0.26)' },
  { symbol: '♠', leftPct: '90%', skyPct: 0.32, size: 24, color: 'rgba(148, 197, 178, 0.22)' },
  { symbol: '✦', leftPct: '12%', skyPct: 0.38, size: 15, color: 'rgba(245, 216, 125, 0.28)' },

  // Mid tier: Filling mid-sky
  { symbol: '♥', leftPct: '52%', skyPct: 0.46, size: 26, color: 'rgba(245, 160, 145, 0.22)' },
  { symbol: '♣', leftPct: '76%', skyPct: 0.54, size: 22, color: 'rgba(148, 197, 178, 0.20)' },
  { symbol: '★', leftPct: '24%', skyPct: 0.60, size: 18, color: 'rgba(245, 216, 125, 0.30)' },

  // Upper tier: Spanning upper atmosphere
  { symbol: '♠', leftPct: '10%', skyPct: 0.68, size: 26, color: 'rgba(148, 197, 178, 0.22)' },
  { symbol: '♦', leftPct: '82%', skyPct: 0.74, size: 28, color: 'rgba(245, 216, 125, 0.26)' },
  { symbol: '✦', leftPct: '44%', skyPct: 0.80, size: 17, color: 'rgba(245, 216, 125, 0.32)' },

  // Top tier: Dispersed up to the top of the screen
  { symbol: '★', leftPct: '66%', skyPct: 0.88, size: 20, color: 'rgba(245, 216, 125, 0.32)' },
  { symbol: '♥', leftPct: '26%', skyPct: 0.92, size: 22, color: 'rgba(245, 160, 145, 0.22)' },
  { symbol: '♠', leftPct: '88%', skyPct: 0.95, size: 24, color: 'rgba(148, 197, 178, 0.20)' },
];

/**
 * Lightweight, zero-image-bloat Chrome Dino-style mini-game themed for Shelem & Hokm.
 * Pure React Native Views + requestAnimationFrame physics loop.
 */
export function JokerJumpMiniGame({
  compact = false,
  onClose,
  onBestUpdated,
}: JokerJumpMiniGameProps = {}) {
  const { t, formatDigits } = useI18n();
  const win = useWindowDimensions();
  const isFullFrame = !compact && !!onClose;

  const [arenaW, setArenaW] = useState(
    isFullFrame ? Math.min(430, Math.max(300, win.width - 20)) : Math.min(372, Math.max(280, win.width - 48)),
  );
  const [arenaH, setArenaH] = useState(Math.min(620, Math.max(430, win.height - 84)));
  const [started, setStarted] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState(0);
  const [gems, setGems] = useState(0);
  const [playerY, setPlayerY] = useState(0);
  const [obstacles, setObstacles] = useState<Obstacle[]>([]);
  const [stripeOffset, setStripeOffset] = useState(0);

  const playerYRef = useRef(0);
  const playerVyRef = useRef(0);
  const obstaclesRef = useRef<Obstacle[]>([]);
  const nextIdRef = useRef(1);
  const spawnTimerRef = useRef(0.9);
  const scoreRef = useRef(0);
  const bestScoreRef = useRef(0);
  const gemsRef = useRef(0);
  const speedRef = useRef(210);
  const stripeRef = useRef(0);
  const arenaWRef = useRef(arenaW);
  const arenaHRef = useRef(arenaH);
  arenaWRef.current = arenaW;
  arenaHRef.current = arenaH;

  const activeGroundH = isFullFrame ? Math.round(arenaH * 0.44) : GROUND_HEIGHT;
  const skyH = Math.max(120, arenaH - activeGroundH);

  useEffect(() => {
    void ShelemNative.getPref(BEST_SCORE_KEY).then((val) => {
      const n = Number(val);
      if (Number.isFinite(n) && n > 0) {
        bestScoreRef.current = Math.floor(n);
        setBestScore(Math.floor(n));
      }
    }).catch(() => {});
  }, []);

  const resetAndStart = useCallback(() => {
    playerYRef.current = 0;
    playerVyRef.current = JUMP_VELOCITY;
    obstaclesRef.current = [];
    spawnTimerRef.current = 1.05;
    scoreRef.current = 0;
    gemsRef.current = 0;
    speedRef.current = 215;
    setPlayerY(0);
    setObstacles([]);
    setScore(0);
    setGems(0);
    setGameOver(false);
    setStarted(true);
  }, []);

  const handleTap = useCallback(() => {
    if (!started || gameOver) {
      resetAndStart();
      return;
    }
    // Slight coyote/buffer forgiveness when near the felt ground
    if (playerYRef.current <= 4) {
      playerVyRef.current = JUMP_VELOCITY;
    }
  }, [started, gameOver, resetAndStart]);

  useEffect(() => {
    if (!started || gameOver) return;
    let rafId = 0;
    let lastTs = 0;

    const tick = (ts: number) => {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.045, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      // Speed gently accelerates as score rises
      const speed = Math.min(410, 215 + scoreRef.current * 0.45);
      speedRef.current = speed;

      // Scroll felt dashes
      stripeRef.current = (stripeRef.current + speed * dt) % 44;
      setStripeOffset(stripeRef.current);

      // Jump physics
      let y = playerYRef.current;
      let vy = playerVyRef.current;
      if (y > 0 || vy > 0) {
        y += vy * dt;
        vy -= GRAVITY * dt;
        if (y <= 0) {
          y = 0;
          vy = 0;
        }
        playerYRef.current = y;
        playerVyRef.current = vy;
        setPlayerY(y);
      }

      // Spawn obstacles & golden diamonds
      spawnTimerRef.current -= dt;
      if (spawnTimerRef.current <= 0) {
        const w = arenaWRef.current;
        const roll = Math.random();
        let nextObs: Obstacle;
        if (roll < 0.20) {
          nextObs = {
            id: nextIdRef.current++,
            x: w + 18,
            kind: 'gem',
            w: 22,
            h: 22,
            yOffset: 42 + Math.round(Math.random() * 28),
          };
        } else if (roll < 0.38) {
          nextObs = {
            id: nextIdRef.current++,
            x: w + 18,
            kind: 'heart',
            w: 24,
            h: 26,
            yOffset: 0,
          };
        } else if (roll < 0.56) {
          nextObs = {
            id: nextIdRef.current++,
            x: w + 18,
            kind: 'diamond',
            w: 24,
            h: 26,
            yOffset: 0,
          };
        } else if (roll < 0.74) {
          nextObs = {
            id: nextIdRef.current++,
            x: w + 18,
            kind: 'double',
            w: 38,
            h: 28,
            yOffset: 0,
          };
        } else if (roll < 0.87) {
          nextObs = {
            id: nextIdRef.current++,
            x: w + 18,
            kind: 'club',
            w: 24,
            h: 32,
            yOffset: 0,
          };
        } else {
          nextObs = {
            id: nextIdRef.current++,
            x: w + 18,
            kind: 'spade',
            w: 24,
            h: 26,
            yOffset: 0,
          };
        }
        obstaclesRef.current.push(nextObs);
        const minGap = Math.max(0.72, 1.38 - scoreRef.current * 0.002);
        spawnTimerRef.current = minGap + Math.random() * 0.65;
      }

      // Move obstacles + AABB collision check (with forgiving padding)
      const pLeft = PLAYER_LEFT + 6;
      const pRight = PLAYER_LEFT + PLAYER_SIZE - 6;
      const pBottom = y + 2;
      const pTop = y + 31;

      let hit = false;
      let bonus = 0;
      const alive: Obstacle[] = [];
      for (const obs of obstaclesRef.current) {
        obs.x -= speed * dt;
        if (obs.x + obs.w < -24) continue;

        const oLeft = obs.x + 4;
        const oRight = obs.x + obs.w - 4;
        const oBottom = obs.yOffset;
        const oTop = obs.yOffset + obs.h - 4;
        const overlaps = pRight > oLeft && pLeft < oRight && pTop > oBottom && pBottom < oTop;

        if (overlaps) {
          if (obs.kind === 'gem') {
            if (!obs.collected) {
              obs.collected = true;
              bonus += 15;
              gemsRef.current += 1;
              setGems(gemsRef.current);
            }
            continue;
          }
          hit = true;
        }
        alive.push(obs);
      }
      obstaclesRef.current = alive;
      setObstacles([...alive]);

      // Update score
      scoreRef.current += dt * 14 + bonus;
      const intScore = Math.floor(scoreRef.current);
      setScore(intScore);

      if (hit) {
        if (intScore > bestScoreRef.current) {
          bestScoreRef.current = intScore;
          setBestScore(intScore);
          onBestUpdated?.(intScore);
          void ShelemNative.setPref(BEST_SCORE_KEY, String(intScore)).catch(() => {});
        }
        setGameOver(true);
        return;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [started, gameOver, onBestUpdated]);

  const cardTilt = playerY > 2 ? (playerVyRef.current > 0 ? '-11deg' : '9deg') : '0deg';

  if (isFullFrame) {
    return (
      <View
        style={styles.fullRoot}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width > 120 && height > 200) {
            setArenaW(width);
            setArenaH(height);
          }
        }}
      >
        <TouchableOpacity
          activeOpacity={0.98}
          onPress={handleTap}
          style={styles.fullArenaTouch}
        >
          {/* Subtle background floater cards and glow */}
          <View pointerEvents="none" style={styles.arenaGlow} />
          {RUNNER_SKY_FLOATERS.map((f, idx) => (
            <View
              key={idx}
              pointerEvents="none"
              style={[
                styles.floater,
                {
                  left: f.leftPct as any,
                  bottom: activeGroundH + Math.round(skyH * f.skyPct),
                },
              ]}
            >
              <Text style={{ fontSize: f.size, color: f.color, fontWeight: '900' }}>
                {f.symbol}
              </Text>
            </View>
          ))}

          {/* Obstacles & golden diamonds */}
          {obstacles.map((obs) => {
            if (obs.kind === 'gem') {
              return (
                <View
                  key={obs.id}
                  pointerEvents="none"
                  style={[
                    styles.gemWrap,
                    {
                      left: obs.x,
                      bottom: activeGroundH + obs.yOffset,
                      width: obs.w,
                      height: obs.h,
                    },
                  ]}
                >
                  <Text style={styles.gemText}>♦</Text>
                </View>
              );
            }
            const isRed = obs.kind === 'heart' || obs.kind === 'diamond';
            if (obs.kind === 'double') {
              return (
                <View
                  key={obs.id}
                  pointerEvents="none"
                  style={[
                    styles.obsWrap,
                    styles.obsCardBadge,
                    {
                      left: obs.x,
                      bottom: activeGroundH,
                      width: obs.w,
                      height: obs.h,
                      flexDirection: 'row',
                    },
                  ]}
                >
                  <Text style={[styles.obsDoubleText, styles.redSuit]}>♥</Text>
                  <Text style={[styles.obsDoubleText, styles.blackSuit]}>♠</Text>
                </View>
              );
            }
            const suitChar =
              obs.kind === 'heart' ? '♥' : obs.kind === 'diamond' ? '♦' : obs.kind === 'club' ? '♣' : '♠';
            return (
              <View
                key={obs.id}
                pointerEvents="none"
                style={[
                  styles.obsWrap,
                  styles.obsCardBadge,
                  {
                    left: obs.x,
                    bottom: activeGroundH,
                    width: obs.w,
                    height: obs.h,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.obsText,
                    isRed ? styles.redSuit : styles.blackSuit,
                    obs.kind === 'club' && { fontSize: 26 },
                  ]}
                >
                  {suitChar}
                </Text>
              </View>
            );
          })}

          {/* Player: crowned Tjoker coin */}
          <View
            pointerEvents="none"
            style={[
              styles.playerSpriteWrap,
              {
                left: PLAYER_LEFT,
                bottom: activeGroundH + playerY,
                transform: [{ rotate: cardTilt }],
              },
            ]}
          >
            <Image
              source={{ uri: uiAsset('/brand/tjoker-game-player.webp'), cache: 'force-cache' }}
              style={styles.playerSprite}
              resizeMode="contain"
            />
          </View>

          {/* Full Emerald felt ground track with scrolling gold dashes positioned in middle */}
          <View pointerEvents="none" style={[styles.fullGround, { height: activeGroundH }]}>
            <View style={styles.groundRail} />
            <View style={[styles.stripeRow, { left: -stripeOffset }]}>
              {Array.from({ length: 24 }).map((_, i) => (
                <View key={i} style={styles.groundDash} />
              ))}
            </View>
          </View>

          {/* Ergonomic Fingerprint / TAP Pad at bottom for thumb access */}
          <TouchableOpacity
            activeOpacity={0.88}
            accessibilityLabel="TAP"
            onPress={handleTap}
            style={styles.fullTapPad}
          >
            <Image
              source={{ uri: uiAsset('/ui-k/fp-tap.webp'), cache: 'force-cache' }}
              style={styles.fullTapPadIcon}
              resizeMode="contain"
            />
            <Text style={styles.fullTapPadTxt}>TAP</Text>
          </TouchableOpacity>

          {/* Start instruction banner */}
          {!started && !gameOver ? (
            <View pointerEvents="none" style={styles.fullStartBannerWrap}>
              <Text style={styles.fullTouchHand}>👆</Text>
              <View style={styles.fullStartBanner}>
                <Text style={styles.fullStartTitle}>{t('kboot_game_title')}</Text>
                <Text style={styles.fullStartSub}>{t('kboot_start_hint')}</Text>
              </View>
            </View>
          ) : null}

          {/* Game Over Card */}
          {gameOver ? (
            <View style={styles.fullOverOverlay}>
              <View style={styles.fullOverCard}>
                <Image
                  source={{ uri: uiAsset('/brand/tjoker-game-player.webp'), cache: 'force-cache' }}
                  style={styles.fullOverIcon}
                  resizeMode="contain"
                />
                <Text style={styles.fullOverTitle}>
                  {t('kboot_over_title', { a0: formatDigits(score) })}
                </Text>
                {score >= bestScore && score > 0 ? (
                  <Text style={styles.fullOverNewBest}>
                    {t('kflappy_new_best') || 'رکورد جدید!'}
                  </Text>
                ) : null}
                <View style={styles.fullOverStatsRow}>
                  <View style={styles.fullOverStatBox}>
                    <Text style={styles.fullOverStatVal}>{formatDigits(score)}</Text>
                    <Text style={styles.fullOverStatLbl}>
                      {t('kboot_score', { a0: '' }).replace(/:\s*$/, '')}
                    </Text>
                  </View>
                  <View style={styles.fullOverStatBox}>
                    <Text style={[styles.fullOverStatVal, { color: '#6ee7b7' }]}>
                      {formatDigits(bestScore)}
                    </Text>
                    <Text style={styles.fullOverStatLbl}>
                      {t('kboot_best', { a0: '' }).replace(/:\s*$/, '')}
                    </Text>
                  </View>
                  <View style={styles.fullOverStatBox}>
                    <Text style={[styles.fullOverStatVal, { color: '#fde047' }]}>
                      {formatDigits(gems)}
                    </Text>
                    <Text style={styles.fullOverStatLbl}>الماس</Text>
                  </View>
                </View>
                <TouchableOpacity
                  activeOpacity={0.86}
                  onPress={resetAndStart}
                  style={styles.fullRetryBtn}
                >
                  <Text style={styles.fullRetryBtnTxt}>{t('kflappy_retry') || 'شروع مجدد'}</Text>
                </TouchableOpacity>
                {onClose ? (
                  <TouchableOpacity
                    activeOpacity={0.86}
                    onPress={onClose}
                    style={styles.fullCloseBtn}
                  >
                    <Text style={styles.fullCloseBtnTxt}>{t('kwr_leave_btn') || 'خروج'}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ) : null}
        </TouchableOpacity>

        {/* Top HUD Bar */}
        <View pointerEvents="box-none" style={styles.fullHudWrap}>
          {onClose ? (
            <TouchableOpacity
              onPress={onClose}
              activeOpacity={0.85}
              style={styles.fullBackCircle}
              accessibilityLabel={t('kzh0hg0')}
            >
              <Text style={styles.fullBackCircleTxt}>‹</Text>
            </TouchableOpacity>
          ) : (
            <View style={{ width: 38 }} />
          )}

          <View pointerEvents="none" style={styles.fullScoreBoard}>
            <Text style={styles.fullScoreMain}>{t('kboot_score', { a0: formatDigits(score) })}</Text>
            <Text style={styles.fullScoreBest}>
              {t('kboot_best', { a0: formatDigits(Math.max(bestScore, score)) })}
            </Text>
            <View style={styles.fullCoinPill}>
              <Text style={styles.fullCoinPillTxt}>{formatDigits(gems)} ♦</Text>
            </View>
          </View>

          <View style={{ width: 38 }} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.gameCard}>
      <View style={styles.gameHeader}>
        <View style={styles.scoreRow}>
          <Text style={styles.scoreChip}>{t('kboot_score', { a0: formatDigits(score) })}</Text>
          <Text style={styles.bestChip}>{t('kboot_best', { a0: formatDigits(Math.max(bestScore, score)) })}</Text>
        </View>
        <Text style={styles.gameTitle}>{t('kboot_game_title')}</Text>
      </View>

      <View
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 120) setArenaW(w);
        }}
        style={styles.arena}
      >
        <TouchableOpacity
          activeOpacity={0.98}
          onPress={handleTap}
          style={styles.arenaTouch}
        >
        {/* Subtle decorative corner diamond line */}
        <View pointerEvents="none" style={styles.arenaGlow} />

        {/* Obstacles & golden diamonds */}
        {obstacles.map((obs) => {
          if (obs.kind === 'gem') {
            return (
              <View
                key={obs.id}
                style={[
                  styles.gemWrap,
                  {
                    left: obs.x,
                    bottom: GROUND_HEIGHT + obs.yOffset,
                    width: obs.w,
                    height: obs.h,
                  },
                ]}
              >
                <Text style={styles.gemText}>♦</Text>
              </View>
            );
          }
          const isRed = obs.kind === 'heart' || obs.kind === 'diamond';
          if (obs.kind === 'double') {
            return (
              <View
                key={obs.id}
                style={[
                  styles.obsWrap,
                  styles.obsCardBadge,
                  {
                    left: obs.x,
                    bottom: GROUND_HEIGHT,
                    width: obs.w,
                    height: obs.h,
                    flexDirection: 'row',
                  },
                ]}
              >
                <Text style={[styles.obsDoubleText, styles.redSuit]}>♥</Text>
                <Text style={[styles.obsDoubleText, styles.blackSuit]}>♠</Text>
              </View>
            );
          }
          const suitChar = obs.kind === 'heart' ? '♥' : obs.kind === 'diamond' ? '♦' : obs.kind === 'club' ? '♣' : '♠';
          return (
            <View
              key={obs.id}
              style={[
                styles.obsWrap,
                styles.obsCardBadge,
                {
                  left: obs.x,
                  bottom: GROUND_HEIGHT,
                  width: obs.w,
                  height: obs.h,
                },
              ]}
            >
              <Text style={[styles.obsText, isRed ? styles.redSuit : styles.blackSuit, obs.kind === 'club' && { fontSize: 26 }]}>
                {suitChar}
              </Text>
            </View>
          );
        })}

        {/* Player: crowned Tjoker coin */}
        <View
          style={[
            styles.playerSpriteWrap,
            {
              left: PLAYER_LEFT,
              bottom: GROUND_HEIGHT + playerY,
              transform: [{ rotate: cardTilt }],
            },
          ]}
        >
          <Image
            source={{ uri: uiAsset('/brand/tjoker-game-player.webp'), cache: 'force-cache' }}
            style={styles.playerSprite}
            resizeMode="contain"
          />
        </View>

        {/* Emerald felt ground track with scrolling gold dashes */}
        <View style={styles.ground}>
          <View style={styles.groundRail} />
          <View style={[styles.stripeRow, { left: -stripeOffset }]}>
            {Array.from({ length: 14 }).map((_, i) => (
              <View key={i} style={styles.groundDash} />
            ))}
          </View>
        </View>

        {/* Start / Game Over overlay */}
        {!started || gameOver ? (
          <View style={styles.arenaOverlay}>
            <View style={styles.overlayBadge}>
              <Text style={styles.overlayTitle}>
                {gameOver ? t('kboot_over_title', { a0: formatDigits(score) }) : t('kboot_start_title')}
              </Text>
              <Text style={styles.overlayHint}>
                {gameOver ? t('kboot_over_hint') : t('kboot_start_hint')}
              </Text>
            </View>
          </View>
        ) : null}
        </TouchableOpacity>
      </View>

      {/* Empty tap box: fingerprint / TAP hint — tapping it jumps like the arena */}
      <TouchableOpacity
        activeOpacity={0.9}
        accessibilityLabel="TAP"
        onPress={handleTap}
        style={styles.tapPad}
      >
        <Image
          source={{ uri: uiAsset('/ui-k/fp-tap.webp'), cache: 'force-cache' }}
          style={styles.tapPadIcon}
          resizeMode="contain"
        />
        <Text style={styles.tapPadTxt}>TAP</Text>
      </TouchableOpacity>
    </View>
  );
}

/**
 * Unified royal boot screen combining:
 * 1) Session/Auth check, 2) Server config & language sync, 3) Asset pack download
 * in one smooth progress bar, with a lightweight Joker Jump mini-game.
 */
export function BootSyncScreen({
  authStatus,
  configStatus,
  assetStatus,
  assetPrep,
  statusLabel,
  onRetryAssets,
  onSkipAssets,
  fullscreenHint = false,
  fullscreenReturn = false,
  onEnterFullscreen,
  showLanguageSelector = false,
}: BootSyncScreenProps) {
  const { t, formatDigits, languages, lang, setLanguage } = useI18n();
  const pulse = useRef(new Animated.Value(0)).current;
  const shimmer = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const pLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    const sLoop = Animated.loop(
      Animated.timing(shimmer, {
        toValue: 1,
        duration: 1600,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      })
    );
    pLoop.start();
    sLoop.start();
    return () => {
      pLoop.stop?.();
      sLoop.stop?.();
    };
  }, [pulse, shimmer]);

  // Unified weighted progress (0..100):
  // Auth 20% + Server Config/i18n 20% + Assets 60%
  const authFrac = authStatus === 'done' ? 1 : authStatus === 'active' ? 0.45 : 0;
  const cfgFrac = configStatus === 'done' ? 1 : configStatus === 'active' ? 0.5 : 0;
  const assetFrac =
    assetStatus === 'done'
      ? 1
      : assetPrep && assetPrep.total > 0
        ? Math.min(1, assetPrep.done / assetPrep.total)
        : assetStatus === 'active'
          ? 0.08
          : 0;
  const overallPct = Math.min(100, Math.round((authFrac * 0.2 + cfgFrac * 0.2 + assetFrac * 0.6) * 100));

  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.05] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0.85] });
  const shimmerX = shimmer.interpolate({ inputRange: [0, 1], outputRange: [-90, 340] });

  const renderStepChip = (label: string, status: SyncStageStatus) => {
    const icon = status === 'done' ? '✓' : status === 'error' ? '!' : status === 'active' ? '•' : '○';
    return (
      <View
        style={[
          styles.stepChip,
          status === 'done' && styles.stepChipDone,
          status === 'active' && styles.stepChipActive,
          status === 'error' && styles.stepChipError,
        ]}
      >
        <Text
          style={[
            styles.stepIcon,
            status === 'done' && { color: '#34d399' },
            status === 'active' && { color: '#f5d87d' },
            status === 'error' && { color: '#f87171' },
          ]}
        >
          {icon}
        </Text>
        <Text
          numberOfLines={1}
          style={[
            styles.stepText,
            status === 'done' && { color: '#d1fae5' },
            status === 'active' && { color: '#fef08a' },
            status === 'error' && { color: '#fecaca' },
          ]}
        >
          {label}
        </Text>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      {/* Lightweight floating suit glyphs */}
      {SUIT_FLOATERS.map((f, idx) => (
        <View
          key={idx}
          pointerEvents="none"
          style={[
            styles.floater,
            {
              left: f.leftPct as any,
              top: f.topPct as any,
            },
          ]}
        >
          <Text
            style={{
              fontSize: f.size,
              color: f.color,
              fontWeight: '900',
            }}
          >
            {f.symbol}
          </Text>
        </View>
      ))}

      <View style={styles.content}>
        {/* Round Tjoker emblem with a pulsing ring behind it */}
        <View style={styles.emblemWrap}>
          <Animated.View
            style={[
              styles.emblemRing,
              { transform: [{ scale: ringScale }], opacity: ringOpacity },
            ]}
          />
          <Image
            source={{ uri: uiAsset('/brand/tjoker-round.webp'), cache: 'force-cache' }}
            style={styles.emblemMark}
            resizeMode="contain"
          />
        </View>

        <Text style={styles.brandTitle}>{t('kboot_brand')}</Text>
        <Text style={styles.brandTagline}>{t('kboot_tagline')}</Text>
        <Text style={styles.brandSub}>{statusLabel || t('kboot_sub')}</Text>

        {showLanguageSelector ? (
          <View style={styles.langRow}>
            {languages.map((code) => {
              const label = code === 'fa' ? 'فارسی' : code === 'ar' ? 'العربية' : code === 'en' ? 'English' : code;
              return (
                <TouchableOpacity
                  key={code}
                  onPress={() => setLanguage(code)}
                  style={[styles.langChip, lang === code && styles.langChipActive]}
                >
                  <Text style={[styles.langChipTxt, lang === code && styles.langChipTxtActive]}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        {/* Lightweight interactive mini-game */}
        <JokerJumpMiniGame />

        {fullscreenHint ? (
          onEnterFullscreen ? (
            <TouchableOpacity style={styles.enterBtn} activeOpacity={0.9} onPress={onEnterFullscreen}>
              <Text style={styles.enterBtnTxt}>
                {fullscreenReturn ? t('kweb_return_btn') : t('kweb_enter_btn')}
              </Text>
            </TouchableOpacity>
          ) : null
        ) : (
        /* Unified progress section */
        <View style={styles.progressPanel}>
          <View style={styles.progressTopRow}>
            <Text style={styles.progressPct}>{formatDigits(overallPct)}%</Text>
            <Text style={styles.progressLabel}>
              {assetStatus === 'error'
                ? t('kboot_err_files')
                : assetPrep && assetPrep.total > 0
                  ? t('kboot_files_prog', { a0: formatDigits(assetPrep.done), a1: formatDigits(assetPrep.total) })
                  : authStatus !== 'done'
                    ? t('kboot_checking_auth')
                    : configStatus !== 'done'
                      ? t('kboot_syncing_cfg')
                      : t('kboot_finalizing')}
            </Text>
          </View>

          <View style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${Math.max(4, overallPct)}%` }]}>
              <Animated.View
                pointerEvents="none"
                style={[styles.barShimmer, { transform: [{ translateX: shimmerX }] }]}
              />
            </View>
          </View>

          {assetPrep && assetPrep.totalBytes > 0 && assetStatus !== 'error' ? (
            <Text style={styles.bytesMeta}>
              {`${(assetPrep.bytes / 1048576).toFixed(1)} MB / ${(assetPrep.totalBytes / 1048576).toFixed(1)} MB`}
            </Text>
          ) : null}

          <View style={styles.stepsRow}>
            {renderStepChip(t('kboot_step_files'), assetStatus)}
            {renderStepChip(t('kboot_step_sync'), configStatus)}
            {renderStepChip(t('kboot_step_auth'), authStatus)}
          </View>

          {assetStatus === 'error' ? (
            <View style={styles.actionRow}>
              <TouchableOpacity style={styles.skipBtn} onPress={onSkipAssets}>
                <Text style={styles.skipBtnTxt}>{t('kboot_skip')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.retryBtn} onPress={onRetryAssets}>
                <Text style={styles.retryBtnTxt}>{t('kboot_retry')}</Text>
              </TouchableOpacity>
            </View>
          ) : assetStatus === 'active' && assetPrep && assetPrep.total > 0 ? (
            <TouchableOpacity style={styles.quickEnterBtn} onPress={onSkipAssets}>
              <Text style={styles.quickEnterTxt}>{t('kboot_quick_enter')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#031510',
    alignItems: 'center',
    paddingHorizontal: 20,
    // Short viewports (landscape phones, small laptop windows) must still be
    // able to scroll down to the yellow enter button instead of clipping it.
    overflow: 'auto',
  },
  floater: {
    position: 'absolute',
    fontWeight: '900',
  },
  content: {
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
    gap: 12,
    // auto margins centre the block when there is room and keep the top
    // reachable when the content is taller than the screen.
    marginVertical: 'auto',
    paddingVertical: 10,
  },
  emblemWrap: {
    width: 84,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  emblemRing: {
    position: 'absolute',
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 2,
    borderColor: '#e8c65a',
    backgroundColor: 'rgba(16, 185, 129, 0.10)',
  },
  emblemMark: {
    width: 68,
    height: 68,
  },
  brandTitle: {
    color: '#f6df9d',
    fontSize: 21,
    fontWeight: '900',
    textAlign: 'center',
  },
  brandTagline: {
    color: '#f5d87d',
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: -8,
  },
  brandSub: {
    color: '#b8d4c8',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: -6,
    marginBottom: 2,
  },
  gameCard: {
    width: '100%',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(232, 198, 90, 0.45)',
    backgroundColor: '#06221b',
    overflow: 'hidden',
  },
  gameHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: 'rgba(3, 15, 12, 0.65)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(232, 198, 90, 0.2)',
  },
  gameTitle: {
    color: '#f5d87d',
    fontSize: 12,
    fontWeight: '900',
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scoreChip: {
    color: '#6ee7b7',
    fontSize: 11,
    fontWeight: '800',
  },
  bestChip: {
    color: '#d9c79b',
    fontSize: 10.5,
    fontWeight: '700',
  },
  arena: {
    width: '100%',
    height: ARENA_HEIGHT,
    backgroundColor: '#082c23',
    position: 'relative',
    overflow: 'hidden',
  },
  arenaTouch: {
    width: '100%',
    height: '100%',
    position: 'relative',
  },
  arenaGlow: {
    position: 'absolute',
    left: 24,
    right: 24,
    top: 18,
    height: 76,
    borderRadius: 40,
    backgroundColor: 'rgba(52, 211, 153, 0.06)',
  },
  playerSpriteWrap: {
    position: 'absolute',
    width: PLAYER_SIZE,
    height: PLAYER_H,
  },
  playerSprite: {
    width: '100%',
    height: '100%',
  },
  tapPad: {
    marginHorizontal: 10,
    marginVertical: 8,
    height: 58,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(245, 216, 125, 0.35)',
    backgroundColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  tapPadIcon: {
    width: 30,
    height: 30,
    opacity: 0.85,
  },
  tapPadTxt: {
    color: 'rgba(245, 216, 125, 0.78)',
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 3,
  },
  obsWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  obsCardBadge: {
    backgroundColor: '#fffdf5',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#d4af37',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#f5d87d',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.85,
    shadowRadius: 8,
    elevation: 6,
  },
  obsText: {
    fontSize: 24,
    fontWeight: '900',
    lineHeight: 26,
  },
  obsDoubleText: {
    fontSize: 16,
    fontWeight: '900',
    lineHeight: 18,
  },
  redSuit: {
    color: '#dc2626',
    textShadowColor: 'rgba(220, 38, 38, 0.45)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  blackSuit: {
    color: '#0f172a',
    textShadowColor: 'rgba(15, 23, 42, 0.4)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 4,
  },
  gemWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gemText: {
    color: '#facc15',
    fontSize: 20,
    fontWeight: '900',
    textShadowColor: '#78350f',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  ground: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: GROUND_HEIGHT,
    backgroundColor: '#041914',
    overflow: 'hidden',
  },
  groundRail: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 2,
    backgroundColor: '#d4af37',
  },
  stripeRow: {
    position: 'absolute',
    top: 12,
    flexDirection: 'row',
    gap: 24,
  },
  groundDash: {
    width: 20,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(110, 231, 183, 0.25)',
  },
  arenaOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: GROUND_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(3, 18, 14, 0.36)',
  },
  overlayBadge: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(4, 24, 19, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.45)',
    alignItems: 'center',
    gap: 2,
  },
  overlayTitle: {
    color: '#f6df9d',
    fontSize: 12.5,
    fontWeight: '900',
    textAlign: 'center',
  },
  overlayHint: {
    color: '#cfe3da',
    fontSize: 10.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  progressPanel: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.32)',
    backgroundColor: 'rgba(6, 30, 24, 0.92)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  progressTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  progressLabel: {
    color: '#e5f2ec',
    fontSize: 11.5,
    fontWeight: '800',
    flex: 1,
    textAlign: 'right',
  },
  progressPct: {
    color: '#f5d87d',
    fontSize: 13.5,
    fontWeight: '900',
  },
  barTrack: {
    width: '100%',
    height: 11,
    borderRadius: 6,
    backgroundColor: '#0e3329',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.35)',
  },
  barFill: {
    height: '100%',
    backgroundColor: '#e8c65a',
    borderRadius: 6,
    overflow: 'hidden',
    position: 'relative',
  },
  barShimmer: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 60,
    backgroundColor: 'rgba(255, 255, 255, 0.42)',
  },
  bytesMeta: {
    color: '#94b8aa',
    fontSize: 10.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  stepsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 2,
  },
  stepChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 6,
    borderRadius: 9,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  stepChipDone: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: 'rgba(52, 211, 153, 0.42)',
  },
  stepChipActive: {
    backgroundColor: 'rgba(232, 198, 90, 0.14)',
    borderColor: 'rgba(245, 216, 125, 0.5)',
  },
  stepChipError: {
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderColor: 'rgba(248, 113, 113, 0.45)',
  },
  stepIcon: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '900',
  },
  stepText: {
    color: '#94a3b8',
    fontSize: 10.2,
    fontWeight: '800',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  retryBtn: {
    flex: 1,
    backgroundColor: '#e8c65a',
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  retryBtnTxt: {
    color: '#1b1102',
    fontSize: 12.5,
    fontWeight: '900',
  },
  skipBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  skipBtnTxt: {
    color: '#d9c79b',
    fontSize: 12,
    fontWeight: '800',
  },
  quickEnterBtn: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  quickEnterTxt: {
    color: '#a7f3d0',
    fontSize: 11,
    fontWeight: '800',
  },
  langRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: -2,
  },
  langChip: {
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(212, 175, 55, 0.35)',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  langChipActive: {
    borderColor: '#f5d87d',
    backgroundColor: 'rgba(245, 216, 125, 0.18)',
  },
  langChipTxt: {
    color: '#cfe3da',
    fontSize: 11.5,
    fontWeight: '700',
  },
  langChipTxtActive: {
    color: '#f5d87d',
    fontWeight: '900',
  },
  enterBtn: {
    width: '100%',
    marginTop: 2,
    backgroundColor: '#f5d87d',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  enterBtnTxt: {
    color: '#211404',
    fontSize: 15,
    fontWeight: '900',
  },
  fullRoot: {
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
  fullArenaTouch: {
    flex: 1,
    width: '100%',
    height: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  fullGround: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#041914',
    overflow: 'hidden',
  },
  fullHudWrap: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    zIndex: 20,
  },
  fullBackCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(5, 36, 29, 0.92)',
    borderWidth: 1.8,
    borderColor: '#e0bf6a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullBackCircleTxt: {
    color: '#f5d87d',
    fontSize: 24,
    fontWeight: '900',
    lineHeight: 26,
    marginTop: -2,
  },
  fullScoreBoard: {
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
  fullScoreMain: {
    color: '#f7e09c',
    fontSize: 19,
    fontWeight: '900',
  },
  fullScoreBest: {
    color: '#d9c79b',
    fontSize: 11.5,
    fontWeight: '800',
  },
  fullCoinPill: {
    marginTop: 2,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(212, 175, 55, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.55)',
  },
  fullCoinPillTxt: {
    color: '#fde68a',
    fontSize: 10.5,
    fontWeight: '800',
  },
  fullTapPad: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: 20,
    height: 58,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(245, 216, 125, 0.45)',
    backgroundColor: 'rgba(4, 28, 22, 0.85)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    zIndex: 15,
  },
  fullTapPadIcon: {
    width: 32,
    height: 32,
    opacity: 0.92,
  },
  fullTapPadTxt: {
    color: '#fde68a',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 4,
  },
  fullStartBannerWrap: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 92,
    alignItems: 'center',
    gap: 4,
    zIndex: 16,
  },
  fullTouchHand: {
    fontSize: 28,
    marginBottom: -4,
  },
  fullStartBanner: {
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
  fullStartTitle: {
    color: '#f8e3a1',
    fontSize: 16.5,
    fontWeight: '900',
    textAlign: 'center',
  },
  fullStartSub: {
    color: '#d4e9e0',
    fontSize: 11.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  fullOverOverlay: {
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
  fullOverCard: {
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
  fullOverIcon: {
    width: 84,
    height: 70,
  },
  fullOverTitle: {
    color: '#f7e09c',
    fontSize: 19,
    fontWeight: '900',
  },
  fullOverNewBest: {
    color: '#6ee7b7',
    fontSize: 12.5,
    fontWeight: '900',
  },
  fullOverStatsRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  fullOverStatBox: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(3, 16, 13, 0.65)',
    borderWidth: 1,
    borderColor: 'rgba(224, 191, 106, 0.35)',
    alignItems: 'center',
    gap: 2,
  },
  fullOverStatVal: {
    color: '#f8e3a1',
    fontSize: 17,
    fontWeight: '900',
  },
  fullOverStatLbl: {
    color: '#b7d4c8',
    fontSize: 10.5,
    fontWeight: '700',
  },
  fullRetryBtn: {
    width: '100%',
    marginTop: 4,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#e8c45b',
    alignItems: 'center',
  },
  fullRetryBtnTxt: {
    color: '#221303',
    fontSize: 14.5,
    fontWeight: '900',
  },
  fullCloseBtn: {
    width: '100%',
    marginTop: 2,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(212, 175, 55, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 216, 125, 0.5)',
    alignItems: 'center',
  },
  fullCloseBtnTxt: {
    color: '#f5d87d',
    fontSize: 13.5,
    fontWeight: '800',
  },
});

export default BootSyncScreen;
